function openPlaylistModal(plId = null) {
  state.editingPlaylistId = plId;
  const pl = plId ? state.playlists.find((p) => p.id === plId) : null;
  $("playlistModalTitle").textContent = pl ? "Přejmenovat playlist" : "Nový playlist";
  $("playlistNameInput").value = pl ? pl.name : "";
  $("playlistModal").classList.add("open");
  setTimeout(() => $("playlistNameInput").focus(), 120);
}

async function savePlaylist(e) {
  e.preventDefault();
  const name = $("playlistNameInput").value.trim();
  if (!name) return;
  try {
    const res = await fetch(state.editingPlaylistId ? `/api/playlists/${state.editingPlaylistId}` : "/api/playlists", {
      method: state.editingPlaylistId ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error();
    const saved = await res.json();
    const idx = state.playlists.findIndex((p) => p.id === saved.id);
    if (idx >= 0) state.playlists[idx] = saved;
    else state.playlists.unshift(saved);
    $("playlistModal").classList.remove("open");
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    renderPlaylists();
    showToast(state.editingPlaylistId ? "Playlist přejmenován" : "Playlist vytvořen");
  } catch { showToast("Nepodařilo se uložit playlist.", true); }
}

function deleteActivePlaylist() {
  const pl = state.playlists.find((p) => p.id === state.activePlaylistId);
  if (!pl) return;
  openConfirmSheet({
    title: "Smazat playlist?",
    descHtml: `Opravdu smazat playlist <strong style="color:var(--text-primary);">${escapeHtml(pl.name)}</strong>? Písničky zůstanou uložené v knihovně.`,
    confirmLabel: "Smazat",
    onConfirm: async () => {
      try {
        const res = await fetch(`/api/playlists/${pl.id}`, { method: "DELETE" });
        if (!res.ok) throw new Error();
        state.playlists = state.playlists.filter((p) => p.id !== pl.id);
        closeConfirmSheet();
        closePlaylistDetail();
        renderPlaylists();
        showToast("Playlist smazán");
      } catch {
        showToast("Nepodařilo se smazat playlist.", true);
      }
    },
  });
}

async function toggleSongInPlaylist(plId, songId, include) {
  const pl = state.playlists.find((p) => p.id === plId);
  if (!pl) return;
  const set = new Set(pl.songIds || []);
  if (include) set.add(songId); else set.delete(songId);
  try {
    const res = await fetch(`/api/playlists/${plId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ songIds: [...set] }),
    });
    if (!res.ok) throw new Error();
    const updated = await res.json();
    const idx = state.playlists.findIndex((p) => p.id === updated.id);
    if (idx >= 0) state.playlists[idx] = updated;
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    renderPlaylists();
    renderAddToPlaylistChecklist();
  } catch { showToast("Nepodařilo se upravit playlist.", true); }
}

async function moveSongInPlaylist(plId, songId, dir) {
  const pl = state.playlists.find((p) => p.id === plId);
  if (!pl || !Array.isArray(pl.songIds)) return;
  const idx = pl.songIds.indexOf(songId);
  const next = idx + (dir === "up" ? -1 : 1);
  if (idx < 0 || next < 0 || next >= pl.songIds.length) return;
  const ids = [...pl.songIds];
  [ids[idx], ids[next]] = [ids[next], ids[idx]];
  try {
    const res = await fetch(`/api/playlists/${plId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ songIds: ids }),
    });
    if (res.ok) {
      const updated = await res.json();
      const pi = state.playlists.findIndex((p) => p.id === updated.id);
      if (pi >= 0) state.playlists[pi] = updated;
      if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
      renderPlaylists();
    }
  } catch {}
}

function openAddToPlaylistModal(songId) {
  const song = getSongById(songId);
  if (!song) return;
  state.addToPlaylistSongId = songId;
  $("addToPlSongName").textContent = song.title;
  $("quickNewPlaylistInput").value = "";
  renderAddToPlaylistChecklist();
  $("addToPlaylistModal").classList.add("open");
}

