# Deadshift: Handoff Plan (2026-12-19)

For: the next orchestrating agent (DeepSeek 4.1 Flash, max effort), from the previous Claude session, which ran out of token budget.
Repo: `C:\Users\BasimJaveed\orca\workspaces\zom-project\seanettle`, branch `zombie-city-survival-fps`.
Product brief: `ZOMBIE_PROMPT.md` (the rules for assets, budgets, licences and testing). Read sections 6, 11, 14 and 16 before touching anything.

---

## 1. Where we left off (read first)

- The last commit is this one, "DS-9 WIP: realistic assets...". It snapshots the tree. All the work below is in it, including features that were **stopped mid-way**.
- The previous checkpoint is `ee3bdac` (Quaternius cartoon assets plus recorded sounds). Roll back to it if this work goes wrong.
- At the commit, these tests were PASSING: tsc, vite build, play, settings, rewards, waves, aim, audio, cover (12/12), pickups (28/28), playthrough (bot wins all 10 waves with both starters), realistic-zombies, hud-overlays, tube (6/6) and knife (8/8).
- `tests/viewmodel-shots.mjs` was NOT re-run after the last edits, and `tests/street-assets.mjs` and the `cadence`/`outcome` tests weren't run on the final state either. Run them first.
- The user stopped all work to re-plan, so **nothing is in progress now**. Every item in section 3 is either finished but not yet approved by the user, or partial.

## 2. What is DONE (verified by tests and screenshots)

| Feature | Key files | Notes |
|---|---|---|
| Realistic zombies (5 types, MakeHuman CC0 body, retargeted CC0 UAL1/UAL2 and CMU mocap; deaths that crumple onto the ground) | `tools/blender/realistic_infected.py`, `tools/realistic-sources.json`, `public/assets/infected.glb`, `src/sim/enemy.ts`, `src/sim/hitboxes.ts` | Head hit radius is now 0.105–0.125, so headshots are harder. The perf 1% low fell from 59.2 to 50.6 FPS at 50 zombies. The uncapped bench was never written up in `docs/PERFORMANCE.md`. |
| Realistic guns: Poly Haven CC0 pistol and sniper, 6 modelled in bpy (shotgun, rifle, smg, revolver, bullpup, lmg) | `tools/blender/weapons.py`, `guns.py`, `gunkit.py`, `public/assets/weapons.glb` (4 MB, WebP) | The six modelled guns look like solid game assets but are less photoreal than the two Poly Haven guns. |
| First-person arms from MakeHuman CC0 plus per-weapon reload motions | `tools/blender/arms.py`, `src/render/viewmodel.ts`, `src/render/motions.ts` | **The user rejected how the hands look**; see section 3, item A. |
| Recorded CC0 audio (8 guns, zombies, walk/run footsteps, foley) | `tools/audio.mjs`, `public/assets/audio/`, `src/audio/synth/audio.ts` | Falls back to synth for any cue that fails. |
| Loadout cards render real gun thumbnails | `src/render/thumbs.ts`, `src/ui/menus.ts` | |
| Scroll wheel switches guns (it now also cycles to the knife) | `src/main.ts` | |
| Auto reload when the magazine empties | `src/sim/game.ts` (`step`) | |
| Aim assist Off/Low/Medium/High (bullet magnetism; Settings; default Off) | `src/sim/game.ts` `aimed()`, `progression.ts` `assist`, `menus.ts` | |
| Street props, vehicles, asphalt (Quaternius / Poly Haven) | earlier commits | |

Every downloaded asset is listed with its licence in `docs/ASSET_INVENTORY.md`. Credits are in `src/ui/menus.ts`.

## 3. What was IN PROGRESS when stopped (finish these)

