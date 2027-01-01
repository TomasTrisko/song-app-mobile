function renderQueuePill() {
  const n = state.upNextQueue.length;
  const badge = $("queuePillCount");
  if (badge) {
    badge.style.display = n > 0 ? "inline-flex" : "none";
    badge.textContent = String(n);
  }
  if ($("queueSheet")?.classList.contains("open")) renderQueueSheet();
}

function getUpcomingQueueSongs(limit = 20) {
  const playable = getPlayableQueue();
  if (!playable.length) return [];
  const playableIds = new Set(playable.map((s) => s.id));
  if (state.shuffle && playable.length > 1) {
    const out = [], seen = new Set();
    if (state.playingId) seen.add(state.playingId);
    if (state.shuffleCursor >= 0 && state.shuffleCursor < state.shuffleHistory.length - 1) {
      for (let i = state.shuffleCursor + 1; i < state.shuffleHistory.length && out.length < limit; i++) {
        const s = getSongById(state.shuffleHistory[i]);
        if (s?.audioFile && playableIds.has(s.id) && !seen.has(s.id)) { seen.add(s.id); out.push(s); }
      }
    }
    const previewIds = ensureShufflePreview(playable, limit);
    for (const id of previewIds) {
      if (out.length >= limit) break;
      const s = getSongById(id);
      if (s?.audioFile && !seen.has(s.id)) { seen.add(s.id); out.push(s); }
    }
    return out;
  }
  const idx = playable.findIndex((s) => s.id === state.playingId);
  const start = idx >= 0 ? idx + 1 : 0;
  const out = [];
  for (let i = start; i < playable.length && out.length < limit; i++) out.push(playable[i]);
  if (state.repeatMode === "all" && idx > 0) {
    for (let i = 0; i < idx && out.length < limit; i++) out.push(playable[i]);
  }
  return out;
}

function renderQueueSheet() {
  const pl = state.playQueuePlaylistId ? state.playlists.find((p) => p.id === state.playQueuePlaylistId) : null;
  const filterName = !pl ? (QUEUE_FILTER_LABELS[state.playQueueFilter] || null) : null;
  const advLabel = !pl && typeof getAdvFilterLabel === "function" ? getAdvFilterLabel() : "";
  const srcName = [pl ? pl.name : "Všechny písničky", filterName, advLabel || null].filter(Boolean).join(" • ");
  const bits = [srcName, state.shuffle ? "Shuffle" : null, state.repeatMode === "one" ? "Opakovat 1" : state.repeatMode === "all" ? "Opakovat vše" : null].filter(Boolean);
  $("queueSheetSource").textContent = bits.join(" • ");

  const cur = getSongById(state.playingId);
  const isPlaying = Boolean(cur && !isAudioPaused());
  $("queueSheetNow").innerHTML = cur ? `
    <div class="queue-now-card">
      <div class="queue-now-cover">${renderCoverHtml(cur, 18)}</div>
      <div class="queue-meta">
        <div class="queue-title ellipsis">${escapeHtml(cur.title)}</div>
        <div class="queue-artist ellipsis">${escapeHtml(cur.artist || "Neznámý interpret")}</div>
      </div>
      <div class="queue-eq-bars ${isPlaying ? "active" : ""}"><span></span><span></span><span></span></div>
    </div>` : `<div class="queue-empty-hint">Momentálně nic nehraje.</div>`;

  state.upNextQueue = state.upNextQueue.filter((id) => Boolean(getSongById(id)?.audioFile));
  const upN = state.upNextQueue.length;
  $("queueSheetUpNextCount").textContent = String(upN);
  $("queueSheetClearBtn").style.display = upN > 0 ? "inline-flex" : "none";
  $("queueSheetUpNextList").innerHTML = upN ? state.upNextQueue.map((id, idx) => {
    const s = getSongById(id);
    return `<div class="queue-item" data-qs-up-idx="${idx}">
      <div class="queue-cover">${renderCoverHtml(s, 16)}</div>
      <div class="queue-meta"><div class="queue-title ellipsis">${escapeHtml(s.title)}</div><div class="queue-artist ellipsis">${escapeHtml(s.artist || "Neznámý interpret")}</div></div>
      <div class="queue-item-actions">
        ${idx > 0 ? `<button type="button" class="queue-mini-btn" data-qs-move="-1" data-qs-idx="${idx}" title="Nahoru">${ICONS.chevUp(14)}</button>` : ""}
        ${idx < upN - 1 ? `<button type="button" class="queue-mini-btn" data-qs-move="1" data-qs-idx="${idx}" title="Dolů">${ICONS.chevDown(14)}</button>` : ""}
        <button type="button" class="queue-mini-btn danger" data-qs-remove="${idx}" title="Odebrat">${ICONS.close(14)}</button>
      </div>
    </div>`;
  }).join("") : `<div class="queue-empty-hint">Zatím nic nepřidáno. Přes menu <strong>⋮</strong> u skladby zvol <strong>Přehrát jako další</strong>.</div>`;

  $("queueSheetUpcomingTitle").textContent = state.shuffle ? `Náhodně dál (${srcName})` : `Následuje z: ${srcName}`;
  $("queueSheetReshuffleBtn").style.display = state.shuffle ? "inline-flex" : "none";
  const upcoming = getUpcomingQueueSongs(20);
  $("queueSheetUpcomingList").innerHTML = upcoming.length ? upcoming.map((s, idx) => `
    <div class="queue-item" data-qs-upcoming-id="${s.id}">
      <span class="queue-idx">${idx + 1}</span>
      <div class="queue-cover">${renderCoverHtml(s, 16)}</div>
      <div class="queue-meta"><div class="queue-title ellipsis">${escapeHtml(s.title)}</div><div class="queue-artist ellipsis">${escapeHtml(s.artist || "Neznámý interpret")}</div></div>
      <div class="queue-item-actions">
        <button type="button" class="queue-mini-btn" data-qs-enqueue="${s.id}" title="Přehrát jako další">${ICONS.plus(15)}</button>
      </div>
    </div>`).join("") : `<div class="queue-empty-hint">Konec seznamu. Zapni <strong>Opakování</strong> nebo <strong>Shuffle</strong>.</div>`;
}

