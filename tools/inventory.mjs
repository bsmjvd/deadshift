import {readdirSync,readFileSync,writeFileSync} from 'node:fs'
const quaternius=JSON.parse(readFileSync(new URL('./quaternius-sources.json',import.meta.url),'utf8'))
// Multi-file sources (a glTF with its .bin and textures) share a page and get one row.
const sourcedModels=Object.entries(quaternius).flatMap(([bundle,models])=>{
  const pages=new Map()
  for(const [name,source] of Object.entries(models)){
    const key=source.file?source.page:name
    if(!pages.has(key))pages.set(key,{name,source,files:0})
    pages.get(key).files++
  }
  return [...pages.values()].map(({name,source,files})=>source.file
    ?'| '+source.name.replace(/ \(.*\)$/,'')+' | '+source.author+', ['+new URL(source.page).hostname+']('+source.page+') | '+source.license+' | None required | public/assets/'+bundle+'.glb ('+files+' pinned file'+(files>1?'s':'')+' under .cache/'+source.file.split('/')[0]+') |'
    :'| '+name+' (['+source.name+']('+source.page+')) | '+(source.author??'Quaternius')+' | '+(source.license??'CC0')+' | None required | public/assets/'+bundle+'.glb |')
})
// The realistic infected: one row per source family (MPFB2 data files and CMU trials are grouped).
const realistic=Object.values(JSON.parse(readFileSync(new URL('./realistic-sources.json',import.meta.url),'utf8')).infected)
const families=new Map()
for(const s of realistic){
  const key=s.name.startsWith('MPFB2')?'MPFB2':s.name.startsWith('CMU')?'CMU':s.name
  if(!families.has(key))families.set(key,[])
  families.get(key).push(s)
}
const infectedRows=[...families].map(([key,list])=>{
  const s=list[0]
  const name=key==='MPFB2'?'MPFB2 data: hm08 base mesh, game_engine rig and weights, '+(list.length-3)+' body targets'
    :key==='CMU'?'CMU motion capture trials '+list.map(x=>x.name.replace('CMU mocap ','')).join(', '):s.name
  const license=key==='CMU'?'Free for research and commercial use':'CC0 1.0'
  const attribution=key==='CMU'?'Requested: "The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217."':'None required'
  return '| '+name+' | '+s.author.replace(/, (CC0 1\.0|free for any use)$/,'')+', ['+new URL(s.page).hostname+']('+s.page+') | '+license+' | '+attribution+' | public/assets/infected.glb ('+list.length+' pinned file'+(list.length>1?'s':'')+' under .cache/realistic) |'
})
// The audio section is written by hand (tools/audio.mjs pins the clips); keep it across regenerations.
const previous=(()=>{try{return readFileSync('docs/ASSET_INVENTORY.md','utf8')}catch{return ''}})()
const audio=previous.includes('\n## Audio')?previous.slice(previous.indexOf('\n## Audio')):''
const rows=[]
for(const file of readdirSync('public/assets').filter(x=>x.endsWith('.glb'))){
  const b=readFileSync('public/assets/'+file)
  const g=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)))
  const triangles=n=>n?(g.meshes[n.mesh]?.primitives.reduce((s,p)=>s+g.accessors[p.indices].count/3,0)||0)+(n.children||[]).reduce((s,i)=>s+triangles(g.nodes[i]),0):0
  for(const n of g.nodes){
    const lod=g.nodes.find(x=>x.name===n.name+'_LOD1')
    if(!lod||!readdirSync('docs/asset-previews').includes(n.name+'.png'))continue
    rows.push('| ['+n.name+'](asset-previews/'+n.name+'.png) | '+file+' | '+triangles(n)+' | '+triangles(lod)+' |')
  }
}
writeFileSync('docs/ASSET_INVENTORY.md',`# Asset inventory

The city and supplies bundles contain original models. The props and vehicles bundles also contain Quaternius models adapted in Blender, and the infected bundle is built from CC0 MakeHuman bodies with retargeted CC0 and CMU motion. The weapons bundle combines two Poly Haven guns, six guns modeled in Blender and forearms built from MakeHuman assets. These six bundles use Y-up in meters and pass dedup, prune, weld and Meshopt compression; the weapons bundle also re-encodes its textures as WebP. Each infected archetype carries one baked 1024 albedo and one 512 normal map. Click a model name for its Eevee sheet.

| Asset | Bundle | Triangles | LOD1 |
| --- | --- | ---: | ---: |
${rows.join('\n')}

Each weapon keeps \`<id>_mag\` and \`<id>_slide\` as separate nodes for reload and fire motion, plus \`<id>_arm_r\` and \`<id>_arm_l\` (the forearms, counted in the weapon's triangles). On the revolver mag and slide are the cylinder (with its crane) and the hammer, on the sniper the box magazine and the bolt, on the shotgun the loading shell and the pump, on the LMG the ammo box and charging handle; the LMG also has \`lmg_cover\`. In the infected bundle each archetype has its own 54-bone MakeHuman game_engine rig (\`<Name>Rig\`) with idle, walk, run, two attacks, hit, stagger and two deaths named \`<Name>/<clip>\`. Web Audio PCM synthesis lives under src/audio/synth. The flash and particles are runtime effects in src/render.

## Baku Roadworker Walker

The roadworker appears as early as wave one and shares the Walker's stats and behavior. It uses a 16-bone rig, a 2,226-triangle mesh, vertex colors, and a separate emissive eye material. Its animation set includes idle, an in-place walk, two melee attacks, hit, stagger, and two death clips.

From the repository root, rebuild the GLB with Baku 0.7.5 using a dedicated session.

\`\`\`powershell
ba --session deadshift-roadworker session.reset
ba --session deadshift-roadworker script tools/blender/walker-baku.js --root .
ba --session deadshift-roadworker session.shutdown
\`\`\`

## Sourced assets

| Asset | Author and source | License | Attribution | Local file |
| --- | --- | --- | --- | --- |
| Asphalt 02 diffuse | Rob Tuytel, [Poly Haven](https://polyhaven.com/a/asphalt_02) | [CC0](https://polyhaven.com/license) | None required | [asphalt-02.webp](../public/assets/textures/asphalt-02.webp) |
${sourcedModels.join('\n')}
${infectedRows.join('\n')}

The 1K diffuse map was converted to grayscale, resized to 256 × 256, and encoded as WebP. The renderer tiles it into the existing road atlas beneath the original road markings, sidewalks and stains.

To rebuild the sourced street models, run \`npm run assets -- vehicles props\`. The pipeline caches and verifies the listed CC0 downloads, fits their pivots and sizes to Deadshift's existing street placements, adds weathering and fictional medical livery, and exports the full meshes and LOD1s. The street models from the Zombie Apocalypse Kit are licensed [CC0 by Quaternius](https://quaternius.com/packs/zombieapocalypsekit.html).

The five infected archetypes are built from CC0 human data rather than a zombie kit. tools/realistic-sources.json pins every download by URL and SHA-256 under .cache/realistic: the MakeHuman system assets zip (male_generic proxy body, skins, clothes, shoes and eyes; CC0 since September 2020), the hm08 base mesh, body targets and game_engine rig + weights from [MPFB2](https://github.com/makehumancommunity/mpfb2) (its LICENSE.md releases the base mesh, targets, rigs and weights as CC0), Quaternius' Universal Animation Library 1 and 2 [Standard] (each zip's License.txt is CC0 1.0), and five CMU motion-capture trials converted to BVH by Bruce Hahne ("CMU places no restrictions on the use of the original dataset"; CMU asks for the acknowledgment above). Zips are read as data; the OBJ, GLB and BVH files are only opened by Blender's importers, and the .proxy/.mhclo/.target/.json files are parsed as numbers. No MPFB add-on code is run.

To rebuild them, run \`npm run assets -- infected\`. tools/blender/infected.py hands the verified downloads to tools/blender/realistic_infected.py, which builds each archetype in six steps:

1. It shapes the hm08 base mesh with MakeHuman targets (lean Runner; muscular, bloated Tank; old, thin Spitter with a swollen double neck; huge Boss) and fits the male_generic proxy, the low-poly eyes and the MakeHuman garments to it through their vertex references. The Spitter's hospital gown is generated from the torso; the Boss gets a swollen right arm and fleshy growths.
2. It fits the 53-bone game_engine rig to the shaped mesh's joint helpers (bones renamed so none ends in \`_<digits>\`; spine_03 is \`Chest\`, head is \`Head\`), carries the MakeHuman weights to every proxy and adds an unweighted \`Skull\` bone at the cranium centre for headshots.
3. It tears the clothes (stretched-noise rips and holes over wounds, with blood-dark frayed rims), removes skin hidden under cloth, and paints the dead skin: drained pallor, lividity, veins, decay, sunken eyes, wounds and blood; the Spitter has acid-green bile stains.
4. It decimates hands, head and the rest to fixed shares of the budget (about 590 hand and 1,260 head triangles of 5,700; double for the Boss), keeps four weights per vertex, and makes a 40% LOD1.
5. Cycles bakes the high-detail meshes into one 1024 albedo and one 512 normal map per archetype; the eyes use a dim emissive \`<Name>Glow\` material.
6. It retargets the clips by world-space rotation deltas from a direction-aligned reference pose: idle, walk, attack (UAL2 Zombie_Idle_Loop, Zombie_Walk_Fwd_Loop, Zombie_Scratch and its mirror), run (UAL1 Jog/Sprint), hit_front (UAL1 Hit_Chest), stagger (CMU 104_13 stumble), death1 (UAL1 Death01; CMU 90_18 rug-pull fall for the Runner) and death2 (CMU 140_02 played backwards as a knee-buckle into a face-down fall, legs settling flat). The Walker walks with CMU 104_41 and the Spitter with CMU 120_22, both cut to their most seamless gait cycle. Death clips are ground-corrected frame by frame against the skinned mesh so the corpse ends on the ground.

The hit volumes in src/sim/enemy.ts (\`hit\`) were calibrated against the build's printed skull centre, head reach, shoulder line and torso reach. tests/realistic-zombies.mjs checks them per archetype, and that every corpse rests on the ground. docs/asset-previews/infected-deaths.png, infected-clips.png and infected-closeups.png are the build's review sheets.
## Weapons and arms

The pistol is Poly Haven's [Service Pistol](https://polyhaven.com/a/service_pistol) (wood-grip variant) and the sniper is Poly Haven's [Bolt Action Rifle 7.62](https://polyhaven.com/a/bolt_action_rifle_7_62), both by Mateusz Sadek under CC0, with their own 1K diffuse, AO/roughness/metal and normal maps. tools/quaternius-sources.json pins the 1K glTF, its .bin and every texture by URL and SHA-256; tools/assets.mjs keeps them under .cache/polyhaven/. tools/blender/weapons.py imports them with Blender's glTF importer, keeps the slide, magazine and bolt as their own nodes, splits the rifle's box magazine from the stock as a detachable magazine, drops the tape wrap, and decimates each gun to the 4k-triangle viewmodel budget.

No free realistic pump shotgun, carbine, SMG, revolver, bullpup or LMG was found, so tools/blender/guns.py models them in millimetres from extruded side profiles, lathed round parts and boolean cuts, with real proportions (M4-style carbine, MP5-style SMG, 870-style pump, 686-style revolver, bullpup with a holographic sight, M249-style LMG). tools/blender/gunkit.py unwraps each gun to one atlas and bakes its procedural PBR materials (blued and parkerized steel, anodized aluminium, polymer, wood, rubber, brass) in Cycles. The bake writes a 1024 base colour, 512 roughness and metallic maps and a 1024 normal map. The normal map rounds the edges with the Bevel node, and edge wear and cavity grime follow the same bevel and AO masks.

No ready-made realistic first-person arms exist under a free license, so tools/blender/arms.py builds them from the CC0 [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html). It takes the male_generic proxy's forearm and hand with the young caucasian male skin, pinned as one zip under .cache/makehuman/ and read only by Blender's OBJ importer. It generates a slim canvas field-jacket sleeve with a ribbed cuff lofted from the real forearm sections (280 triangles), puts the hand in a tactical glove (inflated 1.6 mm, dark shell, lighter palm, knuckle guard and wrist strap in the baked normal map), and decimates the arm to about 2,000 triangles while preserving the digits: of the 1,011 full-resolution digit vertices 546 survive, while the palm and wrist take the reduction. Skin and cloth bake onto one 1024 atlas, and the left arm mirrors the right. A code rig places the joints from the mesh itself: digits are found where geodesic rings split, and the wrist is the narrowest ring. Each weapon's hands are posed with authored finger angles and thumb adduction: pistol and revolver grips, a two-handed cup for handguns, a C-clamp support hand on the handguard or pump, and the off hand on each magazine or shell; the palm seats against the contact surface and digits open only as far as needed to clear the gun (BVH contact), so fingers wrap without clipping. The arm nodes are named \`<id>_arm_r\`/\`<id>_arm_l\` so the loadout thumbnails hide them.

The bullpup's holographic sight is an open window (no glass mesh); the game draws an unlit, unfogged, untonemapped red sprite reticle at the window plane, and its ADS offset brings the sight close to the eye. The arm elbows angle down toward the bottom corners so the forearms leave the first-person frame cleanly.

The melee [Wraith Karambit](asset-previews/knife.png) is an original design built in bpy by tools/blender/knife.py: a hawkbill blade with a stepped spine, pommel finger ring, gunmetal frame, stippled scales with hex screws, and a violet-blue emissive cutting bevel, spine inlay and ricasso disc. No third-party geometry or texture is used. It has a 1024 atlas (base colour, normal, emissive) and a 512 metallic-roughness map, with the emissive exported through KHR_materials_emissive_strength 3.5. Units are metres, glTF Y-up, origin at the grip centre. In the weapons bundle the \`knife\` root holds \`knife_frame\` (2,454 triangles) and the gloved \`knife_arm_r\` (1,999 triangles, the same MakeHuman arm asset as the guns); the bundle row therefore counts 4,453 triangles with the arm and the \`knife_LOD1\` → \`knife_frame_LOD1\` mesh at 980 (the arm is excluded from LOD1, like the guns). The viewmodel plays procedural slash, stab and inspect envelopes in src/render/viewmodel.ts driven by the sim's swing and inspect clocks (the GLB has no animation clips). \`node tools/assets.mjs knife\` runs the script standalone and post-processes it to \`public/assets/knife.glb\`, which the game does not load; the shipped asset is rebuilt through \`npm run assets -- weapons\`.

To rebuild the weapons, run \`npm run assets -- weapons\`. Reload, pump and bolt motions are data in src/render/motions.ts, played by src/render/viewmodel.ts.
${audio}`)
