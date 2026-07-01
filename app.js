/* ─── LILA BLACK — Player Journey Visualizer ─────────────────────────────
   app.js  — All visualization logic
   Features:
     • Minimap rendering with correct world→pixel coordinate mapping
     • Human vs bot visual distinction
     • Event markers (kills, deaths, loot, storm deaths)
     • Filtering by map, date, match, player type, event type
     • Heatmap overlays (traffic, kill zones, death zones)
     • Timeline/playback with scrubber and speed control
     • Click-to-inspect player stats panel
   ──────────────────────────────────────────────────────────────────────── */

"use strict";

// ─── Map Configuration (mirrors preprocess.py) ───────────────────────────────
const MAP_CONFIG = {
  AmbroseValley: { scale: 900,  ox: -370, oz: -473 },
  GrandRift:     { scale: 581,  ox: -290, oz: -290 },
  Lockdown:      { scale: 1000, ox: -500, oz: -500 },
};

// ─── Colour palette for human player paths (12 distinct colours) ─────────────
const HUMAN_COLORS = [
  "#3b9eff", "#00d4ff", "#06ffa5", "#a78bfa",
  "#f472b6", "#34d399", "#fbbf24", "#60a5fa",
  "#e879f9", "#4ade80", "#fb923c", "#38bdf8",
];

// ─── Event classification ────────────────────────────────────────────────────
const EV_KILL  = new Set(["Kill",  "BotKill"]);
const EV_DEATH = new Set(["Killed","BotKilled"]);
const EV_LOOT  = new Set(["Loot"]);
const EV_STORM = new Set(["KilledByStorm"]);
const EV_POS   = new Set(["Position","BotPosition"]);

function evCategory(ev) {
  if (EV_KILL.has(ev))  return "kill";
  if (EV_DEATH.has(ev)) return "death";
  if (EV_LOOT.has(ev))  return "loot";
  if (EV_STORM.has(ev)) return "storm";
  if (EV_POS.has(ev))   return "pos";
  return "other";
}

// ─── State ───────────────────────────────────────────────────────────────────
const state = {
  currentMap:   "AmbroseValley",
  mapData:      {},           // cache: mapId → parsed JSON
  index:        null,         // index.json
  filteredMatches: [],        // match ids currently visible
  selectedMatch:   "all",
  selectedPlayer:  null,

  showHumans: true,
  showBots:   true,
  showPaths:  true,
  showEvents: true,
  showHeatmap: false,
  heatmapType: "traffic",
  heatmapIntensity: 0.6,
  activeDates: new Set(["February_10","February_11","February_12","February_13","February_14"]),
  activeEvents: new Set(["kill","death","loot","storm"]),

  // Timeline
  playing:    false,
  playMs:     0,      // current playback time in match-ms
  minMs:      0,
  maxMs:      0,
  playSpeed:  1,
  rafId:      null,
  lastFrame:  null,
};

// ─── DOM refs ────────────────────────────────────────────────────────────────
const $ = id => document.getElementById(id);
const canvas    = $("map-canvas");
const ctx       = canvas.getContext("2d");
const tooltip   = $("tooltip");

// ─── Boot ────────────────────────────────────────────────────────────────────
async function boot() {
  setLoaderStatus("Loading match index…", 10);
  try {
    const res = await fetch("data/index.json");
    if (!res.ok) throw new Error("index.json not found");
    state.index = await res.json();
  } catch (e) {
    setLoaderStatus("ERROR: " + e.message, 100);
    return;
  }

  setLoaderStatus("Loading map data…", 40);
  await loadMapData("AmbroseValley");

  setLoaderStatus("Building UI…", 80);
  buildUI();

  setLoaderStatus("Ready!", 100);
  setTimeout(() => {
    $("loading-screen").classList.add("hidden");
    $("app").classList.remove("hidden");
    resizeCanvas();
    render();
  }, 300);
}

function setLoaderStatus(msg, pct) {
  $("loader-status").textContent = msg;
  $("loader-bar").style.width = pct + "%";
}

// ─── Data Loading ─────────────────────────────────────────────────────────────
async function loadMapData(mapId) {
  if (state.mapData[mapId]) return; // cache hit
  const res  = await fetch(`data/${mapId}.json`);
  const data = await res.json();
  // Pre-index players
  const matches = data.matches;
  state.mapData[mapId] = matches;
}

