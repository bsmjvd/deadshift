# Performance

## Hardware measured

| Part | Measured machine |
| --- | --- |
| Device | Lenovo 21SX008FIG laptop, 1920x1200 60 Hz panel |
| CPU | Intel Core Ultra 7 255H, 16 cores, 16 threads |
| GPU | Intel Graphics, integrated (PCI device 0x7DD1, driver 32.0.101.8991). WebGL reports `ANGLE (Intel, Intel(R) Graphics (0x00007DD1) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| RAM | 16 GB DDR5-5600, 14.9 GiB visible to Windows (the GPU shares it) |
| OS | Windows 11 Pro 10.0.26200, Balanced power plan |
| Browser | Chrome 158.0.8127.108 (Playwright `channel:'chrome'`, headless) |

This is **not** the GTX 1660 / RX 5600 baseline from the brief. The integrated GPU shares memory bandwidth and the power budget with the CPU. None of these numbers are baseline results. Nothing here shows whether the baseline target (60 FPS at 1080p) is met on baseline hardware.

Power state mattered. The main tables were measured on AC power. Earlier sweeps ran on battery. Below about 26 % charge the machine slowed by about 2.3x, and below 20 % Chrome's Energy Saver capped requestAnimationFrame at 30 Hz. Those runs are summarised separately below.

## Method

`tests/bench.mjs` drives real Chrome through Playwright at a 1920x1080 viewport with device pixel ratio 1.

1. A fresh browser context (empty HTTP cache) stores the preset (`profile.quality` 0/1/2) in localStorage, then loads the page. **Load time** runs from navigation start to the end of the first `view.draw` of the menu.
2. The harness clicks Loadout, then Start, and waits for pointer lock.
3. It wraps `Game.prototype.step`, `view.draw` and `renderer.render` through the dev-only `debugGame()`/`view` window hooks. **CPU ms** is JS time in the frame's sim steps plus `view.draw`, which includes three.js render submission. **Sim ms** is the sim part alone. **GPU ms** is an `EXT_disjoint_timer_query_webgl2` TIME_ELAPSED query around `renderer.render`. That extension is available on this machine. Disjoint samples and impossible values (≥ 1 s) are discarded. **Draw calls** and **triangles** come from `renderer.info.render`. **JS heap** is `performance.memory.usedJSHeapSize` at the end of the window (`--enable-precise-memory-info`). JS heap is not GPU memory.
4. Scenario. The player stands at the spawn point (0, 6) with pitch 0. The camera turns one full circle per 10 s window, so every direction is sampled. N zombies spawn at the 13 Director entry points in a Walker/Runner/Tank/Spitter mix of 4:2:1:1 with no boss. All are alerted, and Director spawning is paused. A zombie that gets within 3 m is moved back to an entry point, so all N keep chasing. Health is topped up every frame. Each N gets a 2 s warm-up, then a 10 s measurement window.
5. **Avg FPS** is frames divided by window time. **1% low** is 1000 divided by the mean of the slowest 1 % of frame intervals. Percentiles are frame intervals between rAF callbacks.

Two modes:

* **Capped**: the default. Normal vsync'd rAF, which is what a player sees. On this display FPS cannot exceed 60. The integrated GPU also clocks down when lightly loaded, so capped GPU ms can *rise* when work falls (DVFS). Use capped GPU ms only as a rough guide.
* **Uncapped** (`uncapped=1`): rAF is replaced with a MessageChannel loop. A WebGL fence keeps at most two frames queued, like a swap chain. FPS then shows throughput, max(CPU, GPU), and the GPU runs at full clock.

Both builds come from git snapshots, so another agent's concurrent edits are excluded. "Before" is HEAD `a3de288`. "After" is the same tree plus `src/render/{models,view,city}.ts` and `src/main.ts` from this change. Both are built with `NODE_ENV=development vite build --mode development`. That output is minified, but the dev-only debug hooks stay in. Both are served by `vite preview`. For each preset, the runs were interleaved in this order: before capped, after capped, after uncapped, before uncapped. To reproduce:

```
git archive HEAD -o .cache/bench/head.zip   # extract to .cache/bench/before
$env:NODE_ENV='development'; node node_modules/vite/bin/vite.js build .cache/bench/before --mode development --outDir .cache/bench/before/dist
node node_modules/vite/bin/vite.js preview .cache/bench/before --outDir .cache/bench/before/dist --port 5191
node tests/bench.mjs http://localhost:5191 [presets=0,1,2] [counts=20,30,50,75,100,150,200] [seconds=10] [uncapped=1] [loads=5] [out=name]
```

With no URL, the harness targets the dev server on port 5183. `out=name` writes `test-results/bench-name.json`.

## Results (AC power, before → after)

Render buffers are 1190x669 (Low), 1632x918 (Medium) and 1920x1080 (High).

### Uncapped throughput

| Preset | Zombies | Avg FPS | 1% low | p50 ms | p95 ms | p99 ms | CPU ms | Sim ms | GPU ms | Draw calls | Triangles (k) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Low | 20 | 296 → 386 | 124 → 135 | 3.0 → 2.2 | 6.1 → 5.4 | 7.1 → 6.5 | 0.79 → 0.35 | 0.02 → 0.02 | 2.59 → 2.02 | 88 → 60 | 724 → 680 |
| Low | 30 | 259 → 357 | 110 → 122 | 3.5 → 2.4 | 6.6 → 5.6 | 8.0 → 7.1 | 1.27 → 0.51 | 0.02 → 0.02 | 3.10 → 2.21 | 111 → 69 | 750 → 687 |
| Low | 50 | 200 → 323 | 98 → 121 | 4.8 → 2.7 | 7.7 → 5.8 | 9.2 → 7.3 | 2.36 → 0.60 | 0.05 → 0.03 | 4.03 → 2.51 | 156 → 86 | 805 → 697 |
| Low | 75 | 197 → 320 | 100 → 122 | 4.9 → 2.8 | 7.3 → 5.9 | 8.9 → 7.2 | 2.77 → 0.73 | 0.05 → 0.03 | 4.12 → 2.55 | 214 → 108 | 873 → 715 |
| Low | 100 | 162 → 290 | 74 → 106 | 5.8 → 3.1 | 9.7 → 6.3 | 12.1 → 8.1 | 4.01 → 0.97 | 0.09 → 0.05 | 4.89 → 2.76 | 270 → 128 | 942 → 732 |
| Low | 150 | 116 → 250 | 65 → 95 | 8.3 → 3.7 | 12.3 → 7.0 | 14.4 → 8.5 | 6.85 → 1.46 | 0.24 → 0.08 | 6.72 → 3.19 | 385 → 171 | 1083 → 765 |
| Low | 200 | 108 → 227 | 58 → 102 | 9.1 → 4.2 | 12.4 → 7.3 | 15.5 → 8.7 | 8.20 → 1.91 | 0.27 → 0.11 | 7.10 → 3.50 | 502 → 216 | 1234 → 798 |
| Medium | 20 | 187 → 235 | 89 → 100 | 5.2 → 3.9 | 8.0 → 7.0 | 9.8 → 8.1 | 1.54 → 0.51 | 0.05 → 0.04 | 4.33 → 3.31 | 88 → 59 | 725 → 683 |
| Medium | 30 | 199 → 233 | 88 → 110 | 4.7 → 4.0 | 7.5 → 6.7 | 9.7 → 7.9 | 2.23 → 0.57 | 0.05 → 0.03 | 4.02 → 3.40 | 111 → 69 | 750 → 695 |
| Medium | 50 | 179 → 226 | 92 → 108 | 5.4 → 4.1 | 7.8 → 6.9 | 9.8 → 7.9 | 3.03 → 0.70 | 0.08 → 0.04 | 4.54 → 3.52 | 156 → 85 | 803 → 705 |
| Medium | 75 | 159 → 211 | 90 → 105 | 6.0 → 4.5 | 9.1 → 7.3 | 10.6 → 8.3 | 3.75 → 0.95 | 0.09 → 0.07 | 5.14 → 3.80 | 214 → 108 | 872 → 728 |
| Medium | 100 | 121 → 182 | 65 → 83 | 7.8 → 5.2 | 12.5 → 9.0 | 14.3 → 11.2 | 5.54 → 1.43 | 0.16 → 0.10 | 6.54 → 4.29 | 271 → 129 | 941 → 755 |
| Medium | 150 | 100 → 171 | 35 → 80 | 9.2 → 5.5 | 15.9 → 9.8 | 25.3 → 11.4 | 7.98 → 1.95 | 0.27 → 0.15 | 7.33 → 4.58 | 386 → 173 | 1086 → 796 |
| Medium | 200 | 95 → 151 | 47 → 72 | 10.0 → 6.3 | 16.2 → 10.6 | 20.3 → 12.2 | 9.27 → 2.69 | 0.34 → 0.21 | 8.05 → 5.15 | 499 → 214 | 1236 → 834 |
| High | 20 | 205 → 206 | 116 → 92 | 4.7 → 4.5 | 6.7 → 7.0 | 7.4 → 8.4 | 0.76 → 0.47 | 0.03 → 0.04 | 4.26 → 4.11 | 88 → 60 | 725 → 691 |
| High | 30 | 197 → 195 | 118 → 98 | 4.9 → 4.8 | 6.8 → 7.8 | 7.6 → 9.3 | 1.01 → 0.70 | 0.03 → 0.04 | 4.48 → n/a¹ | 111 → 68 | 751 → 703 |
| High | 50 | 181 → 196 | 102 → 105 | 5.4 → 4.9 | 7.2 → 7.3 | 8.4 → 8.4 | 2.04 → 0.82 | 0.06 → 0.05 | 4.90 → 4.41 | 156 → 85 | 803 → 721 |
| High | 75 | 149 → 195 | 73 → 102 | 6.5 → 4.9 | 9.4 → 7.1 | 11.7 → 8.1 | 3.88 → 0.86 | 0.11 → 0.05 | 5.65 → 4.44 | 213 → 109 | 870 → 757 |
| High | 100 | 143 → 182 | 85 → 89 | 6.8 → 5.3 | 9.2 → 8.0 | 10.5 → 9.6 | 4.16 → 1.22 | 0.13 → 0.08 | 6.06 → 4.71 | 272 → 131 | 945 → 791 |
| High | 150 | 120 → 167 | 78 → 84 | 8.1 → 5.8 | 10.5 → 8.4 | 11.6 → 10.2 | 5.16 → 1.75 | 0.19 → 0.13 | 7.22 → 5.12 | 386 → 175 | 1088 → 850 |
| High | 200 | 100 → 152 | 59 → 77 | 9.8 → 6.5 | 12.6 → 9.2 | 15.4 → 11.2 | 7.20 → 2.53 | 0.26 → 0.18 | 8.58 → 5.61 | 501 → 217 | 1233 → 897 |

¹ One corrupt timer-query value made the mean meaningless. The harness now discards values of 1 s or more. A 3 s re-check of the after build at High/30 gave 217 FPS and 3.95 ms GPU.

At 200 zombies, throughput rises 1.5–2.1x and CPU time falls 2.8–4.3x. At 20–30 zombies on High, the frame is bound by the GPU cost of the city and fill rate, so FPS does not change. High now also uses the full-detail zombie mesh out to 28 m instead of 18 m.

### Vsync-capped (what a player sees)

| Preset | Zombies | Avg FPS | 1% low | p50 ms | p95 ms | p99 ms | CPU ms | GPU ms | Draw calls | Triangles (k) | JS heap MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Low | 20 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.9 | 1.77 → 1.23 | 4.62 → 4.04 | 88 → 60 | 725 → 680 | 23 → 20 |
| Low | 30 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 17.0 | 2.12 → 1.34 | 4.86 → 4.07 | 111 → 70 | 751 → 688 | 22 → 21 |
| Low | 50 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.9 → 16.9 | 3.22 → 1.56 | 5.68 → 3.97 | 157 → 87 | 803 → 698 | 24 → 27 |
| Low | 75 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 4.09 → 2.01 | 6.78 → 4.65 | 214 → 112 | 873 → 718 | 32 → 27 |
| Low | 100 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.9 → 16.9 | 5.17 → 2.68 | 7.58 → 6.10 | 272 → 135 | 946 → 738 | 39 → 41 |
| Low | 150 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.9 → 16.8 | 8.36 → 2.60 | 9.15 → 5.49 | 387 → 183 | 1093 → 776 | 49 → 62 |
| Low | 200 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.9 | 9.74 → 3.27 | 9.90 → 5.80 | 502 → 228 | 1234 → 808 | 52 → 67 |
| Medium | 20 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 16.8 | 1.77 → 1.16 | 6.19 → 5.69 | 88 → 60 | 726 → 684 | 21 → 19 |
| Medium | 30 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.9 → 16.9 | 2.09 → 1.22 | 6.47 → 5.80 | 111 → 70 | 751 → 695 | 21 → 22 |
| Medium | 50 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 17.0 → 16.8 | 3.49 → 1.50 | 7.73 → 5.89 | 156 → 87 | 803 → 707 | 26 → 29 |
| Medium | 75 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.9 → 16.8 | 4.29 → 1.91 | 8.46 → 6.32 | 214 → 112 | 873 → 732 | 38 → 36 |
| Medium | 100 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.9 → 16.8 | 17.0 → 16.8 | 5.46 → 2.44 | 9.06 → 6.72 | 272 → 136 | 946 → 763 | 32 → 39 |
| Medium | 150 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.9 → 16.9 | 8.47 → 3.03 | 9.16 → 7.43 | 387 → 183 | 1092 → 808 | 53 → 46 |
| Medium | 200 | 60 → 60 | 59 → 59 | 16.7 → 16.7 | 16.8 → 16.8 | 16.8 → 17.0 | 10.18 → 3.71 | 10.19 → 7.70 | 501 → 225 | 1235 → 843 | 55 → 59 |
| High | 20 | 54 → 57 | 6 → 53 | 16.7 → 17.6 | 17.3 → 18.2 | 18.2 → 18.5 | 1.66 → 1.31 | 6.54 → 9.18 | 88 → 60 | 725 → 691 | 24 → 20 |
| High | 30 | 56 → 57 | 29 → 53 | 17.5 → 17.7 | 18.2 → 18.4 | 18.5 → 18.8 | 1.81 → 1.46 | 7.34 → 8.54 | 111 → 69 | 751 → 705 | 22 → 24 |
| High | 50 | 57 → 57 | 54 → 52 | 17.5 → 17.7 | 18.2 → 18.4 | 18.6 → 18.9 | 2.46 → 1.63 | 8.40 → 9.37 | 156 → 86 | 803 → 722 | 34 → 23 |
| High | 75 | 57 → 57 | 53 → 53 | 17.4 → 17.6 | 18.2 → 18.4 | 18.7 → 18.6 | 3.23 → 2.00 | 9.04 → 10.20 | 214 → 110 | 873 → 760 | 27 → 29 |
| High | 100 | 57 → 57 | 52 → 53 | 17.4 → 17.4 | 18.1 → 18.2 | 18.5 → 18.7 | 4.17 → 2.28 | 9.34 → 7.85 | 272 → 136 | 947 → 798 | 42 → 31 |
| High | 150 | 57 → 57 | 54 → 54 | 17.6 → 17.5 | 18.2 → 18.2 | 18.4 → 18.5 | 5.92 → 2.76 | 8.69 → 8.64 | 387 → 183 | 1092 → 857 | 40 → 49 |
| High | 200 | 56 → 57 | 53 → 54 | 17.8 → 17.5 | 18.4 → 18.2 | 18.7 → 18.4 | 8.26 → 3.06 | 9.30 → 8.99 | 501 → 224 | 1234 → 906 | 64 → 52 |

Low and Medium hold 60 FPS up to 200 zombies in both builds. The change reduces CPU time by 1.8–3.2x at 100–200 zombies and halves draw calls. On High, frames were delivered at about 57 Hz (p50 about 17.5 ms) for **both** builds during these runs. That rate was not set by the code. In the earlier battery run, both builds delivered 60 Hz on High. The cause was not isolated. Throughput was not the limit: the uncapped High rows show at least 150 FPS. Capped GPU ms on High is unreliable because of DVFS. For example, it rose from 6.5 to 9.2 ms at 20 zombies while uncapped GPU ms fell.

### Load time

Times run from navigation start to the first rendered menu frame, served from localhost. Each sample uses a cold HTTP cache in a new context, with Medium selected. The first sample comes after browser start.

| Build | AC power: first, then four repeats (ms) | Battery, about 44 %: first, then repeats (ms) |
| --- | --- | --- |
| Before | 1023, 684, 617, 620, 671 | 833, 528, 504, 534, 517 |
| After | 927, 527, 538, 520, 556 | 924, 519, 515, 511, 520 |

Load is about 0.5–0.7 s warm and about 1 s on the first launch. The AC run shows the after build about 100 ms faster, and the battery run shows no difference. Medium now renders a 1024² first shadow map instead of a 2048² one, which may account for part of the gap. Loading was not otherwise optimised.

### On battery

* **Unthrottled, about 44–36 %, capped, runs back to back.** Before the change, Low showed frame drops at 150–200 zombies: Low/200 ran at 51.9 FPS with a 1% low of 5 and p95 23.7 ms. High/100 had a 1% low of 36. After the change, those rows were 60 FPS with 1% lows of 58. One dip remained at High/200 (1% low 30 in both builds). CPU ms fell 2.2–2.7x at 100–200 zombies. That "after" build used a cull radius of 2.0 x scale instead of the final 2.2.
* **Throttled, 26 → 16 %, interleaved.** This is a rough proxy for weaker hardware. Uncapped Low/200 went from 41 to 75 FPS and Medium/200 from 40 to 54. On capped Low, the before build fell below 60 FPS from 100 zombies (53 FPS, p95 33.4 ms). The after build held 60 FPS up to 150 zombies (1% low 58) and 59 FPS at 200. High results in this state were noisy because GPU clocks moved and Energy Saver capped rAF at 30 Hz. CPU ms and draw calls still fell in every row.

## Bottlenecks found

Measured on the "before" build with 100 zombies at High.

1. **Zombies are processed even when off-screen.** Skinned meshes had `frustumCulled = false`, because their bind-pose bounds miss animated poses. As a result, every zombie was animated, skinned and drawn every frame, including those behind the camera. Each `Actor` clone also kept all ten model variants attached: five types × LOD0/LOD1, which is 20 `SkinnedMesh` objects, with nine of the ten variants hidden. Hidden meshes still cost a world-matrix update and an inverse bind matrix per frame. In a 5 s CPU profile, 43 % of samples were busy. Within that, `Object3D.updateMatrixWorld` took 8.5 % of all samples, `multiplyMatrices` 5.0 %, `projectObject` 3.2 %, bone texture `texSubImage2D` 2.1 %, `Skeleton.update` 1.8 %, and `SkinnedMesh.updateMatrixWorld` plus `invert` 1.5 %. That is about 40 % of busy main-thread time. The animation mixer took about 2 %, and simulation and AI took under 1.5 %. Draw calls were about 28 plus 2.4–3 per zombie: body, eyes and blob shadow, with the blob shadow culled off-screen.
2. **Skinning vertex cost.** Toggling scene parts in uncapped mode at High gave these results:

   | Variant | CPU ms | GPU ms | Draw calls |
   | --- | ---: | ---: | ---: |
   | All on | 6.80 | 7.85 | 272 |
   | Zombie meshes hidden | 5.00 | 4.51 | 43 |
   | City instances hidden | 4.90 | 4.88 | 249 |
   | Sun shadow off | 6.52 | 7.08 | 273 |
   | Sun shadow off, pixel ratio 0.5 | 4.40 | 4.37 | 273 |

   At pixel ratio 0.1, fragment cost is negligible. GPU time was 3.24 ms with everything, 0.94 ms without zombies and 0.15 ms without the city as well. So 100 always-drawn zombies cost about 2.3 ms of vertex and per-draw GPU work. The 660k-triangle instanced city cost only about 0.8 ms.
3. **Fill rate.** At 1080p with shadows off, about 2.7 ms of GPU time scales with pixel count. Sampling the static sun shadow cost about 0.8 ms at 1080p in one measurement. The shadow map is rendered once (`autoUpdate = false`), so it costs nothing per frame. With few zombies, this base cost is what remains on High.
4. **Not bottlenecks.** The simulation, including AI and navigation, took 0.1–0.6 ms per capped frame for 20–200 zombies. AI already staggers think ticks by distance (55, 150 and 380 ms, plus an id offset), and flood-field pathing is shared.

## Optimization decisions

Implemented in src/render and the `settings()` function in src/main.ts:

* **Actor frustum culling.** `View.draw` builds the camera frustum once per frame. Each actor is tested with a sphere at 0.9 x scale height, radius 2.2 x scale, which covers attacks and corpses. Off-screen actors are detached from the scene. That skips matrix updates, skeleton updates, bone texture uploads, draw calls and mixer updates for them. When an actor becomes visible again, its mixer advances by the elapsed time, so loops continue and death clips land clamped. Actors are keyed by their `Enemy` object, not by list index. When an enemy leaves the list, its actor is detached and kept in a spare pool for the next new enemy. (Index binding moved every later zombie to another actor whenever a corpse was removed, which restarted death clips and walk cycles.)
* **One attached variant per actor.** The unused variant meshes are kept in a map and swapped in only when the type or LOD changes. Per-actor scene graph size drops from about 53 nodes to about 26.
* **Presets.** `View.preset(quality)` replaces the old pixel-ratio-only setting:

  | | Low | Medium | High |
  | --- | --- | --- | --- |
  | Render scale | 0.62 | 0.85 | min(devicePixelRatio, 1.5) |
  | Sun shadow | off (no shadow sampling in shaders) | 1024² PCF | 2048² PCF |
  | Zombie LOD1 beyond | 9 m | 18 m | 28 m |
  | Full-rate animation within | 12 m | 22 m | 34 m |
  | Animation interval beyond that | 0.1 s | 0.07 s | 0.033 s |

  Medium keeps the previous LOD and animation thresholds. Switching presets in Settings at runtime disposes and recreates the shadow map and re-renders it once. Shadows on and off need different shader variants, so every preset change pre-compiles them (see "Shader pre-warm" below). At 100 zombies after the change, uncapped results were Low 290 FPS (2.8 ms GPU), Medium 182 FPS (4.3 ms) and High 182 FPS (4.7 ms). At these frame times much of each frame is fixed overhead, which hides Medium's lower GPU cost. An earlier on-battery check at 100 zombies separated the presets more clearly: Low 329, Medium 213 and High 160 FPS.

Considered and not done:

* **Spatial chunks for the instanced city**, to frustum-cull buildings. City vertex work is only about 0.8 ms (see above), and chunking would multiply draw calls.
* **A shorter draw distance or far plane.** The city is a few large instanced meshes, so a nearer far plane only clips triangles that are still vertex-shaded. Exponential fog already hides geometry beyond about 80 m.
* **AI and navigation scheduling changes.** Measured at about 0.5 ms per capped frame at 200 zombies, about 3 % of the frame budget. Changing them would risk navigation regressions for no visible gain, so `src/sim/ai.ts` is unchanged.
* **Dynamic zombie shadows.** The blob decal stays. A real shadow pass per frame would add a depth render of every skinned zombie. Zombies do *receive* the static sun shadow (see below).
* **GPU skinning instancing (baked animation textures) and merging the eye primitive.** These would reduce draws from 2 to 1 per zombie at most. They need asset pipeline and shader changes, which is out of scope for this pass.
* **Instancing the particle pool.** Later done by the realism pass: all particles are now one `Points` draw (see below).

## Known limits and unmeasured items

* All numbers come from one integrated-GPU laptop. No discrete GPU, other browsers (Firefox, Safari), 1440p/4K or high-DPR displays were measured. No claim is made that 100 zombies hold 60 FPS on baseline hardware.
* Headless Chrome renders offscreen. Display compositing and presentation costs are not included. Capped results are limited to this 60 Hz panel, and capped High ran at about 57 Hz in the AC run for reasons that were not isolated.
* Capped GPU ms depends on GPU clock (DVFS). Uncapped mode is a synthetic throughput test.
* The benchmark does not fire weapons, spawn the boss, or include the HUD in CPU ms (it does in FPS). Particle, hit-test, audio-voice and acid-projectile costs in heavy combat are not measured. Normal waves never exceed 31 zombies in total (wave 9), so 50–200 is a stress range.
* `performance.memory` reports the JS heap only, and it is Chrome-only. GPU memory was not measured. Heap varies by ±10 MB between runs because of GC timing. No leak trend appeared across the sweeps.
* Some 1% low outliers remain in individual runs, for example before-build High/20 capped (6) and Medium/150 in the throttled run. Their cause was not isolated. Candidates are GC and power-state changes.

## Realism pass: lighting, atmosphere and combat effects

### What it adds to each frame

* **Tone mapping and grade.** CustomToneMapping is applied in every material's fragment shader, with no extra pass. It uses the per-channel Narkowicz ACES fit, then a mild desaturation and a cool-shadow/warm-highlight split. three's matrix ACES was tried first. In-page toggles put it at about 0.4–0.6 ms of GPU at Medium/100, so it was replaced. The final curve measured about 0.1 ms.
* **Fog.** The three fog chunks are replaced. Exp2 distance fog is combined with ground haze that thins with height. The height integral is computed per vertex, and the haze colour depends on direction to the sun, per fragment. About 0.1 ms at Medium/100.
* **Shadows.** The sun's PCF radius is 1.6 on High and 1 on Low and Medium. The tap count is unchanged, but the wider disk measured about 0.3 ms at Medium/100 through texture-cache misses, so it is High only.
* **Effects** (src/render/fx.ts). There are three fixed pools:
  * one `Points` draw for all particles, capped at 160/320/480 (Low/Medium/High), with 0.5/0.8/1.0 of each burst;
  * one instanced decal draw of at most 128 quads, hidden until the first decal;
  * one dust/ash mote `Points` draw of 150/450/900 points, animated on the GPU with no per-frame CPU work.
  
  When idle this adds one draw call (the motes); during combat it adds two more. The old effect pool used one draw call per live particle (up to 120), so sustained fire now issues about 35 fewer draw calls (about 168 → 133). Per-frame effect code creates no objects (see "Per-frame allocations" below). A new run clears particles and decals: `View.draw` calls `Effects.reset()` when it is handed a different `Game` object. Pause, shop and end screens draw the same `Game`, so their marks stay.
* **No post-processing pass.** GTAO from three/addons (EffectComposer + GTAOPass at full resolution) was measured at High/100, uncapped: 176 and 174 FPS without it, 68.5 and 70.1 FPS with it. That is about +8.8 ms per frame, because it re-renders the scene, including every skinned zombie, for normals. It is not shipped on any preset. The contact darkening already painted into the road texture under buildings and props stays.

### Method

"Before" is a snapshot of HEAD `d37fda5`. "After" is the same tree plus src/render/{city,fx,models,view}.ts and src/sim/game.ts. Both are built with `NODE_ENV=development vite build --mode development` and served by `vite preview`. Runs alternate after, before, after, … with `node tests/bench.mjs <url> presets=… counts=50,100 seconds=6 uncapped=1`.

The stock bench never fires, so a sustained-fire variant was also run. It is the same harness with the Viper SMG firing every tick, pitch −0.04 so misses hit the road, and zombie health pinned so all 100 stay alive.

Measurement conditions were poor. The machine was shared with other agents' work: a background Blender asset build, several Next/Vite dev servers and about 30 Chrome processes. The same build at Medium/100 ranged from 149 to 243 FPS across runs. The earlier build was measured on AC power. The final build was measured on battery at 78 → 70 %, above the Energy Saver threshold; uncapped mode does not use rAF. Treat single rows as ±10 %. In-page A/B toggles, where layers are switched inside one page and session, were used to attribute cost.

### Results, final build (battery, uncapped, medians of interleaved runs)

| Case | Runs per build | Avg FPS before → after | Median paired change | GPU ms | CPU ms | Draw calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Medium/100, stock bench | 6 | 215.2 → 199.7 | −6.8 % | 3.77 → 4.14 | 1.62 → 1.59 | 128 → 129 |
| Low/50 | 2 | 409.4 → 394.3 | −3.4 % | 1.90 → 1.96 | 0.57 → 0.65 | 86 → 87 |
| Low/100 | 2 | 363.6 → 339.3 | −6.4 % | 2.14 → 2.31 | 0.96 → 1.20 | 132 → 130 |
| Medium/50 | 2 | 249.3 → 236.8 | −4.9 % | 3.30 → 3.44 | 0.85 → 0.86 | 85 → 87 |
| Medium/100 | 2 | 243.1 → 234.7 | −3.4 % | 3.35 → 3.44 | 1.71 → 2.02 | 132 → 132 |
| High/50 | 2 | 212.8 → 195.8 | −8.0 % | 3.86 → 4.22 | 1.07 → 1.42 | 86 → 88 |
| High/100 | 2 | 178.3 → 178.6 | +1.4 % | 4.54 → 4.48 | 2.41 → 2.65 | 134 → 134 |
| Medium/100, sustained SMG fire | 2 | 220.1 → 182.4 | −17.1 % | 3.71 → 4.52 | 1.48 → 1.50 | 165 → 131 |

On AC power, the earlier build (matrix ACES, radius 1.6 on every preset) gave these results:
* Medium/100 stock bench, 10 interleaved pairs: 231.7 → 207.3 FPS, median paired change −5.7 %, GPU 3.72 → 4.18 ms.
* Sustained fire, 4 pairs: 211.1 → 186.3 FPS, −15.3 %, GPU 3.95 → 4.48 ms.

In-page attribution on the final build, at Medium/100 with three alternating cycles:
* Without fire: everything off (no tone mapping, no fog) ≈ 3.85 ms; tone mapping off ≈ 3.96 ms; everything on ≈ 4.0–4.1 ms.
* Under sustained fire: all effect layers on ≈ 4.24 ms; with particles, decals, motes, muzzle light and flash all hidden ≈ 4.26 ms.

On the stock bench, Medium/100 stays within the ~10 % budget in every set. Under sustained full-auto fire into 100 zombies, the cross-build gap is larger: about +0.5–0.8 ms GPU and −12 to −17 % FPS. That gap is not attributed. Hiding every new effect layer in-page changes nothing measurable. The likeliest cause is the per-pixel tone and fog overhead under heavier fill, as staggered zombies bunch up in front of the camera. Machine noise cannot be ruled out. Normal waves peak at 31 zombies.

## Render review: shade, first-use hitches, allocations

Same laptop, AC power, Chrome 159, against the Vite dev server (unbundled modules, so absolute times are higher than with the preview builds above).

### Zombies and the gun receive the sun shadow

Zombie skinned meshes and the viewmodel now set `receiveShadow`. Before, a zombie standing in a building's shadow was lit as if in full sun. Zombies still do not cast sun shadows: the sun shadow map is rendered once per preset, so moving casters cannot be in it, and the blob decal stays. Low has no shadow map, so its shaders sample nothing.

Cost, from `node tests/bench.mjs presets=1,2 counts=50,100 seconds=6 uncapped=1`, three interleaved pairs, receiveShadow on vs off, means:

| Preset | Zombies | Avg FPS on / off | Change | GPU ms on / off |
| --- | ---: | ---: | ---: | ---: |
| Medium | 50 | 236.8 / 241.0 | −1.7 % | 3.56 / 3.47 |
| Medium | 100 | 213.3 / 219.7 | −2.9 % | 3.97 / 3.83 |
| High | 50 | 183.0 / 190.5 | −3.9 % | 4.57 / 4.39 |
| High | 100 | 162.0 / 172.2 | −5.9 % | 5.15 / 4.87 |

The paired changes at Medium/100 were −1.0, −3.6 and −4.2 %. That is under the 5 % budget, so it ships on Medium and High. The last "off" run was faster in every row, which inflates the High gap. The paired median at High/100 is −5.1 %.

### Shader pre-warm

three.js keys each shader program on the scene's light count and shadow state as well as on the material. Two things compiled programs during play:

1. The particle, decal and muzzle-flash programs were first needed on the first shot.
2. The title screen hid the whole viewmodel, and with it the muzzle `PointLight`. Starting a run added the light back, so every visible lit material compiled a second variant on the first game frame. Sniper scope-in hid the light again.

The viewmodel now hides the weapon meshes and keeps the light, at intensity 0 unless firing, so the title, play and the scope share one light state. `View.warm()` runs after every preset. It calls `renderer.compile` on the scene (hidden effects and all eight weapons included), the zombie source scene (all ten variants) and the supplies scene, then uploads the effect atlas and flash canvas textures. Existing programs are only looked up. New ones link in the background (`KHR_parallel_shader_compile`).

CPU time in `view.draw`, Medium, fresh browser per run (cold GPU shader cache). Before: 4 runs. After: 6 runs; the machine was busier during the first 4:

| | Before | After |
| --- | --- | --- |
| First game frame | 752–784 ms, 6 programs compiled | 4.6–20 ms, none |
| First-shot frame | 79–85 ms, 3 programs compiled | 3.0–8.4 ms, none |
| Programs after the first shot | 19 | 14 |

A normal frame took 0.6–2.0 ms across these runs. The first shot still costs 2–6 ms more than a normal frame. About 3 ms of that is three.js reading each program's info logs on first use (`debug.checkShaderErrors`). The rest is first-run JS and buffer setup. Load to the first menu frame was 1.81–2.37 s with `warm()` and 2.24–2.37 s without it (5 cold runs each), so pre-warming adds no measurable load time. A preset change in Settings still compiles on the next frame, which is drawn behind the menu.

### Per-frame allocations

Removed from per-frame render code:

* a `new Map` for item pool counts (each pool now carries its count);
* two `getObjectByName` searches and two string concatenations in `Viewmodel.update` (mag and slide nodes are cached per weapon);
* an `e.model + '_LOD1'` string per distant zombie in `Actor.update`;
* `Math.hypot` per visible zombie (V8 allocates its argument list);
* a for-of over the enemy list in `View.draw`, which V8 did not optimise away and which allocated an iterator result per enemy.

Measured with Chrome's sampling heap profiler (32-byte interval, collected objects included) over 1,500 back-to-back `view.draw` calls, with 40 walkers and two supplies in view:

| Self bytes per draw | Before | After (2 runs) |
| --- | ---: | ---: |
| `View.draw` | 1,543 | 1,388–1,422 |
| `Math.hypot` called from it | 489 | 0 |
| `Actor.update` and `Viewmodel.update` | 1,483 | 894–1,612 |
| `Effects.step` | 38 | 35–37 |

The bytes left in our functions are not objects that this code creates. They vary between identical runs with V8's optimisation tier, which probably means boxed floating-point numbers. three.js allocates over 110 KB per draw in the same scene, which was not changed: about 47 KB in the animation mixer, 37 KB in uniform caches (`setValueM4`, `setValueM3`), 12 KB joining bone-texture cache keys, and the rest in render-list sorting. The young-generation GC collects all of it.

## Realistic infected pass (DS-9): asset swap cost

DS-9 (`6acdca2`) replaced the Quaternius zombie kit with five archetypes built from CC0 MakeHuman bodies with retargeted CC0 and CMU motion. `public/assets/infected.glb` grew from 1.5 MB to 4.5 MB. Each archetype has its own 54-bone MakeHuman `game_engine` rig and its own clips (Quaternius Universal Animation Library 1 and 2, plus five CMU motion-capture trials). Walker, Runner, Tank and Spitter are 5699–5700 triangles each (LOD1 2280); the Boss is 11 399 (LOD1 4560). Each carries one baked 1024² albedo and one 512² normal map. The head hit radius in `src/sim/enemy.ts` fell from 0.21–0.30 m to 0.105–0.125 m, and the torso volume in `src/sim/hitboxes.ts` now follows the animated neck/shoulder line.

### Capped A/B (50 zombies, Medium)

Sources: `test-results/bench-rz-before.json` and `test-results/bench-rz-after.json` from the main checkout, recorded by the DS-9 worker with `tests/bench.mjs` at a 1920x1080 viewport, Medium preset, 50 zombies, 10 s window, vsync-capped. The JSON records URLs `http://localhost:5191` (before) and `http://localhost:5192` (after) but no git revision; the handoff attributes the pair to before and after the realistic infected swap. Both files record: Intel Core Ultra 7 255H, 16 threads, 14.9 GiB RAM, Windows 11 Pro, Intel Graphics via ANGLE D3D11 (`0x00007DD1`), Chrome 159.0.8154.108, WebGL2 timer query available, render buffer 1632x918.

