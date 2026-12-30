# Apex Rider — Highway Traffic Racing

A first-person 3D motorcycle traffic racing game for the browser, built with **Three.js** and vanilla ES modules (bundled by Vite). Weave through live highway traffic, chain overtakes and close passes for combo multipliers, bank cash, upgrade your bike and clear a 12-mission career.

## Features

- **Real 3D highway** — four-lane carriageway with an oncoming carriageway, textured 3D car models (sedans, coupes, wagons, hatchbacks, taxis, sports cars, SUVs, off-roaders, pickups and minivans) alongside procedural trucks and buses, roadside buildings, billboards, trees, hills, streetlights, a tunnel, dynamic sun/shadows, fog, sky dome, speed lines, camera FOV kick, lean and collision shake.
- **Arcade bike physics** — auto-cruise when you release the throttle, full-throttle acceleration with a speed-dependent curve, braking down to a rolling minimum, speed-sensitive steering with lean, road-edge clamping and a first-person handlebar/headlight view.
- **Traffic AI** — continuous same-direction and oncoming spawns with density ramping up over time, lane changes, safe-lane seeding, real 3D bounding-box collisions, and vehicle-specific speeds and dimensions.
- **Scoring & economy** — distance points, overtake / near miss / close call / close-ride bonuses with a combo multiplier (up to x5, 4 s window), floating HUD popups, run cash, and permanent wallet.
- **Three modes**
  - **Endless Ride** — free roam with milestone progress and personal bests.
  - **Career** — 12 sequential missions (distance, overtakes, near misses, top speed, score, timed challenge). Crashing or timing out fails the mission; first completion pays the reward, replays pay run cash only.
  - **Time Trial** — 60 seconds to set the best score.
- **Garage** — 6 motorcycles with distinct 3D models and stats (the starter is an imported, optimised Suzuki GSX-R 600 GLB; the other five are procedurally built), drag-to-rotate showroom, buying and bike selection, and 5-level Engine / Brakes / Handling upgrades per bike with live stat previews.
- **Menus** — animated main menu, mission select, garage, settings (volume sliders, quality presets, camera shake, touch-control mode), pause, and a detailed game-over breakdown.
- **Persistence** — money, owned bikes, selection, upgrades, missions, bests, lifetime stats and settings are saved to `localStorage` (`apex_rider_save_v1`).
- **Responsive & mobile-ready** — desktop layout plus a stacked mobile layout with large multi-touch controls (steer + gas + brake), safe-area insets, and automatic low/medium/high quality selection. Graphics quality can be forced in Settings.
- **Procedural audio** — WebAudio engine note tied to speed/throttle, plus synthesized UI and world sounds (no audio files).

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Steer left / right | `A` / `D` or `←` / `→` | ◀ / ▶ buttons |
| Full throttle | `W` or `↑` | hold **GAS** |
| Brake | `S` or `↓` | hold **BRAKE** |
| Pause / resume | `Esc` (or HUD pause button) | HUD pause button |
| Showroom rotation | drag on the garage stage | drag on the garage stage |

Bike accelerates to cruise speed automatically; touch controls appear automatically on coarse-pointer devices and can be forced to **Always** or **Off** in Settings.

## Running

Requires Node.js 20+ (tested on Node 22).

```bash
npm install        # install dependencies
npm run dev        # start Vite dev server -> http://localhost:5173
npm run build      # production build into dist/
npm run preview    # serve the production build -> http://localhost:4173
npm test           # run the end-to-end suite against the running dev server
```

The production build uses relative asset paths (`base: './'`), so `dist/` can be served from any sub-path.

## Testing

- `node tests/smoke.mjs` — quick boot + screen walk with screenshots (`tests/shots/`).
- `node tests/e2e.mjs` (or `npm test`) — full end-to-end suite in real Chrome via `playwright-core` + CDP: 257 checks covering boot, menu, missions, garage drag/buy/upgrade/select, endless/time-trial/career runs, combo scoring, close-ride rules, collisions, game over payouts, persistence, settings, reset and mobile touch/layout. Screenshots are written to `tests/shots/e2e/`.
- Both accept `APP_URL` (default `http://127.0.0.1:5173/`), e.g. `APP_URL=http://127.0.0.1:4173/ node tests/e2e.mjs` against the preview server.
- Tests look for local Chrome at `C:/Program Files/Google/Chrome/Application/chrome.exe`, falling back to Edge.

## Traffic car models

Passenger traffic uses ten optimised, self-contained glTF 2.0 models in `public/models/cars/` (one GLB per car, ~0.4–0.5 MB each, embedded textures, 4–5 draw calls per car) loaded during the boot screen. Each traffic type maps to one or more model variants (via `models` in `src/data/traffic.js`):

| Traffic type | Model variants |
| --- | --- |
| `sedan` | `sedan`, `coupe`, `wagon` |
| `hatch` | `compact` |
| `taxi` | `hatchback` (yellow) |
| `sport` | `sport` |
| `suv` | `suv`, `offroad` |
| `pickup` | `pickup` |
| `van` | `minivan` |
| `truck`, `bus` | procedural meshes (no model in the pack) |

Collision footprints (`halfW`/`halfL`) use the actual model dimensions. If a model fails to load, that type falls back to the original procedural vehicle automatically. The models are generated from the Sketchfab pack by `tools/build_car_models.mjs` (isolates each car, removes the display disc, bakes the front to −Z, centres it on the road at y = 0, merges parts per material role and downscales textures):

```bash
# expects the original pack at source-assets/models/cars/generic_passenger_car_pack.glb
node tools/build_car_models.mjs
```

