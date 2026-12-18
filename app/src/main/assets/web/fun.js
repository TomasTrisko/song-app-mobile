// ===================== PULSE FUN STUDIO (MOBILE): TOURNAMENT, QUIZ, LYRIC CARDS =====================
(() => {
  const previewAudio = new Audio();
  previewAudio.preload = "auto";
  let previewStopTimer = null;
  let previewPlayingId = null;

  function stopPreview() {
    clearTimeout(previewStopTimer);
    previewStopTimer = null;
    previewPlayingId = null;
    try { previewAudio.pause(); previewAudio.removeAttribute("src"); previewAudio.load(); } catch {}
    document.querySelectorAll("[data-preview-btn]").forEach((b) => {
      b.textContent = b.dataset.previewLabel || "Ukázka";
      b.classList.remove("btn-primary");
      b.classList.add("btn-secondary");
    });
  }

  function playSongPreview(song, startFrac = 0.25, durationSec = 14, btnEl = null) {
    if (!song?.audioFile) { showToast("Tato skladba nemá audio soubor.", true); return; }
    if (previewPlayingId === song.id && !previewAudio.paused) {
      stopPreview();
      return;
    }
    stopPreview();
    try { if (!audioEl.paused) audioEl.pause(); } catch {}
    previewPlayingId = song.id;
    previewAudio.volume = Math.max(0.3, audioEl.volume || 0.6);
    previewAudio.src = song.audioFile;
    if (btnEl) {
      btnEl.textContent = "Stop";
      btnEl.classList.remove("btn-secondary");
      btnEl.classList.add("btn-primary");
    }
    const startPlay = () => {
      const dur = isFinite(previewAudio.duration) && previewAudio.duration > 10 ? previewAudio.duration : 0;
      if (dur > 0) {
        const maxStart = Math.max(0, dur - durationSec - 2);
        previewAudio.currentTime = Math.min(maxStart, dur * startFrac);
      }
      previewAudio.play().catch(() => {});
      clearTimeout(previewStopTimer);
      previewStopTimer = setTimeout(() => stopPreview(), durationSec * 1000);
    };
    previewAudio.addEventListener("loadedmetadata", startPlay, { once: true });
    previewAudio.load();
  }

  function shuffleCopy(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function getSourcePool(sourceId) {
    if (!sourceId || sourceId === "__all__") return [...state.songs];
    return typeof getPlaylistSongs === "function" ? [...getPlaylistSongs(sourceId)] : [...state.songs];
  }

  function coverHtmlSmall(song, size = 22) {
    if (song?.coverFile) return `<img class="cover-img" src="${escapeHtml(song.coverFile)}?v=${encodeURIComponent(song._ts || song.id || "")}" alt="" />`;
    return `<div class="cover-placeholder" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:${song ? gradientFor(song.id) : "#1b1f2e"}">${ICONS.music(size)}</div>`;
  }

  // ===================== INJECT SLIDE SHEETS =====================
  const host = document.createElement("div");
  host.innerHTML = `
    <!-- SONG TOURNAMENT SHEET -->
    <div class="sheet-overlay" id="tournamentSheet" style="z-index:160;">
      <div class="sheet sheet-tall fun-sheet-tall">
        <div class="sheet-handle"><span></span></div>
        <div class="sheet-head">
          <h2>Turnaj písniček</h2>
          <button type="button" class="icon-pill icon-pill-sm" id="closeTournamentBtn" title="Zavřít">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
        <div class="sheet-body" id="tournamentBody" style="overflow-y:auto;"></div>
        <div class="sheet-foot" id="tournamentFooter" style="display:flex;gap:8px;justify-content:space-between;align-items:center;padding:12px 16px;border-top:1px solid var(--border);"></div>
      </div>
    </div>

    <!-- MUSIC QUIZ SHEET -->
    <div class="sheet-overlay" id="quizSheet" style="z-index:160;">
      <div class="sheet sheet-tall fun-sheet-tall">
        <div class="sheet-handle"><span></span></div>
        <div class="sheet-head">
          <h2>Hudební kvíz</h2>
          <button type="button" class="icon-pill icon-pill-sm" id="closeQuizBtn" title="Zavřít">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
        <div class="sheet-body" id="quizBody" style="overflow-y:auto;"></div>
        <div class="sheet-foot" id="quizFooter" style="display:flex;gap:8px;justify-content:space-between;align-items:center;padding:12px 16px;border-top:1px solid var(--border);"></div>
      </div>
    </div>

    <!-- LYRIC QUOTE CARD SHEET -->
    <div class="sheet-overlay" id="lyricCardSheet" style="z-index:166;">
      <div class="sheet sheet-tall fun-sheet-tall">
        <div class="sheet-handle"><span></span></div>
        <div class="sheet-head">
          <h2>Karta s citátem z lyrics</h2>
          <button type="button" class="icon-pill icon-pill-sm" id="closeLyricCardBtn" title="Zavřít">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
        <div class="sheet-body" id="lyricCardBody" style="overflow-y:auto;"></div>
        <div class="sheet-foot" id="lyricCardFooter" style="display:flex;gap:8px;justify-content:space-between;align-items:center;padding:12px 16px;border-top:1px solid var(--border);"></div>
      </div>
    </div>
  `;
  document.body.appendChild(host);

  // ===================== 1. SONG TOURNAMENT =====================
  const tourn = {
    phase: "setup",
    sourceId: "__all__",
    scope: "all",
    sampleSize: 16,
    onlyAudio: false,
    customSelected: new Set(),
    pickerSearch: "",
    roundNum: 1,
    currentRound: [],
    nextRound: [],
    matchIdx: 0,
    eliminated: [],
    history: [],
    champion: null,
  };

  function getFilteredSetupPool() {
    let pool = getSourcePool(tourn.sourceId);
    if (tourn.onlyAudio) pool = pool.filter((s) => Boolean(s.audioFile));
    return pool;
  }

  function openTournament() {
    stopPreview();
    if (tourn.phase === "setup") {
      const pool = getFilteredSetupPool();
      if (tourn.customSelected.size === 0) pool.slice(0, Math.min(16, pool.length)).forEach((s) => tourn.customSelected.add(s.id));
    }
    $("tournamentSheet").classList.add("open");
    renderTournament();
  }

  function closeTournament() {
    stopPreview();
    $("tournamentSheet").classList.remove("open");
  }

  function getRoundLabel(count) {
    if (count <= 2) return "FINÁLE";
    if (count <= 4) return "Semifinále";
    if (count <= 8) return "Čtvrtfinále";
    if (count <= 16) return "Osmifinále";
    return `Kolo ${tourn.roundNum} (${count} skladeb)`;
  }

  function startTournament() {
    stopPreview();
    const pool = getFilteredSetupPool();
    let entrants = [];
    if (tourn.scope === "all") entrants = shuffleCopy(pool);
    else if (tourn.scope === "sample") entrants = shuffleCopy(pool).slice(0, Math.min(tourn.sampleSize, pool.length));
    else entrants = shuffleCopy(pool.filter((s) => tourn.customSelected.has(s.id)));

    if (entrants.length < 2) {
      showToast("Vyber alespoň 2 písničky pro spuštění turnaje.", true);
      return;
    }
    triggerHaptic("medium");
    tourn.phase = "play";
    tourn.roundNum = 1;
    tourn.currentRound = entrants;
    tourn.nextRound = [];
    tourn.matchIdx = 0;
    tourn.eliminated = [];
    tourn.history = [];
    tourn.champion = null;
    advanceByeIfNeeded();
    renderTournament();
  }

  function advanceByeIfNeeded() {
    while (tourn.phase === "play") {
      const totalPairs = Math.floor(tourn.currentRound.length / 2);
      if (tourn.matchIdx >= totalPairs) {
        if (tourn.currentRound.length % 2 === 1) {
          tourn.nextRound.push(tourn.currentRound[tourn.currentRound.length - 1]);
        }
        if (tourn.nextRound.length <= 1) {
          tourn.champion = tourn.nextRound[0] || tourn.currentRound[0] || null;
          tourn.phase = "results";
          return;
        }
        tourn.currentRound = shuffleCopy(tourn.nextRound);
        tourn.nextRound = [];
        tourn.matchIdx = 0;
        tourn.roundNum++;
      } else {
        return;
      }
    }
  }

  function pickTournamentWinner(side) {
    if (tourn.phase !== "play") return;
    stopPreview();
    triggerHaptic("light");
    const a = tourn.currentRound[tourn.matchIdx * 2];
    const b = tourn.currentRound[tourn.matchIdx * 2 + 1];
    if (!a || !b) return;
    const winner = side === 0 ? a : b;
    const loser = side === 0 ? b : a;
    tourn.history.push({
      roundNum: tourn.roundNum,
      currentRound: [...tourn.currentRound],
      nextRound: [...tourn.nextRound],
      matchIdx: tourn.matchIdx,
      eliminatedLen: tourn.eliminated.length,
    });
    tourn.nextRound.push(winner);
    tourn.eliminated.unshift({ song: loser, roundLabel: getRoundLabel(tourn.currentRound.length) });
    tourn.matchIdx++;
    advanceByeIfNeeded();
    renderTournament();
  }

  function undoTournamentPick() {
    if (!tourn.history.length) return;
    stopPreview();
    triggerHaptic("light");
    const prev = tourn.history.pop();
    tourn.phase = "play";
    tourn.roundNum = prev.roundNum;
    tourn.currentRound = prev.currentRound;
    tourn.nextRound = prev.nextRound;
    tourn.matchIdx = prev.matchIdx;
    tourn.eliminated = tourn.eliminated.slice(tourn.eliminated.length - prev.eliminatedLen);
    tourn.champion = null;
    renderTournament();
  }

  async function saveTournamentPlaylist() {
    const ranked = [tourn.champion, ...tourn.eliminated.map((e) => e.song)].filter(Boolean);
    if (!ranked.length) return;
    const topIds = ranked.slice(0, 32).map((s) => s.id);
    const today = new Date().toLocaleDateString("cs-CZ");
    const name = `Turnaj TOP (${today})`;
    try {
      const r = await fetch("/api/playlists", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, songIds: topIds, smart: false }),
      });
      if (!r.ok) throw new Error();
      const created = await r.json();
      state.playlists.unshift(created);
      if (typeof renderPlaylists === "function") renderPlaylists();
      showToast(`Playlist „${name}“ uložen (${topIds.length} skladeb)`);
    } catch {
      showToast("Nepodařilo se uložit playlist.", true);
    }
  }

  function renderTournament() {
    const body = $("tournamentBody");
    const foot = $("tournamentFooter");
    if (!body || !foot) return;

    if (tourn.phase === "setup") {
      const pool = getFilteredSetupPool();
      const validCustomCount = pool.filter((s) => tourn.customSelected.has(s.id)).length;
      const startCount = tourn.scope === "all" ? pool.length : tourn.scope === "sample" ? Math.min(tourn.sampleSize, pool.length) : validCustomCount;
      const plButtons = [
        `<button type="button" class="fun-pill ${tourn.sourceId === "__all__" ? "active" : ""}" data-t-src="__all__">Knihovna (${state.songs.length})</button>`,
        ...state.playlists.map((p) => `<button type="button" class="fun-pill ${tourn.sourceId === p.id ? "active" : ""}" data-t-src="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${getPlaylistSongs(p.id).length})</button>`),
      ].join("");

      let pickerHtml = "";
      if (tourn.scope === "custom") {
        const q = tourn.pickerSearch.trim().toLowerCase();
        const shown = q ? pool.filter((s) => `${s.title || ""} ${s.artist || ""}`.toLowerCase().includes(q)) : pool;
        pickerHtml = `
          <div class="fun-picker-box">
            <div class="fun-picker-head">
              <input type="text" class="fun-picker-search" id="tournPickerSearch" placeholder="Hledat písničku..." value="${escapeHtml(tourn.pickerSearch)}" />
              <button type="button" class="btn btn-secondary btn-xs" id="tournSelectAllBtn">Vše (${pool.length})</button>
              <button type="button" class="btn btn-secondary btn-xs" id="tournSelectNoneBtn">Nic</button>
            </div>
            <div class="fun-picker-list">
              ${shown.map((s) => {
                const sel = tourn.customSelected.has(s.id);
                return `<button type="button" class="fun-pick-item ${sel ? "selected" : ""}" data-t-pick="${escapeHtml(s.id)}">
                  <span class="fun-pick-check">${sel ? "✓" : ""}</span>
                  <div class="fun-pick-thumb">${coverHtmlSmall(s, 14)}</div>
                  <div class="fun-pick-meta">
                    <div class="fun-pick-title">${escapeHtml(s.title)}</div>
                    <div class="fun-pick-sub">${escapeHtml(s.artist || "Neznámý interpret")}${s.bpm ? ` • ${s.bpm} BPM` : ""}</div>
                  </div>
                </button>`;
              }).join("") || `<div class="setting-desc" style="padding:10px;">Žádné skladby neodpovídají filtru.</div>`}
            </div>
          </div>`;
      }

      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div>
            <div class="fun-section-label">1. Zdroj písniček</div>
            <div class="fun-pill-group">${plButtons}</div>
          </div>
          <div>
            <div class="fun-section-label">2. Rozsah turnaje</div>
            <div class="fun-pill-group">
              <button type="button" class="fun-pill ${tourn.scope === "all" ? "active" : ""}" data-t-scope="all">Vše (${pool.length})</button>
              <button type="button" class="fun-pill ${tourn.scope === "sample" ? "active" : ""}" data-t-scope="sample">Náhodná část</button>
              <button type="button" class="fun-pill ${tourn.scope === "custom" ? "active" : ""}" data-t-scope="custom">Vlastní výběr (${validCustomCount})</button>
            </div>
          </div>
          ${tourn.scope === "sample" ? `
          <div>
            <div class="fun-section-label">Počet skladeb</div>
            <div class="fun-pill-group">
              ${[8, 16, 32, 64].map((n) => `<button type="button" class="fun-pill ${tourn.sampleSize === n ? "active" : ""}" data-t-size="${n}">${n}</button>`).join("")}
            </div>
          </div>` : ""}
          ${pickerHtml}
          <label class="inline-check">
            <input type="checkbox" id="tournOnlyAudioCb" ${tourn.onlyAudio ? "checked" : ""} />
            <span>Jen skladby s audiem (pro ukázky)</span>
          </label>
        </div>
      `;
      foot.innerHTML = `
        <span class="setting-desc"><strong>${startCount}</strong> skladeb</span>
        <button type="button" class="btn btn-primary btn-sm" id="tournStartBtn" ${startCount < 2 ? "disabled" : ""}>Spustit turnaj</button>
      `;
      on("tournStartBtn", "click", startTournament);
      on("tournOnlyAudioCb", "change", (e) => { tourn.onlyAudio = e.target.checked; renderTournament(); });
      on("tournPickerSearch", "input", (e) => {
        tourn.pickerSearch = e.target.value;
        const pos = e.target.selectionStart;
        renderTournament();
        const inp = $("tournPickerSearch");
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      });
      on("tournSelectAllBtn", "click", () => { pool.forEach((s) => tourn.customSelected.add(s.id)); renderTournament(); });
      on("tournSelectNoneBtn", "click", () => { tourn.customSelected.clear(); renderTournament(); });
      return;
    }

    if (tourn.phase === "play") {
      const a = tourn.currentRound[tourn.matchIdx * 2];
      const b = tourn.currentRound[tourn.matchIdx * 2 + 1];
      const totalMatchesInRound = Math.floor(tourn.currentRound.length / 2);
      const totalAllSongs = tourn.currentRound.length + tourn.eliminated.length;
      const pct = totalAllSongs > 1 ? Math.round((tourn.eliminated.length / (totalAllSongs - 1)) * 100) : 0;

      const cardHtml = (s, side) => `
        <div class="tourn-card" data-t-vote="${side}">
          <div class="tourn-card-cover">${coverHtmlSmall(s, 30)}</div>
          <div class="tourn-card-info">
            <div class="tourn-card-title ellipsis">${escapeHtml(s.title)}</div>
            <div class="tourn-card-artist ellipsis">${escapeHtml(s.artist || "Neznámý interpret")}${s.bpm ? ` • ${s.bpm} BPM` : ""}</div>
            <div class="tourn-card-actions">
              ${s.audioFile ? `<button type="button" class="btn btn-secondary btn-xs" data-preview-btn="${escapeHtml(s.id)}" data-preview-label="Ukázka">Ukázka</button>` : ""}
              <button type="button" class="btn btn-primary btn-xs" data-t-vote="${side}">Mám raději</button>
            </div>
          </div>
        </div>`;

      body.innerHTML = `
        <div class="tourn-round-bar">
          <span class="tourn-round-badge">${getRoundLabel(tourn.currentRound.length)}</span>
          <span class="setting-desc">Duel <strong>${tourn.matchIdx + 1}/${totalMatchesInRound}</strong> • ${pct}%</span>
        </div>
        <div class="tourn-progress-track"><div class="tourn-progress-fill" style="width:${pct}%"></div></div>
        <div class="tourn-arena">
          ${cardHtml(a, 0)}
          <div class="tourn-vs">VS</div>
          ${cardHtml(b, 1)}
        </div>
      `;
      foot.innerHTML = `
        <button type="button" class="btn btn-secondary btn-sm" id="tournUndoBtn" ${tourn.history.length ? "" : "disabled"}>Zpět</button>
        <button type="button" class="btn btn-secondary btn-sm" id="tournRestartSetupBtn">Změnit výběr</button>
      `;
      on("tournUndoBtn", "click", undoTournamentPick);
      on("tournRestartSetupBtn", "click", () => { stopPreview(); tourn.phase = "setup"; renderTournament(); });
      return;
    }

    const champ = tourn.champion;
    const standings = [champ, ...tourn.eliminated.map((e) => e.song)].filter(Boolean);
    body.innerHTML = `
      ${champ ? `
      <div class="tourn-champion-box">
        <div class="tourn-champ-label">TOP 1 — ŠAMPION</div>
        <div class="tourn-card-cover" style="width:120px;height:120px;">${coverHtmlSmall(champ, 38)}</div>
        <div class="tourn-card-title" style="font-size:1.12rem;">${escapeHtml(champ.title)}</div>
        <div class="tourn-card-artist">${escapeHtml(champ.artist || "Neznámý interpret")}${champ.bpm ? ` • ${champ.bpm} BPM` : ""}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:6px;">
          ${champ.audioFile ? `<button type="button" class="btn btn-primary btn-xs" id="tournPlayChampBtn">Přehrát</button>` : ""}
          <button type="button" class="btn btn-secondary btn-xs" id="tournSavePlBtn">Uložit TOP playlist</button>
        </div>
      </div>` : ""}
      <div class="fun-section-label">Žebříček (${standings.length} skladeb)</div>
      <div class="tourn-standings">
        ${standings.slice(0, 32).map((s, idx) => `
          <div class="tourn-rank-row">
            <span class="tourn-rank-num">#${idx + 1}</span>
            <div class="fun-pick-thumb">${coverHtmlSmall(s, 14)}</div>
            <div class="fun-pick-meta">
              <div class="fun-pick-title">${escapeHtml(s.title)}</div>
              <div class="fun-pick-sub">${escapeHtml(s.artist || "Neznámý interpret")}</div>
            </div>
          </div>`).join("")}
      </div>
    `;
    foot.innerHTML = `
      <button type="button" class="btn btn-secondary btn-sm" id="tournNewBtn">Nový turnaj</button>
      <button type="button" class="btn btn-primary btn-sm" id="tournDoneBtn">Hotovo</button>
    `;
    on("tournPlayChampBtn", "click", () => { if (champ) { closeTournament(); togglePlaySong(champ.id); } });
    on("tournSavePlBtn", "click", saveTournamentPlaylist);
    on("tournNewBtn", "click", () => { tourn.phase = "setup"; renderTournament(); });
    on("tournDoneBtn", "click", closeTournament);
  }

  on("tournamentBody", "click", (e) => {
    const prev = e.target.closest("[data-preview-btn]");
    if (prev) { e.stopPropagation(); playSongPreview(getSongById(prev.dataset.previewBtn), 0.25, 14, prev); return; }
    const vote = e.target.closest("[data-t-vote]");
    if (vote && tourn.phase === "play") { pickTournamentWinner(Number(vote.dataset.tVote)); return; }
    const src = e.target.closest("[data-t-src]");
    if (src) { tourn.sourceId = src.dataset.tSrc; renderTournament(); return; }
    const sc = e.target.closest("[data-t-scope]");
    if (sc) { tourn.scope = sc.dataset.tScope; renderTournament(); return; }
    const sz = e.target.closest("[data-t-size]");
    if (sz) { tourn.sampleSize = Number(sz.dataset.tSize); renderTournament(); return; }
    const pk = e.target.closest("[data-t-pick]");
    if (pk) {
      const id = pk.dataset.tPick;
      if (tourn.customSelected.has(id)) tourn.customSelected.delete(id);
      else tourn.customSelected.add(id);
      renderTournament();
    }
  });

  // ===================== 2. MUSIC QUIZ =====================
  const quiz = {
    phase: "setup",
    sourceId: "__all__",
    mode: "mix",
    rounds: 10,
    pool: [],
    qIdx: 0,
    score: 0,
    streak: 0,
    bestRunStreak: 0,
    correctCount: 0,
    lives: 3,
    answered: false,
    pickedId: null,
    currentQ: null,
    qStartTs: 0,
  };

  function loadQuizRecords() {
    try { return JSON.parse(localStorage.getItem("pulse_quiz_records") || '{"bestScore":0,"bestStreak":0}'); }
    catch { return { bestScore: 0, bestStreak: 0 }; }
  }
  function saveQuizRecords(score, streak) {
    const rec = loadQuizRecords();
    if (score > (rec.bestScore || 0)) rec.bestScore = score;
    if (streak > (rec.bestStreak || 0)) rec.bestStreak = streak;
    try { localStorage.setItem("pulse_quiz_records", JSON.stringify(rec)); } catch {}
    return rec;
  }

  function extractLyricClue(song) {
    if (!song?.lyrics?.trim()) return null;
    const lines = parseLyrics(song.lyrics).lines.filter((l) => !l.isEmpty && l.text.trim().length >= 8 && !/^\[.*\]$/.test(l.text.trim()));
    if (!lines.length) return null;
    const start = Math.floor(Math.random() * Math.max(1, lines.length - 1));
    return lines.slice(start, start + 2).map((l) => l.text.trim()).join("\n");
  }

  function openQuiz() {
    stopPreview();
    $("quizSheet").classList.add("open");
    renderQuiz();
  }

  function closeQuiz() {
    stopPreview();
    $("quizSheet").classList.remove("open");
  }

  function startQuiz() {
    stopPreview();
    let pool = getSourcePool(quiz.sourceId);
    if (quiz.mode === "audio") pool = pool.filter((s) => Boolean(s.audioFile));
    else if (quiz.mode === "cover") pool = pool.filter((s) => Boolean(s.coverFile));
    else if (quiz.mode === "lyrics") pool = pool.filter((s) => Boolean(extractLyricClue(s)));
    if (pool.length < 4) {
      showToast("Pro kvíz potřebuješ alespoň 4 vhodné písničky.", true);
      return;
    }
    triggerHaptic("medium");
    quiz.phase = "play";
    quiz.pool = shuffleCopy(pool);
    quiz.qIdx = 0;
    quiz.score = 0;
    quiz.streak = 0;
    quiz.bestRunStreak = 0;
    quiz.correctCount = 0;
    quiz.lives = 3;
    nextQuizQuestion();
  }

  function nextQuizQuestion() {
    stopPreview();
    if (quiz.rounds > 0 && quiz.qIdx >= quiz.rounds) { finishQuiz(); return; }
    if (quiz.rounds === 0 && quiz.lives <= 0) { finishQuiz(); return; }

    const target = quiz.pool[quiz.qIdx % quiz.pool.length];
    if (quiz.qIdx > 0 && quiz.qIdx % quiz.pool.length === 0) quiz.pool = shuffleCopy(quiz.pool);

    const availableTypes = [];
    if (target.audioFile) availableTypes.push("audio");
    if (target.coverFile) availableTypes.push("cover");
    const lyr = extractLyricClue(target);
    if (lyr) availableTypes.push("lyrics");
    const clueType = quiz.mode === "mix"
      ? (availableTypes[Math.floor(Math.random() * availableTypes.length)] || "cover")
      : (availableTypes.includes(quiz.mode) ? quiz.mode : (availableTypes[0] || "cover"));

    const allSource = getSourcePool(quiz.sourceId);
    const distractors = shuffleCopy(allSource.filter((s) => s.id !== target.id && (s.title || "").toLowerCase() !== (target.title || "").toLowerCase())).slice(0, 3);
    const options = shuffleCopy([target, ...distractors]);

    quiz.answered = false;
    quiz.pickedId = null;
    quiz.qStartTs = performance.now();
    quiz.currentQ = { target, clueType, lyricText: lyr, options, startFrac: 0.18 + Math.random() * 0.45 };
    renderQuiz();
    if (clueType === "audio") {
      playSongPreview(target, quiz.currentQ.startFrac, 6, $("quizReplayAudioBtn"));
    }
  }

  function answerQuiz(songId) {
    if (quiz.answered || !quiz.currentQ) return;
    quiz.answered = true;
    quiz.pickedId = songId;
    const ok = songId === quiz.currentQ.target.id;
    triggerHaptic(ok ? "light" : "heavy");
    if (ok) {
      const elapsedSec = (performance.now() - quiz.qStartTs) / 1000;
      const speedPts = Math.max(100, Math.round(250 - elapsedSec * 18));
      quiz.streak++;
      if (quiz.streak > quiz.bestRunStreak) quiz.bestRunStreak = quiz.streak;
      const mult = 1 + Math.min(4, Math.floor((quiz.streak - 1) / 2)) * 0.25;
      quiz.score += Math.round(speedPts * mult);
      quiz.correctCount++;
    } else {
      quiz.streak = 0;
      if (quiz.rounds === 0) quiz.lives = Math.max(0, quiz.lives - 1);
    }
    renderQuiz();
  }

  function finishQuiz() {
    stopPreview();
    saveQuizRecords(quiz.score, quiz.bestRunStreak);
    quiz.phase = "results";
    renderQuiz();
  }

  function renderQuiz() {
    const body = $("quizBody");
    const foot = $("quizFooter");
    if (!body || !foot) return;
    const rec = loadQuizRecords();

    if (quiz.phase === "setup") {
      const plButtons = [
        `<button type="button" class="fun-pill ${quiz.sourceId === "__all__" ? "active" : ""}" data-q-src="__all__">Knihovna (${state.songs.length})</button>`,
        ...state.playlists.map((p) => `<button type="button" class="fun-pill ${quiz.sourceId === p.id ? "active" : ""}" data-q-src="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${getPlaylistSongs(p.id).length})</button>`),
      ].join("");
      body.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div class="quiz-hud" style="margin-bottom:0;">
            <span class="quiz-stat-pill accent">Rekord: ${rec.bestScore || 0} b.</span>
            <span class="quiz-stat-pill">Max streak: ${rec.bestStreak || 0}×</span>
          </div>
          <div>
            <div class="fun-section-label">1. Zdroj otázek</div>
            <div class="fun-pill-group">${plButtons}</div>
          </div>
          <div>
            <div class="fun-section-label">2. Režim</div>
            <div class="fun-pill-group">
              ${[["mix", "Mix všeho"], ["audio", "Audio ukázka"], ["cover", "Rozmazaný cover"], ["lyrics", "Lyrics"]].map(([k, lbl]) =>
                `<button type="button" class="fun-pill ${quiz.mode === k ? "active" : ""}" data-q-mode="${k}">${lbl}</button>`
              ).join("")}
            </div>
          </div>
          <div>
            <div class="fun-section-label">3. Délka</div>
            <div class="fun-pill-group">
              ${[[5, "5 kol"], [10, "10 kol"], [20, "20 kol"], [0, "Nekonečný (3 životy)"]].map(([n, lbl]) =>
                `<button type="button" class="fun-pill ${quiz.rounds === n ? "active" : ""}" data-q-rounds="${n}">${lbl}</button>`
              ).join("")}
            </div>
          </div>
        </div>
      `;
      foot.innerHTML = `
        <button type="button" class="btn btn-secondary btn-sm" id="quizCancelBtn">Zavřít</button>
        <button type="button" class="btn btn-primary btn-sm" id="quizStartBtn">Spustit kvíz</button>
      `;
      on("quizCancelBtn", "click", closeQuiz);
      on("quizStartBtn", "click", startQuiz);
      return;
    }

    if (quiz.phase === "play" && quiz.currentQ) {
      const q = quiz.currentQ;
      const roundLabel = quiz.rounds > 0 ? `${quiz.qIdx + 1}/${quiz.rounds}` : `#${quiz.qIdx + 1}`;
      let clueHtml = "";
      if (q.clueType === "audio") {
        clueHtml = `
          ${quiz.answered ? `<div class="quiz-blur-cover revealed">${coverHtmlSmall(q.target, 32)}</div>` : `<div style="width:64px;height:64px;border-radius:50%;background:var(--accent-soft);color:var(--accent-text);display:flex;align-items:center;justify-content:center;">${ICONS.music(28)}</div>`}
          <div class="setting-desc">${quiz.answered ? `Správně: <strong>${escapeHtml(q.target.title)}</strong>` : "Poslouchej ukázku a vyber písničku!"}</div>
          <button type="button" class="btn btn-secondary btn-xs" id="quizReplayAudioBtn" data-preview-btn="${escapeHtml(q.target.id)}" data-preview-label="Přehrát znovu">Přehrát znovu</button>
        `;
      } else if (q.clueType === "cover") {
        clueHtml = `
          <div class="quiz-blur-cover ${quiz.answered ? "revealed" : ""}">${coverHtmlSmall(q.target, 34)}</div>
          <div class="setting-desc">${quiz.answered ? `Správně: <strong>${escapeHtml(q.target.title)}</strong>` : "Poznáš písničku podle obalu?"}</div>
        `;
      } else {
        clueHtml = `
          <div class="quiz-lyric-clue">„${escapeHtml(q.lyricText || "").replace(/\n/g, "<br/>")}“</div>
          <div class="setting-desc">${quiz.answered ? `Správně: <strong>${escapeHtml(q.target.title)}</strong>` : "Ze které skladby jsou tyto lyrics?"}</div>
        `;
      }

      body.innerHTML = `
        <div class="quiz-hud">
          <span class="quiz-stat-pill">${roundLabel}</span>
          <span class="quiz-stat-pill accent">${quiz.score} b.</span>
          <span class="quiz-stat-pill">Streak ${quiz.streak}×</span>
          ${quiz.rounds === 0 ? `<span class="quiz-stat-pill">Životy ${quiz.lives}/3</span>` : ""}
        </div>
        <div class="quiz-clue-box">${clueHtml}</div>
        <div class="quiz-options">
          ${q.options.map((o) => {
            let cls = "";
            if (quiz.answered) {
              if (o.id === q.target.id) cls = "correct";
              else if (o.id === quiz.pickedId) cls = "wrong";
            }
            return `<button type="button" class="quiz-opt-btn ${cls}" data-q-ans="${escapeHtml(o.id)}" ${quiz.answered ? "disabled" : ""}>
              <span class="quiz-opt-title ellipsis">${escapeHtml(o.title)}</span>
              <span class="quiz-opt-artist ellipsis">${escapeHtml(o.artist || "Neznámý interpret")}</span>
            </button>`;
          }).join("")}
        </div>
      `;
      foot.innerHTML = `
        <button type="button" class="btn btn-secondary btn-sm" id="quizQuitBtn">Konec</button>
        <button type="button" class="btn btn-primary btn-sm" id="quizNextBtn" ${quiz.answered ? "" : "disabled"}>${quiz.rounds > 0 && quiz.qIdx + 1 >= quiz.rounds ? "Výsledek" : (quiz.rounds === 0 && quiz.lives <= 0 ? "Výsledek" : "Další")}</button>
      `;
      on("quizQuitBtn", "click", () => { stopPreview(); quiz.phase = "setup"; renderQuiz(); });
      on("quizNextBtn", "click", () => { quiz.qIdx++; nextQuizQuestion(); });
      on("quizReplayAudioBtn", "click", (e) => playSongPreview(q.target, q.startFrac, 6, e.currentTarget));
      return;
    }

    const totalDone = quiz.rounds > 0 ? quiz.rounds : quiz.qIdx;
    const acc = totalDone > 0 ? Math.round((quiz.correctCount / totalDone) * 100) : 0;
    body.innerHTML = `
      <div class="tourn-champion-box">
        <div class="tourn-champ-label">KVÍZ DOKONČEN</div>
        <div class="tourn-card-title" style="font-size:1.75rem;">${quiz.score} bodů</div>
        <div class="tourn-card-artist">Správně ${quiz.correctCount} z ${totalDone} (${acc}%) • Streak: ${quiz.bestRunStreak}×</div>
        <div class="quiz-hud" style="margin-top:8px;margin-bottom:0;">
          <span class="quiz-stat-pill accent">Rekord: ${rec.bestScore} b.</span>
          <span class="quiz-stat-pill">Max streak: ${rec.bestStreak}×</span>
        </div>
      </div>
    `;
    foot.innerHTML = `
      <button type="button" class="btn btn-secondary btn-sm" id="quizAgainBtn">Hrát znovu</button>
      <button type="button" class="btn btn-primary btn-sm" id="quizDoneBtn">Hotovo</button>
    `;
    on("quizAgainBtn", "click", () => { quiz.phase = "setup"; renderQuiz(); });
    on("quizDoneBtn", "click", closeQuiz);
  }

  on("quizBody", "click", (e) => {
    const ans = e.target.closest("[data-q-ans]");
    if (ans) { answerQuiz(ans.dataset.qAns); return; }
    const src = e.target.closest("[data-q-src]");
    if (src) { quiz.sourceId = src.dataset.qSrc; renderQuiz(); return; }
    const md = e.target.closest("[data-q-mode]");
    if (md) { quiz.mode = md.dataset.qMode; renderQuiz(); return; }
    const rd = e.target.closest("[data-q-rounds]");
    if (rd) { quiz.rounds = Number(rd.dataset.qRounds); renderQuiz(); return; }
  });

  // ===================== 3. LYRIC QUOTE CARD GENERATOR (HD PNG) =====================
  const lcard = {
    song: null,
    lines: [],
    selected: [],
    isTranslated: false,
    style: "dynamic",
    ratio: "square",
    coverImg: null,
  };

  function openLyricCard(songOverride = null) {
    const song = songOverride || getSongById(state.playingId || state.selectedId);
    if (!song || !song.lyrics?.trim()) {
      showToast("Vybraná písnička nemá lyrics pro vytvoření karty.", true);
      return;
    }
    lcard.song = song;
    const trLang = state.activeTranslationLang || (typeof getSelectedTranslateLang === "function" ? getSelectedTranslateLang() : "");
    const trCached = trLang && typeof getTranslationCacheKey === "function" ? state.translationCache?.[getTranslationCacheKey(song, trLang)] : null;
    const useTranslated = Boolean(trCached && state.activeTranslationLang === trLang && state.translationMode !== "original");
    const parsed = parseLyrics(song.lyrics);
    const entries = [];
    parsed.lines.forEach((l, i) => {
      if (l.isEmpty || !l.text.trim()) return;
      const trLine = useTranslated && trCached[i] ? String(trCached[i]).trim() : "";
      entries.push({ idx: i, text: trLine || l.text.trim() });
    });
    lcard.isTranslated = useTranslated;
    lcard.lines = entries.map((e) => e.text);
    if (!lcard.lines.length) { showToast("Lyrics jsou prázdné.", true); return; }

    let startIdx = 0;
    if (state.playingId === song.id && state.activeLyricIdx >= 0) {
      const found = entries.findIndex((e) => e.idx === state.activeLyricIdx);
      if (found >= 0) startIdx = found;
    }
    lcard.selected = [];
    for (let i = startIdx; i < Math.min(lcard.lines.length, startIdx + 3); i++) lcard.selected.push(i);
    lcard.coverImg = null;
    $("lyricCardSheet").classList.add("open");
    renderLyricCardModal();
    if (song.coverFile) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => { lcard.coverImg = img; drawLyricCardCanvas(); };
      img.src = `${song.coverFile}?v=${encodeURIComponent(song._ts || "")}`;
    } else {
      drawLyricCardCanvas();
    }
  }

  function closeLyricCard() {
    $("lyricCardSheet").classList.remove("open");
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    const words = text.split(/\s+/);
    const out = [];
    let cur = "";
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && cur) {
        out.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawLyricCardCanvas() {
    const canvas = $("lyricCardCanvas");
    if (!canvas || !lcard.song) return;
    const W = 1080;
    const H = lcard.ratio === "story" ? 1920 : 1080;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const rgb1 = getComputedStyle(document.documentElement).getPropertyValue("--accent-rgb").trim() || "139, 92, 246";
    const rgb2 = getComputedStyle(document.documentElement).getPropertyValue("--accent2-rgb").trim() || "6, 182, 212";

    if (lcard.style === "minimal") {
      ctx.fillStyle = "#090b10";
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = `rgba(${rgb1}, 0.45)`;
      ctx.lineWidth = 6;
      roundRectPath(ctx, 42, 42, W - 84, H - 84, 42);
      ctx.stroke();
    } else if (lcard.style === "vinyl") {
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#12131c");
      bg.addColorStop(1, "#08090e");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W * 0.82, H * 0.2);
      for (let r = 120; r < 460; r += 18) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255,255,255,0.05)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 110, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${rgb1}, 0.25)`;
      ctx.fill();
      ctx.restore();
    } else if (lcard.style === "neon") {
      ctx.fillStyle = "#06070c";
      ctx.fillRect(0, 0, W, H);
      const g1 = ctx.createRadialGradient(W * 0.2, H * 0.22, 40, W * 0.2, H * 0.22, W * 0.72);
      g1.addColorStop(0, `rgba(${rgb1}, 0.55)`);
      g1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);
      const g2 = ctx.createRadialGradient(W * 0.85, H * 0.78, 40, W * 0.85, H * 0.78, W * 0.7);
      g2.addColorStop(0, `rgba(${rgb2}, 0.48)`);
      g2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);
    } else {
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, `rgb(${rgb1})`);
      bg.addColorStop(0.55, "#151828");
      bg.addColorStop(1, `rgb(${rgb2})`);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(8, 10, 16, 0.54)";
      ctx.fillRect(0, 0, W, H);
    }

    const padX = 96;
    const headerY = lcard.ratio === "story" ? 210 : 86;
    const covSize = 300;
    ctx.save();
    roundRectPath(ctx, padX, headerY, covSize, covSize, 36);
    ctx.clip();
    if (lcard.coverImg) {
      const iw = lcard.coverImg.naturalWidth || lcard.coverImg.width || covSize;
      const ih = lcard.coverImg.naturalHeight || lcard.coverImg.height || covSize;
      const side = Math.min(iw, ih);
      const sx = Math.round((iw - side) / 2);
      const sy = Math.round((ih - side) / 2);
      ctx.drawImage(lcard.coverImg, sx, sy, side, side, padX, headerY, covSize, covSize);
    } else {
      const cg = ctx.createLinearGradient(padX, headerY, padX + covSize, headerY + covSize);
      cg.addColorStop(0, `rgb(${rgb1})`);
      cg.addColorStop(1, `rgb(${rgb2})`);
      ctx.fillStyle = cg;
      ctx.fillRect(padX, headerY, covSize, covSize);
    }
    ctx.restore();

    const metaX = padX + covSize + 36;
    const metaMaxW = W - metaX - padX;
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 56px system-ui, -apple-system, Roboto, sans-serif";
    const cardTitle = typeof getDisplaySongTitle === "function" ? getDisplaySongTitle(lcard.song) : (lcard.song.title || "Bez názvu");
    const titleLines = wrapCanvasText(ctx, cardTitle, metaMaxW).slice(0, 2);
    const titleLineH = 64;
    const artistGap = 14;
    const artistFontH = 40;
    const metaTotalH = titleLines.length * titleLineH + artistGap + artistFontH;
    const metaStartY = headerY + Math.max(0, (covSize - metaTotalH) / 2) + 50;
    titleLines.forEach((tl, idx) => ctx.fillText(tl, metaX, metaStartY + idx * titleLineH));

    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.font = "600 40px system-ui, -apple-system, Roboto, sans-serif";
    const artistText = wrapCanvasText(ctx, lcard.song.artist || "Neznámý interpret", metaMaxW)[0] || "";
    ctx.fillText(artistText, metaX, metaStartY + (titleLines.length - 1) * titleLineH + artistGap + artistFontH);

    const chosen = [...lcard.selected].sort((a, b) => a - b).map((i) => lcard.lines[i]).filter(Boolean);
    const quoteLines = chosen.length ? chosen : [lcard.lines[0]];
    const fontSize = quoteLines.length >= 4 ? 50 : quoteLines.length === 3 ? 58 : 66;
    const lineHeight = Math.round(fontSize * 1.32);
    ctx.font = `800 ${fontSize}px system-ui, -apple-system, Roboto, sans-serif`;

    const wrappedAll = [];
    for (const ql of quoteLines) {
      const wrapped = wrapCanvasText(ctx, ql, W - padX * 2);
      wrappedAll.push(...wrapped, "");
    }
    if (wrappedAll[wrappedAll.length - 1] === "") wrappedAll.pop();

    const blockHeight = wrappedAll.reduce((acc, l) => acc + (l === "" ? Math.round(lineHeight * 0.45) : lineHeight), 0);
    const areaTop = headerY + covSize + 48;
    const areaBottom = H - (lcard.ratio === "story" ? 230 : 140);
    let y = Math.max(areaTop + fontSize, areaTop + (areaBottom - areaTop - blockHeight) / 2 + fontSize);

    ctx.fillStyle = "#ffffff";
    if (lcard.style === "neon") {
      ctx.shadowColor = `rgba(${rgb1}, 0.7)`;
      ctx.shadowBlur = 24;
    }
    for (const ln of wrappedAll) {
      if (ln === "") { y += Math.round(lineHeight * 0.45); continue; }
      ctx.fillText(ln, padX, y);
      y += lineHeight;
    }
    ctx.shadowBlur = 0;

    const footY = H - (lcard.ratio === "story" ? 130 : 72);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "700 28px system-ui, -apple-system, Roboto, sans-serif";
    ctx.fillText("PULSE", padX, footY);
  }

  async function saveLyricCardPng() {
    const canvas = $("lyricCardCanvas");
    if (!canvas || !lcard.song) return;
    const safeName = (lcard.song.title || "lyrics").replace(/[\\/:*?"<>|]+/g, "").trim() || "lyrics";
    const filename = `Pulse - ${safeName}.png`;
    const btn = $("lcardDownloadBtn");
    if (btn) { btn.disabled = true; btn.textContent = "Ukládám..."; }
    try {
      const dataUrl = canvas.toDataURL("image/png");
      const r = await fetch("/api/export-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename, dataUrl }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) {
        triggerHaptic("medium");
        showToast(`Uloženo do ${d.folder || "Stažené/Pulse"}`);
      } else {
        throw new Error(d.error || "Chyba uložení");
      }
    } catch (err) {
      showToast(err.message || "Nepodařilo se uložit PNG.", true);
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "Uložit PNG"; }
    }
  }

  function syncLyricCardUI() {
    const body = $("lyricCardBody");
    if (!body) return;
    const lbl = $("lcardCountLabel");
    if (lbl) lbl.textContent = `Vyber 1 až 5 řádků (${lcard.selected.length}/5)${lcard.isTranslated ? " · Překlad" : ""}`;
    body.querySelectorAll("[data-lc-line]").forEach((btn) => {
      btn.classList.toggle("selected", lcard.selected.includes(Number(btn.dataset.lcLine)));
    });
    body.querySelectorAll("[data-lc-style]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lcStyle === lcard.style);
    });
    body.querySelectorAll("[data-lc-ratio]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lcRatio === lcard.ratio);
    });
    drawLyricCardCanvas();
  }

  function renderLyricCardModal() {
    const body = $("lyricCardBody");
    const foot = $("lyricCardFooter");
    if (!body || !foot) return;

    body.innerHTML = `
      <div class="lcard-layout">
        <div class="lcard-preview-col">
          <canvas id="lyricCardCanvas" class="lcard-canvas"></canvas>
        </div>
        <div>
          <div class="fun-section-label">Styl karty</div>
          <div class="fun-pill-group">
            ${[["dynamic", "Color-Dynamic"], ["minimal", "Minimal"], ["vinyl", "Vinyl"], ["neon", "Neon"]].map(([k, lbl]) =>
              `<button type="button" class="fun-pill ${lcard.style === k ? "active" : ""}" data-lc-style="${k}">${lbl}</button>`
            ).join("")}
          </div>
        </div>
        <div>
          <div class="fun-section-label">Formát</div>
          <div class="fun-pill-group">
            <button type="button" class="fun-pill ${lcard.ratio === "square" ? "active" : ""}" data-lc-ratio="square">Čtverec (1:1)</button>
            <button type="button" class="fun-pill ${lcard.ratio === "story" ? "active" : ""}" data-lc-ratio="story">Story (9:16)</button>
          </div>
        </div>
        <div>
          <div class="fun-section-label" id="lcardCountLabel">Vyber 1 až 5 řádků (${lcard.selected.length}/5)${lcard.isTranslated ? " · Překlad" : ""}</div>
          <div class="lcard-lines-list">
            ${lcard.lines.map((ln, idx) => `<button type="button" class="lcard-line-btn ${lcard.selected.includes(idx) ? "selected" : ""}" data-lc-line="${idx}">${escapeHtml(ln)}</button>`).join("")}
          </div>
        </div>
      </div>
    `;
    foot.innerHTML = `
      <button type="button" class="btn btn-secondary btn-sm" id="lcardCancelBtn">Zavřít</button>
      <button type="button" class="btn btn-primary btn-sm" id="lcardDownloadBtn">Uložit PNG</button>
    `;
    on("lcardCancelBtn", "click", closeLyricCard);
    on("lcardDownloadBtn", "click", saveLyricCardPng);
    drawLyricCardCanvas();
  }

  on("lyricCardBody", "click", (e) => {
    const ln = e.target.closest("[data-lc-line]");
    if (ln) {
      triggerHaptic("light");
      const idx = Number(ln.dataset.lcLine);
      if (lcard.selected.includes(idx)) {
        if (lcard.selected.length > 1) lcard.selected = lcard.selected.filter((x) => x !== idx);
      } else {
        if (lcard.selected.length >= 5) { showToast("Můžeš vybrat maximálně 5 řádků.", true); return; }
        lcard.selected.push(idx);
      }
      syncLyricCardUI();
      return;
    }
    const st = e.target.closest("[data-lc-style]");
    if (st) { lcard.style = st.dataset.lcStyle; syncLyricCardUI(); return; }
    const rt = e.target.closest("[data-lc-ratio]");
    if (rt) { lcard.ratio = rt.dataset.lcRatio; syncLyricCardUI(); return; }
  });

  // ===================== WIRING & PUBLIC API =====================
  on("openTournamentBtn", "click", openTournament);
  on("closeTournamentBtn", "click", closeTournament);
  on("tournamentSheet", "click", (e) => { if (e.target === $("tournamentSheet")) closeTournament(); });

  on("openQuizBtn", "click", openQuiz);
  on("closeQuizBtn", "click", closeQuiz);
  on("quizSheet", "click", (e) => { if (e.target === $("quizSheet")) closeQuiz(); });

  on("openLyricCardBtn", "click", () => openLyricCard(getSongById(state.playingId || state.selectedId)));
  on("fsLyricCardBtn", "click", () => openLyricCard(getSongById(state.playingId || state.selectedId)));
  on("closeLyricCardBtn", "click", closeLyricCard);
  on("lyricCardSheet", "click", (e) => { if (e.target === $("lyricCardSheet")) closeLyricCard(); });

  window.pulseFun = {
    openTournament, closeTournament,
    openQuiz, closeQuiz,
    openLyricCard, closeLyricCard,
  };
})();
