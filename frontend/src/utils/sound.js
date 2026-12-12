let audioCtx = null

/**
 * Play a gentle dual-tone bell chime for incoming kitchen tickets using Web Audio API.
 */
export function playNewOrderChime() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext
    if (!AudioContextClass) return
    if (!audioCtx) {
      audioCtx = new AudioContextClass()
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {})
    }

    const now = audioCtx.currentTime
    const notes = [
      { freq: 659.25, start: 0, duration: 0.18 },
      { freq: 880.0, start: 0.14, duration: 0.28 },
    ]

    for (const note of notes) {
      const osc = audioCtx.createOscillator()
      const gain = audioCtx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(note.freq, now + note.start)

      gain.gain.setValueAtTime(0.001, now + note.start)
      gain.gain.exponentialRampToValueAtTime(0.18, now + note.start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.duration)

      osc.connect(gain)
      gain.connect(audioCtx.destination)

      osc.start(now + note.start)
      osc.stop(now + note.start + note.duration + 0.02)
    }
  } catch {
    // Ignore audio context errors when browser blocks sound prior to user gesture
  }
}
