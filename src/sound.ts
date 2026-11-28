export type SfxName = 'click' | 'move' | 'pickup' | 'dice' | 'talk' | 'use' | 'deny' | 'ending'

let ctx: AudioContext | null = null
let muted = localStorage.getItem('sound.muted') === '1'

export function isMuted(): boolean {
  return muted
}

export function toggleMuted(): boolean {
  muted = !muted
  localStorage.setItem('sound.muted', muted ? '1' : '0')
  return muted
}

function tone(freq: number, dur: number, type: OscillatorType, gain: number, delay = 0, slideTo?: number) {
  if (!ctx) return
  const t0 = ctx.currentTime + delay
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur)
  g.gain.setValueAtTime(gain, t0)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(g).connect(ctx.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.02)
}

export function play(name: SfxName): void {
  if (muted) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    switch (name) {
      case 'click':
        tone(880, 0.05, 'sine', 0.04)
        break
      case 'move':
        tone(330, 0.08, 'triangle', 0.05)
        tone(440, 0.1, 'triangle', 0.05, 0.07)
        break
      case 'pickup':
        tone(660, 0.12, 'sine', 0.06, 0, 990)
        break
      case 'dice':
        tone(500 + Math.random() * 300, 0.03, 'square', 0.03)
        tone(500 + Math.random() * 300, 0.03, 'square', 0.03, 0.06)
        tone(700, 0.08, 'square', 0.04, 0.12)
        break
      case 'talk':
        tone(520, 0.07, 'triangle', 0.045)
        tone(620, 0.06, 'triangle', 0.04, 0.08)
        break
      case 'use':
        tone(440, 0.15, 'sawtooth', 0.03, 0, 220)
        break
      case 'deny':
        tone(160, 0.18, 'square', 0.04)
        break
      case 'ending':
        tone(523, 0.7, 'sine', 0.05)
        tone(659, 0.7, 'sine', 0.04, 0.05)
        tone(784, 0.9, 'sine', 0.04, 0.1)
        break
    }
  } catch {
    // 音频不可用时静默降级
  }
}