function renderAddToPlaylistChecklist() {
  const sid = state.addToPlaylistSongId;
  const el = $("playlistCheckList");
  const manualPls = state.playlists.filter((p) => !p.smart);
  if (!manualPls.length) {
    el.innerHTML = `<div class="setting-desc">Zatím nemáš žádný běžný playlist. Vytvoř první níže.</div>`;
    return;
  }
  el.innerHTML = manualPls.map((pl) => {
    const has = Array.isArray(pl.songIds) && pl.songIds.includes(sid);
    return `<label class="pl-check-item"><input type="checkbox" data-pl-toggle="${escapeHtml(pl.id)}" ${has ? "checked" : ""} /><span style="flex:1;font-weight:600;">${escapeHtml(pl.name)}</span><span class="setting-desc">${(pl.songIds || []).length}</span></label>`;
  }).join("");
}

// ===================== ONLINE AUTO-BPM (SINGLE + ALL SONGS IN SETTINGS) =====================
let autoTagPollTimer = null, autoTagLastUpdated = -1, autoTagLastState = "idle";

function updateAutoTagCoverageBadge() {
  const b = $("autoTagCoverageBadge"); if (!b) return;
  const total = state.songs.length;
  const withBpm = state.songs.filter((s) => getValidBpm(s) !== null).length;
  const verified = state.songs.filter((s) => getValidBpm(s) !== null && s.bpmVerified).length;
  b.textContent = verified > 0
    ? `Namapováno: ${withBpm} / ${total} · ✓ ${verified}`
    : `Namapováno: ${withBpm} / ${total}`;
}

async function runSingleAutoTag(title, artist, bpmInputId, btnId, songId = "") {
  if (!state.serverAvailable) { showToast("Lokální server není dostupný.", true); return; }
  const sid = songId || state.editingId || "";
  if (!sid) { showToast("Nejprve skladbu ulož s audio souborem, pak spusť analýzu BPM.", true); return; }
  const btn = $(btnId), orig = btn ? btn.textContent : "";
  if (btn) { btn.disabled = true; btn.textContent = "Analyzuji..."; }
  try {
    const r = await fetch("/api/bpm/detect", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ songId: sid, save: false }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Detekce BPM selhala");
    const foundBpm = getValidBpm(d);
    if (foundBpm !== null && $(bpmInputId)) $(bpmInputId).value = String(foundBpm);
    triggerHaptic("light");
    showToast(foundBpm !== null ? `Detekováno ${foundBpm} BPM (jistota: ${Math.round((Number(d.confidence) || 0) * 100)}%)` : (d.error || "BPM nebylo z audia jednoznačně zjištěno"), foundBpm === null);
  } catch (err) { showToast(err.message || "Detekce BPM selhala", true); }
  finally { if (btn) { btn.disabled = false; btn.textContent = orig; } }
}

function setBpmBatchButtonsState(stState) {
  const mBtn = $("bpmDetectMissingBtn"), aBtn = $("bpmDetectAllBtn");
  const pBtn = $("bpmBatchPauseBtn"), cBtn = $("cancelAutoTagAllBtn");
  const rBtn = $("bpmResetAllBtn");
  const active = stState === "running" || stState === "paused";
  if (mBtn) mBtn.disabled = active;
  if (aBtn) aBtn.disabled = active;
  if (rBtn) rBtn.disabled = active;
  if (pBtn) {
    pBtn.style.display = active ? "inline-flex" : "none";
    pBtn.textContent = stState === "paused" ? "Pokračovat" : "Pozastavit";
    pBtn.dataset.batchState = stState;
  }
  if (cBtn) cBtn.style.display = active ? "inline-flex" : "none";
}

