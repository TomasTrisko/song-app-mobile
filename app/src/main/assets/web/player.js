function applyPlayerStyle() {
  const isVinyl = (state.settings.playerStyle || "classic") === "vinyl";
  document.body.classList.toggle("player-vinyl", isVinyl);
  const btn = $("npStyleToggleBtn");
  const lbl = $("npStyleToggleLabel");
  if (btn) btn.classList.toggle("active", isVinyl);
  if (lbl) lbl.textContent = isVinyl ? "Klasický" : "Vinyl";
  syncVinylSpinSpeed();
}

function syncVinylSpinSpeed() {
  const rate = Math.max(0.45, Math.min(2.2, Number(audioEl.playbackRate) || 1));
  document.documentElement.style.setProperty("--vinyl-spin-dur", `${(8 / rate).toFixed(2)}s`);
  document.body.classList.toggle("is-playing", Boolean(state.playingId && !isAudioPaused()));
}

let fsStyleAnimTimer = null;
function applyFsStyle(styleVal = null) {
  const allowed = ["lyrics", "vinyl", "poster", "zen"];
  const ov = $("fsLyricsOverlay");
  const prev = ov?.dataset.fsStyle || state.settings.fsStyle || "lyrics";
  const next = allowed.includes(styleVal) ? styleVal : (allowed.includes(state.settings.fsStyle) ? state.settings.fsStyle : "lyrics");
  state.settings.fsStyle = next;
  if (ov) {
    ov.dataset.fsStyle = next;
    if (state.fsLyricsOpen && prev !== next && !state.settings.lightweightMode) {
      ov.classList.remove("fs-style-anim");
      void ov.offsetWidth;
      ov.classList.add("fs-style-anim");
      clearTimeout(fsStyleAnimTimer);
      fsStyleAnimTimer = setTimeout(() => ov.classList.remove("fs-style-anim"), 460);
    }
  }
  $("fsStyleTabs")?.querySelectorAll("[data-fs-style]").forEach((b) => b.classList.toggle("active", b.dataset.fsStyle === next));
  if (state.fsLyricsOpen && next !== "zen") {
    requestAnimationFrame(() => syncFsActiveLyric(state.activeLyricIdx, true));
  }
}

function openFsLyrics(styleOverride = null) {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song) { showToast("Nejprve vyber písničku.", true); return; }
  state.fsLyricsOpen = true;
  $("fsLyricsOverlay").classList.add("open");
  setAndroidKeepScreenOn(state.settings.keepScreenAwake !== false);
  vizSizeCache.delete("fsVisualizerCanvas");
  applyFsStyle(styleOverride || state.settings.fsStyle || state.settings.fsDefaultStyle || "lyrics");
  syncFsVizLabel();
  lastSeekPctStr = "";
  lastSeekCurStr = "";
  lastSeekTotStr = "";
  updateSeekbarUI();
  renderFsLyrics(true);
  requestAnimationFrame(() => syncFsActiveLyric(state.activeLyricIdx, true));
  scheduleAutoTranslate(song);
  if (USE_NATIVE_AUDIO && state.settings.lightweightMode && nativeAudio.playing) { stopNativePoll(); startNativePoll(); }
  if (!isAudioPaused()) startAnimationLoop();
}

function closeFsGradPopover() {
  $("fsGradPopover")?.classList.remove("open");
  $("fsColorsBtn")?.classList.remove("active");
}

function closeFsLyrics() {
  closeFsGradPopover();
  $("fsUpNextCard")?.classList.remove("visible");
  state.fsLyricsOpen = false;
  $("fsLyricsOverlay").classList.remove("open");
  setAndroidKeepScreenOn(false);
  releaseCanvas("fsVisualizerCanvas");
  if (USE_NATIVE_AUDIO && state.settings.lightweightMode && nativeAudio.playing) { stopNativePoll(); startNativePoll(); }
}

