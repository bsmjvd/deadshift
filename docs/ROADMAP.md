# Checkpoints
1. Playable street, pistol, walker, damage, restart
2. Authored models, animated combat and sound
3. Ten waves, variants, rewards and boss
4. City art and navigation
5. Menus and persistent progression
6. Polish, performance and QA

## Completed
All six checkpoints are done and committed. `npm test` runs the original four suites (play, settings, waves, routes) plus seven Phase-7 regressions (outcome, cover, cadence, pickups, playthrough, rewards, aim) against the dev server on port 5183.

Prototype verified in Chrome with Playwright including mouse input, kills, death and restart. Its graybox art has since been replaced by the Blender assets.
Combat verified with Chrome headshot, reload, switching and animated death. Blender previews and five in-game views reviewed.
Survival verified by accelerated Chrome run with unlimited precision shots (186 kills; director check only, not a balance proof), boss volley, armor, normal combat and in-game variant review. Bulkier backs may settle slightly into the ground on death.
City assembled and reviewed with a 1,100-route navigation sample and both Chrome scenarios passing.
Menus, HUD, shop, upgrades, loadout, difficulty, rebinding and local saves added. Chrome verified menu start, locked slots, SMG purchase, death stats, restart and record persisting after reload.
Polish part 1: city ambience, music, wave and boss audio; off-screen zombie culling, single attached variant and three graphics presets. Benchmarks in PERFORMANCE.md (integrated GPU only). Settings, rebinding and persistence verified in Chrome.
Polish part 2: boss second phase (roar, three runners, charge); infected rebuilt with sculpted bodies, baked skin textures, torn clothing and lurching animation; dusk grading, height fog, dust and ash, pooled blood and impact decals; loading text. Revolver, burst rifle and LMG bring the arsenal to eight, with generic burst fire.
Review pass: an independent review found 14 defects, all fixed. Crouch moved to C because Ctrl+W can't be blocked, and a leave-page prompt guards a run. Records merge across tabs. Sustained fire no longer pins enemies, and heavy hits stagger. Zombies roam and investigate gunfire instead of all hunting after 5 s. Rotated props collide correctly. Actors bind by identity, decals clear on restart, zombies receive shadow, and shaders are pre-warmed so the first shot doesn't stutter.

## Known issues
- Performance is measured only on an Intel integrated GPU (see PERFORMANCE.md). 60 FPS at 1080p on the GTX 1660 / RX 5600 baseline is unverified.
- Chrome and Edge pass the production release smoke; Firefox is unavailable on this machine (its `requestPointerLock` returns no promise, so the "click again" hint would never appear there).
- Saves from before the crouch change keep Ctrl for crouch. Restore defaults under Controls moves it to C.
- The Boss cash bounty was replaced by the Brute Down mark (7G); the mark stays display-only until 8C gives it a usable finish.
- The audio mix has only been checked with level meters, not by ear.
- Zombie close-ups show a jaw seam, slab ears after LOD and helmet-like hair. The bake can leave small dark spots on tight curves.
- The revolver cylinder drops straight down on reload instead of swinging out. The burst rifle's red dot has no glass.
- Wall decals sit 9 cm proud of building fronts and can look detached at grazing angles.

## Pending work
- Benchmark on baseline-class discrete GPU hardware, and test Firefox.
- Weapons 9–12 and an optional weapon wheel, toward the 8–12 target.
- More special infected and bosses.
- A dynamic day/night cycle: the fog shader bakes the sun direction and needs it as a live parameter first.
- KTX2 texture compression for the infected textures, once a KTX2 loader is wired.

