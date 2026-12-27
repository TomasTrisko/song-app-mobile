let audioCtx = null, sourceNode = null, dryGain = null, wetGain = null, convolverNode = null, compressorNode = null, normMakeupGain = null, analyserNode = null, freqData = null;
let graphHasConvolver = false, graphHasAnalyser = false, graphHasCompressor = false, suspendCtxTimer = null;

function buildReverbImpulse(ctx, seconds = 2.0, decay = 2.5) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return impulse;
}

function isLwSimpleVizActive() {
  return Boolean(state.settings.lightweightMode && state.settings.lwVisualizer === "simple15");
}

function applyLoudnessNormalization() {
  if (!compressorNode || !normMakeupGain || !audioCtx) return;
  const onFlag = Boolean(state.settings.loudnessNormalize);
  const t = audioCtx.currentTime;
  if (onFlag) {
    compressorNode.threshold.setTargetAtTime(-20, t, 0.02);
    compressorNode.knee.setTargetAtTime(18, t, 0.02);
    compressorNode.ratio.setTargetAtTime(4, t, 0.02);
    compressorNode.attack.setTargetAtTime(0.008, t, 0.02);
    compressorNode.release.setTargetAtTime(0.22, t, 0.02);
    normMakeupGain.gain.setTargetAtTime(1.26, t, 0.03);
  } else {
    compressorNode.threshold.setTargetAtTime(0, t, 0.02);
    compressorNode.knee.setTargetAtTime(0, t, 0.02);
    compressorNode.ratio.setTargetAtTime(1, t, 0.02);
    normMakeupGain.gain.setTargetAtTime(1, t, 0.03);
  }
}

const EQ_PRESET_GAINS = {
  flat: [0, 0, 0],
  bass: [5.5, 0, 1],
  club: [8, -1.5, 2],
  vocal: [-2, 4, 2],
  bright: [1, 0.5, 4.5],
  night: [2, -1, -3.5],
};
let eqLowNode = null, eqMidNode = null, eqHighNode = null, graphHasEq = false;

function applyEqPreset() {
  if (!eqLowNode || !eqMidNode || !eqHighNode || !audioCtx) return;
  const [lo, mid, hi] = EQ_PRESET_GAINS[state.settings.eqPreset || "flat"] || EQ_PRESET_GAINS.flat;
  const t = audioCtx.currentTime;
  eqLowNode.gain.setTargetAtTime(lo, t, 0.03);
  eqMidNode.gain.setTargetAtTime(mid, t, 0.03);
  eqHighNode.gain.setTargetAtTime(hi, t, 0.03);
}

function needsAudioGraphNow() {
  if(window.pulseMixEnabled?.())return true;
  if (Number(state.reverbPercent) > 0 || Boolean(state.settings.loudnessNormalize) || (state.settings.eqPreset && state.settings.eqPreset !== "flat")) return true;
  if (state.isBackground || document.hidden) return false;
  if (state.settings.lightweightMode) return isLwSimpleVizActive();
  return (state.settings.visualizerMode || "background") !== "off";
}

function updateAudioGraphRouting() {
  if (!audioCtx || !sourceNode) return;
  const wantReverb = Number(state.reverbPercent) > 0;
  const wantComp = Boolean(state.settings.loudnessNormalize);
  const wantEq = Boolean(state.settings.eqPreset && state.settings.eqPreset !== "flat");
  const wantAnalyser = !state.isBackground && !document.hidden && (
    state.settings.lightweightMode ? isLwSimpleVizActive() : (state.settings.visualizerMode || "background") !== "off"
  );

  if (wantReverb && !convolverNode) {
    convolverNode = audioCtx.createConvolver();
    convolverNode.buffer = buildReverbImpulse(audioCtx, 2.0, 2.5);
  }
  if (wantEq && !eqLowNode) {
    eqLowNode = audioCtx.createBiquadFilter(); eqLowNode.type = "lowshelf"; eqLowNode.frequency.value = 85;
    eqMidNode = audioCtx.createBiquadFilter(); eqMidNode.type = "peaking"; eqMidNode.frequency.value = 1100; eqMidNode.Q.value = 1.0;
    eqHighNode = audioCtx.createBiquadFilter(); eqHighNode.type = "highshelf"; eqHighNode.frequency.value = 8000;
  }
  if (wantComp && !compressorNode) {
    compressorNode = audioCtx.createDynamicsCompressor();
    normMakeupGain = audioCtx.createGain();
  }
  if (wantAnalyser && !analyserNode) {
    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 128;
    analyserNode.smoothingTimeConstant = 0.8;
    freqData = new Uint8Array(analyserNode.frequencyBinCount);
  }

  if (wantReverb === graphHasConvolver && wantAnalyser === graphHasAnalyser && wantComp === graphHasCompressor && wantEq === graphHasEq) {
    if (wantComp) applyLoudnessNormalization();
    if (wantEq) applyEqPreset();
    return;
  }
  try { sourceNode.disconnect(); } catch {}
  try { dryGain.disconnect(); } catch {}
  try { wetGain.disconnect(); } catch {}
  if (convolverNode) { try { convolverNode.disconnect(); } catch {} }
  if (eqLowNode) { try { eqLowNode.disconnect(); eqMidNode.disconnect(); eqHighNode.disconnect(); } catch {} }
  if (compressorNode) { try { compressorNode.disconnect(); } catch {} }
  if (normMakeupGain) { try { normMakeupGain.disconnect(); } catch {} }
  if (analyserNode) { try { analyserNode.disconnect(); } catch {} }

  let tailNode = audioCtx.destination;
  if (wantAnalyser) {
    analyserNode.connect(tailNode);
    tailNode = analyserNode;
  }
  if (wantComp) {
    compressorNode.connect(normMakeupGain);
    normMakeupGain.connect(tailNode);
    tailNode = compressorNode;
  }
  if (wantEq) {
    eqLowNode.connect(eqMidNode);
    eqMidNode.connect(eqHighNode);
    eqHighNode.connect(tailNode);
    tailNode = eqLowNode;
  }

  if (wantReverb) {
    sourceNode.connect(dryGain);
    dryGain.connect(tailNode);
    sourceNode.connect(convolverNode);
    convolverNode.connect(wetGain);
    wetGain.connect(tailNode);
  } else {
    sourceNode.connect(tailNode);
  }
  graphHasConvolver = wantReverb;
  graphHasAnalyser = wantAnalyser;
  graphHasCompressor = wantComp;
  graphHasEq = wantEq;
  if (wantEq) applyEqPreset();
  if (wantComp) applyLoudnessNormalization();
}

function ensureAudioGraph(forceCreate = false) {
  clearTimeout(suspendCtxTimer);
  // Keep native low-power Android <audio> pipeline if Reverb == 0% and Visualizer is not active
  if (!audioCtx && !forceCreate && !needsAudioGraphNow()) return;

  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { audioCtx = new AC({ latencyHint: "playback" }); } catch { audioCtx = new AC(); }
    sourceNode = audioCtx.createMediaElementSource(audioEl);
    dryGain = audioCtx.createGain();
    wetGain = audioCtx.createGain();
    graphHasConvolver = false;
    graphHasAnalyser = false;
    updateAudioGraphRouting();
    applyReverb();
  } else {
    updateAudioGraphRouting();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
}

function suspendAudioGraphSoon(immediate = false) {
  if (!audioCtx || audioCtx.state !== "running") return;
  clearTimeout(suspendCtxTimer);
  const run = () => {
    if (audioCtx && audioCtx.state === "running" && audioEl.paused) {
      audioCtx.suspend().catch(() => {});
    }
  };
  if (immediate && Number(state.reverbPercent) === 0) run();
  else suspendCtxTimer = setTimeout(run, Number(state.reverbPercent) > 0 ? 3200 : 1500);
}

function syncFxControlsOnly() {
  if (state.isBackground) return;
  const st = Math.round(Number(state.pitchSemitones) || 0);
  const label = `${st >= 0 ? "+" : ""}${st} st`;
  $("pitchBar").value = st;
  $("pitchValue").textContent = label;
  $("fsPitchBar").value = st;
  $("fsPitchVal").textContent = label;
  const pct = Math.max(0, Math.min(100, Number(state.reverbPercent) || 0));
  $("reverbBar").value = pct;
  $("reverbValue").textContent = `${pct}%`;
  $("fsReverbBar").value = pct;
  $("fsReverbVal").textContent = `${pct}%`;
  updateQuickFxBadge();
}

