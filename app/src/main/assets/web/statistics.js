// ===================== LISTENING STATS, LYRIC SHARE SHEET & OPT-IN CLIPBOARD =====================
let jsListenStartMs = 0;
let jsListenSongId = null;
let jsPlayCountedId = null;
let statsSaveTimer = null;

function persistStatsToServer(immediate = false) {
  if (USE_NATIVE_AUDIO) return;
  pulseStats.save(immediate);
}

function getTodayDateKey(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function ensureStatsMeta() {
  if (!state.stats || typeof state.stats !== "object") state.stats = {};
  if (!state.stats._meta || typeof state.stats._meta !== "object") state.stats._meta = {};
  if (!state.stats._meta.daily || typeof state.stats._meta.daily !== "object") state.stats._meta.daily = {};
  if (!Array.isArray(state.stats._meta.hourly) || state.stats._meta.hourly.length !== 24) {
    state.stats._meta.hourly = new Array(24).fill(0);
  }
  return state.stats._meta;
}

function startJsListeningClock() {
  if (USE_NATIVE_AUDIO || !state.playingId) return;
  const sid = state.playingId;
  if (jsListenSongId && jsListenSongId !== sid) flushJsListeningTime(false);
  jsListenSongId = sid;
  jsListenStartMs = Date.now();
  if (jsPlayCountedId !== sid) {
    jsPlayCountedId = sid;
    const meta = ensureStatsMeta();
    const cur = state.stats[sid] || { playCount: 0, totalSeconds: 0, lastPlayedAt: 0 };
    cur.playCount = Number(cur.playCount || 0) + 1;
    cur.lastPlayedAt = Date.now();
    if (!cur.byDevice || typeof cur.byDevice !== "object") cur.byDevice = {};
    if (!cur.byDevice.mobile) cur.byDevice.mobile = { playCount: 0, totalSeconds: 0 };
    cur.byDevice.mobile.playCount = Number(cur.byDevice.mobile.playCount || 0) + 1;
    state.stats[sid] = cur;
    const dk = getTodayDateKey();
    const dayObj = meta.daily[dk] || { seconds: 0, plays: 0 };
    dayObj.plays = Number(dayObj.plays || 0) + 1;
    meta.daily[dk] = dayObj;
    persistStatsToServer(false);
    if (!state.isBackground) updateSettingsStatsPreview();
  }
}

function flushJsListeningTime(saveNow = true) {
  if (USE_NATIVE_AUDIO) return;
  const sid = jsListenSongId;
  const start = jsListenStartMs;
  jsListenStartMs = 0;
  if (!sid || !start) return;
  const sec = Math.max(0, Math.min(7200, Math.floor((Date.now() - start) / 1000)));
  if (sec > 0) {
    pulseHistory.update(sid,sec);
    const meta = ensureStatsMeta();
    const cur = state.stats[sid] || { playCount: 0, totalSeconds: 0, lastPlayedAt: 0 };
    cur.totalSeconds = Number(cur.totalSeconds || 0) + sec;
    cur.lastPlayedAt = Date.now();
    if (!cur.byDevice || typeof cur.byDevice !== "object") cur.byDevice = {};
    if (!cur.byDevice.mobile) cur.byDevice.mobile = { playCount: 0, totalSeconds: 0 };
    cur.byDevice.mobile.totalSeconds = Number(cur.byDevice.mobile.totalSeconds || 0) + sec;
    state.stats[sid] = cur;
    const now = new Date();
    const dk = getTodayDateKey(now);
    const dayObj = meta.daily[dk] || { seconds: 0, plays: 0 };
    dayObj.seconds = Number(dayObj.seconds || 0) + sec;
    meta.daily[dk] = dayObj;
    const hr = now.getHours();
    meta.hourly[hr] = Number(meta.hourly[hr] || 0) + sec;
    if (saveNow) persistStatsToServer(true);
    if (!state.isBackground) updateSettingsStatsPreview();
  }
}

function getSongStat(id) {
  const st = state.stats && state.stats[id];
  const liveExtra = (!USE_NATIVE_AUDIO && jsListenStartMs > 0 && jsListenSongId === id)
    ? Math.max(0, Math.min(7200, Math.floor((Date.now() - jsListenStartMs) / 1000)))
    : 0;
  return st
    ? { playCount: Number(st.playCount || 0), totalSeconds: Number(st.totalSeconds || 0) + liveExtra, lastPlayedAt: Number(st.lastPlayedAt || 0) }
    : { playCount: 0, totalSeconds: liveExtra, lastPlayedAt: 0 };
}

function updateSettingsStatsPreview() {
  const el = $("settingsStatsPreview");
  if (!el) return;
  let totSec = 0, totPlays = 0;
  for (const s of state.songs) {
    const st = getSongStat(s.id);
    totSec += st.totalSeconds;
    totPlays += st.playCount;
  }
  el.textContent = totPlays > 0
    ? `Celkem ${formatListenMinutes(totSec)} poslechu • ${totPlays} přehrání`
    : "Nejhranější skladby, grafy, Top interpreti a Pulse Wrapped.";
}

function formatCompactDuration(sec) {
  const s = Math.max(0, Number(sec) || 0);
  if (s === 0) return "";
  if (s < 60) return "<1m";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60), rm = m % 60;
  return rm > 0 ? `${h}h ${rm}m` : `${h}h`;
}