// ===================== PLAYBACK, SHUFFLE (100% FULL CYCLE + 80% CROSS-CYCLE COOLDOWN + PERSISTENT HISTORY), QUEUE, A-B LOOP =====================
const QUEUE_FILTER_LABELS = {
  top: "Nejhranější",
  recent: "Nedávno hrané",
  lyrics: "S lyrics",
  instrumental: "S instrumentálem",
};

function getPlayableQueue() {
  let base = state.playQueuePlaylistId ? [...getPlaylistSongs(state.playQueuePlaylistId)] : sortSongsList(state.songs);
  const filter = state.playQueuePlaylistId ? "all" : (state.playQueueFilter || "all");
  if (filter === "lyrics") {
    base = base.filter((s) => Boolean(s.lyrics && s.lyrics.trim()));
  } else if (filter === "instrumental") {
    base = base.filter((s) => Boolean(s.instrumentalFile));
  } else if (filter === "top") {
    base = base
      .filter((s) => { const st = getSongStat(s.id); return st.totalSeconds > 0 || st.playCount > 0; })
      .sort((a, b) => {
        const sa = getSongStat(a.id), sb = getSongStat(b.id);
        return (sb.totalSeconds - sa.totalSeconds) || (sb.playCount - sa.playCount);
      });
  } else if (filter === "recent") {
    base = base
      .filter((s) => getSongStat(s.id).lastPlayedAt > 0)
      .sort((a, b) => getSongStat(b.id).lastPlayedAt - getSongStat(a.id).lastPlayedAt);
  }
  if (!state.playQueuePlaylistId && typeof hasActiveAdvFilters === "function" && hasActiveAdvFilters()) {
    base = base.filter(matchesAdvFilters);
  }
  return base.filter((s) => s.audioFile);
}

function randInt(max) {
  if (max <= 1) return 0;
  if (window.crypto?.getRandomValues) {
    const buf = new Uint32Array(1);
    const lim = Math.floor(0x100000000 / max) * max;
    let r = 0;
    do { window.crypto.getRandomValues(buf); r = buf[0]; } while (r >= lim);
    return r % max;
  }
  return Math.floor(Math.random() * max);
}

const getShuffleQueueKey = () => {
  const adv = !state.playQueuePlaylistId && typeof getAdvFilterSignature === "function" ? getAdvFilterSignature() : "";
  return `${state.playQueuePlaylistId || "__all__"}::${state.playQueueFilter || "all"}${adv ? `::${adv}` : ""}`;
};
let shuffleStateDirty = false;

function persistShuffleState(force = false) {
  if (!force && state.isBackground) {
    shuffleStateDirty = true;
    return;
  }
  if (force && !shuffleStateDirty && !state.shuffleHistory.length) return;
  shuffleStateDirty = false;
  try {
    const maxH = Math.max(500, state.songs.length * 2);
    const hist = state.shuffleHistory.slice(-maxH);
    const shift = state.shuffleHistory.length - hist.length;
    const cur = Math.max(-1, Math.min(hist.length - 1, state.shuffleCursor - shift));
    localStorage.setItem("songapp_mobile_shuffle_state", JSON.stringify({ history: hist, cursor: cur, bags: state.shuffleBags }));
  } catch {}
}

function restoreShuffleState() {
  try {
    const raw = JSON.parse(localStorage.getItem("songapp_mobile_shuffle_state") || "null");
    if (!raw || typeof raw !== "object") return;
    if (Array.isArray(raw.history)) {
      const valid = raw.history.filter((id) => songMap.has(id));
      state.shuffleHistory = valid;
      const c = Number(raw.cursor);
      state.shuffleCursor = valid.length ? (isFinite(c) && c >= 0 ? Math.min(valid.length - 1, c) : valid.length - 1) : -1;
    }
    if (raw.bags && typeof raw.bags === "object") {
      const cleaned = {};
      for (const [k, arr] of Object.entries(raw.bags)) {
        if (Array.isArray(arr)) cleaned[k] = arr.filter((id) => songMap.has(id));
      }
      state.shuffleBags = cleaned;
    }
  } catch {}
}

