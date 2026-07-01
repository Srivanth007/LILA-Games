"""
preprocess.py — LILA BLACK Player Journey Visualization Tool
Reads all parquet telemetry files, converts world coords to pixel coords,
and outputs compact JSON files for the browser.

Output structure:
  public/data/index.json            — match metadata index
  public/data/AmbroseValley.json    — all AV match data
  public/data/GrandRift.json        — all GR match data
  public/data/Lockdown.json         — all Lockdown match data
"""

import pyarrow.parquet as pq
import pandas as pd
import json
import os
import re
import sys
from collections import defaultdict

# ─── Map Configuration ─────────────────────────────────────────────────────────
MAP_CONFIG = {
    "AmbroseValley": {"scale": 900,  "ox": -370, "oz": -473},
    "GrandRift":     {"scale": 581,  "ox": -290, "oz": -290},
    "Lockdown":      {"scale": 1000, "ox": -500, "oz": -500},
}

# Day folders in order
DAYS = ["February_10", "February_11", "February_12", "February_13", "February_14"]

DATA_ROOT  = os.path.join(os.path.dirname(__file__), "..", "player_data")
OUTPUT_DIR = os.path.join(os.path.dirname(__file__), "public", "data")

# ─── Coordinate conversion ─────────────────────────────────────────────────────
def world_to_pixel(x, z, cfg):
    """Convert world (x,z) to minimap pixel coords (1024x1024)."""
    u = (x - cfg["ox"]) / cfg["scale"]
    v = (z - cfg["oz"]) / cfg["scale"]
    px = round(float(u * 1024), 1)
    py = round(float((1.0 - v) * 1024), 1)
    return px, py

# ─── Bot detection ─────────────────────────────────────────────────────────────
UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE
)

def is_human(user_id: str) -> bool:
    return bool(UUID_RE.match(str(user_id)))

# ─── Event type normalisation ──────────────────────────────────────────────────
HUMAN_EVENTS = {"Position", "Kill", "Killed", "BotKill", "BotKilled", "KilledByStorm", "Loot"}
BOT_EVENTS   = {"BotPosition", "BotKill", "BotKilled"}

def decode_event(val) -> str:
    if isinstance(val, (bytes, bytearray)):
        return val.decode("utf-8")
    return str(val)

# ─── Main processing ───────────────────────────────────────────────────────────
def process_all():
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # Accumulate data per map
    map_data = {m: {} for m in MAP_CONFIG}          # map_id → {match_id → match_obj}
    match_index = {}                                  # match_id → metadata

    total_files = 0
    errors = 0

    for day in DAYS:
        day_path = os.path.join(DATA_ROOT, day)
        if not os.path.isdir(day_path):
            print(f"  [WARN] Day folder not found: {day_path}")
            continue

        files = [f for f in os.listdir(day_path) if not f.startswith(".")]
        print(f"\nProcessing {day}: {len(files)} files")

        for fname in files:
            fpath = os.path.join(day_path, fname)
            total_files += 1

            try:
                table = pq.read_table(fpath)
                df = table.to_pandas()
            except Exception as e:
                print(f"  [ERROR] {fname}: {e}")
                errors += 1
                continue

            if df.empty:
                continue

            # Decode event column
            df["event"] = df["event"].apply(decode_event)

            # Extract metadata from first row
            row0 = df.iloc[0]
            user_id  = str(row0["user_id"])
            match_id = str(row0["match_id"])
            # Strip .nakama-0 suffix for display, keep full for grouping
            match_id_clean = match_id.replace(".nakama-0", "")
            map_id   = str(row0["map_id"])

            if map_id not in MAP_CONFIG:
                print(f"  [WARN] Unknown map_id '{map_id}' in {fname}")
                continue

            cfg = MAP_CONFIG[map_id]
            human = is_human(user_id)

            # Convert coordinates
            df["px"] = None
            df["py"] = None
            for i, r in df.iterrows():
                px, py = world_to_pixel(float(r["x"]), float(r["z"]), cfg)
                df.at[i, "px"] = px
                df.at[i, "py"] = py

            # Build events list (compact format)
            events = []
            for _, r in df.iterrows():
                ev = r["event"]
                # timestamp: convert to int milliseconds
                ts_val = r["ts"]
                if hasattr(ts_val, "value"):
                    ts_ms = int(ts_val.value // 1_000_000)   # nanoseconds → ms
                elif isinstance(ts_val, (int, float)):
                    ts_ms = int(ts_val)
                else:
                    try:
                        ts_ms = int(pd.Timestamp(ts_val).value // 1_000_000)
                    except Exception:
                        ts_ms = 0

                events.append([
                    round(float(r["px"]), 1),
                    round(float(r["py"]), 1),
                    ts_ms,
                    ev
                ])

            # Sort by timestamp
            events.sort(key=lambda e: e[2])

            # Store in map_data
            if match_id_clean not in map_data[map_id]:
                map_data[map_id][match_id_clean] = {
                    "id":      match_id_clean,
                    "map":     map_id,
                    "date":    day,
                    "players": {}
                }

            map_data[map_id][match_id_clean]["players"][user_id] = {
                "is_bot":  not human,
                "events":  events
            }

            # Update match index
            if match_id_clean not in match_index:
                match_index[match_id_clean] = {
                    "id":     match_id_clean,
                    "map":    map_id,
                    "date":   day,
                    "humans": 0,
                    "bots":   0
                }
            if human:
                match_index[match_id_clean]["humans"] += 1
            else:
                match_index[match_id_clean]["bots"] += 1

    print(f"\nProcessed {total_files} files ({errors} errors)")

    # ─── Write per-map JSON ───────────────────────────────────────────────────
    for map_id, matches in map_data.items():
        out_path = os.path.join(OUTPUT_DIR, f"{map_id}.json")
        out_obj = {"map": map_id, "matches": matches}
        with open(out_path, "w", encoding="utf-8") as f:
            json.dump(out_obj, f, separators=(",", ":"))
        size_kb = os.path.getsize(out_path) / 1024
        print(f"  Written: {out_path}  ({size_kb:.1f} KB, {len(matches)} matches)")

    # ─── Write index.json ─────────────────────────────────────────────────────
    index_path = os.path.join(OUTPUT_DIR, "index.json")
    with open(index_path, "w", encoding="utf-8") as f:
        json.dump({
            "maps":    list(MAP_CONFIG.keys()),
            "days":    DAYS,
            "matches": match_index
        }, f, separators=(",", ":"))
    print(f"  Written: {index_path}  ({len(match_index)} total matches)")

    print("\nDone!")

if __name__ == "__main__":
    process_all()