function pluralSongsCs(n) {
  if (n === 1) return "1 skladba";
  if (n >= 2 && n <= 4) return `${n} skladby`;
  return `${n} skladeb`;
}

function computeStatsInsights() {
  let totSec = 0, totPlays = 0, listenedCount = 0;
  const artistMap = new Map();
  const enriched = state.songs.map((s) => {
    const st = getSongStat(s.id);
    totSec += st.totalSeconds; totPlays += st.playCount;
    if (st.playCount > 0 || st.totalSeconds > 0) listenedCount++;
    if (st.totalSeconds > 0 || st.playCount > 0) {
      const aName = (s.artist || "").trim() || "Neznámý interpret";
      const ca = artistMap.get(aName) || { name: aName, seconds: 0, plays: 0, songCount: 0, songs: [] };
      ca.seconds += st.totalSeconds; ca.plays += st.playCount; ca.songCount++; ca.songs.push(s);
      artistMap.set(aName, ca);
    }
    return { song: s, ...st };
  });

  const meta = state.stats?._meta || {};
  const daily = meta.daily && typeof meta.daily === "object" ? meta.daily : {};
  const hourly = Array.isArray(meta.hourly) && meta.hourly.length === 24 ? meta.hourly.map((x) => Number(x || 0)) : new Array(24).fill(0);
  const activeDays = Object.entries(daily).filter(([, v]) => Number(v?.seconds || 0) > 0 || Number(v?.plays || 0) > 0);
  const dailyTotalSec = activeDays.reduce((acc, [, v]) => acc + Number(v?.seconds || 0), 0);
  const avgSecPerDay = activeDays.length ? Math.round(dailyTotalSec / activeDays.length) : 0;

  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 365; i++) {
    const k = getTodayDateKey(cursor);
    const v = daily[k];
    if (v && (Number(v.seconds || 0) > 0 || Number(v.plays || 0) > 0)) { streak++; cursor.setDate(cursor.getDate() - 1); }
    else if (i === 0) cursor.setDate(cursor.getDate() - 1);
    else break;
  }

  let peakHour = -1, peakHourSec = 0;
  hourly.forEach((sec, h) => { if (sec > peakHourSec) { peakHourSec = sec; peakHour = h; } });

  const topSongs = enriched.filter((x) => x.totalSeconds > 0 || x.playCount > 0).sort((a, b) => (b.totalSeconds - a.totalSeconds) || (b.playCount - a.playCount));
  const recentSongs = enriched.filter((x) => x.lastPlayedAt > 0).sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
  const topArtists = [...artistMap.values()].sort((a, b) => (b.seconds - a.seconds) || (b.plays - a.plays));

  return { totSec, totPlays, listenedCount, streak, avgSecPerDay, peakHour, peakHourSec, daily, hourly, topSongs, recentSongs, topArtists };
}

