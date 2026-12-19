import type {Enemy} from './enemy'

export const POSE_MAX_AGE=0.06
// The Baku roadworker Walker has realistic proportions: a small head over a high shoulder line.
export const LEGACY_HIT={r:0.14, top:1.5}

// Nearest positive entry of a shot ray into an enemy's head sphere or torso cylinder.
// The ray is P(t) = (ox + t*dx, oy + t*slope, oz + t*dz) with (dx,dz) unit horizontal.
export function rayEnemy(e: Enemy, ox: number, oy: number, oz: number, dx: number, dz: number, slope: number, maxT: number, now: number): {t:number, head:boolean} | null {
  const scale=e.scale
  const pose=e.pose
  const spec=e.spec.hit
  let headT=-1, torsoT=-1

  // Head sphere: animated Skull centre from the renderer when its pose is fresh,
  // otherwise the deterministic rest-height centre on the enemy root.
  let hx=e.x, hy=spec.y*scale, hz=e.z
  const fresh=pose&&pose.t<=now&&now-pose.t<=POSE_MAX_AGE
  if(fresh){hx=pose.x;hy=pose.y;hz=pose.z}
  const hit=fresh&&pose.hit||spec
  const hr=hit.r*scale
  {
    const mx=ox-hx, my=oy-hy, mz=oz-hz
    const a=dx*dx+slope*slope+dz*dz
    const b=mx*dx+my*slope+mz*dz
    const c=mx*mx+my*my+mz*mz-hr*hr
    const disc=b*b-a*c
    if(disc>=0){
      const sq=Math.sqrt(disc)
      const t0=(-b-sq)/a
      const t1=(-b+sq)/a
      const entry=t0>0?t0:t1>0?0:-1
      if(entry>=0&&entry<=maxT)headT=entry
    }
  }

  // Torso cylinder: vertical, centered on the enemy root. It always reaches up to the bottom of the head
  // sphere (rendered or fallback), so the neck and shoulders never fall between the two.
  const tr=spec.girth*scale
  const top=Math.max(hit.top*scale, hy-hr, fresh&&pose.neck||0)
  {
    const px=ox-e.x, pz=oz-e.z
    const a=dx*dx+dz*dz
    const b=px*dx+pz*dz
    const c=px*px+pz*pz-tr*tr
    const disc=b*b-a*c
    if(a>0&&disc>=0){
      const sq=Math.sqrt(disc)
      let near=(-b-sq)/a
      let far=(-b+sq)/a
      let ok=true
      if(slope===0){
        if(oy<0||oy>top)ok=false
      }else{
        const y0=-oy/slope, y1=(top-oy)/slope
        near=Math.max(near,Math.min(y0,y1))
        far=Math.min(far,Math.max(y0,y1))
      }
      if(ok&&near<=far){
        const entry=near>0?near:far>0?0:-1
        if(entry>=0&&entry<=maxT)torsoT=entry
      }
    }
  }

  if(headT>=0&&torsoT>=0)return headT<=torsoT?{t:headT,head:true}:{t:torsoT,head:false}
  if(headT>=0)return {t:headT,head:true}
  if(torsoT>=0)return {t:torsoT,head:false}
  return null
}