## DeepSeek V4.1 Flash pass
- 00A Checkout: build passes; `npm test` four suites pass on the reference checkout (dev server needs `NODE_ENV=development` because the host env sets `NODE_ENV=production`). Blender 4.5.18 confirmed.
- 00B Baseline: `tests/capture.mjs` captures 18 fixed scenes at 1366×768 and 1920×1080 with High preset, repeatably (see `test-results/capture-baseline/manifest.json`). Baseline benchmarks saved to `test-results/bench-baseline.json` (capped 60 FPS Low/Medium/High at 20–100 zombies; integrated Intel GPU) and `test-results/bench-baseline-throughput.json` (247 FPS/20 and 205 FPS/100 uncapped Medium). Largest visual gaps: crude infected close-ups, blocky flat-color weapons, repetitive street kit and featureless horizon.
- 7A Death wins a tie: wave-10 lethal acid tie changed `[0, true, 10, 315]` → `[0, false, 9, 0]`; overlapping medkit both orders and lethal melee cannot revive; living control wins once. `tests/outcome.mjs` pass.
- 7B Cover: `wallDistance` intersects X/Z/height in the same ray parameter (descending roof entry); reference sedan shot blocked at 2.22 m roof entry with target HP unchanged, clear high shot still hits. `tests/cover.mjs` 12/12.
- 7C Aim measurement: skinned-eye instrument reproduced 58 head / 34 body / 3 miss in 95 ticks on Medium; seeded eye overlays at ticks 1/48/95. `tests/aim.mjs`.
- 7D Animated heads: bounded head sphere (0.14×scale, Head bone pose numbers) + torso cylinder; eye rays 95/95 head, 95/95 chest body, 190/190 ±0.7 m lateral miss, LOD1 20/20, reuse/lined/cover/fallbacks pass; `play.mjs` now aims a real mouse shot at the visible eye glow. `tests/aim.mjs` 11/11.
- 7E Fire rates: cadence carries fractional remainder while continuous and clears overdue on release/empty/swap/reload; AR-6 617.8, Viper 869.0, Hammer 720.0 RPM (was 600/720/600); TR-3 900 intra-burst with separate 0.2 s recovery; 30/60/120 Hz identical. `tests/cadence.mjs` 23/23.
- 7F Supplies: Ammo crates refill owned weapons only and stay untouched (no cue/message) when no owned deficit; caps, expiry, health/armor caps preserved. `tests/pickups.mjs` 28/28.
- 7G Boss mark: Boss bounty 1500→0; permanent Brute Down mark on victory results and home record from classic best-wave record; prior best=10 qualifies, repeated wins do not duplicate, death after boss kill fails. `tests/rewards.mjs` 21/21.
- 7H Economy: input-driven bot (not human play) clears all ten Survivor waves with AR-6 and K9 Pistol starters: 189 kills each, 375.18 s / $9,680 and 370.42 s / $9,460, zero forbidden state writes, real 14 s breaks; seeded runs reproducible. `tests/playthrough.mjs` pass.
- 7I Regression checkpoint: seven Phase-7 tests wired into `npm test` alongside the original four; docs updated; production preview smoke and regular first wave verified; clean recovery commit before art work.

## DS-10 pass (2026-12-19)
- Phase 0 stabilize: full suite (tsc, build, play, settings, waves, aim, audio, rewards, realistic-zombies, street-assets, hud-overlays, viewmodel-shots, tube, knife and the node sim tests) re-run on the DS-9 tree. Shop `.store` row constrained and its footer returned to panel grid flow after global `footer` rules were overlapping the cards/Return bar; overflow cleared at 960x540 through 1920x1080. Dev servers must run with `NODE_ENV=development`.
- Phase 1 gun feel: decimation weights inverted so digits survive (1,011 → 546 digit vertices; arm 1,999 tris with a 280-tri sleeve), sleeves lofted from measured forearm sections with a taper and ribbed cuff, tactical glove material/normal detail, authored thumb adduction, C-clamp support hands on handguards and the pump, elbows angled to the bottom corners, LMG support point moved clear of the carry handle. TR-3 bullpup ADS brought closer with an open sight window and an unlit, unfogged, untonemapped red reticle. Reviewed at 1280x720, 1366x768, 1500x816 and 1920x1080.
- Phase 2 tube reload: per-shell insert loop driven from the sim's shell count verified with screenshots (1 missing shell → 1 insert, empty tube → 7 inserts + pump, fire interrupt finishes the shell in hand then fires).
- Phases 3-4 UI polish (branch `ds/ui-polish`): shop gear cards and header hint no longer truncate or wrap at 960x540; purchase toast moved into the header hint slot (no overlap with columns); hover/focus restores the held weapon readout; shop states verified at 960x540 through 1920x1080. Radar uses faint gold spawn-entrance rings (red is live enemies only), dots/pips sit clear of the rim, the north marker has a dark edge, and radar/health-bar minimums were raised for 540p. Zombie capped/uncapped and HUD overlay costs recorded in `docs/PERFORMANCE.md`; `tests/bench.mjs` now keeps its uncapped frame gate on the live WebGL context. Review follow-up corrected two perf-note statements and added a reduced-motion toast timeout.
- Phase 5 knife integration (branch `ds/knife-integration`): the Wraith Karambit and a gloved right hand are built into `public/assets/weapons.glb` (knife_frame 2,454 tris, arm 1,999, 4,453 visible total; LOD1 980); the viewmodel swaps the knife in when V is drawn and plays procedural slash, stab and a 2.2 s inspect flourish from the sim clocks. The nine recorded knife clips are wired to draw, slash, stab, stabhit and spin; `tests/audio.mjs` now expects 59 takes and asserts them, and `tests/knife-view.mjs` covers the viewmodel and screenshots at 1500x816. HUD gains a V knife slot with an original karambit silhouette, the readout shows Wraith Karambit, Controls already rebind Knife/Inspect, and Credits list the new CC0 authors. `package.json`'s test script now also runs the overlay, viewmodel-shot, knife-view, tube and knife tests. Review follow-up fixed the duplicate scroll-wheel handlers (one notch now moves one slot, including to the knife) and the inspect-end reverse spin whip, and updated the inventory prose.
