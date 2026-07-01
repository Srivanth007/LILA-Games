# Insights — LILA BLACK Player Journey Visualizer

Three data-backed observations derived from 5 days of production telemetry (Feb 10–14, 2026).

---

## Insight 1: Players Almost Never Die to Other Players — They Die to Bots

### What Caught My Eye

Looking at the combat event breakdown across all 89,104 rows:

| Event | Count |
|-------|-------|
| `BotKill` (human kills a bot) | **2,415** |
| `BotKilled` (human killed by bot) | **700** |
| `Kill` (human kills human) | **3** |
| `Killed` (human killed by human) | **3** |
| `KilledByStorm` | **39** |

**Human-vs-human kills account for less than 0.4% of all combat deaths.** The overwhelming majority of lethal encounters are player-vs-bot.

### Backing Evidence

Out of 742 total combat deaths recorded, only 3 (~0.4%) came from a human opponent. Bot engagements (BotKill + BotKilled) account for 3,115 events — **over 1,000× more** than human PvP.

### What a Level Designer Should Do

This suggests that **map layout is almost entirely serving PvE encounters**, not PvP skirmishes. Hotspots created with "PvP fight zones" in mind may be wasted design budget. Instead:
- **Prioritize bot patrol routes** and engagement corridors over PvP choke points
- Design "pressure from bots" that pushes players toward each other naturally to increase PvP tension
- The kill heatmap on the tool reveals that bot kills cluster in specific grid zones (zones [1,2] and [1,1] dominate on Ambrose Valley) — those areas should be reviewed for bot difficulty tuning

**Metrics to watch:** Human-vs-human kill rate (currently ~0.4%). If map changes succeed, this should rise toward 5–10%. Track weekly.

**Actionable items:**
1. Add more human players to matches — the data shows each match averages only ~1 human player. Raising this will naturally increase PvP encounters.
2. Design extraction routes that funnel multiple players through the same bottleneck.
3. Create bot-free "safe corridors" that force human players to cross paths.

---

## Insight 2: Ambrose Valley Captures 68% of All Player Activity — Grand Rift Is Nearly Abandoned

### What Caught My Eye

Map distribution across all 89,104 events:

| Map | Events | Matches | Share |
|-----|--------|---------|-------|
| AmbroseValley | 61,013 | 566 | **68.5%** |
| Lockdown | 21,238 | 171 | 23.8% |
| GrandRift | 6,853 | 59 | **7.7%** |

Grand Rift sees less than 1/8th the activity of Ambrose Valley, despite being one of the 3 maps in rotation.

### Backing Evidence

Grand Rift has only 59 matches recorded over 5 days vs. Ambrose Valley's 566 — nearly a **10:1 ratio**. Loot pickups follow the same distribution (9,955 / 2,050 / 880 for AV / Lockdown / GR). Even the storm is nearly absent on Grand Rift — only 5 storm deaths recorded total.

### What a Level Designer Should Do

Grand Rift has a serious engagement problem. Either:
- Players are **not queuing for it** (map selection / matchmaking issue)
- Or they **disconnect early** when they land on it (first-impression / clarity issue)

Using the tool's timeline playback on Grand Rift matches reveals that sessions are shorter and more sparse. The map itself should be audited for:
- Landing zone density — are there enough immediate loot/bot encounters to hook players?
- Navigation clarity — does the map read well on first glance from the air?
- Size vs player count mismatch — with ~1 human per match average, Grand Rift may feel empty

**Metrics to watch:** Match volume per map, average session duration per map. Target: bring Grand Rift to at least 20% of Ambrose Valley's match volume.

**Actionable items:**
1. Open the heatmap on Grand Rift in the tool → check for large empty zones (low-traffic areas) that indicate underused or confusing map regions
2. Increase bot density on Grand Rift to make matches feel populated
3. Consider a temporary boost in Grand Rift's matchmaking weight to gather more data
4. Run a focused playtesting session on Grand Rift with level designers watching the timeline playback live

---

## Insight 3: Loot Is the Dominant Player Behavior — But Storm Deaths Cluster in the Map Center

### What Caught My Eye

Loot events (12,885 total) vastly outnumber all combat events combined (3,160). Players spend most of their time looting, not fighting. Yet storm deaths — rare as they are (39 total) — cluster geographically in a pattern that reveals the storm's trajectory.

On Ambrose Valley, storm deaths have a mean position of **(X=19.7, Z=−30.5)** — close to the center of the map. The coordinate range spans the full map, meaning storm deaths happen **across all zones**, but die in the middle. This suggests the storm converges toward the center as expected, but players are **not routing their extraction paths** to avoid it effectively.

### Backing Evidence

- Storm deaths: 39 total — 17 on Ambrose Valley, 17 on Lockdown, 5 on Grand Rift
- Storm death coordinates span the full map extent, ruling out "there's only one danger zone"
- Loot density (visible via heatmap) concentrates in specific areas — players over-loot and mis-time extraction

On Lockdown specifically, 17 storm deaths in 171 matches (10% of matches see a storm death) vs. Ambrose Valley's 17 in 566 (3%) — **Lockdown's storm is far deadlier relative to match count**.

### What a Level Designer Should Do

The high loot-to-combat ratio and storm clustering at map center suggest players are prioritizing loot over survival awareness. This can be intentional (tension) but should be by design.

**Metrics to watch:**
- Storm death rate per match (currently ~3% on AV, ~10% on Lockdown)
- Average time-of-death (from timeline data) — are players dying early (poor pathing) or late (storm too fast)?

**Actionable items:**
1. Use the tool's heatmap in "Death Zones" mode on Lockdown — the storm death cluster will indicate where players get caught. If it's near loot-dense areas, the storm timing relative to loot spawn may need tuning.
2. Add an audio/visual storm warning earlier to give looting players more time to react
3. Consider placing extraction points on the map's edge (opposite the storm origin) to create natural safe corridors
4. The timeline playback feature can be used to watch the exact moment storm deaths happen in a match — use this to audit if players were AFK, stuck on geometry, or simply unaware
