# Architecture — LILA BLACK Player Journey Visualizer

## What I Built and Why

A **pure-frontend static web app** with a one-time Python preprocessing step.

| Layer | Tool | Why |
|-------|------|-----|
| Data pipeline | Python + pyarrow | Only reliable way to read Parquet in ~60 seconds across 1,243 files |
| Frontend | Vanilla HTML/JS/CSS | No build toolchain. Deploy anywhere. Zero runtime dependencies. |
| Rendering | HTML5 Canvas 2D | Native, GPU-composited, fast enough for 89k events. No library needed. |
| Hosting | GitHub Pages / Netlify | Free static hosting → shareable URL in under 2 minutes |

---

## Data Flow

```
player_data/**/*.nakama-0   (1,243 parquet files, ~8 MB raw)
         │
         ▼
   preprocess.py
   ┌──────────────────────────────────────────────────────┐
   │ 1. pyarrow reads each file (no .parquet extension)   │
   │ 2. Decode event column: bytes → UTF-8 string         │
   │ 3. Detect human vs bot: UUID format vs numeric ID    │
   │ 4. Convert world (x,z) → minimap pixel (px,py)       │
   │ 5. Extract timestamp: nanosecond Timestamp → int ms  │
   │ 6. Group events per player per match                 │
   │ 7. Sort each player's events by timestamp            │
   │ 8. Serialize to compact JSON (no spaces)             │
   └──────────────────────────────────────────────────────┘
         │
         ▼
   public/data/
   ├── index.json          (match metadata: id, map, date, human/bot counts)
   ├── AmbroseValley.json  (2.2 MB, 566 matches)
   ├── GrandRift.json      (257 KB,  59 matches)
   └── Lockdown.json       (797 KB, 171 matches)
         │
         ▼  (browser loads on demand — only selected map)
   app.js
   ├── fetch(data/{mapId}.json) on map switch
   ├── Canvas 2D renders minimap image + overlay
   ├── Event markers drawn as canvas shapes
   ├── Heatmap: Gaussian kernel density on offscreen canvas → colorized
   └── Timeline: requestAnimationFrame loop, events filtered by cutoff ms
```

---

## Coordinate Mapping — The Tricky Part

Each map has its own **scale** and **world origin** (the world-space point that maps to pixel 0,0):

| Map | Scale | Origin X | Origin Z |
|-----|-------|----------|----------|
| AmbroseValley | 900 | -370 | -473 |
| GrandRift | 581 | -290 | -290 |
| Lockdown | 1000 | -500 | -500 |

**Conversion formula:**
```
u = (world_x - origin_x) / scale          → 0..1 range
v = (world_z - origin_z) / scale          → 0..1 range

pixel_x = u * 1024
pixel_y = (1 - v) * 1024                  ← Y flipped: image top-left vs world bottom-left
```

**Key gotcha:** The data's `y` column is **elevation** (vertical/height), NOT map position. For 2D minimap plotting, I use `x` and `z` only.

**Canvas scaling:** The minimap images are 1024×1024 but the canvas is sized dynamically to fit the viewport. All pixel coords are multiplied by `canvasSize / 1024` at render time — so coordinate conversion remains clean and the display scales seamlessly.

---

## Assumptions

| Situation | Assumption Made |
|-----------|-----------------|
| `ts` column stores nanosecond timestamps (epoch 1970-01-21) | Treated as relative match time in ms. Converted via `value // 1_000_000`. For timeline, I subtract the first event's ts to get elapsed time from 0. |
| Some parquet files have only a few rows | Still loaded — these are likely players who disconnected early. |
| February 14 is partial | Included with a "partial" label in the date filter. No data exclusion. |
| `match_id` always ends in `.nakama-0` | Stripped for display, preserved for grouping (the suffix is a server instance identifier, not part of the logical match ID). |
| Bots do not `Loot` items | Confirmed in data: 12,770 human loot events vs. only 115 bot loot events (bots that happen to walk over items). |

---

## Major Tradeoffs

| Decision | Considered | Chose | Why |
|----------|-----------|-------|-----|
| **Runtime vs. Preprocessing** | Parse parquet in-browser (WASM pyodide) | Preprocess to JSON offline | Pyodide adds 30MB runtime overhead. Preprocessing once is faster and simpler. |
| **React vs. Vanilla JS** | React + Vite for component structure | Vanilla JS | No build step needed. Static HTML works on GitHub Pages with zero config. |
| **WebGL vs. Canvas 2D** | WebGL for GPU-accelerated heatmaps | Canvas 2D | 89k points is manageable on CPU. WebGL adds significant complexity for marginal gain at this scale. |
| **Per-map vs. single JSON** | One giant JSON (~3.3 MB) | Split by map | Browser only loads what's needed (~250KB–2.2MB per map). Faster initial load. |
| **Vector (SVG) vs. raster** | SVG markers for crispness | Canvas shapes | Canvas scales with zoom, no DOM overhead for thousands of markers. |