// ─── UI wiring ────────────────────────────────────────────────────────────────
function buildUI() {
  // Map tabs
  document.querySelectorAll(".map-tab").forEach(btn => {
    btn.addEventListener("click", () => switchMap(btn.dataset.map));
  });

  // Date checkboxes
  document.querySelectorAll(".date-cb").forEach(cb => {
    cb.addEventListener("change", () => {
      state.activeDates[cb.checked ? "add" : "delete"](cb.value);
      applyFilters();
    });
  });

  // Match select
  $("match-select").addEventListener("change", e => {
    state.selectedMatch = e.target.value;
    updateTimeline();
    render();
  });

  // Player type
  $("show-humans").addEventListener("change", e => { state.showHumans = e.target.checked; render(); });
  $("show-bots").addEventListener("change",   e => { state.showBots   = e.target.checked; render(); });

  // Event type filters
  document.querySelectorAll(".ev-cb").forEach(cb => {
    cb.addEventListener("change", () => {
      state.activeEvents[cb.checked ? "add" : "delete"](cb.value);
      render();
    });
  });

  // Layer toggles
  $("show-paths").addEventListener("change",   e => { state.showPaths   = e.target.checked; render(); });
  $("show-events").addEventListener("change",  e => { state.showEvents  = e.target.checked; render(); });
  $("show-heatmap").addEventListener("change", e => {
    state.showHeatmap = e.target.checked;
    $("heatmap-options").classList.toggle("hidden", !e.target.checked);
    render();
  });

  document.querySelectorAll("[name='heatmap-type']").forEach(r => {
    r.addEventListener("change", () => { state.heatmapType = r.value; render(); });
  });

  $("heatmap-intensity").addEventListener("input", e => {
    state.heatmapIntensity = parseFloat(e.target.value);
    render();
  });

  // Timeline controls
  $("btn-play").addEventListener("click", togglePlay);
  $("btn-stop").addEventListener("click", stopPlay);
  $("tl-slider").addEventListener("input", e => {
    const pct = parseFloat(e.target.value) / 100;
    state.playMs = state.minMs + pct * (state.maxMs - state.minMs);
    render();
  });
  $("speed-select").addEventListener("change", e => { state.playSpeed = parseFloat(e.target.value); });

  // Canvas events
  canvas.addEventListener("mousemove", onCanvasMouseMove);
  canvas.addEventListener("click",     onCanvasClick);

  // Right panel close
  $("rp-close").addEventListener("click", () => {
    state.selectedPlayer = null;
    $("right-panel").classList.add("hidden");
    render();
  });

  // Resize
  window.addEventListener("resize", () => { resizeCanvas(); render(); });

  // Initial filter
  applyFilters();
}

// ─── Map switching ────────────────────────────────────────────────────────────
async function switchMap(mapId) {
  if (mapId === state.currentMap) return;
  state.currentMap = mapId;
  state.selectedMatch = "all";
  state.selectedPlayer = null;
  $("right-panel").classList.add("hidden");
  stopPlay();

  document.querySelectorAll(".map-tab").forEach(t => t.classList.toggle("active", t.dataset.map === mapId));

  setLoaderStatus(`Loading ${mapId} data…`, 50);
  $("loading-screen").classList.remove("hidden");
  await loadMapData(mapId);
  $("loading-screen").classList.add("hidden");

  applyFilters();
  resizeCanvas();
  render();
}

// ─── Filters ──────────────────────────────────────────────────────────────────
function applyFilters() {
  const matches = state.mapData[state.currentMap] || {};
  // Filter by active dates
  state.filteredMatches = Object.keys(matches).filter(mid => {
    const m = matches[mid];
    return state.activeDates.has(m.date);
  });

  // Rebuild match selector
  const sel = $("match-select");
  sel.innerHTML = `<option value="all">All Matches (${state.filteredMatches.length})</option>`;
  state.filteredMatches.forEach(mid => {
    const m = matches[mid];
    const opt = document.createElement("option");
    opt.value = mid;
    opt.textContent = `${mid.slice(0, 8)}… (${m.date.replace("February_","Feb ")})`;
    sel.appendChild(opt);
  });
  sel.value = state.selectedMatch;
  if (sel.value !== state.selectedMatch) {
    state.selectedMatch = "all";
    sel.value = "all";
  }

  updateStats();
  updateTimeline();
  render();
}

