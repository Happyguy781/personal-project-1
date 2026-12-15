"use strict";

const assert = require("node:assert/strict");
const { createServer } = require("../server.js");
const { makeCase, publicCase } = require("../src/case-engine.js");

async function main() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const origin = "http://127.0.0.1:" + address.port;

  async function call(path, options) {
    const config = options || {};
    const headers = { Accept: "application/json" };
    if (config.token) headers.Authorization = "Bearer " + config.token;
    if (config.body) headers["Content-Type"] = "application/json";
    const response = await fetch(origin + path, {
      method: config.method || "GET",
      headers,
      body: config.body ? JSON.stringify(config.body) : undefined
    });
    const body = await response.json();
    return { status: response.status, body };
  }

  try {
    const gamePage = await fetch(origin + "/");
    assert.equal(gamePage.status, 200);
    assert.match(gamePage.headers.get("content-type"), /text\/html/);

    const hostSession = await call("/api/session", { method: "POST" });
    assert.equal(hostSession.status, 201);
    const hostToken = hostSession.body.token;
    const gameCase = publicCase(makeCase());
    gameCase.solution = { culpritName: "must not be published" };
    const created = await call("/api/rooms", {
      method: "POST",
      token: hostToken,
      body: { mode: "cooperative", displayName: "Host", publicCase: gameCase }
    });
    assert.equal(created.status, 201);
    const code = created.body.code;
    assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(Object.hasOwn(created.body.public_case, "solution"), false);
    assert.equal(Object.hasOwn(created.body.public_case.suspects[0], "redHerring"), false);

    const guestSession = await call("/api/session", { method: "POST" });
    const guestToken = guestSession.body.token;
    const blockedList = await call("/api/rooms/" + code + "/players", { token: guestToken });
    assert.equal(blockedList.status, 403);
    const invalidFinish = await call("/api/rooms/" + code, {
      method: "PATCH",
      token: hostToken,
      body: { status: "playing", final_report: { results: [] } }
    });
    assert.equal(invalidFinish.status, 400);
    const unchangedRoom = await call("/api/rooms/" + code, { token: hostToken });
    assert.equal(unchangedRoom.body.status, "lobby");
    const joined = await call("/api/rooms/" + code + "/join", {
      method: "POST", token: guestToken, body: { displayName: "Guest" }
    });
    assert.equal(joined.status, 200);

    const players = await call("/api/rooms/" + code + "/players", { token: hostToken });
    assert.equal(players.status, 200);
    assert.deepEqual(players.body.map((player) => player.display_name), ["Host", "Guest"]);

    const guestStart = await call("/api/rooms/" + code, {
      method: "PATCH", token: guestToken, body: { status: "playing" }
    });
    assert.equal(guestStart.status, 403);
    const started = await call("/api/rooms/" + code, {
      method: "PATCH", token: hostToken, body: { status: "playing" }
    });
    assert.equal(started.status, 200);

    const pendingUpdate = call("/api/rooms/" + code + "/updates?since=3", { token: hostToken });
    const accusation = await call("/api/rooms/" + code + "/accusation", {
      method: "PUT",
      token: guestToken,
      body: { accusation: { accusedId: "suspect-1", evidenceIds: ["clue-1"], reasoning: "Test reasoning" } }
    });
    assert.equal(accusation.status, 200);
    const update = await pendingUpdate;
    assert.equal(update.status, 200);
    assert.equal(update.body.revision, 4);
    const guestView = await call("/api/rooms/" + code + "/players", { token: guestToken });
    const hostAsSeenByGuest = guestView.body.find((player) => player.display_name === "Host");
    const guestAsSeenByGuest = guestView.body.find((player) => player.display_name === "Guest");
    assert.equal(hostAsSeenByGuest.accusation, null);
    assert.equal(guestAsSeenByGuest.accusation.accusedId, "suspect-1");

    const report = await call("/api/rooms/" + code, {
      method: "PATCH",
      token: hostToken,
      body: { status: "finished", final_report: { results: [] } }
    });
    assert.equal(report.status, 200);
    assert.equal(report.body.status, "finished");

    const exposedServer = await fetch(origin + "/server.js");
    assert.equal(exposedServer.status, 404);
    console.log("Passed: self-hosted rooms authenticate guests, protect host actions, publish sanitized cases, and deliver live updates.");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
