import {readdirSync,readFileSync,writeFileSync} from 'node:fs'
const quaternius=JSON.parse(readFileSync(new URL('./quaternius-sources.json',import.meta.url),'utf8'))
const sourcedModels=Object.entries(quaternius).flatMap(([bundle,models])=>Object.entries(models).map(([name,source])=>
  '| '+name+' (['+source.name+']('+source.page+')) | Quaternius | CC0 | None required | public/assets/'+bundle+'.glb |'))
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

The city, supplies and weapons bundles contain original models. The props, vehicles, weapons and infected bundles also contain Quaternius models adapted in Blender. These six bundles use Y-up in meters and pass dedup, prune, weld and Meshopt compression. The infected bundle carries no textures: the Quaternius palette atlas is resampled into vertex colours. Click a model name for its Eevee sheet.

| Asset | Bundle | Triangles | LOD1 |
| --- | --- | ---: | ---: |
${rows.join('\n')}

Each weapon keeps \`<id>_mag\` and \`<id>_slide\` as separate nodes for reload and fire motion. On the revolver they are the cylinder and the hammer, on the LMG the ammo box and bolt. In the infected bundle each archetype has its own Quaternius rig (\`<Name>Rig\`) with idle, walk, run, two attacks, hit, stagger and two deaths named \`<Name>/<clip>\`. Web Audio PCM synthesis lives under src/audio/synth. The flash and particles are runtime effects in src/render.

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

The 1K diffuse map was converted to grayscale, resized to 256 × 256, and encoded as WebP. The renderer tiles it into the existing road atlas beneath the original road markings, sidewalks and stains.

To rebuild the sourced street models, run \`npm run assets -- vehicles props\`. The pipeline caches and verifies the listed CC0 downloads, fits their pivots and sizes to Deadshift's existing street placements, adds weathering and fictional medical livery, and exports the full meshes and LOD1s. The street models from the Zombie Apocalypse Kit are licensed [CC0 by Quaternius](https://quaternius.com/packs/zombieapocalypsekit.html).

The five infected archetypes use three rigged, animated zombies from the same [Zombie Apocalypse Kit](https://quaternius.com/packs/zombieapocalypsekit.html). Quaternius' pack page gives the licence as CC0 1.0. The pack's Google Drive download was over quota, so tools/quaternius-sources.json pins the identical GLBs on the GDevelop asset store mirror (asset-resources.gdevelop.io). The store also lists them as CC0 by Quaternius, and each has a SHA-256 checksum. poly.pizza labels its Zombie Basic upload CC0 1.0 ([VlXjG0N8Eg](https://poly.pizza/m/VlXjG0N8Eg)), but it labels its Zombie Chubby and Zombie Arm uploads CC-BY 3.0 ([22K0aSZkHV](https://poly.pizza/m/22K0aSZkHV), [KaVJET0WHx](https://poly.pizza/m/KaVJET0WHx)). The author's pack page and the mirror both give CC0, so CC0 applies. The kit's fourth zombie, Zombie Ribcage, is unused because it is a legless crawler without a head bone.

To rebuild them, run \`npm run assets -- infected\`. tools/blender/infected.py hands the verified downloads to tools/blender/quaternius_infected.py, which builds each archetype in five steps:

1. It keeps the source rig as \`<Name>Rig\`, renames Torso to Chest and adds an unweighted \`Skull\` bone at the cranium centre for headshots.
2. It joins the kit meshes, resamples the palette atlas into vertex colours, repaints the skin per archetype with mottling, bruising, dirt and dried blood, and moves the eyes to an emissive \`<Name>Glow\` material.
3. It decimates the result to budget and makes a 40% LOD1.
4. It scales the rig to height and stretches width and depth: a lanky Runner, a bloated Tank and a narrow Spitter.
5. It maps the kit clips: Idle, Walk, Run (Run_Arms for the Runner), Punch to attack1, HitReact to hit_front and Death to death1. attack2 keeps Run_Attack's upper body over the Idle stance. stagger is HitReact slowed to 1.6×, and death2 is Death mirrored and turned 48° so the body lands on a diagonal.

The hit volumes in src/sim/enemy.ts (\`hit\`) were calibrated against the build's printed skull centre, head reach, shoulder line and torso reach. tests/quaternius-zombies.mjs checks them per archetype.

The pistol, shotgun, rifle, SMG, sniper, revolver and burst viewmodels use guns from Quaternius' Ultimate Gun Pack. Each poly.pizza page listed above gives the license as CC0 1.0. To rebuild them, run \`npm run assets -- weapons\`. tools/blender/weapons.py merges each verified download and turns it barrel-forward. It scales the gun, puts the bore at the muzzle-flash height and centres the pistol grip on the original grip point. The generated hands are then rotated to the grip's rake. Magazines and slides are split from the source's own loose parts: rifle, SMG and bullpup magazines, the revolver's cylinder and hammer, the shotgun's pump, and the charging handles and bolt handle. The pistol's slide comes with its sights, and its magazine baseplate is cut from the grip at a horizontal plane and capped. Source colours become vertex colours on the shared weapon material, so the guns carry no textures. Where the source lacks a part, a small generated piece fills in. These are the pistol magazine body hidden in the grip, the shotgun's loading shell, the sniper's box magazine and the bullpup's reflex sight. The bullpup's rail teeth are removed to stay under 4k triangles. The pack has no realistic light machine gun, so the LMG remains the original generated model.
`)
