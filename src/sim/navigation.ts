import { blocks, move, type Point } from './world'
import type { Enemy } from './enemy'

// One-metre cells with a padded perimeter, indexed by rounded world coordinates.
const half = 47, width = 2 * half + 1
const neighbors = [1, -1, width, -width]
const cell = (x: number, z: number) => x + half + (z + half) * width
const wx = (i: number) => i % width - half
const wz = (i: number) => Math.floor(i / width) - half

// Sweep an expanded box. Ignore grazing contact so the horde can leave a wall.
function clear(p: Point, dx: number, dz: number, radius: number) {
  for (const b of blocks) {
    const x = b.x - p.x, z = b.z - p.z
    const w = b.w / 2 + radius, d = b.d / 2 + radius
    if (x < Math.min(dx, 0) - w || x > Math.max(dx, 0) + w ||
        z < Math.min(dz, 0) - d || z > Math.max(dz, 0) + d) continue
    if (!dx || !dz || Math.abs(x * dz - z * dx) <= w * Math.abs(dz) + d * Math.abs(dx))
      return false
  }
  return true
}

export class Navigation {
  private open = new Uint8Array(width * width)
  private next = new Int16Array(width * width)
  private queue = new Int16Array(width * width)
  private target = -1
  private routes = new Map<number, Int16Array>()
  private groups: Enemy[][] = []
  private active: Enemy[][] = []
  private player: Point = { x: 0, z: 0 }

  constructor() {
    for (let z = -44; z <= 44; z++)
      for (let x = -44; x <= 44; x++)
        if (clear({x, z}, 0, 0, .58)) this.open[cell(x, z)] = 1
  }

  private nearest(p: Point) {
    const center = cell(Math.round(p.x), Math.round(p.z))
    if (this.open[center]) return center
    let best = -1, score = Infinity
    for (let z = -2; z <= 2; z++) for (let x = -2; x <= 2; x++) {
      const i = center + x + z * width
      if (!this.open[i]) continue
      const d = (wx(i) - p.x) ** 2 + (wz(i) - p.z) ** 2
      if (d < score) { best = i; score = d }
    }
    return best
  }

  private flood(target: number, next: Int16Array = this.next) {
    next.fill(-1)
    if (target === -1) return
    next[target] = target
    this.queue[0] = target
    let tail = 1
    for (let i = 0; i < tail; i++) {
      const current = this.queue[i]
      for (const offset of neighbors) {
        const j = current + offset
        if (this.open[j] && next[j] === -1) {
          next[j] = current
          this.queue[tail++] = j
        }
      }
    }
  }

  // Fields toward other goals (heard shots, scents) are flooded on first use and cached by cell.
  private route(target: number) {
    if (target === this.target) return this.next
    let next = this.routes.get(target)
    if (!next) {
      if (this.routes.size > 15) this.routes.clear()
      this.routes.set(target, next = new Int16Array(width * width))
      this.flood(target, next)
    }
    return next
  }

  update(player: Point, enemies: Enemy[], _time: number) {
    this.player = player
    const target = this.nearest(player)
    if (target !== this.target) { this.target = target; this.flood(target) }
    // Two-metre buckets, retained between ticks. Each pair is resolved once.
    for (const bucket of this.active) bucket.length = 0
    this.active.length = 0
    for (const e of enemies) {
      if (e.health <= 0) continue
      const index = cell(Math.floor(e.x / 2), Math.floor(e.z / 2))
      for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) {
        const bucket = this.groups[index + z * width + x]
        if (!bucket) continue
        for (const other of bucket) {
          let dx = e.x - other.x, dz = e.z - other.z
          if (!dx && !dz) dx = .001
          const min = .36 * (e.scale + other.scale)
          const d2 = dx * dx + dz * dz
          if (d2 >= min * min) continue
          const d = Math.sqrt(d2)
          const push = Math.min(.08, (min - d) * .42) / d
          move(e, dx * push, dz * push, .32 * e.scale)
          move(other, -dx * push, -dz * push, .32 * other.scale)
        }
      }
      const bucket = this.groups[index] ??= []
      if (!bucket.length) this.active.push(bucket)
      bucket.push(e)
    }
    for (const e of enemies) {
      if (e.health <= 0) continue
      const dx = e.x - player.x, dz = e.z - player.z, min = .44 + .32 * e.scale
      const d = Math.hypot(dx, dz)
      if (d < min) move(e, d ? dx * (min / d - 1) : min, d ? dz * (min / d - 1) : 0, .32 * e.scale)
    }
  }

  // Walk toward goal. When blocked, follow the route toward via, by default the player.
  chase(e: Enemy, goal: Point, distance: number, via: Point = this.player) {
    const radius = e.scale * .32
    let dx = goal.x - e.x, dz = goal.z - e.z
    if (!clear(e, dx, dz, radius - .01)) {
      // Follow the shared route. Skip nearby turns if a direct approach is clear.
      const target = via === this.player ? this.target : this.nearest(via), next = this.route(target)
      let i = this.nearest(e)
      if (i !== -1 && next[i] >= 0 && i !== target) {
        i = next[i]
        for (let n = 0; n < 3 && i !== target; n++) {
          const j = next[i]
          if (!clear(e, wx(j) - e.x, wz(j) - e.z, radius - .01)) break
          i = j
        }
        dx = wx(i) - e.x
        dz = wz(i) - e.z
      }
    } else if (goal === this.player && e.id % 3 !== 0) {
      // Alternate left and right approaches in open streets, converging for melee.
      const d = Math.hypot(dx, dz)
      const turn = Math.max(0, Math.min(.45, (d - 2) * .16, (10 - d) * .1)) * (e.id % 2 ? 1 : -1)
      if (turn && clear(e, dx - dz * turn, dz + dx * turn, radius)) {
        const side = dx * turn
        dx -= dz * turn
        dz += side
      }
    }
    const d = Math.hypot(dx, dz)
    if (!d) return
    e.yaw = Math.atan2(dx, dz)
    const step = Math.min(distance / d, 1)
    move(e, dx * step, dz * step, radius)
  }
}