| Case | Avg FPS | 1% low | p50 ms | p95 ms | p99 ms | CPU ms | Sim ms | GPU ms | Draw calls | Triangles | Heap MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Before, Medium/50 | 60.0 | 59.2 | 16.7 | 16.8 | 16.8 | 1.62 | 0.17 | 3.47 | 96 | 729 510 | 46.8 |
| After, Medium/50 | 59.9 | 50.6 | 16.7 | 16.8 | 17.0 | 2.11 | 0.20 | 4.13 | 95 | 731 728 | 76.7 |

First-menu-frame load was 1343 ms (one cold repeat, before) and 1253 ms (after); the in-page `load` field was 627 ms before and 708 ms after. These are single runs, one per build. At 50 zombies the swap costs about +0.5 ms CPU and +0.7 ms GPU per frame and +0.3 % triangles. Average FPS does not move because vsync caps it, and p50/p95 are unchanged, but the slowest 1 % of frames drops from 16.9 ms (59.2 FPS) to 19.8 ms (50.6 FPS). The JS-heap difference is inside the ±10 MB GC noise noted above. No uncapped A/B for this swap exists in `test-results/`; the runs below are fresh measurements of the current tree instead.

### Fresh runs on the current tree (DS-10)

Measured by the DS-10 UI worker on AC power (battery status 2, 79 % charge) against the Vite dev server on port 5185 (`NODE_ENV=development`, unbundled modules, so absolute times run higher than the `vite preview` builds in the tables above). Same laptop, Chrome 159.0.8154.108, Intel Graphics ANGLE D3D11. The machine was shared with other agents' dev servers and about 19 `chrome.exe` processes, so treat single rows as ±10–15 %.

