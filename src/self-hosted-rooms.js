(function (root) {
  "use strict";

  const SESSION_KEY = "caseClosedSelfHostedSession";
  let session = null;
  let activeSubscription = null;

  function readSession() {
    if (session) return session;
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); }
    catch (error) { console.error("Could not read multiplayer session.", error); return null; }
  }

  function saveSession(value) {
    session = value;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(value)); }
    catch (error) { console.error("Could not save multiplayer session.", error); }
  }

  async function request(path, options) {
    const currentSession = readSession();
    const headers = Object.assign({ Accept: "application/json" }, options && options.headers);
    if (options && options.body) headers["Content-Type"] = "application/json";
    if (currentSession && currentSession.token) headers.Authorization = "Bearer " + currentSession.token;

    let response;
    try {
      response = await root.fetch(path, Object.assign({}, options, { headers }));
    } catch (error) {
      if (error.name === "AbortError") throw error;
      throw new Error("Could not reach the self-hosted multiplayer server. Open the game from its server URL.");
    }

    let payload = null;
    if (response.status !== 204) {
      try { payload = await response.json(); }
      catch (error) {
        throw new Error("The multiplayer API is unavailable. Start the game with node server.js.");
      }
    }
    if (!response.ok) throw new Error(payload && payload.error ? payload.error : "Multiplayer request failed.");
    return payload;
  }

  async function ensureIdentity() {
    const existing = readSession();
    const value = await request("/api/session", {
      method: "POST",
      body: JSON.stringify({ token: existing && existing.token })
    });
    saveSession(value);
    return value.userId;
  }

  function playerId() {
    const value = readSession();
    return value && value.userId || "";
  }

  async function createRoom(caseData, mode, displayName) {
    await ensureIdentity();
    return request("/api/rooms", {
      method: "POST",
      body: JSON.stringify({ publicCase: caseData, mode, displayName })
    });
  }

  async function getRoom(code) {
    return request("/api/rooms/" + encodeURIComponent(code.toUpperCase()));
  }

  async function joinRoom(code, displayName) {
    await ensureIdentity();
    return request("/api/rooms/" + encodeURIComponent(code.toUpperCase()) + "/join", {
      method: "POST",
      body: JSON.stringify({ displayName })
    });
  }

  async function listPlayers(code) {
    return request("/api/rooms/" + encodeURIComponent(code.toUpperCase()) + "/players");
  }

  function updateRoom(code, updates) {
    return request("/api/rooms/" + encodeURIComponent(code.toUpperCase()), {
      method: "PATCH",
      body: JSON.stringify(updates)
    });
  }

  function submitAccusation(code, accusation) {
    return request("/api/rooms/" + encodeURIComponent(code.toUpperCase()) + "/accusation", {
      method: "PUT",
      body: JSON.stringify({ accusation })
    });
  }

  function subscribe(code, onChange, onError) {
    stopSubscription();
    const controller = new AbortController();
    const normalizedCode = code.toUpperCase();
    let stopped = false;
    let reportedError = false;
    let revision = -1;
    activeSubscription = {
      stop() {
        stopped = true;
        controller.abort();
      }
    };

    async function listen() {
      while (!stopped) {
        try {
          const result = await request(
            "/api/rooms/" + encodeURIComponent(normalizedCode) +
              "/updates?since=" + revision,
            { signal: controller.signal }
          );
          reportedError = false;
          if (result.revision !== revision) {
            revision = result.revision;
            await onChange();
          }
        } catch (error) {
          if (stopped) return;
          if (!reportedError && onError) onError(error);
          reportedError = true;
          await new Promise((resolve) => setTimeout(resolve, 2500));
        }
      }
    }

    listen();
    return stopSubscription;
  }

  function stopSubscription() {
    if (activeSubscription) activeSubscription.stop();
    activeSubscription = null;
  }

  root.SelfHostedRooms = {
    getPlayerId: playerId,
    createRoom, getRoom, joinRoom, listPlayers, updateRoom, submitAccusation,
    subscribe, stopSubscription
  };
})(window);
