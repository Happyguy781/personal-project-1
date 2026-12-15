(function (root) {
  "use strict";

  const CONFIG_KEY = "caseClosedFirebaseConfig";
  const PLAYER_KEY = "caseClosedFirebasePlayerId";
  let app = null;
  let db = null;
  let auth = null;
  let subscriptions = [];

  function readConfig() {
    try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || "null"); }
    catch (error) { console.error("Could not read multiplayer configuration.", error); return null; }
  }

  function saveConfig(apiKey, authDomain, projectId, appId) {
    const config = {
      apiKey: apiKey.trim(),
      authDomain: authDomain.trim(),
      projectId: projectId.trim(),
      appId: appId.trim()
    };
    if (!config.apiKey || !config.appId ||
      !/^[a-z0-9][a-z0-9-]{4,28}[a-z0-9]$/.test(config.projectId) ||
      !/^[a-z0-9.-]+$/.test(config.authDomain)) {
      throw new Error("Enter a valid Firebase API key, auth domain, project ID, and app ID.");
    }
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    stopSubscription();
    db = null;
    auth = null;
    app = null;
    return config;
  }

  function getServices() {
    const config = readConfig();
    if (!config) throw new Error("Add your Firebase web app configuration to enable online rooms.");
    if (!root.firebase || !root.firebase.initializeApp || !root.firebase.firestore) {
      throw new Error("The Firebase SDK did not load. Check your internet connection and reload.");
    }
    if (!app) {
      const serializedConfig = JSON.stringify(config);
      let configHash = 0;
      for (let index = 0; index < serializedConfig.length; index++) {
        configHash = (configHash * 31 + serializedConfig.charCodeAt(index)) | 0;
      }
      const appName = "caseClosed-" + (configHash >>> 0);
      app = root.firebase.apps.find((entry) => entry.name === appName) ||
        root.firebase.initializeApp(config, appName);
      auth = app.auth();
      db = app.firestore();
    }
    return { auth, db };
  }

  async function ensureIdentity() {
    const services = getServices();
    if (!services.auth.currentUser) {
      try { await services.auth.signInAnonymously(); }
      catch (error) {
        throw new Error("Could not sign in anonymously. Enable Anonymous sign-in in Firebase Authentication. " +
          (error && error.message ? error.message : String(error)));
      }
    }
    const id = services.auth.currentUser.uid;
    try { localStorage.setItem(PLAYER_KEY, id); }
    catch (error) { console.error("Could not save player identity.", error); }
    return id;
  }

  function playerId() {
    try { return localStorage.getItem(PLAYER_KEY) || ""; }
    catch (error) { console.error("Could not read player identity.", error); return ""; }
  }

  function makeCode() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const values = new Uint32Array(6);
    root.crypto.getRandomValues(values);
    return Array.from(values, (value) => alphabet[value % alphabet.length]).join("");
  }

  function roomReference(code) {
    return getServices().db.collection("rooms").doc(code.toUpperCase());
  }

  async function createRoom(caseData, mode, displayName) {
    const services = getServices();
    const hostId = await ensureIdentity();
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = makeCode();
      const room = {
        code, host_id: hostId, mode, status: "lobby", public_case: caseData, final_report: null
      };
      try {
        await services.db.runTransaction(async (transaction) => {
          const reference = services.db.collection("rooms").doc(code);
          const snapshot = await transaction.get(reference);
          if (snapshot.exists) throw new Error("ROOM_CODE_TAKEN");
          transaction.set(reference, room);
        });
        await joinRoom(code, displayName);
        return room;
      } catch (error) {
        if (error.message !== "ROOM_CODE_TAKEN") throw error;
      }
    }
    throw new Error("Could not reserve a unique room code. Please try again.");
  }

  async function getRoom(code) {
    const snapshot = await roomReference(code).get();
    if (!snapshot.exists) throw new Error("No room found with that code.");
    return snapshot.data();
  }

  async function joinRoom(code, displayName) {
    const services = getServices();
    const id = await ensureIdentity();
    const room = await getRoom(code);
    const playerRef = roomReference(room.code).collection("players").doc(id);
    const existing = await playerRef.get();
    const player = {
      user_id: id,
      display_name: displayName.trim() || "Detective",
      accusation: existing.exists ? existing.data().accusation || null : null,
      score: existing.exists ? existing.data().score || 0 : 0
    };
    if (!existing.exists) player.joined_at = root.firebase.firestore.FieldValue.serverTimestamp();
    await playerRef.set(player, { merge: true });
    return room;
  }

  async function listPlayers(code) {
    const snapshot = await roomReference(code).collection("players").orderBy("joined_at").get();
    return snapshot.docs.map((document) => document.data());
  }

  async function updateRoom(code, updates) {
    const reference = roomReference(code);
    await reference.update(updates);
    return getRoom(code);
  }

  async function submitAccusation(code, accusation) {
    const id = await ensureIdentity();
    await roomReference(code).collection("players").doc(id).update({ accusation, score: 0 });
  }

  function subscribe(code, onChange, onError) {
    stopSubscription();
    const room = roomReference(code);
    const players = room.collection("players");
    const handleError = onError || ((error) => console.error("Multiplayer listener failed.", error));
    subscriptions = [
      room.onSnapshot(onChange, handleError),
      players.onSnapshot(onChange, handleError)
    ];
    return stopSubscription;
  }

  function stopSubscription() {
    subscriptions.forEach((unsubscribe) => unsubscribe());
    subscriptions = [];
  }

  root.FirebaseRooms = {
    readConfig, saveConfig, configured: () => Boolean(readConfig()), getPlayerId: () => playerId(),
    createRoom, getRoom, joinRoom, listPlayers, updateRoom, submitAccusation,
    subscribe, stopSubscription
  };
})(window);