function statsIco(path, size = 14) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function renderStatsSheet() {
  const ins = computeStatsInsights();
  const peakLabel = ins.peakHour >= 0 ? `${String(ins.peakHour).padStart(2, "0")}:00` : "–";
  const vibeDesc = ins.peakHour >= 22 || (ins.peakHour >= 0 && ins.peakHour < 5) ? "Noční sova" : ins.peakHour >= 5 && ins.peakHour < 11 ? "Ranní ptáče" : ins.peakHour >= 11 && ins.peakHour < 17 ? "Denní posluchač" : ins.peakHour >= 17 ? "Večerní pohoda" : "Začínající posluchač";
  const totalSongs = Math.max(0, state.songs.length);
  const covPct = totalSongs > 0 ? Math.min(100, Math.round((ins.listenedCount / totalSongs) * 100)) : 0;
  const avgStr = ins.avgSecPerDay ? formatListenMinutes(ins.avgSecPerDay) : "0m";
  const playsFmt = ins.totPlays.toLocaleString("cs-CZ");

  const sumGrid = $("statsSummaryGrid");
  sumGrid.classList.remove("stats-summary-compact");
  sumGrid.innerHTML = `
    <div class="stats-hero-card">
      <div class="stats-hero-top">
        <span class="stats-hero-kicker">Celkem poslechu</span>
        <span class="stats-hero-pill">${playsFmt} přehrání</span>
      </div>
      <div class="stats-hero-val">${formatListenMinutes(ins.totSec)}</div>
      <div class="stats-hero-cov">
        <div class="stats-hero-cov-row">
          <span>Pokrytí knihovny</span>
          <strong>${ins.listenedCount} / ${totalSongs} • ${covPct} %</strong>
        </div>
        <div class="stats-hero-cov-track"><div class="stats-hero-cov-fill" style="width:${covPct}%;"></div></div>
      </div>
    </div>
    <div class="stats-kpi-stack">
      <div class="stats-kpi-card">
        <span class="stats-kpi-ico">${statsIco('<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>')}</span>
        <div class="stats-kpi-meta">
          <span class="stats-kpi-val">${ins.streak} d</span>
          <span class="stats-kpi-lbl">Série dní</span>
        </div>
      </div>
      <div class="stats-kpi-card">
        <span class="stats-kpi-ico">${statsIco('<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>')}</span>
        <div class="stats-kpi-meta">
          <span class="stats-kpi-val">${avgStr}</span>
          <span class="stats-kpi-lbl">Průměr/den</span>
        </div>
      </div>
      <div class="stats-kpi-card">
        <span class="stats-kpi-ico">${statsIco('<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>')}</span>
        <div class="stats-kpi-meta">
          <span class="stats-kpi-val">${peakLabel}</span>
          <span class="stats-kpi-lbl">${escapeHtml(vibeDesc)}</span>
        </div>
      </div>
    </div>`;

  const top = ins.topSongs.slice(0, 10);
  const maxSongSec = Math.max(1, top[0]?.totalSeconds || 1);
  $("statsTopList").innerHTML = top.length
    ? top.map((x, i) => {
      const pct = Math.max(4, Math.round((x.totalSeconds / maxSongSec) * 100));
      const rankCls = i < 3 ? ` top-${i + 1}` : "";
      return `
      <div class="stats-song-row" data-stats-play="${escapeHtml(x.song.id)}">
        <span class="stats-rank${rankCls}">#${i + 1}</span>
        <div class="row-cover" style="width:42px;height:42px;">${renderCoverHtml(x.song, 18)}</div>
        <div class="row-info stats-row-body">
          <div class="card-title ellipsis">${escapeHtml(x.song.title)}</div>
          <div class="card-artist ellipsis">${escapeHtml(x.song.artist || "Neznámý interpret")}</div>
          <div class="stats-mini-bar"><div class="stats-mini-bar-fill" style="width:${pct}%;"></div></div>
        </div>
        <div class="stats-row-end">
          <div class="tiny-badge time-stat">${formatListenMinutes(x.totalSeconds)}</div>
          <div class="stats-plays-sub">${x.playCount}×</div>
        </div>
      </div>`;
    }).join("")
    : `<div class="setting-desc">Zatím tu nejsou žádná data. Pusť si pár skladeb a statistiky se začnou počítat!</div>`;

  const recent = ins.recentSongs.slice(0, 10);
  $("statsRecentList").innerHTML = recent.length
    ? recent.map((x) => `
      <div class="stats-song-row" data-stats-play="${escapeHtml(x.song.id)}">
        <div class="row-cover" style="width:40px;height:40px;">${renderCoverHtml(x.song, 17)}</div>
        <div class="row-info stats-row-body">
          <div class="card-title ellipsis">${escapeHtml(x.song.title)}</div>
          <div class="card-artist ellipsis">${escapeHtml(x.song.artist || "Neznámý interpret")} • ${formatRelativeTime(x.lastPlayedAt)}</div>
        </div>
        <span class="tiny-badge time-stat">${formatListenMinutes(x.totalSeconds)}</span>
      </div>`).join("")
    : `<div class="setting-desc">Zatím jsi nepřehrál žádnou skladbu.</div>`;

  const maxArtistSec = Math.max(1, ins.topArtists[0]?.seconds || 1);
  $("statsTopArtistsList").innerHTML = ins.topArtists.length ? ins.topArtists.slice(0, 10).map((a, i) => {
    const pct = Math.max(5, Math.round((a.seconds / maxArtistSec) * 100));
    const rankCls = i < 3 ? ` top-${i + 1}` : "";
    const avatar = typeof PulseHome !== "undefined" && PulseHome.artistAvatarHtml
      ? PulseHome.artistAvatarHtml(a.name, a.songs, 18)
      : renderCoverHtml(a.songs[0], 18);
    return `<div class="stats-bar-row" data-stats-artist="${escapeHtml(a.name)}">
      <div class="stats-artist-row-head">
        <span class="stats-rank${rankCls}">#${i + 1}</span>
        <div class="stats-artist-avatar">${avatar}</div>
        <div class="row-info stats-row-body">
          <div class="card-title ellipsis">${escapeHtml(a.name)}</div>
          <div class="card-artist ellipsis">${pluralSongsCs(a.songCount)} • ${a.plays}×</div>
        </div>
        <span class="tiny-badge time-stat">${formatListenMinutes(a.seconds)}</span>
      </div>
      <div class="stats-bar-track"><div class="stats-bar-inner" style="width:${pct}%;"></div></div>
    </div>`;
  }).join("") : `<div class="setting-desc">Zatím žádní poslouchaní interpreti.</div>`;

  const daysCount = state.statsChartDays || 7;
  const daysArr = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const dt = new Date(); dt.setDate(dt.getDate() - i);
    const k = getTodayDateKey(dt);
    const v = ins.daily[k] || { seconds: 0, plays: 0 };
    const lbl = daysCount <= 7 ? dt.toLocaleDateString("cs-CZ", { weekday: "short" }) : `${dt.getDate()}.${dt.getMonth() + 1}.`;
    daysArr.push({ key: k, lbl, seconds: Number(v.seconds || 0), plays: Number(v.plays || 0) });
  }
  const periodTotalSec = daysArr.reduce((a, d) => a + d.seconds, 0);
  const maxDaySec = Math.max(60, ...daysArr.map((d) => d.seconds));
  const peakDay = daysArr.reduce((best, d) => (d.seconds > (best?.seconds || 0) ? d : best), null);
  $("statsDailyChart").innerHTML = `
    <div class="stats-chart-meta">
      <span class="stats-chart-stat">Za ${daysCount} dní: <strong>${formatListenMinutes(periodTotalSec)}</strong></span>
      ${peakDay && peakDay.seconds > 0 ? `<span class="stats-chart-pill">Rekord: ${escapeHtml(peakDay.lbl)} (${formatCompactDuration(peakDay.seconds)})</span>` : ""}
    </div>
    <div class="stats-chart-plot">
      <div class="stats-grid-lines"><span></span><span></span><span></span></div>
      <div class="bar-chart daily-chart ${daysCount <= 7 ? "is-7d" : "is-30d"}">${daysArr.map((d, idx) => {
        const isZero = d.seconds <= 0;
        const isPeak = peakDay && d.key === peakDay.key && d.seconds > 0;
        const hPct = isZero ? 0 : Math.max(6, Math.round((d.seconds / maxDaySec) * 100));
        const showLbl = daysCount <= 7 || idx % 6 === 0 || idx === daysArr.length - 1;
        return `<div class="bar-col${isZero ? " is-zero" : ""}${isPeak ? " is-peak" : ""}">
          ${daysCount <= 7 && !isZero ? `<span class="bar-val">${formatCompactDuration(d.seconds)}</span>` : ""}
          <div class="bar-track"><div class="bar-fill" style="height:${isZero ? 0 : hPct}%;"></div></div>
          <span class="bar-lbl">${showLbl ? escapeHtml(d.lbl) : ""}</span>
        </div>`;
      }).join("")}</div>
    </div>`;

  const maxHrSec = Math.max(60, ...ins.hourly);
  $("statsHourlyChart").innerHTML = `
    <div class="stats-chart-meta">
      <span class="stats-chart-stat">Špička: <strong>${peakLabel}</strong>${ins.peakHourSec > 0 ? ` (${formatCompactDuration(ins.peakHourSec)})` : ""}</span>
      <span class="stats-chart-pill">${escapeHtml(vibeDesc)}</span>
    </div>
    <div class="stats-chart-plot is-hourly">
      <div class="stats-grid-lines"><span></span><span></span><span></span></div>
      <div class="bar-chart hourly-chart">${ins.hourly.map((sec, h) => {
        const isZero = sec <= 0;
        const isPeak = h === ins.peakHour && sec > 0;
        const hPct = isZero ? 0 : Math.max(5, Math.round((sec / maxHrSec) * 100));
        return `<div class="bar-col${isZero ? " is-zero" : ""}${isPeak ? " is-peak" : ""}">
          <div class="bar-track"><div class="bar-fill" style="height:${isZero ? 0 : hPct}%;"></div></div>
          <span class="bar-lbl">${h % 4 === 0 ? h : ""}</span>
        </div>`;
      }).join("")}</div>
    </div>`;

  const topSong = ins.topSongs[0], topArtist = ins.topArtists[0];
  const bpmsAll = state.songs.map((s) => Number(s.bpm || 0)).filter((v) => v > 0);
  const avgBpm = bpmsAll.length ? Math.round(bpmsAll.reduce((a, b) => a + b, 0) / bpmsAll.length) : 0;
  const topArtistAvatar = topArtist && typeof PulseHome !== "undefined" && PulseHome.artistAvatarHtml
    ? `<div class="wrapped-mini-avatar">${PulseHome.artistAvatarHtml(topArtist.name, topArtist.songs, 16)}</div>`
    : "";
  $("statsWrappedCard").innerHTML = `
    <div class="wrapped-card">
      <div class="wrapped-hero">
        ${topSong ? `<div class="wrapped-hero-cover">${renderCoverHtml(topSong.song, 24)}</div>` : ""}
        <div class="wrapped-hero-meta">
          <div class="wrapped-kicker">PULSE WRAPPED • TVŮJ PŘEHLED</div>
          <div class="wrapped-headline">${formatListenMinutes(ins.totSec)} &amp; ${playsFmt} přehrání</div>
          <div class="wrapped-sub">${ins.listenedCount} / ${totalSongs} skladeb • Série ${ins.streak} d</div>
        </div>
      </div>
      <div class="wrapped-grid">
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Top skladba</div>
          <div class="wrapped-box-val ellipsis">${topSong ? escapeHtml(topSong.song.title) : "Zatím žádná"}</div>
          <div class="wrapped-box-sub ellipsis">${topSong ? `${escapeHtml(topSong.song.artist || "Neznámý")} • ${formatListenMinutes(topSong.totalSeconds)}` : "–"}</div>
        </div>
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Top interpret</div>
          <div class="wrapped-box-artist-row">
            ${topArtistAvatar}
            <div class="wrapped-box-val ellipsis">${topArtist ? escapeHtml(topArtist.name) : "Zatím žádný"}</div>
          </div>
          <div class="wrapped-box-sub">${topArtist ? `${formatListenMinutes(topArtist.seconds)} • ${topArtist.plays}×` : "–"}</div>
        </div>
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Průměrné tempo</div>
          <div class="wrapped-box-val ellipsis">${avgBpm ? `${avgBpm} BPM` : "Nezjištěno"}</div>
          <div class="wrapped-box-sub">${bpmsAll.length ? `${bpmsAll.length} z ${state.songs.length} skladeb` : "Zjisti BPM v Nastavení"}</div>
        </div>
        <div class="wrapped-box">
          <div class="wrapped-box-lbl">Styl &amp; série</div>
          <div class="wrapped-box-val">${vibeDesc}</div>
          <div class="wrapped-box-sub">Špička ${peakLabel} • ${ins.streak} d</div>
        </div>
      </div>
    </div>`;

  $("statsTabs").querySelectorAll(".chip").forEach((b) => b.classList.toggle("active", b.dataset.statsTab === state.statsActiveTab));
  const pMap = { overview: "statsPanelOverview", artists: "statsPanelArtists", activity: "statsPanelActivity", wrapped: "statsPanelWrapped" };
  Object.entries(pMap).forEach(([k, id]) => $(id)?.classList.toggle("active", state.statsActiveTab === k));
  $("statsChartRange").querySelectorAll(".chip").forEach((b) => b.classList.toggle("active", Number(b.dataset.range) === state.statsChartDays));
  requestAnimationFrame(() => {
    window.SlidingPill?.update($("statsTabs"));
    window.SlidingPill?.update($("statsChartRange"));
  });
}

