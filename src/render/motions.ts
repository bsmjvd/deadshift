// Viewmodel motion data per weapon. Positions are metres and rotations radians (XYZ Euler offsets) in
// the weapon's own frame: +x right, +y up, +z back toward the camera. Nodes are `<id>_<node>` in
// weapons.glb; `gun` is the weapon node itself (its origin is the trigger hand's grip).
// A key is [t, anchor, x, y, z, rx, ry, rz]: at time t (0..1 of the reload, or of the shot interval for
// `cycle`) the node sits at anchor + (x, y, z). Anchors:
//   ''      the node's own rest position
//   'mag'   the current position of another node (evaluated earlier in the same list)
//   '*slide' a point in the moving part's local frame, including its rotation
//   '@mag'  that node's rest position
//   '+mag'  the node's own rest position moved by that node's current displacement (ride along)
//   '~'     where the off hand that holds the magazine (`arm_l_mag`, a child of the magazine) is now
// Two keys with the same t make an instant jump (a part swapped while hidden).
// Segments ease in and out. Tracks run in list order so later tracks can anchor to earlier ones.
// `hold` lists reload windows [from, to, ...] where the support fingers close around the magazine.
export type Key=readonly [number,string,number,number,number,number,number,number]
export type Track={node:string,keys:readonly Key[]}
// Tube-fed reload clips (see the shotgun) played per phase from the sim's shell count.
export type Tube={hold:readonly [number,number],raise:readonly Track[],insert:readonly Track[],pump:readonly Track[]}
export type Motion={
  tube?:Tube
  hip?:readonly [number,number,number]    // camera-space rest offset of the grip
  hipRot?:readonly [number,number,number] // extra rest rotation at the hip (XYZ radians)
  ads?:number                              // camera-space z of the grip when fully aimed (sights near the eye)
  drop?:number                             // sight line sits this far below the eye at ADS (6 o'clock hold); 0 for optics
  reticle?:readonly [number,number,number,number] // illuminated optic reticle: gun-space position and size (m)
  fire?:readonly [string,number,number,number,number,number,number] // node offset per unit of recoil kick
  hold:readonly number[]
  hideArm?:boolean                         // one-handed: arm_l only shows during the reload
  reload:readonly Track[]
  cycle?:readonly Track[]                  // after every shot: pump or bolt
}
type V=readonly number[]
const K=(t:number,anchor:string,p:V=[0,0,0],r:V=[0,0,0]):Key=>[t,anchor,p[0],p[1],p[2],r[0],r[1],r[2]]
const home=(t:number)=>K(t,'')
const scale=(v:V,s:number)=>v.map(x=>x*s)

