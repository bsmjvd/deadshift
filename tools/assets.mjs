import {execFileSync} from 'node:child_process'
import {mkdirSync,readdirSync,existsSync} from 'node:fs'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join,dirname} from 'node:path'

const sources=JSON.parse(await readFile(new URL('./quaternius-sources.json',import.meta.url),'utf8'))
// The infected are built from CC0 MakeHuman data plus Quaternius UAL and CMU motion capture.
const realistic=JSON.parse(await readFile(new URL('./realistic-sources.json',import.meta.url),'utf8'))
const sourceDir='.cache/quaternius'
const hash=data=>createHash('sha256').update(data).digest('hex')
// Downloads are untrusted data: pinned by sha256, kept under .cache and only ever opened by Blender's importers.
// `file` (relative to .cache) keeps multi-file sources such as a glTF with its .bin and textures together.
async function fetchSources(bundle,list=sources){
  await mkdir(sourceDir,{recursive:true})
  await Promise.all(Object.entries(list[bundle]).map(async ([name,{url,sha256,file}])=>{
    const path=file?join('.cache',file):join(sourceDir,name+'.glb')
    if(existsSync(path)&&hash(await readFile(path))===sha256)return
    await mkdir(dirname(path),{recursive:true})
    // files2.makehumancommunity.org refuses requests without a browser User-Agent.
    const response=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) deadshift-assets'}})
    if(!response.ok)throw new Error('Could not download '+name+' ('+response.status+')')
    const data=Buffer.from(await response.arrayBuffer())
    if(hash(data)!==sha256)throw new Error('Source checksum mismatch for '+name)
    await writeFile(path,data)
  }))
}

function blenderPath(){
  if(process.env.BLENDER) return process.env.BLENDER
  for(const root of [process.env.LOCALAPPDATA+'/Programs', 'C:/Program Files/Blender Foundation']){
    if(!existsSync(root)) continue
    for(const dir of readdirSync(root).sort().reverse()){
      const exe=join(root,dir,'blender.exe')
      if(/blender/i.test(dir) && existsSync(exe)) return exe
    }
  }
  return 'blender'
}
mkdirSync('.cache',{recursive:true})
mkdirSync('public/assets',{recursive:true})
const names=process.argv.slice(2)
for (const name of names.length?names:['weapons','infected','supplies','vehicles','city','props']){
  let input='.cache/'+name+'.glb'
  if(!process.env.POST_ONLY){
    const options=[]
    if(sources[name]){
      await fetchSources(name)
      options.push('--quaternius',sourceDir,'--cache','.cache')
    }
    if(realistic[name]){
      await fetchSources(name,realistic)
      options.push('--realistic','.cache/realistic')
    }
    if(process.env.NO_PREVIEW)options.push('--no-preview')
    execFileSync(blenderPath(),['--background','--factory-startup','--python-exit-code','1','--python','tools/blender/'+name+'.py','--','--out',input,...options],{stdio:'inherit'})
  }
  // Textured bundles also re-encode their images as WebP (EXT_texture_webp, decoded by three's GLTFLoader).
  const ops=name==='weapons'?['dedup','prune','weld','webp','meshopt']:['dedup','prune','weld','meshopt']
  for(const op of ops){
    const output=op==='meshopt'?'public/assets/'+name+'.glb':'.cache/'+name+'-'+op+'.glb'
    execFileSync(process.execPath,['node_modules/@gltf-transform/cli/bin/cli.js',op,input,output],{stdio:'inherit'})
    input=output
  }
}