async function shareWrappedSummary() {
  const ins = computeStatsInsights();
  const topSong = ins.topSongs[0], topArtist = ins.topArtists[0];
  const bpmsAll = state.songs.map((s) => Number(s.bpm || 0)).filter((v) => v > 0);
  const avgBpm = bpmsAll.length ? Math.round(bpmsAll.reduce((a, b) => a + b, 0) / bpmsAll.length) : 0;
  const txt = [
    "Pulse Wrapped",
    `Celkem: ${formatListenMinutes(ins.totSec)} (${ins.totPlays} přehrání, série ${ins.streak} dní)`,
    topSong ? `Top skladba: ${topSong.song.artist ? `${topSong.song.artist} – ` : ""}${topSong.song.title} (${formatListenMinutes(topSong.totalSeconds)})` : "",
    topArtist ? `Top interpret: ${topArtist.name} (${formatListenMinutes(topArtist.seconds)})` : "",
    avgBpm ? `Průměrné tempo: ${avgBpm} BPM` : "",
  ].filter(Boolean).join("\n");
  await shareTextSmart(txt, "Pulse Wrapped");
}

function openStatsSheet() {
  if (USE_NATIVE_AUDIO && typeof window.AndroidApp.nativeGetStatsJson === "function") {
    try {
      const raw = window.AndroidApp.nativeGetStatsJson();
      if (raw && raw.startsWith("{")) state.stats = JSON.parse(raw);
    } catch {}
  }
  renderStatsSheet();
  triggerHaptic("light");
  $("statsSheet").classList.add("open");
}

