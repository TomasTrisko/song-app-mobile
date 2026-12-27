audioEl.addEventListener("ended", () => {
  flushJsListeningTime(true);
  jsPlayCountedId = null;
  if (sleepTimerTrackOnly) { sleepTimerTrackOnly = false; renderSleepTimerUI(); showToast("Časovač vypnutí: přehrávání zastaveno"); return; }
  if (state.settings.autoPlayNext === false && state.repeatMode !== "one") return;
  if (!state.syncMode) playAdjacent(1, true);
});
audioEl.addEventListener("loadedmetadata", () => {
  if (pendingInstrumentalSwitch) return;
  applyPitchRate();
  notifyAndroidPlayback(!audioEl.paused);
  if (state.isBackground) return;
  updateSeekbarUI();
  renderAbLoop();
  updateActiveLyric(false);
});
audioEl.addEventListener("seeked", () => {
  if (pendingInstrumentalSwitch) return;
  notifyAndroidPlayback(!audioEl.paused);
  if (state.isBackground) return;
  updateSeekbarUI();
  updateActiveLyric(true);
});

let lastLwTick = 0;
audioEl.addEventListener("timeupdate", () => {
  if (pendingInstrumentalSwitch) return;
  enforceAbLoop();
  if (document.hidden || state.isBackground) return;
  persistPlaybackPosition(false);
  if (state.settings.lightweightMode) {
    const now = performance.now();
    const lwStep = Number(state.settings.lwLyricInterval || 250);
    const minStep = (state.fsLyricsOpen || (state.npOpen && state.npTab === "lyrics")) ? lwStep : Math.max(lwStep, 550);
    if (now - lastLwTick < minStep) return;
    lastLwTick = now;
  }
  updateSeekbarUI();
  updateActiveLyric(true);
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    window.handleAndroidBackgroundState(true);
  } else {
    window.handleAndroidBackgroundState(false);
  }
});

window.addEventListener("pagehide", saveUiSession);
window.addEventListener("beforeunload", () => {
  saveUiSession();
  setAndroidKeepScreenOn(false);
  flushJsListeningTime(true);
  persistPlaybackPosition(true);
  persistShuffleState(true);
  saveSettings(true);
});

let uiSessionObserved = false;
function observeUiSessionTargets() {
  if (uiSessionObserved || typeof MutationObserver === "undefined") return;
  uiSessionObserved = true;
  const obs = new MutationObserver(() => saveUiSession());
  ["fsLyricsOverlay", "fsGradPopover", "nowPlayingSheet", "statsSheet", "syncSheet", "patchNotesSheet", "lyricCardSheet"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) obs.observe(el, { attributes: true, attributeFilter: ["class", "data-fs-style"] });
  });
}

(function initMobileQol() {
  const libView = $("viewLibrary");
  const topBtn = $("scrollTopBtn");
  if (libView && topBtn) {
    let ticking = false;
    libView.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const visible = libView.classList.contains("active") && libView.scrollTop > 420;
        topBtn.classList.toggle("visible", visible);
      });
    }, { passive: true });
    topBtn.addEventListener("click", () => {
      triggerHaptic("light");
      libView.scrollTo({ top: 0, behavior: state.settings.lightweightMode ? "auto" : "smooth" });
    });
  }
})();