function markPlayedInShuffleBag(id, qKey = getShuffleQueueKey()) {
  if (!id) return;
  const cur = Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : [];
  if (!cur.includes(id)) {
    cur.push(id);
    state.shuffleBags[qKey] = cur;
  }
}

function recordShuffleHistory(id) {
  if (!id) return;
  markPlayedInShuffleBag(id);
  if (state.shuffleCursor >= 0 && state.shuffleHistory[state.shuffleCursor] === id) { persistShuffleState(); return; }
  if (state.shuffleCursor >= 0 && state.shuffleCursor < state.shuffleHistory.length - 1) {
    state.shuffleHistory = state.shuffleHistory.slice(0, state.shuffleCursor + 1);
  }
  state.shuffleHistory.push(id);
  const maxHist = Math.max(500, state.songs.length * 2);
  if (state.shuffleHistory.length > maxHist) {
    state.shuffleHistory.splice(0, state.shuffleHistory.length - maxHist);
  }
  state.shuffleCursor = state.shuffleHistory.length - 1;
  persistShuffleState();
}

function ensureCurrentInShuffleHistory() {
  if (state.playingId && (state.shuffleCursor < 0 || state.shuffleHistory[state.shuffleCursor] !== state.playingId)) {
    recordShuffleHistory(state.playingId);
  }
}

function ensureShufflePreview(playable, count = 20) {
  const n = playable.length;
  if (n <= 1) { state.shufflePreview = []; return []; }
  const qKey = getShuffleQueueKey();
  const playableIds = new Set(playable.map((s) => s.id));
  state.shufflePreview = (state.shufflePreview || []).filter((id) => playableIds.has(id) && id !== state.playingId);
  const want = Math.min(count, n - 1);
  if (state.shufflePreview.length >= want) return state.shufflePreview;

  const bagPlayed = new Set((Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : []).filter((id) => playableIds.has(id)));
  if (state.playingId && playableIds.has(state.playingId)) bagPlayed.add(state.playingId);
  state.shufflePreview.forEach((id) => bagPlayed.add(id));

  const noRepeatWindow = Math.min(n - 1, Math.max(1, Math.floor(n * 0.8)));
  const recentOrder = [];
  const startIdx = state.shuffleCursor >= 0 ? Math.min(state.shuffleCursor, state.shuffleHistory.length - 1) : state.shuffleHistory.length - 1;
  for (let i = Math.max(0, startIdx - noRepeatWindow); i <= startIdx; i++) {
    const sid = state.shuffleHistory[i];
    if (sid && playableIds.has(sid)) recentOrder.push(sid);
  }
  if (state.playingId && playableIds.has(state.playingId) && recentOrder[recentOrder.length - 1] !== state.playingId) recentOrder.push(state.playingId);
  state.shufflePreview.forEach((id) => recentOrder.push(id));

  let safety = 0;
  while (state.shufflePreview.length < want && safety++ < want * 4) {
    let unplayed = playable.filter((s) => !bagPlayed.has(s.id));
    if (!unplayed.length) {
      bagPlayed.clear();
      if (state.playingId) bagPlayed.add(state.playingId);
      state.shufflePreview.forEach((id) => bagPlayed.add(id));
      unplayed = playable.filter((s) => !bagPlayed.has(s.id));
      if (!unplayed.length) break;
    }
    const recentSet = new Set(recentOrder.slice(-noRepeatWindow));
    const prevSet = new Set(state.shufflePreview);
    let cands = unplayed.filter((s) => !recentSet.has(s.id) && !prevSet.has(s.id));
    if (!cands.length) cands = unplayed.filter((s) => !prevSet.has(s.id) && s.id !== state.playingId);
    if (!cands.length) cands = playable.filter((s) => !prevSet.has(s.id) && s.id !== state.playingId);
    if (!cands.length) break;
    const pick = cands[randInt(cands.length)];
    state.shufflePreview.push(pick.id);
    bagPlayed.add(pick.id);
    recentOrder.push(pick.id);
  }
  return state.shufflePreview;
}

