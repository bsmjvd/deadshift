# Asset inventory

The city and supplies bundles contain original models. The props and vehicles bundles also contain Quaternius models adapted in Blender, and the infected bundle is built from CC0 MakeHuman bodies with retargeted CC0 and CMU motion. The weapons bundle combines two Poly Haven guns, six guns modeled in Blender and forearms built from MakeHuman assets. These six bundles use Y-up in meters and pass dedup, prune, weld and Meshopt compression; the weapons bundle also re-encodes its textures as WebP. Each infected archetype carries one baked 1024 albedo and one 512 normal map. Click a model name for its Eevee sheet.

| Asset | Bundle | Triangles | LOD1 |
| --- | --- | ---: | ---: |
| [Window](asset-previews/Window.png) | city.glb | 457 | 116 |
| [Brick](asset-previews/Brick.png) | city.glb | 733 | 310 |
| [Office](asset-previews/Office.png) | city.glb | 287 | 112 |
| [Mill](asset-previews/Mill.png) | city.glb | 787 | 358 |
| [Shop](asset-previews/Shop.png) | city.glb | 513 | 178 |
| [Door](asset-previews/Door.png) | city.glb | 469 | 136 |
| [Trim](asset-previews/Trim.png) | city.glb | 210 | 58 |
| [Tower](asset-previews/Tower.png) | city.glb | 536 | 266 |
| [Walker](asset-previews/Walker.png) | infected.glb | 5699 | 2280 |
| [Runner](asset-previews/Runner.png) | infected.glb | 5700 | 2280 |
| [Tank](asset-previews/Tank.png) | infected.glb | 5699 | 2280 |
| [Spitter](asset-previews/Spitter.png) | infected.glb | 5699 | 2280 |
| [Boss](asset-previews/Boss.png) | infected.glb | 11399 | 4560 |
| [Stop](asset-previews/Stop.png) | props.glb | 396 | 152 |
| [Debris](asset-previews/Debris.png) | props.glb | 372 | 172 |
| [Tree](asset-previews/Tree.png) | props.glb | 400 | 152 |
| [Barrier](asset-previews/Barrier.png) | props.glb | 500 | 200 |
| [Bench](asset-previews/Bench.png) | props.glb | 376 | 150 |
| [Cone](asset-previews/Cone.png) | props.glb | 134 | 54 |
| [Crate](asset-previews/Crate.png) | props.glb | 498 | 296 |
| [Lamp](asset-previews/Lamp.png) | props.glb | 426 | 170 |
| [Rubbish](asset-previews/Rubbish.png) | props.glb | 302 | 120 |
| [Signal](asset-previews/Signal.png) | props.glb | 500 | 198 |
| [Medkit](asset-previews/Medkit.png) | supplies.glb | 436 | 180 |
| [Ammo](asset-previews/Ammo.png) | supplies.glb | 468 | 204 |
| [Armor](asset-previews/Armor.png) | supplies.glb | 424 | 180 |
| [Acid](asset-previews/Acid.png) | supplies.glb | 464 | 176 |
| [Sedan](asset-previews/Sedan.png) | vehicles.glb | 2954 | 1182 |
| [Patrol](asset-previews/Patrol.png) | vehicles.glb | 3000 | 1200 |
| [Ambulance](asset-previews/Ambulance.png) | vehicles.glb | 3000 | 1188 |
| [pistol](asset-previews/pistol.png) | weapons.glb | 9647 | 1460 |
| [shotgun](asset-previews/shotgun.png) | weapons.glb | 8881 | 1144 |
| [rifle](asset-previews/rifle.png) | weapons.glb | 9887 | 1486 |
| [smg](asset-previews/smg.png) | weapons.glb | 8537 | 1012 |
| [sniper](asset-previews/sniper.png) | weapons.glb | 9736 | 1494 |
| [revolver](asset-previews/revolver.png) | weapons.glb | 8391 | 956 |
| [burst](asset-previews/burst.png) | weapons.glb | 8441 | 944 |
| [lmg](asset-previews/lmg.png) | weapons.glb | 9759 | 1466 |
| [knife](asset-previews/knife.png) | weapons.glb | 4453 | 980 |

