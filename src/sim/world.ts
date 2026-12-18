import {placements,sizes} from './layout'
export type Point = { x: number; z: number }
export type Block = Point & { w: number; d: number; h: number }

// Center and full dimensions, in meters. Leave the southeast corner plaza open.
export const blocks: Block[] = []
for (const side of [-1, 1]) {
  blocks.push(
    { x: 46 * side, z: 0, w: 2, d: 94, h: 5 },
    { x: 0, z: 46 * side, w: 90, d: 2, h: 5 },
  )
  for (const col of [14, 34]) {
    for (const z of [-34, -14, 14, 34]) {
      if (side === 1 && col === 14 && z === 14) continue
      blocks.push({ x: side * col, z, w: 15, d: 14, h: 9 + blocks.length * 7 % 13 })
    }
  }
}

export const buildings=blocks.filter(b=>b.h>5)
for(const [name,x,z,angle] of placements){
  if(!sizes[name])continue
  // Bound the footprint as render/city.ts turns it (rotation.y=angle), so nothing sticks out of its box.
  const [width,depth,h]=sizes[name],c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
  blocks.push({x,z,w:width*c+depth*s,d:width*s+depth*c,h})
}

export function move(p: Point, dx: number, dz: number, radius: number): void {
  // Limit displacement so a valid starting center never crosses into a wall.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (radius * 0.8)))
  for (let i = 0; i < steps; i++) {
    p.x += dx / steps
    p.z += dz / steps
    for (const b of blocks) {
      const x = p.x - b.x
      const z = p.z - b.z
      if (Math.abs(x) >= b.w / 2 + radius || Math.abs(z) >= b.d / 2 + radius) continue
      const nx = x - Math.max(-b.w / 2, Math.min(x, b.w / 2))
      const nz = z - Math.max(-b.d / 2, Math.min(z, b.d / 2))
      const distance = Math.hypot(nx, nz)
      if (distance >= radius || distance === 0) continue
      const correction = radius / distance - 1
      p.x += nx * correction
      p.z += nz * correction
    }
  }
}

// Return the first t >= 0 for which o + t * dir enters a rectangle.
export function wallDistance(o: Point, dir: Point, eye=1, slope=0): number {
  let closest = Infinity
  for (const b of blocks) {
    const x = b.x - o.x
    const z = b.z - o.z
    let near = 0, far = closest
    if (dir.x === 0) {
      if (Math.abs(x) > b.w / 2) continue
    } else {
      const half = b.w / (2 * Math.abs(dir.x))
      near = Math.max(near, x / dir.x - half)
      far = Math.min(far, x / dir.x + half)
      if (near > far) continue
    }
    if (dir.z === 0) {
      if (Math.abs(z) > b.d / 2) continue
    } else {
      const half = b.d / (2 * Math.abs(dir.z))
      near = Math.max(near, z / dir.z - half)
      far = Math.min(far, z / dir.z + half)
    }
    if (slope === 0) {
      if (!(eye >= 0 && eye <= b.h)) continue
    } else {
      const a = -eye / slope, c = (b.h - eye) / slope
      near = Math.max(near, Math.min(a, c))
      far = Math.min(far, Math.max(a, c))
    }
    if (near <= far) closest = near
  }
  return closest
}
