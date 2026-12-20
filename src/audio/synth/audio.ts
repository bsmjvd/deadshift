// Render the layers once per cue. Automatic fire then costs a single voice per shot.
const rate = 24000
const weapons: Record<string, [number, number, number, number]> = {
  // Body pitch, decay in seconds, noise brightness, gain
  pistol: [157, .14, .69, .78],
  shotgun: [85, .32, .35, 1],
  rifle: [122, .19, .85, .83],
  smg: [194, .09, .54, .67],
  sniper: [72, .45, .94, 1],
  revolver: [96, .34, .88, 1],
  burst: [171, .11, .97, .72],
  lmg: [104, .21, .63, .9],
}

function synthesize(context: AudioContext, name: string) {
  const gun = Object.hasOwn(weapons, name) ? weapons[name] : undefined
  const buffer = context.createBuffer(1, 3 * rate, rate)
  const pcm = buffer.getChannelData(0)
  let end = 0

  // An exponential envelope with a short attack. Pitch falls quickly at onset.
  function layer(start: number, duration: number, level: number,
                 hz = 0, sweep = 0, brightness = 1, attack = .001) {
    const offset = Math.round(start * rate)
    const count = Math.min(Math.round(duration * rate), pcm.length - offset)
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
    // Magnum boom with a ringing frame, a dry snap, and a heavy bolt's clatter.
    if (name === 'revolver') {
      layer(.003, .52, .55, 54, 170)
      layer(.012, .3, .1, 2210, 0, 1, .004)
    }
    if (name === 'burst') layer(.002, .05, .34, 430, 960)
    if (name === 'lmg') {
      layer(0, .14, .5, 61, 88)
      metal(.07, .3)
    }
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
    case 'run':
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
    case 'wave':
      // Two tolls falling a semitone announce the next wave.
      for (const [at, hz] of [[0, 220], [.62, 207.65]]) {
        for (const partial of [1, 2.01, 2.76, 4.07]) layer(at, 2.2, .2 / partial, hz * partial, 0, 1, .004)
        layer(at, 1.6, .32, hz / 4, 0, 1, .02)
      }
      layer(0, .5, .45, 0, 0, .12)
      break
    case 'clear':
      for (const [at, hz] of [[0, 220], [.14, 329.63], [.28, 440], [.42, 554.37]]) {
        layer(at, 2.3, .18, hz, 0, 1, .03)
        layer(at, 1.6, .05, hz * 2, 0, 1, .03)
      }
      break
    case 'roar':
      for (const partial of [1, 2.03, 4.13, 6.96, 9.05]) {
        layer(0, 2.8, .52 / Math.sqrt(partial), 41 * partial, -15 * partial, 1, .18)
      }
      layer(0, 2.6, .66, 0, 0, .3, .14)
      layer(.05, 2, .3, 0, 0, .7, .22)
      layer(0, 1.1, .5, 31, 22, 1, .02)
      break
    case 'volley':
      for (let k = 0; k < 5; k++) {
        layer(k * .05, .24, .42, 0, 0, .42, .006)
        layer(k * .05, .2, .2, 340 - k * 30, 520)
      }
      layer(0, .5, .3, 64, 40)
      break
    default: return
  }
  for (let i = 0; i < end; i++) pcm[i] = .84 * Math.tanh(1.2 * pcm[i])
  // Trim the unused tail so overlapping short cues release their nodes promptly.
  const clip = context.createBuffer(1, end, rate)
  clip.getChannelData(0).set(pcm.subarray(0, end))
  return clip
}

// A sine read by cycle count. Math.sin is too slow across a minute of audio.
const table = Float32Array.from({length: rate}, (_, i) => Math.sin(2 * Math.PI * i / rate))
const sine = (cycles: number) => table[(cycles * rate | 0) % rate]

