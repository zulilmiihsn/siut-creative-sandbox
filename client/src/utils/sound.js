// Minimal WebAudio triangle-wave cue synthesizer.
// Suspends automatically when muted or hidden to keep mobile audio hardware idle.
let context = null

function scheduleNotes(ctx, notes) {
  if (ctx.state !== 'running') return
  const baseTime = ctx.currentTime
  for (let i = 0; i < notes.length; i++) {
    const start = baseTime + i * 0.08
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.type = 'triangle'
    oscillator.frequency.value = notes[i]
    gain.gain.setValueAtTime(0.11, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16)
    oscillator.connect(gain).connect(ctx.destination)
    oscillator.start(start)
    oscillator.stop(start + 0.17)
  }
}

function getContext() {
  if (!context) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return null
    context = new AudioCtx()
  }
  return context
}

export function playCue(notes, { unlock = false } = {}) {
  try {
    const ctx = unlock ? getContext() : context
    if (!ctx) return false
    if (ctx.state === 'suspended') {
      if (!unlock) return true
      ctx.resume().then(() => scheduleNotes(ctx, notes)).catch(() => {})
      return true
    }
    scheduleNotes(ctx, notes)
    return true
  } catch {
    return false
  }
}

export function suspendAudio() {
  if (context?.state === 'running') {
    context.suspend().catch(() => {})
  }
}

export const SOUND_CUES = Object.freeze({
  click: [490],
  enable: [523, 784],
  tick: [330],
  roundStart: [660, 880],
  draw: [392, 392],
  win: [523, 659, 784, 1047],
  lose: [440, 330, 220]
})
