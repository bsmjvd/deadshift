# Asset inventory

The city, supplies and weapons bundles contain original models. The props, vehicles, weapons and infected bundles also contain Quaternius models adapted in Blender. These six bundles use Y-up in meters and pass dedup, prune, weld and Meshopt compression. The infected bundle carries no textures: the Quaternius palette atlas is resampled into vertex colours. Click a model name for its Eevee sheet.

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
| [Boss](asset-previews/Boss.png) | infected.glb | 5670 | 2268 |
| [Runner](asset-previews/Runner.png) | infected.glb | 5800 | 2320 |
| [Spitter](asset-previews/Spitter.png) | infected.glb | 5799 | 2319 |
| [Tank](asset-previews/Tank.png) | infected.glb | 5799 | 2319 |
| [Walker](asset-previews/Walker.png) | infected.glb | 5800 | 2320 |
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
| [pistol](asset-previews/pistol.png) | weapons.glb | 1960 | 779 |
| [shotgun](asset-previews/shotgun.png) | weapons.glb | 2246 | 896 |
| [rifle](asset-previews/rifle.png) | weapons.glb | 3126 | 1248 |
| [smg](asset-previews/smg.png) | weapons.glb | 2762 | 1103 |
| [sniper](asset-previews/sniper.png) | weapons.glb | 3006 | 1199 |
| [revolver](asset-previews/revolver.png) | weapons.glb | 2202 | 878 |
| [burst](asset-previews/burst.png) | weapons.glb | 3842 | 1533 |
| [lmg](asset-previews/lmg.png) | weapons.glb | 3844 | 1534 |