function updateStats() {
  const matches = state.mapData[state.currentMap] || {};
  let humanCount = 0, botCount = 0, eventCount = 0;
  state.filteredMatches.forEach(mid => {
    const m = matches[mid];
    Object.values(m.players).forEach(p => {
      if (p.is_bot) botCount++; else humanCount++;
      eventCount += p.events.length;
    });
  });
  $("stat-matches").textContent = state.filteredMatches.length;
  $("stat-players").textContent = (humanCount + botCount).toLocaleString();
  $("stat-events").textContent  = eventCount.toLocaleString();
}

// ─── Timeline helpers ─────────────────────────────────────────────────────────
function updateTimeline() {
  const singleMatch = state.selectedMatch !== "all";
  $("timeline-note").classList.toggle("hidden", singleMatch);
  [$("btn-play"), $("btn-stop"), $("tl-slider"), $("speed-select")].forEach(el =>
    el.disabled = !singleMatch
  );

  if (!singleMatch) {
    state.playMs = 0; state.minMs = 0; state.maxMs = 0;
    $("tl-current").textContent = "0:00";
    $("tl-total").textContent   = "0:00";
    $("tl-slider").value = 0;
    return;
  }

  // Compute min/max ts for this match
  const match = (state.mapData[state.currentMap] || {})[state.selectedMatch];
  if (!match) return;
  let minMs = Infinity, maxMs = -Infinity;
  Object.values(match.players).forEach(p => {
    p.events.forEach(ev => {
      if (ev[2] < minMs) minMs = ev[2];
      if (ev[2] > maxMs) maxMs = ev[2];
    });
  });
  state.minMs = minMs;
  state.maxMs = maxMs;
  state.playMs = minMs;
  $("tl-current").textContent = formatMs(0);
  $("tl-total").textContent   = formatMs(maxMs - minMs);
}

function formatMs(ms) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

function togglePlay() {
  if (state.selectedMatch === "all") return;
  state.playing = !state.playing;
  $("icon-play").classList.toggle("hidden", state.playing);
  $("icon-pause").classList.toggle("hidden", !state.playing);
  if (state.playing) {
    // Reset to start if at end
    if (state.playMs >= state.maxMs - 1) state.playMs = state.minMs;
    state.lastFrame = null;
    requestAnimationFrame(playTick);
  }
}

function stopPlay() {
  state.playing = false;
  state.playMs = state.minMs;
  $("icon-play").classList.remove("hidden");
  $("icon-pause").classList.add("hidden");
  $("tl-slider").value = 0;
  $("tl-current").textContent = formatMs(0);
  render();
}

function playTick(ts) {
  if (!state.playing) return;
  if (state.lastFrame !== null) {
    const dt = ts - state.lastFrame;
    state.playMs += dt * state.playSpeed * 10; // 10ms game-time per ms real-time at 1×
  }
  state.lastFrame = ts;
  if (state.playMs >= state.maxMs) {
    state.playMs = state.maxMs;
    state.playing = false;
    $("icon-play").classList.remove("hidden");
    $("icon-pause").classList.add("hidden");
  }
  const elapsed = Math.max(0, state.playMs - state.minMs);
  const total   = state.maxMs - state.minMs;
  const pct     = total > 0 ? (elapsed / total) * 100 : 0;
  $("tl-slider").value = pct;
  $("tl-current").textContent = formatMs(elapsed);
  render();
  if (state.playing) requestAnimationFrame(playTick);
}

// ─── Canvas sizing ────────────────────────────────────────────────────────────
let canvasSize = 600; // current canvas pixel dimension

function resizeCanvas() {
  const wrap = $("canvas-wrap");
  const size = Math.min(wrap.clientWidth - 32, wrap.clientHeight - 32, 900);
  canvasSize = Math.max(300, size);
  canvas.width  = canvasSize;
  canvas.height = canvasSize;
  canvas.style.width  = canvasSize + "px";
  canvas.style.height = canvasSize + "px";
}

// ─── Main Render ──────────────────────────────────────────────────────────────
let minimapImages = {}; // mapId → HTMLImageElement

function getMinimapImage(mapId) {
  if (minimapImages[mapId]) return minimapImages[mapId];
  const ext   = mapId === "Lockdown" ? "jpg" : "png";
  const img   = new Image();
  img.src     = `minimaps/${mapId}_Minimap.${ext}`;
  img.onload  = () => render();
  minimapImages[mapId] = img;
  return img;
}