function applyPitchRate() {
  const st = Math.round(Number(state.pitchSemitones) || 0);
  state.pitchSemitones = st;
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeSetPitch(st); } catch {}
    syncFxControlsOnly();
    return;
  }
  audioEl.preservesPitch = false;
  audioEl.mozPreservesPitch = false;
  audioEl.webkitPreservesPitch = false;
  audioEl.playbackRate = Math.pow(2, st / 12);
  syncFxControlsOnly();
  if (typeof syncVinylSpinSpeed === "function") syncVinylSpinSpeed();
}

function applyReverb() {
  const pct = Math.max(0, Math.min(100, Number(state.reverbPercent) || 0));
  state.reverbPercent = pct;
  if (USE_NATIVE_AUDIO) {
    try { window.AndroidApp.nativeSetReverb(pct); } catch {}
    syncFxControlsOnly();
    return;
  }
  syncFxControlsOnly();
  updateAudioGraphRouting();
  if (dryGain && wetGain && audioCtx && pct > 0) {
    const wet = (pct / 100) * 0.85;
    dryGain.gain.setTargetAtTime(Math.max(0.25, 1 - wet * 0.55), audioCtx.currentTime, 0.02);
    wetGain.gain.setTargetAtTime(wet, audioCtx.currentTime, 0.02);
  }
}

function updateQuickFxBadge() {
  const parts = [];
  if (state.pitchSemitones !== 0) parts.push(`${state.pitchSemitones > 0 ? "+" : ""}${state.pitchSemitones}st`);
  if (state.reverbPercent > 0) parts.push(`Rev ${state.reverbPercent}%`);
  $("npQuickFxLabel").textContent = parts.length ? parts.join(" • ") : "FX";
  $("npQuickFxBtn").classList.toggle("active", parts.length > 0);
}

function setPitch(val) {
  const next = Number(val) || 0;
  if (next === 0 && state.pitchSemitones !== 0) triggerHaptic("medium");
  state.pitchSemitones = next;
  applyPitchRate();
  if (state.playingId) notifyAndroidPlayback(!isAudioPaused());
  if (state.settings.rememberAudioFx) { state.settings.lastPitch = state.pitchSemitones; saveSettings(); }
}

function setReverb(val) {
  const next = Number(val) || 0;
  if (next === 0 && state.reverbPercent !== 0) triggerHaptic("medium");
  state.reverbPercent = next;
  if (!USE_NATIVE_AUDIO && state.reverbPercent > 0) ensureAudioGraph(true);
  applyReverb();
  if (state.settings.rememberAudioFx) { state.settings.lastReverb = state.reverbPercent; saveSettings(); }
}

function syncVolumeUI(shownVol) {
  const pct = Math.round(shownVol * 100);
  const muted = (USE_NATIVE_AUDIO ? nativeAudio.muted : audioEl.muted) || pct === 0;
  $("volumeBar").value = shownVol;
  $("volumeLabel").textContent = `${pct}%`;
  $("fsVolumeBar").value = shownVol;
  $("fsVolumeVal").textContent = `${pct}%`;
  $("muteBtn").textContent = muted ? "Zapnout zvuk" : "Ztlumit";
  $("fsVolIconOn").style.display = muted ? "none" : "block";
  $("fsVolIconOff").style.display = muted ? "block" : "none";
}

// Visualizer & animation loop (stops automatically in background, Lightweight mode, or when no viz/lyrics visible)
let rafId = null;
let lastVizDrawTs = 0;
let cachedAccentRgb1 = "139, 92, 246";
let cachedAccentRgb2 = "6, 182, 212";
const vizGradCache = new Map();
const vizWaveGradCache = new Map();
const vizCtxCache = new Map();
const vizSizeCache = new Map();
window.addEventListener("resize", () => { vizSizeCache.clear(); }, { passive: true });

function releaseCanvas(id) {
  const c = $(id);
  if (c) { c.width = 0; c.height = 0; }
  vizGradCache.delete(id);
  vizWaveGradCache.delete(id);
  vizSizeCache.delete(id);
}

let vizFadeAlpha = 0, vizFadeLastTs = 0, vizFadeCssVal = -1;
const VIZ_FADE_IN_MS = 550, VIZ_FADE_OUT_MS = 900;
function setVizFadeCss(a) {
  const clamped = Math.max(0, Math.min(1, a));
  const eased = Math.round((clamped * clamped * (3 - 2 * clamped)) * 1000) / 1000;
  if (eased === vizFadeCssVal) return;
  vizFadeCssVal = eased;
  document.documentElement.style.setProperty("--viz-fade", String(eased));
}
function resetVizFadeImmediate() {
  vizFadeAlpha = 0;
  vizFadeLastTs = 0;
  setVizFadeCss(0);
}

function clearVisualizers() {
  ["bgVisualizerCanvas", "npVisualizerCanvas", "fsVisualizerCanvas"].forEach((id) => {
    const c = $(id);
    if (c && c.width > 0) (vizCtxCache.get(id) || c.getContext("2d")).clearRect(0, 0, c.width, c.height);
  });
  resetVizFadeImmediate();
}

function getAudioEnergyLevel() {
  if (isVizSwitchHolding()) return Math.max(0.18, vizSmoothEnergy);
  if (isAudioPaused()) return Math.max(0.03, vizSmoothEnergy * 0.92);
  if (!freqData || USE_NATIVE_AUDIO) return 0.42;
  let sum = 0;
  const count = Math.min(24, freqData.length);
  for (let i = 0; i < count; i++) sum += freqData[i];
  return Math.max(0.08, Math.min(1, sum / (count * 255) * 1.45));
}

function drawWavesLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  const t = (nowTs || performance.now()) * 0.0016;
  const energy = getAudioEnergyLevel();
  const layers = [
    { amp: h * (0.045 + energy * 0.075), freq: 1.7, speed: 1.0, baseY: h * 0.74, color: rgb1, a: alpha * 0.95 },
    { amp: h * (0.038 + energy * 0.065), freq: 2.3, speed: -1.35, baseY: h * 0.80, color: rgb2, a: alpha * 0.85 },
    { amp: h * (0.028 + energy * 0.055), freq: 3.1, speed: 1.75, baseY: h * 0.87, color: rgb1, a: alpha * 0.7 },
  ];
  const wgKey = `${h}|${rgb1}|${rgb2}|${alpha.toFixed(2)}`;
  let wGrads = vizWaveGradCache.get(id);
  if (!wGrads || wGrads.key !== wgKey) {
    wGrads = {
      key: wgKey,
      list: layers.map((ly) => {
        const g = ctx.createLinearGradient(0, ly.baseY - h * 0.12, 0, h);
        g.addColorStop(0, `rgba(${ly.color}, ${ly.a})`);
        g.addColorStop(1, `rgba(${ly.color}, 0.02)`);
        return g;
      }),
    };
    vizWaveGradCache.set(id, wGrads);
  }
  const steps = 28;
  for (let li = 0; li < layers.length; li++) {
    const ly = layers[li];
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let s = 0; s <= steps; s++) {
      const nx = s / steps;
      const x = nx * w;
      let binBoost = 0;
      if (freqData && !USE_NATIVE_AUDIO) {
        const bi = Math.min(freqData.length - 1, Math.floor(nx * freqData.length * 0.65));
        binBoost = (freqData[bi] / 255) * ly.amp * 0.85;
      }
      const waveY = ly.baseY
        + Math.sin(nx * Math.PI * ly.freq + t * ly.speed) * ly.amp
        + Math.cos(nx * Math.PI * (ly.freq * 0.6) - t * ly.speed * 0.7) * (ly.amp * 0.45)
        - binBoost;
      ctx.lineTo(x, waveY);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = wGrads.list[li];
    ctx.fill();
  }
}

function drawGlowLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  updateSmoothedAudioMobile(nowTs);
  const t = (nowTs || performance.now()) * 0.0012;
  const energy = vizSmoothEnergy;
  const r1 = Math.max(w, h) * (0.42 + energy * 0.16);
  const cx1 = w * (0.28 + 0.14 * Math.sin(t));
  const cy1 = h * (0.34 + 0.10 * Math.cos(t * 0.8));
  const g1 = ctx.createRadialGradient(cx1, cy1, 0, cx1, cy1, r1);
  g1.addColorStop(0, `rgba(${rgb1}, ${Math.min(0.65, alpha * 1.45)})`);
  g1.addColorStop(1, `rgba(${rgb1}, 0)`);
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, w, h);

  const r2 = Math.max(w, h) * (0.38 + energy * 0.14);
  const cx2 = w * (0.72 + 0.14 * Math.cos(t * 0.9));
  const cy2 = h * (0.72 + 0.10 * Math.sin(t * 1.1));
  const g2 = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, r2);
  g2.addColorStop(0, `rgba(${rgb2}, ${Math.min(0.6, alpha * 1.3)})`);
  g2.addColorStop(1, `rgba(${rgb2}, 0)`);
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, w, h);
}

let vizSmoothEnergy = 0.22;
const vizSmoothBins = new Float32Array(64);

function updateSmoothedAudioMobile(nowTs) {
  if (isVizSwitchHolding()) return;
  if (isAudioPaused()) {
    vizSmoothEnergy *= 0.92;
    for (let i = 0; i < vizSmoothBins.length; i++) vizSmoothBins[i] *= 0.90;
    return;
  }
  const rawE = getAudioEnergyLevel();
  vizSmoothEnergy = vizSmoothEnergy * 0.82 + rawE * 0.18;
  const t = (nowTs || performance.now()) * 0.0024;
  if (freqData && !USE_NATIVE_AUDIO) {
    const n = Math.min(vizSmoothBins.length, freqData.length);
    for (let i = 0; i < n; i++) {
      vizSmoothBins[i] = vizSmoothBins[i] * 0.76 + (freqData[i] / 255) * 0.24;
    }
  } else {
    for (let i = 0; i < 40; i++) {
      const target = Math.max(0.08, 0.38 + 0.3 * Math.sin(t * 1.8 - i * 0.35) + 0.16 * Math.cos(t * 2.9 + i * 0.2));
      vizSmoothBins[i] = vizSmoothBins[i] * 0.78 + target * 0.22;
    }
  }
}

const HORIZON_STEPS_M = 30;
const HORIZON_X_M = new Float32Array(HORIZON_STEPS_M + 1);
const HORIZON_Y_M = new Float32Array(HORIZON_STEPS_M + 1);
const vizLayerGradCacheM = new Map();
const PARTICLE_ORBS_M = Array.from({ length: 6 }, (_, i) => ({
  s1: ((Math.sin((i + 1) * 19.19) * 43758.5) % 1 + 1) % 1,
  s2: ((Math.cos((i + 1) * 37.73) * 24634.6) % 1 + 1) % 1,
  spd: 0.22 + (i % 4) * 0.1,
  radK: 0.11 + (i % 4) * 0.045,
}));
const PARTICLE_MOTES_M = Array.from({ length: 18 }, (_, i) => ({
  s1: ((Math.sin((i + 11) * 12.9898) * 43758.5453) % 1 + 1) % 1,
  s2: ((Math.cos((i + 11) * 78.233) * 24634.6345) % 1 + 1) % 1,
  spd: 0.45 + (i % 5) * 0.18,
  rBase: 1.4 + (i % 3) * 0.85,
}));
let lastLyricCheckTsM = 0;

function drawHorizonLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs) {
  updateSmoothedAudioMobile(nowTs);
  const t = (nowTs || performance.now()) * 0.0018;
  const e = vizSmoothEnergy;
  const baseYs = isFs ? [0.68, 0.76, 0.84] : [0.72, 0.80, 0.87];
  const cyclesArr = [3, 5, 7];
  const speedsArr = [1.0, -1.25, 1.55];
  const ampK = [0.024 + e * 0.05, 0.02 + e * 0.044, 0.016 + e * 0.034];
  const cols = [rgb1, rgb2, rgb1];
  const strokeA = [Math.min(0.85, alpha * 2.1), Math.min(0.75, alpha * 1.85), Math.min(0.65, alpha * 1.55)];
  const lws = [1.6, 1.3, 1.0];

  const gKey = `hm|${id}|${h}|${rgb1}|${rgb2}|${alpha.toFixed(2)}|${isFs ? 1 : 0}`;
  let grads = vizLayerGradCacheM.get(gKey);
  if (!grads) {
    const fillA = [Math.min(0.42, alpha * 1.2), Math.min(0.36, alpha * 1.0), Math.min(0.32, alpha * 0.85)];
    grads = baseYs.map((by, idx) => {
      const g = ctx.createLinearGradient(0, h * (by - 0.12), 0, h);
      g.addColorStop(0, `rgba(${cols[idx]}, ${fillA[idx].toFixed(3)})`);
      g.addColorStop(1, `rgba(${cols[idx]}, 0.01)`);
      return g;
    });
    if (vizLayerGradCacheM.size > 20) vizLayerGradCacheM.clear();
    vizLayerGradCacheM.set(gKey, grads);
  }

  for (let li = 0; li < 3; li++) {
    const baseY = h * baseYs[li], amp = h * ampK[li], cyc = cyclesArr[li], spd = speedsArr[li];
    for (let s = 0; s <= HORIZON_STEPS_M; s++) {
      const nx = s / HORIZON_STEPS_M;
      HORIZON_X_M[s] = nx * w;
      const bi = Math.min(31, Math.floor(Math.abs(nx - 0.5) * 52));
      const spec = vizSmoothBins[bi] || 0;
      const wave = Math.sin(nx * Math.PI * 2 * cyc + t * spd) * 0.62
        + Math.sin(nx * Math.PI * cyc - t * spd * 0.75) * 0.38;
      HORIZON_Y_M[s] = baseY + wave * amp * (0.55 + spec * 0.95) - spec * amp * 0.45;
    }

    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(HORIZON_X_M[0], HORIZON_Y_M[0]);
    for (let i = 0; i < HORIZON_STEPS_M; i++) {
      ctx.quadraticCurveTo(HORIZON_X_M[i], HORIZON_Y_M[i], (HORIZON_X_M[i] + HORIZON_X_M[i + 1]) * 0.5, (HORIZON_Y_M[i] + HORIZON_Y_M[i + 1]) * 0.5);
    }
    ctx.lineTo(w, HORIZON_Y_M[HORIZON_STEPS_M]);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = grads[li];
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(HORIZON_X_M[0], HORIZON_Y_M[0]);
    for (let i = 0; i < HORIZON_STEPS_M; i++) {
      ctx.quadraticCurveTo(HORIZON_X_M[i], HORIZON_Y_M[i], (HORIZON_X_M[i] + HORIZON_X_M[i + 1]) * 0.5, (HORIZON_Y_M[i] + HORIZON_Y_M[i + 1]) * 0.5);
    }
    ctx.lineTo(HORIZON_X_M[HORIZON_STEPS_M], HORIZON_Y_M[HORIZON_STEPS_M]);
    ctx.strokeStyle = `rgba(${cols[li]}, ${strokeA[li].toFixed(3)})`;
    ctx.lineWidth = lws[li];
    ctx.stroke();
  }
}

function drawMirrorEqLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs) {
  updateSmoothedAudioMobile(nowTs);
  const halfBars = 18;
  const midX = w * 0.5;
  const midY = h * (isFs ? 0.74 : 0.78);
  const halfSpan = w * 0.48;
  const step = halfSpan / halfBars;
  const barW = Math.max(2.5, step * 0.54);
  const maxHalfH = h * (isFs ? 0.19 : 0.15);

  const gKey = `mm|${id}|${w}|${h}|${rgb1}|${rgb2}|${alpha.toFixed(2)}|${isFs ? 1 : 0}`;
  let cached = vizLayerGradCacheM.get(gKey);
  if (!cached) {
    const glow = ctx.createRadialGradient(midX, midY, 6, midX, midY, w * 0.48);
    glow.addColorStop(0, `rgba(${rgb1}, ${(alpha * 0.58).toFixed(3)})`);
    glow.addColorStop(1, "rgba(0,0,0,0)");
    const grad = ctx.createLinearGradient(0, midY - maxHalfH, 0, midY + maxHalfH);
    grad.addColorStop(0, `rgba(${rgb2}, ${Math.min(0.88, alpha * 2.0).toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(${rgb1}, ${Math.min(0.95, alpha * 2.3).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgb2}, ${Math.min(0.75, alpha * 1.6).toFixed(3)})`);
    cached = { glow, grad };
    if (vizLayerGradCacheM.size > 20) vizLayerGradCacheM.clear();
    vizLayerGradCacheM.set(gKey, cached);
  }

  ctx.globalAlpha = 0.65 + vizSmoothEnergy * 0.55;
  ctx.fillStyle = cached.glow;
  ctx.fillRect(0, midY - maxHalfH * 1.4, w, maxHalfH * 2.8);
  ctx.globalAlpha = 1;

  ctx.fillStyle = `rgba(${rgb2}, ${(alpha * 0.55).toFixed(3)})`;
  ctx.fillRect(w * 0.02, midY - 0.75, w * 0.96, 1.5);

  ctx.fillStyle = cached.grad;
  ctx.beginPath();
  for (let i = 0; i < halfBars; i++) {
    const bi = Math.min(36, Math.floor((i / halfBars) * 32));
    const v = vizSmoothBins[bi] || 0;
    const bh = Math.max(2.5, Math.pow(v, 1.08) * maxHalfH);
    const dx = i * step + (step - barW) * 0.5;
    const r = Math.min(barW * 0.5, bh);
    if (ctx.roundRect) {
      ctx.roundRect(midX + dx, midY - bh, barW, bh * 2, r);
      ctx.roundRect(midX - dx - barW, midY - bh, barW, bh * 2, r);
    } else {
      ctx.rect(midX + dx, midY - bh, barW, bh * 2);
      ctx.rect(midX - dx - barW, midY - bh, barW, bh * 2);
    }
  }
  ctx.fill();
}

function drawRingsLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  updateSmoothedAudioMobile(nowTs);
  const t = (nowTs || performance.now()) * 0.00028;
  const e = vizSmoothEnergy;
  const cx = w * 0.5, cy = h * 0.5;
  const maxR = Math.hypot(w, h) * 0.62;

  const coreR = Math.min(w, h) * (0.3 + e * 0.18);
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, coreR);
  core.addColorStop(0, `rgba(${rgb1}, ${(Math.min(0.42, alpha * (0.65 + e * 0.9))).toFixed(3)})`);
  core.addColorStop(1, `rgba(${rgb1}, 0)`);
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, w, h);

  const count = 4;
  for (let i = 0; i < count; i++) {
    const phase = (t + i / count) % 1;
    const r = Math.max(10, (0.06 + phase * 0.94) * maxR);
    const bandW = Math.max(16, maxR * 0.085);
    const fade = Math.sin(phase * Math.PI);
    const rgb = i % 2 === 0 ? rgb1 : rgb2;
    const ringAlpha = fade * Math.min(0.5, alpha * (0.75 + e * 1.1));

    const rg = ctx.createRadialGradient(cx, cy, Math.max(0, r - bandW), cx, cy, r + bandW);
    rg.addColorStop(0, `rgba(${rgb}, 0)`);
    rg.addColorStop(0.5, `rgba(${rgb}, ${ringAlpha.toFixed(3)})`);
    rg.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, r + bandW, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawParticlesLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs) {
  updateSmoothedAudioMobile(nowTs);
  const t = (nowTs || performance.now()) * 0.00022;
  const e = vizSmoothEnergy;
  const minDim = Math.min(w, h);
  const oa = Math.min(0.42, alpha * (0.55 + e * 0.8));

  for (let i = 0; i < PARTICLE_ORBS_M.length; i++) {
    const o = PARTICLE_ORBS_M[i];
    const py = ((o.s2 - t * o.spd) % 1.2 + 1.2) % 1.2 - 0.1;
    const px = o.s1 + Math.sin(t * 2.0 + i * 1.4) * 0.06;
    const rad = minDim * o.radK * (0.88 + e * 0.35);
    const rgb = i % 2 === 0 ? rgb1 : rgb2;
    const cx = px * w, cy = py * h;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    g.addColorStop(0, `rgba(${rgb}, ${oa.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(${rgb}, ${(oa * 0.35).toFixed(3)})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  const ma = Math.min(0.75, alpha * (0.8 + e * 1.1)).toFixed(3);
  const moteColors = [`rgba(255, 255, 255, ${ma})`, `rgba(${rgb2}, ${ma})`, `rgba(${rgb1}, ${ma})`];
  for (let cIdx = 0; cIdx < 3; cIdx++) {
    ctx.fillStyle = moteColors[cIdx];
    ctx.beginPath();
    for (let i = cIdx; i < PARTICLE_MOTES_M.length; i += 3) {
      const m = PARTICLE_MOTES_M[i];
      const py = ((m.s2 - t * m.spd) % 1.06 + 1.06) % 1.06 - 0.03;
      const px = m.s1 + Math.sin(t * 3.1 + i) * 0.025;
      const r = m.rBase * (0.85 + e * 0.45);
      const mx = px * w, my = py * h;
      ctx.moveTo(mx + r, my);
      ctx.arc(mx, my, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

function drawBarsToCanvas(id, rgb1, rgb2, alpha = 0.25, nowTs = 0) {
  const c = $(id);
  if (!c) return;
  let cssW, cssH;
  if (id === "fsVisualizerCanvas") {
    cssW = Math.max(1, window.innerWidth);
    cssH = Math.max(1, window.innerHeight);
  } else {
    let sz = vizSizeCache.get(id);
    if (!sz || sz.w <= 0 || sz.h <= 0) {
      sz = { w: c.clientWidth, h: c.clientHeight };
      if (sz.w > 0 && sz.h > 0) vizSizeCache.set(id, sz);
    }
    cssW = sz.w; cssH = sz.h;
  }
  if (!cssW || !cssH) return;
  // Render at 0.55x internal resolution (max 540x720) — huge battery & GPU win on Android WebView
  const scale = Math.min(0.55, 540 / Math.max(1, cssW), 720 / Math.max(1, cssH));
  const w = Math.max(120, Math.round(cssW * scale));
  const h = Math.max(120, Math.round(cssH * scale));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; vizGradCache.delete(id); vizWaveGradCache.delete(id); vizLayerGradCacheM.clear(); }
  let ctx = vizCtxCache.get(id);
  if (!ctx) { ctx = c.getContext("2d", { alpha: true }); vizCtxCache.set(id, ctx); }
  ctx.clearRect(0, 0, w, h);

  const style = state.settings.visualizerStyle || "waves";
  const isFs = id === "fsVisualizerCanvas";
  if (style === "horizon") { drawHorizonLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs); return; }
  if (style === "mirror") { drawMirrorEqLayer(id, ctx, w, h, rgb1, rgb2, alpha, nowTs, isFs); return; }
  if (style === "rings") { drawRingsLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs); return; }
  if (style === "particles") { drawParticlesLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs); return; }
  if (style === "glow") {
    drawGlowLayer(ctx, w, h, rgb1, rgb2, alpha, nowTs);
    return;
  }
  if (style === "waves" || style === "both") {
    drawWavesLayer(id, ctx, w, h, rgb1, rgb2, style === "both" ? alpha * 0.72 : alpha, nowTs);
    if (style === "waves") return;
  }

  const gKey = `${h}|${rgb1}|${rgb2}|${alpha}`;
  let gEntry = vizGradCache.get(id);
  if (!gEntry || gEntry.key !== gKey) {
    const grad = ctx.createLinearGradient(0, h, 0, h * 0.45);
    grad.addColorStop(0, `rgba(${rgb1}, ${alpha})`);
    grad.addColorStop(1, `rgba(${rgb2}, ${alpha * 0.2})`);
    gEntry = { key: gKey, grad };
    vizGradCache.set(id, gEntry);
  }
  ctx.fillStyle = gEntry.grad;
  const bars = 28;
  const bw = w / bars;
  const barW = Math.max(2, bw - 4);
  if (freqData && !USE_NATIVE_AUDIO) {
    const maxBin = freqData.length * 0.72;
    for (let i = 0; i < bars; i++) {
      const val = freqData[Math.min(freqData.length - 1, Math.floor((i / bars) * maxBin))] / 255;
      const bh = Math.max(2, val * h * 0.42);
      ctx.fillRect(i * bw + 2, h - bh, barW, bh);
    }
  } else {
    const t = (nowTs || performance.now()) * 0.0028;
    const beat = (0.58 + 0.42 * Math.sin(t * 2.1)) * (0.2 + 0.8 * vizFadeAlpha);
    for (let i = 0; i < bars; i++) {
      const nx = i / (bars - 1);
      const env = Math.sin(nx * Math.PI);
      const wave = 0.5 + 0.3 * Math.sin(t * 1.9 + i * 0.55) + 0.2 * Math.cos(t * 3.1 - i * 0.38);
      const val = Math.max(0.06, Math.min(1, env * wave * beat));
      const bh = Math.max(3, val * h * 0.36);
      ctx.fillRect(i * bw + 2, h - bh, barW, bh);
    }
  }
}

function drawSimpleLwBars(id, rgb1, alpha, nowTs) {
  const c = $(id);
  if (!c) return;
  const isFs = id === "fsVisualizerCanvas";
  const cw = isFs ? window.innerWidth : (c.clientWidth || 0);
  const ch = isFs ? window.innerHeight : (c.clientHeight || 0);
  if (cw < 8 || ch < 8) return;
  const w = Math.min(360, Math.max(100, Math.round(cw * 0.4)));
  const h = Math.min(280, Math.max(80, Math.round(ch * 0.4)));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const ctx = vizCtxCache.get(id) || c.getContext("2d", { alpha: true });
  vizCtxCache.set(id, ctx);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = `rgba(${rgb1}, ${alpha})`;
  const bars = 18, bw = w / bars, barW = Math.max(3, bw - 5);
  if (freqData && !USE_NATIVE_AUDIO) {
    const maxBin = freqData.length * 0.72;
    for (let i = 0; i < bars; i++) {
      const val = freqData[Math.min(freqData.length - 1, Math.floor((i / bars) * maxBin))] / 255;
      const bh = Math.max(2, val * h * 0.28);
      ctx.fillRect(i * bw + 2, h - bh, barW, bh);
    }
  } else {
    const t = (nowTs || performance.now()) * 0.0024;
    const beat = (0.56 + 0.44 * Math.sin(t * 2.0)) * (0.2 + 0.8 * vizFadeAlpha);
    for (let i = 0; i < bars; i++) {
      const env = Math.sin((i / (bars - 1)) * Math.PI);
      const val = Math.max(0.06, Math.min(1, env * (0.5 + 0.35 * Math.sin(t * 1.8 + i * 0.6)) * beat));
      const bh = Math.max(3, val * h * 0.24);
      ctx.fillRect(i * bw + 2, h - bh, barW, bh);
    }
  }
}

function getVisualizerFrameIntervalMs() {
  if (state.settings.lightweightMode) return 66;
  const fps = Number(state.settings.visualizerFps || 30);
  if (fps >= 120) return 0; // Native display refresh rate (e.g. 120Hz)
  if (fps >= 60) return 15;
  if (fps <= 15) return 66;
  return 32;
}

function isVizEnabledMobile() {
  if (state.settings.lightweightMode) {
    return isLwSimpleVizActive() && !(state.fsLyricsOpen && state.settings.lwTextOnlyFs);
  }
  const mode = state.settings.visualizerMode || "background";
  if (mode === "off") return false;
  if (state.fsLyricsOpen) return true;
  if (state.npOpen && (mode === "player" || mode === "both")) return true;
  if (!state.npOpen && (mode === "background" || mode === "both")) return true;
  return false;
}

function isVizTargetActiveMobile() {
  return (!isAudioPaused() || isVizSwitchHolding()) && isVizEnabledMobile();
}

function needsAnimationLoop() {
  if (state.isBackground || document.hidden) return false;
  if (isVizSwitchHolding() && isVizEnabledMobile()) return true;
  if (vizFadeAlpha > 0.001 && isVizEnabledMobile()) return true;
  if (isAudioPaused()) return false;
  if (state.settings.lightweightMode) {
    if (isLwSimpleVizActive() && !(state.fsLyricsOpen && state.settings.lwTextOnlyFs)) return true;
    return false;
  }
  const mode = state.settings.visualizerMode || "background";
  const lyricsVisible = state.fsLyricsOpen || (state.npOpen && state.npTab === "lyrics");
  const hasAb = !USE_NATIVE_AUDIO && state.loopA !== null && state.loopB !== null;
  if ((!USE_NATIVE_AUDIO && lyricsVisible) || hasAb) return true;
  if (mode === "off") return false;
  if (state.fsLyricsOpen) return true;
  if (state.npOpen && (mode === "player" || mode === "both")) return true;
  if (!state.npOpen && (mode === "background" || mode === "both")) return true;
  return false;
}

let mobPerfAvgMs = 16, mobPerfSlow = 0, mobPerfThrottle = false, mobLastRafTs = 0;

function startAnimationLoop() {
  if (rafId || !needsAnimationLoop()) return;
  mobLastRafTs = 0;
  vizFadeLastTs = 0;
  const tick = (now) => {
    const fadeDt = vizFadeLastTs > 0 ? Math.min(80, Math.max(0, now - vizFadeLastTs)) : 16;
    vizFadeLastTs = now;
    if (isVizTargetActiveMobile()) {
      vizFadeAlpha = Math.min(1, vizFadeAlpha + fadeDt / VIZ_FADE_IN_MS);
    } else if (vizFadeAlpha > 0) {
      vizFadeAlpha = Math.max(0, vizFadeAlpha - fadeDt / VIZ_FADE_OUT_MS);
    }
    setVizFadeCss(vizFadeAlpha);
    if (!needsAnimationLoop()) {
      rafId = null;
      mobLastRafTs = 0;
      clearVisualizers();
      return;
    }
    if (mobLastRafTs > 0) {
      const dt = Math.min(200, now - mobLastRafTs);
      const lagMode = state.settings.lwAutoOnLag || "throttle";
      mobPerfAvgMs = mobPerfAvgMs * 0.9 + dt * 0.1;
      if (lagMode !== "off" && mobPerfAvgMs > 46) {
        mobPerfSlow++;
        if (mobPerfSlow > 24) mobPerfThrottle = true;
        if (lagMode === "auto-lw" && mobPerfSlow > 65 && !state.settings.lightweightMode) {
          mobPerfSlow = 0;
          state.settings.lightweightMode = true;
          applyLightweightMode();
          saveSettings(true);
          showToast("Detekováno sekání — automaticky zapnut Lightweight režim");
          rafId = null; mobLastRafTs = 0; return;
        }
      } else if (mobPerfAvgMs < 26 || lagMode === "off") {
        mobPerfSlow = 0;
        mobPerfThrottle = false;
      }
    }
    mobLastRafTs = now;
    if (!isAudioPaused()) {
      enforceAbLoop();
      if (!USE_NATIVE_AUDIO && (state.fsLyricsOpen || (state.npOpen && state.npTab === "lyrics")) && now - lastLyricCheckTsM >= 55) {
        lastLyricCheckTsM = now;
        updateActiveLyric(true);
      }
    }
    const lw = Boolean(state.settings.lightweightMode);
    const mode = state.settings.visualizerMode || "background";
    const interval = mobPerfThrottle ? Math.max(getVisualizerFrameIntervalMs(), 55) : getVisualizerFrameIntervalMs();
    if ((lw ? isLwSimpleVizActive() : mode !== "off") && vizFadeAlpha > 0.001 && (interval === 0 || now - lastVizDrawTs >= interval)) {
      lastVizDrawTs = now;
      if (!USE_NATIVE_AUDIO && analyserNode && freqData && !isVizSwitchHolding()) analyserNode.getByteFrequencyData(freqData);
      if (lw) {
        if (state.fsLyricsOpen) {
          if (state.settings.lwTextOnlyFs) releaseCanvas("fsVisualizerCanvas");
          else drawSimpleLwBars("fsVisualizerCanvas", cachedAccentRgb1, 0.25, now);
        } else if (state.npOpen && (mode === "player" || mode === "both")) {
          drawSimpleLwBars("npVisualizerCanvas", cachedAccentRgb1, 0.22, now);
        } else if (!state.npOpen && (mode === "background" || mode === "both")) {
          drawSimpleLwBars("bgVisualizerCanvas", cachedAccentRgb1, 0.18, now);
        }
      } else if (state.fsLyricsOpen) {
        drawBarsToCanvas("fsVisualizerCanvas", cachedAccentRgb1, cachedAccentRgb2, 0.36, now);
      } else if (state.npOpen && (mode === "player" || mode === "both")) {
        drawBarsToCanvas("npVisualizerCanvas", cachedAccentRgb1, cachedAccentRgb2, 0.3, now);
      } else if (!state.npOpen && (mode === "background" || mode === "both")) {
        drawBarsToCanvas("bgVisualizerCanvas", cachedAccentRgb1, cachedAccentRgb2, 0.26, now);
      }
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

// ===================== DYNAMIC COVER-ART THEME (COLOR-DYNAMIC-DARK) =====================
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
}

function hueDistance(h1, h2) {
  const d = Math.abs(h1 - h2);
  return Math.min(d, 1 - d);
}

function syncSystemBarColor(r, g, b) {
  const hex = `#${[r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`;
  const meta = $("themeColorMeta");
  if (meta) meta.setAttribute("content", hex);
  if (IS_NATIVE_ANDROID && typeof window.AndroidApp.setSystemBarColor === "function") {
    try { window.AndroidApp.setSystemBarColor(r, g, b); } catch {}
  }
}

function setAccentColors(c1, c2) {
  const [h1, s1, l1] = rgbToHsl(c1[0], c1[1], c1[2]);
  const cs1 = s1 < 0.12 ? s1 : Math.max(0.45, Math.min(0.88, s1));
  const cl1 = Math.max(0.50, Math.min(0.66, l1));
  const [ar, ag, ab] = hslToRgb(h1, cs1, cl1);
  const [hr, hg, hb] = hslToRgb(h1, cs1, Math.min(0.76, cl1 + 0.1));
  const [tr, tg, tb] = hslToRgb(h1, Math.min(0.9, cs1 + 0.05), 0.78);
  const [lr, lg, lb] = hslToRgb(h1, Math.min(0.9, cs1 + 0.05), 0.87);

  const second = c2 || c1;
  const [h2, s2, l2] = rgbToHsl(second[0], second[1], second[2]);
  const cs2 = s2 < 0.12 ? s2 : Math.max(0.45, Math.min(0.88, s2));
  const cl2 = Math.max(0.50, Math.min(0.66, l2));
  const [a2r, a2g, a2b] = hslToRgb(h2, cs2, cl2);
  const [t2r, t2g, t2b] = hslToRgb(h2, Math.min(0.9, cs2 + 0.05), 0.78);

  const root = document.documentElement.style;
  root.setProperty("--accent", `rgb(${ar}, ${ag}, ${ab})`);
  root.setProperty("--accent-hover", `rgb(${hr}, ${hg}, ${hb})`);
  root.setProperty("--accent-soft", `rgba(${ar}, ${ag}, ${ab}, 0.17)`);
  root.setProperty("--accent-glow", `rgba(${hr}, ${hg}, ${hb}, 0.85)`);
  root.setProperty("--accent-text", `rgb(${tr}, ${tg}, ${tb})`);
  root.setProperty("--accent-text-light", `rgb(${lr}, ${lg}, ${lb})`);
  root.setProperty("--accent-rgb", `${ar}, ${ag}, ${ab}`);
  cachedAccentRgb1 = `${ar}, ${ag}, ${ab}`;

  root.setProperty("--accent-2", `rgb(${a2r}, ${a2g}, ${a2b})`);
  root.setProperty("--accent2", `rgb(${a2r}, ${a2g}, ${a2b})`);
  root.setProperty("--accent2-soft", `rgba(${a2r}, ${a2g}, ${a2b}, 0.17)`);
  root.setProperty("--accent2-text", `rgb(${t2r}, ${t2g}, ${t2b})`);
  root.setProperty("--accent2-rgb", `${a2r}, ${a2g}, ${a2b}`);
  cachedAccentRgb2 = `${a2r}, ${a2g}, ${a2b}`;
  vizGradCache.clear(); vizWaveGradCache.clear(); vizLayerGradCacheM.clear();

  const bgSat = s1 < 0.12 ? 0.06 : Math.min(0.32, Math.max(0.20, s1 * 0.42));
  const [b0r, b0g, b0b] = hslToRgb(h1, bgSat, 0.055);
  const [b1r, b1g, b1b] = hslToRgb(h1, bgSat * 0.92, 0.085);
  const [b2r, b2g, b2b] = hslToRgb(h1, bgSat * 0.85, 0.12);
  const [b3r, b3g, b3b] = hslToRgb(h1, bgSat * 0.82, 0.16);
  const [bir, big, bib] = hslToRgb(h1, bgSat, 0.065);
  const [pbr, pbg, pbb] = hslToRgb(h1, bgSat, 0.068);

  root.setProperty("--bg-base", `rgb(${b0r}, ${b0g}, ${b0b})`);
  root.setProperty("--bg-surface", `rgb(${b1r}, ${b1g}, ${b1b})`);
  root.setProperty("--bg-elevated", `rgb(${b2r}, ${b2g}, ${b2b})`);
  root.setProperty("--bg-hover", `rgb(${b3r}, ${b3g}, ${b3b})`);
  root.setProperty("--bg-input", `rgb(${bir}, ${big}, ${bib})`);
  root.setProperty("--surface-translucent", `rgba(${b1r}, ${b1g}, ${b1b}, 0.86)`);
  root.setProperty("--player-bg", `rgb(${pbr}, ${pbg}, ${pbb})`);
  syncSystemBarColor(b0r, b0g, b0b);
}

function applyThemeVars(vars, barRgb) {
  const root = document.documentElement.style;
  Object.entries(vars).forEach(([k, v]) => root.setProperty(k, v));
  if (barRgb) syncSystemBarColor(barRgb[0], barRgb[1], barRgb[2]);
}

function resetDefaultAccent() {
  colorApplySeq++;
  cachedAccentRgb1 = "139, 92, 246";
  cachedAccentRgb2 = "6, 182, 212";
  lastAppliedColorKey = "default";
  vizGradCache.clear(); vizWaveGradCache.clear(); vizLayerGradCacheM.clear();
  applyThemeVars({
    "--bg-base": "#0b0d12", "--bg-surface": "#12151e", "--bg-elevated": "#181c28", "--bg-hover": "#202536",
    "--bg-input": "#0e1118", "--surface-translucent": "rgba(18, 21, 30, 0.86)", "--player-bg": "#0e1017",
    "--accent": "#8b5cf6", "--accent-hover": "#9f75ff", "--accent-soft": "rgba(139, 92, 246, 0.16)", "--accent-glow": "rgba(167, 139, 250, 0.85)",
    "--accent-text": "#c4b5fd", "--accent-text-light": "#ddd6fe", "--accent-rgb": cachedAccentRgb1,
    "--accent-2": "#06b6d4", "--accent2": "#06b6d4", "--accent2-soft": "rgba(6, 182, 212, 0.16)", "--accent2-text": "#67e8f9", "--accent2-rgb": cachedAccentRgb2,
  }, [11, 13, 18]);
}

const dynamicColorCache = new Map();
const coverPaletteCache = new Map();
let lastAppliedColorKey = "";
let colorApplySeq = 0;
let gradPickerSeq = 0;
let gradPickerActiveSlot = 0;
let gradPickerDraft = [[139, 92, 246], [6, 182, 212]];
let gradPickerPalette = [];

function rgbStr(rgb) {
  return `rgb(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])})`;
}

function rgbEqual(a, b) {
  if (!a || !b) return false;
  return Math.abs(a[0] - b[0]) < 4 && Math.abs(a[1] - b[1]) < 4 && Math.abs(a[2] - b[2]) < 4;
}

function cacheDynamicColor(key, c1, c2) {
  if (dynamicColorCache.size > 160) {
    const firstKey = dynamicColorCache.keys().next().value;
    if (firstKey !== undefined) dynamicColorCache.delete(firstKey);
  }
  dynamicColorCache.set(key, [c1, c2]);
}

function extractCoverPalette(song, onDone) {
  if (!song || !song.coverFile) { onDone([]); return; }
  const srcKey = `${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}`;
  if (coverPaletteCache.has(srcKey)) { onDone(coverPaletteCache.get(srcKey)); return; }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    requestAnimationFrame(() => {
    try {
      const c = document.createElement("canvas");
      c.width = 40; c.height = 40;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 40, 40);
      const data = ctx.getImageData(0, 0, 40, 40).data;

      // Collect 24 hue buckets + 3 luminance neutral buckets for rich distinct swatch selection
      const buckets = Array.from({ length: 24 }, () => ({ weight: 0, count: 0, r: 0, g: 0, b: 0 }));
      const tones = [
        { count: 0, r: 0, g: 0, b: 0 }, // dark
        { count: 0, r: 0, g: 0, b: 0 }, // mid
        { count: 0, r: 0, g: 0, b: 0 }, // bright
      ];

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 180) continue;
        const [h, s, l] = rgbToHsl(r, g, b);
        if (l < 0.06 || l > 0.96) continue;
        if (s < 0.14) {
          const ti = l < 0.35 ? 0 : (l < 0.7 ? 1 : 2);
          tones[ti].count++; tones[ti].r += r; tones[ti].g += g; tones[ti].b += b;
          continue;
        }
        const bi = Math.floor(h * 24) % 24;
        const w = (0.35 + s) * (1 - Math.abs(l - 0.5) * 0.85);
        buckets[bi].weight += w; buckets[bi].count++;
        buckets[bi].r += r * w; buckets[bi].g += g * w; buckets[bi].b += b * w;
      }

      const ranked = buckets
        .filter((bk) => bk.count >= 2 && bk.weight > 0.04)
        .map((bk) => ({ weight: bk.weight, rgb: [Math.round(bk.r / bk.weight), Math.round(bk.g / bk.weight), Math.round(bk.b / bk.weight)] }))
        .sort((a, b) => b.weight - a.weight);

      const chosen = [];
      const isDistinct = (rgb, minDist) => {
        const [h1, s1, l1] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
        for (const ex of chosen) {
          const [h2, s2, l2] = rgbToHsl(ex[0], ex[1], ex[2]);
          const hd = hueDistance(h1, h2);
          const colorDist = Math.hypot((rgb[0] - ex[0]) / 255, (rgb[1] - ex[1]) / 255, (rgb[2] - ex[2]) / 255);
          if (hd < minDist && Math.abs(l1 - l2) < 0.18 && colorDist < 0.24) return false;
        }
        return true;
      };

      for (const minDist of [0.09, 0.045, 0.015]) {
        for (const item of ranked) {
          if (chosen.length >= 8) break;
          if (isDistinct(item.rgb, minDist)) chosen.push(item.rgb);
        }
      }
      // Add subtle lighter/deeper variants or neutral tones from cover to always give up to 8 choices
      for (const t of tones) {
        if (chosen.length >= 8) break;
        if (t.count >= 5) {
          const avg = [Math.round(t.r / t.count), Math.round(t.g / t.count), Math.round(t.b / t.count)];
          if (isDistinct(avg, 0.03)) chosen.push(avg);
        }
      }
      if (chosen.length > 0 && chosen.length < 8) {
        const base = chosen[0];
        const [bh, bs, bl] = rgbToHsl(base[0], base[1], base[2]);
        const extras = [
          hslToRgb((bh + 0.08) % 1, Math.min(0.92, bs + 0.12), Math.min(0.72, Math.max(0.45, bl + 0.12))),
          hslToRgb((bh + 0.92) % 1, Math.min(0.92, bs + 0.12), Math.max(0.32, bl - 0.12)),
          hslToRgb((bh + 0.5) % 1, Math.max(0.45, bs), 0.56),
          hslToRgb((bh + 0.33) % 1, Math.max(0.45, bs), 0.54),
          hslToRgb((bh + 0.67) % 1, Math.max(0.45, bs), 0.54),
        ];
        for (const ex of extras) {
          if (chosen.length >= 8) break;
          if (isDistinct(ex, 0.04)) chosen.push(ex);
        }
      }

      if (coverPaletteCache.size > 80) {
        const fk = coverPaletteCache.keys().next().value;
        if (fk !== undefined) coverPaletteCache.delete(fk);
      }
      coverPaletteCache.set(srcKey, chosen);
      onDone(chosen);
    } catch { onDone([]); }
    });
  };
  img.onerror = () => onDone([]);
  img.src = srcKey;
}

