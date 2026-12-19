import { move } from './world'

export class Player {
  x = 0
  y = 0
  z = 6
  yaw = 0
  pitch = 0
  health = 100
  armor = 0
  moving = false
  sprinting = false
  speed = 1  // movement multiplier (the knife is a little faster)
  private height = 1.6
  private vy = 0
  private jumping = false

  get eye() { return this.y + this.height }

  look(dx: number, dy: number, sensitivity = 1) {
    this.yaw -= dx * 0.002 * sensitivity
    this.pitch = Math.max(-1.54, Math.min(1.54, this.pitch - dy * 0.002 * sensitivity))
  }

  step(keys: Set<string>, dt: number) {
    const crouch = keys.has('ControlLeft') || keys.has('ControlRight')
    this.height += ((crouch ? 1.02 : 1.6) - this.height) * Math.min(1, dt * 16)
    if (keys.has('Space') && !this.jumping && this.y === 0 && !crouch) this.vy = 5.4
    this.jumping = keys.has('Space')
    this.vy -= 15 * dt
    this.y = Math.max(0, this.y + this.vy * dt)
    if (this.y === 0) this.vy = 0

    const right = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
    const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
    this.moving = right !== 0 || forward !== 0
    this.sprinting = this.moving && !crouch && (keys.has('ShiftLeft') || keys.has('ShiftRight'))
    if (!this.moving) return
    const step = (crouch ? 2.1 : this.sprinting ? 7.4 : 4.6) * this.speed * dt / Math.hypot(right, forward)
    const c = Math.cos(this.yaw) * step, s = Math.sin(this.yaw) * step
    move(this, right * c - forward * s, -forward * c - right * s, 0.36)
  }

  hurt(amount: number) {
    const absorbed = Math.min(this.armor, amount)
    this.armor -= absorbed
    this.health = Math.max(0, this.health - (amount - absorbed))
  }
}