function render() {
  ctx.clearRect(0, 0, canvasSize, canvasSize);

  // 1. Draw minimap background
  const img = getMinimapImage(state.currentMap);
  if (img.complete && img.naturalWidth) {
    ctx.drawImage(img, 0, 0, canvasSize, canvasSize);
    // Dark overlay for contrast
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(0, 0, canvasSize, canvasSize);
  } else {
    ctx.fillStyle = "#0d1525";
    ctx.fillRect(0, 0, canvasSize, canvasSize);
  }

  const matches = state.mapData[state.currentMap] || {};
  const visibleMids = state.selectedMatch === "all"
    ? state.filteredMatches
    : (state.filteredMatches.includes(state.selectedMatch) ? [state.selectedMatch] : []);

  const isPlayback = state.selectedMatch !== "all" && state.playing || state.selectedMatch !== "all";
  const cutoffMs   = isPlayback && state.maxMs > 0 ? state.playMs : Infinity;

  // 2. Collect all visible events for heatmap
  if (state.showHeatmap) {
    const heatPoints = [];
    visibleMids.forEach(mid => {
      const m = matches[mid];
      if (!m) return;
      Object.values(m.players).forEach(p => {
        if (!state.showHumans && !p.is_bot) return;
        if (!state.showBots   &&  p.is_bot) return;
        p.events.forEach(ev => {
          if (ev[2] > cutoffMs) return;
          const cat = evCategory(ev[3]);
          let include = false;
          if (state.heatmapType === "traffic") include = true;
          else if (state.heatmapType === "kills"  && cat === "kill")  include = true;
          else if (state.heatmapType === "deaths" && (cat === "death" || cat === "storm")) include = true;
          if (include) heatPoints.push([ev[0], ev[1]]);
        });
      });
    });
    drawHeatmap(heatPoints);
  }

  // 3. Assign colours to human players (per match or global)
  const playerColorMap = buildPlayerColorMap(visibleMids, matches);

  // 4. Draw paths
  if (state.showPaths) {
    visibleMids.forEach(mid => {
      const m = matches[mid];
      if (!m) return;
      Object.entries(m.players).forEach(([uid, p]) => {
        if (!state.showHumans && !p.is_bot) return;
        if (!state.showBots   &&  p.is_bot) return;
        drawPath(p, uid, playerColorMap, cutoffMs);
      });
    });
  }

  // 5. Draw event markers
  if (state.showEvents) {
    visibleMids.forEach(mid => {
      const m = matches[mid];
      if (!m) return;
      Object.entries(m.players).forEach(([uid, p]) => {
        if (!state.showHumans && !p.is_bot) return;
        if (!state.showBots   &&  p.is_bot) return;
        drawEvents(p, cutoffMs);
      });
    });
  }

  // 6. Highlight selected player
  if (state.selectedPlayer) {
    const { matchId, uid } = state.selectedPlayer;
    const m = matches[matchId];
    if (m && m.players[uid]) {
      highlightPlayer(m.players[uid], uid, playerColorMap, cutoffMs);
    }
  }
}

// ─── Build player→colour map ──────────────────────────────────────────────────
function buildPlayerColorMap(mids, matches) {
  const map = {}; // uid → hex color
  let ci = 0;
  mids.forEach(mid => {
    const m = matches[mid];
    if (!m) return;
    Object.entries(m.players).forEach(([uid, p]) => {
      if (!p.is_bot && !map[uid]) {
        map[uid] = HUMAN_COLORS[ci % HUMAN_COLORS.length];
        ci++;
      }
    });
  });
  return map;
}