`tests/bench.mjs` was run from a scratch copy under `test-results/phase3-4/` because its uncapped mode currently stalls. The init script captures the last `webgl2` context created, and `src/render/thumbs.ts` creates a second short-lived `WebGLRenderer` and force-loses it, so the fence loop polls a dead context forever. The scratch copy picks a live context (`gls.find(c => !c.isContextLost())`); no measurement code changed. That live-context fix is now in `tests/bench.mjs` (DS-10, `4416d9e`).

Raw files (worktree, ignored by git): `test-results/bench-rz10-capped-50.json`, `bench-rz10-uncapped-50.json`, `bench-rz10-uncapped-50-repeat.json`, `bench-rz10-uncapped-100.json`.

Capped, Medium/50 (`node tests/bench.mjs http://localhost:5185 presets=1 counts=50 seconds=10 out=rz10-capped-50`):

| Case | Avg FPS | 1% low | p50 ms | p95 ms | p99 ms | CPU ms | Sim ms | GPU ms | Draw calls | Triangles | Heap MB | Load ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Medium/50 | 60.0 | 59.2 | 16.7 | 16.8 | 16.9 | 2.38 | 0.19 | 5.06 | 99 | 742 610 | 76.4 | 1290 |

Uncapped, 50 zombies (`... presets=0,1,2 counts=50 seconds=10 uncapped=1 out=rz10-uncapped-50`). A separate Medium/50 repeat gave 163.6 FPS with a 64.5 FPS 1% low (CPU 1.50 ms, GPU 4.14 ms, 97 calls, 740 559 triangles), and an earlier Medium/50 run gave 147.8 FPS with a 54.7 FPS 1% low.