function pickNextShuffleSong(playable) {
  const n = playable.length;
  if (n <= 1) return playable[0] || null;
  const qKey = getShuffleQueueKey();
  const playableIds = new Set(playable.map((s) => s.id));
  ensureShufflePreview(playable, 20);
  let pickId = null;
  while (state.shufflePreview.length) {
    const cand = state.shufflePreview.shift();
    if (cand && cand !== state.playingId && playableIds.has(cand)) { pickId = cand; break; }
  }
  const pick = (pickId && getSongById(pickId)) || playable[randInt(n)];
  if (pick) {
    const bag = new Set((Array.isArray(state.shuffleBags[qKey]) ? state.shuffleBags[qKey] : []).filter((id) => playableIds.has(id)));
    if (state.playingId && playableIds.has(state.playingId)) bag.add(state.playingId);
    bag.add(pick.id);
    if (bag.size >= n) state.shuffleBags[qKey] = [pick.id];
    else state.shuffleBags[qKey] = [...bag];
    persistShuffleState();
    ensureShufflePreview(playable, 20);
  }
  return pick;
}

// ===================== INSTRUMENTAL / KARAOKE SWITCHING (RACE-SAFE) =====================
let instrumentalSwitchSeq = 0;
let pendingInstrumentalSwitch = null;
let vizSwitchHoldUntilTs = 0;
const isVizSwitchHolding = () => Boolean(pendingInstrumentalSwitch) || performance.now() < vizSwitchHoldUntilTs;

function cancelPendingInstrumentalSwitch() {
  instrumentalSwitchSeq++;
  vizSwitchHoldUntilTs = 0;
  if (pendingInstrumentalSwitch) {
    const prevMuted = pendingInstrumentalSwitch.savedMuted;
    try { pendingInstrumentalSwitch.cleanup(); } catch {}
    pendingInstrumentalSwitch = null;
    audioEl.muted = prevMuted;
  }
}

function getAudioUrlForSong(song, useInstrumental = false) {
  if (!song) return "";
  if (useInstrumental && song.instrumentalFile) {
    const v = encodeURIComponent(String(song.instrumentalUpdatedAt || song._ts || ""));
    return v ? `${song.instrumentalFile}?v=${v}` : song.instrumentalFile;
  }
  return song.audioFile || "";
}

function syncInstrumentalButtons() {
  const song = getSongById(state.playingId || state.selectedId);
  const hasInst = Boolean(song?.instrumentalFile);
  const isActive = Boolean(hasInst && state.playingId === song?.id && state.instrumentalMode);

  const npBtn = $("npInstrumentalBtn"), npLbl = $("npInstrumentalLabel");
  if (npBtn) {
    npBtn.style.display = hasInst ? "inline-flex" : "none";
    npBtn.classList.toggle("active", isActive);
  }
  if (npLbl) npLbl.textContent = isActive ? "Instrumentál" : "Karaoke";

  const lBtn = $("lyricsInstrumentalBtn");
  if (lBtn) {
    lBtn.style.display = hasInst ? "inline-flex" : "none";
    lBtn.classList.toggle("active", isActive);
  }

  const fBtn = $("fsInstrumentalBtn"), fLbl = $("fsInstrumentalLabel");
  if (fBtn) {
    fBtn.style.display = hasInst ? "flex" : "none";
    fBtn.classList.toggle("active", isActive);
  }
  if (fLbl) fLbl.textContent = isActive ? "Instrumentál" : "Karaoke";
}

