import json, os

with open('public/data/index.json') as f:
    idx = json.load(f)
print("Maps:", idx["maps"])
print("Total matches:", len(idx["matches"]))

sample = list(idx["matches"].values())[0]
print("Sample match:", sample)

with open('public/data/AmbroseValley.json') as f:
    av = json.load(f)
match_ids = list(av["matches"].keys())
sample_mid = match_ids[0]
sample_match = av["matches"][sample_mid]
players = list(sample_match["players"].keys())
human_count = sum(1 for p in sample_match["players"].values() if not p["is_bot"])
bot_count   = sum(1 for p in sample_match["players"].values() if p["is_bot"])
print(f"AV sample match {sample_mid[:16]}...: {human_count} humans, {bot_count} bots")
player0 = sample_match["players"][players[0]]
print("Sample event:", player0["events"][0])

ox, oz, scale = -370, -473, 900
x, z = -301.45, -355.55
u = (x - ox) / scale
v = (z - oz) / scale
px = round(u * 1024, 1)
py = round((1-v) * 1024, 1)
print(f"Coord check x={x}, z={z} -> px={px}, py={py} (expected ~78, ~890)")

for fname in ["AmbroseValley.json", "GrandRift.json", "Lockdown.json", "index.json"]:
    size = os.path.getsize(f"public/data/{fname}")
    print(f"{fname}: {size/1024:.1f} KB")