// ===================== UNIVERSAL SLIDING PILL ENGINE =====================
const SlidingPill = (() => {
  const entries = new Map();
  const savedDynamicRects = new Map();
  const lastSizeMap = new WeakMap();
  const pendingAnimate = new Set();
  const pendingInstant = new Set();
  let rafId = 0;
  let globalBound = false;

  const resizeObs = typeof ResizeObserver !== "undefined"
    ? new ResizeObserver((list) => {
        for (const rec of list) {
          const target = rec.target;
          const w = Math.round(rec.contentRect ? rec.contentRect.width : target.offsetWidth || 0);
          const h = Math.round(rec.contentRect ? rec.contentRect.height : target.offsetHeight || 0);
          const prev = lastSizeMap.get(target);
          lastSizeMap.set(target, { w, h });
          // Skip unchanged sizes and initial observation fire when already visible
          if (prev && prev.w === w && prev.h === h) continue;
          if (!prev && w > 0 && h > 0) continue;
          if (entries.has(target)) {
            scheduleUpdate(target, true);
          } else {
            for (const [container, entry] of entries) {
              if (entry.clipBox === target) {
                scheduleUpdate(container, true);
              }
            }
          }
        }
      })
    : null;

  function pruneDisconnected() {
    for (const [container, entry] of entries) {
      if (!container.isConnected) {
        try { entry.mutObs?.disconnect(); } catch {}
        try { resizeObs?.unobserve(container); } catch {}
        if (entry.clipBox) {
          try { resizeObs?.unobserve(entry.clipBox); } catch {}
          if (entry.onClipScroll) entry.clipBox.removeEventListener("scroll", entry.onClipScroll);
        }
        entries.delete(container);
      }
    }
  }

  function isVisibleBox(el) {
    if (!el || !el.isConnected) return false;
    return el.offsetWidth > 0 && el.offsetHeight > 0;
  }

  function ensurePill(entry) {
    const { container } = entry;
    container.classList.add("has-sliding-pill");
    if (!entry.pill || !entry.pill.isConnected || entry.pill.parentElement !== container) {
      let reused = null;
      try { reused = container.querySelector(":scope > .sliding-pill"); } catch {}
      const pill = reused || document.createElement("span");
      pill.className = "sliding-pill";
      pill.setAttribute("aria-hidden", "true");
      if (!reused) container.prepend(pill);
      entry.pill = pill;
      entry.hasPositioned = false;
      entry.lastApplied = null;
    }
    return entry.pill;
  }

  function isPillOnlyNodeList(nodes, livePill) {
    if (!nodes || nodes.length === 0) return true;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n === livePill) continue;
      if (n && n.nodeType === 1 && n.classList && n.classList.contains("sliding-pill")) continue;
      return false;
    }
    return true;
  }

  function measureRelative(item, container) {
    let x = 0;
    let y = 0;
    let node = item;
    let reached = false;
    while (node && node !== container) {
      x += node.offsetLeft || 0;
      y += node.offsetTop || 0;
      const parent = node.offsetParent;
      if (parent === container) {
        reached = true;
        break;
      }
      node = parent;
    }
    if (reached) {
      // offsetLeft/offsetTop are already in container's scroll-content space;
      // only subtract scroll offsets of scrolling ancestors strictly between item and container
      let anc = item.parentElement;
      while (anc && anc !== container) {
        if (anc.scrollLeft) x -= anc.scrollLeft;
        if (anc.scrollTop) y -= anc.scrollTop;
        anc = anc.parentElement;
      }
      return { x, y, w: item.offsetWidth, h: item.offsetHeight };
    }
    const cr = container.getBoundingClientRect();
    const ir = item.getBoundingClientRect();
    return {
      x: ir.left - cr.left + (container.scrollLeft || 0) - (container.clientLeft || 0),
      y: ir.top - cr.top + (container.scrollTop || 0) - (container.clientTop || 0),
      w: ir.width,
      h: ir.height,
    };
  }

  function applyRect(pill, rect, opacity) {
    pill.style.width = `${Math.max(0, rect.w).toFixed(1)}px`;
    pill.style.height = `${Math.max(0, rect.h).toFixed(1)}px`;
    pill.style.transform = `translate3d(${rect.x.toFixed(1)}px, ${rect.y.toFixed(1)}px, 0)`;
    pill.style.opacity = String(opacity);
  }

  function update(container, instant = false) {
    const entry = entries.get(container);
    if (!entry || !container.isConnected) return;
    const pill = ensurePill(entry);
    const { itemSelector } = entry;
    if (!isVisibleBox(container)) {
      pill.style.opacity = "0";
      pill.classList.remove("sp-ready");
      entry.hasPositioned = false;
      entry.lastApplied = null;
      return;
    }

    const activeEl = container.querySelector(`${itemSelector}.active`);
    if (!activeEl || !isVisibleBox(activeEl)) {
      pill.style.opacity = "0";
      pill.classList.remove("sp-ready");
      entry.hasPositioned = false;
      entry.lastApplied = null;
      return;
    }

    const rect = measureRelative(activeEl, container);
    if (rect.w <= 0 || rect.h <= 0) {
      pill.style.opacity = "0";
      pill.classList.remove("sp-ready");
      entry.hasPositioned = false;
      entry.lastApplied = null;
      return;
    }

    const isHiddenOverlay = getComputedStyle(container).visibility === "hidden";
    const isLightweight = document.body.classList.contains("lightweight");

    const last = entry.lastApplied;
    if (
      last &&
      entry.hasPositioned &&
      !isHiddenOverlay &&
      Math.abs(rect.x - last.x) < 0.5 &&
      Math.abs(rect.y - last.y) < 0.5 &&
      Math.abs(rect.w - last.w) < 0.5 &&
      Math.abs(rect.h - last.h) < 0.5 &&
      last.opacity === 1
    ) {
      pill.style.opacity = "1";
      pill.classList.remove("sp-no-anim");
      if (!isLightweight) pill.classList.add("sp-ready");
      return;
    }

    const noAnim = Boolean(instant) || !entry.hasPositioned || isHiddenOverlay || isLightweight;

    if (noAnim) {
      pill.classList.add("sp-no-anim");
      pill.classList.remove("sp-ready");
      applyRect(pill, rect, 1);
      void pill.offsetWidth;
      entry.hasPositioned = true;
      pill.classList.remove("sp-no-anim");
      if (!isLightweight) pill.classList.add("sp-ready");
    } else {
      pill.classList.remove("sp-no-anim");
      pill.classList.add("sp-ready");
      applyRect(pill, rect, 1);
    }

    entry.lastApplied = { x: rect.x, y: rect.y, w: rect.w, h: rect.h, opacity: 1 };
    if (entry.persistKey) {
      savedDynamicRects.set(entry.persistKey, { ...rect });
    }
  }

  function flushScheduled() {
    rafId = 0;
    const animList = [...pendingAnimate];
    const instList = [...pendingInstant];
    pendingAnimate.clear();
    pendingInstant.clear();
    for (const c of animList) {
      try { update(c, false); } catch {}
    }
    for (const c of instList) {
      if (!animList.includes(c)) {
        try { update(c, true); } catch {}
      }
    }
  }

  function scheduleUpdate(container, instant = false) {
    if (!container || !entries.has(container)) return;
    if (instant) {
      if (!pendingAnimate.has(container)) pendingInstant.add(container);
    } else {
      pendingInstant.delete(container);
      pendingAnimate.add(container);
    }
    if (!rafId) rafId = requestAnimationFrame(flushScheduled);
  }

  function bindGlobals() {
    if (globalBound) return;
    globalBound = true;
    window.addEventListener("resize", () => updateAll(true), { passive: true });
    window.addEventListener("orientationchange", () => setTimeout(() => updateAll(true), 120), { passive: true });
    document.addEventListener("click", (e) => {
      const target = e.target;
      if (!target || typeof target.closest !== "function") return;
      const container = target.closest(".has-sliding-pill");
      if (container && entries.has(container)) {
        setTimeout(() => scheduleUpdate(container, false), 0);
      }
      if (target.closest("#openStatsBtn, #openSyncBtn, #openTournamentBtn, #openQuizBtn, .mini-player-inner, #fsLyricsBtn, #fsColorsBtn, [data-tab], [data-np-tab]")) {
        setTimeout(() => updateAll(true), 40);
      }
    }, true);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => updateAll(true)).catch(() => {});
    }
  }

  function register(container, opts = {}) {
    if (!container) return null;
    pruneDisconnected();
    bindGlobals();
    if (entries.has(container)) {
      const existing = entries.get(container);
      if (opts.persistKey) existing.persistKey = opts.persistKey;
      update(container, false);
      return existing;
    }

    const itemSelector = opts.itemSelector || "button";
    const persistKey = opts.persistKey || "";

    const entry = {
      container,
      pill: null,
      itemSelector,
      clipBox: null,
      persistKey,
      hasPositioned: false,
      lastApplied: null,
      mutObs: null,
      onClipScroll: null,
    };

    const pill = ensurePill(entry);

    const mutObs = new MutationObserver((muts) => {
      let relevant = false;
      for (const m of muts) {
        if (m.type === "attributes") {
          if (m.target === entry.pill) continue;
          if (m.target && m.target.classList && m.target.classList.contains("sliding-pill")) continue;
          relevant = true;
          break;
        }
        if (m.type === "childList") {
          if (isPillOnlyNodeList(m.addedNodes, entry.pill) && isPillOnlyNodeList(m.removedNodes, entry.pill)) {
            continue;
          }
          relevant = true;
          break;
        }
      }
      if (relevant) scheduleUpdate(container, false);
    });
    mutObs.observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    entry.mutObs = mutObs;

    entries.set(container, entry);
    try { resizeObs?.observe(container); } catch {}

    const saved = persistKey ? savedDynamicRects.get(persistKey) : null;
    const isLightweight = document.body.classList.contains("lightweight");
    if (saved && !isLightweight && isVisibleBox(container)) {
      pill.classList.add("sp-no-anim");
      pill.classList.remove("sp-ready");
      applyRect(pill, saved, 1);
      void pill.offsetWidth;
      entry.hasPositioned = true;
      entry.lastApplied = null;
      pill.classList.remove("sp-no-anim");
      pill.classList.add("sp-ready");
      requestAnimationFrame(() => update(container, false));
    } else {
      update(container, true);
    }

    return entry;
  }

  function updateAll(instant = true) {
    pruneDisconnected();
    for (const container of entries.keys()) {
      try { update(container, instant); } catch {}
    }
  }

  function clearSavedKey(prefix) {
    if (!prefix) return;
    for (const k of [...savedDynamicRects.keys()]) {
      if (k.startsWith(prefix)) savedDynamicRects.delete(k);
    }
  }

  return { register, update, updateAll, clearSavedKey };
})();
window.SlidingPill = SlidingPill;

