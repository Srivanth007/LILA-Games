"""
analyze.py — Quick data analysis to derive insights for INSIGHTS.md
Run once to print stats. Not part of the production build.
"""
import pyarrow.parquet as pq
import pandas as pd
import os
import re
from collections import defaultdict

DATA_ROOT = os.path.join(os.path.dirname(__file__), "..", "player_data")
DAYS = ["February_10", "February_11", "February_12", "February_13", "February_14"]
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE)

def decode_event(val):
    if isinstance(val, (bytes, bytearray)):
        return val.decode("utf-8")
    return str(val)

def is_human(uid):
    return bool(UUID_RE.match(str(uid)))

# ─── Load everything ──────────────────────────────────────────────────────────
rows = []
for day in DAYS:
    path = os.path.join(DATA_ROOT, day)
    if not os.path.isdir(path): continue
    for fname in os.listdir(path):
        if fname.startswith("."): continue
        fpath = os.path.join(path, fname)
        try:
            df = pq.read_table(fpath).to_pandas()
            df["event"] = df["event"].apply(decode_event)
            df["day"] = day
            uid = str(df.iloc[0]["user_id"])
            df["is_human"] = is_human(uid)
            rows.append(df)
        except:
            pass

df = pd.concat(rows, ignore_index=True)
print(f"Total rows: {len(df):,}")

# ─── Map distribution ─────────────────────────────────────────────────────────
print("\n=== Map Distribution ===")
print(df.groupby("map_id").size().sort_values(ascending=False))

# ─── Event distribution ───────────────────────────────────────────────────────
print("\n=== Event Counts ===")
print(df.groupby("event").size().sort_values(ascending=False))

# ─── Storm deaths ─────────────────────────────────────────────────────────────
storm = df[df["event"] == "KilledByStorm"]
total_deaths = df[df["event"].isin(["Killed","BotKilled","KilledByStorm"])]
print(f"\n=== Storm Deaths ===")
print(f"Storm deaths: {len(storm):,} / Total deaths: {len(total_deaths):,} = {len(storm)/len(total_deaths)*100:.1f}%")
print("\nStorm deaths by map:")
print(storm.groupby("map_id").size())

# ─── Kill ratio humans vs bots ────────────────────────────────────────────────
print("\n=== Combat Analysis ===")
human_kills = df[(df["event"].isin(["Kill","BotKill"])) & df["is_human"]]
bot_kills   = df[(df["event"].isin(["BotKill","BotKilled"])) & ~df["is_human"]]
print(f"Human player kills: {len(df[df['event']=='Kill']):,} (vs humans)")
print(f"Human kills bots:   {len(df[df['event']=='BotKill']):,}")
print(f"Human killed by bots: {len(df[df['event']=='BotKilled']):,}")

# ─── Loot hotspots ────────────────────────────────────────────────────────────
print("\n=== Loot Analysis ===")
loot = df[df["event"] == "Loot"]
print(f"Total loot events: {len(loot):,}")
print("Loot by map:")
print(loot.groupby("map_id").size())

# Human vs bot loot
print(f"Loot by humans: {loot[loot['is_human']].shape[0]:,}")
print(f"Loot by bots: {loot[~loot['is_human']].shape[0]:,}")

# ─── Match population analysis ────────────────────────────────────────────────
print("\n=== Match Composition ===")
match_stats = df.groupby(["match_id","map_id"]).apply(lambda g: pd.Series({
    "humans": g[g["is_human"]]["user_id"].nunique(),
    "bots":   g[~g["is_human"]]["user_id"].nunique(),
})).reset_index()
print("Average humans per match by map:")
print(match_stats.groupby("map_id")["humans"].mean())
print("Average bots per match by map:")
print(match_stats.groupby("map_id")["bots"].mean())

# ─── Storm deaths spatial analysis ────────────────────────────────────────────
print("\n=== Storm Death Locations (AmbroseValley) ===")
av_storm = storm[storm["map_id"] == "AmbroseValley"]
if len(av_storm):
    print(f"  Mean X: {av_storm['x'].mean():.1f}, Mean Z: {av_storm['z'].mean():.1f}")
    print(f"  X range: [{av_storm['x'].min():.0f}, {av_storm['x'].max():.0f}]")
    print(f"  Z range: [{av_storm['z'].min():.0f}, {av_storm['z'].max():.0f}]")

# ─── Kill location clustering ─────────────────────────────────────────────────
print("\n=== Kill Hotspots (AmbroseValley) ===")
av_kills = df[(df["event"].isin(["Kill","BotKill"])) & (df["map_id"]=="AmbroseValley")]
if len(av_kills):
    # Grid the map into 4x4 zones
    ox, oz, scale = -370, -473, 900
    av_kills = av_kills.copy()
    av_kills["zone_x"] = ((av_kills["x"] - ox) / scale * 4).clip(0, 3.99).astype(int)
    av_kills["zone_z"] = ((av_kills["z"] - oz) / scale * 4).clip(0, 3.99).astype(int)
    zone_kills = av_kills.groupby(["zone_x","zone_z"]).size().sort_values(ascending=False)
    print("Top kill zones (grid 0-3 × 0-3):")
    print(zone_kills.head(8))