### Credits

- **"Generic passenger car pack"** by [Comrade1280](https://sketchfab.com/comrade1280), licensed under [CC-BY-4.0](http://creativecommons.org/licenses/by/4.0/). Source: <https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5>. The pack was modified for this game (split per car, re-oriented, merged and re-textured at reduced resolution).

## Bikes

| Bike | Tag | Price | Top speed |
| --- | --- | --- | --- |
| Suzuki GSX-R 600 | Supersport Icon | Free | 158 km/h |
| Viper 400 | City Predator | $3,200 | 180 km/h |
| Falcon 600 | Track Weapon | $8,500 | 200 km/h |
| Blade 900RR | Superbike | $20,000 | 222 km/h |
| Phantom S1 | Hyper Naked | $42,000 | 243 km/h |
| Legend V4 | MotoGP Replica | $85,000 | 266 km/h |

Upgrade levels 1–5 per bike: **Engine** (+4% top speed, +6% acceleration per level), **Brakes** (+8% braking force), **Handling** (+5.5% steering response). Upgrade prices scale with bike tier and level.

### Starter motorcycle model

The free starter bike (`corsa150`, displayed as **Suzuki GSX-R 600**) uses a real glTF 2.0 model in `public/models/bike/2017_suzuki_gsx-r_600.glb` (16.2 MB, 285k triangles, embedded textures). It is the optimised output of `tools/build_bike_models.mjs`, which takes the original 75.8 MB Sketchfab download, strips the display stand, levels and centres the bike (front −Z, tyres on y = 0), splits the wheels into their own pivot groups for spinning/steering, drops unused tangents and UV channels, removes the expensive transmission extension, and downscales textures to 512–1024 px:

```bash
# expects the original download at source-assets/models/bikes/2017_suzuki_gsx-r_600.glb
node tools/build_bike_models.mjs
```

The model loads during the boot screen (`src/world/BikeModels.js`) and is shared by the menu attract ride, the garage showroom and the first-person cockpit (with rider arms from `src/world/RiderArms.js`). If the GLB fails to load, the starter automatically falls back to the procedural sport bike; if it arrives after a slow boot timeout, the menu/garage/run models are rebuilt in place. All other bikes remain procedural.

#### Bike model credits

- **"2017 SUZUKI GSX-R 600"** by [dragos12_](https://sketchfab.com/dragos12_), licensed under [CC-BY-4.0](http://creativecommons.org/licenses/by/4.0/). Source: <https://sketchfab.com/3d-models/2017-suzuki-gsx-r-600-213987aa811240328b97b125e35e22a2>. The model was modified for this game (stand removed, re-oriented, wheels separated, geometry trimmed and textures downscaled).

## Scoring Quick Reference

- Score: 1 pt per metre + bonuses; Cash: $0.10 per metre + bonuses.
- Every pass bumps the combo multiplier (max x5) before payout; combo expires after 4 s.

| Pass | Condition | Base cash | Base points |
| --- | --- | --- | --- |
| Overtake | Pass a same-direction vehicle | $6 | 150 |
| Near miss | Pass within 1.5 m | $10 | 250 |
| Close call | Pass within 0.55 m | $18 | 400 |
| Close ride | Ride alongside within 1.15 m at matched speed for 0.45 s (extends combo timer) | $8 | 120 |

All bonuses are multiplied by the current combo multiplier. Cash is banked when a run ends; quitting from the pause menu forfeits the current run's cash.

## Project Structure

```
index.html                 app shell + canvas / overlay layers
src/
  main.js                  bootstrap (create Game, expose window.__game)
  core/
    Game.js                state machine, physics, camera rig/shake, economy, modes, render loop
    Storage.js             save load/normalize/save (localStorage)
    Input.js               keyboard + touch input capture
    Audio.js               WebAudio engine + wind + SFX and a synth music loop
    Utils.js               formatting + math helpers
  data/
    bikes.js               bike catalog, upgrade costs and stat math
    missions.js            12 career missions
    traffic.js             vehicle specs, model variants, colors, lane definitions
  world/
    Environment.js         sky, lights, highway, scenery, tunnel, scene recycling
    Traffic.js             spawning, traffic AI, pass/near-miss/close-ride detection
    CarModels.js           GLB car model loader + shared clone factory
    VehicleFactory.js      model/procedural vehicle selection + procedural fallback meshes
    BikeFactory.js         procedural motorcycle meshes + model/procedural selector
    BikeModels.js          starter GSX-R 600 GLB loader + shared instance factory
    RiderArms.js           first-person rider arms/gloves for both bike builders
    Garage.js              showroom scene, pedestal, drag rotation
    Effects.js             speed lines + crash particle effects
    geoUtils.js            geometry helpers
  ui/
    templates.js           static HTML for every screen/HUD
    icons.js               inline SVG icon set
    UIManager.js           screen flow, HUD, garage/missions/settings bindings, popups, toasts
  styles/
    base.css / ui.css / hud.css   design tokens, menus, responsive layouts, HUD
public/
  models/cars/*.glb        optimised traffic car models (embedded textures)
  models/bike/*.glb        optimised starter Suzuki GSX-R 600 model
tools/
  build_car_models.mjs     converts the source Sketchfab pack into public/models/cars/
  build_bike_models.mjs    converts the source GSX-R 600 GLB into public/models/bike/
tests/
  smoke.mjs                quick visual smoke test
  e2e.mjs                  full Playwright e2e entry point
  e2e/lib.mjs, desktop.mjs, mobile.mjs
  shots/                   smoke + e2e screenshots
```
