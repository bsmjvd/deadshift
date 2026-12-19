import * as T from 'three'
import {placements} from '../sim/layout'
import {buildings} from '../sim/world'
import {road,texture,random} from './surface'
import type {GLTF} from 'three/addons/loaders/GLTFLoader.js'

export function buildCity(scene:T.Scene,bundles:GLTF[],asphalt:HTMLImageElement){
  const rand=random(71)
  const groups=new Map<string,{matrix:T.Matrix4,color:number}[]>()
  const pose=new T.Object3D()
  function place(name:string,x:number,y:number,z:number,angle=0,w=1,h=1,tint=0xffffff){
    if(!groups.has(name))groups.set(name,[])
    pose.position.set(x,y,z);pose.rotation.y=angle;pose.scale.set(w,h,1)
    pose.updateMatrix()
    groups.get(name)!.push({matrix:pose.matrix.clone(),color:tint})
  }
  scene.add(road(asphalt))
  for(const [name,x,z,a] of placements)place(name,x,.012,z,a)
  const labels=['HOTEL','PHARMACY','MARKET','PARKING','DINER','EAST BANK','GARAGE','LIQUOR']
  const signs=labels.map((label,i)=>{
    const map=texture(512,96,c=>{
      c.fillStyle=['#7e241b','#224844','#8e4922','#232e3c'][i%4]
      c.fillRect(0,0,512,96)
      c.strokeStyle='#d7bf8c';c.lineWidth=3;c.strokeRect(4,4,504,88)
      c.fillStyle='#fff1bc';c.textAlign='center';c.font='72px Impact, sans-serif';c.letterSpacing='6px'
      c.fillText(label,256,78,475)
      for(let k=0;k<1700;k++){
        c.fillStyle=rand()<.5?'#24191988':'#d9caa735'
        c.fillRect(rand()*512,rand()*96,rand()*9,rand()*4)
      }
    })
    return new T.MeshLambertMaterial({map})
  })
  const panel=new T.PlaneGeometry(5.6,1.05)
  for(const [index,b] of buildings.entries()){
    const industrial=b.x>25&&b.z>0||b.z>30
    const floors=industrial?3:Math.round(b.h/3.3)
    const kit=industrial?'Mill':['Brick','Window','Office','Brick','Office','Window','Brick'][index%7]
    const color=[0xe8cec3,0xffeadc,0xb9c7d1,0xf8d5a1][index%4]
    for(let side=0;side<4;side++){
      const a=side*Math.PI*.5,s=Math.sin(a),c=Math.cos(a)
      const depth=(side%2?b.w:b.d)/2,width=side%2?b.d:b.w
      for(let i=-2;i<=2;i++){
        const x=b.x+s*depth+c*i*width/5,z=b.z+c*depth-s*i*width/5
        for(let f=0;f<floors;f++){
          const name=f===0?(industrial||i===-1?'Door':'Shop'):kit
          place(name+(f>1?'_LOD1':''),x,f*3.3,z,a,width/15,1,color)
        }
        place('Trim',x,floors*3.3,z,a,width/15)
      }
      if((side===1&&b.x<0)||(side===3&&b.x>0)||(side===0&&b.z<0)||(side===2&&b.z>0)){
        const sign=new T.Mesh(panel,signs[(3*index+side)%signs.length])
        sign.position.set(b.x+s*(depth+.54)+c*1.45,3.36,b.z+c*(depth+.54)-s*1.45)
        sign.rotation.y=a;scene.add(sign)
      }
    }
    if(index%3===0)place('Tower',b.x+3,floors*3.3,b.z-4)
  }
  for(let side=0;side<4;side++){
    const a=side*Math.PI/2,s=Math.sin(a),c=Math.cos(a)
    for(let i=-15;i<=15;i++){
      place('Door_LOD1',i*c*3-45*s,0,-45*c-i*s*3,a)
      place('Trim_LOD1',i*c*3-45*s,3.3,-45*c-i*s*3,a)
    }
    for(let i=-4;i<=4;i++){
      const height=(side===0&&Math.abs(i)<2?2:4+Math.floor(rand()*9)),depth=55+rand()*14
      for(let j=-1;j<=1;j++)for(let f=0;f<height;f++){
        const offset=i*15+j*5
        place((i%2?'Office':'Window')+'_LOD1',offset*c-depth*s,f*3.3,-depth*c-offset*s,a,5/3)
      }
    }
  }
  const instanceMatrix=new T.Matrix4()
  for(const [key,list] of groups){
    const source=bundles.map(g=>g.scene.getObjectByName(key)).find(Boolean)
    if(!source)throw Error('Missing model '+key)
    source.updateWorldMatrix(true,true)
    let parts=0
    source.traverse(object=>{
      if(!(object instanceof T.Mesh))return
      const mesh=new T.InstancedMesh(object.geometry,object.material,list.length)
      mesh.name=key+(parts?' part '+(parts+1):'')
      for(const [i,item] of list.entries()){
        mesh.setMatrixAt(i,instanceMatrix.multiplyMatrices(item.matrix,object.matrixWorld))
        mesh.setColorAt(i,new T.Color(item.color))
      }
      mesh.castShadow=key!=='Debris';mesh.receiveShadow=true
      scene.add(mesh)
      parts++
    })
    if(!parts)throw Error('Missing mesh '+key)
  }
  // Sagging telephone lines above the street.
  const wires:number[]=[]
  for(const z of [-25,-10,9,24])for(let i=0;i<3;i++){
    const f=(x:number)=>wires.push(x,6.5+i*.32+(.03+i*.005)*x*x,z+x*.27-i*.32)
    for(let x=-7;x<7;x++){f(x);f(x+1)}
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(wires,3))
  scene.add(new T.LineSegments(geo,new T.LineBasicMaterial({color:0x211925})))
}

