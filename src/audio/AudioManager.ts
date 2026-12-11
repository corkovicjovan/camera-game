// Background music: a gentle C - G - Am - F arpeggio over a soft bass, one chord per bar
const MUSIC_TEMPO = 112 // beats per minute
const MUSIC_CHORDS = [
  { bass: 36, notes: [72, 76, 79, 84] }, // C
  { bass: 43, notes: [67, 71, 74, 79] }, // G
  { bass: 45, notes: [69, 72, 76, 81] }, // Am
  { bass: 41, notes: [65, 69, 72, 77] }  // F
]
const ARPEGGIO = [0, 1, 2, 1, 3, 2, 1, 2] // chord-note index per eighth note
const MUSIC_VOLUME = 0.07
/** The music plays this much quieter while the voice speaks. */
const DUCKED = 0.35
const SCHEDULE_AHEAD = 0.15 // seconds
const MUSIC_START_DELAY = 0.05 // seconds from startMusic() to the first beat

function midiToFrequency(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12)
}

export interface ToneOptions {
  duration?: number      // seconds
  type?: OscillatorType
  volume?: number        // 0-1
  slideTo?: number       // Hz at the end of the note
  delay?: number         // seconds from now
}

export class AudioManager {
  private context: AudioContext | null = null
  private isMuted: boolean = false
  private musicGain: GainNode | null = null
  private musicTimer: number | null = null
  private musicStep = 0
  private nextNoteTime = 0
  private tempo = MUSIC_TEMPO
  private ducked = false
  /** Music volume of the Settings screen, 0-1; 1 plays the music at MUSIC_VOLUME. */
  private musicVolume = 1

  /**
   * Call in a tap handler, before any `await`. iOS Safari starts an AudioContext made outside a
   * user gesture as "suspended", and resume() outside a gesture can fail. A silent sample
   * played in the tap opens the output. The "playback" audio session plays sound even when the
   * ringer switch of an iPhone is on silent (Safari 16.4 and newer).
   */
  unlock(): void {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'playback'
    const ctx = this.ensureContext()
    const source = ctx.createBufferSource()
    source.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
    source.connect(ctx.destination)
    source.start()
  }

  /** The shared context, for the voice clips. */
  get audioContext(): AudioContext {
    return this.ensureContext()
  }

  /** Makes the music quieter while the voice speaks. */
  setDucked(ducked: boolean): void {
    this.ducked = ducked
    const gain = this.musicGain
    if (gain && this.context) gain.gain.setTargetAtTime(this.musicLevel(), this.context.currentTime, 0.08)
  }

  private musicLevel(): number {
    return this.isMuted ? 0 : MUSIC_VOLUME * this.musicVolume * (this.ducked ? DUCKED : 1)
  }