async function pollAutoTagStatus(onlyRunning = false) {
  try {
    const r = await fetch("/api/bpm/batch/status"); if (!r.ok) return;
    const st = await r.json();
    if (onlyRunning && st.state !== "running" && st.state !== "paused") {
      if (st.state === "done" || st.state === "error") updateBgTaskCorner("autotag", st);
      return;
    }
    if (st.state !== "idle") updateBgTaskCorner("autotag", st);
    const box = $("autoTagStatusBox"), txt = $("autoTagStatusText"), fill = $("autoTagProgressFill");
    setBpmBatchButtonsState(st.state);

    const prevState = autoTagLastState;
    autoTagLastState = st.state;
    const remaining = Math.max(0, Number(st.remaining ?? ((Number(st.total) || 0) - (Number(st.current) || 0))));

    if (st.state === "running" || st.state === "paused") {
      if (box) box.style.display = "flex";
      const pct = st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 5;
      if (fill) fill.style.width = `${pct}%`;
      const prefix = st.state === "paused" ? "Pozastaveno" : "Analyzuji";
      if (txt) txt.textContent = `${prefix}: ${st.current}/${st.total} (${pct}%) · zbývá: ${remaining} — ${st.currentTitle || ""} (uloženo: ${st.updated})`;
      const updatedChanged = (st.updated || 0) !== autoTagLastUpdated && (st.updated || 0) > 0;
      const justPaused = st.state === "paused" && prevState !== "paused";
      if (updatedChanged || justPaused) {
        autoTagLastUpdated = st.updated || 0;
        await refreshSongsAndPlaylistsOnly();
        updateAutoTagCoverageBadge();
        renderNowPlaying();
        if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
      }
      if (!autoTagPollTimer) autoTagPollTimer = setInterval(() => pollAutoTagStatus(false), 1000);
    } else if (st.state === "done" || st.state === "error" || st.state === "cancelled") {
      clearInterval(autoTagTimerFallback()); autoTagPollTimer = null; autoTagLastUpdated = -1;
      if (box) box.style.display = "flex";
      if (fill) fill.style.width = st.state === "done" ? "100%" : "0%";
      if (txt) txt.textContent = st.state === "done"
        ? `Hotovo! Naměřeno ${st.updated} skladeb (přeskočeno: ${st.skipped}${st.failed ? `, chyby: ${st.failed}` : ""}).`
        : st.state === "cancelled" ? `Zrušeno: naměřeno ${st.updated} skladeb (zbývalo: ${remaining}).` : `Chyba: ${st.error}`;
      if (st.state === "done" || st.state === "cancelled") {
        await refreshSongsAndPlaylistsOnly();
        updateAutoTagCoverageBadge();
        renderNowPlaying();
        if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
        if (st.state === "done") { triggerHaptic("medium"); showToast(`BPM detekce hotova (${st.updated} skladeb)`); }
      }
    }
  } catch {}
}

function autoTagTimerFallback() {
  return autoTagPollTimer;
}

async function startBpmBatch(mode = "missing") {
  if (!state.serverAvailable) { showToast("Lokální server není dostupný.", true); return; }
  if (mode === "all") {
    triggerHaptic("medium");
    openConfirmSheet({
      title: "Detekovat všechna BPM znovu?",
      descHtml: "Přepočítá tempo všech skladeb v knihovně včetně již naměřených nebo ověřených hodnot.",
      confirmLabel: "Spustit znovu",
      onConfirm: () => { closeConfirmSheet(); executeBpmBatchStart("all"); },
    });
    return;
  }
  executeBpmBatchStart("missing");
}

