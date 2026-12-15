(function () {
  "use strict";

  const STORAGE_KEY = "caseClosedSaveV1";
  const content = document.getElementById("app-content");
  const modal = document.getElementById("modal");
  const modalContent = document.getElementById("modal-content");
  const sectionTitles = {
    case: "ACTIVE CASE", evidence: "EVIDENCE BOARD", suspects: "SUSPECTS",
    notebook: "DETECTIVE'S NOTES", records: "CASE RECORDS", multiplayer: "MULTIPLAYER"
  };
  const defaultSave = {
    version: 1,
    profile: { name: "Detective", xp: 0 },
    stats: { solved: 0, attempted: 0, dailySolved: 0, categories: [] },
    achievements: [],
    history: [],
    currentCase: null,
    dailyCase: null,
    multiplayer: { code: "", hostId: "", hostCase: null, mode: "cooperative", room: null, players: [] }
  };
  let save = loadSave();
  let activeView = "case";
  let remoteUnsubscribe = null;
  let toastTimer = null;

  function cloneSave(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return cloneSave(defaultSave);
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || parsed.version !== 1) return cloneSave(defaultSave);
      return Object.assign(cloneSave(defaultSave), parsed, {
        profile: Object.assign({}, defaultSave.profile, parsed.profile || {}),
        stats: Object.assign({}, defaultSave.stats, parsed.stats || {}),
        multiplayer: Object.assign({}, defaultSave.multiplayer, parsed.multiplayer || {})
      });
    } catch (error) {
      console.error("Could not load saved detective progress.", error);
      return cloneSave(defaultSave);
    }
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
      document.getElementById("save-status").textContent = "PROGRESS SAVES AUTOMATICALLY";
    } catch (error) {
      console.error("Could not save detective progress.", error);
      document.getElementById("save-status").textContent = "SAVE FAILED — CHECK BROWSER STORAGE";
      notify("Your browser could not save progress. Check storage permissions or available space.");
    }
    updateProfile();
  }

  function notify(message) {
    const old = document.querySelector(".toast");
    if (old) old.remove();
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.textContent = message;
    document.body.appendChild(toast);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.remove(), 3600);
  }

  function esc(value) { return CaseEngine.escapeHtml(value == null ? "" : value); }
  function initials(name) {
    return String(name || "Detective").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join("") || "DC";
  }

  function updateProfile() {
    const xp = Math.max(0, save.profile.xp || 0);
    const ranks = [
      { name: "Rookie", min: 0 }, { name: "Observer", min: 100 }, { name: "Investigator", min: 260 },
      { name: "Inspector", min: 500 }, { name: "Case Analyst", min: 850 }, { name: "Chief Detective", min: 1300 },
      { name: "Master Sleuth", min: 1900 }
    ];
    let rankIndex = 0;
    for (let i = 0; i < ranks.length; i++) if (xp >= ranks[i].min) rankIndex = i;
    const next = ranks[Math.min(rankIndex + 1, ranks.length - 1)];
    document.getElementById("rank-label").textContent = ranks[rankIndex].name;
    document.getElementById("rank-level").textContent = "LV " + String(rankIndex + 1).padStart(2, "0");
    document.getElementById("xp-count").textContent = xp;
    document.getElementById("xp-next").textContent = rankIndex === ranks.length - 1 ? "/ MAX RANK" : "/ " + next.min + " to next rank";
    const span = next.min === ranks[rankIndex].min ? 100 : Math.min(100, ((xp - ranks[rankIndex].min) / (next.min - ranks[rankIndex].min)) * 100);
    document.getElementById("xp-progress").style.width = span + "%";
    document.getElementById("detective-name").textContent = save.profile.name || "Detective";
    document.getElementById("avatar-initials").textContent = initials(save.profile.name);
    document.getElementById("nav-case-count").textContent = save.currentCase && !save.currentCase.state.submitted ? "01" : "00";
  }

  function createNewCase(options) {
    if (save.currentCase && !save.currentCase.state.submitted) {
      archiveCase(save.currentCase, false, 0);
    }
    const config = options || {};
    let next = CaseEngine.makeCase(config);
    if (!config.seed) {
      const seen = new Set(save.history.map((entry) => [entry.title, entry.category, entry.location].join("|")));
      for (let attempt = 0; attempt < 20 && seen.has([next.title, next.category, next.location].join("|")); attempt++) {
        next = CaseEngine.makeCase(config);
      }
    }
    save.currentCase = next;
    persist();
    setView("case");
    notify("New case opened: " + save.currentCase.title);
  }

  function archiveCase(caseFile, solved, score) {
    const existing = save.history.find((entry) => entry.id === caseFile.id);
    if (existing) {
      existing.solved = Boolean(solved || existing.solved);
      existing.score = score || existing.score || 0;
      existing.caseData = JSON.parse(JSON.stringify(caseFile));
      existing.date = new Date().toISOString();
      return existing;
    }
    const record = {
      id: caseFile.id, title: caseFile.title, category: caseFile.category, difficulty: caseFile.difficulty,
      location: caseFile.location, solved: Boolean(solved), score: score || 0, date: new Date().toISOString(),
      daily: Boolean(caseFile.seed && caseFile.seed.indexOf("daily-") === 0),
      caseData: JSON.parse(JSON.stringify(caseFile))
    };
    save.history.unshift(record);
    save.stats.attempted = save.history.length;
    return record;
  }

  function startDaily() {
    const day = new Date().toISOString().slice(0, 10);
    if (save.dailyCase && save.dailyCase.seed === "daily-" + day && save.dailyCase.state) {
      save.currentCase = save.dailyCase;
      persist();
      setView("case");
      notify(save.dailyCase.state.submitted ? "Today's daily mystery is already on record." : "Resuming today's daily mystery.");
      return;
    }
    createNewCase({
      seed: "daily-" + day,
      id: "daily-" + day,
      random: CaseEngine.seededRandom("daily-" + day),
      difficulty: "Expert"
    });
    save.dailyCase = save.currentCase;
    persist();
    notify("Daily mystery ready. The same case is served all day.");
  }

  function setView(view) {
    activeView = view;
    document.querySelectorAll(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.view === view));
    document.getElementById("topbar-section").textContent = sectionTitles[view] || "ACTIVE CASE";
    render();
  }

  function render() {
    content.innerHTML = ({
      case: renderCase,
      evidence: renderEvidence,
      suspects: renderSuspects,
      notebook: renderNotebook,
      records: renderRecords,
      multiplayer: renderMultiplayer
    }[activeView] || renderCase)();
    content.classList.remove("hidden");
  }

  function renderCase() {
    if (!save.currentCase) return '<div class="empty-state">No active file. Open a new investigation to get started.<br><br><button class="button primary" data-action="new-case">Open a new case</button></div>';
    const c = save.currentCase;
    const collected = c.state.collected.length;
    const interviews = c.state.interviewed.length;
    const location = c.location;
    return `
      <section class="case-banner">
        <div class="case-banner-main">
          <div class="eyebrow">${esc(c.category)} &nbsp; / &nbsp; ${esc(c.difficulty)}</div>
          <h1>${esc(c.title)}</h1>
          <p class="intro-line">${esc(c.story[0])}</p>
          <div class="case-meta"><span>⌖ <b>${esc(location)}</b></span><span>♙ <b>${c.suspects.length} persons of interest</b></span><span>◈ <b>${c.clues.length} evidence items</b></span></div>
        </div>
        <div class="banner-side"><div class="case-stamp">OPEN<br>CASE</div><small>FILE NO. ${esc(c.id.slice(0, 8).toUpperCase())}</small></div>
      </section>
      <section class="overview-grid">
        <article class="panel">
          <div class="panel-head"><h2>Case briefing</h2><span class="panel-kicker">FIELD REPORT</span></div>
          <div class="panel-body">${c.story.map((paragraph) => `<p class="case-story">${esc(paragraph)}</p>`).join("")}
            <div class="case-actions">
              <button class="button primary" data-view="evidence">◈ Examine evidence</button>
              <button class="button" data-view="suspects">♙ Interview suspects</button>
              <button class="button quiet" data-action="hint">Get a hint</button>
            </div>
            <div id="hint-box" class="hint-box ${c.state.lastHint ? "show" : ""}">${esc(c.state.lastHint || "")}</div>
          </div>
        </article>
        <aside class="panel">
          <div class="panel-head"><h2>Investigation status</h2><span class="panel-kicker">IN PROGRESS</span></div>
          <div class="panel-body"><div class="progress-list">
            <div class="progress-item"><span class="progress-icon">◈</span>Evidence collected <b>${collected} / ${c.clues.length}</b></div>
            <div class="progress-item"><span class="progress-icon">♙</span>Interviews completed <b>${interviews} / ${c.suspects.length}</b></div>
            <div class="progress-item"><span class="progress-icon">⌗</span>Evidence connections <b>${c.state.boardLinks.length}</b></div>
          </div></div>
        </aside>
      </section>
      <section class="section-spacer">
        <div class="page-head"><div><div class="eyebrow">THE EVIDENCE</div><h2 class="section-title">Scene discoveries</h2></div><button class="button quiet" data-view="evidence">Open evidence board →</button></div>
        <div class="evidence-grid">${c.clues.slice(0, 3).map((clue) => evidenceCard(c, clue)).join("")}</div>
      </section>
      <section class="section-spacer">
        <div class="page-head"><div><div class="eyebrow">PERSONS OF INTEREST</div><h2 class="section-title">Meet the suspects</h2></div><button class="button quiet" data-view="suspects">Review all ${c.suspects.length} →</button></div>
        <div class="suspect-grid">${c.suspects.slice(0, 3).map(suspectCard).join("")}</div>
      </section>
      ${c.state.submitted ? renderReport(c) : renderAccusation(c)}
    `;
  }

  function evidenceCard(c, clue) {
    const collected = c.state.collected.includes(clue.id);
    return `<article class="evidence-card ${collected ? "collected" : ""}" data-action="collect" data-id="${esc(clue.id)}" tabindex="0" role="button" aria-label="${collected ? "Collected" : "Collect"} ${esc(clue.title)}">
      <div class="evidence-type">${esc(clue.type)}</div><h3>${esc(clue.title)}</h3><p>${esc(clue.detail)}</p>
      <div class="evidence-footer"><span>${esc(clue.location)}</span><span class="${collected ? "collected-tag" : ""}">${collected ? "✓ COLLECTED" : "+ ADD TO FILE"}</span></div>
    </article>`;
  }

  function suspectCard(suspect) {
    return `<article class="suspect-card">
      <div class="suspect-top"><span class="suspect-avatar">${esc(initials(suspect.name))}</span><div><h3>${esc(suspect.name)}</h3><small>${esc(suspect.role)}</small></div></div>
      <p>${esc(suspect.background)}</p>
      <div class="suspect-tags"><span class="tag">${esc(suspect.personality)}</span></div>
      <button class="button quiet" data-view="suspects" data-suspect="${esc(suspect.id)}" style="margin-top:12px;min-height:31px;padding:0 10px;font-size:10px">Open interview →</button>
    </article>`;
  }

  function renderEvidence() {
    const c = save.currentCase;
    if (!c) return '<div class="empty-state">Open a case before examining evidence.</div>';
    const collected = c.state.collected;
    return `<div class="page-head"><div><div class="eyebrow">INVESTIGATION / MATERIAL EVIDENCE</div><h1>Evidence board</h1><p class="intro-line">Collect the clues, compare what they establish, and connect related discoveries.</p></div><button class="button" data-view="case">← Case file</button></div>
      <div class="panel"><div class="panel-head"><h2>Case ${esc(c.id.slice(0, 8).toUpperCase())}</h2><span class="panel-kicker">${collected.length} / ${c.clues.length} COLLECTED</span></div>
        <div class="panel-body">
          <div class="clue-board">
            <div class="board-instructions">Select any two collected evidence cards below, then choose <b>Connect selected</b> to record a theory on your board. A connection is your own reasoning, not automatic proof.</div>
            <div class="board-cards">${collected.map((id) => c.clues.find((clue) => clue.id === id)).filter(Boolean).map((clue) => `<label class="board-card"><input type="checkbox" class="board-select" value="${esc(clue.id)}"><small>${esc(clue.type)} · ${esc(clue.location)}</small><b>${esc(clue.title)}</b></label>`).join("") || '<div class="empty-state" style="width:100%">Collect evidence below to pin it to your board.</div>'}</div>
            <div class="button-row" style="margin-top:17px"><button class="button" data-action="connect-clues" ${collected.length < 2 ? "disabled" : ""}>＋ Connect selected</button></div>
            <div class="connection-list">${c.state.boardLinks.map((link) => {
              const a = c.clues.find((clue) => clue.id === link[0]);
              const b = c.clues.find((clue) => clue.id === link[1]);
              return a && b ? `<div class="connection">${esc(a.title)} ↔ ${esc(b.title)}</div>` : "";
            }).join("") || '<span class="notes-help">No connections recorded yet.</span>'}</div>
          </div>
        </div>
      </div>
      <section class="section-spacer"><h2 class="section-title">All discovered evidence</h2><div class="evidence-grid">${c.clues.map((clue) => evidenceCard(c, clue)).join("")}</div></section>`;
  }

  function renderSuspects() {
    const c = save.currentCase;
    if (!c) return '<div class="empty-state">Open a case before reviewing suspects.</div>';
    return `<div class="page-head"><div><div class="eyebrow">INVESTIGATION / INTERVIEWS</div><h1>Persons of interest</h1><p class="intro-line">Every account matters. Compare motives and alibis against what the evidence can actually prove.</p></div><button class="button" data-view="case">← Case file</button></div>
      <div class="suspect-grid">${c.suspects.map(suspectCard).join("")}</div>
      <section class="section-spacer"><h2 class="section-title">Interview room</h2><div class="interview-list">${c.suspects.map((suspect) => {
        const interviewed = c.state.interviewed.includes(suspect.id);
        return `<article class="interview-item" id="interview-${esc(suspect.id)}">
          <button class="interview-button" data-action="interview" data-id="${esc(suspect.id)}">
            <span class="suspect-avatar">${esc(initials(suspect.name))}</span><span><b>${esc(suspect.name)}</b><br><small class="panel-kicker">${esc(suspect.role)} · ${interviewed ? "INTERVIEW FILED" : "NOT YET INTERVIEWED"}</small></span><span class="expand">${interviewed ? "−" : "+"}</span>
          </button>
          <div class="interview-detail"><div class="dialogue"><b>${esc(suspect.name)}:</b> “${esc(suspect.interview)}”</div><div class="interview-clue">↳ ${esc(suspect.interviewClue)}</div><p class="notes-help" style="margin:10px 0 0">Alibi: ${esc(suspect.alibi)} Motive: ${esc(suspect.motive)}.</p></div>
        </article>`;
      }).join("")}</div></section>`;
  }

  function renderNotebook() {
    const c = save.currentCase;
    if (!c) return '<div class="empty-state">Open a case to start a detective notebook.</div>';
    return `<div class="page-head"><div><div class="eyebrow">INVESTIGATION / WORKING NOTES</div><h1>Detective's notes</h1><p class="intro-line">Your notes save automatically in this browser.</p></div><button class="button" data-view="case">← Case file</button></div>
      <div class="overview-grid">
        <section class="panel"><div class="panel-head"><h2>Field notebook</h2><span class="panel-kicker">PRIVATE NOTES</span></div><div class="panel-body">
          <label class="field-label" for="notebook-notes">Observations, timeline, questions, theories</label>
          <textarea id="notebook-notes" class="notes-area" placeholder="What doesn't add up?">${esc(c.state.notes)}</textarea>
          <p class="notes-help" style="margin:10px 0 0">This notebook is private to this browser and is not shared with other room players.</p>
        </div></section>
        <section class="panel"><div class="panel-head"><h2>Hint desk</h2><span class="panel-kicker">HINTS USED: ${c.state.hintCount}</span></div><div class="panel-body">
          <p class="notes-help">Hints reveal progressively stronger nudges. Using them reduces your final score.</p>
          <button class="button" data-action="hint" ${c.state.hintCount >= c.hints.length ? "disabled" : ""}>Request next hint</button>
          <div class="hint-box ${c.state.hintCount ? "show" : ""}">${c.state.hintCount ? esc(c.hints[Math.min(c.state.hintCount - 1, c.hints.length - 1)]) : "No hints revealed yet."}</div>
        </div></section>
      </div>
      <section class="section-spacer"><div class="panel"><div class="panel-head"><h2>Evidence connections</h2><button class="button quiet" data-view="evidence">Open evidence board →</button></div><div class="panel-body">
        ${c.state.boardLinks.length ? `<div class="connection-list">${c.state.boardLinks.map((link) => {
          const a = c.clues.find((clue) => clue.id === link[0]);
          const b = c.clues.find((clue) => clue.id === link[1]);
          return a && b ? `<div class="connection">${esc(a.title)} ↔ ${esc(b.title)}</div>` : "";
        }).join("")}</div>` : '<p class="notes-help">You have not connected any evidence yet.</p>'}
      </div></div></section>`;
  }

  function renderAccusation(c) {
    return `<section class="section-spacer accusation-box">
      <div class="eyebrow">WHEN YOU'RE READY</div><h2 style="margin:8px 0">Make your accusation</h2>
      <p class="notes-help">Choose a suspect, cite evidence that supports your conclusion, and explain your reasoning. You can continue investigating before submitting.</p>
      <form id="accusation-form">
        <div class="field-group"><label class="field-label" for="accused">Who is responsible?</label><select class="field" id="accused" name="accused" required><option value="">Select a suspect</option>${c.suspects.map((suspect) => `<option value="${esc(suspect.id)}">${esc(suspect.name)} — ${esc(suspect.role)}</option>`).join("")}</select></div>
        <div class="field-group"><span class="field-label">Which evidence supports your case?</span><div class="evidence-checks">${c.clues.filter((clue) => c.state.collected.includes(clue.id)).map((clue) => `<label class="evidence-check"><input type="checkbox" name="evidence" value="${esc(clue.id)}"><span>${esc(clue.title)}</span></label>`).join("") || '<span class="notes-help">Collect some evidence before submitting an accusation.</span>'}</div></div>
        <div class="field-group"><label class="field-label" for="reasoning">Explain your reasoning</label><textarea class="field" id="reasoning" name="reasoning" minlength="12" placeholder="Describe how the clues fit together..." required></textarea></div>
        <button class="button primary" type="submit">Submit final accusation →</button>
      </form>
    </section>`;
  }

  function calculateScore(c, accusedId, evidenceIds, reasoning) {
    const correct = accusedId === c.solution.culpritId;
    const coreCollected = c.solution.coreClueIds.filter((id) => evidenceIds.includes(id)).length;
    const explanationBonus = reasoning.trim().length >= 35 ? 10 : 0;
    const linksBonus = Math.min(10, c.state.boardLinks.length * 3);
    const base = correct ? 50 + coreCollected * 8 + explanationBonus + linksBonus : Math.min(12, Math.floor(reasoning.trim().length / 10));
    const hintPenalty = c.state.hintCount * 8;
    const raw = Math.max(0, Math.round((base - hintPenalty) * CaseEngine.difficulties[c.difficulty].multiplier));
    return { correct, score: Math.min(100, raw), coreCollected, explanationBonus, linksBonus, hintPenalty };
  }

  function renderReport(c) {
    const result = c.state.result;
    if (!result) return "";
    const culprit = c.solution.culpritName;
    return `<section class="section-spacer" id="case-report">
      <div class="page-head"><div><div class="eyebrow">CASE CLOSED / OFFICIAL FINDING</div><h2 class="section-title">Investigation report</h2></div><span class="tag gold">${result.correct ? "SOLVED" : "UNSOLVED"}</span></div>
      <div class="report-score"><div class="score-ring">${result.score}<small>/ 100</small></div><div><div class="report-verdict">${result.correct ? "Correctly identified." : "The evidence points elsewhere."}</div><p class="report-copy">Responsible party: <b>${esc(culprit)}</b>. You earned <b>${result.xpAward} XP</b>. ${result.correct ? "Your case was strengthened by " + result.coreCollected + " primary clues." : "The final explanation below shows how the clues fit together."}</p></div></div>
      <div class="overview-grid"><section class="panel"><div class="panel-head"><h2>Solution and explanation</h2><span class="panel-kicker">ANSWER KEY</span></div><div class="panel-body"><p class="case-story">${esc(c.solution.explanation)}</p></div></section>
      <section class="panel"><div class="panel-head"><h2>Scoring breakdown</h2></div><div class="panel-body"><div class="progress-list">
        <div class="progress-item"><span class="progress-icon">${result.correct ? "✓" : "×"}</span>Correct culprit <b>${result.correct ? "+50" : "+0"}</b></div>
        <div class="progress-item"><span class="progress-icon">◈</span>Primary clues cited <b>${result.coreCollected} / ${c.solution.coreClueIds.length}</b></div>
        <div class="progress-item"><span class="progress-icon">⌗</span>Hints used <b>−${result.hintPenalty}</b></div>
      </div></div></section></div>
      <div class="case-actions"><button class="button primary" data-action="new-case">Open another case</button><button class="button" data-view="records">View case records</button></div>
    </section>`;
  }

  function renderRecords() {
    const solved = save.history.filter((record) => record.solved).length;
    const achievements = [
      ["First finding", "Solve your first case.", solved >= 1],
      ["Five files closed", "Solve five investigations.", solved >= 5],
      ["Sharp eye", "Collect every clue in a case.", save.history.some((record) => record.allClues)],
      ["No hints needed", "Solve a case without hints.", save.history.some((record) => record.noHints)],
      ["Daily regular", "Solve a daily mystery.", save.stats.dailySolved > 0],
      ["Wide-ranging", "Solve cases in three categories.", save.stats.categories.length >= 3]
    ];
    return `<div class="page-head"><div><div class="eyebrow">DETECTIVE CAREER</div><h1>Case records</h1><p class="intro-line">A personal archive of investigations completed in this browser.</p></div><button class="button primary" data-action="new-case">＋ New investigation</button></div>
      <div class="mode-grid">
        <div class="panel"><div class="panel-head"><h2>Career statistics</h2><span class="panel-kicker">FIELD RECORD</span></div><div class="panel-body"><div class="progress-list">
          <div class="progress-item"><span class="progress-icon">✓</span>Cases solved <b>${solved}</b></div>
          <div class="progress-item"><span class="progress-icon">▤</span>Cases opened <b>${save.history.length}</b></div>
          <div class="progress-item"><span class="progress-icon">✦</span>Detective XP <b>${save.profile.xp}</b></div>
          <div class="progress-item"><span class="progress-icon">⌖</span>Categories solved <b>${save.stats.categories.length}</b></div>
        </div></div></div>
        <div class="panel"><div class="panel-head"><h2>Daily mystery</h2><span class="panel-kicker">NEW EACH DAY</span></div><div class="panel-body"><p class="case-story">Take on today's shared Expert-level seed. Daily cases use the date as their seed, so every detective gets the same mystery.</p><button class="button" data-action="daily">Play today's mystery</button></div></div>
      </div>
      <section class="section-spacer"><div class="panel"><div class="panel-head"><h2>Achievements</h2><span class="panel-kicker">${achievements.filter((item) => item[2]).length} / ${achievements.length} UNLOCKED</span></div><div class="panel-body"><div class="achievement-grid">${achievements.map((item) => `<article class="achievement ${item[2] ? "unlocked" : ""}"><span>${item[2] ? "✦" : "◇"}</span><b>${esc(item[0])}</b><small>${esc(item[1])}</small></article>`).join("")}</div></div></div></section>
      <section class="section-spacer"><div class="panel"><div class="panel-head"><h2>Investigation archive</h2><span class="panel-kicker">${save.history.length} FILES</span></div>
        ${save.history.length ? save.history.map((record) => `<div class="record-row"><div><b>${esc(record.title)}</b><small>${esc(record.category)} · ${esc(record.difficulty)} · ${new Date(record.date).toLocaleDateString()}</small></div><span class="tag ${record.solved ? "gold" : ""}">${record.solved ? "SOLVED" : "OPEN"}</span><div class="record-actions"><span class="record-score">${record.solved ? record.score + " PTS" : "—"}</span>${record.caseData ? `<button class="button quiet" data-action="${record.solved ? "review-record" : "resume-record"}" data-id="${esc(record.id)}" style="min-height:30px;padding:0 8px;font-size:10px">${record.solved ? "Review" : "Resume"} →</button>` : ""}</div></div>`).join("") : '<div class="panel-body"><div class="empty-state">No investigations on record yet. Your first case is waiting.</div></div>'}
      </div></section>`;
  }

  function multiplayerStatus(message, type) {
    return `<div class="connection-status ${type || ""}" role="status">${esc(message)}</div>`;
  }

  function renderMultiplayer() {
    let configStatus = "Online rooms require a Firebase project. Add your web app configuration here and publish the included Firestore rules.";
    let statusType = "";
    if (CaseEngine && window.FirebaseRooms.configured()) {
      configStatus = "Firebase settings are saved in this browser. Anonymous sign-in must be enabled in your project to create or join rooms.";
      statusType = "success";
    }
    const mp = save.multiplayer;
    const room = mp.room;
    const identity = window.FirebaseRooms.getPlayerId();
    const isHost = Boolean(room && identity && room.host_id === identity);
    let roomContent = "";
    if (room) {
      const c = room.public_case;
      const players = mp.players || [];
      roomContent = `<section class="section-spacer panel"><div class="panel-head"><div><h2>Room ${esc(room.code)}</h2><span class="panel-kicker">${esc(room.mode.toUpperCase())} · ${esc(room.status.toUpperCase())}</span></div><button class="button quiet" data-action="leave-room">Leave room</button></div><div class="panel-body">
        <div class="overview-grid">
          <div><h3>${esc(c ? c.title : "Waiting for host")}</h3><p class="case-story">${esc(c ? c.story[0] : "Your host is preparing the mystery.")}</p><p class="notes-help" style="margin-top:10px">${c ? esc(c.location) + " · " + c.suspects.length + " suspects · " + c.clues.length + " clues" : ""}</p></div>
          <div><div class="panel-kicker" style="margin-bottom:8px">DETECTIVES IN ROOM</div><div class="room-players">${players.map((player) => `<div class="player-row"><span class="avatar">${esc(initials(player.display_name))}</span>${esc(player.display_name)}<small>${player.user_id === room.host_id ? "HOST" : player.accusation ? "SUBMITTED" : "INVESTIGATING"}</small></div>`).join("") || '<span class="notes-help">No players yet.</span>'}</div></div>
        </div>
        ${room.status === "lobby" ? multiplayerStatus(isHost ? "You are the host. Start the case when everyone has joined." : "Waiting for the host to start the case.", "success") : ""}
        ${room.status === "playing" && c ? renderRemoteCase(c, players, identity, isHost) : ""}
        ${room.status === "finished" && room.final_report ? renderMultiplayerReport(room.final_report) : ""}
        <div class="button-row" style="margin-top:14px">${isHost && room.status === "lobby" ? '<button class="button primary" data-action="start-room">Start investigation</button>' : ""}${isHost && room.status === "playing" ? '<button class="button primary" data-action="finish-room">Close case & reveal results</button>' : ""}</div>
      </div></section>`;
    }
    return `<div class="page-head"><div><div class="eyebrow">CO-OP / COMPETITIVE</div><h1>Multiplayer bureau</h1><p class="intro-line">Create a private room or join with a code. Everyone sees the same case; each detective's accusation stays private until the host closes the file.</p></div></div>
      ${multiplayerStatus(configStatus, statusType)}
      <section class="section-spacer mode-grid">
        <article class="mode-card"><h3>Start a private room</h3><p>Create a case and invite friends with a six-character room code. The host controls when the investigation begins and ends.</p>
          <label class="field-label" for="mp-name">Detective name</label><input id="mp-name" class="field" maxlength="24" value="${esc(save.profile.name)}">
          <label class="field-label" for="mp-mode" style="margin-top:11px">Game mode</label><select id="mp-mode" class="field"><option value="cooperative" ${mp.mode === "cooperative" ? "selected" : ""}>Cooperative</option><option value="competitive" ${mp.mode === "competitive" ? "selected" : ""}>Competitive</option></select>
          <button class="button primary" data-action="create-room" style="margin-top:12px">Create room</button>
        </article>
        <article class="mode-card"><h3>Join a room</h3><p>Enter the code shared by your host. You will investigate the active case and submit your own conclusion.</p>
          <label class="field-label" for="join-code">Room code</label><input id="join-code" class="field" maxlength="6" placeholder="e.g. 7K2MNP" value="${esc(mp.code && !room ? mp.code : "")}" style="text-transform:uppercase">
          <button class="button" data-action="join-room" style="margin-top:12px">Join room</button>
        </article>
      </section>
      <details class="section-spacer panel"><summary class="panel-head" style="cursor:pointer"><h3 style="margin:0">Firebase configuration & setup</h3><span class="panel-kicker">ONE-TIME SETUP</span></summary>
        <div class="panel-body"><p class="notes-help">Create a Firebase project and web app. Enable Anonymous sign-in in Authentication, create a Firestore database, then publish the included <code>firestore.rules</code>. Paste the web app configuration below. The private answer key is never sent to other room members.</p>
          <label class="field-label" for="fb-api-key">API key</label><input class="field" id="fb-api-key" autocomplete="off" placeholder="Firebase web API key" value="${esc((window.FirebaseRooms.readConfig() || {}).apiKey || "")}">
          <label class="field-label" for="fb-auth-domain" style="margin-top:11px">Auth domain</label><input class="field" id="fb-auth-domain" placeholder="your-project.firebaseapp.com" value="${esc((window.FirebaseRooms.readConfig() || {}).authDomain || "")}">
          <label class="field-label" for="fb-project-id" style="margin-top:11px">Project ID</label><input class="field" id="fb-project-id" placeholder="your-project-id" value="${esc((window.FirebaseRooms.readConfig() || {}).projectId || "")}">
          <label class="field-label" for="fb-app-id" style="margin-top:11px">App ID</label><input class="field" id="fb-app-id" placeholder="1:123456789:web:abcdef" value="${esc((window.FirebaseRooms.readConfig() || {}).appId || "")}">
          <button class="button" data-action="save-firebase" style="margin-top:12px">Save configuration</button>
        </div>
      </details>
      ${roomContent}`;
  }

  function renderRemoteCase(c, players, identity, isHost) {
    const own = players.find((player) => player.user_id === identity);
    if (own && own.accusation) return `<div class="connection-status success">Your accusation has been submitted. Continue discussing the case; the host will reveal results when the group is ready.</div>`;
    return `<div class="section-spacer"><div class="eyebrow">SHARED INVESTIGATION</div><h2>${esc(c.title)}</h2><p class="case-story">${c.story.map(esc).join(" ")}</p>
      <div class="overview-grid"><div class="panel"><div class="panel-head"><h3>Shared evidence</h3><span class="panel-kicker">${c.clues.length} CLUES</span></div><div class="panel-body"><div class="evidence-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">${c.clues.map((clue) => `<article class="evidence-card collected"><div class="evidence-type">${esc(clue.type)}</div><h3>${esc(clue.title)}</h3><p>${esc(clue.detail)}</p><div class="evidence-footer">${esc(clue.location)}</div></article>`).join("")}</div></div></div>
      <div class="panel"><div class="panel-head"><h3>Shared suspects</h3></div><div class="panel-body">${c.suspects.map((suspect) => `<div class="player-row" style="margin-bottom:7px"><span class="suspect-avatar">${esc(initials(suspect.name))}</span><span><b>${esc(suspect.name)}</b><br><small>${esc(suspect.role)} · ${esc(suspect.alibi)}</small></span></div>`).join("")}</div></div></div>
      <form id="mp-accusation" class="accusation-box" style="margin-top:15px"><h3>Submit your private accusation</h3>
        <div class="field-group"><label class="field-label" for="mp-accused">Who is responsible?</label><select class="field" id="mp-accused" name="accused" required><option value="">Select a suspect</option>${c.suspects.map((suspect) => `<option value="${esc(suspect.id)}">${esc(suspect.name)}</option>`).join("")}</select></div>
        <div class="field-group"><span class="field-label">Evidence supporting your conclusion</span><div class="evidence-checks">${c.clues.map((clue) => `<label class="evidence-check"><input type="checkbox" name="evidence" value="${esc(clue.id)}"><span>${esc(clue.title)}</span></label>`).join("")}</div></div>
        <div class="field-group"><label class="field-label" for="mp-reasoning">Your reasoning</label><textarea class="field" id="mp-reasoning" name="reasoning" minlength="12" required placeholder="Explain how the evidence connects..."></textarea></div>
        <button class="button primary" type="submit">Submit accusation</button>
      </form>
      ${isHost ? multiplayerStatus("Host: close the case when all detectives have submitted, or whenever you are ready to reveal the answer.", "") : ""}</div>`;
  }

  function renderMultiplayerReport(report) {
    const teamSummary = report.mode === "cooperative"
      ? `<div class="connection-status ${report.teamSolved ? "success" : "error"}">Team result: ${report.teamSolved ? "the group identified the culprit" : "the group did not identify the culprit"} · shared score ${report.teamScore} points.</div>`
      : "";
    return `<div class="section-spacer"><div class="eyebrow">FINAL FINDING</div><h2>${esc(report.culpritName)} was responsible.</h2><p class="case-story">${esc(report.explanation)}</p>${teamSummary}
      <div class="panel section-spacer"><div class="panel-head"><h3>Detective leaderboard</h3><span class="panel-kicker">ROOM RESULTS</span></div>${report.results.slice().sort((a, b) => b.score - a.score).map((result, index) => `<div class="record-row"><div><b>${index + 1}. ${esc(result.displayName)}</b><small>${result.correct ? "Correct accusation" : "Incorrect accusation"} · ${result.evidenceCount} evidence cited</small></div><span class="record-score">${result.score} PTS</span></div>`).join("") || '<div class="panel-body"><p class="notes-help">No accusations were submitted before the case closed.</p></div>'}</div></div>`;
  }

  function openNewCaseModal() {
    modalContent.innerHTML = `<div class="eyebrow">NEW INVESTIGATION</div><h2>Open a case file</h2><p>Choose your challenge and case category. The culprit and solution are established before clues are generated.</p>
      <label class="field-label" for="new-difficulty">Difficulty</label><select class="field" id="new-difficulty"><option>Beginner</option><option selected>Intermediate</option><option>Expert</option><option>Master Detective</option></select>
      <label class="field-label" for="new-category" style="margin-top:12px">Category</label><select class="field" id="new-category"><option value="">Surprise me</option>${CaseEngine.categories.map((cat) => `<option value="${esc(cat.name)}">${esc(cat.name)}</option>`).join("")}</select>
      <div class="button-row" style="margin-top:18px"><button class="button primary" type="button" data-action="confirm-new-case">Generate case</button><button class="button quiet" type="button" data-action="close-modal">Cancel</button></div>`;
    modal.showModal();
  }

  function showHelp() {
    modalContent.innerHTML = `<div class="eyebrow">FIELD GUIDE</div><h2>How to play</h2>
      <p><b>Investigate.</b> Collect scene evidence and interview every suspect. Compare alibis, timelines, motives, and physical traces.</p>
      <p><b>Connect.</b> Pin evidence to the board and record the relationships you believe matter. Keep private notes and request hints if you need a nudge.</p>
      <p><b>Accuse.</b> Name a suspect, cite collected evidence, and explain your reasoning. Your score rewards correct deductions, primary clues, evidence connections, and detailed explanations; hints reduce it.</p>
      <p><b>Replay.</b> Cases use procedural templates and randomized, internally consistent culprit-first clues. Daily mysteries are date-seeded. Saves are stored in this browser.</p>
      <p><b>Multiplayer.</b> Online rooms require your own Firebase project and the supplied Firestore rules. Room members receive public case evidence only; the host keeps the answer key until reveal.</p>
      <button class="button primary" type="button" data-action="close-modal">Back to the case</button>`;
    modal.showModal();
  }

  function showArchivedReport(record) {
    const c = record.caseData;
    if (!c || !c.solution) return notify("The saved investigation file is incomplete.");
    modalContent.innerHTML = `<div class="eyebrow">ARCHIVED CASE / ${record.solved ? "SOLVED" : "OPEN"}</div><h2>${esc(record.title)}</h2>
      <p class="notes-help">${esc(record.category)} · ${esc(record.difficulty)} · ${esc(record.location)}</p>
      ${c.story.map((paragraph) => `<p>${esc(paragraph)}</p>`).join("")}
      <div class="panel" style="margin:15px 0"><div class="panel-head"><h3>${record.solved ? "Final report" : "Investigation snapshot"}</h3><span class="panel-kicker">${record.solved ? record.score + " POINTS" : "RESUME FROM CASE RECORDS"}</span></div><div class="panel-body">
        ${record.solved
          ? `<p class="case-story">Responsible party: <b>${esc(c.solution.culpritName)}</b>. ${esc(c.solution.explanation)}</p>`
          : `<p class="case-story">${c.state.collected.length} clues collected, ${c.state.interviewed.length} interviews filed. The answer remains sealed until you submit an accusation.</p>`}
      </div></div>
      <div class="button-row">${!record.solved ? `<button class="button primary" type="button" data-action="resume-record" data-id="${esc(record.id)}">Resume investigation</button>` : ""}<button class="button quiet" type="button" data-action="close-modal">Close file</button></div>`;
    modal.showModal();
  }

  function updateCaseState(update) {
    if (!save.currentCase) return;
    update(save.currentCase.state);
    persist();
    render();
  }

  function collectClue(id) {
    const c = save.currentCase;
    if (!c) return;
    if (!c.state.collected.includes(id)) {
      c.state.collected.push(id);
      persist();
      render();
      notify("Evidence added to your case file.");
    } else {
      c.state.collected = c.state.collected.filter((clueId) => clueId !== id);
      c.state.boardLinks = c.state.boardLinks.filter((link) => !link.includes(id));
      persist();
      render();
      notify("Evidence removed from your case file.");
    }
  }

  function revealHint() {
    const c = save.currentCase;
    if (!c) return notify("Open a case before requesting a hint.");
    if (c.state.hintCount >= c.hints.length) return notify("No more hints remain for this case.");
    c.state.lastHint = c.hints[c.state.hintCount];
    c.state.hintCount++;
    persist();
    render();
    if (activeView === "case") {
      const hintBox = document.getElementById("hint-box");
      if (hintBox) hintBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  function submitAccusation(form) {
    const c = save.currentCase;
    const formData = new FormData(form);
    const accusedId = String(formData.get("accused") || "");
    const evidenceIds = formData.getAll("evidence").map(String);
    const reasoning = String(formData.get("reasoning") || "");
    if (!accusedId) return notify("Select a suspect before submitting.");
    const result = calculateScore(c, accusedId, evidenceIds, reasoning);
    const solved = result.correct;
    const xpAward = solved ? Math.max(10, Math.round(result.score * 0.8) + (c.state.hintCount ? 0 : 10)) : Math.max(4, Math.round(result.score * 0.25));
    result.xpAward = xpAward;
    c.state.submitted = true;
    c.state.result = result;
    save.profile.xp += xpAward;
    const record = archiveCase(c, solved, result.score);
    record.allClues = c.state.collected.length === c.clues.length;
    record.noHints = c.state.hintCount === 0 && solved;
    if (solved) {
      save.stats.solved++;
      if (!save.stats.categories.includes(c.category)) save.stats.categories.push(c.category);
      if (record.daily) save.stats.dailySolved++;
    }
    persist();
    render();
    document.getElementById("case-report").scrollIntoView({ behavior: "smooth", block: "start" });
    notify(solved ? "Case closed. Your reasoning earned " + result.score + " points." : "Accusation filed. Review the final report to see what the evidence revealed.");
  }

  function validateAndConnect() {
    const selected = Array.from(document.querySelectorAll(".board-select:checked")).map((input) => input.value);
    if (selected.length !== 2) return notify("Select exactly two collected clues to connect.");
    const pair = selected.sort();
    if (save.currentCase.state.boardLinks.some((link) => link[0] === pair[0] && link[1] === pair[1])) return notify("Those clues are already connected.");
    save.currentCase.state.boardLinks.push(pair);
    persist();
    render();
    notify("Evidence connection added to your board.");
  }

  async function loadRoom(code, name) {
    if (remoteUnsubscribe) remoteUnsubscribe();
    const room = await window.FirebaseRooms.joinRoom(code, name);
    save.multiplayer.room = room;
    save.multiplayer.code = room.code;
    save.multiplayer.hostId = room.host_id;
    save.multiplayer.mode = room.mode;
    save.multiplayer.players = await window.FirebaseRooms.listPlayers(room.code);
    persist();
    remoteUnsubscribe = window.FirebaseRooms.subscribe(room.code, async () => {
      try {
        const updated = await window.FirebaseRooms.getRoom(room.code);
        if (updated.host_id === window.FirebaseRooms.getPlayerId() && updated.status === "playing") {
          save.multiplayer.room = updated;
          save.multiplayer.players = await window.FirebaseRooms.listPlayers(room.code);
          persist();
          if (activeView === "multiplayer") render();
        } else {
          save.multiplayer.room = updated;
          save.multiplayer.players = await window.FirebaseRooms.listPlayers(room.code);
          persist();
          if (activeView === "multiplayer") render();
        }
      } catch (error) { console.error("Could not refresh multiplayer room.", error); }
    }, (error) => { console.error("Could not listen for multiplayer updates.", error); notify(error.message || "Multiplayer connection failed."); });
    render();
    notify("Joined room " + room.code + ".");
  }

  function scoreMultiplayer(hostCase, players, mode) {
    const results = players.filter((player) => player.accusation).map((player) => {
      const accusation = player.accusation;
      const evidenceIds = accusation.evidenceIds || [];
      const correct = accusation.accusedId === hostCase.solution.culpritId;
      const core = hostCase.solution.coreClueIds.filter((id) => evidenceIds.includes(id)).length;
      const reasoningBonus = String(accusation.reasoning || "").trim().length >= 35 ? 10 : 0;
      const base = correct ? 50 + core * 8 + reasoningBonus : 0;
      const score = Math.min(100, Math.max(0, Math.round((base - (accusation.hintsUsed || 0) * 8) * CaseEngine.difficulties[hostCase.difficulty].multiplier)));
      return {
        userId: player.user_id, displayName: player.display_name, correct, score, evidenceCount: evidenceIds.length,
        accusedName: (hostCase.suspects.find((suspect) => suspect.id === accusation.accusedId) || {}).name || "Unknown"
      };
    });
    const report = { culpritName: hostCase.solution.culpritName, explanation: hostCase.solution.explanation, results, mode };
    if (mode === "cooperative") {
      const evidenceIds = Array.from(new Set(players.flatMap((player) => player.accusation ? player.accusation.evidenceIds || [] : [])));
      const teamSolved = results.some((result) => result.correct);
      const teamCore = hostCase.solution.coreClueIds.filter((id) => evidenceIds.includes(id)).length;
      const teamScore = teamSolved
        ? Math.min(100, Math.round((50 + teamCore * 8) * CaseEngine.difficulties[hostCase.difficulty].multiplier))
        : 0;
      report.teamSolved = teamSolved;
      report.teamScore = teamScore;
      results.forEach((result) => { result.score = teamScore; });
    }
    return report;
  }

  async function handleAction(action, target) {
    const id = target.dataset.id;
    if (action === "new-case") return openNewCaseModal();
    if (action === "confirm-new-case") {
      const difficulty = document.getElementById("new-difficulty").value;
      const category = document.getElementById("new-category").value;
      modal.close();
      createNewCase({ difficulty, category: category || undefined });
    }
    if (action === "close-modal") modal.close();
    if (action === "collect") collectClue(id);
    if (action === "hint") revealHint();
    if (action === "connect-clues") validateAndConnect();
    if (action === "interview") {
      const item = document.getElementById("interview-" + id);
      if (item) {
        item.classList.toggle("open");
        if (!save.currentCase.state.interviewed.includes(id)) {
          save.currentCase.state.interviewed.push(id);
          persist();
          const button = item.querySelector(".interview-button");
          button.querySelector(".expand").textContent = "−";
          button.querySelector(".panel-kicker").textContent = "INTERVIEW FILED";
        }
      }
    }
    if (action === "daily") startDaily();
    if (action === "review-record") {
      const record = save.history.find((entry) => entry.id === id);
      if (record) showArchivedReport(record);
    }
    if (action === "resume-record") {
      const record = save.history.find((entry) => entry.id === id);
      if (!record || !record.caseData) return notify("That saved case file is unavailable.");
      if (save.currentCase && !save.currentCase.state.submitted) archiveCase(save.currentCase, false, 0);
      save.currentCase = record.caseData;
      persist();
      modal.close();
      setView("case");
      notify("Resumed " + record.title + ".");
    }
    if (action === "create-room") {
      try {
        const name = document.getElementById("mp-name").value.trim() || "Detective";
        const mode = document.getElementById("mp-mode").value;
        const hostCase = CaseEngine.makeCase({ difficulty: "Intermediate" });
        const room = await window.FirebaseRooms.createRoom(CaseEngine.publicCase(hostCase), mode, name);
        save.profile.name = name;
        save.multiplayer.hostCase = hostCase;
        save.multiplayer.room = room;
        save.multiplayer.hostId = room.host_id;
        save.multiplayer.code = room.code;
        save.multiplayer.mode = room.mode;
        save.multiplayer.players = await window.FirebaseRooms.listPlayers(room.code);
        persist();
        remoteUnsubscribe = window.FirebaseRooms.subscribe(room.code, async () => {
          try {
            save.multiplayer.room = await window.FirebaseRooms.getRoom(room.code);
            save.multiplayer.players = await window.FirebaseRooms.listPlayers(room.code);
            persist();
            if (activeView === "multiplayer") render();
          } catch (error) { console.error("Could not refresh hosted room.", error); }
        }, (error) => { console.error("Could not listen for multiplayer updates.", error); notify(error.message || "Multiplayer connection failed."); });
        render();
        notify("Room created. Share code " + room.code + " with your detectives.");
      } catch (error) { console.error("Could not create multiplayer room.", error); notify(error.message || "Could not create room."); }
    }
    if (action === "join-room") {
      const code = document.getElementById("join-code").value.trim().toUpperCase();
      if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return notify("Enter a valid six-character room code.");
      try { await loadRoom(code, document.getElementById("mp-name").value.trim() || save.profile.name); }
      catch (error) { console.error("Could not join multiplayer room.", error); notify(error.message || "Could not join room."); }
    }
    if (action === "save-firebase") {
      try {
        window.FirebaseRooms.saveConfig(
          document.getElementById("fb-api-key").value,
          document.getElementById("fb-auth-domain").value,
          document.getElementById("fb-project-id").value,
          document.getElementById("fb-app-id").value
        );
        render();
        notify("Firebase settings saved on this browser.");
      } catch (error) { notify(error.message); }
    }
    if (action === "leave-room") {
      if (remoteUnsubscribe) remoteUnsubscribe();
      remoteUnsubscribe = null;
      save.multiplayer.room = null;
      save.multiplayer.code = "";
      save.multiplayer.players = [];
      save.multiplayer.hostCase = null;
      persist();
      render();
      notify("You left the room. Your local cases remain saved.");
    }
    if (action === "start-room") {
      try {
        const room = await window.FirebaseRooms.updateRoom(save.multiplayer.code, { status: "playing" });
        save.multiplayer.room = room;
        save.multiplayer.players = await window.FirebaseRooms.listPlayers(room.code);
        persist();
        render();
        notify("Investigation started.");
      } catch (error) { console.error("Could not start room.", error); notify(error.message || "Only the room host can start the case."); }
    }
    if (action === "finish-room") {
      try {
        if (!save.multiplayer.hostCase) throw new Error("The host answer key is not available in this browser. The room cannot be scored safely.");
        const players = await window.FirebaseRooms.listPlayers(save.multiplayer.code);
        const finalReport = scoreMultiplayer(save.multiplayer.hostCase, players, save.multiplayer.mode);
        const room = await window.FirebaseRooms.updateRoom(save.multiplayer.code, { status: "finished", final_report: finalReport });
        save.multiplayer.room = room;
        save.multiplayer.players = players;
        persist();
        render();
        notify("Case closed. The leaderboard is ready.");
      } catch (error) { console.error("Could not finish room.", error); notify(error.message || "Could not close the room."); }
    }
  }

  document.addEventListener("click", (event) => {
    const viewButton = event.target.closest("[data-view]");
    if (viewButton && viewButton.dataset.view) {
      event.preventDefault();
      if (viewButton.dataset.suspect) {
        setView("suspects");
        setTimeout(() => {
          const interview = document.getElementById("interview-" + viewButton.dataset.suspect);
          if (interview) {
            interview.classList.add("open");
            if (!save.currentCase.state.interviewed.includes(viewButton.dataset.suspect)) {
              save.currentCase.state.interviewed.push(viewButton.dataset.suspect);
              persist();
            }
            interview.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }, 0);
      } else setView(viewButton.dataset.view);
      return;
    }
    const actionButton = event.target.closest("[data-action]");
    if (actionButton) {
      event.preventDefault();
      handleAction(actionButton.dataset.action, actionButton);
    }
  });

  document.addEventListener("submit", (event) => {
    if (event.target.id === "accusation-form") {
      event.preventDefault();
      if (!save.currentCase.state.collected.length) return notify("Collect evidence before submitting your accusation.");
      submitAccusation(event.target);
    }
    if (event.target.id === "mp-accusation") {
      event.preventDefault();
      const formData = new FormData(event.target);
      const accusation = {
        accusedId: String(formData.get("accused")),
        evidenceIds: formData.getAll("evidence").map(String),
        reasoning: String(formData.get("reasoning")),
        hintsUsed: 0
      };
      if (!accusation.accusedId) return notify("Select a suspect before submitting.");
      window.FirebaseRooms.submitAccusation(save.multiplayer.code, accusation).then(() => {
        notify("Your private accusation was submitted.");
        return window.FirebaseRooms.listPlayers(save.multiplayer.code);
      }).then((players) => { save.multiplayer.players = players; persist(); render(); })
        .catch((error) => { console.error("Could not submit accusation.", error); notify(error.message || "Could not submit accusation."); });
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const evidenceCard = event.target.closest('[data-action="collect"]');
    if (!evidenceCard) return;
    event.preventDefault();
    collectClue(evidenceCard.dataset.id);
  });

  document.addEventListener("input", (event) => {
    if (event.target.id === "notebook-notes" && save.currentCase) {
      save.currentCase.state.notes = event.target.value;
      persist();
    }
  });

  document.getElementById("help-button").addEventListener("click", showHelp);
  document.getElementById("profile-button").addEventListener("click", () => {
    modalContent.innerHTML = `<div class="eyebrow">DETECTIVE PROFILE</div><h2>Update your field name</h2><label class="field-label" for="profile-name">Display name</label><input id="profile-name" class="field" maxlength="24" value="${esc(save.profile.name)}"><div class="button-row" style="margin-top:16px"><button class="button primary" type="button" data-action="save-profile">Save name</button><button class="button quiet" type="button" data-action="close-modal">Cancel</button></div>`;
    modal.showModal();
  });
  modal.addEventListener("click", (event) => {
    if (event.target === modal) modal.close();
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest('[data-action="save-profile"]');
    if (button) {
      event.preventDefault();
      const name = document.getElementById("profile-name").value.trim();
      if (!name) return notify("Enter a name for your detective profile.");
      save.profile.name = name.slice(0, 24);
      persist();
      modal.close();
      if (activeView === "multiplayer") render();
      notify("Detective profile updated.");
    }
  });

  document.getElementById("today-label").textContent = new Date().toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }).toUpperCase();
  if (!save.currentCase) save.currentCase = CaseEngine.makeCase({ difficulty: "Intermediate" });
  updateProfile();
  persist();
  render();
})();
