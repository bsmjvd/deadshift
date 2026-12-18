# Checkpoints
1. Playable street, pistol, walker, damage, restart
2. Authored models, animated combat and sound
3. Ten waves, variants, rewards and boss
4. City art and navigation
5. Menus and persistent progression
6. Polish, performance and QA

Prototype verified in Chrome with Playwright including mouse input, kills, death and restart. Graybox art is temporary.
Combat verified with Chrome headshot, reload, switching and animated death. Blender previews and five in-game views reviewed.
Survival verified by accelerated Chrome run with unlimited precision shots (186 kills), boss volley, armor, normal combat and in-game variant review. Bulkier backs may settle slightly into the ground on death.
City assembled and reviewed with a 1,100-route navigation sample and both Chrome scenarios passing.
Menus, HUD, shop, upgrades, loadout, difficulty, rebinding and local saves added. Chrome verified menu start, locked slots, SMG purchase, death stats, restart and record persisting after reload.
Polish part 1: city ambience, music, wave and boss audio; off-screen zombie culling, single attached variant and three graphics presets. Benchmarks in PERFORMANCE.md (integrated GPU only). Settings, rebinding and persistence verified in Chrome.
Polish part 2: boss second phase (roar, three runners, charge); infected rebuilt with sculpted bodies, baked skin textures, torn clothing and lurching animation; dusk grading, height fog, dust and ash, pooled blood and impact decals; loading text. Revolver, burst rifle and LMG bring the arsenal to eight, with generic burst fire.
