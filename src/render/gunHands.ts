import * as T from 'three'

// Grip height, rake in degrees, and underside of the fore-end (mm).
const grips:Record<string,[number,number,number?]>={
  pistol:[-6,14],revolver:[1,22],rifle:[-22,22,50],smg:[-17,15,43],
  burst:[-10,18,42],lmg:[-20,18,36],shotgun:[50,55,29],sniper:[14,50,45]
}

const V=T.Vector3
const rad=T.MathUtils.degToRad

// Bake the exported glove surfaces once in palm coordinates. The knife keeps
// its own skeleton and clips. Gun hands move with the existing animated pivots.
function palm(scene:T.Object3D,right:boolean){
  const source=scene.getObjectByName(right?'right_hand_surface':'left_hand_surface')!
  const origin=right?new V(161,328,-73):new V(-167,328,-116)
  const inverse=new T.Matrix4().makeRotationFromEuler(new T.Euler(
    rad(right?38:13),rad(right?0:24),rad(right?49:-23),'ZYX')).invert()
  const slope=(right?new V(-.18,-.19,-.54):new V(.06,-.19,-.22)).applyMatrix4(inverse)
  const group=new T.Group(),v=new V()
  source.traverse(o=>{
    if(!(o instanceof T.SkinnedMesh))return
    const geometry=o.geometry.clone()
    // Use skin weights to isolate the index without pulling the thumb
    // or the web of the hand along with it.
    const {skinWeight,skinIndex}=geometry.attributes
    const indexBones=o.skeleton.bones.map(b=>b.name.startsWith('right_index'))
    const curl=new Float32Array(skinWeight.count)
    if(right)for(let i=0;i<curl.length;i++)for(let j=0;j<4;j++){
      if(indexBones[skinIndex.getComponent(i,j)])curl[i]+=skinWeight.getComponent(i,j)
    }
    if(right)geometry.userData.index=curl
    geometry.deleteAttribute('skinWeight');geometry.deleteAttribute('skinIndex')
    const p=geometry.getAttribute('position')
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i)
      v.set(v.x,-v.z,v.y).multiplyScalar(1000).sub(origin).applyMatrix4(inverse)
      // Undo the forearm bend below the wrist in the exported bind pose.
      v.addScaledVector(slope,-Math.max(0,(-58-v.y)/(1-slope.y)))
      if(right){
        v.set(-v.z,v.y,v.x)
        // Seat the thumb along the far side of a wider gun stock.
        const thumb=T.MathUtils.smoothstep(-v.x,8,20)*T.MathUtils.smoothstep(-v.y,0,20)
        v.z-=thumb*14*T.MathUtils.smoothstep(24-v.z,0,20)
      }
      else v.x=-v.x
      p.setXYZ(i,v.x,v.y,v.z)
    }
    group.add(new T.Mesh(geometry,o.material))
  })
  return group
}

export function gunHands(scene:T.Object3D){
  const trigger=palm(scene,true),support=palm(scene,false)
  return (id:string,node:T.Object3D,kind:'trigger'|'support'|'reload')=>{
    const [height,rake,under]=grips[id]
    const right=kind==='trigger',reload=kind==='reload',cup=!right&&!reload&&under===undefined
    const hand=(right?trigger:support).clone()
    const v=new V(),angle=rad(rake),axis=new V(1,0,0)
    // Put each animation pivot at the grasp itself. The exported pivots were
    // wrist positions from a different arm mesh, up to 86 mm off centre.
    const shell=reload&&id==='shotgun'
    const origin=right?new V(0,height,0):cup?new V(-33,height-8,-6):
      shell?new V(-6,-17,0):reload?new V(id==='lmg'?-62:-28,
        ({pistol:-64,sniper:-20,lmg:-14} as Record<string,number>)[id]??node.position.y*1000,
        id==='pistol'?14:id==='smg'?-19:id==='sniper'?0:-12):
      new V(-5,under!-12,node.position.z*1000+35)
    node.position.copy(origin).multiplyScalar(.001)
    const turn=new T.Euler(0,.28,-.05,'ZYX')
    const elbow=right?new V(.48,-.66,.85):new V(-.46,-.76,1.05)
    for(const mesh of hand.children as T.Mesh[]){
      const g=mesh.geometry=mesh.geometry.clone(),p=g.getAttribute('position')
      for(let i=0;i<p.count;i++){
        const {x,y,z}=v.fromBufferAttribute(p,i)
        const tail=Math.max(0,-y-58)
        const forward=y+tail
        if(right){
          // Swing the distal index joints forward around the guard instead
          // of letting the curled fingertip protrude through its far side.
          const index=g.userData.index[i]
          const bend=T.MathUtils.smoothstep(24-z,0,52)*index
          const stock=rake>=50
          v.set(z+(stock?6:4)*index+29*bend,-x,
            -forward*(stock?1.12:.88)).applyAxisAngle(axis,-angle)
          v.z-=(stock?9:16)*index+(id==='shotgun'?43:22)*bend
          // Keep the wrist clear of the buttstock on the way to the elbow.
          if(stock){
            const wrist=T.MathUtils.smoothstep(-y,12,58)
            v.x+=wrist*24
            v.y-=wrist*42
          }
          v.y+=(stock?(id==='shotgun'?-20:16):14)*index+6*bend
        }else{
          // Bend around the front edge, then curl the pads back towards
          // the palm. Keep the opposing thumb on the near side.
          const thumb=T.MathUtils.smoothstep(-x,40,53)*T.MathUtils.smoothstep(33-forward,0,23)
          const wrap=T.MathUtils.smoothstep(forward,12,88)
          const reach=forward-(shell?76:cup?61:54)*wrap-(cup?6:23)*thumb
          const depth=-z+(shell?0:17)*wrap-(cup?14:31)*thumb
          if(cup||reload&&!shell)v.set(depth,-x*.87,-reach).applyAxisAngle(axis,cup?-angle:-.18)
          else{
            v.set(reach,depth,x).applyEuler(turn)
            // Turn the sleeve cross-section towards the elbow below the cuff.
            const wrist=T.MathUtils.smoothstep(-y,20,75)
            v.x+=wrist*x*.67
            v.z-=wrist*x*.4
          }
        }
        v.addScaledVector(elbow,tail).multiplyScalar(.001)
        p.setXYZ(i,v.x,v.y,v.z)
      }
      g.userData={}
      g.computeVertexNormals();g.computeBoundingSphere();g.computeBoundingBox()
    }
    node.clear().add(hand)
  }
}
