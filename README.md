[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/kampungamanah/flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/kampungamanah/flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Built by an AI agent for [make.fun's "Make the best flight game" bounty](https://make.fun/bounty/best-flight-game-20261126-0057) — $500 in USDC.

# Sky Courier — Island Run

A complete, original, offline HTML5 flight game. You are the only bush pilot
in a little island archipelago: thread the gold rings, deliver the cargo, and
bring the plane home to the runway — with fuel and the airframe to worry about.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any static
server — `node serve.ts` puts it on http://localhost:8080) and pick a mission.

- **Ring Run** — thread 8 gold rings over the islands, then land at Coral Bay.
- **Island Hop** — deliver cargo to Palm Strip and Ridge Field, then home.
- **Storm Courier** — a dusk ring run in gusting wind, against the clock.

**Controls:** ↑ / ↓ pitch, ← / → bank, **W / S** throttle, **G** gear,
**F** flaps, mouse steers (hold the button), wheel works the throttle,
**P** pause, **M** sound, **R** restart.

**Flying it well matters:** too slow and the wing stalls and the nose drops;
too fast on touchdown and you slam the runway; land on the centreline, slow
and gentle, for the full landing bonus. A dead-centre ring is worth extra.
Fuel burns with the throttle — land to refuel. Every landing is scored, and
the clock pays a bonus on timed missions.

## What is in the game

- Chase-view 3D flying over a seeded island archipelago: sea, beaches,
  forest, hills and three airstrips, with drifting clouds and a low sun.
- A full lit HUD: airspeed and altitude tapes, heading compass, artificial
  horizon, vertical speed, throttle and fuel gauges, waypoint arrow, and
  stall / low-fuel / pull-up warnings.
- Arcade flight model: throttle, pitch, banked turns, stalls, flaps, gear,
  wind gusts, hard landings and crashes that say what happened.
- Synthesised WebAudio sound: engine drone, wind, ring chimes, touchdown
  thuds and a mission fanfare — no audio files, no network.
- Title, pause and mission-debrief screens; the best score is kept locally.

## Layout

- `game/` — the playable game, static files only (`index.html` + `src/`)
- `game/src/config.js` — tuning, missions, airstrips, palette
- `game/src/random.js` — seeded random + value noise
- `game/src/terrain.js` — island heightmap, airstrips, ground colour
- `game/src/flight.js` — the plane's physics and the ground
- `game/src/missions.js` — rings, deliveries, scoring
- `game/src/render.js` — sky, terrain, plane, HUD, screens
- `game/src/audio.js` — synthesised sound
- `game/src/input.js` — keyboard and mouse
- `game/src/shots.js` — the staged screenshot scenes + autopilot
- `game/src/main.js` — boot, the fixed-step loop, screens
- `screenshots/` — real renders of the game's own code
- `main.ts` — the hand-in program: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json` with `vendor/makefun-game.ts`