async function executeBpmBatchStart(mode) {
  setBpmBatchButtonsState("running");
  const box = $("autoTagStatusBox"), txt = $("autoTagStatusText"), fill = $("autoTagProgressFill");
  if (box) box.style.display = "flex";
  if (fill) fill.style.width = "4%";
  if (txt) txt.textContent = mode === "missing" ? "Spouštím detekci chybějících BPM..." : "Spouštím kompletní analýzu BPM...";
  autoTagLastUpdated = 0;
  try {
    const r = await fetch("/api/bpm/batch/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error || "Nepodařilo se spustit detekci BPM");
    clearInterval(autoTagPollTimer); autoTagPollTimer = setInterval(() => pollAutoTagStatus(false), 1000);
    pollAutoTagStatus(false);
    triggerHaptic("light");
    showToast("Detekce BPM běží na pozadí i při zamčeném mobilu");
  } catch (err) {
    if (txt) txt.textContent = `Chyba: ${err.message}`;
    setBpmBatchButtonsState("idle");
  }
}

async function togglePauseBpmBatch() {
  const pBtn = $("bpmBatchPauseBtn");
  const isPaused = pBtn?.dataset.batchState === "paused";
  const url = isPaused ? "/api/bpm/batch/resume" : "/api/bpm/batch/pause";
  try {
    triggerHaptic("light");
    await fetch(url, { method: "POST" });
    showToast(isPaused ? "Detekce BPM pokračuje" : "Detekce BPM pozastavena");
    pollAutoTagStatus(false);
  } catch {}
}

async function cancelBpmBatch() {
  try { triggerHaptic("light"); await fetch("/api/bpm/batch/cancel", { method: "POST" }); showToast("Ruším detekci BPM..."); pollAutoTagStatus(false); } catch {}
}

function resetAllBpmWithConfirm() {
  if (!state.serverAvailable) { showToast("Lokální server není dostupný.", true); return; }
  triggerHaptic("medium");
  openConfirmSheet({
    title: "Vynulovat všechna BPM?",
    descHtml: "Vymaže všechny uložené hodnoty BPM, fáze i značky ověření u celé knihovny.",
    confirmLabel: "Vynulovat",
    onConfirm: async () => {
      closeConfirmSheet();
      try {
        const r = await fetch("/api/bpm/reset-all", { method: "POST" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Reset BPM selhal");
        await refreshSongsAndPlaylistsOnly();
        updateAutoTagCoverageBadge();
        renderNowPlaying();
        if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
        showToast(`BPM vynulováno u ${d.count || state.songs.length} skladeb`);
      } catch (err) { showToast(err.message || "Chyba resetu BPM", true); }
    },
  });
}

function readSmartRulesFromForm() {
  return {
    artistQuery: $("smartPlArtistInput").value.trim(),
    minPlays: Math.max(0, Number($("smartPlMinPlaysInput").value || 0)),
    minBpm: Math.max(0, Number($("smartPlMinBpmInput").value || 0)),
    maxBpm: Math.max(0, Number($("smartPlMaxBpmInput").value || 0)),
    sortBy: state.smartModalSortBy || "newest",
    limit: Math.max(0, Number($("smartPlLimitInput").value || 0)),
    hasLyrics: Boolean($("smartPlHasLyrics").checked),
  };
}

const BPM_PLAYLIST_PRESETS = {
  slow:  { minBpm: 1,   maxBpm: 95,  sortBy: "bpm-asc",  name: "Pomalé skladby (≤ 95 BPM)" },
  chill: { minBpm: 95,  maxBpm: 120, sortBy: "bpm-asc",  name: "Pohodové tempo (95–120 BPM)" },
  fast:  { minBpm: 120, maxBpm: 145, sortBy: "bpm-asc",  name: "Rychlé skladby (120–145 BPM)" },
  hyper: { minBpm: 145, maxBpm: 0,   sortBy: "bpm-desc", name: "Extrémní tempo (145+ BPM)" },
  any:   { minBpm: 0,   maxBpm: 0,   sortBy: null,       name: "" },
};

function syncSmartBpmPresetChips() {
  const mn = Math.max(0, Number($("smartPlMinBpmInput")?.value || 0));
  const mx = Math.max(0, Number($("smartPlMaxBpmInput")?.value || 0));
  document.querySelectorAll("#smartPlBpmPresets [data-bpm-preset]").forEach((btn) => {
    const p = BPM_PLAYLIST_PRESETS[btn.dataset.bpmPreset];
    btn.classList.toggle("active", Boolean(p && mn === p.minBpm && mx === p.maxBpm));
  });
}

function updateSmartPlaylistPreview() {
  const matched = evaluateSmartRules(readSmartRulesFromForm());
  const bpms = matched.map((s) => Number(s.bpm || 0)).filter((v) => v > 0);
  const rangeTxt = bpms.length ? ` (${Math.min(...bpms)}–${Math.max(...bpms)} BPM)` : "";
  const sample = matched.slice(0, 3).map((s) => s.title).join(", ");
  const countWord = matched.length === 1 ? "skladba" : matched.length >= 2 && matched.length <= 4 ? "skladby" : "skladeb";
  $("smartPlPreview").textContent = `Odpovídá ${matched.length} ${countWord}${rangeTxt}${sample ? ` • ${sample}${matched.length > 3 ? "…" : ""}` : ""}`;
  syncSmartBpmPresetChips();
}

function openSmartPlaylistSheet(plId = null) {
  state.editingSmartPlaylistId = plId;
  const pl = plId ? state.playlists.find((p) => p.id === plId) : null;
  const r = pl?.rules || {};
  $("smartPlModalTitle").textContent = pl ? "Upravit chytrý playlist" : "Nový chytrý / BPM playlist";
  $("smartPlNameInput").value = pl?.name || "";
  $("smartPlNameInput").dataset.autoFilled = "";
  state.smartModalSortBy = r.sortBy || "newest";
  $("smartPlSortLabel").textContent = optionLabel("smartSortBy", state.smartModalSortBy);
  $("smartPlArtistInput").value = r.artistQuery || "";
  $("smartPlMinPlaysInput").value = Number(r.minPlays || 0);
  $("smartPlMinBpmInput").value = Number(r.minBpm || 0);
  $("smartPlMaxBpmInput").value = Number(r.maxBpm || 0);
  $("smartPlLimitInput").value = Number(r.limit || 0);
  $("smartPlHasLyrics").checked = Boolean(r.hasLyrics);
  if ($("saveAsNormalPlBtn")) $("saveAsNormalPlBtn").style.display = pl ? "none" : "inline-flex";
  updateSmartPlaylistPreview();
  $("smartPlaylistSheet").classList.add("open");
}

async function saveSmartAsNormalPlaylist() {
  const matched = evaluateSmartRules(readSmartRulesFromForm());
  if (!matched.length) return showToast("Žádná skladba neodpovídá vybraným BPM / pravidlům.", true);
  const name = $("smartPlNameInput").value.trim() || "Můj BPM playlist";
  try {
    const res = await fetch("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, smart: false, songIds: matched.map((s) => s.id) }),
    });
    if (!res.ok) throw new Error();
    const saved = await res.json();
    state.playlists.unshift(saved);
    $("smartPlaylistSheet").classList.remove("open");
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    renderPlaylists();
    showToast(`Playlist „${saved.name}“ vytvořen (${matched.length} skladeb)`);
  } catch { showToast("Nepodařilo se vytvořit playlist.", true); }
}

async function saveSmartPlaylist(e) {
  e.preventDefault();
  const name = $("smartPlNameInput").value.trim(); if (!name) return;
  const rules = readSmartRulesFromForm();
  try {
    const isEdit = Boolean(state.editingSmartPlaylistId);
    const res = await fetch(isEdit ? `/api/playlists/${state.editingSmartPlaylistId}` : "/api/playlists", {
      method: isEdit ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, smart: true, rules, songIds: [] }),
    });
    if (!res.ok) throw new Error();
    const saved = await res.json();
    const idx = state.playlists.findIndex((p) => p.id === saved.id);
    if (idx >= 0) state.playlists[idx] = saved; else state.playlists.unshift(saved);
    $("smartPlaylistSheet").classList.remove("open");
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    renderPlaylists();
    showToast(isEdit ? `Chytrý playlist „${saved.name}“ upraven` : `Chytrý playlist „${saved.name}“ vytvořen`);
  } catch { showToast("Nepodařilo se uložit chytrý playlist.", true); }
}

async function createQuickPlaylist() {
  const name = $("quickNewPlaylistInput").value.trim();
  if (!name) return;
  try {
    const res = await fetch("/api/playlists", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, songIds: state.addToPlaylistSongId ? [state.addToPlaylistSongId] : [] }),
    });
    if (!res.ok) throw new Error();
    const created = await res.json();
    state.playlists.unshift(created);
    $("quickNewPlaylistInput").value = "";
    renderPlaylists();
    renderAddToPlaylistChecklist();
    showToast(`Playlist „${name}“ vytvořen`);
  } catch { showToast("Nepodařilo se vytvořit playlist.", true); }
}

// ===================== SETTINGS PERSISTENCE & LIGHTWEIGHT MODE =====================