Each weapon keeps `<id>_mag` and `<id>_slide` as separate nodes for reload and fire motion. On the revolver they are the cylinder and the hammer, on the LMG the ammo box and bolt. In the infected bundle each archetype has its own Quaternius rig (`<Name>Rig`) with idle, walk, run, two attacks, hit, stagger and two deaths named `<Name>/<clip>`. Web Audio PCM synthesis lives under src/audio/synth. The flash and particles are runtime effects in src/render.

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
| ZombieBasic ([Zombie Basic, used for Walker and Runner](https://quaternius.com/packs/zombieapocalypsekit.html)) | Quaternius | CC0 | None required | public/assets/infected.glb |
| ZombieChubby ([Zombie Chubby, used for Tank and Spitter](https://quaternius.com/packs/zombieapocalypsekit.html)) | Quaternius | CC0 | None required | public/assets/infected.glb |
| ZombieArm ([Zombie Arm, used for Boss](https://quaternius.com/packs/zombieapocalypsekit.html)) | Quaternius | CC0 | None required | public/assets/infected.glb |
| pistol ([Pistol](https://poly.pizza/m/J3i9KDQ3kt)) | Quaternius | CC0 | None required | public/assets/weapons.glb |
| shotgun ([Shotgun](https://poly.pizza/m/ZmPTnh7njL)) | Quaternius | CC0 | None required | public/assets/weapons.glb |
| rifle ([Assault Rifle](https://poly.pizza/m/Bgvuu4CUMV)) | Quaternius | CC0 | None required | public/assets/weapons.glb |
| smg ([Submachine Gun](https://poly.pizza/m/nsP3JukU73)) | Quaternius | CC0 | None required | public/assets/weapons.glb |
| sniper ([Sniper Rifle](https://poly.pizza/m/TKaBjAEofL)) | Quaternius | CC0 | None required | public/assets/weapons.glb |
| revolver ([Revolver](https://poly.pizza/m/9C26wSpMS0)) | Quaternius | CC0 | None required | public/assets/weapons.glb |
| burst ([Bullpup](https://poly.pizza/m/iKAlIbHUFD)) | Quaternius | CC0 | None required | public/assets/weapons.glb |

The 1K diffuse map was converted to grayscale, resized to 256 × 256, and encoded as WebP. The renderer tiles it into the existing road atlas beneath the original road markings, sidewalks and stains.

To rebuild the sourced street models, run `npm run assets -- vehicles props`. The pipeline caches and verifies the listed CC0 downloads, fits their pivots and sizes to Deadshift's existing street placements, adds weathering and fictional medical livery, and exports the full meshes and LOD1s. The street models from the Zombie Apocalypse Kit are licensed [CC0 by Quaternius](https://quaternius.com/packs/zombieapocalypsekit.html).

The five infected archetypes use three rigged, animated zombies from the same [Zombie Apocalypse Kit](https://quaternius.com/packs/zombieapocalypsekit.html). Quaternius' pack page gives the licence as CC0 1.0. The pack's Google Drive download was over quota, so tools/quaternius-sources.json pins the identical GLBs on the GDevelop asset store mirror (asset-resources.gdevelop.io). The store also lists them as CC0 by Quaternius, and each has a SHA-256 checksum. poly.pizza labels its Zombie Basic upload CC0 1.0 ([VlXjG0N8Eg](https://poly.pizza/m/VlXjG0N8Eg)), but it labels its Zombie Chubby and Zombie Arm uploads CC-BY 3.0 ([22K0aSZkHV](https://poly.pizza/m/22K0aSZkHV), [KaVJET0WHx](https://poly.pizza/m/KaVJET0WHx)). The author's pack page and the mirror both give CC0, so CC0 applies. The kit's fourth zombie, Zombie Ribcage, is unused because it is a legless crawler without a head bone.

To rebuild them, run `npm run assets -- infected`. tools/blender/infected.py hands the verified downloads to tools/blender/quaternius_infected.py, which builds each archetype in five steps:

1. It keeps the source rig as `<Name>Rig`, renames Torso to Chest and adds an unweighted `Skull` bone at the cranium centre for headshots.
2. It joins the kit meshes, resamples the palette atlas into vertex colours, repaints the skin per archetype with mottling, bruising, dirt and dried blood, and moves the eyes to an emissive `<Name>Glow` material.
3. It decimates the result to budget and makes a 40% LOD1.
4. It scales the rig to height and stretches width and depth: a lanky Runner, a bloated Tank and a narrow Spitter.
5. It maps the kit clips: Idle, Walk, Run (Run_Arms for the Runner), Punch to attack1, HitReact to hit_front and Death to death1. attack2 keeps Run_Attack's upper body over the Idle stance. stagger is HitReact slowed to 1.6×, and death2 is Death mirrored and turned 48° so the body lands on a diagonal.

The hit volumes in src/sim/enemy.ts (`hit`) were calibrated against the build's printed skull centre, head reach, shoulder line and torso reach. tests/quaternius-zombies.mjs checks them per archetype.

The pistol, shotgun, rifle, SMG, sniper, revolver and burst viewmodels use guns from Quaternius' Ultimate Gun Pack. Each poly.pizza page listed above gives the license as CC0 1.0. To rebuild them, run `npm run assets -- weapons`. tools/blender/weapons.py merges each verified download and turns it barrel-forward. It scales the gun, puts the bore at the muzzle-flash height and centres the pistol grip on the original grip point. The generated hands are then rotated to the grip's rake. Magazines and slides are split from the source's own loose parts: rifle, SMG and bullpup magazines, the revolver's cylinder and hammer, the shotgun's pump, and the charging handles and bolt handle. The pistol's slide comes with its sights, and its magazine baseplate is cut from the grip at a horizontal plane and capped. Source colours become vertex colours on the shared weapon material, so the guns carry no textures. Where the source lacks a part, a small generated piece fills in. These are the pistol magazine body hidden in the grip, the shotgun's loading shell, the sniper's box magazine and the bullpup's reflex sight. The bullpup's rail teeth are removed to stay under 4k triangles. The pack has no realistic light machine gun, so the LMG remains the original generated model.

## Audio

Gunfire, zombie voices, footsteps and weapon foley are recordings from Freesound. Each sound page was checked to say Creative Commons 0 ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)) before download. The wave and clear tolls, the music bed and the city ambience stay synthesized in src/audio/synth/audio.ts, which also synthesizes any cue whose recording has not loaded.

`npm run audio` (tools/audio.mjs) downloads each Freesound HQ preview into its own folder under .cache/audio-src/, verifies its pinned SHA-256, then uses ffmpeg to trim, fade, level-match (RMS target plus a -1.5 dBFS limiter) and encode mono 40 kbps Opus WebM clips. The 50 clips total about 226 KB. A cue with several clips plays a random one each time.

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