function getGradientPickerSong() {
  const cur = getSongById(state.playingId || state.selectedId);
  if (cur && cur.coverFile) return cur;
  return state.songs.find((s) => s.coverFile) || cur || null;
}

function isGradPickerVisible() {
  return state.activeTab === "Settings" || Boolean($("fsGradPopover")?.classList.contains("open"));
}

function updateGradientPickerSlotsUI() {
  const c1 = gradPickerDraft[0] || [139, 92, 246];
  const c2 = gradPickerDraft[1] || [6, 182, 212];
  const gradBg = `linear-gradient(90deg, ${rgbStr(c1)}, ${rgbStr(c2)})`;
  const song = getGradientPickerSong();
  const hasSongCustom = Boolean(song && state.settings.songGradients && state.settings.songGradients[song.id]);
  const isGlobal = state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient);
  const badgeText = hasSongCustom ? "Vlastní (skladba)" : (isGlobal ? "Vlastní (appka)" : "Automaticky");

  [
    ["gradSlot1Dot", "gradSlot2Dot", "gradPreviewBar", "gradSlot1", "gradSlot2", "coverPaletteSwatches", "coverGradModeBadge"],
    ["fsGradSlot1Dot", "fsGradSlot2Dot", "fsGradPreviewBar", "fsGradSlot1", "fsGradSlot2", "fsCoverPaletteSwatches", "fsCoverGradModeBadge"],
  ].forEach(([d1Id, d2Id, barId, s1Id, s2Id, swId, badgeId]) => {
    const d1 = $(d1Id), d2 = $(d2Id), bar = $(barId);
    if (d1) d1.style.background = rgbStr(c1);
    if (d2) d2.style.background = rgbStr(c2);
    if (bar) bar.style.background = gradBg;
    $(s1Id)?.classList.toggle("active", gradPickerActiveSlot === 0);
    $(s2Id)?.classList.toggle("active", gradPickerActiveSlot === 1);

    const sw = $(swId);
    if (sw) {
      sw.querySelectorAll(".palette-swatch").forEach((el, idx) => {
        const col = gradPickerPalette[idx];
        const is1 = col && rgbEqual(col, c1);
        const is2 = col && rgbEqual(col, c2);
        el.classList.toggle("selected-1", Boolean(is1));
        el.classList.toggle("selected-2", Boolean(is2));
        const numEl = el.querySelector(".palette-swatch-num");
        if (numEl) numEl.textContent = is1 && is2 ? "1·2" : (is1 ? "1" : (is2 ? "2" : ""));
      });
    }
    if ($(badgeId)) $(badgeId).textContent = badgeText;
  });
}

