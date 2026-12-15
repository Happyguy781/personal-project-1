"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{6}$/;
const MAX_BODY_BYTES = 1024 * 1024;
const MAX_CASE_BYTES = 32 * 1024;
const MAX_PLAYERS_PER_ROOM = 24;
const MAX_ROOMS = 500;
const MAX_WAITERS_PER_ROOM = 128;
const LONG_POLL_MS = 25000;
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/src/app.js", ["src/app.js", "text/javascript; charset=utf-8"]],
  ["/src/case-engine.js", ["src/case-engine.js", "text/javascript; charset=utf-8"]],
  ["/src/self-hosted-rooms.js", ["src/self-hosted-rooms.js", "text/javascript; charset=utf-8"]]
]);

function httpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function randomId(bytes) {
  return crypto.randomBytes(bytes).toString("hex");
}

function cleanName(value) {
  return typeof value === "string" ? value.trim().slice(0, 24) || "Detective" : "Detective";
}

function sanitizePublicCase(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw httpError(400, "A public case is required.");
  }
  const strings = ["id", "title", "category", "difficulty", "location", "item"];
  const result = {};
  for (const key of strings) {
    if (typeof value[key] !== "string" || value[key].length > 500) {
      throw httpError(400, "The public case is incomplete.");
    }
    result[key] = value[key];
  }
  if (!Array.isArray(value.story) || value.story.length > 20 ||
    !value.story.every((line) => typeof line === "string")) {
    throw httpError(400, "The public case has invalid story text.");
  }
  if (!Array.isArray(value.suspects) || value.suspects.length < 2 || value.suspects.length > 12 ||
    !Array.isArray(value.clues) || value.clues.length < 1 || value.clues.length > 100) {
    throw httpError(400, "The public case has an invalid number of suspects or clues.");
  }
  const suspectFields = ["id", "name", "role", "personality", "background", "motive", "alibi", "interview", "interviewClue"];
  const clueFields = ["id", "title", "type", "location", "detail"];
  const copyTextFields = (items, fields) => items.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw httpError(400, "The public case contains invalid entries.");
    }
    const copied = {};
    for (const field of fields) {
      if (typeof item[field] !== "string" || item[field].length > 2000) {
        throw httpError(400, "The public case contains incomplete entries.");
      }
      copied[field] = item[field];
    }
    return copied;
  });
  if (!Array.isArray(value.hints) || value.hints.length > 20 ||
    !value.hints.every((hint) => typeof hint === "string")) {
    throw httpError(400, "The public case has invalid hints.");
  }
  result.story = value.story;
  result.suspects = copyTextFields(value.suspects, suspectFields);
  result.clues = copyTextFields(value.clues, clueFields);
  result.hints = value.hints;
  if (Buffer.byteLength(JSON.stringify(result)) > MAX_CASE_BYTES) {
    throw httpError(413, "The public case is too large.");
  }
  return result;
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(httpError(413, "Request body is too large."));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (size === 0) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch (error) { reject(httpError(400, "Request body must be valid JSON.")); }
    });
    request.on("error", reject);
  });
}

function sendJson(response, statusCode, value) {
  const body = JSON.stringify(value);
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  response.end(body);
}

function publicRoom(room) {
  return {
    code: room.code,
    host_id: room.host_id,
    mode: room.mode,
    status: room.status,
    public_case: room.public_case,
    final_report: room.final_report
  };
}