function closeStatsSheet() {
  $("statsSheet").classList.remove("open");
}

let activeLyricSheetCtx = null;
function openLyricActionSheet(lineIdx = null) {
  const song = getSongById(state.playingId || state.selectedId);
  if (!song || !song.lyrics?.trim()) { showToast("Skladba nemá žádné lyrics.", true); return; }
  const parsed = parseLyrics(song.lyrics);
  const selectedLang = getSelectedTranslateLang();
  const ck = selectedLang ? getTranslationCacheKey(song, selectedLang) : "";
  const cachedTr = ck ? state.translationCache[ck] : null;
  const showTr = Boolean(cachedTr && state.activeTranslationLang === selectedLang && state.translationMode !== "original");

  let idx = lineIdx;
  if (idx === null || idx < 0 || !parsed.lines[idx] || parsed.lines[idx].isEmpty) {
    idx = state.activeLyricIdx >= 0 && parsed.lines[state.activeLyricIdx] && !parsed.lines[state.activeLyricIdx].isEmpty
      ? state.activeLyricIdx
      : parsed.lines.findIndex((l) => !l.isEmpty);
  }
  const lineObj = idx >= 0 ? parsed.lines[idx] : null;
  const origText = lineObj ? lineObj.text : "";
  const trText = showTr && idx >= 0 && cachedTr[idx] ? cachedTr[idx] : "";
  const displayLine = state.translationMode === "only" && trText ? trText : origText;
  const subLine = state.translationMode === "both" && trText && trText !== origText ? trText : "";
  const songLabel = `${song.artist ? `${song.artist} – ` : ""}${song.title || "Bez názvu"}`;

  activeLyricSheetCtx = { song, idx, displayLine, subLine, songLabel, parsed };
  $("lyricActionQuote").innerHTML = `
    <div>„${escapeHtml(displayLine || song.title)}“</div>
    ${subLine ? `<div class="lyric-quote-sub">${escapeHtml(subLine)}</div>` : ""}
    <div class="lyric-quote-meta">${escapeHtml(songLabel)}</div>
  `;
  $("lyricActionSeekBtn").style.display = idx >= 0 && song.audioFile ? "flex" : "none";
  triggerHaptic("medium");
  $("lyricActionSheet").classList.add("open");
}