function renderCoverGradientPicker() {
  if (!$("coverGradientCard") && !$("fsGradPopover")) return;
  const song = getGradientPickerSong();
  const thumb = $("coverGradThumb");
  const titleEl = $("coverGradSongTitle");
  const subEl = $("coverGradSongSub");
  const swGrid = $("coverPaletteSwatches");
  const fsSwGrid = $("fsCoverPaletteSwatches");

  if (!song || !song.coverFile) {
    if (thumb) thumb.innerHTML = ICONS.music(18);
    if (titleEl) titleEl.textContent = "Žádná skladba s obalem";
    if (subEl) subEl.textContent = "Pusť písničku s coverem pro výběr barev";
    if (swGrid) swGrid.innerHTML = "";
    if (fsSwGrid) fsSwGrid.innerHTML = "";
    if ($("fsGradEmptyMsg")) $("fsGradEmptyMsg").style.display = "block";
    gradPickerPalette = [];
    updateGradientPickerSlotsUI();
    return;
  }

  if ($("fsGradEmptyMsg")) $("fsGradEmptyMsg").style.display = "none";
  if (thumb) thumb.innerHTML = renderCoverHtml(song, 16);
  if (titleEl) titleEl.textContent = song.title || "Bez názvu";
  if (subEl) subEl.textContent = song.artist || "Vyber 2 barvy z obalu níže";

  const savedSong = state.settings.songGradients && state.settings.songGradients[song.id];
  const savedGlobal = state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient)
    ? state.settings.customGradient
    : null;

  const reqSeq = ++gradPickerSeq;
  extractCoverPalette(song, (palette) => {
    if (reqSeq !== gradPickerSeq) return;
    gradPickerPalette = palette;
    const freshSong = state.settings.songGradients && state.settings.songGradients[song.id];
    const freshGlobal = state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient) ? state.settings.customGradient : null;
    if (Array.isArray(freshSong) && freshSong.length === 2 && Array.isArray(freshSong[0]) && Array.isArray(freshSong[1])) {
      gradPickerDraft = [[...freshSong[0]], [...freshSong[1]]];
    } else if (Array.isArray(freshGlobal) && freshGlobal.length === 2 && Array.isArray(freshGlobal[0]) && Array.isArray(freshGlobal[1])) {
      gradPickerDraft = [[...freshGlobal[0]], [...freshGlobal[1]]];
    } else {
      const autoPair = pickAccentPairFromPalette(palette);
      if (autoPair) gradPickerDraft = [[...autoPair[0]], [...autoPair[1]]];
    }
    const swHtml = palette.map((rgb, idx) => `
      <button type="button" class="palette-swatch" data-swatch-idx="${idx}" style="background:${rgbStr(rgb)};" title="Barva ${idx + 1}">
        <span class="palette-swatch-num"></span>
      </button>
    `).join("");
    if (swGrid) swGrid.innerHTML = swHtml;
    if (fsSwGrid) fsSwGrid.innerHTML = swHtml;
    updateGradientPickerSlotsUI();
  });
}

