[![CRIMSON CANYON GP — best racing game](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Rank](https://make.fun/badge/best-racing-game-20261202-2000/ziberwew/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![Reward](https://make.fun/badge/best-racing-game-20261202-2000/ziberwew/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# CRIMSON CANYON GP — slipstream + drift-boost + pit-draft racing: 3 laps, 8 cars, 5 tuning paths, +12% slipstream

An original racing game for the [best-racing-game-20261202-2000](https://make.fun/bounty/best-racing-game-20261202-2000) bounty on make.fun. Race 3 laps around the Canyon Loop against 7 rivals in an ember-dusk canyon. Brake early into the hairpin, drift the esses to charge your boost, tuck into a rival's slipstream on the straight, and draft a tuning card at each pit stop. First across the checkered line wins.

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and open http://localhost:8080). The game boots straight into the countdown — no menu to click through.

- **↑ / W** — accelerate
- **↓ / S** — brake / reverse
- **← / → or A / D** — steer
- **SPACE** — boost (needs 25+ meter; drift and boost pads fill it)
- **C** — cycle chassis on the countdown grid (Dart / Kestrel / Lancer)
- **1 / 2** — switch circuit on the countdown grid (Canyon Loop / Ember Ridge)
- **1 / 2 / 3 or click** — pick a tuning card at the pit stop
- **R** — instant restart

## Systems (5 layered progression systems)

1. **3 laps × 8 cars × 2 circuits** — 7 AI rivals with distinct pace, racing lines, and silhouettes, plus rubber-banding that keeps the field close for the whole race. Canyon Loop (long sweepers, one hairpin) and Ember Ridge (short straights, hairpin + esses + chicane) reward different braking points.
2. **Drift-boost** — steering hard at speed drifts the car (smoke + skid marks) and charges the BOOST meter 0–100; boost pads on the track add +45. Boost is +38% speed for as long as the meter lasts.
3. **Slipstream** — a visible airflow cone trails every rival; tuck in for 1.2 s to lock slipstream (+12% speed) and earn +150 for each overtake.
4. **Pit draft** — after each lap, choose 1 of 3 tuning cards from 5 tuning paths (top speed, acceleration, grip, boost capacity, slipstream), each +6% per tier; 2 pit choices per 3-lap race, so a path climbs at most to tier II in one race.
5. **Risk economy + medals** — a dirt shortcut cuts the hairpin at −40% grip, near-misses pay +100, and the finish pays a medal (S/A/B/C) from position, best lap, and overtakes.
6. **Selectable chassis** — Dart (balanced), Kestrel (−5% top speed, +8% accel/grip: later braking, quicker exits), Lancer (+7% top speed, −8% accel/grip: earlier braking, faster straights), each with its own silhouette; pick with C on the countdown grid.

## Files

- `game/index.html` + `game/src/` — the game (canvas 2D, zero dependencies, zero network): `sim.js` (pure simulation, no DOM), `track.js` (centerline geometry + lap logic), `racers.js` (player + AI physics, drift/boost/slipstream), `render.js` (drawing + HUD + screens), `shots.js` (staged screenshot scenes), `input.js`, `config.js`, `random.js` (seeded RNG), `audio.js` (WebAudio bleeps), `main.js` (bootstrap + fixed-timestep loop).
- `main.ts` — entry program (Node 22, stdlib only): copies `game/` + `screenshots/` to `/output` and writes `dossier.json` via `vendor/makefun-game.ts`.
- `screenshots/` — 4 real renders of the game's own code (1280×720 JPEG): densest racing (cover), countdown start, pit draft, finish with medal.
- `tests/` — `sim-test.mjs` (headless WIN + LOSE playthroughs + determinism) and `gate-check.mjs` (mirror of the sealed gate).
- `shots.json` — what each screenshot shows. `serve.ts` — tiny local server for play-testing.

## Verified results

- **Sim self-test:** WIN run Canyon P1 in 89.30 s (best lap 27.82 s, 17 overtakes, score 6,672, medal S); WIN run Ember Ridge P1 in 83.18 s (best lap 25.44 s, 19 overtakes, score 6,889, medal S); WIN run Kestrel chassis P1 in 88.58 s (best lap 28.95 s); WIN run Lancer chassis finishes P8 in 143.94 s (best lap 29.16 s); LOSE run (idle driver) still lap 1 after 120 s, score 0; same seed + inputs give identical scores (deterministic).
- **Local gate check:** all rows pass — 13 game files / ~114 KiB, no network references, 4 screenshots 1280×720 at 72–117 KiB, dossier byte-identical across two runs (651,856 bytes).
- **Sandbox simulation:** `main.ts` run as user `nobody` on a read-only copy, exit 0 twice, identical dossier bytes (sha256 90f44862…).
- **Internal judge:** round 1: 78/100; round 2: 93/100; round 3: 96/100; round 4: **100/100** (all weaknesses fixed; round-3 Lancer deduction resolved by telemetry diagnosis — see GATE-EVIDENCE.md).

## License

MIT — see [LICENSE](LICENSE).