function initSlidingPills() {
  SlidingPill.register($("libraryModeChips"), { itemSelector: ".chip" });
  SlidingPill.register($("searchFilterChips"), { itemSelector: ".chip" });
  SlidingPill.register($("bottomNav"), { itemSelector: ".nav-tab" });
  SlidingPill.register($("npTabs"), { itemSelector: "button" });
  SlidingPill.register($("translateModes"), { itemSelector: "button" });
  SlidingPill.register($("settingsCatTabs"), { itemSelector: ".settings-cat-btn" });
  SlidingPill.register($("lwPresetChips"), { itemSelector: ".lw-preset-chip" });
  SlidingPill.register($("sleepTimerChips"), { itemSelector: ".lw-preset-chip" });
  SlidingPill.register($("statsTabs"), { itemSelector: ".chip" });
  SlidingPill.register($("statsChartRange"), { itemSelector: ".chip" });
  SlidingPill.register($("importModeTabs"), { itemSelector: ".import-tab" });
  SlidingPill.register($("smartPlBpmPresets"), { itemSelector: ".bpm-preset-chip" });
  SlidingPill.register($("fsStyleTabs"), { itemSelector: ".fs-style-tab" });
  document.querySelectorAll(".grad-slots-row").forEach((row) => SlidingPill.register(row, { itemSelector: ".grad-slot" }));
}

initSlidingPills();
loadAppData();