function closeLyricActionSheet() {
  $("lyricActionSheet").classList.remove("open");
  activeLyricSheetCtx = null;
}

function refreshClipboardUrlPill(btnId, inputId) {
  const btn = $(btnId);
  if (!btn) return;
  btn.style.display = "none";
  btn.dataset.clipUrl = "";
  if (!state.settings.clipboardUrlPrompt) return;

  const showIfUrl = (raw) => {
    const text = String(raw || "").trim();
    const match = text.match(/https?:\/\/[^\s"'<>]+/i);
    if (!match) return;
    const url = match[0];
    if ($(inputId)?.value?.trim() === url) return;
    btn.dataset.clipUrl = url;
    const shortUrl = url.length > 46 ? url.slice(0, 46) + "..." : url;
    btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1"></rect></svg><span class="ellipsis">Vložit ze schránky: ${escapeHtml(shortUrl)}</span>`;
    btn.style.display = "flex";
  };

  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.getClipboardText === "function") {
    try { showIfUrl(window.AndroidApp.getClipboardText()); } catch {}
  } else if (navigator.clipboard?.readText) {
    navigator.clipboard.readText().then(showIfUrl).catch(() => {});
  }
}

// ===================== CUSTOM IN-APP SELECT & CONFIRM SHEETS =====================
let customSelectCallback = null;
function openCustomSelect(title, options, currentVal, onSelect) {
  $("customSelectTitle").textContent = title;
  customSelectCallback = onSelect;
  $("customSelectList").innerHTML = options.map((opt) => {
    const selected = String(opt.value) === String(currentVal);
    return `
      <button type="button" class="action-item${selected ? " selected" : ""}" data-select-val="${escapeHtml(opt.value)}">
        <div style="min-width:0;flex:1;">
          <div>${escapeHtml(opt.label)}</div>
          ${opt.sub ? `<div class="action-item-sub">${escapeHtml(opt.sub)}</div>` : ""}
        </div>
        ${selected ? `<span class="action-check">${ICONS.check(17)}</span>` : ""}
      </button>`;
  }).join("");
  $("customSelectSheet").classList.add("open");
}

function closeCustomSelect() {
  $("customSelectSheet").classList.remove("open");
  customSelectCallback = null;
}

let pendingConfirmAction = null;
function openConfirmSheet({ title, descHtml, confirmLabel = "Smazat", onConfirm }) {
  $("deleteModalTitle").textContent = title;
  $("deleteModalDesc").innerHTML = descHtml;
  $("confirmDeleteBtn").textContent = confirmLabel;
  pendingConfirmAction = onConfirm;
  $("deleteModal").classList.add("open");
}

function closeConfirmSheet() {
  $("deleteModal").classList.remove("open");
  pendingConfirmAction = null;
}

// ===================== NAVIGATION, SEARCH DRAWER & MENU =====================
function switchTab(tabName) {
  if (tabName === "Library" && state.activeTab === "Library") {
    const lv = $("viewLibrary");
    if (lv && lv.scrollTop > 40) {
      lv.scrollTo({ top: 0, behavior: state.settings.lightweightMode ? "auto" : "smooth" });
      return;
    }
  }
  const order = ["Library", "Playlists", "Settings"];
  const prevIdx = order.indexOf(state.activeTab);
  const nextIdx = order.indexOf(tabName);
  const dirClass = prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx
    ? (nextIdx > prevIdx ? "swipe-in-right" : "swipe-in-left")
    : "";
  state.activeTab = tabName;
  order.forEach((t) => {
    const el = $(`view${t}`);
    if (!el) return;
    el.classList.remove("swipe-in-right", "swipe-in-left");
    const isAct = t === tabName;
    el.classList.toggle("active", isAct);
    if (isAct && dirClass && !state.settings.lightweightMode) {
      void el.offsetWidth;
      el.classList.add(dirClass);
    }
  });
  $("bottomNav").querySelectorAll(".nav-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tabName);
  });
  if (tabName === "Settings") {
    loadNetworkInfo();
    $("offlineCountLabel").textContent = String(state.songs.length);
    renderCoverGradientPicker();
    refreshStorageInfo();
  }
  $("scrollTopBtn")?.classList.toggle("visible", tabName === "Library" && ($("viewLibrary")?.scrollTop || 0) > 420);
  saveUiSession();
}

function openSearchDrawer() {
  state.searchOpen = true;
  $("searchDrawer").classList.add("open");
  renderSearch();
  setTimeout(() => $("searchInput").focus(), 140);
}

function closeSearchDrawer() {
  state.searchOpen = false;
  $("searchInput").blur();
  $("searchDrawer").classList.remove("open");
}

function openMainMenu() {
  $("mainMenuSheet").classList.add("open");
}

function closeMainMenu() {
  $("mainMenuSheet").classList.remove("open");
}

