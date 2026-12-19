import {execFileSync} from 'node:child_process'
import {mkdirSync,readdirSync,existsSync} from 'node:fs'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join} from 'node:path'

const sources=JSON.parse(await readFile(new URL('./quaternius-sources.json',import.meta.url),'utf8'))
const sourceDir='.cache/quaternius'
const hash=data=>createHash('sha256').update(data).digest('hex')
async function fetchSources(bundle){
  await mkdir(sourceDir,{recursive:true})
  await Promise.all(Object.entries(sources[bundle]).map(async ([name,{url,sha256}])=>{
    const path=join(sourceDir,name+'.glb')
    if(existsSync(path)&&hash(await readFile(path))===sha256)return
    const response=await fetch(url)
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
      options.push('--quaternius',sourceDir)
    }
    if(process.env.NO_PREVIEW)options.push('--no-preview')
    execFileSync(blenderPath(),['--background','--factory-startup','--python-exit-code','1','--python','tools/blender/'+name+'.py','--','--out',input,...options],{stdio:'inherit'})
  }
  for(const op of ['dedup','prune','weld','meshopt']){
    const output=op==='meshopt'?'public/assets/'+name+'.glb':'.cache/'+name+'-'+op+'.glb'
    execFileSync(process.execPath,['node_modules/@gltf-transform/cli/bin/cli.js',op,input,output],{stdio:'inherit'})
    input=output
  }
}
