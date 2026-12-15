(function (root) {
  "use strict";

  const categories = [
    { name: "Missing object", item: ["the original harbor charter", "a brass astrolabe", "the Marigold ledger", "a sealed cobalt envelope", "the first-edition atlas"], verb: "vanished" },
    { name: "Art theft", item: ["the silvered landscape", "a miniature called The Blue Hour", "the unsigned portrait", "a carved ivory-freewood mask", "the last panel of the North Wall"], verb: "was taken" },
    { name: "Museum mystery", item: ["the moonstone compass", "a ship-in-a-bottle called The Wren", "the curator's field journal", "a replica that was not a replica", "the brass key from Gallery Six"], verb: "went missing" },
    { name: "Missing person", item: ["archivist Elian Vale", "researcher Dr. Rowan Pike", "guide Mara Wren", "lighthouse keeper Theo Ashford", "historian Nadia Bell"], verb: "disappeared without a trace" },
    { name: "Corporate mystery", item: ["the sealed merger draft", "a week of erased tide-gauge data", "the prototype's calibration key", "the board's unsigned minutes", "the midnight payroll ledger"], verb: "was quietly removed" },
    { name: "Mysterious disappearance", item: ["the midnight train's final timetable", "a lighthouse's red signal lens", "the last page of the guest register", "a locked-room music box", "the observatory's star chart"], verb: "disappeared overnight" },
    { name: "Secret identity", item: ["the alias in the guest ledger", "a pair of mismatched calling cards", "the portrait behind the false name", "the telegram signed by nobody", "a passport-sized photograph"], verb: "surfaced under a false name" },
    { name: "Fraud investigation", item: ["the duplicate shipping manifest", "a forged restoration invoice", "the phantom account's ledger", "the altered auction record", "the missing page from the trust"], verb: "was altered" },
    { name: "Locked-room puzzle", item: ["the clockmaker's brass key", "a note inside the sealed conservatory", "the vanished chess piece", "the dry match in the rain-locked room", "the bell that rang from an empty room"], verb: "vanished from a locked room" },
    { name: "Historical mystery", item: ["the map marked with a second north", "a letter from the winter expedition", "the hidden inscription at Greyhaven", "the missing chapter of the town chronicle", "the bronze seal of Alder House"], verb: "was lost to history" }
  ];

  const places = [
    ["Bellweather Museum", "the rain had started just as the west gallery closed"],
    ["The Meridian Hotel", "a storm pinned the last guests inside until dawn"],
    ["Greyhaven Observatory", "the night watch recorded a brief, unexplained blackout"],
    ["North Quay Archive", "the harbor fog swallowed the street lamps before closing"],
    ["The Glasshouse Conservatory", "the evening's charity recital ended ten minutes early"],
    ["Alder House", "the old estate hosted its first gathering in twenty years"],
    ["Larkspur Exchange", "the building's clocks stopped at different minutes"],
    ["The Wrenfield Library", "a power flicker interrupted the reading room's quiet"],
    ["Holloway Station", "the last train left with one carriage unexpectedly empty"],
    ["Cinderbridge Gallery", "the curator had invited a small group for a private viewing"]
  ];
  const firstNames = ["Mara", "Jules", "Theo", "Nadia", "Felix", "Iris", "Adrian", "Cleo", "Silas", "Vera", "Elias", "Noor", "Kit", "Elowen", "Dorian", "Maeve", "Rafi", "Tamsin", "Luca", "Soren", "Imogen", "Basil", "Anika", "Perry"];
  const surnames = ["Ashford", "Bell", "Caldwell", "Doyle", "Ellery", "Finch", "Grey", "Hale", "Ives", "Juniper", "Kestrel", "Lorne", "Morrow", "North", "Orwell", "Pike", "Quill", "Reed", "Sable", "Thorne", "Vale", "Wren", "Yarrow", "Zeller"];
  const roles = ["the curator", "the night archivist", "a visiting restorer", "the building's caretaker", "a private collector", "the event pianist", "the security supervisor", "a local historian", "the donor's assistant", "a courier", "the junior researcher", "the estate's solicitor", "a stage technician", "the facilities manager"];
  const personalities = ["careful and exacting", "warm but evasive", "dryly humorous", "quietly ambitious", "charming under pressure", "methodical to a fault", "restless and observant", "polite, with a guarded streak", "impulsive but sincere", "patient and hard to read", "proud of their reputation", "curious about everyone"];
  const motives = ["a debt they could not repay", "fear that an old mistake would be exposed", "a promise made to a family member", "a chance to protect a fading reputation", "a dispute over who deserved credit", "an attempt to prevent a damaging sale", "a private grievance with the institution", "a plan to replace a lost original", "a desire to settle an inheritance dispute", "a need to hide an embarrassing error"];
  const alibiPlaces = ["the map room", "the south stairwell", "the staff kitchen", "the east corridor", "the reading room", "the loading bay", "the music room", "the glasshouse path", "the clock gallery", "the front vestibule"];
  const evidenceForms = ["a service log", "a visitor's sketch", "a brass key tag", "a torn dispatch slip", "a smudged inventory card", "a camera maintenance note", "a half-finished cup of tea", "a rain-marked coat check", "a pencilled timetable", "a ribbon caught on a latch", "a misplaced floor plan", "a duplicate receipt"];
  const rankNames = ["Rookie", "Observer", "Investigator", "Inspector", "Case Analyst", "Chief Detective", "Master Sleuth"];
  const difficulties = {
    Beginner: { suspects: [4, 5], hints: 3, multiplier: 0.9 },
    Intermediate: { suspects: [5, 6], hints: 2, multiplier: 1 },
    Expert: { suspects: [6, 8], hints: 2, multiplier: 1.2 },
    "Master Detective": { suspects: [8, 10], hints: 1, multiplier: 1.5 }
  };
  const pick = (list, random) => list[Math.floor(random() * list.length)];
  const intBetween = (min, max, random) => min + Math.floor(random() * (max - min + 1));
  const uniquePick = (list, used, random) => {
    const remaining = list.filter((item) => !used.has(item));
    if (!remaining.length) return pick(list, random);
    const item = pick(remaining, random);
    used.add(item);
    return item;
  };
  const titleCase = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
  const uid = () => (root.crypto && root.crypto.randomUUID ? root.crypto.randomUUID() : "case-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10));

  function makeCase(options) {
    const settings = options || {};
    const random = settings.random || Math.random;
    const difficulty = difficulties[settings.difficulty] ? settings.difficulty : "Intermediate";
    const category = settings.category && categories.find((entry) => entry.name === settings.category) || pick(categories, random);
    const place = pick(places, random);
    const suspectCount = settings.suspectCount || intBetween(difficulties[difficulty].suspects[0], difficulties[difficulty].suspects[1], random);
    const usedNames = new Set();
    const suspects = Array.from({ length: suspectCount }, (_, index) => {
      const first = uniquePick(firstNames, usedNames, random);
      const last = uniquePick(surnames, usedNames, random);
      return {
        id: "suspect-" + (index + 1),
        name: first + " " + last,
        role: pick(roles, random),
        personality: pick(personalities, random),
        background: "",
        motive: pick(motives, random),
        alibi: "Says they were in " + pick(alibiPlaces, random) + " during the key window.",
        interview: "",
        interviewClue: "",
        redHerring: false
      };
    });

    // Decide the truth and the culprit's timeline before creating any evidence.
    const culprit = pick(suspects, random);
    const method = pick([
      { clue: "a borrowed staff key", explanation: "used a borrowed staff key" },
      { clue: "an access code copied earlier that evening", explanation: "used an access code copied earlier that evening" },
      { clue: "the scheduled delivery window", explanation: "entered during the scheduled delivery" },
      { clue: "a maintenance passage", explanation: "used a maintenance passage" },
      { clue: "a label swap before closing", explanation: "swapped the label before closing" },
      { clue: "the brief blackout", explanation: "entered during the brief blackout" }
    ], random);
    const motive = culprit.motive;
    const trueWindow = pick(["8:10–8:20 pm", "8:25–8:35 pm", "8:40–8:50 pm", "9:05–9:15 pm", "9:20–9:30 pm"], random);
    const trueLocation = pick(alibiPlaces, random);
    const item = pick(category.item, random);
    const subtleMark = pick(["a crescent of blue wax", "a thread of amber wool", "a trace of cedar polish", "a distinctive square fold", "a pair of fine graphite strokes", "a faint line of green sealing ink"], random);
    culprit.alibi = "Says they were in " + trueLocation + " throughout " + trueWindow + ".";
    culprit.background = titleCase(culprit.role) + " with a reputation for being " + culprit.personality + ". They have worked around " + place[0] + " long enough to know its routines.";
    culprit.redHerring = false;
    for (const suspect of suspects) {
      if (suspect.id !== culprit.id) {
        suspect.background = titleCase(suspect.role) + " who is known to be " + suspect.personality + ". Their connection to " + place[0] + " began " + pick(["last spring", "several years ago", "during the recent renovation", "through a family introduction", "after the winter exhibition"], random) + ".";
        suspect.redHerring = random() < 0.45;
      }
    }

    const opening = [
      "At first, the disappearance looked like an ordinary mistake. Then the inventory, the clock, and three eyewitness accounts refused to agree.",
      "The room was locked, the guest list was short, and everyone insists they remember the evening perfectly. At least one memory has been carefully edited.",
      "No alarms sounded. No window was forced. By morning, one small detail had turned a quiet evening into an investigation.",
      "The official report calls it a clerical error. The people who were there know better; their accounts leave a gap exactly where the truth should be."
    ];
    const plotHooks = [
      "A recent dispute over the object's future gave several people a reason to be nervous.",
      "The building's old routines and new security system do not quite agree about what happened.",
      "A private note found after closing suggests the evening had been planned more carefully than anyone admits.",
      "The gathering brought together people with overlapping histories and very different versions of the same event."
    ];
    const story = [
      place[1].charAt(0).toUpperCase() + place[1].slice(1) + ". By the time the doors reopened, " + item + " " + category.verb + ".",
      pick(opening, random),
      pick(plotHooks, random) + " Your job is to establish who had the access, whose timeline breaks, and which details are only noise."
    ];

    const clues = [
      {
        id: "clue-access",
        title: "Access record",
        type: "Document",
        location: "Back-office file",
        detail: "The " + pick(["key register", "maintenance ledger", "visitor log", "dispatch sheet"], random) + " records " + culprit.name + " entering the relevant area during " + trueWindow + ". The entry method matches " + method.clue + ".",
        importance: "core",
        collected: false
      },
      {
        id: "clue-trace",
        title: "Trace at the scene",
        type: "Physical",
        location: "Near the empty display",
        detail: "Investigators found " + subtleMark + " on the latch. A note in the supply register links that material to " + culprit.name + "'s work station.",
        importance: "core",
        collected: false
      },
      {
        id: "clue-timeline",
        title: "The impossible alibi",
        type: "Timeline",
        location: "Witness statement",
        detail: "A stopped wall clock and a signed delivery receipt independently place " + culprit.name + " away from the claimed " + trueLocation + " during " + trueWindow + ". The alibi cannot cover the full window.",
        importance: "core",
        collected: false
      },
      {
        id: "clue-motive",
        title: "A private reason",
        type: "Correspondence",
        location: "Unsent letter",
        detail: "An unsent note describes " + motive + ". It does not prove a crime by itself, but it explains why one person might take the risk.",
        importance: "supporting",
        collected: false
      },
      {
        id: "clue-mark",
        title: pick(evidenceForms, random),
        type: "Scene detail",
        location: pick(["Under a chair", "Beside the service door", "In the coat room", "On the corridor floor"], random),
        detail: "This detail initially looks suspicious, but the scuff marks show it was moved before the key window. It does not establish who took the item.",
        importance: "red-herring",
        collected: false
      },
      {
        id: "clue-witness",
        title: "A second account",
        type: "Testimony",
        location: "Interview room",
        detail: pick(suspects.filter((suspect) => suspect.id !== culprit.id), random).name + " recalls hearing the service door close during " + trueWindow + ". The observation supports the access record, but the witness did not see who entered.",
        importance: "supporting",
        collected: false
      },
      {
        id: "clue-ledger",
        title: "Inventory discrepancy",
        type: "Forensic",
        location: "Collection register",
        detail: "A faint graphite transfer on the inventory copy matches the pressure pattern on " + culprit.name + "'s signed requisition. It ties the altered entry to the same person who had access.",
        importance: "core",
        collected: false
      }
    ];

    for (const suspect of suspects) {
      const isCulprit = suspect.id === culprit.id;
      suspect.interview = isCulprit
        ? "I was in " + trueLocation + " the entire time. I never went near the display. " + (suspect.personality.includes("charming") ? "Surely the register will confirm that." : "There is nothing more to add.")
        : pick([
          "I did notice the timing was odd. I was " + suspect.alibi.replace(/^Says they were /, "").replace(/\.$/, "") + ".",
          "I have no reason to hide anything. " + titleCase(suspect.role) + " saw me in " + pick(alibiPlaces, random) + " before the doors closed.",
          "People keep asking about the old dispute. It was real, but I had no access to the display after closing.",
          "I heard the service door, but I couldn't see who used it. The hallway light was out."
        ], random);
      suspect.interviewClue = isCulprit
        ? "Their account repeats the same location and window recorded in the impossible alibi."
        : pick([
          "Their statement agrees with the visitor log.",
          "A detail from this interview is corroborated by the second witness.",
          "This lead sounds suspicious, but it falls outside the key time window.",
          "Their account is incomplete; check it against the access record."
        ], random);
    }

    const hints = [
      "Start with the three evidence items marked as primary leads: access, physical trace, and timeline. Look for the one name that appears in all three.",
      "A motive is not proof. Test each alibi against the independent time records, then connect the access clue to the scene trace.",
      "The red-herring item was moved before the critical window. The strongest conclusion comes from corroborating the access log, trace, and timeline."
    ];
    const responsibility = category.name === "Missing person"
      ? "arranged " + item + "'s safe, non-violent disappearance from " + place[0]
      : "took " + item + " from " + place[0];
    const finalExplanation = culprit.name + " " + responsibility + " during " + trueWindow + ". They " + method.explanation + ", motivated by " + motive + ". The access record places them at the scene, the physical trace ties them to the latch, and the independent timeline contradicts their alibi. The inventory transfer corroborates the connection. The misleading scene detail predates the crime and is not proof against anyone.";
    const caseTitle = pick([
      "The " + pick(["Vanishing", "Silent", "Last", "Missing", "Midnight"], random) + " " + titleCase(item),
      "A Matter of " + pick(["Time", "Trust", "Ink", "Access", "Memory"], random),
      "The " + pick(["Bellweather", "North Quay", "Holloway", "Alder House", "Cinderbridge"], random) + " " + pick(["File", "Enigma", "Affair", "Disappearance", "Riddle"], random)
    ], random);

    return {
      id: settings.id || uid(),
      seed: settings.seed || null,
      title: caseTitle,
      category: category.name,
      difficulty,
      location: place[0],
      item,
      createdAt: new Date().toISOString(),
      story,
      suspects,
      clues,
      hints,
      solution: {
        culpritId: culprit.id,
        culpritName: culprit.name,
        method,
        motive,
        timeWindow: trueWindow,
        explanation: finalExplanation,
        coreClueIds: ["clue-access", "clue-trace", "clue-timeline", "clue-ledger"]
      },
      state: { collected: [], interviewed: [], notes: "", hintCount: 0, boardLinks: [], submitted: false }
    };
  }

  function publicCase(caseFile) {
    return {
      id: caseFile.id,
      title: caseFile.title,
      category: caseFile.category,
      difficulty: caseFile.difficulty,
      location: caseFile.location,
      item: caseFile.item,
      story: caseFile.story,
      suspects: caseFile.suspects.map((suspect) => ({
        id: suspect.id, name: suspect.name, role: suspect.role, personality: suspect.personality,
        background: suspect.background, motive: suspect.motive, alibi: suspect.alibi,
        interview: suspect.interview, interviewClue: suspect.interviewClue
      })),
      clues: caseFile.clues.map((clue) => ({
        id: clue.id, title: clue.title, type: clue.type, location: clue.location, detail: clue.detail
      })),
      hints: caseFile.hints
    };
  }

  function seededRandom(seed) {
    let value = 2166136261;
    for (let i = 0; i < String(seed).length; i++) {
      value ^= String(seed).charCodeAt(i);
      value = Math.imul(value, 16777619);
    }
    return function () {
      value += 0x6D2B79F5;
      let n = value;
      n = Math.imul(n ^ (n >>> 15), n | 1);
      n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }

  function validateCase(caseFile) {
    const errors = [];
    if (!caseFile.id || !caseFile.title || !caseFile.solution || !caseFile.solution.culpritId) errors.push("Missing case identity or solution.");
    if (caseFile.suspects.length < 4 || caseFile.suspects.length > 10) errors.push("Suspect count must be between four and ten.");
    if (!caseFile.suspects.some((suspect) => suspect.id === caseFile.solution.culpritId)) errors.push("Culprit must be a listed suspect.");
    if (caseFile.clues.filter((clue) => clue.importance === "core").length < 3) errors.push("At least three core clues are required.");
    if (!caseFile.solution.coreClueIds.every((id) => caseFile.clues.some((clue) => clue.id === id && clue.detail.includes(caseFile.solution.culpritName)))) errors.push("A core clue must independently point to the culprit.");
    if (caseFile.suspects.some((suspect) => !suspect.interview || !suspect.background || !suspect.alibi)) errors.push("Every suspect must have an interview, background, and alibi.");
    return { valid: errors.length === 0, errors };
  }

  const api = { categories, difficulties, rankNames, makeCase, publicCase, seededRandom, validateCase, escapeHtml };
  root.CaseEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
