function openSyncSheet() {
  $("syncPcUrlInput").value = state.settings.syncPcUrl || "";
  $("syncPinInput").value = state.settings.syncPin || "";
  const m = state.pcSyncMode || "merge";
  if ($("syncModeLabel")) $("syncModeLabel").textContent = optionLabel("syncMode", m);
  if ($("syncStartBtn") && !$("syncStartBtn").disabled) $("syncStartBtn").textContent = syncActionBtnLabel(m);
  $("syncPreviewBox").style.display = "none";
  $("syncSheet").classList.add("open");
  pollSyncStatus(true);
}

async function pasteSyncFromClipboard() {
  let raw = "";
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.getClipboardText === "function") {
    try { raw = window.AndroidApp.getClipboardText() || ""; } catch {}
  } else if (navigator.clipboard?.readText) {
    try { raw = await navigator.clipboard.readText(); } catch {}
  }
  const parsed = parseSyncConnectString(raw);
  if (parsed) {
    $("syncPcUrlInput").value = parsed.url;
    if (parsed.pin) $("syncPinInput").value = parsed.pin;
    showToast(parsed.pin ? "Adresa i PIN vloženy" : "Adresa PC vložena");
  } else if (/^\d{6}$/.test(raw.trim())) {
    $("syncPinInput").value = raw.trim();
    showToast("PIN vložen");
  } else {
    showToast("Ve schránce nebyl nalezen kód synchronizace.", true);
  }
}

function getSyncUrlAndPin() {
  let rawUrl = $("syncPcUrlInput").value.trim();
  let pin = $("syncPinInput").value.trim();
  const parsed = parseSyncConnectString(rawUrl);
  if (parsed && rawUrl.toLowerCase().startsWith("pulse-sync://")) {
    rawUrl = parsed.url;
    if (!pin && parsed.pin) { pin = parsed.pin; $("syncPinInput").value = pin; }
  } else if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
    const isLocalIp = /^(?:\d{1,3}\.){3}\d{1,3}(?:[:.\s\d]+)?(?:\/.*)?$/.test(rawUrl) || /^localhost(?:[:.\s\d]+)?/i.test(rawUrl);
    rawUrl = `${isLocalIp ? "http" : "https"}://${rawUrl}`;
  }
  rawUrl = rawUrl
    .replace(/:(\d{2})[:.\s](\d{2})(?=\/|$)/, ":$1$2")
    .replace(/^(http:\/\/(?:\d{1,3}\.){3}\d{1,3})\/?$/i, "$1:8080")
    .replace(/\/+$/, "");
  if (rawUrl) $("syncPcUrlInput").value = rawUrl;
  return { url: rawUrl, pin };
}

async function discoverPcOnLan() {
  const btn = $("syncDiscoverBtn"), box = $("syncPreviewBox");
  btn.disabled = true; btn.textContent = "Hledám PC...";
  box.style.display = "block"; box.textContent = "Prohledávám Wi-Fi síť (port 8080)...";
  try {
    const r = await fetch("/api/sync/discover", { method: "POST" });
    const d = await r.json();
    const list = Array.isArray(d.found) ? d.found : [];
    if (list.length > 0) {
      $("syncPcUrlInput").value = list[0].url;
      state.settings.syncPcUrl = list[0].url; saveSettings(true);
      box.innerHTML = `Nalezeno <strong>${escapeHtml(list[0].app || "Pulse Desktop")}</strong> na <code>${escapeHtml(list[0].url)}</code> (${list[0].songCount} skladeb). Zadej PIN z PC a klepni na Sloučit.`;
      triggerHaptic("light");
      showToast(`PC nalezeno: ${list[0].url}`);
    } else {
      box.textContent = d.error || "Žádné PC s Pulse na této Wi-Fi nenalezeno. Zapni Sync na PC a klikni tam na „Povolit ve Windows Firewallu“.";
    }
  } catch (err) {
    box.textContent = `Chyba hledání: ${err.message}`;
  } finally {
    btn.disabled = false; btn.textContent = "Najít PC na Wi-Fi";
  }
}

