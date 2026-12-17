// Render the layers once per cue. Automatic fire then costs a single voice per shot.
const rate = 24000
const weapons: Record<string, [number, number, number, number]> = {
  // Body pitch, decay in seconds, noise brightness, gain
  pistol: [157, .14, .69, .78],
  shotgun: [85, .32, .35, 1],
  rifle: [122, .19, .85, .83],
  smg: [194, .09, .54, .67],
  sniper: [72, .45, .94, 1],
}

function synthesize(context: AudioContext, name: string) {
  const gun = Object.hasOwn(weapons, name) ? weapons[name] : undefined
  const buffer = context.createBuffer(1, rate, rate)
  const pcm = buffer.getChannelData(0)
  let end = 0

  // An exponential envelope with a short attack. Pitch falls quickly at onset.
  function layer(start: number, duration: number, level: number,
                 hz = 0, sweep = 0, brightness = 1, attack = .001) {
    const offset = Math.round(start * rate)
    const count = Math.min(Math.round(duration * rate), rate - offset)
    let phase = 0, low = 0, rumble = 0
    for (let i = 0; i < count; i++) {
      const t = i / rate
      const gain = level * Math.min(1, t / attack) * Math.exp(-5 * i / count)
      if (hz) {
        phase += 2 * Math.PI * (hz + sweep * Math.exp(-12 * i / count)) / rate
        pcm[offset + i] += gain * Math.sin(phase)
      } else {
        low += brightness * (Math.random() * 2 - 1 - low)
        rumble += .02 * (low - rumble)
        pcm[offset + i] += gain * (low - rumble)
      }
    }
    end = Math.max(end, offset + count)
  }
  function metal(at: number, gain: number) {
    layer(at, .05, gain)
    layer(at, .051, .38 * gain, 1260, 275)
    layer(at + .008, .072, .14 * gain, 2975)
  }
  if (gun) {
    const [hz, decay, brightness, gain] = gun
    layer(0, .032, gain * 1.3)
    layer(.001, decay, gain, hz, hz * 2.4)
    layer(.005, decay, gain * 1.25, 0, 0, brightness)
    layer(.01, decay * 1.3, gain * .5, hz * .63, hz * .6)
    metal(.039, gain * .36)
    // Two diffuse street reflections follow the direct shot.
    layer(.061, decay * 1.8, gain * .55, 0, 0, .15, .008)
    layer(.131, decay * 1.85, gain * .33, 0, 0, .09, .02)
    if (name === 'shotgun') {
      layer(.023, .36, 1.4, 0, 0, .27)
      metal(.31, .55)
      layer(.31, .28, .42, 0, 0, .51)
      metal(.48, .67)
    }
    if (name === 'sniper') layer(.026, .23, .32, 312, 1420)
  } else switch (name) {
    case 'reload':
      metal(0, .43)
      layer(.07, .36, .39, 0, 0, .51, .032)
      layer(.41, .1, .4, 176, 159)
      metal(.43, .72)
      metal(.68, .45)
      metal(.75, .58)
      break
    case 'switch':
      layer(0, .34, .43, 0, 0, .24, .055)
      metal(.13, .36)
      break
    case 'shell':
      for (const [at, gain] of [[.21, .12], [.31, .06], [.36, .035]]) {
        layer(at, .1, gain, 3220)
        layer(at, .07, gain, 4845)
      }
      break
    case 'foot':
      layer(0, .13, .24, 87, 96)
      layer(.01, .21, .35, 0, 0, .14)
      layer(.055, .11, .07, 0, 0, .68)
      break
    case 'growl':
    case 'death':
    case 'bite': {
      const bite = name === 'bite', death = name === 'death'
      const pitch = death ? 48 : bite ? 106 : 72
      const length = bite ? .33 : .97
      for (const partial of [1, 2.03, 4.13, 6.96, 9.05]) {
        layer(0, length, .48 / Math.sqrt(partial), pitch * partial,
          (death ? 108 : bite ? 83 : -22) * partial, 1, bite ? .015 : .1)
      }
      layer(.01, length, .54, 0, 0, .22, .04)
      if (bite) layer(.1, .18, .43)
      break
    }
    case 'hit':
    case 'head':
      layer(0, .095, .64, 232, 661)
      layer(.012, .087, .67)
      if (name === 'head') layer(.035, .27, .27, 1508, 206)
      break
    case 'hurt':
      layer(0, .55, .86, 47, 156)
      layer(0, .31, .95, 0, 0, .22)
      break
    case 'empty':
      metal(0, .4)
      break
    default: return
  }
  for (let i = 0; i < end; i++) pcm[i] = .84 * Math.tanh(1.2 * pcm[i])
  // Trim the unused tail so overlapping short cues release their nodes promptly.
  const clip = context.createBuffer(1, end, rate)
  clip.getChannelData(0).set(pcm.subarray(0, end))
  return clip
}

export class AudioEngine {
  private context?: AudioContext
  private master?: GainNode
  private output?: DynamicsCompressorNode
  private gain = .75
  private paused = false
  private clips = new Map<string, AudioBuffer>()
  private voices = new Set<AudioBufferSourceNode>()

  start() {
    if (!window.AudioContext) return
    if (!this.context) {
      const context = this.context = new AudioContext({ latencyHint: 'interactive' })
      this.master = context.createGain()
      const limiter = context.createDynamicsCompressor()
      limiter.threshold.value = -9
      limiter.knee.value = 6
      limiter.attack.value = .002
      limiter.release.value = .11
      limiter.connect(this.master).connect(context.destination)
      this.output = limiter
      this.master.gain.value = this.gain
    }
    this.pause(false)
  }

  volume(value: number) {
    this.gain = Math.max(0, Math.min(value, 1))
    if (this.master) this.master.gain.setTargetAtTime(this.gain, this.master.context.currentTime, .012)
  }

  pause(paused: boolean) {
    this.paused = paused
    if (!this.context) return
    if (paused) {
      for (const voice of this.voices) voice.stop()
      this.voices.clear()
      void this.context.suspend()
    } else void this.context.resume()
  }

  play(name: string, pan = 0, distance = 0) {
    const context = this.context
    if (!context || !this.output || this.paused || !this.gain || distance > 60) return
    let clip = this.clips.get(name)
    if (!clip) {
      clip = synthesize(context, name)
      if (!clip) return
      this.clips.set(name, clip)
    }
    if (this.voices.size >= 24) {
      const oldest = this.voices.values().next().value!
      oldest.stop()
      this.voices.delete(oldest)
    }
    const voice = context.createBufferSource()
    voice.buffer = clip
    voice.playbackRate.value = .95 + Math.random() * .1
    const position = context.createStereoPanner()
    position.pan.value = Math.max(-1, Math.min(1, pan))
    const gain = context.createGain()
    gain.gain.value = 1 / (1 + Math.max(0, distance - 1) * .16)
    voice.connect(position).connect(gain).connect(this.output)
    voice.onended = () => {
      this.voices.delete(voice)
      voice.disconnect()
      position.disconnect()
      gain.disconnect()
    }
    this.voices.add(voice)
    voice.start()
  }
}