function toggleInstrumentalMode(forceValue = null) {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song || !song.instrumentalFile) {
    if (forceValue === null) showToast("Tato skladba nemá nahraný instrumentál.", true);
    return;
  }
  if (state.playingId !== song.id) {
    togglePlaySong(song.id, undefined, true, forceValue === null ? true : Boolean(forceValue));
    return;
  }
  const nextMode = forceValue !== null ? Boolean(forceValue) : !state.instrumentalMode;
  triggerHaptic("light");

  if (USE_NATIVE_AUDIO) {
    if (typeof window.AndroidApp.nativeSwitchAudioSource === "function") {
      try {
        const nextUrl = getAudioUrlForSong(song, nextMode);
        window.AndroidApp.nativeSwitchAudioSource(song.id, nextUrl, nextMode);
        state.instrumentalMode = nextMode;
        syncInstrumentalButtons();
        showToast(nextMode ? "Přepnuto na Instrumentál (Karaoke)" : "Přepnuto na Originál");
      } catch {
        showToast("Přepnutí instrumentálu v nativním přehrávači selhalo.", true);
      }
    } else {
      showToast("Nativní přehrávač zatím nepodporuje živé přepnutí instrumentálu.", true);
    }
    return;
  }

  const savedTime = pendingInstrumentalSwitch
    ? pendingInstrumentalSwitch.resumeTime
    : (isFinite(audioEl.currentTime) ? audioEl.currentTime : 0);
  const savedPlaying = pendingInstrumentalSwitch
    ? pendingInstrumentalSwitch.wasPlaying
    : !audioEl.paused;
  const savedMuted = pendingInstrumentalSwitch
    ? pendingInstrumentalSwitch.savedMuted
    : Boolean(audioEl.muted);
  const switchStartedPerf = pendingInstrumentalSwitch
    ? pendingInstrumentalSwitch.switchStartedPerf
    : performance.now();

  if (pendingInstrumentalSwitch) {
    try { pendingInstrumentalSwitch.cleanup(); } catch {}
    pendingInstrumentalSwitch = null;
  }

  const seq = ++instrumentalSwitchSeq;
  state.instrumentalMode = nextMode;
  syncInstrumentalButtons();

  const nextUrl = getAudioUrlForSong(song, nextMode);
  if (!nextUrl) {
    state.instrumentalMode = false;
    audioEl.muted = savedMuted;
    syncInstrumentalButtons();
    return;
  }

  let settled = false;
  let fallbackTimer = null;
  let seekTimer = null;
  let seekDone = false;

  const cleanup = () => {
    audioEl.removeEventListener("loadedmetadata", onLoaded);
    audioEl.removeEventListener("seeked", onSeeked);
    if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
    if (seekTimer) { clearTimeout(seekTimer); seekTimer = null; }
  };

  const finishSwitch = () => {
    if (seekDone || seq !== instrumentalSwitchSeq) return;
    seekDone = true;
    cleanup();
    pendingInstrumentalSwitch = null;
    audioEl.muted = savedMuted;
    applyPitchRate();
    if (savedPlaying) {
      vizSwitchHoldUntilTs = performance.now() + 320;
      userPauseUntilTs = 0;
      audioEl.play().catch(() => {});
    } else {
      vizSwitchHoldUntilTs = 0;
    }
    updateSeekbarUI();
    updateActiveLyric(true);
    notifyAndroidPlayback(!audioEl.paused);
    updateMediaSession(song);
  };

  const onSeeked = () => {
    if (seq !== instrumentalSwitchSeq) return;
    finishSwitch();
  };

  const onLoaded = () => {
    if (settled || seq !== instrumentalSwitchSeq) { cleanup(); return; }
    settled = true;
    if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null; }
    audioEl.removeEventListener("loadedmetadata", onLoaded);
    const dur = isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : savedTime;
    const elapsed = savedPlaying ? Math.min(0.6, ((performance.now() - switchStartedPerf) / 1000) * (audioEl.playbackRate || 1)) : 0;
    const targetTime = Math.max(0, Math.min(savedTime + elapsed, Math.max(0, dur - 0.08)));
    if (targetTime <= 0.05) {
      finishSwitch();
      return;
    }
    audioEl.addEventListener("seeked", onSeeked);
    seekTimer = setTimeout(() => finishSwitch(), 450);
    try { audioEl.currentTime = targetTime; } catch { finishSwitch(); }
  };

  pendingInstrumentalSwitch = { seq, resumeTime: savedTime, wasPlaying: savedPlaying, savedMuted, switchStartedPerf, cleanup };
  if (savedPlaying) vizSwitchHoldUntilTs = performance.now() + 900;
  audioEl.muted = true;
  audioEl.addEventListener("loadedmetadata", onLoaded);
  fallbackTimer = setTimeout(() => {
    if (!settled && seq === instrumentalSwitchSeq) onLoaded();
  }, 4000);

  audioEl.src = nextUrl;
  audioEl.load();
  showToast(nextMode ? "Přepnuto na Instrumentál (Karaoke)" : "Přepnuto na Originál");
}