async function previewPcSync() {
  const { url, pin } = getSyncUrlAndPin();
  if (!url || !pin) { showToast("Zadej adresu PC i 6místný PIN.", true); return; }
  state.settings.syncPcUrl = url; state.settings.syncPin = pin; saveSettings(true);
  const btn = $("syncPreviewBtn"), box = $("syncPreviewBox");
  btn.disabled = true; btn.textContent = "Kontroluji...";
  box.style.display = "block"; box.textContent = "Připojuji se k PC a porovnávám knihovny...";
  try {
    const r = await fetch("/api/sync/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, pin }) });
    const d = await r.json();
    if (!r.ok || d.error) throw new Error(d.error || "Nelze se připojit k PC.");
    const parts = [
      `↓ Nové z PC: <strong>${d.toDownload ?? 0}</strong>`,
      `↑ Nové z mobilu: <strong>${d.toUpload ?? 0}</strong>`,
      `⇄ BPM/metadata: <strong>${d.metaChanges ?? 0}</strong>`,
      `🔧 Soubory k opravě: <strong>${d.fileRepairs ?? 0}</strong>`,
    ];
    box.innerHTML = `Připojeno k <strong>${escapeHtml(d.pcApp || "PC")}</strong> (Sync v${d.protocol || 2} · ${d.pcSongCount} na PC / ${d.mobileSongCount} v mobilu)<br/>${parts.join(" • ")}`;
    triggerHaptic("light");
  } catch (err) {
    box.textContent = `Chyba: ${err.message}`;
  } finally {
    btn.disabled = false; btn.textContent = "Zkontrolovat";
  }
}

async function startPcSync() {
  const { url, pin } = getSyncUrlAndPin();
  const mode = state.pcSyncMode || "merge";
  if (!url || !pin) { showToast("Zadej adresu PC i 6místný PIN.", true); return; }
  state.settings.syncPcUrl = url; state.settings.syncPin = pin; saveSettings(true);
  $("syncStartBtn").disabled = true; $("syncStartBtn").textContent = "Spouštím...";
  $("syncStatusBox").style.display = "flex"; $("syncProgressFill").style.width = "8%";
  $("syncStatusText").textContent = "Spouštím Sync v2 s PC...";
  if ($("syncErrorsBox")) { $("syncErrorsBox").style.display = "none"; $("syncErrorsBox").innerHTML = ""; }
  try {
    const r = await fetch("/api/sync/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, pin, mode }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Nepodařilo se spustit sync");
    clearInterval(syncPollTimer);
    syncPollTimer = setInterval(() => pollSyncStatus(false), 1000);
    pollSyncStatus(false);
    showToast("Synchronizace běží na pozadí");
  } catch (err) {
    $("syncStatusText").textContent = `Chyba: ${err.message}`;
    $("syncStartBtn").disabled = false; $("syncStartBtn").textContent = syncActionBtnLabel(state.pcSyncMode || "merge");
  }
}

async function pollSyncStatus(onlyRunning = false) {
  try {
    const r = await fetch("/api/sync/status"); if (!r.ok) return;
    const st = await r.json();
    if (onlyRunning && st.state !== "running") {
      if (st.state === "done" || st.state === "error") updateBgTaskCorner("sync", st);
      return;
    }
    updateBgTaskCorner("sync", st);
    const box = $("syncStatusBox"), txt = $("syncStatusText"), fill = $("syncProgressFill"), btn = $("syncStartBtn"), cancelBtn = $("syncCancelBtn"), errBox = $("syncErrorsBox");
    const renderSyncErrors = (list) => {
      if (!errBox) return;
      if (Array.isArray(list) && list.length > 0) {
        errBox.style.display = "block";
        errBox.innerHTML = `<strong>Chyby (${list.length}):</strong><br/>` + list.map((e) => `• ${escapeHtml(e)}`).join("<br/>");
      } else {
        errBox.style.display = "none";
        errBox.innerHTML = "";
      }
    };
    const countsLine = `↓ ${st.downloaded || 0} • ↑ ${st.uploaded || 0} • ⇄ ${st.metaUpdated || 0} • opraveno: ${st.repaired || 0} • chyby: ${st.failed || 0}`;
    if (st.state === "running") {
      box.style.display = "flex";
      const pct = st.total > 0 ? Math.min(99, Math.round((st.current / st.total) * 100)) : 10;
      fill.style.width = `${pct}%`;
      txt.innerHTML = `${escapeHtml(st.phase || "Synchronizuji")}: ${st.current}/${st.total} (${pct}%) — ${escapeHtml(st.currentItem || "")}<br/><span style="color:var(--text-secondary);font-size:0.73rem;">${countsLine}</span>`;
      btn.disabled = true; btn.textContent = "Synchronizuji...";
      if (cancelBtn) cancelBtn.style.display = "inline-flex";
      renderSyncErrors(st.errors);
      if (!syncPollTimer) syncPollTimer = setInterval(() => pollSyncStatus(false), 1000);
    } else if (st.state === "done" || st.state === "error" || st.state === "cancelled") {
      window.pulseLogSync?.(st);
      clearInterval(syncPollTimer); syncPollTimer = null;
      if (cancelBtn) cancelBtn.style.display = "none";
      box.style.display = "flex";
      fill.style.width = st.state === "done" ? "100%" : "0%";
      txt.innerHTML = st.state === "done"
        ? `Hotovo! ${escapeHtml(st.summary || "")}<br/><span style="color:var(--text-secondary);font-size:0.73rem;">${countsLine}</span>`
        : st.state === "cancelled"
          ? `Synchronizace zrušena (${countsLine}).`
          : `Chyba: ${escapeHtml(st.error || "neznámá chyba")}`;
      btn.disabled = false; btn.textContent = syncActionBtnLabel(state.pcSyncMode || "merge");
      renderSyncErrors(st.errors);
      if (st.state === "done" || (st.state === "cancelled" && ((st.downloaded || 0) > 0 || (st.repaired || 0) > 0))) {
        coverPaletteCache.clear();
        dynamicColorCache.clear();
        lastAppliedColorKey = "";
        await refreshSongsAndPlaylistsOnly();
        try { const sr = await fetch("/api/stats"); if (sr.ok) state.stats = await sr.json(); } catch {}
        if (typeof updateAutoTagCoverageBadge === "function") updateAutoTagCoverageBadge();
        updateSettingsStatsPreview();
        renderNowPlaying();
        applyDynamicColor(getSongById(state.playingId || state.selectedId));
        if (st.state === "done") {
          const failTxt = st.failed > 0 ? `, chyby: ${st.failed}` : "";
          showToast(`Sync v2 hotov (${st.downloaded || 0}↓ / ${st.uploaded || 0}↑ / ${st.metaUpdated || 0}⇄${failTxt})`, (st.failed || 0) > 0);
        }
      }
    }
  } catch {}
}

async function refreshSongsAndPlaylistsOnly() {
  try {
    const [songsRes, plRes] = await Promise.all([
      fetch("/api/songs"),
      fetch("/api/playlists").catch(() => null),
    ]);
    if (songsRes.ok) { state.songs = await songsRes.json(); rebuildSongIndex(); }
    if (plRes && plRes.ok) state.playlists = await plRes.json();
    if (USE_NATIVE_AUDIO) { try { window.AndroidApp.nativeReloadLibrary(); } catch {} }
    $("offlineCountLabel").textContent = String(state.songs.length);
    renderAllSongLists();
  } catch {}
}

// ===================== RENDER SONG LISTS & PLAYLISTS =====================
function songRowHtml(song, opts = {}) {
  const isPlaying = state.playingId === song.id && !isAudioPaused();
  const isCurrent = state.playingId === song.id;
  const hasLrc = /\[\d{1,2}:\d{2}/.test(song.lyrics || "");
  const hasLyrics = Boolean(song.lyrics && song.lyrics.trim());
  const st = getSongStat(song.id);
  const timeBadge = st.totalSeconds >= 60 || st.playCount > 0
    ? `<span class="tiny-badge time-stat">${formatListenMinutes(st.totalSeconds)}</span>`
    : "";

  const reorderHtml = opts.reorder ? `
    <div class="reorder-btns">
      <button type="button" class="reorder-btn" data-move="up" data-id="${escapeHtml(song.id)}" title="Posunout nahoru">${ICONS.chevUp(13)}</button>
      <button type="button" class="reorder-btn" data-move="down" data-id="${escapeHtml(song.id)}" title="Posunout dolů">${ICONS.chevDown(13)}</button>
    </div>` : "";

  return `
    <div class="song-row${isCurrent ? " playing" : ""}" data-song-id="${escapeHtml(song.id)}">
      <div class="row-cover">${renderCoverHtml(song, 22)}</div>
      <div class="row-info">
        <div class="row-title">
          <span class="row-playing-dot" style="color:var(--accent);display:${isPlaying ? "inline-flex" : "none"};flex-shrink:0;">${ICONS.play(12)}</span>
          <span class="ellipsis">${Discovery.icon(song.id)}${escapeHtml(song.title || "Bez názvu")}</span>
        </div>
        <div class="row-artist ellipsis">${escapeHtml(song.artist || "Neznámý interpret")}${song.album ? ` • ${escapeHtml(song.album)}` : ""}</div>
        <div class="row-badges">
          ${state.settings.showBpmBadges ? `<span class="tiny-badge bpm-badge${getValidBpm(song) ? "" : " bpm-empty"}">${escapeHtml(formatBpmText(song))}</span>` : ""}
          ${song.instrumentalFile ? `<span class="tiny-badge inst-badge">INST</span>` : ""}
          ${hasLrc ? `<span class="tiny-badge synced">LRC</span>` : hasLyrics ? `<span class="tiny-badge">Lyrics</span>` : ""}
          ${timeBadge}
        </div>
      </div>
      ${reorderHtml}
      <button type="button" class="more-btn" data-more-id="${escapeHtml(song.id)}" title="Možnosti">${ICONS.more(18)}</button>
    </div>`;
}

function songCardHtml(song) {
  const isPlaying = state.playingId === song.id && !isAudioPaused();
  const isCurrent = state.playingId === song.id;
  const st = getSongStat(song.id);
  const timePill = st.totalSeconds >= 60 ? `<span class="card-time-pill">${formatListenMinutes(st.totalSeconds)}</span>` : "";
  return `
    <div class="song-card${isCurrent ? " playing" : ""}" data-song-id="${escapeHtml(song.id)}">
      <div class="card-cover">
        ${renderCoverHtml(song, 34)}
        ${timePill}
        <button type="button" class="card-play-fab" data-play-id="${escapeHtml(song.id)}" title="Přehrát">
          ${isPlaying ? ICONS.pause(16) : ICONS.play(16)}
        </button>
      </div>
      <div class="card-meta-row">
        <div class="card-meta">
          <div class="card-title ellipsis">${Discovery.icon(song.id)}${escapeHtml(song.title || "Bez názvu")}</div>
          <div class="card-artist ellipsis">${escapeHtml(song.artist || "Neznámý interpret")}</div>
        </div>
        <button type="button" class="more-btn" data-more-id="${escapeHtml(song.id)}" title="Možnosti">${ICONS.more(17)}</button>
      </div>
    </div>`;
}

