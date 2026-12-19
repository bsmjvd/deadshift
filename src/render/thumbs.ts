import * as T from 'three'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
// Loadout pictures of each gun, rendered from weapons.glb at startup so they follow the asset when it is rebuilt.
export const thumbs:Record<string,string>={}
const arms=/(^|_)(hands?|arms?|gloves?|sleeves?)(_|$)/i
export function snapshot(source:GLTF,ids:string[]){
  const w=400,h=128
  // One short-lived offscreen context for every picture, released as soon as they are encoded.
  const r=new T.WebGLRenderer({antialias:true,alpha:true})
  r.setSize(w,h,false)
  r.toneMapping=T.CustomToneMapping;r.toneMappingExposure=1.15
  const pmrem=new T.PMREMGenerator(r),room=new RoomEnvironment()
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(20,w/h,.01,40)
  scene.environment=pmrem.fromScene(room,.04).texture
  scene.environmentIntensity=.95
  const sun=new T.DirectionalLight(0xfff1dc,2.4)
  sun.position.set(2,3,2.5)
  scene.add(sun,new T.HemisphereLight(0xe8ecf2,0x2a2622,.8))
  const box=new T.Box3(),center=new T.Vector3(),size=new T.Vector3(),corner=new T.Vector3()
  for(const id of ids){
    const node=source.scene.getObjectByName(id)
    if(!node)continue
    const gun=node.clone()
    gun.position.set(0,0,0);gun.quaternion.identity()
    gun.traverse(o=>o.visible=!arms.test(o.name))
    gun.visible=true
    // Muzzle (-Z) to the right, turned a little toward the camera and seen slightly from above.
    gun.rotation.set(.16,-Math.PI/2+.32,0,'XYZ')
    const pivot=new T.Group()
    pivot.add(gun);scene.add(pivot)
    pivot.updateMatrixWorld(true)
    box.makeEmpty()
    gun.traverseVisible(o=>{if((o as T.Mesh).isMesh)box.expandByObject(o,true)})
    box.getCenter(center);box.getSize(size)
    gun.position.sub(center)
    // Frame the long axis to fill the card, or the height on stubby guns: measure the projected box and refine.
    let dist=size.length()*3
    for(let i=0;i<3;i++){
      camera.position.set(0,0,dist);camera.updateMatrixWorld()
      let fill=0
      for(let c=0;c<8;c++){
        corner.set(c&1?size.x/2:-size.x/2,c&2?size.y/2:-size.y/2,c&4?size.z/2:-size.z/2).project(camera)
        fill=Math.max(fill,Math.abs(corner.x),Math.abs(corner.y))
      }
      dist*=fill/.95
    }
    camera.position.set(0,0,dist)
    r.render(scene,camera)
    thumbs[id]=r.domElement.toDataURL('image/png')
    scene.remove(pivot)
  }
  scene.environment.dispose();room.dispose();pmrem.dispose()
  r.dispose();r.forceContextLoss()
}