Each weapon keeps `<id>_mag` and `<id>_slide` as separate nodes for reload and fire motion, plus `<id>_arm_r` and `<id>_arm_l` (the forearms, counted in the weapon's triangles). On the revolver mag and slide are the cylinder (with its crane) and the hammer, on the sniper the box magazine and the bolt, on the shotgun the loading shell and the pump, on the LMG the ammo box and charging handle; the LMG also has `lmg_cover`. In the infected bundle each archetype has its own 54-bone MakeHuman game_engine rig (`<Name>Rig`) with idle, walk, run, two attacks, hit, stagger and two deaths named `<Name>/<clip>`. Web Audio PCM synthesis lives under src/audio/synth. The flash and particles are runtime effects in src/render.

## Baku Roadworker Walker

The roadworker appears as early as wave one and shares the Walker's stats and behavior. It uses a 16-bone rig, a 2,226-triangle mesh, vertex colors, and a separate emissive eye material. Its animation set includes idle, an in-place walk, two melee attacks, hit, stagger, and two death clips.

From the repository root, rebuild the GLB with Baku 0.7.5 using a dedicated session.

```powershell
ba --session deadshift-roadworker session.reset
ba --session deadshift-roadworker script tools/blender/walker-baku.js --root .
ba --session deadshift-roadworker session.shutdown
```

## Sourced assets

| Asset | Author and source | License | Attribution | Local file |
| --- | --- | --- | --- | --- |
| Asphalt 02 diffuse | Rob Tuytel, [Poly Haven](https://polyhaven.com/a/asphalt_02) | [CC0](https://polyhaven.com/license) | None required | [asphalt-02.webp](../public/assets/textures/asphalt-02.webp) |
| Sedan ([Car](https://poly.pizza/m/Cz6yDaUcM9)) | Quaternius | CC0 | None required | public/assets/vehicles.glb |
| Patrol ([Police Car](https://poly.pizza/m/BwwnUrWGmV)) | Quaternius | CC0 | None required | public/assets/vehicles.glb |
| Ambulance ([Truck](https://poly.pizza/m/cXw6oiFtZ8)) | Quaternius | CC0 | None required | public/assets/vehicles.glb |
| Lamp ([Street Light](https://poly.pizza/m/0lxF8Dl1jU)) | Quaternius | CC0 | None required | public/assets/props.glb |
| Signal ([Traffic Light](https://poly.pizza/m/apWcPbwhlq)) | Quaternius | CC0 | None required | public/assets/props.glb |
| Bench ([Bench](https://poly.pizza/m/jLxjFxFRpw)) | Quaternius | CC0 | None required | public/assets/props.glb |
| Rubbish ([Dumpster](https://poly.pizza/m/PKsbolkZSr)) | Quaternius | CC0 | None required | public/assets/props.glb |
| Barrier ([Plastic Barrier](https://poly.pizza/m/QAiXMsbWRc)) | Quaternius | CC0 | None required | public/assets/props.glb |
| Cone ([Traffic Cone](https://poly.pizza/m/aDIrUbMbW3)) | Quaternius | CC0 | None required | public/assets/props.glb |
| Crate ([Chest](https://poly.pizza/m/vXaxy7ortM)) | Quaternius | CC0 | None required | public/assets/props.glb |
| Service Pistol | Mateusz Sadek, [polyhaven.com](https://polyhaven.com/a/service_pistol) | CC0 | None required | public/assets/weapons.glb (5 pinned files under .cache/polyhaven) |
| Bolt Action Rifle 7.62 | Mateusz Sadek, [polyhaven.com](https://polyhaven.com/a/bolt_action_rifle_7_62) | CC0 | None required | public/assets/weapons.glb (8 pinned files under .cache/polyhaven) |
| MakeHuman system assets | MakeHuman Community, [static.makehumancommunity.org](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) | CC0 | None required | public/assets/weapons.glb (1 pinned file under .cache/makehuman) |
| MakeHuman system assets (male_generic proxy, skins, clothes, shoes, eyes) | MakeHuman Team (makehumancommunity.org), [www.makehumancommunity.org](https://www.makehumancommunity.org/) | CC0 1.0 | None required | public/assets/infected.glb (1 pinned file under .cache/realistic) |
| MPFB2 data: hm08 base mesh, game_engine rig and weights, 15 body targets | MakeHuman Team (makehumancommunity.org), [github.com](https://github.com/makehumancommunity/mpfb2/blob/master/LICENSE.ASSETS.md) | CC0 1.0 | None required | public/assets/infected.glb (18 pinned files under .cache/realistic) |
| Universal Animation Library [Standard] | Quaternius, [quaternius.com](https://quaternius.com) | CC0 1.0 | None required | public/assets/infected.glb (1 pinned file under .cache/realistic) |
| Universal Animation Library 2 [Standard] | Quaternius, [quaternius.com](https://quaternius.com) | CC0 1.0 | None required | public/assets/infected.glb (1 pinned file under .cache/realistic) |
| CMU motion capture trials 104_41 (ZombieWalk), 120_22 (Zombie), 104_13 (StumbleWalk), 140_02 (Get Up Face Down), 90_18 (RugPullFall) | CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu), BVH by B. Hahne; free for any use, [github.com](https://github.com/meshula/cmu-mocap) | Free for research and commercial use | Requested: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217." | public/assets/infected.glb (5 pinned files under .cache/realistic) |

The 1K diffuse map was converted to grayscale, resized to 256 × 256, and encoded as WebP. The renderer tiles it into the existing road atlas beneath the original road markings, sidewalks and stains.

To rebuild the sourced street models, run `npm run assets -- vehicles props`. The pipeline caches and verifies the listed CC0 downloads, fits their pivots and sizes to Deadshift's existing street placements, adds weathering and fictional medical livery, and exports the full meshes and LOD1s. The street models from the Zombie Apocalypse Kit are licensed [CC0 by Quaternius](https://quaternius.com/packs/zombieapocalypsekit.html).

The five infected archetypes are built from CC0 human data rather than a zombie kit. tools/realistic-sources.json pins every download by URL and SHA-256 under .cache/realistic: the MakeHuman system assets zip (male_generic proxy body, skins, clothes, shoes and eyes; CC0 since September 2020), the hm08 base mesh, body targets and game_engine rig + weights from [MPFB2](https://github.com/makehumancommunity/mpfb2) (its LICENSE.md releases the base mesh, targets, rigs and weights as CC0), Quaternius' Universal Animation Library 1 and 2 [Standard] (each zip's License.txt is CC0 1.0), and five CMU motion-capture trials converted to BVH by Bruce Hahne ("CMU places no restrictions on the use of the original dataset"; CMU asks for the acknowledgment above). Zips are read as data; the OBJ, GLB and BVH files are only opened by Blender's importers, and the .proxy/.mhclo/.target/.json files are parsed as numbers. No MPFB add-on code is run.

To rebuild them, run `npm run assets -- infected`. tools/blender/infected.py hands the verified downloads to tools/blender/realistic_infected.py, which builds each archetype in six steps:

1. It shapes the hm08 base mesh with MakeHuman targets (lean Runner; muscular, bloated Tank; old, thin Spitter with a swollen double neck; huge Boss) and fits the male_generic proxy, the low-poly eyes and the MakeHuman garments to it through their vertex references. The Spitter's hospital gown is generated from the torso; the Boss gets a swollen right arm and fleshy growths.
2. It fits the 53-bone game_engine rig to the shaped mesh's joint helpers (bones renamed so none ends in `_<digits>`; spine_03 is `Chest`, head is `Head`), carries the MakeHuman weights to every proxy and adds an unweighted `Skull` bone at the cranium centre for headshots.
3. It tears the clothes (stretched-noise rips and holes over wounds, with blood-dark frayed rims), removes skin hidden under cloth, and paints the dead skin: drained pallor, lividity, veins, decay, sunken eyes, wounds and blood; the Spitter has acid-green bile stains.
4. It decimates hands, head and the rest to fixed shares of the budget (about 590 hand and 1,260 head triangles of 5,700; double for the Boss), keeps four weights per vertex, and makes a 40% LOD1.
5. Cycles bakes the high-detail meshes into one 1024 albedo and one 512 normal map per archetype; the eyes use a dim emissive `<Name>Glow` material.
6. It retargets the clips by world-space rotation deltas from a direction-aligned reference pose: idle, walk, attack (UAL2 Zombie_Idle_Loop, Zombie_Walk_Fwd_Loop, Zombie_Scratch and its mirror), run (UAL1 Jog/Sprint), hit_front (UAL1 Hit_Chest), stagger (CMU 104_13 stumble), death1 (UAL1 Death01; CMU 90_18 rug-pull fall for the Runner) and death2 (CMU 140_02 played backwards as a knee-buckle into a face-down fall, legs settling flat). The Walker walks with CMU 104_41 and the Spitter with CMU 120_22, both cut to their most seamless gait cycle. Death clips are ground-corrected frame by frame against the skinned mesh so the corpse ends on the ground.

The hit volumes in src/sim/enemy.ts (`hit`) were calibrated against the build's printed skull centre, head reach, shoulder line and torso reach. tests/realistic-zombies.mjs checks them per archetype, and that every corpse rests on the ground. docs/asset-previews/infected-deaths.png, infected-clips.png and infected-closeups.png are the build's review sheets.
## Weapons and arms

The pistol is Poly Haven's [Service Pistol](https://polyhaven.com/a/service_pistol) (wood-grip variant) and the sniper is Poly Haven's [Bolt Action Rifle 7.62](https://polyhaven.com/a/bolt_action_rifle_7_62), both by Mateusz Sadek under CC0, with their own 1K diffuse, AO/roughness/metal and normal maps. tools/quaternius-sources.json pins the 1K glTF, its .bin and every texture by URL and SHA-256; tools/assets.mjs keeps them under .cache/polyhaven/. tools/blender/weapons.py imports them with Blender's glTF importer, keeps the slide, magazine and bolt as their own nodes, splits the rifle's box magazine from the stock as a detachable magazine, drops the tape wrap, and decimates each gun to the 4k-triangle viewmodel budget.

No free realistic pump shotgun, carbine, SMG, revolver, bullpup or LMG was found, so tools/blender/guns.py models them in millimetres from extruded side profiles, lathed round parts and boolean cuts, with real proportions (M4-style carbine, MP5-style SMG, 870-style pump, 686-style revolver, bullpup with a holographic sight, M249-style LMG). tools/blender/gunkit.py unwraps each gun to one atlas and bakes its procedural PBR materials (blued and parkerized steel, anodized aluminium, polymer, wood, rubber, brass) in Cycles. The bake writes a 1024 base colour, 512 roughness and metallic maps and a 1024 normal map. The normal map rounds the edges with the Bevel node, and edge wear and cavity grime follow the same bevel and AO masks.

No ready-made realistic first-person arms exist under a free license, so tools/blender/arms.py builds them from the CC0 [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html). It takes the male_generic proxy's forearm and hand with the young caucasian male skin, pinned as one zip under .cache/makehuman/ and read only by Blender's OBJ importer. It generates a slim canvas field-jacket sleeve with a ribbed cuff lofted from the real forearm sections (280 triangles), puts the hand in a tactical glove (inflated 1.6 mm, dark shell, lighter palm, knuckle guard and wrist strap in the baked normal map), and decimates the arm to about 2,000 triangles while preserving the digits: of the 1,011 full-resolution digit vertices 546 survive, while the palm and wrist take the reduction. Skin and cloth bake onto one 1024 atlas, and the left arm mirrors the right. A code rig places the joints from the mesh itself: digits are found where geodesic rings split, and the wrist is the narrowest ring. Each weapon's hands are posed with authored finger angles and thumb adduction: pistol and revolver grips, a two-handed cup for handguns, a C-clamp support hand on the handguard or pump, and the off hand on each magazine or shell; the palm seats against the contact surface and digits open only as far as needed to clear the gun (BVH contact), so fingers wrap without clipping. The arm nodes are named `<id>_arm_r`/`<id>_arm_l` so the loadout thumbnails hide them.

The bullpup's holographic sight is an open window (no glass mesh); the game draws an unlit, unfogged, untonemapped red sprite reticle at the window plane, and its ADS offset brings the sight close to the eye. The arm elbows angle down toward the bottom corners so the forearms leave the first-person frame cleanly.

The melee [Wraith Karambit](asset-previews/knife.png) is an original design built in bpy by tools/blender/knife.py: a hawkbill blade with a stepped spine, pommel finger ring, gunmetal frame, stippled scales with hex screws, and a violet-blue emissive cutting bevel, spine inlay and ricasso disc. No third-party geometry or texture is used. It has a 1024 atlas (base colour, normal, emissive) and a 512 metallic-roughness map, with the emissive exported through KHR_materials_emissive_strength 3.5. Units are metres, glTF Y-up, origin at the grip centre. In the weapons bundle the `knife` root holds `knife_frame` (2,454 triangles) and the gloved `knife_arm_r` (1,999 triangles, the same MakeHuman arm asset as the guns); the bundle row therefore counts 4,453 triangles with the arm and the `knife_LOD1` → `knife_frame_LOD1` mesh at 980 (the arm is excluded from LOD1, like the guns). The viewmodel plays procedural slash, stab and inspect envelopes in src/render/viewmodel.ts driven by the sim's swing and inspect clocks (the GLB has no animation clips). `node tools/assets.mjs knife` runs the script standalone and post-processes it to `public/assets/knife.glb`, which the game does not load; the shipped asset is rebuilt through `npm run assets -- weapons`.

To rebuild the weapons, run `npm run assets -- weapons`. Reload, pump and bolt motions are data in src/render/motions.ts, played by src/render/viewmodel.ts.

## Audio

Gunfire, zombie voices, footsteps and weapon foley are recordings from Freesound. Each sound page was checked to say Creative Commons 0 ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)) before download. The wave and clear tolls, the music bed and the city ambience stay synthesized in src/audio/synth/audio.ts, which also synthesizes any cue whose recording has not loaded.

`npm run audio` (tools/audio.mjs) downloads each Freesound HQ preview into its own folder under .cache/audio-src/, verifies its pinned SHA-256, then uses ffmpeg to trim, fade, level-match (RMS target plus a -1.5 dBFS limiter) and encode mono 40 kbps Opus WebM clips. The 59 clips total about 248 KB. A cue with several clips plays a random one each time.

| Cue (clip) | Source | Author | License | Attribution | Local file |
| --- | --- | --- | --- | --- | --- |
| pistol | [9mm pistol shot](https://freesound.org/people/michorvath/sounds/427592/) | michorvath | CC0 | None required | public/assets/audio/pistol-0.webm |
| shotgun | [20 gauge shotgun gunshot](https://freesound.org/people/michorvath/sounds/427595/) | michorvath | CC0 | None required | public/assets/audio/shotgun-0.webm |
| rifle | [AR15 rifle shot](https://freesound.org/people/michorvath/sounds/427596/) | michorvath | CC0 | None required | public/assets/audio/rifle-0.webm |
| smg | [An automatic rifle being shot once, punchy](https://freesound.org/people/ser%C3%B8ut%C5%8Dnin--depriv%C9%99d/sounds/855654/) | serøutōnin--deprivəd | CC0 | None required | public/assets/audio/smg-0.webm |
| sniper | [Barrett M82A1 Sniper Shot from Wooden Platform 6](https://freesound.org/people/qubodup/sounds/855597/) | qubodup | CC0 | None required | public/assets/audio/sniper-0.webm |
| revolver | [357 Magnum Revolver Gunshot](https://freesound.org/people/Shark_Anthony/sounds/683186/) | Shark_Anthony | CC0 | None required | public/assets/audio/revolver-0.webm |
| burst | [An automatic rifle being shot once, metallic](https://freesound.org/people/ser%C3%B8ut%C5%8Dnin--depriv%C9%99d/sounds/855655/) | serøutōnin--deprivəd | CC0 | None required | public/assets/audio/burst-0.webm |
| lmg | [m249_fire](https://freesound.org/people/db465/sounds/865994/) | db465 | CC0 | None required | public/assets/audio/lmg-0.webm |
| growl-0..4 | Zombie Growl [1](https://freesound.org/people/tonsil5/sounds/555416/), [2](https://freesound.org/people/tonsil5/sounds/555415/), [3](https://freesound.org/people/tonsil5/sounds/555414/), [4](https://freesound.org/people/tonsil5/sounds/555413/), [5](https://freesound.org/people/tonsil5/sounds/555417/) | tonsil5 | CC0 | None required | public/assets/audio/growl-0..4.webm |
| bite-0 | [Zombie Bite](https://freesound.org/people/Lukeo135/sounds/518155/) | Lukeo135 | CC0 | None required | public/assets/audio/bite-0.webm |
| bite-1 | [Zombie_Bite1](https://freesound.org/people/Go2SleepD/sounds/641406/) | Go2SleepD | CC0 | None required | public/assets/audio/bite-1.webm |
| bite-2 | [Z-Fem 04b - Attack](https://freesound.org/people/angelkunev/sounds/560590/) | angelkunev | CC0 | None required | public/assets/audio/bite-2.webm |
| death-0..2 | Zombie [Death 2](https://freesound.org/people/tonsil5/sounds/555411/), [Death 1](https://freesound.org/people/tonsil5/sounds/555412/), [Pain 1](https://freesound.org/people/tonsil5/sounds/555424/) | tonsil5 | CC0 | None required | public/assets/audio/death-0..2.webm |
| roar-0 (boss) | [zombie roar](https://freesound.org/people/Thanra/sounds/245223/) | Thanra | CC0 | None required | public/assets/audio/roar-0.webm |
| roar-1 (boss) | [Scary Monster Roar #2](https://freesound.org/people/NicknameLarry/sounds/489901/) | NicknameLarry | CC0 | None required | public/assets/audio/roar-1.webm |
| volley (spitter) | [spit](https://freesound.org/people/TheSoundBandit/sounds/568598/) | TheSoundBandit | CC0 | None required | public/assets/audio/volley-0.webm |
| foot-0..4 (walk) | [Footsteps on concrete](https://freesound.org/people/florianreichelt/sounds/459964/) | florianreichelt | CC0 | None required | public/assets/audio/foot-0..4.webm |
| run-0..4 (sprint) | [Footsteps boots run on asphalt](https://freesound.org/people/YannSauvin/sounds/777606/) | YannSauvin | CC0 | None required | public/assets/audio/run-0..4.webm |
| reload-0 | [1911 Reload](https://freesound.org/people/nioczkus/sounds/396331/) | nioczkus | CC0 | None required | public/assets/audio/reload-0.webm |
| reload-1 | [Mag reload](https://freesound.org/people/SamsterBirdies/sounds/363167/) | SamsterBirdies | CC0 | None required | public/assets/audio/reload-1.webm |
| switch-0 | [Pistol Cock](https://freesound.org/people/nebulasnails/sounds/405538/) | nebulasnails | CC0 | None required | public/assets/audio/switch-0.webm |
| switch-1 | [Holster Pistol](https://freesound.org/people/nioczkus/sounds/388819/) | nioczkus | CC0 | None required | public/assets/audio/switch-1.webm |
| empty-0 | [9mm Handgun Being Dry Fired](https://freesound.org/people/ser%C3%B8ut%C5%8Dnin--depriv%C9%99d/sounds/674568/) | serøutōnin--deprivəd | CC0 | None required | public/assets/audio/empty-0.webm |
| empty-1 | [A rifle being dry fired once](https://freesound.org/people/ser%C3%B8ut%C5%8Dnin--depriv%C9%99d/sounds/725402/) | serøutōnin--deprivəd | CC0 | None required | public/assets/audio/empty-1.webm |
| shell-0..2 | [Empty shotgun shells hitting ground bouncing](https://freesound.org/people/Metrolynn/sounds/620929/) | Metrolynn | CC0 | None required | public/assets/audio/shell-0..2.webm |
| hit-0..3 | [VisceralBulletImpacts](https://freesound.org/people/u1769092/sounds/423301/) | u1769092 | CC0 | None required | public/assets/audio/hit-0..3.webm |
| head-0 | [Headshot](https://freesound.org/people/Pablobd/sounds/511194/) | Pablobd | CC0 | None required | public/assets/audio/head-0.webm |
| head-1 | [Headshot sound](https://freesound.org/people/MadPanCake/sounds/660769/) | MadPanCake | CC0 | None required | public/assets/audio/head-1.webm |
| hurt-0 | [Voice_AdultMale_PainGrunts_09](https://freesound.org/people/MrFossy/sounds/547209/) | MrFossy | CC0 | None required | public/assets/audio/hurt-0.webm |
| hurt-1 | [male_hurt9](https://freesound.org/people/micahlg/sounds/413186/) | micahlg | CC0 | None required | public/assets/audio/hurt-1.webm |
| hurt-2 | [GRUNT 2](https://freesound.org/people/vmgraw/sounds/257709/) | vmgraw | CC0 | None required | public/assets/audio/hurt-2.webm |
| slash-0 | [Knife slice](https://freesound.org/people/NeoSpica/sounds/504610/) | NeoSpica | CC0 | None required | public/assets/audio/slash-0.webm |
| slash-1 | [Swish Swipe Short](https://freesound.org/people/Qvantor/sounds/877976/) | Qvantor | CC0 | None required | public/assets/audio/slash-1.webm |
| stab-0 | [Large Swede Stab with Whoosh](https://freesound.org/people/minituffy/sounds/385966/) | minituffy | CC0 | None required | public/assets/audio/stab-0.webm |
| stabhit-0 | [Slicing through flesh](https://freesound.org/people/NeoSpica/sounds/504615/) | NeoSpica | CC0 | None required | public/assets/audio/stabhit-0.webm |
| stabhit-1 | [Bloody Blade 2](https://freesound.org/people/Kreastricon62/sounds/323526/) | Kreastricon62 | CC0 | None required | public/assets/audio/stabhit-1.webm |
| spin-0 | [Flying Blade](https://freesound.org/people/loudernoises/sounds/334167/) | loudernoises | CC0 | None required | public/assets/audio/spin-0.webm |
| spin-1 | [Schwing 1](https://freesound.org/people/magnuswaker/sounds/524215/) | magnuswaker | CC0 | None required | public/assets/audio/spin-1.webm |
| draw-0 | [Drawing knife](https://freesound.org/people/NeoSpica/sounds/504609/) | NeoSpica | CC0 | None required | public/assets/audio/draw-0.webm |
| draw-1 | [Unsheathe Blade](https://freesound.org/people/Blazewasbored/sounds/655341/) | Blazewasbored | CC0 | None required | public/assets/audio/draw-1.webm |
