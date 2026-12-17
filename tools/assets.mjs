import {execFileSync} from 'node:child_process'
import {mkdirSync,readdirSync,existsSync} from 'node:fs'
import {join} from 'node:path'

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
  if(!process.env.POST_ONLY)
    execFileSync(blenderPath(),['--background','--factory-startup','--python-exit-code','1','--python','tools/blender/'+name+'.py','--','--out',input,...(process.env.NO_PREVIEW?['--no-preview']:[])],{stdio:'inherit'})
  for(const op of ['dedup','prune','weld','meshopt']){
    const output=op==='meshopt'?'public/assets/'+name+'.glb':'.cache/'+name+'-'+op+'.glb'
    execFileSync(process.execPath,['node_modules/@gltf-transform/cli/bin/cli.js',op,input,output],{stdio:'inherit'})
    input=output
  }
}