// Loops of co-prime length, so the city and the score rarely line up the same way twice.
// They are low and distant, so half the cue rate halves the start-up cost without audible loss.
function bed(context: AudioContext, seconds: number, music: boolean) {
  const fs = rate / 2, length = seconds * fs, fade = fs / 2, pcm = new Float32Array(length + fade)
  let low = 0, rumble = 0
  for (let i = 0; i < pcm.length; i++) {
    const t = i / fs
    if (music) {
      pcm[i] = .022 * (1 + .4 * sine(3 * t / seconds)) * (sine(55 * t) + .4 * sine(110 * t))
      continue
    }
    // Gusting wind over the hum of a dead district.
    const gust = .6 + .25 * sine(2 * t / seconds) + .15 * sine(7 * t / seconds + .16)
    low += (.08 + .12 * gust) * (Math.random() * 2 - 1 - low)
    rumble += .008 * (low - rumble)
    pcm[i] = .22 * gust * (low - rumble) + .008 * sine(50 * t) + .005 * sine(100 * t)
  }
  for (let i = 0; i < fade; i++) pcm[i] += (pcm[length + i] - pcm[i]) * (1 - i / fade)

  // Smooth swells wrap past the end, so the seam never clicks.
  function swell(at: number, duration: number, level: number, hz = 0, wail = 0) {
    const offset = Math.round(at * fs), count = Math.round(duration * fs)
    let phase = 0
    for (let i = 0; i < count; i++) {
      const x = i / count, gain = 16 * level * x * x * (1 - x) * (1 - x)
      if (hz) {
        phase += hz * (1 + .2 * sine(wail * i / fs)) / fs
        pcm[(offset + i) % length] += gain * (sine(phase) + .25 * sine(3 * phase))
      } else {
        low += .16 * (Math.random() * 2 - 1 - low)
        pcm[(offset + i) % length] += gain * low
      }
    }
  }
  if (music) {
    // Sparse low swells in A Phrygian. Nothing here has a transient to mask combat cues.
    for (let at = 1; at < seconds; at += 3 + Math.random() * 4) {
      swell(at, 5 + Math.random() * 3, .016, 110 * 2 ** ([0, 1, 3, 7, 8, 12, 13][Math.random() * 7 | 0] / 12))
    }
  } else {
    swell(3 + Math.random() * 8, 12, .012, 820, .25)
    swell(17 + Math.random() * 6, 9, .006, 640, .33)
    // Distant debris: a dull thump, then loose metal.
    for (let k = 0; k < 6; k++) {
      const at = Math.random() * seconds
      swell(at, .5, .035)
      for (let j = 0; j < 3; j++) swell(at + .08 + j * .07 * Math.random(), .06, .006, 1300 + Math.random() * 600)
    }
  }
  const buffer = context.createBuffer(1, length, fs)
  buffer.getChannelData(0).set(pcm.subarray(0, length))
  return buffer
}

// Recorded CC0 takes per cue, built by tools/audio.mjs into /assets/audio/<cue>-<n>.webm.
// A random take plays each time. Cues without one, or not yet decoded, fall back to synthesize().
const recorded: Record<string, number> = {
  pistol: 1, shotgun: 1, rifle: 1, smg: 1, sniper: 1, revolver: 1, burst: 1, lmg: 1,
  growl: 5, bite: 3, death: 3, roar: 2, volley: 1, foot: 5, run: 5,
  reload: 2, switch: 2, empty: 2, shell: 3, hit: 4, head: 2, hurt: 3,
  // Reaver Karambit: slash whooshes, the stab thrust, wet stab hits, the inspect spin and the draw.
  slash: 2, stab: 1, stabhit: 2, spin: 2, draw: 2,
}

export class AudioEngine {
  private context?: AudioContext
  private master?: GainNode
  private output?: DynamicsCompressorNode
  private gain = .75
  private paused = false
  private clips = new Map<string, AudioBuffer>()
  private takes = new Map<string, AudioBuffer[]>()
  private voices = new Set<AudioBufferSourceNode>()
  // How often each cue played a recording or the synth fallback. Read by tests/audio.mjs.
  readonly plays: Record<string, {recorded: number, synth: number}> = {}

  private load(context: AudioContext) {
    return Promise.all(Object.entries(recorded).flatMap(([name, count]) =>
      Array.from({length: count}, async (_, i) => {
        try {
          const response = await fetch('/assets/audio/' + name + '-' + i + '.webm')
          if (!response.ok) throw new Error(response.status + ' ' + response.statusText)
          const clip = await context.decodeAudioData(await response.arrayBuffer())
          this.takes.set(name, [...this.takes.get(name) ?? [], clip])
        } catch (e) {
          console.warn('Using synthesized ' + name + ' sound', e)
        }
      })))
  }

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
      void this.load(context)
      // The city bed and the score run all session. Suspending the context silences them.
      for (const [seconds, music] of [[29, false], [47, true]] as const) {
        const loop = context.createBufferSource()
        loop.buffer = bed(context, seconds, music)
        loop.loop = true
        loop.connect(limiter)
        loop.start()
      }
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
    const takes = this.takes.get(name)
    let clip = takes?.[Math.random() * takes.length | 0] ?? this.clips.get(name)
    if (!clip) {
      clip = synthesize(context, name)
      if (!clip) return
      this.clips.set(name, clip)
    }
    const count = this.plays[name] ??= {recorded: 0, synth: 0}
    count[takes ? 'recorded' : 'synth']++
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