function createServer(options) {
  const root = path.resolve(options && options.root || __dirname);
  const sessions = new Map();
  const rooms = new Map();

  function pruneRooms() {
    const expiredBefore = Date.now() - ROOM_TTL_MS;
    for (const [code, room] of rooms) {
      if (room.updated_at < expiredBefore) {
        rooms.delete(code);
        Array.from(room.waiters).forEach((wake) => wake());
      }
    }
  }

  function authenticate(request) {
    const header = request.headers.authorization || "";
    const match = /^Bearer ([a-f0-9]{64})$/.exec(header);
    const userId = match && sessions.get(match[1]);
    if (!userId) throw httpError(401, "Your multiplayer session has expired. Reload the page and rejoin the room.");
    return userId;
  }

  function getRoom(code) {
    if (!ROOM_CODE_PATTERN.test(code)) throw httpError(400, "Enter a valid six-character room code.");
    pruneRooms();
    const room = rooms.get(code);
    if (!room) throw httpError(404, "No room found with that code.");
    return room;
  }

  function requireMember(room, userId) {
    if (!room.players.has(userId)) throw httpError(403, "Join this room before viewing its players or updates.");
  }

  function changed(room) {
    room.updated_at = Date.now();
    room.revision++;
    const listeners = Array.from(room.waiters);
    listeners.forEach((wake) => wake());
  }

  function waitForChange(room, response) {
    if (room.waiters.size >= MAX_WAITERS_PER_ROOM) {
      throw httpError(503, "This room has too many active connections. Try again shortly.");
    }
    return new Promise((resolve) => {
      let completed = false;
      const finish = () => {
        if (completed) return;
        completed = true;
        clearTimeout(timer);
        room.waiters.delete(finish);
        response.removeListener("close", finish);
        resolve();
      };
      const timer = setTimeout(finish, LONG_POLL_MS);
      room.waiters.add(finish);
      response.once("close", finish);
    });
  }

  const server = http.createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    try {
      const url = new URL(request.url, "http://localhost");
      if (url.pathname === "/api/health" && request.method === "GET") {
        return sendJson(response, 200, { status: "ok" });
      }
      if (url.pathname === "/api/session" && request.method === "POST") {
        const body = await readJson(request);
        const existing = typeof body.token === "string" ? body.token : "";
        if (/^[a-f0-9]{64}$/.test(existing) && sessions.has(existing)) {
          return sendJson(response, 200, { userId: sessions.get(existing), token: existing });
        }
        const token = randomId(32);
        const userId = randomId(16);
        sessions.set(token, userId);
        return sendJson(response, 201, { userId, token });
      }

      if (url.pathname.startsWith("/api/")) {
        const userId = authenticate(request);
        if (url.pathname === "/api/rooms" && request.method === "POST") {
          const body = await readJson(request);
          if (!["cooperative", "competitive"].includes(body.mode)) {
            throw httpError(400, "Choose a valid multiplayer mode.");
          }
          pruneRooms();
          if (rooms.size >= MAX_ROOMS) throw httpError(503, "The server is at its active room limit.");
          const publicCase = sanitizePublicCase(body.publicCase);
          let code;
          for (let attempt = 0; attempt < 8; attempt++) {
            code = Array.from({ length: 6 }, () => ROOM_CODE_ALPHABET[crypto.randomInt(ROOM_CODE_ALPHABET.length)]).join("");
            if (!rooms.has(code)) break;
            code = null;
          }
          if (!code) throw httpError(503, "Could not reserve a unique room code. Please try again.");
          const room = {
            code, host_id: userId, mode: body.mode, status: "lobby",
            public_case: publicCase, final_report: null,
            players: new Map(), revision: 0, waiters: new Set(), updated_at: Date.now()
          };
          rooms.set(code, room);
          room.players.set(userId, {
            user_id: userId, display_name: cleanName(body.displayName), accusation: null,
            score: 0, joined_at: new Date().toISOString()
          });
          changed(room);
          return sendJson(response, 201, publicRoom(room));
        }

        const match = /^\/api\/rooms\/([A-HJ-NP-Z2-9]{6})(?:\/(join|players|updates|accusation))?$/.exec(url.pathname);
        if (!match) throw httpError(404, "Multiplayer endpoint not found.");
        const room = getRoom(match[1]);
        const action = match[2] || "";

        if (!action && request.method === "GET") {
          return sendJson(response, 200, publicRoom(room));
        }
        if (action === "join" && request.method === "POST") {
          const body = await readJson(request);
          const existingPlayer = room.players.get(userId);
          if (!existingPlayer && room.players.size >= MAX_PLAYERS_PER_ROOM) {
            throw httpError(409, "This room is full.");
          }
          const player = existingPlayer || {
            user_id: userId, accusation: null, score: 0, joined_at: new Date().toISOString()
          };
          player.display_name = cleanName(body.displayName);
          room.players.set(userId, player);
          changed(room);
          return sendJson(response, 200, publicRoom(room));
        }
        if (action === "players" && request.method === "GET") {
          requireMember(room, userId);
          const players = Array.from(room.players.values())
            .sort((left, right) => left.joined_at.localeCompare(right.joined_at))
            .map((player) => {
              if (userId === room.host_id || player.user_id === userId) return player;
              return Object.assign({}, player, {
                has_submitted: Boolean(player.accusation),
                accusation: null,
                score: 0
              });
            });
          return sendJson(response, 200, players);
        }
        if (action === "updates" && request.method === "GET") {
          requireMember(room, userId);
          const since = Number(url.searchParams.get("since"));
          if (!Number.isSafeInteger(since) || since < -1) throw httpError(400, "Invalid update cursor.");
          if (room.revision <= since) await waitForChange(room, response);
          if (!response.destroyed) return sendJson(response, 200, { revision: room.revision });
          return;
        }
        if (action === "accusation" && request.method === "PUT") {
          requireMember(room, userId);
          if (room.status !== "playing") throw httpError(409, "Accusations can only be submitted during an active case.");
          const body = await readJson(request);
          const accusation = body.accusation;
          if (!accusation || typeof accusation !== "object" || Array.isArray(accusation) ||
            typeof accusation.accusedId !== "string" || !Array.isArray(accusation.evidenceIds) ||
            !accusation.evidenceIds.every((id) => typeof id === "string") ||
            typeof accusation.reasoning !== "string") {
            throw httpError(400, "Submit a valid accusation.");
          }
          const player = room.players.get(userId);
          player.accusation = {
            accusedId: accusation.accusedId,
            evidenceIds: accusation.evidenceIds.slice(0, 100),
            reasoning: accusation.reasoning.slice(0, 4000),
            hintsUsed: 0
          };
          player.score = 0;
          changed(room);
          return sendJson(response, 200, { ok: true });
        }
        if (!action && request.method === "PATCH") {
          if (room.host_id !== userId) throw httpError(403, "Only the room host can update this room.");
          const body = await readJson(request);
          const keys = Object.keys(body);
          if (!keys.length || keys.some((key) => !["status", "final_report"].includes(key))) {
            throw httpError(400, "Only room status and final report can be updated.");
          }
          const nextStatus = body.status === undefined ? room.status : body.status;
          if (body.status !== undefined) {
            const allowedNext = {
              lobby: ["playing"],
              playing: ["finished"],
              finished: []
            };
            if (!allowedNext[room.status].includes(nextStatus)) {
              throw httpError(409, "That room status transition is not allowed.");
            }
          }
          if (body.final_report !== undefined) {
            if (nextStatus !== "finished" || !body.final_report ||
              typeof body.final_report !== "object" || Array.isArray(body.final_report)) {
              throw httpError(400, "A final report can only be set when closing the case.");
            }
          }
          room.status = nextStatus;
          if (body.final_report !== undefined) {
            room.final_report = body.final_report;
          }
          changed(room);
          return sendJson(response, 200, publicRoom(room));
        }
        throw httpError(405, "Method not allowed.");
      }

      if (request.method !== "GET" && request.method !== "HEAD") {
        throw httpError(405, "Method not allowed.");
      }
      const file = STATIC_FILES.get(decodeURIComponent(url.pathname));
      if (!file) throw httpError(404, "File not found.");
      const contents = await fs.promises.readFile(path.join(root, file[0]));
      response.writeHead(200, {
        "Content-Type": file[1],
        "Content-Length": contents.length,
        "Cache-Control": "no-cache"
      });
      response.end(request.method === "HEAD" ? undefined : contents);
    } catch (error) {
      if (response.headersSent || response.destroyed) return;
      const status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
      if (status === 500) console.error("Multiplayer server error.", error);
      sendJson(response, status, { error: status === 500 ? "The server could not complete the request." : error.message });
    }
  });

  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error("PORT must be an integer between 1 and 65535.");
    process.exitCode = 1;
  } else {
    const host = process.env.HOST || "0.0.0.0";
    createServer().listen(port, host, () => {
      const localHost = host === "0.0.0.0" ? "localhost" : host;
      console.log("CASE CLOSED multiplayer server listening on http://" + localHost + ":" + port);
      if (host === "0.0.0.0") console.log("Network interface binding: " + host);
    });
  }
}

module.exports = { createServer };