// Detachable box magazine: cant the gun, the off hand strips the magazine and drops it out of view,
// brings a fresh one up and seats it. Then either the bolt catch (`catch`: the bolt was locked back
// on the empty magazine and runs home) or the charging handle (`rack`: pulled back and released).
type MagReload={tilt:V,lift:V,out:V,outRot:V,catch?:V,lock?:V,rack?:V,travel?:V}
function magazine(o:MagReload):Pick<Motion,'reload'|'hold'>{
  const arm:Key[]=[home(0),K(.065,'',[-.042,-.045,.035],[.14,-.18,-.18]),K(.15,'~'),K(.71,'~')]
  let slide:Key[]
  if(o.catch){
    arm.push(K(.765,'@mag',o.catch),K(.79,'@mag',[o.catch[0],o.catch[1]+.008,o.catch[2]]),home(.9),home(1))
    slide=[home(0),K(.1,'',o.lock),K(.785,'',o.lock),home(.806),home(1)]
  }else{
    const r=o.rack!
    arm.push(K(.775,'@slide',r),K(.79,'slide',r),K(.85,'slide',r),K(.89,'@slide',[r[0]-.045,r[1]-.025,r[2]+.07],[.13,-.2,-.15]),home(.97),home(1))
    slide=[home(0),home(.79),K(.85,'',o.travel),home(.875),home(1)]
  }
  return {
    hold:[.15,.71],
    reload:[
      {node:'gun',keys:[home(0),K(.15,'',o.lift,o.tilt),
        K(.28,'',scale(o.lift,.82),scale(o.tilt,1.06)),K(.48,'',scale(o.lift,.94),scale(o.tilt,.88)),
        K(.63,'',o.lift,o.tilt),K(.675,'',[o.lift[0]+.005,o.lift[1]+.009,o.lift[2]],[o.tilt[0]+.038,o.tilt[1],o.tilt[2]+.025]),
        K(.745,'',o.lift,o.tilt),
        K(.84,'',scale(o.lift,.5),scale(o.tilt,.45)),K(.92,'',[0,.004,.004],[.03,0,0]),home(1)]},
      {node:'mag',keys:[home(0),home(.16),K(.235,'',[0,-.069,.004]),K(.375,'',o.out,o.outRot),
        K(.45,'',[-.105,-.315,.07],[.24,-.18,-.18]),K(.57,'',[-.012,-.092,.012],[.12,-.05,-.04]),
        K(.61,'',[0,-.069,.004]),home(.671),home(1)]},
      {node:'slide',keys:slide},
      {node:'arm_l',keys:arm},
    ],
  }
}
// Shotgun (tube-fed): the sim drives three clips, each over its own 0..1. `raise` cants the loading port
// toward the off hand, `insert` thumbs in one shell and repeats once per missing shell, `pump` racks
// the action only when the tube was empty. The off hand holds the shell inside `insert`'s hold window.
const TILT=[-.02,.03,0],TILT_ROT=[.16,.05,-.6],POUCH=[-.06,-.26,.12],POUCH_HAND=[-.066,-.277,.12]
const tube:Tube={
  hold:[0,.73],
  raise:[
    {node:'gun',keys:[home(0),K(1,'',TILT,TILT_ROT)]},
    {node:'arm_l',keys:[home(0),K(1,'@mag',POUCH_HAND)]},
  ],
  insert:[
    {node:'gun',keys:[K(0,'',TILT,TILT_ROT),K(.55,'',[TILT[0],TILT[1]+.004,TILT[2]],TILT_ROT),K(1,'',TILT,TILT_ROT)]},
    {node:'mag',keys:[K(0,'',POUCH),K(.34,'',[-.006,-.055,.048],[.2,-.08,0]),K(.53,'',[0,-.026,.041],[.13,0,0]),K(.74,''),home(1)]},
    {node:'arm_l',keys:[K(0,'~'),K(.74,'~'),K(.83,'~',[-.018,-.031,.015],[.09,0,-.2]),K(1,'@mag',POUCH_HAND)]},
  ],
  pump:[
    {node:'gun',keys:[K(0,'',TILT,TILT_ROT),home(.35),K(.7,'',[0,.006,.008],[.07,0,0]),home(1)]},
    {node:'slide',keys:[home(0),home(.3),K(.55,'',[0,0,.085]),home(.85),home(1)]},
    {node:'arm_l',keys:[K(0,'@mag',POUCH_HAND),K(.3,'+slide'),K(.9,'+slide'),home(1)]},
  ],
}
// Centre the palm over the knob and follow its arc as the bolt turns.
const boltGrip=(t:number)=>K(t,'*slide',[.038,-.024,-.011])
const coverGrip=(t:number)=>K(t,'*cover',[-.035,-.026,.15])

const pump:Track[]=[
  {node:'slide',keys:[home(0),home(.2),K(.42,'',[0,0,.085]),home(.68),home(1)]},
  {node:'arm_l',keys:[home(0),K(.2,'+slide'),K(.68,'+slide'),home(1)]},
]

