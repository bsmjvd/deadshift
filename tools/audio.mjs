// Fetch the CC0 recordings, check them against pinned hashes, then trim, level and encode
// each clip to mono Opus in public/assets/audio/. Needs ffmpeg on PATH (or $FFMPEG).
// Every source is the HQ preview of a Freesound sound licensed Creative Commons 0.
// Downloads are only ever read by ffmpeg. Nothing in them is executed.
import {spawnSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join} from 'node:path'

const ffmpeg=process.env.FFMPEG||'ffmpeg'
// Freesound id: [author, preview path, sha256 of the HQ preview mp3]
const sources={
  427592:['michorvath','427/427592_3094998','8b7f20ce7c150556c49ad11bfbd0e014a68666991b5b3c063e47020d211a92b8'], // 9mm pistol shot
  427595:['michorvath','427/427595_3094998','97a8f4893b910e3f43f3ccfcc5ea872af1da917937346f14b4114a74f1974c46'], // 20 gauge shotgun gunshot
  427596:['michorvath','427/427596_3094998','000843aa0f9909d0edadeb48d4107e6ecb00842689f339e27c38399b7290d211'], // AR15 rifle shot
  855654:['serøutōnin--deprivəd','855/855654_7157894','ab528d8a2619958ed9e60637b0c4dd053ad47b6a78a84c586c72e7fad0be72f2'], // Automatic rifle shot once, punchy
  855655:['serøutōnin--deprivəd','855/855655_7157894','7df5318ce9ef1c75500ffd21d0e1e980bfdebf9b60ee64452871ef3a28717225'], // Automatic rifle shot once, metallic
  855597:['qubodup','855/855597_71257','346efbc28ced8a34d37a527954c2a13f204c35e8eb33b2d3fb9ecb28b0dabc52'], // Barrett M82A1 sniper shot
  683186:['Shark_Anthony','683/683186_3692246','26562dda556fdf80f902055cd4fa4b3f1af1bcae02ad030a556c9c0e2cbfc7b1'], // 357 Magnum revolver gunshot
  865994:['db465','865/865994_19132311','bcac15c1bdd1d0fd847643c50fba242436b3742590dc5288e432738d0daac0ea'], // m249_fire
  555411:['tonsil5','555/555411_8247784','f1173627c71f8212dfdb3eae9342ac92314744f0638adca8d6670e1892fbbad3'], // Zombie Death 2
  555412:['tonsil5','555/555412_8247784','2dc51fafc3e1baeca6935e5e7221ab7ab0ee76da5da405e2cea0d84e4beb015b'], // Zombie Death 1
  555413:['tonsil5','555/555413_8247784','4763bf4a85f49c4664e7db1bcc88368d216d86279231fbe0a70ea087f3291882'], // Zombie Growl 4
  555414:['tonsil5','555/555414_8247784','50b756aec5b3e0a25d6d4f8b341ee3ae904dedef8586a5606570c44a50a7600d'], // Zombie Growl 3
  555415:['tonsil5','555/555415_8247784','5caf06acdd1c0e13deae4ec24aecb9b092d750845719118d90da8c677a31cfa3'], // Zombie Growl 2
  555416:['tonsil5','555/555416_8247784','14248b594639960c27d198be36ed969be6728674606be534c7ea1035a5184b56'], // Zombie Growl 1
  555417:['tonsil5','555/555417_8247784','79af71c1dc77d292a1c5f84163d07880f8090d203ae86e79247e090173331681'], // Zombie Growl 5
  555424:['tonsil5','555/555424_8247784','982f340a1502e37d9720cd35ced8815b36506691147c6c80934d283457f026fc'], // Zombie Pain 1
  518155:['Lukeo135','518/518155_9271584','6b3ad80da9b698632e5a812885b3a8452fc0501fbadd046bc23733c8a65985b3'], // Zombie Bite
  560590:['angelkunev','560/560590_245685','50e659a1882835c0642e3169c29cd735a3d2430808900499334eaae40c5ea822'], // Z-Fem 04b - Attack
  641406:['Go2SleepD','641/641406_11606438','01b76ae20953c3b45a4c7eb9f6278cdb69d09f3c03b9b1b42ecabede139fbaf1'], // Zombie_Bite1
  245223:['Thanra','245/245223_2534855','d652a1d0fbaaa8e4bfc323017c835003438f0f269ff91cdb3ffc3aa33ca12d0f'], // zombie roar
  489901:['NicknameLarry','489/489901_10418401','58e3d694056402f6f3efea79b18f5c40f86eae3478b445dee65aeeb201cd2906'], // Scary Monster Roar #2
  568598:['TheSoundBandit','568/568598_9795846','527ea45c2be270b2000f764bdc4d043b02ba1d0bce1b57183a10577d82b6e107'], // spit
  459964:['florianreichelt','459/459964_6253486','a212ad7c507cfae371b92568c511e82e03c7014006ac0cd6704a07c67f9ad486'], // Footsteps on concrete
  777606:['YannSauvin','777/777606_6921828','7728f2f483a569a63ae1b90064804067adfb2d8a0d52e5992eb1d5873e77037c'], // Footsteps boots run on asphalt
  396331:['nioczkus','396/396331_932959','59756e1f74b0ce181822f46c744de57474309e6b64248c00083d75caf951dc1b'], // 1911 Reload
  363167:['SamsterBirdies','363/363167_5487341','850597295be377d71de50915c047a8dc773606e5203b1f24b0e596298adcaafc'], // Mag reload
  405538:['nebulasnails','405/405538_2723982','74ac449c734ebc325e831b207f0d92d65d3ffbbba84ca5c3628856e49127007a'], // Pistol Cock
  388819:['nioczkus','388/388819_932959','6fed2e910704f6999a685dfbf305146ee0d54bd44cc85f47ff5a90cced34aa1a'], // Holster Pistol
  674568:['serøutōnin--deprivəd','674/674568_7157894','6700946539de625cafa82a8f8a9ba54f49abcb768430b482e85ed8e95ccdd549'], // 9mm handgun dry fired
  725402:['serøutōnin--deprivəd','725/725402_7157894','166bc2304f80393a25983102e4c418e87a83c4975ec640f0d256b69fe2f2d477'], // Rifle dry fired once
  620929:['Metrolynn','620/620929_6493174','b44f6210989bd833c95fd5bf4393af9f239b8cc3d8cf32a08b22c7df94a1e98b'], // Empty shotgun shells bouncing
  423301:['u1769092','423/423301_8202639','3bd83fa8dd802fd77aa1b827c2a32d666225a990b10cdba9f4b2d31590ed255e'], // VisceralBulletImpacts
  511194:['Pablobd','511/511194_5701403','8673938a619cb0bd3ce31dfdb90ae0a597230a6db24244d93a90848d10605ea0'], // Headshot
  660769:['MadPanCake','660/660769_5334162','56f4e6988d816fd99e680ecf9f1552bacf98c14643e636326d0223db92d52e37'], // Headshot sound
  547209:['MrFossy','547/547209_129727','0aeee713079cd7e3b2578a0748cf4b63d20ac0c8fd302027b5850a8a8d1b7e83'], // Adult male pain grunt 09
  413186:['micahlg','413/413186_8090574','88e40d16387f047548024d692ea95ae3af1e5064b2205aa386c3cacbaa63c390'], // male_hurt9
  257709:['vmgraw','257/257709_4028838','dacb4d6abddb7f8fb526f522b712ad68c6c949ce30299de9850e0759b2afad7b'], // GRUNT 2
  // Wraith Karambit: slashes, a stab, wet stab hits, the inspect spin and the draw.
  504610:['NeoSpica','504/504610_7704891','34525e97c302ab7ed39e281c5f2e085ac84dfe482258edaa47d9beeef81de3f1'], // Knife slice
  877976:['Qvantor','877/877976_19512113','5418599c6bb129bb6029a063c7b1ff84abd365b3829555d7db8fc9269785753b'], // Swish Swipe Short
  385966:['minituffy','385/385966_4705955','e5ec87f9a1a1cf5a94b5f20d0f743da999e513799d8e91c626f23ba68d069847'], // Large Swede Stab with Whoosh
  504615:['NeoSpica','504/504615_7704891','f8e3d47aa24053707ac879fbb1c2760d577ee56ba8b9869ddf09eadafcdc4bed'], // Slicing through flesh
  323526:['Kreastricon62','323/323526_4336114','42f16fc3e230066399282c90187e83d20fecd851f32cdf1553b9a9e1225dcb98'], // Bloody Blade 2
  334167:['loudernoises','334/334167_5859881','fcbb60e2e485a4f28a21387e99908d56a6087359b342d4a35249d2a06260095f'], // Flying Blade
  524215:['magnuswaker','524/524215_11537497','ae5f754ea1990b1a3b6298e4356934ef82ec42ac036fc10503dafa31e77ec6a3'], // Schwing 1
  504609:['NeoSpica','504/504609_7704891','0a50ead6ebc26c39947e97852b0bb76c5db1676b08ce86f410deb77c594847b8'], // Drawing knife
  655341:['Blazewasbored','655/655341_11221455','ff6dfc932e648a9d8fbd8b257938dadca636d2c7de0f36cbf35abcd4b7e7ca6b'], // Unsheathe Blade
}
// [cue, source id, start (s) or null to skip leading silence, length (s), target RMS (dBFS), delay (s)]
// Variants of a cue become <cue>-0.webm, <cue>-1.webm ... in list order.
const clips=[
  ['pistol',427592,null,.75,-15],
  ['shotgun',427595,null,.9,-13],
  ['rifle',427596,null,.8,-14],
  ['smg',855654,null,.42,-16],
  ['sniper',855597,null,1.2,-13],
  ['revolver',683186,null,.65,-13.5],
  ['burst',855655,null,.5,-15.5],
  ['lmg',865994,null,.5,-14.5],
  ...[555416,555415,555414,555413,555417].map(id=>['growl',id,null,2.1,-21]),
  ...[518155,641406,560590].map(id=>['bite',id,null,.6,-18]),
  ...[555411,555412,555424].map(id=>['death',id,null,1.1,-19]),
  ['roar',245223,null,3.2,-15],
  ['roar',489901,null,2.4,-15],
  ['volley',568598,null,.7,-18],
  // Walking steps on concrete, sliced from one take.
  ...[8.72,12.68,15.01,15.97,18.17].map(t=>['foot',459964,t,.3,-27]),
  // Sprinting boots on asphalt.
  ...[1.48,2.1,3.3,3.63,5.85].map(t=>['run',777606,t,.27,-24]),
  ['reload',396331,null,.55,-21],
  ['reload',363167,1.4,1.1,-21],
  ['switch',405538,null,.5,-23],
  ['switch',388819,null,.45,-23],
  ['empty',674568,null,.2,-21],
  ['empty',725402,null,.3,-21],
  // A casing lands a moment after the shot.
  ...[.05,.24,.4].map(t=>['shell',620929,t,.18,-31,.2]),
  ...[.09,.38,1.13,1.47].map(t=>['hit',423301,t,.26,-20]),
  ['head',511194,null,.55,-17],
  ['head',660769,null,.3,-17],
  ...[547209,413186,257709].map(id=>['hurt',id,null,.5,-18]),
  // Knife (Wraith Karambit): two slash whooshes, the stab thrust, two wet stab hits, the inspect spin and the draw.
  ['slash',504610,.02,.4,-16],
  ['slash',877976,0,.3,-16],
  ['stab',385966,.17,.36,-15],
  ['stabhit',504615,.04,.46,-14],
  ['stabhit',323526,.03,.44,-14],
  ['spin',334167,1.5,.8,-19],
  ['spin',524215,0,.62,-17],
  ['draw',504609,0,.52,-17],
  ['draw',655341,0,.4,-16],
]