// ─── Draw a player's path ─────────────────────────────────────────────────────
function drawPath(player, uid, colorMap, cutoffMs) {
  const posEvents = player.events.filter(ev => EV_POS.has(ev[3]) && ev[2] <= cutoffMs);
  if (posEvents.length < 2) return;

  const scale = canvasSize / 1024;
  const isBot = player.is_bot;
  const color = isBot ? "#ff8c42" : (colorMap[uid] || "#3b9eff");

  ctx.save();
  ctx.globalAlpha = isBot ? 0.35 : 0.7;
  ctx.strokeStyle = color;
  ctx.lineWidth   = isBot ? 1.0 : 1.8;
  ctx.lineCap     = "round";
  ctx.lineJoin    = "round";

  if (isBot) {
    ctx.setLineDash([4, 6]);
  } else {
    ctx.setLineDash([]);
    ctx.shadowColor = color;
    ctx.shadowBlur  = 4;
  }

  ctx.beginPath();
  posEvents.forEach((ev, i) => {
    const x = ev[0] * scale;
    const y = ev[1] * scale;
    if (i === 0) ctx.moveTo(x, y);
    else         ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Draw start dot
  if (!isBot) {
    const first = posEvents[0];
    ctx.globalAlpha = 0.9;
    ctx.setLineDash([]);
    ctx.shadowBlur = 6;
    ctx.fillStyle  = color;
    ctx.beginPath();
    ctx.arc(first[0] * scale, first[1] * scale, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ─── Draw event markers ───────────────────────────────────────────────────────
function drawEvents(player, cutoffMs) {
  const scale = canvasSize / 1024;

  player.events.forEach(ev => {
    if (ev[2] > cutoffMs) return;
    const cat = evCategory(ev[3]);
    if (!state.activeEvents.has(cat)) return;
    if (cat === "pos" || cat === "other") return;

    const x = ev[0] * scale;
    const y = ev[1] * scale;

    ctx.save();
    ctx.globalAlpha = 0.9;

    switch (cat) {
      case "kill":
        drawKillMarker(x, y);
        break;
      case "death":
        drawDeathMarker(x, y);
        break;
      case "loot":
        drawLootMarker(x, y);
        break;
      case "storm":
        drawStormMarker(x, y);
        break;
    }

    ctx.restore();
  });
}

function drawKillMarker(x, y) {
  const s = 5;
  ctx.strokeStyle = "#ff4757";
  ctx.lineWidth   = 2;
  ctx.shadowColor = "#ff4757";
  ctx.shadowBlur  = 8;
  ctx.beginPath();
  ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s);
  ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s);
  ctx.stroke();
}

function drawDeathMarker(x, y) {
  ctx.fillStyle   = "#c0392b";
  ctx.strokeStyle = "#ff6b6b";
  ctx.lineWidth   = 1;
  ctx.shadowColor = "#c0392b";
  ctx.shadowBlur  = 6;
  ctx.beginPath();
  ctx.arc(x, y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawLootMarker(x, y) {
  const s = 5;
  ctx.fillStyle   = "#f7c948";
  ctx.shadowColor = "#f7c948";
  ctx.shadowBlur  = 8;
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.lineTo(x + s, y);
  ctx.lineTo(x, y + s);
  ctx.lineTo(x - s, y);
  ctx.closePath();
  ctx.fill();
}

function drawStormMarker(x, y) {
  ctx.fillStyle   = "#a855f7";
  ctx.strokeStyle = "#d8b4fe";
  ctx.lineWidth   = 1;
  ctx.shadowColor = "#a855f7";
  ctx.shadowBlur  = 10;
  // Lightning bolt shape
  ctx.beginPath();
  ctx.moveTo(x + 2, y - 7);
  ctx.lineTo(x - 2, y - 1);
  ctx.lineTo(x + 1, y - 1);
  ctx.lineTo(x - 2, y + 7);
  ctx.lineTo(x + 2, y + 1);
  ctx.lineTo(x - 1, y + 1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

// ─── Highlight selected player ────────────────────────────────────────────────
function highlightPlayer(player, uid, colorMap, cutoffMs) {
  const scale = canvasSize / 1024;
  const color = player.is_bot ? "#ff8c42" : (colorMap[uid] || "#3b9eff");

  // Bright path
  const posEvents = player.events.filter(ev => EV_POS.has(ev[3]) && ev[2] <= cutoffMs);
  if (posEvents.length >= 2) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth   = 3;
    ctx.shadowColor = color;
    ctx.shadowBlur  = 12;
    ctx.setLineDash([]);
    ctx.beginPath();
    posEvents.forEach((ev, i) => {
      const x = ev[0] * scale, y = ev[1] * scale;
      if (i === 0) ctx.moveTo(x, y);
      else         ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Player dot (current position)
    const last = posEvents[posEvents.length - 1];
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(last[0] * scale, last[1] * scale, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ─── Heatmap ──────────────────────────────────────────────────────────────────
function drawHeatmap(points) {
  if (points.length === 0) return;

  const scale  = canvasSize / 1024;
  const radius = Math.max(12, canvasSize * 0.025);

  // Create offscreen canvas
  const off    = document.createElement("canvas");
  off.width    = canvasSize;
  off.height   = canvasSize;
  const octx   = off.getContext("2d");

  // Draw Gaussian blobs
  octx.globalCompositeOperation = "lighter";
  points.forEach(([px, py]) => {
    const x = px * scale;
    const y = py * scale;
    const grad = octx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0,   "rgba(255,255,255,0.08)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.03)");
    grad.addColorStop(1,   "rgba(255,255,255,0)");
    octx.fillStyle = grad;
    octx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  });

  // Colorize: map grayscale to heat colours
  const imgData = octx.getImageData(0, 0, canvasSize, canvasSize);
  const data    = imgData.data;
  const palette = getHeatPalette(state.heatmapType);

  for (let i = 0; i < data.length; i += 4) {
    const intensity = data[i] / 255;
    if (intensity < 0.005) { data[i+3] = 0; continue; }
    const c  = samplePalette(palette, Math.min(1, intensity * 4));
    data[i]   = c[0];
    data[i+1] = c[1];
    data[i+2] = c[2];
    data[i+3] = Math.floor(c[3] * state.heatmapIntensity * 255);
  }
  octx.putImageData(imgData, 0, 0);

  // Composite onto main canvas
  ctx.save();
  ctx.drawImage(off, 0, 0);
  ctx.restore();
}

function getHeatPalette(type) {
  // Returns array of [r,g,b,a] stops
  if (type === "kills") {
    return [
      [0,   0,   80,  0.0],
      [150, 0,   50,  0.5],
      [255, 50,  0,   0.8],
      [255, 200, 0,   1.0],
    ];
  } else if (type === "deaths") {
    return [
      [10,  0,   40,  0.0],
      [80,  0,   120, 0.5],
      [160, 0,   200, 0.8],
      [230, 100, 255, 1.0],
    ];
  } else {
    // Traffic: cold blue → cyan → yellow → red
    return [
      [0,   0,   128, 0.0],
      [0,   100, 255, 0.4],
      [0,   255, 200, 0.7],
      [255, 200, 0,   0.9],
      [255, 50,  0,   1.0],
    ];
  }
}

function samplePalette(palette, t) {
  t = Math.max(0, Math.min(1, t));
  const n = palette.length - 1;
  const i = Math.floor(t * n);
  const f = t * n - i;
  const a = palette[Math.min(i,   n)];
  const b = palette[Math.min(i+1, n)];
  return [
    Math.round(a[0] + (b[0]-a[0]) * f),
    Math.round(a[1] + (b[1]-a[1]) * f),
    Math.round(a[2] + (b[2]-a[2]) * f),
    a[3] + (b[3]-a[3]) * f,
  ];
}

// ─── Canvas Interaction ───────────────────────────────────────────────────────
function onCanvasMouseMove(e) {
  const rect  = canvas.getBoundingClientRect();
  const mx    = e.clientX - rect.left;
  const my    = e.clientY - rect.top;
  const scale = canvasSize / 1024;

  const hit = findNearestEvent(mx, my, scale, 12);

  if (hit) {
    tooltip.classList.remove("hidden");
    tooltip.style.left = (e.clientX - rect.left + 14) + "px";
    tooltip.style.top  = (e.clientY - rect.top  - 10) + "px";
    const cat = evCategory(hit.ev);
    const icons = { kill: "✕ Kill", death: "● Death", loot: "◆ Loot", storm: "⚡ Storm Death" };
    tooltip.innerHTML = `
      <div class="tt-title">${icons[cat] || hit.ev}</div>
      <div class="tt-row">${hit.isBot ? "Bot" : "Human"} · ${hit.uid.slice(0, 12)}…</div>
      <div class="tt-row">T+${formatMs(hit.ts - state.minMs)}</div>
    `;
  } else {
    tooltip.classList.add("hidden");
  }
}

function onCanvasClick(e) {
  const rect  = canvas.getBoundingClientRect();
  const mx    = e.clientX - rect.left;
  const my    = e.clientY - rect.top;
  const scale = canvasSize / 1024;

  // Try to find nearest player path click
  const playerHit = findNearestPlayer(mx, my, scale, 15);
  if (playerHit) {
    state.selectedPlayer = playerHit;
    showPlayerPanel(playerHit);
    render();
  } else {
    // Deselect
    state.selectedPlayer = null;
    $("right-panel").classList.add("hidden");
    render();
  }
}

function findNearestEvent(mx, my, scale, threshold) {
  const matches = state.mapData[state.currentMap] || {};
  const cutoffMs = state.selectedMatch !== "all" ? state.playMs : Infinity;
  let best = null, bestDist = threshold;

  const mids = state.selectedMatch === "all"
    ? state.filteredMatches
    : [state.selectedMatch];

  mids.forEach(mid => {
    const m = matches[mid];
    if (!m) return;
    Object.entries(m.players).forEach(([uid, p]) => {
      p.events.forEach(ev => {
        if (ev[2] > cutoffMs) return;
        const cat = evCategory(ev[3]);
        if (!state.activeEvents.has(cat) || cat === "pos" || cat === "other") return;
        const dx = ev[0] * scale - mx;
        const dy = ev[1] * scale - my;
        const dist = Math.sqrt(dx*dx + dy*dy);
        if (dist < bestDist) {
          bestDist = dist;
          best = { uid, ev: ev[3], ts: ev[2], isBot: p.is_bot };
        }
      });
    });
  });
  return best;
}

function findNearestPlayer(mx, my, scale, threshold) {
  const matches = state.mapData[state.currentMap] || {};
  const cutoffMs = state.selectedMatch !== "all" ? state.playMs : Infinity;
  let best = null, bestDist = threshold;

  const mids = state.selectedMatch === "all"
    ? state.filteredMatches
    : [state.selectedMatch];

  mids.forEach(mid => {
    const m = matches[mid];
    if (!m) return;
    Object.entries(m.players).forEach(([uid, p]) => {
      if (!state.showHumans && !p.is_bot) return;
      if (!state.showBots   &&  p.is_bot) return;
      const posEvents = p.events.filter(ev => EV_POS.has(ev[3]) && ev[2] <= cutoffMs);
      posEvents.forEach(ev => {
        const dx = ev[0] * scale - mx;
        const dy = ev[1] * scale - my;
        const dist = Math.sqrt(dx*dx + dy*dy);
        if (dist < bestDist) {
          bestDist = dist;
          best = { matchId: mid, uid };
        }
      });
    });
  });
  return best;
}

// ─── Right-panel player stats ─────────────────────────────────────────────────
function showPlayerPanel({ matchId, uid }) {
  const match = (state.mapData[state.currentMap] || {})[matchId];
  if (!match) return;
  const p = match.players[uid];
  if (!p) return;

  let kills = 0, deaths = 0, loots = 0, storm = 0, botKills = 0;
  p.events.forEach(ev => {
    const cat = evCategory(ev[3]);
    if (cat === "kill")  kills++;
    if (cat === "death") deaths++;
    if (cat === "loot")  loots++;
    if (cat === "storm") storm++;
    if (ev[3] === "BotKill") botKills++;
  });

  const duration = p.events.length > 1
    ? p.events[p.events.length-1][2] - p.events[0][2]
    : 0;

  $("rp-content").innerHTML = `
    <span class="rp-badge ${p.is_bot ? "bot" : "human"}">${p.is_bot ? "🤖 Bot" : "👤 Human"}</span>
    <div class="rp-id">${uid}</div>
    <div class="rp-stat-grid">
      <div class="rp-stat"><div class="rp-stat-label">Kills</div><div class="rp-stat-val kill">${kills}</div></div>
      <div class="rp-stat"><div class="rp-stat-label">Deaths</div><div class="rp-stat-val death">${deaths}</div></div>
      <div class="rp-stat"><div class="rp-stat-label">Loot</div><div class="rp-stat-val loot">${loots}</div></div>
      <div class="rp-stat"><div class="rp-stat-label">Storm Kills</div><div class="rp-stat-val storm">${storm}</div></div>
    </div>
    <div class="rp-stat"><div class="rp-stat-label">Bot Kills</div><div class="rp-stat-val">${botKills}</div></div>
    <div class="rp-stat"><div class="rp-stat-label">Match Duration</div><div class="rp-stat-val" style="font-size:14px">${formatMs(duration)}</div></div>
    <div class="rp-stat"><div class="rp-stat-label">Events Recorded</div><div class="rp-stat-val" style="font-size:14px">${p.events.length.toLocaleString()}</div></div>
    <div class="rp-id" style="font-size:9px;color:#4a5a78">Match: ${matchId.slice(0,16)}…</div>
  `;
  $("right-panel").classList.remove("hidden");
}

// ─── Bootstrap ───────────────────────────────────────────────────────────────
window.addEventListener("DOMContentLoaded", boot);