function togglePlaySong(id, queuePlaylistId = undefined, recordHistory = true, startInstrumental = null, queueFilter = undefined) {
  const song = getSongById(id);
  if (!song || !song.audioFile) { showToast("Tato písnička nemá audio soubor.", true); return; }

  const prevPl = state.playQueuePlaylistId;
  const prevFilter = state.playQueueFilter || "all";
  if (queuePlaylistId !== undefined) state.playQueuePlaylistId = queuePlaylistId;
  if (queueFilter !== undefined) state.playQueueFilter = queueFilter || "all";
  else if (queuePlaylistId !== undefined && queuePlaylistId !== prevPl) state.playQueueFilter = "all";
  if ((state.playQueueFilter === "instrumental" && !song.instrumentalFile) || (state.playQueueFilter === "lyrics" && !(song.lyrics && song.lyrics.trim()))) {
    state.playQueueFilter = "all";
  }
  if (prevPl !== state.playQueuePlaylistId || prevFilter !== state.playQueueFilter) state.shufflePreview = [];
  state.selectedId = id;
  triggerHaptic("light");

  if (USE_NATIVE_AUDIO) {
    if (state.playingId !== id) {
      const wantInstrumental = startInstrumental !== null ? Boolean(startInstrumental) : Boolean(state.instrumentalMode);
      state.instrumentalMode = Boolean(wantInstrumental && song.instrumentalFile);
    }
    applyDynamicColor(song);
    const qArg = queuePlaylistId === undefined ? "__KEEP__" : (queuePlaylistId || "");
    try { window.AndroidApp.nativePlaySong(id, qArg, Boolean(recordHistory)); } catch {}
    return;
  }

  if (state.playingId === id) {
    ensureAudioGraph();
    if (audioEl.paused) { userPauseUntilTs = 0; audioEl.play().catch(() => {}); }
    else { markIntentionalPause(); audioEl.pause(); }
    return;
  }

  cancelPendingInstrumentalSwitch();
  const wantInstrumental = startInstrumental !== null ? Boolean(startInstrumental) : Boolean(state.instrumentalMode);
  state.instrumentalMode = Boolean(wantInstrumental && song.instrumentalFile);
  flushJsListeningTime(true);
  jsPlayCountedId = null;
  state.playingId = id;
  state.loopA = null;
  state.loopB = null;
  state.parsedLyrics = null;
  state.renderedLyricsKey = "";
  state.activeLyricIdx = -1;
  cachedDetailLyricNodes = [];
  if (recordHistory) recordShuffleHistory(id);

  ensureAudioGraph();
  audioEl.src = getAudioUrlForSong(song, state.instrumentalMode);
  applyPitchRate();
  audioEl.play().catch(() => {});
  if (state.isBackground) {
    uiDirtyFromBackground = true;
    if (state.settings.rememberPlaybackState) {
      state.settings.lastSongId = id;
      state.settings.lastSongTime = 0;
    }
  } else {
    setSeekProgress(0);
    applyDynamicColor(song);
    syncSongListPlayingStates();
    renderPlayer();
    renderNowPlaying();
    if ($("queueSheet")?.classList.contains("open")) renderQueueSheet();
    if (state.fsLyricsOpen) renderFsLyrics(true);
    scheduleAutoTranslate(song);
  }
  updateMediaSession(song);
}