  /** Sets the music volume, 0-1; it applies at once, also to music that plays. */
  setMusicVolume(volume: number): void {
    this.musicVolume = volume
    const gain = this.musicGain
    if (gain && this.context) gain.gain.setTargetAtTime(this.musicLevel(), this.context.currentTime, 0.05)
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext()
    }
    if (this.context.state === 'suspended') {
      this.context.resume()
    }
    return this.context
  }

  playCatch(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()

    // Happy ascending chime
    const now = ctx.currentTime

    const frequencies = [523.25, 659.25, 783.99] // C5, E5, G5

    frequencies.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.value = freq

      gain.gain.setValueAtTime(0, now + i * 0.08)
      gain.gain.linearRampToValueAtTime(0.3, now + i * 0.08 + 0.05)
      gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.08 + 0.3)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + i * 0.08)
      osc.stop(now + i * 0.08 + 0.35)
    })
  }

  playBadCatch(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()

    // Low gentle boop
    const now = ctx.currentTime

    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(200, now)
    osc.frequency.exponentialRampToValueAtTime(100, now + 0.2)

    gain.gain.setValueAtTime(0.2, now)
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + 0.25)
  }

  playMilestone(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()

    // Fanfare for milestones
    const now = ctx.currentTime

    const notes = [
      { freq: 523.25, time: 0 },
      { freq: 659.25, time: 0.1 },
      { freq: 783.99, time: 0.2 },
      { freq: 1046.50, time: 0.3 }
    ]

    notes.forEach(({ freq, time }) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'triangle'
      osc.frequency.value = freq

      gain.gain.setValueAtTime(0, now + time)
      gain.gain.linearRampToValueAtTime(0.25, now + time + 0.05)
      gain.gain.exponentialRampToValueAtTime(0.01, now + time + 0.4)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + time)
      osc.stop(now + time + 0.45)
    })
  }

  /**
   * One synth note, for game-specific sounds built in a game's own folder.
   * `slideTo` glides the pitch to that frequency over the note; `delay` is in seconds.
   */
  tone(frequency: number, options: ToneOptions = {}): void {
    if (this.isMuted) return
    const { duration = 0.2, type = 'sine', volume = 0.25, slideTo, delay = 0 } = options
    const ctx = this.ensureContext()
    const start = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(frequency, start)
    if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(slideTo, start + duration)
    gain.gain.setValueAtTime(0, start)
    gain.gain.linearRampToValueAtTime(volume, start + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + duration + 0.02)
  }

  /** Filtered white noise: whooshes, splats and pops. `filter` is the low-pass cutoff in Hz. */
  noise(duration: number = 0.2, volume: number = 0.2, filter: number = 2000, delay: number = 0): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const start = ctx.currentTime + delay
    const length = Math.max(1, Math.round(ctx.sampleRate * duration))
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const lowpass = ctx.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = filter
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(volume, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration)
    source.connect(lowpass)
    lowpass.connect(gain)
    gain.connect(ctx.destination)
    source.start(start)
  }

  toggleMute(): boolean {
    this.setMuted(!this.isMuted)
    return this.isMuted
  }

  get muted(): boolean {
    return this.isMuted
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted
    if (this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(0)
      this.musicGain.gain.value = this.musicLevel()
    }
  }

  /** Pauses or resumes all sound, e.g. while the tab is hidden. */
  setSuspended(suspended: boolean): void {
    if (!this.context) return
    if (suspended) {
      this.context.suspend()
    } else {
      this.context.resume()
    }
  }

  /** Short beep for 3-2-1, and a brighter chord for "Go!". */
  playCountdown(go: boolean): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime
    const frequencies = go ? [523.25, 659.25, 783.99] : [440]

    for (const freq of frequencies) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(0.25, now + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.01, now + (go ? 0.6 : 0.25))
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + (go ? 0.65 : 0.3))
    }
  }

  /** Beats per minute of the background music, for games that move on the beat. */
  get musicTempo(): number {
    return this.tempo
  }

  /** Milliseconds from startMusic() to the first beat of the music. */
  get musicStartDelay(): number {
    return MUSIC_START_DELAY * 1000
  }

  /** Starts the music loop from its first bar; `tempo` in beats per minute. */
  startMusic(tempo: number = MUSIC_TEMPO): void {
    if (this.musicTimer !== null) return
    const ctx = this.ensureContext()
    if (!this.musicGain) {
      this.musicGain = ctx.createGain()
      this.musicGain.connect(ctx.destination)
    }
    this.musicGain.gain.value = this.musicLevel()
    this.tempo = tempo
    this.musicStep = 0
    this.nextNoteTime = ctx.currentTime + MUSIC_START_DELAY
    // Notes are scheduled slightly ahead on the audio clock, so timer jitter is inaudible
    this.musicTimer = window.setInterval(() => this.scheduleMusic(), 50)
    this.scheduleMusic()
  }

  /**
   * Stops scheduling new notes; the notes already scheduled ring out. `cut` silences them
   * too, for a sudden stop (Freeze Dance).
   */
  stopMusic(cut: boolean = false): void {
    if (cut && this.musicGain) {
      this.musicGain.disconnect()
      this.musicGain = null
    }
    if (this.musicTimer === null) return
    window.clearInterval(this.musicTimer)
    this.musicTimer = null
  }

  private scheduleMusic(): void {
    const ctx = this.context
    const out = this.musicGain
    if (!ctx || !out) return
    const eighth = 60 / this.tempo / 2

    while (this.nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD) {
      const chord = MUSIC_CHORDS[Math.floor(this.musicStep / 8) % MUSIC_CHORDS.length]
      const beat = this.musicStep % 8
      this.playMusicNote(out, midiToFrequency(chord.notes[ARPEGGIO[beat]]), 'triangle', 0.5, this.nextNoteTime, eighth * 1.6)
      if (beat % 4 === 0) {
        this.playMusicNote(out, midiToFrequency(chord.bass), 'sine', 1, this.nextNoteTime, eighth * 3.5)
      }
      this.nextNoteTime += eighth
      this.musicStep++
    }
  }

  private playMusicNote(out: AudioNode, frequency: number, type: OscillatorType, volume: number, time: number, length: number): void {
    const ctx = this.context!
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.value = frequency
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(volume, time + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.001, time + length)
    osc.connect(gain)
    gain.connect(out)
    osc.start(time)
    osc.stop(time + length + 0.02)
  }

  // ============================================
  // Runner Mode Sounds
  // ============================================

  playCoinCollect(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Quick bright ding
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, now)
    osc.frequency.exponentialRampToValueAtTime(1760, now + 0.1)

    gain.gain.setValueAtTime(0.3, now)
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + 0.2)
  }

  playGemCollect(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Sparkly chime - multiple tones
    const frequencies = [1046.50, 1318.51, 1567.98] // C6, E6, G6
    frequencies.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.value = freq

      const delay = i * 0.05
      gain.gain.setValueAtTime(0, now + delay)
      gain.gain.linearRampToValueAtTime(0.2, now + delay + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.01, now + delay + 0.25)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + delay)
      osc.stop(now + delay + 0.3)
    })
  }

  playJump(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Bouncy boing sound
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(200, now)
    osc.frequency.exponentialRampToValueAtTime(600, now + 0.1)
    osc.frequency.exponentialRampToValueAtTime(400, now + 0.2)

    gain.gain.setValueAtTime(0.25, now)
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + 0.3)
  }

  playCrash(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Soft bump - not scary
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(150, now)
    osc.frequency.exponentialRampToValueAtTime(80, now + 0.15)

    gain.gain.setValueAtTime(0.3, now)
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + 0.25)
  }

  playLevelUp(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Triumphant fanfare
    const notes = [
      { freq: 523.25, time: 0 },      // C5
      { freq: 659.25, time: 0.12 },   // E5
      { freq: 783.99, time: 0.24 },   // G5
      { freq: 1046.50, time: 0.36 },  // C6
      { freq: 1318.51, time: 0.48 }   // E6
    ]

    notes.forEach(({ freq, time }) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'square'
      osc.frequency.value = freq

      gain.gain.setValueAtTime(0, now + time)
      gain.gain.linearRampToValueAtTime(0.15, now + time + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.01, now + time + 0.3)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + time)
      osc.stop(now + time + 0.35)
    })
  }

  playGameOver(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Gentle "aww" - descending notes, not punishing
    const notes = [
      { freq: 523.25, time: 0 },
      { freq: 440.00, time: 0.2 },
      { freq: 349.23, time: 0.4 }
    ]

    notes.forEach(({ freq, time }) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.value = freq

      gain.gain.setValueAtTime(0.2, now + time)
      gain.gain.exponentialRampToValueAtTime(0.01, now + time + 0.3)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + time)
      osc.stop(now + time + 0.35)
    })
  }

  // ============================================
  // Power-up Sounds
  // ============================================

  playPowerUpSpawn(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Magical sparkle sound - rising arpeggio
    const frequencies = [784, 988, 1175, 1319] // G5, B5, D6, E6
    frequencies.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.value = freq

      const delay = i * 0.06
      gain.gain.setValueAtTime(0, now + delay)
      gain.gain.linearRampToValueAtTime(0.15, now + delay + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.01, now + delay + 0.2)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + delay)
      osc.stop(now + delay + 0.25)
    })
  }

  playPowerUpCollect(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Satisfying whoosh with sparkle
    // Low sweep
    const sweepOsc = ctx.createOscillator()
    const sweepGain = ctx.createGain()
    sweepOsc.type = 'sine'
    sweepOsc.frequency.setValueAtTime(200, now)
    sweepOsc.frequency.exponentialRampToValueAtTime(800, now + 0.15)
    sweepGain.gain.setValueAtTime(0.2, now)
    sweepGain.gain.exponentialRampToValueAtTime(0.01, now + 0.2)
    sweepOsc.connect(sweepGain)
    sweepGain.connect(ctx.destination)
    sweepOsc.start(now)
    sweepOsc.stop(now + 0.25)

    // High sparkle
    const sparkleFreqs = [1047, 1319, 1568] // C6, E6, G6
    sparkleFreqs.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.value = freq

      const delay = 0.05 + i * 0.04
      gain.gain.setValueAtTime(0, now + delay)
      gain.gain.linearRampToValueAtTime(0.2, now + delay + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.01, now + delay + 0.3)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now + delay)
      osc.stop(now + delay + 0.35)
    })
  }

  playPowerUpExpire(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Gentle fade out sound - descending
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(600, now)
    osc.frequency.exponentialRampToValueAtTime(300, now + 0.3)

    gain.gain.setValueAtTime(0.15, now)
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.35)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + 0.4)
  }

  playShieldBlock(): void {
    if (this.isMuted) return
    const ctx = this.ensureContext()
    const now = ctx.currentTime

    // Shield deflect sound - metallic ping
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1200, now)
    osc.frequency.exponentialRampToValueAtTime(800, now + 0.1)

    gain.gain.setValueAtTime(0.25, now)
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2)

    osc.connect(gain)
    gain.connect(ctx.destination)

    osc.start(now)
    osc.stop(now + 0.25)

    // Secondary ring
    const osc2 = ctx.createOscillator()
    const gain2 = ctx.createGain()

    osc2.type = 'sine'
    osc2.frequency.value = 1600

    gain2.gain.setValueAtTime(0.1, now + 0.05)
    gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.3)

    osc2.connect(gain2)
    gain2.connect(ctx.destination)

    osc2.start(now + 0.05)
    osc2.stop(now + 0.35)
  }
}