function openQueueSheet() {
  renderQueueSheet();
  triggerHaptic("light");
  $("queueSheet").classList.add("open");
}
function closeQueueSheet() {
  $("queueSheet").classList.remove("open");
}

function renderUpNextList() {
  const el = $("upNextList");
  if (!state.upNextQueue.length) {
    el.innerHTML = `<div class="fx-sub">Fronta je prázdná. Přidej skladbu přes menu možností u písničky.</div>`;
    return;
  }
  el.innerHTML = state.upNextQueue.map((id, idx) => {
    const s = getSongById(id);
    if (!s) return "";
    return `<div class="upnext-item"><span class="ellipsis">${idx + 1}. ${escapeHtml(s.title)}</span><button type="button" class="btn btn-secondary btn-xs" data-remove-q="${idx}" title="Odebrat">${ICONS.close(13)}</button></div>`;
  }).join("");
}

function renderAbLoop() {
  const dur = getAudioDuration();
  const hasA = state.loopA !== null;
  const hasB = state.loopB !== null;
  $("abLoopBtn").classList.toggle("active", hasA);
  $("abLoopBtnText").textContent = !hasA ? "A–B" : !hasB ? `A: ${formatTime(state.loopA)}` : `${formatTime(state.loopA)}–${formatTime(state.loopB)}`;
  $("abLoopBtnFx").textContent = !hasA ? "Nastavit A" : !hasB ? "Nastavit B" : "Zrušit A–B";
  $("abLoopStatus").textContent = !hasA
    ? "Vypnuto – nastav bod A a B pro opakování části skladby."
    : !hasB
      ? `Bod A nastaven na ${formatTime(state.loopA)}. Klepni pro nastavení bodu B.`
      : `Aktivní smyčka: ${formatTime(state.loopA)} až ${formatTime(state.loopB)}`;
  $("abLoopBadge").style.display = hasA ? "inline" : "none";
  $("abLoopBadge").textContent = hasB ? `A–B ${formatTime(state.loopA)}–${formatTime(state.loopB)}` : hasA ? `A: ${formatTime(state.loopA)}` : "";
  $("abMarkerA").style.display = hasA && isFinite(dur) && dur > 0 ? "block" : "none";
  $("abMarkerB").style.display = hasB && isFinite(dur) && dur > 0 ? "block" : "none";
  if (hasA && dur > 0) $("abMarkerA").style.left = `${(state.loopA / dur) * 100}%`;
  if (hasB && dur > 0) $("abMarkerB").style.left = `${(state.loopB / dur) * 100}%`;
}