| Preset | Zombies | Avg FPS | 1% low | p50 ms | p95 ms | p99 ms | CPU ms | Sim ms | GPU ms | Draw calls | Triangles | Heap MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Low | 50 | 240.6 | 78.4 | 3.9 | 7.6 | 10.9 | 1.17 | 0.04 | 2.61 | 96 | 732 246 | 76.0 |
| Medium | 50 | 169.5 | 73.8 | 5.9 | 10.1 | 12.1 | 1.44 | 0.07 | 3.99 | 97 | 739 384 | 72.6 |
| High | 50 | 134.1 | 60.1 | 7.3 | 12.2 | 14.5 | 1.92 | 0.08 | 5.19 | 97 | 757 483 | 76.4 |

Uncapped, Medium/100 (`... presets=1 counts=100 seconds=10 uncapped=1 out=rz10-uncapped-100`):

| Preset | Zombies | Avg FPS | 1% low | p50 ms | p95 ms | p99 ms | CPU ms | Sim ms | GPU ms | Draw calls | Triangles | Heap MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Medium | 100 | 145.1 | 64.2 | 6.4 | 12.6 | 14.7 | 2.56 | 0.10 | 4.68 | 144 | 793 654 | 116.0 |

At Medium/50 the capped run still holds 60 FPS with a 59.2 FPS 1% low on this tree, matching the earlier "before" file rather than the 50.6 reading in `bench-rz-after.json`. The realistic infected do not reproduce the 1% low drop as a steady cost in this session; the 50.6 sample looks like a single-run dip, and the uncapped Medium/50 repeats vary by a similar order on this shared machine (147.8–169.5 FPS). Uncapped throughput at Medium/50 is about 164–170 FPS and at Medium/100 about 145 FPS on the dev server with other agents' processes running. These are dev-server numbers, not preview-build numbers, and no baseline-hardware claim is made.

## HUD overlays (DS-10)

`tests/hud-overlays.mjs` run against the dev server on port 5185 draws the enemy health bars and radar for 62 zombies (50 at the entry points plus 12 near the player) at 1280x720 and times `overlays()` directly (400 calls with bars+throttled map, 200 calls with the map forced to redraw):

| Run | overlays() ms/frame | Forced map redraw ms | Frame interval off → on |
| --- | ---: | ---: | ---: |
| Before DS-10 overlay tweaks | 0.011 | 0.051 | 16.82 → 16.66 ms |
| After DS-10 overlay tweaks | 0.014 | 0.045 | 17.07 → 16.66 ms |

The difference is noise: a final repeat of the after run gave 0.016 ms/frame, 0.046 ms forced redraw and 16.99 → 16.65 ms. The overlays cost a few hundredths of a millisecond per frame at 62 zombies, far under the test's 1.5 ms and 2.5 ms limits, and the frame interval does not change. The test also asserts both Settings toggles hide the overlays and persist. The DS-10 tweaks enlarged the radar minimum to 140 px, thickened health bars from 3–6 to 4–7 device pixels (clamped) and changed radar colours; none changes the work per frame.