const root='.cache/audio-src',work='.cache/audio-work',out='public/assets/audio'
const hash=data=>createHash('sha256').update(data).digest('hex')
// ffmpeg reports on stderr.
function run(args){
  const r=spawnSync(ffmpeg,['-hide_banner','-nostats','-y',...args],{encoding:'utf8'})
  if(r.status)throw new Error('ffmpeg failed: '+r.stderr.slice(-400))
  return r.stderr
}
function levels(file){
  const r=run(['-i',file,'-af','volumedetect','-f','null','-'])
  const [,h,m,s]=r.match(/Duration: (\d+):(\d+):([\d.]+)/)
  return {peak:+r.match(/max_volume: (\S+) dB/)[1],rms:+r.match(/mean_volume: (\S+) dB/)[1],duration:+h*3600+ +m*60+ +s}
}

async function fetchSource(id){
  const [,path,sha256]=sources[id]
  const dir=join(root,String(id)),file=join(dir,'source.mp3')
  if(existsSync(file)&&hash(await readFile(file))===sha256)return file
  await mkdir(dir,{recursive:true})
  const response=await fetch('https://cdn.freesound.org/previews/'+path+'-hq.mp3')
  if(!response.ok)throw new Error('Could not download '+id+' ('+response.status+')')
  const data=Buffer.from(await response.arrayBuffer())
  if(hash(data)!==sha256)throw new Error('Source checksum mismatch for '+id)
  await writeFile(file,data)
  return file
}