function handleAbLoopClick() {
  const dur = getAudioDuration();
  if (!state.playingId || !isFinite(dur) || dur <= 0) { showToast("Nejprve spusť písničku.", true); return; }
  triggerHaptic("light");
  if (state.loopA === null) {
    state.loopA = getAudioTime();
    state.loopB = null;
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeSetAbLoop(Math.round(state.loopA * 1000), -1); } catch {} }
    showToast(`Bod A nastaven (${formatTime(state.loopA)})`);
  } else if (state.loopB === null) {
    const t = getAudioTime();
    if (t <= state.loopA + 0.4) { showToast("Bod B musí být až za bodem A.", true); return; }
    state.loopB = t;
    if (USE_NATIVE_AUDIO) {
      try {
        window.AndroidApp.nativeSetAbLoop(Math.round(state.loopA * 1000), Math.round(state.loopB * 1000));
        window.AndroidApp.nativeSeekTo(Math.round(state.loopA * 1000));
      } catch {}
    } else {
      audioEl.currentTime = state.loopA;
      startAnimationLoop();
    }
    showToast("Smyčka A–B aktivní");
  } else {
    state.loopA = null;
    state.loopB = null;
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeSetAbLoop(-1, -1); } catch {} }
    showToast("Smyčka A–B zrušena");
  }
  renderAbLoop();
}

function enforceAbLoop() {
  if (USE_NATIVE_AUDIO) return;
  if (state.loopA !== null && state.loopB !== null && audioEl.currentTime >= state.loopB) {
    audioEl.currentTime = state.loopA;
  }
}

// ===================== PROGRESS BAR & SCRUBBER =====================
let lastSeekPctStr = "";
let lastSeekCurStr = "";
let lastSeekTotStr = "";
function setSeekProgress(pct) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  const pStr = `${clamped.toFixed(1)}%`;
  if (pStr === lastSeekPctStr) return;
  lastSeekPctStr = pStr;
  if (state.npOpen) {
    const sb = $("seekBar");
    if (sb) {
      sb.value = clamped;
      sb.style.setProperty("--seek-pct", pStr);
    }
  }
  if (state.fsLyricsOpen) {
    const fs = $("fsSeekBar");
    if (fs) {
      fs.value = clamped;
      fs.style.setProperty("--seek-pct", pStr);
    }
  }
  const mf = $("miniProgressFill");
  if (mf) mf.style.width = pStr;
}

let fsUpNextDismissedSongId = null, lastFsUpNextKey = "", lastFsUpNextSec = -1;

function getNextUpTrack() {
  if (!state.playingId) return null;
  if (state.repeatMode === "one") {
    const cur = getSongById(state.playingId);
    return cur ? { song: cur, isRepeatOne: true, baseLabel: "Opakuje se" } : null;
  }
  if (state.upNextQueue.length) {
    for (const id of state.upNextQueue) {
      const s = getSongById(id);
      if (s?.audioFile) return { song: s, isRepeatOne: false, baseLabel: "Další ve frontě" };
    }
  }
  const upcoming = getUpcomingQueueSongs(1);
  if (upcoming.length) {
    return { song: upcoming[0], isRepeatOne: false, baseLabel: state.shuffle ? "Další · Shuffle" : "Další ve frontě" };
  }
  return null;
}

function updateFsUpNextCard(curSec, durSec) {
  const card = $("fsUpNextCard");
  if (!card) return;
  if (state.settings.fsUpNextEnabled === false || !state.fsLyricsOpen || !state.playingId || !isFinite(durSec) || durSec <= 2) {
    card.classList.remove("visible");
    return;
  }
  if (fsUpNextDismissedSongId && fsUpNextDismissedSongId !== state.playingId) fsUpNextDismissedSongId = null;
  if (fsUpNextDismissedSongId === state.playingId) {
    card.classList.remove("visible");
    return;
  }
  const cfgLead = Math.max(5, Math.min(60, Number(state.settings.fsUpNextLeadSec || 18)));
  const leadWindow = durSec < cfgLead + 8 ? Math.max(4, durSec * 0.38) : cfgLead;
  const rem = durSec - curSec;
  if (rem <= 0.25 || rem > leadWindow) {
    card.classList.remove("visible");
    return;
  }
  const info = getNextUpTrack();
  if (!info?.song) {
    card.classList.remove("visible");
    return;
  }
  const song = info.song;
  const key = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}::${info.baseLabel}`;
  if (lastFsUpNextKey !== key) {
    lastFsUpNextKey = key;
    $("fsUpNextTitle").textContent = song.title || "Bez názvu";
    $("fsUpNextArtist").textContent = song.artist || "Neznámý interpret";
    const cov = $("fsUpNextCover");
    if (cov) cov.innerHTML = showCovers() ? renderCoverHtml(song, 16) : "";
    card.dataset.repeatOne = info.isRepeatOne ? "1" : "0";
  }
  const secLeft = Math.max(1, Math.ceil(rem));
  if (secLeft !== lastFsUpNextSec || !card.classList.contains("visible")) {
    lastFsUpNextSec = secLeft;
    $("fsUpNextLabel").textContent = `${info.baseLabel} · ${secLeft} s`;
  }
  const fill = $("fsUpNextBarFill");
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, (rem / leadWindow) * 100)).toFixed(1)}%`;
  card.classList.add("visible");
}