function pickAccentPairFromPalette(palette) {
  if (!palette || !palette.length) return null;
  const p1 = palette[0];
  if (palette.length === 1) return [p1, p1];
  const [h1] = rgbToHsl(p1[0], p1[1], p1[2]);
  const topLim = Math.min(palette.length, 5);
  for (let i = 1; i < topLim; i++) {
    const [hc, sc, lc] = rgbToHsl(palette[i][0], palette[i][1], palette[i][2]);
    if (hueDistance(h1, hc) >= 30 / 360 && sc >= 0.2 && lc >= 0.22 && lc <= 0.86) return [p1, palette[i]];
  }
  for (let i = 1; i < palette.length; i++) {
    const [hc, sc, lc] = rgbToHsl(palette[i][0], palette[i][1], palette[i][2]);
    if (hueDistance(h1, hc) >= 22 / 360 && sc >= 0.15 && lc >= 0.18 && lc <= 0.88) return [p1, palette[i]];
  }
  for (let i = 1; i < palette.length; i++) {
    const [hc] = rgbToHsl(palette[i][0], palette[i][1], palette[i][2]);
    if (hueDistance(h1, hc) >= 14 / 360) return [p1, palette[i]];
  }
  return [p1, palette[1]];
}

function allowCoverColors() {
  return !state.settings.lightweightMode || Boolean(state.settings.lwStaticColors);
}

function applyDynamicColor(song) {
  const reqSeq = ++colorApplySeq;
  const mode = state.settings.themeMode || (state.settings.dynamicColor === false ? "dark" : "color-dynamic-dark");
  if (!allowCoverColors() || mode !== "color-dynamic-dark") {
    if (lastAppliedColorKey !== "default") resetDefaultAccent();
    return;
  }
  const songGrad = song && state.settings.songGradients && state.settings.songGradients[song.id];
  if (Array.isArray(songGrad) && songGrad.length === 2 && Array.isArray(songGrad[0]) && Array.isArray(songGrad[1])) {
    const key = `songgrad:${song.id}:${songGrad[0].join(",")}|${songGrad[1].join(",")}`;
    if (lastAppliedColorKey !== key) { lastAppliedColorKey = key; setAccentColors(songGrad[0], songGrad[1]); }
    if (isGradPickerVisible()) renderCoverGradientPicker();
    return;
  }
  if (state.settings.customGradientMode === "global" && Array.isArray(state.settings.customGradient) && state.settings.customGradient.length === 2 && Array.isArray(state.settings.customGradient[0]) && Array.isArray(state.settings.customGradient[1])) {
    const cg = state.settings.customGradient;
    const key = `globalgrad:${cg[0].join(",")}|${cg[1].join(",")}`;
    if (lastAppliedColorKey !== key) { lastAppliedColorKey = key; setAccentColors(cg[0], cg[1]); }
    if (isGradPickerVisible()) renderCoverGradientPicker();
    return;
  }
  if (!song || !song.coverFile) {
    if (lastAppliedColorKey !== "default") resetDefaultAccent();
    return;
  }
  const srcKey = `${song.coverFile}?v=${encodeURIComponent(getCoverVersion(song))}`;
  if (lastAppliedColorKey === srcKey) return;
  const cached = dynamicColorCache.get(srcKey);
  if (cached) {
    lastAppliedColorKey = srcKey;
    setAccentColors(cached[0], cached[1]);
    if (isGradPickerVisible()) renderCoverGradientPicker();
    return;
  }
  extractCoverPalette(song, (palette) => {
    if (reqSeq !== colorApplySeq) return;
    const pair = pickAccentPairFromPalette(palette);
    if (!pair) { resetDefaultAccent(); return; }
    cacheDynamicColor(srcKey, pair[0], pair[1]);
    lastAppliedColorKey = srcKey;
    setAccentColors(pair[0], pair[1]);
    if (isGradPickerVisible()) renderCoverGradientPicker();
  });
}

// ===================== WEB MEDIA SESSION (BROWSER FALLBACK) =====================
function updateMediaSession(songOverride = null) {
  if (IS_NATIVE_ANDROID) return;
  if (!("mediaSession" in navigator)) return;
  if (!state.settings.mediaSession) { navigator.mediaSession.metadata = null; return; }
  const song = songOverride || getSongById(state.playingId);
  if (!song) return;
  const artwork = song.coverFile && showCovers()
    ? [{ src: new URL(song.coverFile, location.origin).href, sizes: "512x512", type: "image/jpeg" }]
    : [];
  navigator.mediaSession.metadata = new MediaMetadata({
    title: song.title || "Bez názvu",
    artist: song.artist || "Neznámý interpret",
    album: song.album || "Pulse",
    artwork,
  });
  navigator.mediaSession.playbackState = audioEl.paused ? "paused" : "playing";
  navigator.mediaSession.setActionHandler("play", () => audioEl.play().catch(() => {}));
  navigator.mediaSession.setActionHandler("pause", () => audioEl.pause());
  navigator.mediaSession.setActionHandler("previoustrack", () => playAdjacent(-1));
  navigator.mediaSession.setActionHandler("nexttrack", () => playAdjacent(1));
  navigator.mediaSession.setActionHandler("seekbackward", () => { audioEl.currentTime = Math.max(0, audioEl.currentTime - (Number(state.settings.skipSeconds) || 5)); });
  navigator.mediaSession.setActionHandler("seekforward", () => { if (isFinite(audioEl.duration)) audioEl.currentTime = Math.min(audioEl.duration, audioEl.currentTime + (Number(state.settings.skipSeconds) || 5)); });
}

// ===================== ACTION SHEET (CUSTOM CONTEXT MENU, ZERO EMOJIS) =====================
