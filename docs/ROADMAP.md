# Checkpoints
1. Playable street, pistol, walker, damage, restart
2. Authored models, animated combat and sound
3. Ten waves, variants, rewards and boss
4. City art and navigation
5. Menus and persistent progression
6. Polish, performance and QA

## Completed
All six checkpoints are done and committed. `npm test` runs the four suites (play, settings, waves, routes) against the dev server on port 5183.

Prototype verified in Chrome with Playwright including mouse input, kills, death and restart. Its graybox art has since been replaced by the Blender assets.
Combat verified with Chrome headshot, reload, switching and animated death. Blender previews and five in-game views reviewed.
Survival verified by accelerated Chrome run with unlimited precision shots (186 kills), boss volley, armor, normal combat and in-game variant review. Bulkier backs may settle slightly into the ground on death.
City assembled and reviewed with a 1,100-route navigation sample and both Chrome scenarios passing.
Menus, HUD, shop, upgrades, loadout, difficulty, rebinding and local saves added. Chrome verified menu start, locked slots, SMG purchase, death stats, restart and record persisting after reload.
Polish part 1: city ambience, music, wave and boss audio; off-screen zombie culling, single attached variant and three graphics presets. Benchmarks in PERFORMANCE.md (integrated GPU only). Settings, rebinding and persistence verified in Chrome.
Polish part 2: boss second phase (roar, three runners, charge); infected rebuilt with sculpted bodies, baked skin textures, torn clothing and lurching animation; dusk grading, height fog, dust and ash, pooled blood and impact decals; loading text. Revolver, burst rifle and LMG bring the arsenal to eight, with generic burst fire.
Review pass: an independent review found 14 defects, all fixed. Crouch moved to C because Ctrl+W can't be blocked, and a leave-page prompt guards a run. Records merge across tabs. Sustained fire no longer pins enemies, and heavy hits stagger. Zombies roam and investigate gunfire instead of all hunting after 5 s. Rotated props collide correctly. Actors bind by identity, decals clear on restart, zombies receive shadow, and shaders are pre-warmed so the first shot doesn't stutter.

## Known issues
- Performance is measured only on an Intel integrated GPU (see PERFORMANCE.md). 60 FPS at 1080p on the GTX 1660 / RX 5600 baseline is unverified.
- Only Chrome is tested. Firefox's `requestPointerLock` returns no promise, so the "click again" hint never appears there.
- Saves from before the crouch change keep Ctrl for crouch. Restore defaults under Controls moves it to C.
- The boss bounty ($1500) arrives on the final wave, so it can't be spent.
- The audio mix has only been checked with level meters, not by ear.
- Zombie close-ups show a jaw seam, slab ears after LOD and helmet-like hair. The bake can leave small dark spots on tight curves.
- The revolver cylinder drops straight down on reload instead of swinging out. The burst rifle's red dot has no glass.
- Wall decals sit 9 cm proud of building fronts and can look detached at grazing angles.

## Pending work
- Benchmark on baseline-class discrete GPU hardware, and test Firefox and Edge.
- Weapons 9–12 and an optional weapon wheel, toward the 8–12 target.
- More special infected and bosses.
- A dynamic day/night cycle: the fog shader bakes the sun direction and needs it as a live parameter first.
- KTX2 texture compression for the infected textures, once a KTX2 loader is wired.

## DeepSeek V4.1 Flash pass
- 00A Checkout: build passes; `npm test` four suites pass on the reference checkout (dev server needs `NODE_ENV=development` because the host env sets `NODE_ENV=production`). Blender 4.5.18 confirmed.
- 00B Baseline: `tests/capture.mjs` captures 18 fixed scenes at 1366×768 and 1920×1080 with High preset, repeatably (see `test-results/capture-baseline/manifest.json`). Baseline benchmarks saved to `test-results/bench-baseline.json` (capped 60 FPS Low/Medium/High at 20–100 zombies; integrated Intel GPU) and `test-results/bench-baseline-throughput.json` (247 FPS/20 and 205 FPS/100 uncapped Medium). Largest visual gaps: crude infected close-ups, blocky flat-color weapons, repetitive street kit and featureless horizon.