function updateSeekbarUI() {
  const dur = getAudioDuration();
  const curSec = getAudioTime();
  if (!isFinite(dur) || dur <= 0) {
    setSeekProgress(0);
    return;
  }
  const pct = (curSec / dur) * 100;
  const cur = formatTime(curSec);
  const tot = formatTime(dur);
  setSeekProgress(pct);
  if (state.npOpen) {
    if (cur !== lastSeekCurStr) {
      $("currentTime").textContent = cur;
    }
    if (tot !== lastSeekTotStr) {
      $("totalTime").textContent = tot;
    }
  }
  if (state.fsLyricsOpen) {
    if (cur !== lastSeekCurStr) {
      $("fsCurTime").textContent = cur;
    }
    if (tot !== lastSeekTotStr) {
      $("fsTotalTime").textContent = tot;
    }
    updateFsUpNextCard(curSec, dur);
  }
  lastSeekCurStr = cur;
  lastSeekTotStr = tot;
}

// ===================== RENDER PLAYER & NOW PLAYING =====================
function renderPlayer() {
  const song = getSongById(state.playingId);
  const playing = Boolean(song && !isAudioPaused());
  document.body.classList.toggle("is-playing", playing);

  $("miniPlayer").style.display = song ? "block" : "none";
  if (song) {
    $("miniTitle").textContent = getDisplaySongTitle(song);
    $("miniArtist").textContent = song.artist || "Neznámý interpret";
    const coverKey = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}`;
    if ($("miniCover").dataset.coverKey !== coverKey) {
      $("miniCover").dataset.coverKey = coverKey;
      $("miniCover").innerHTML = renderCoverHtml(song, 20);
    }
  }
  $("miniPlayIcon").style.display = playing ? "none" : "block";
  $("miniPauseIcon").style.display = playing ? "block" : "none";
  $("playIcon").style.display = playing ? "none" : "block";
  $("pauseIcon").style.display = playing ? "block" : "none";
  $("fsPlayIcon").style.display = playing ? "none" : "block";
  $("fsPauseIcon").style.display = playing ? "block" : "none";

  $("shuffleBtn").classList.toggle("active", state.shuffle);
  $("repeatBtn").classList.toggle("active", state.repeatMode !== "off");
  $("repeatOneDot").style.display = state.repeatMode === "one" ? "block" : "none";
  renderAbLoop();
  renderQueuePill();
  syncInstrumentalButtons();
}

function renderNowPlayingHeaderAndActions() {
  const pl = state.playQueuePlaylistId ? state.playlists.find((p) => p.id === state.playQueuePlaylistId) : null;
  const filterName = !pl ? (QUEUE_FILTER_LABELS[state.playQueueFilter] || null) : null;
  $("npQueueLabel").textContent = [pl ? pl.name : "Všechny písničky", filterName].filter(Boolean).join(" • ");
}

function renderNowPlaying() {
  const song = getSongById(state.playingId || state.selectedId);
  renderNowPlayingHeaderAndActions();
  if (!song) return;

  const st = getSongStat(song.id);
  const bpmNum = getValidBpm(song);
  const bpmSuffix = bpmNum ? `${song.bpmVerified ? "✓ " : ""}${bpmNum} BPM` : "— BPM";
  const statSuffix = st.totalSeconds >= 60 ? formatListenMinutes(st.totalSeconds) : "";
  $("npTitle").textContent = getDisplaySongTitle(song);
  $("npArtist").textContent = [song.artist || "Neznámý interpret", song.album, statSuffix, bpmSuffix, song.instrumentalFile ? "INST" : ""].filter(Boolean).join(" • ");
  syncInstrumentalButtons();
  $("npBgBlur").style.backgroundImage = song.coverFile && !state.settings.lightweightMode ? `url("${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}")` : "none";

  const coverKey = `${song.id}::${song.coverFile || ""}::${getCoverVersion(song)}::${showCovers() ? 1 : 0}`;
  const covBox = $("npCoverBox");
  if (covBox.dataset.coverKey !== coverKey) {
    covBox.dataset.coverKey = coverKey;
    covBox.innerHTML = renderCoverHtml(song, 54);
    if (!state.settings.lightweightMode) {
      covBox.classList.remove("cover-pop");
      requestAnimationFrame(() => covBox.classList.add("cover-pop"));
    }
  }
  if (state.npOpen && state.npTab === "lyrics") renderLyricsView(song, false);
  if (state.npOpen && state.npTab === "fx") renderUpNextList();
}

// ===================== WEB AUDIO: POWER-EFFICIENT LAZY GRAPH (REVERB, LOUDNESS NORMALIZATION, ZERO BG FFT) =====================