function playAdjacent(step, isAutoEnd = false) {
  if(step>0 && !isAutoEnd && !audioEl.paused && audioEl.currentTime<audioEl.duration*.8) pulseHistory.update(state.playingId,0,true);
  if (USE_NATIVE_AUDIO) {
    triggerHaptic("light");
    try {
      if (step >= 0) window.AndroidApp.nativeNext();
      else window.AndroidApp.nativePrev();
    } catch {}
    return;
  }
  if (isAutoEnd && state.repeatMode === "one" && state.playingId) {
    audioEl.currentTime = 0;
    audioEl.play().catch(() => {});
    return;
  }
  if (step > 0 && state.upNextQueue.length > 0) {
    const nextId = state.upNextQueue.shift();
    renderQueuePill();
    if (state.npTab === "fx") renderUpNextList();
    if (getSongById(nextId)?.audioFile) { togglePlaySong(nextId, state.playQueuePlaylistId, true, null, state.playQueueFilter); return; }
  }

  const playable = getPlayableQueue();
  if (!playable.length) return;
  const playableIds = new Set(playable.map((s) => s.id));
  if (playable.length === 1 && playable[0].id === state.playingId) {
    if (isAutoEnd && state.repeatMode === "off") return;
    audioEl.currentTime = 0;
    audioEl.play().catch(() => {});
    return;
  }

  if (state.shuffle) {
    ensureCurrentInShuffleHistory();
    if (step < 0) {
      // Navigate backward through remembered shuffle history
      for (let i = state.shuffleCursor - 1; i >= 0; i--) {
        const prevId = state.shuffleHistory[i];
        if (prevId && prevId !== state.playingId && playableIds.has(prevId) && getSongById(prevId)?.audioFile) {
          state.shuffleCursor = i;
          persistShuffleState();
          togglePlaySong(prevId, undefined, false, null, state.playQueueFilter);
          return;
        }
      }
      // At very start of history: restart current song if past 2s, else pick another and prepend so Next returns here
      if (state.playingId && isFinite(audioEl.currentTime) && audioEl.currentTime > 2) {
        audioEl.currentTime = 0;
        updateSeekbarUI();
        return;
      }
      const pick = pickNextShuffleSong(playable);
      if (pick) {
        state.shuffleHistory.unshift(pick.id);
        state.shuffleCursor = 0;
        persistShuffleState();
        togglePlaySong(pick.id, undefined, false, null, state.playQueueFilter);
      }
      return;
    }

    if (step > 0) {
      // If user previously stepped back in shuffle history, step forward to the exact remembered song first
      for (let i = state.shuffleCursor + 1; i < state.shuffleHistory.length; i++) {
        const nextId = state.shuffleHistory[i];
        if (nextId && nextId !== state.playingId && playableIds.has(nextId) && getSongById(nextId)?.audioFile) {
          state.shuffleCursor = i;
          persistShuffleState();
          togglePlaySong(nextId, undefined, false, null, state.playQueueFilter);
          return;
        }
      }
      const pick = pickNextShuffleSong(playable);
      if (pick) togglePlaySong(pick.id, undefined, true, null, state.playQueueFilter);
      return;
    }
  }

  const curIdx = playable.findIndex((s) => s.id === state.playingId);
  let nextIdx = curIdx < 0 ? 0 : curIdx + step;
  if (nextIdx >= playable.length) {
    if (state.repeatMode === "all" || !isAutoEnd) nextIdx = 0;
    else return;
  }
  if (nextIdx < 0) nextIdx = playable.length - 1;
  togglePlaySong(playable[nextIdx].id, undefined, true, null, state.playQueueFilter);
}

function enqueueUpNext(songId) {
  const song = getSongById(songId);
  if (!song || !song.audioFile) { showToast("Písnička nemá audio.", true); return; }
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeEnqueueUpNext(songId); } catch {}
  } else {
    state.upNextQueue.push(songId);
    renderQueuePill();
    renderUpNextList();
  }
  triggerHaptic("light");
  showToast(`Zařazeno jako další: ${song.title}`);
}