// Visible sun disc. Fog, sky and dust brighten toward it.
export const glow=new T.Vector3(-.055,.235,-1).normalize()
const haze=`vec3 haze(vec3 d){
  float s=max(dot(d,vec3(${glow.toArray().map(n=>n.toFixed(4))})),0.);
  return mix(vec3(.34,.31,.36),vec3(1.,.5,.24),s*s*s)+vec3(1.,.6,.3)*pow(s,48.);
}\n`
// Exp2 distance fog plus ground haze thinning with height, tinted toward the sun. fog.color scales it.
Object.assign(T.ShaderChunk,{
  fog_pars_vertex:'#ifdef USE_FOG\nvarying vec3 vFogWorld;varying float vFogBand;\n#endif\n',
  // vFogBand: mean haze density along the view ray, from camera height to the vertex.
  fog_vertex:`#ifdef USE_FOG
  vFogWorld=transpose(mat3(viewMatrix))*mvPosition.xyz;
  float fogY=vFogWorld.y,fogBase=exp(-.24*max(cameraPosition.y,0.));
  vFogBand=abs(fogY)>.01?fogBase*(1.-exp(-.24*fogY))/(.24*fogY):fogBase;
  #endif\n`,
  fog_pars_fragment:'#ifdef USE_FOG\nuniform vec3 fogColor;uniform float fogDensity;varying vec3 vFogWorld;varying float vFogBand;\n'+haze+'#endif\n',
  fog_fragment:`#ifdef USE_FOG
  float fogDist=length(vFogWorld);
  float fogFactor=1.-exp(-fogDensity*fogDensity*fogDist*fogDist-.011*fogDist*vFogBand);
  gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*haze(vFogWorld/fogDist),fogFactor);
  #endif\n`,
  // Narkowicz ACES fit (no gamut matrices, it runs on every fragment), then slight desaturation, cool shadows and warm highlights.
  tonemapping_pars_fragment:T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',`vec3 CustomToneMapping(vec3 c){
    c*=toneMappingExposure*.78;c=saturate(c*(2.51*c+.03)/(c*(2.43*c+.59)+.14));float l=dot(c,vec3(.2126,.7152,.0722));
    return mix(vec3(l),c,.8)*mix(vec3(.88,.96,1.07),vec3(1.04,1.,.93),smoothstep(0.,.45,l))+vec3(.006,.007,.01);
  }`)
})

export function lightCity(scene:T.Scene,renderer:T.WebGLRenderer){
  scene.fog=new T.FogExp2(0xffffff,.019)
  renderer.toneMapping=T.CustomToneMapping;renderer.toneMappingExposure=1.15
  scene.add(new T.HemisphereLight(0xbcc4da,0x6a5a52,1.85))
  const sun=new T.DirectionalLight(0xffb46e,3.7)
  sun.position.set(-16,32,-45)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-57,right:57,top:54,bottom:-54,near:.1,far:150})
  sun.shadow.mapSize.setScalar(2048)
  sun.shadow.normalBias=.065;sun.shadow.bias=-.00028
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
  sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true
  scene.add(sun)
  const sky=new T.Mesh(new T.SphereGeometry(126,32,20),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 v;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.54);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    ${haze}
    void main(){
      vec3 d=normalize(v);float y=max(0.,d.y);
      float dist=length(d-normalize(vec3(-.055,.235,-1.)));
      vec2 p=d.xz/(y+.08)*vec2(1.7,4.);
      float n=noise(p)*.55+noise(p*2.1)*.26+noise(p*4.3)*.13+noise(p*8.6)*.06;
      vec3 sky=mix(haze(d),vec3(.05,.085,.14),smoothstep(.03,.7,y));
      sky=mix(sky,mix(vec3(.2,.15,.16),vec3(.75,.42,.26),exp(-dist*2.5)),smoothstep(.47,.8,n)*smoothstep(0.,.3,y)*.85);
      sky+=vec3(1.,.54,.2)*exp(-dist*5.)*.6+vec3(1.,.8,.55)*exp(-dist*14.)+vec3(3.)*(1.-smoothstep(.046,.052,dist));
      gl_FragColor=vec4(sky,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  }))
  sky.renderOrder=3;scene.add(sky)
  return [sky,sun] as const
}
