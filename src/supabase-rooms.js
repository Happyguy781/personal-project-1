(function (root) {
  "use strict";

  const CONFIG_KEY = "caseClosedSupabaseConfig";
  const PLAYER_KEY = "caseClosedPlayerId";
  let client = null;
  let subscription = null;

  function readConfig() {
    try { return JSON.parse(localStorage.getItem(CONFIG_KEY) || "null"); }
    catch (error) { console.error("Could not read multiplayer configuration.", error); return null; }
  }

  function saveConfig(url, key) {
    const config = { url: url.trim().replace(/\/+$/, ""), key: key.trim() };
    let parsedUrl;
    try { parsedUrl = new URL(config.url); }
    catch (error) { parsedUrl = null; }
    if (!parsedUrl || parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password ||
      parsedUrl.pathname !== "/" || parsedUrl.search || parsedUrl.hash || !parsedUrl.hostname || !config.key) {
      throw new Error("Enter a valid Supabase project URL and anon public key.");
    }
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    client = null;
    return config;
  }

  function getClient() {
    const config = readConfig();
    if (!config) throw new Error("Add your Supabase project URL and anon key to enable online rooms.");
    if (!root.supabase || !root.supabase.createClient) throw new Error("The Supabase client did not load. Check your internet connection and reload.");
    if (!client) client = root.supabase.createClient(config.url, config.key);
    return client;
  }

  async function getPlayerId() {
    const supabase = getClient();
    let result = await supabase.auth.getSession();
    if (result.error) throw result.error;
    if (!result.data.session) {
      result = await supabase.auth.signInAnonymously();
      if (result.error) throw new Error("Enable anonymous sign-ins in Supabase Authentication before creating a room.");
    }
    return result.data.session ? result.data.session.user.id : (await supabase.auth.getUser()).data.user.id;
  }

  function playerId() {
    try { return localStorage.getItem(PLAYER_KEY) || ""; }
    catch (error) { console.error("Could not read player identity.", error); return ""; }
  }

  async function ensureIdentity() {
    const id = await getPlayerId();
    try { localStorage.setItem(PLAYER_KEY, id); }
    catch (error) { console.error("Could not save player identity.", error); }
    return id;
  }

  function makeCode() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const values = new Uint32Array(6);
    root.crypto.getRandomValues(values);
    return Array.from(values, (value) => alphabet[value % alphabet.length]).join("");
  }

  async function createRoom(caseData, mode, displayName) {
    const supabase = getClient();
    const hostId = await ensureIdentity();
    for (let attempt = 0; attempt < 4; attempt++) {
      const code = makeCode();
      const { error } = await supabase.from("case_rooms").insert({
        code, host_id: hostId, mode, status: "lobby", public_case: caseData
      });
      if (!error) {
        await joinRoom(code, displayName);
        return { code, hostId, mode, status: "lobby", public_case: caseData };
      }
      if (error.code !== "23505") throw error;
    }
    throw new Error("Could not reserve a unique room code. Please try again.");
  }

  async function getRoom(code) {
    const { data, error } = await getClient().rpc("get_case_room", { room_code_input: code.toUpperCase() });
    if (error) throw error;
    if (!data) throw new Error("No room found with that code.");
    return data;
  }

  async function joinRoom(code, displayName) {
    const supabase = getClient();
    const id = await ensureIdentity();
    const room = await getRoom(code);
    const { data: existing, error: lookupError } = await supabase.from("case_players")
      .select("user_id").eq("room_code", room.code).eq("user_id", id).maybeSingle();
    if (lookupError) throw lookupError;
    const operation = existing
      ? supabase.from("case_players").update({ display_name: displayName.trim() || "Detective" }).eq("room_code", room.code).eq("user_id", id)
      : supabase.from("case_players").insert({
        room_code: room.code, user_id: id, display_name: displayName.trim() || "Detective",
        accusation: null, score: 0
      });
    const { error } = await operation;
    if (error) throw error;
    return room;
  }

  async function listPlayers(code) {
    const { data, error } = await getClient().from("case_players")
      .select("user_id, display_name, accusation, score, joined_at")
      .eq("room_code", code.toUpperCase()).order("joined_at");
    if (error) throw error;
    return data || [];
  }

  async function updateRoom(code, updates) {
    const { data, error } = await getClient().from("case_rooms").update(updates)
      .eq("code", code.toUpperCase()).select("code, host_id, mode, status, public_case, final_report").single();
    if (error) throw error;
    return data;
  }

  async function submitAccusation(code, accusation) {
    const { error } = await getClient().from("case_players").update({
      accusation, score: 0
    }).eq("room_code", code.toUpperCase()).eq("user_id", await ensureIdentity());
    if (error) throw error;
  }

  function subscribe(code, onChange) {
    stopSubscription();
    const supabase = getClient();
    subscription = supabase.channel("case-room-" + code.toUpperCase())
      .on("postgres_changes", { event: "*", schema: "public", table: "case_rooms", filter: "code=eq." + code.toUpperCase() }, onChange)
      .on("postgres_changes", { event: "*", schema: "public", table: "case_players", filter: "room_code=eq." + code.toUpperCase() }, onChange)
      .subscribe();
    return stopSubscription;
  }

  function stopSubscription() {
    if (subscription && client) client.removeChannel(subscription);
    subscription = null;
  }

  root.SupabaseRooms = {
    readConfig, saveConfig, configured: () => Boolean(readConfig()), getPlayerId: () => playerId(),
    createRoom, getRoom, joinRoom, listPlayers, updateRoom, submitAccusation,
    subscribe, stopSubscription
  };
})(window);
