# LILA BLACK — Player Journey Visualizer

A browser-based telemetry visualization tool for LILA BLACK level designers. Explore player movements, combat zones, loot hotspots, and match timelines across all 3 maps.

## 🔗 Live Demo

> **[https://srivanth007.github.io/LILA-Games/](https://srivanth007.github.io/LILA-Games/)**

---

## Tech Stack

| Layer | Tool | Why |
|-------|------|-----|
| Data pipeline | Python 3 + pyarrow + pandas | Native parquet reading, fastest preprocessing path |
| Frontend | Vanilla HTML/CSS/JavaScript | Zero build tooling, trivially deployable as static files |
| Rendering | HTML5 Canvas 2D | Performant path + heatmap rendering without heavy dependencies |
| Hosting | GitHub Pages / Netlify | Free static hosting with shareable URL |

---

## Setup

### Prerequisites
- Python 3.8+ with `pyarrow` and `pandas`
- The `player_data/` folder (parquet files + minimaps)

### Install Python deps
```bash
pip install pyarrow pandas
```

### Run preprocessing
```bash
cd lila-viz
python preprocess.py
```
This reads all 1,243 parquet files from `../player_data/` and outputs JSON files to `public/data/`.

### Run locally
Open `public/index.html` in a browser, **or** serve with any static file server:
```bash
# Python built-in server
cd public
python -m http.server 8080
# Then open http://localhost:8080
```

---

## Environment Variables

None required. All data is preprocessed to static JSON files.

---

## Features

- **3 Maps**: Ambrose Valley, Grand Rift, Lockdown
- **Filter** by date (Feb 10–14), match, player type (human/bot), event type
- **Player paths**: Colored polylines for humans, dashed amber for bots
- **Event markers**: Kill (✕), Death (●), Loot (◆), Storm Death (⚡)
- **Heatmap overlays**: Traffic, kill zones, death zones — with adjustable intensity
- **Timeline playback**: Scrubber + Play/Pause/Stop + speed control (0.5×–8×)
- **Click to inspect**: Click any path to see per-player stats in the right panel
