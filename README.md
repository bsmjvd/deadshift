# Deadshift

**A browser-based 3D zombie survival FPS. No install, no download — open the link and play.**

### ▶ [Play Deadshift in your browser](https://deadshift-5s0.pages.dev/)

Survive dusk in a cordoned-off city. Keep open lines of retreat, aim for heads, and spend kill bounties during short breaks between waves. Ten waves end in a boss fight.

| ![Infected close-ups](docs/asset-previews/infected-closeups.png) | ![The Boss](docs/asset-previews/Boss.png) | ![AR-6 Carbine](docs/asset-previews/rifle.png) |
|---|---|---|

## Features

- **10 waves, one boss** — Walkers, Runners, Tanks, acid-spitting Spitters, and a wave-10 Boss that roars, summons Runners and charges below half health
- **8 weapons** — pistol, pump shotgun, carbine, SMG, scoped marksman, .44 revolver, burst rifle and LMG, each with its own damage, fire rate, reload and headshot multiplier; new starters unlock as you survive deeper waves
- **Shop between waves** — armor, health, ammo, weapons and damage upgrades bought with kill bounties; run upgrades reset on death, unlocks and records persist on your device
- **3 difficulties** — Recruit, Survivor, Nightmare
- **Runs almost anywhere** — pure browser game (Three.js / WebGL 2), Low/Medium/High graphics presets, designed for a smooth 60 FPS and measured on integrated graphics (see [docs/PERFORMANCE.md](docs/PERFORMANCE.md))
- **Rebindable controls**, local saves, no account, no backend

## Controls

| Action | Key |
|---|---|
| Move / look | WASD / mouse |
| Sprint / jump / crouch | Shift / Space / C |
| Fire / aim | Left click / right click |
| Reload | R |
| Select weapon | 1–8 |
| Shop (between waves) | E |
| Pause | Esc |

Every key except Esc can be rebound under Controls.

## Run locally

Requires Node 22.

```sh
npm ci
npm run dev
```

```sh
npm test        # node + browser regression suites
npm run build   # type-check + production build
```

## How it's built

- [Three.js](https://threejs.org/) r187 (WebGL 2) rendering, TypeScript, Vite
- A fixed 60 Hz simulation (`src/sim`) kept independent of mesh LOD, so hit tests stay honest at any graphics preset
- Custom ACES tone mapping, height fog and dusk grading; off-screen zombie culling and actor pooling for frame budget
- Regression tests include an input-driven bot that clears all ten waves through real control paths
- Design, architecture and performance notes live in [docs/](docs/)

Built in public with AI assistance — follow the builds on [Instagram](https://www.instagram.com/aden.builds.ai), [YouTube](https://www.youtube.com/@Aden_builds_ai) and [X](https://x.com/adenbuildsai).

## Asset credits

City and supplies models are original. Props and vehicles include [Quaternius](https://quaternius.com/) models adapted in Blender. Infected bodies are built from CC0 [MakeHuman](http://www.makehumancommunity.org/) assets with retargeted CC0 and CMU motion. Two weapons come from [Poly Haven](https://polyhaven.com/) (CC0); the rest were modeled in Blender. Full inventory: [docs/ASSET_INVENTORY.md](docs/ASSET_INVENTORY.md).

## License

[MIT](LICENSE)