await mkdir(work,{recursive:true})
await rm(out,{recursive:true,force:true})
await mkdir(out,{recursive:true})
for(const id of Object.keys(sources))await fetchSource(id)
const count={},rows=[]
for(const [cue,id,start,length,target,delay=0] of clips){
  const n=count[cue]=(count[cue]??-1)+1,name=cue+'-'+n
  const cut=start==null
    ?'silenceremove=start_periods=1:start_threshold=-42dB:start_silence=0.004,atrim=duration='+length
    :'atrim=start='+start+':duration='+length+',afade=t=in:d=0.004'
  const fade=Math.min(.25,length*.45)
  const wav=join(work,name+'.wav')
  run(['-i',join(root,String(id),'source.mp3'),'-af',cut+',asetpts=PTS-STARTPTS,afade=t=out:st='+(length-fade).toFixed(3)+':d='+fade.toFixed(3)+(delay?',adelay='+delay*1000:''),'-ac','1','-ar','48000',wav])
  const before=levels(wav)
  // Match the target loudness. A limiter holds the transient peaks under -1.5 dBFS, so
  // peaky shots lose level to it. Make up the loss over a few passes.
  const limited=join(work,name+'-level.wav')
  let gain=target-before.rms
  for(let pass=0;pass<4;pass++){
    run(['-i',wav,'-af','volume='+gain.toFixed(2)+'dB,alimiter=limit=0.84:attack=1:release=40:level=false:latency=1',limited])
    const miss=target-levels(limited).rms
    if(Math.abs(miss)<.4)break
    gain+=miss
  }
  const file=join(out,name+'.webm')
  run(['-i',limited,'-map_metadata','-1','-c:a','libopus','-b:a','40k','-ac','1','-f','webm',file])
  const after=levels(file)
  rows.push([name,id,after.duration.toFixed(2),after.peak.toFixed(1),after.rms.toFixed(1),(await readFile(file)).length])
}
console.log('clip           source  dur(s)  peak(dB)  rms(dB)  bytes')
for(const r of rows)console.log(r[0].padEnd(14),String(r[1]).padEnd(7),r[2].padStart(6),r[3].padStart(9),r[4].padStart(8),String(r[5]).padStart(6))
console.log('total',rows.reduce((s,r)=>s+r[5],0),'bytes in',rows.length,'clips')
console.log('variants',JSON.stringify(Object.fromEntries(Object.entries(count).map(([k,n])=>[k,n+1]))))