A. **Hands and fingers rebuild (highest priority; the user called them "very bad, fingers are sloppy").** Status: NOT started in Blender (no gloves yet). What the user saw:
   - Lumpy, decimated fingers hang under the grip instead of wrapping it, and the thumb sticks out sideways.
   - On the shotgun at 1500x816: a huge "sock" left sleeve, the support hand off the pump, the right hand floating off the grip, and a stray skin blob under the receiver.
   - On long guns at hip, the support hand is only half on the handguard.

   Fix spec:
   - Keep the hands at about 1.2–1.8k tris each. Protect the fingers during decimation; cut the sleeve and forearm instead.
   - Put the hands in **tactical gloves** (inflate the hand mesh, knuckle pads in the normal map).
   - Pose them with **authored per-finger grip poses**, not curl-until-contact: pistol grip, C-clamp on the handguard, pump grip, cupped support hand for two-handed pistol use.
   - Use proper tapered sleeves.
   - Test at 1280x720, 1366x768, **1500x816 (the user's window)** and 1920x1080.

   Files: `tools/blender/arms.py`, `weapons.py`, `src/render/viewmodel.ts`.

B. **ADS sights.** The bullpup ("TR-3 Burst", slot 7) holo sight glass renders OPAQUE BLACK, and the sight is small and far while the receiver fills the screen.
   - Make the glass transparent, with an emissive reticle that fog and tonemapping don't affect.
   - Bring the sight closer to the eye.
   - Check all 8 guns' ADS at several aspect ratios.

C. **Shotgun tube reload (sim done, animation not done).**
   - The sim and `tests/tube.mjs` already pass: per-shell loading, a pump only when the tube was empty, fire interrupts and keeps the shells already loaded.
   - Remaining: drive the viewmodel's shell-insert loop from the sim's shell count, so 1 missing shell plays 1 insert. Then verify with screenshots.

D. **Melee knife "Wraith Karambit" (sim and input done, model and animation not done).**
   - Done: V equips it, left click slashes, right click stabs, F inspects, and scroll includes it. `tests/knife.mjs` passes.
   - Remaining: an ORIGINAL bpy model evoking Valorant's Reaver Karambit (hooked blade, finger ring, gunmetal, violet-blue emissive edge). Never copy Riot's design, texture or name.
   - Remaining: the viewmodel slash/stab/inspect animation (about a 2.2 s spin; guns get about a 1.8 s inspect), a hotbar icon, CC0 knife sounds through `tools/audio.mjs`, and making the V/F actions rebindable in Controls.

E. **Shop redesign, Valorant-style buy menu (partial, needs visual review).**
   - New files: `src/ui/shop.ts` and `src/ui/shop.css`, wired into `menus.ts`. The agent was removing the old shop CSS from `style.css` when stopped.
   - Spec: full-screen dim/blur panel; a cash bar; weapon category columns (Sidearms, SMGs, Shotguns, Rifles, Snipers, Heavy) with real gun thumbnails; owned/equipped/affordable/too-expensive card states; a Gear column (armor, health, refill, damage upgrade pips); a hover stats panel. Prices are unchanged.
   - Check it at 960x540 up to 1920x1080 and take screenshots.

F. **Enemy health bars and minimap (mostly done, needs visual review).**
   - In place: `src/ui/overlays.ts` (one 2D canvas: bars plus a rotating radar), Settings toggles, and `tests/hud-overlays.mjs` (passes).
   - Remaining: a screenshot review, a boss bar check, and a perf check with 50 zombies.

## 4. Plan after that (in order)

1. **Phase 0: Stabilize (30–45 min).** Run the full suite (`package.json` "test" plus street-assets, viewmodel-shots, cadence, outcome). Visually check the shop and the overlays. Fix or revert any half-edit. Commit.
2. **Phase 1: Gun feel.** Items A and B. The user must approve close-ups at 1500x816. Commit.
3. **Phase 2: Shotgun reload animation.** Item C. Commit.
4. **Phase 3: Shop polish.** Item E. Commit.
5. **Phase 4: Overlays polish and perf.** Item F, plus write the zombie perf numbers into `docs/PERFORMANCE.md`. Commit.
6. **Phase 5: Knife model, animation, sounds and inspect.** Item D. Commit.
7. **Later, if the user asks:** decide headshot difficulty with the user (the head radius is one line in `src/sim/enemy.ts`), more death variants, real hair and faces on the zombies, and making the modelled guns more photoreal.

Show the user screenshots at THEIR resolution (1500x816) after every phase. They review visually and are direct about what looks bad.

## 5. How to run things (Windows, PowerShell)

- **`npm` is broken here** (EPERM from a bad nvm path). Call node directly:
  - `node node_modules/typescript/bin/tsc --noEmit`
  - `node node_modules/vite/bin/vite.js build`
  - Tests: `node tests/<name>.mjs` or `node --import tsx tests/<name>.mjs`. See `package.json` "test" for which tests need tsx.
- **Browser tests need a dev server on :5183.** Start one with `node node_modules/vite/bin/vite.js --port 5183 --strictPort --bypass-lock`. The `--bypass-lock` is needed because the user's own dev server runs on **:5173**. Never kill that one.
  - To keep parallel work from reloading the page mid-test, run screenshot tests on a second server with the file watcher off (port 5184). `tests/viewmodel-shots.mjs` honours `BASE_URL`.
- **Assets:** `node tools/assets.mjs <bundle>` (bundles: weapons, infected, supplies, vehicles, city, props). It runs headless Blender 4.5 (`--factory-startup`), then gltf-transform. Sources are pinned by url and sha256 in `tools/quaternius-sources.json` and `tools/realistic-sources.json`. `NO_PREVIEW=1` skips the turntables.
- **Audio:** `node tools/audio.mjs`. Every source is a pinned CC0 Freesound file.
- **Debug hook in the browser:** `debugGame()`. Useful fields: `director.next=1e9` holds spawns, `owned`, `guns`, `enemies`, `audio`.
- Downloads are untrusted. Keep them under `.cache/`, import them only with Blender's importers, and never execute anything from inside them.
- Licences: CC0 preferred; CC-BY only with recorded attribution. Never use Mixamo, ripped game assets or NC licences. Record every asset in `docs/ASSET_INVENTORY.md` (`tools/inventory.mjs` keeps the hand-written Audio section) and in the Credits.

## 6. Orchestration: a swarm with one reviewer

Use one orchestrator (you) plus **parallel worker agents** plus **one reviewer agent**.

**Rules learned the hard way:**
- **Give each worker its own git worktree** (`git worktree add .cache/wt-<task> -b ds/<task>`) and its own dev-server port (5184, 5185, ...). Last session, three agents sharing one tree kept breaking each other's dev server and page reloads.
- Merge the worker branches back in the orchestrator, one at a time, and re-run the full suite after each merge.
- **Split by file ownership**, so parallel workers don't edit the same file:
  - Worker 1, gun feel (A+B+C): `tools/blender/arms.py`, `weapons.py`, `guns.py`, `src/render/viewmodel.ts`, `motions.ts`, `weapons.glb`.
  - Worker 2, UI (E+F): `src/ui/shop.ts`, `shop.css`, `overlays.ts`, `menus.ts`, `style.css`, `hud.ts`, `hud.css`.
  - Worker 3, knife (D): starts AFTER worker 1 merges, because it shares the viewmodel and weapons.glb. Until then, only the knife sounds (`tools/audio.mjs`) and the knife bpy model in a new `tools/blender/knife.py`.
  - Shared files (`src/main.ts`, `src/sim/game.ts`, `src/sim/progression.ts`, `docs/ASSET_INVENTORY.md`, `package.json`): only small edits, merged by the orchestrator.
- **Reviewer agent:** runs after each worker finishes, before the merge. It reads the diff, runs the tests, and LOOKS at the screenshots at 1500x816 and 1920x1080. It rejects anything with mangled hands, misaligned sights, overlapping UI, console errors, a new test failure, an unlicensed asset or an FPS regression. It sends findings back to the worker; repeat until approved. The reviewer only advises and never edits.
- Every worker must visually check its own output (screenshots or Blender renders, opened and actually looked at) before reporting, and report actual test output, not claims.
- Commit after each approved phase with a message like `DS-10 <what>`. Never push without asking the user.

**Skills to use** (if your harness has them; `docs/SKILLS.md` lists what's installed):
- Orchestration: `subagent-driven-development`, `dispatching-parallel-agents`, `using-git-worktrees`, `executing-plans`, `finishing-a-development-branch`.
- Quality: `verification-before-completion` (evidence before claims), `requesting-code-review` and `receiving-code-review` (the reviewer loop), `systematic-debugging` (when a test fails), `test-driven-development` (sim logic such as reload and melee).
- Domain: the Blender skills (blender-core, character rigging and animation, glTF export) for bpy work; Playwright for browser checks; `ui-ux-pro-max` for the shop and HUD layout.
- Output style: the user prefers short, action-first replies, numbered steps, screenshots, and plain time estimates.

## 7. User preferences

- Wants a realistic look (rejected the cartoony Quaternius zombies). Wants Valorant-like UX (buy menu, karambit, inspect).
- Window is about 1500x816. Judges by playing and screenshots. Raise problems directly.
- Untracked files that are the user's own: `ZOMBIE_PROMPT.md`, `.commandcode/`, `docs/superpowers/`. There's also a stray empty file named `$null`; ask before deleting it.