export const motions:Record<string,Motion>={
  pistol:{
    ads:-.36,
    hip:[.11,-.155,-.4],hipRot:[0,.06,.04],
    fire:['slide',0,0,.75,0,0,0],
    hold:[.34,.7],
    reload:[
      {node:'gun',keys:[home(0),K(.135,'',[-.012,.036,.008],[.26,.09,-.36]),
        K(.37,'',[-.021,.028,.018],[.18,.14,-.43]),K(.56,'',[-.015,.038,.01],[.23,.08,-.32]),
        K(.635,'',[-.011,.05,.008],[.285,.06,-.29]),K(.72,'',[-.01,.03,0],[.22,.05,-.26]),
        K(.78,'',[0,.012,0],[.08,0,-.08]),home(1)]},
      // Empty: the slide is locked back. The magazine drops free, the fresh one comes up in the off hand,
      // is seated, and the slide release lets the slide run home.
      {node:'slide',keys:[home(0),K(.05,'',[0,0,.03]),K(.74,'',[0,0,.03]),home(.77),home(1)]},
      {node:'mag',keys:[home(0),home(.1),K(.175,'',[0,-.079,.02]),K(.3,'',[.026,-.39,.094],[.76,0,.26]),
        K(.3,'',[-.03,-.28,.08],[.3,0,0]),K(.49,'',[-.008,-.115,.036],[.075,0,-.04]),K(.55,'',[0,-.087,.022]),home(.635),home(1)]},
      // Two-handed: the off hand lets go of the grip, fetches the magazine and comes back after the release.
      {node:'arm_l',keys:[home(0),K(.12,'',[-.03,-.14,.1]),K(.3,'@mag',[-.058,-.345,.074]),K(.34,'~'),K(.7,'~'),K(.78,'',[-.02,-.03,.03]),home(.86),home(1)]},
    ],
  },
  revolver:{
    ads:-.36,
    hip:[.11,-.155,-.4],hipRot:[0,.06,.04],
    fire:['slide',0,0,0,-8,0,0],
    hold:[],
    reload:[
      // Swing the cylinder out on its crane, muzzle up to dump the empties, muzzle down to load,
      // then the off hand closes the cylinder.
      {node:'gun',keys:[home(0),K(.12,'',[-.015,.025,0],[.2,.1,.4]),K(.24,'',[-.02,.05,.02],[.85,.1,.4]),
        K(.36,'',[-.02,.03,0],[-.15,.1,.35]),K(.76,'',[-.02,.03,0],[-.15,.1,.35]),K(.86,'',[0,.012,0],[.08,0,.1]),home(1)]},
      {node:'mag',keys:[home(0),home(.14),K(.2,'',[0,0,0],[0,0,1.3]),K(.78,'',[0,0,0],[0,0,1.3]),K(.83,'',[0,0,0],[0,0,0]),home(1)]},
      // The off hand comes up under the open cylinder, thumbs the ejector, feeds it and pushes it closed.
      {node:'arm_l',keys:[home(0),home(.12),K(.24,'mag',[-.015,-.06,.03]),K(.3,'mag',[-.015,-.06,.05]),
        K(.43,'mag',[-.1,-.27,.12],[.3,-.2,-.4]),K(.55,'mag',[-.09,-.25,.13],[.25,-.15,-.32]),
        K(.65,'mag',[-.036,.012,.074],[.05,-.1,-.24]),K(.715,'mag',[-.035,.012,.04]),K(.78,'mag',[-.06,0,.012]),
        K(.83,'@mag',[.0,-.05,.03]),home(.92),home(1)]},
    ],
  },
  shotgun:{
    ads:-.42,
    hip:[.145,-.2,-.42],
    hold:[],reload:[],tube,
    cycle:pump,
  },
  rifle:{ads:-.26,...magazine({tilt:[.18,.1,-.7],lift:[-.045,.05,.02],out:[-.03,-.34,.12],outRot:[.5,0,-.3],
    catch:[-.035,.075,.03],lock:[0,0,.012]})},
  smg:{ads:-.26,...magazine({tilt:[.18,.1,-.65],lift:[-.04,.05,.02],out:[-.03,-.34,.12],outRot:[.5,0,-.3],
    rack:[-.035,-.04,.0],travel:[0,0,.07]})},
  burst:{ads:-.17,drop:0,reticle:[0,.131,.016,.012],...magazine({tilt:[.2,.22,-.45],lift:[-.04,.05,.05],out:[-.03,-.34,.12],outRot:[.5,0,-.3],
    rack:[-.035,-.04,.0],travel:[0,0,.06]})},
  sniper:{
    hip:[.14,-.2,-.42],
    hold:[.14,.52],
    reload:[
      {node:'gun',keys:[home(0),K(.1,'',[-.015,.03,.01],[.12,.08,-.4]),K(.32,'',[-.027,.022,.022],[.08,.14,-.48]),K(.51,'',[-.013,.041,.01],[.16,.08,-.38]),K(.55,'',[-.015,.03,.01],[.12,.08,-.4]),
        K(.62,'',[0,.01,0],[.05,0,.12]),K(.94,'',[0,.01,0],[.05,0,.12]),home(1)]},
      {node:'mag',keys:[home(0),home(.15),K(.22,'',[0,-.035,0],[.05,0,0]),K(.32,'',[-.03,-.3,.1],[.5,0,-.3]),
        K(.38,'',[-.03,-.3,.1],[.5,0,-.3]),K(.47,'',[0,-.04,0],[.08,0,0]),home(.51),home(1)]},
      {node:'arm_l',keys:[home(0),K(.13,'~'),K(.52,'~'),K(.55,'~',[0,-.03,0]),home(.64),home(1)]},
      // Work the bolt: lift the handle, run it back and forward, lock it down.
      {node:'slide',keys:[home(0),home(.62),K(.68,'',[0,0,0],[0,0,1.1]),K(.76,'',[0,0,.085],[0,0,1.1]),
        K(.84,'',[0,0,0],[0,0,1.1]),K(.89,'',[0,0,0],[0,0,0]),home(1)]},
      {node:'arm_r',keys:[home(0),home(.555),boltGrip(.62),boltGrip(.89),home(.95),home(1)]},
    ],
    cycle:[
      {node:'slide',keys:[home(0),home(.18),K(.3,'',[0,0,0],[0,0,1.1]),K(.45,'',[0,0,.085],[0,0,1.1]),
        K(.6,'',[0,0,0],[0,0,1.1]),K(.7,'',[0,0,0],[0,0,0]),home(1)]},
      {node:'arm_r',keys:[home(0),home(.12),boltGrip(.18),boltGrip(.7),home(.85),home(1)]},
    ],
  },
  lmg:{
    ads:-.3,
    hip:[.15,-.215,-.42],
    hold:[.25,.66],
    reload:[
      {node:'gun',keys:[home(0),K(.08,'',[-.03,.04,.02],[.12,.12,-.3]),K(.185,'',[-.035,.032,.026],[.095,.15,-.36]),
        K(.34,'',[-.04,.022,.03],[.06,.1,-.42]),K(.52,'',[-.035,.038,.024],[.1,.13,-.37]),
        K(.65,'',[-.025,.052,.021],[.15,.11,-.3]),K(.76,'',[-.03,.04,.02],[.12,.12,-.3]),
        K(.79,'',[-.03,.025,.02],[.065,.12,-.32]),K(.89,'',[-.02,.03,.04],[.11,.08,-.18]),home(1)]},
      // Open the feed cover, swap the box and lay the belt, close the cover, charge the gun.
      {node:'cover',keys:[home(0),home(.1),K(.18,'',[0,0,0],[-1.15,0,0]),K(.72,'',[0,0,0],[-1.15,0,0]),K(.78,'',[0,0,0],[0,0,0]),home(1)]},
      {node:'mag',keys:[home(0),home(.27),K(.33,'',[0,-.04,0]),K(.43,'',[-.06,-.34,.1],[.3,0,-.3]),
        K(.5,'',[-.06,-.34,.1],[.3,0,-.3]),K(.6,'',[0,-.05,0]),home(.65),home(1)]},
      {node:'slide',keys:[home(0),home(.87),K(.9,'',[0,0,.07]),home(.93),home(1)]},
      {node:'arm_l',keys:[home(0),coverGrip(.1),coverGrip(.18),K(.24,'~'),K(.66,'~'),
        coverGrip(.72),coverGrip(.78),K(.86,'@slide',[-.06,-.06,.02]),
        K(.9,'slide',[-.06,-.06,.02]),K(.93,'@slide',[-.06,-.06,.02]),home(1)]},
    ],
  },
}

// With a round chambered the support hand goes straight back to the
// fore-end. Keep the simulation's reload duration and magazine timing.
export function tacticalReload(id:string,motion:Motion):Track[]|undefined{
  if(!['pistol','rifle','smg','burst','sniper'].includes(id))return
  return motion.reload.filter(t=>t.node!=='slide'&&t.node!=='arm_r').map(track=>{
    if(track.node==='arm_l'&&id!=='pistol'){
      const release=motion.hold[1]
      return {node:track.node,keys:[...track.keys.filter(k=>k[0]<=release),
        K(release+.065,'~',[-.044,-.044,.008],[.12,-.09,-.22]),home(id==='sniper'?.79:.94),home(1)]}
    }
    if(track.node==='gun'&&id==='sniper'){
      return {node:track.node,keys:[...track.keys.filter(k=>k[0]<=.55),K(.76,'',[0,.004,.008],[.035,0,.03]),home(1)]}
    }
    return track
  })
}
