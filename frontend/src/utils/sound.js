let audioCtx = null
let audioPrimed = false
let buzzerIntervalId = null
let vibrateIntervalId = null

function ensureAudioContext() {
  if (typeof window === 'undefined') return null
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass) return null
  if (!audioCtx) {
    audioCtx = new AudioContextClass()
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {})
  }
  return audioCtx
}

/**
 * Call inside a click/tap gesture ("Enable sound alert") so Web Audio autoplay restrictions unlock.
 */
export function primeAlertAudio() {
  try {
    const ctx = ensureAudioContext()
    if (!ctx) return false
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, now)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.02)
    audioPrimed = true
    return true
  } catch {
    return false
  }
}

export function isAlertAudioPrimed() {
  return audioPrimed
}

function playToneBurst(notes) {
  try {
    const ctx = ensureAudioContext()
    if (!ctx) return
    const now = ctx.currentTime

    for (const note of notes) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = note.type || 'sine'
      osc.frequency.setValueAtTime(note.freq, now + note.start)

      gain.gain.setValueAtTime(0.001, now + note.start)
      gain.gain.exponentialRampToValueAtTime(note.volume || 0.18, now + note.start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.duration)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + note.start)
      osc.stop(now + note.start + note.duration + 0.02)
    }
  } catch {
    // Ignore audio context errors when browser blocks sound prior to user gesture
  }
}

/**
 * Play a gentle dual-tone bell chime for incoming kitchen tickets / TV display updates.
 */
export function playNewOrderChime() {
  playToneBurst([
    { freq: 659.25, start: 0, duration: 0.18, volume: 0.18 },
    { freq: 880.0, start: 0.14, duration: 0.28, volume: 0.2 },
  ])
}

function playBuzzerPatternOnce() {
  playToneBurst([
    { freq: 880.0, start: 0.0, duration: 0.18, volume: 0.24, type: 'triangle' },
    { freq: 1174.66, start: 0.2, duration: 0.2, volume: 0.26, type: 'triangle' },
    { freq: 880.0, start: 0.44, duration: 0.18, volume: 0.24, type: 'triangle' },
    { freq: 1318.51, start: 0.64, duration: 0.34, volume: 0.28, type: 'triangle' },
  ])
}

export function triggerAlertVibration() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([300, 150, 300, 150, 500])
    }
  } catch {
    // Ignore unsupported vibration
  }
}

export function startReadyBuzzer() {
  stopReadyBuzzer()
  playBuzzerPatternOnce()
  triggerAlertVibration()
  if (typeof window !== 'undefined') {
    buzzerIntervalId = window.setInterval(() => {
      playBuzzerPatternOnce()
    }, 1700)
    vibrateIntervalId = window.setInterval(() => {
      triggerAlertVibration()
    }, 3000)
  }
}

export function stopReadyBuzzer() {
  if (typeof window !== 'undefined') {
    if (buzzerIntervalId !== null) {
      window.clearInterval(buzzerIntervalId)
      buzzerIntervalId = null
    }
    if (vibrateIntervalId !== null) {
      window.clearInterval(vibrateIntervalId)
      vibrateIntervalId = null
    }
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(0)
    }
  } catch {
    // Ignore
  }
}
