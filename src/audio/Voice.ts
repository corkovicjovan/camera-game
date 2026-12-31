/**
 * Voice coach: speaks short lines for kids who cannot read the hints yet.
 *
 * Each line is a recorded MP3 file (scripts/voice/lines.tsv and lines.sr.tsv, made by
 * scripts/voice/generate.py), played through the Web Audio context of the AudioManager, so the
 * voice sounds the same on every device. The coach finds the recording by the English text the
 * game says. When the screen is Serbian, it plays the Serbian recording of that line, or the
 * English one when the line has no Serbian recording. A line that has several recordings plays
 * one of them, never the one played last time. On an English screen, a text without a recording,
 * or a file that does not load, falls back to the speech synthesis of the browser. A Serbian
 * screen never uses the speech synthesis: the line is then not spoken.
 *
 * One line at a time. A new line waits for the line being spoken, and only the newest
 * waiting line is kept, so the coach never talks over itself or falls behind the game.
 * The coach is silent while the sound is muted, and the menu can turn it off.
 */
import { lang } from '../i18n'
import type { AudioManager } from './AudioManager'
import type { VoiceClip } from './voiceLines.generated'
import type { VOICE_SR } from './voiceLines.sr.generated'
import { findClips, type VoiceLines } from './voiceMatch'

const STORAGE_KEY = 'camera-game-voice'
/** A line that waited longer than this is old news and is dropped. */
const STALE_MS = 2500
/**
 * Some browsers do not report the end of a line. Give up on a line after this time plus
 * LINE_MS_PER_CHAR per letter, so the queue does not stall.
 */
const LINE_MS = 1500
const LINE_MS_PER_CHAR = 100
/** A recording that has not loaded after this time is skipped; it plays next time. */
const LOAD_MS = 3000
/** Silence between two recordings of one line ("Game over." + "Great try!"), in seconds. */
const CLIP_GAP = 0.12
/** Synthesis fallback: a little quicker and higher than the default voice, friendlier for kids. */
const RATE = 1.05
const PITCH = 1.15
/** Loaded at the first tap, so "3, 2, 1, Go!" is on time. */
const PRELOAD = ['Three', 'Two', 'One', 'Go!']

export interface SayOptions {
  /** Stops the line being spoken and drops the waiting line, for "3, 2, 1" or "Freeze!". */
  interrupt?: boolean
  /** Does not say the same line again until this many ms after it was last said. */
  repeatAfter?: number
}

interface Line {
  text: string
  at: number
  done: () => void
}

interface Speaking {
  done: () => void
  timer: number
  /** Silences the line at once. */
  cut: () => void
}

export class Voice {
  private readonly synth: SpeechSynthesis | null = 'speechSynthesis' in window ? window.speechSynthesis : null
  private readonly webAudio = 'AudioContext' in window
  private on = loadEnabled()
  private voice: SpeechSynthesisVoice | null = null
  private current: Speaking | null = null
  private waiting: Line | null = null
  private readonly lastSaid = new Map<string, number>()
  /** The list of the recordings (voiceLines.generated.ts, 20 kB), not in the first JS of the menu; null when it did not load. */
  private lines: Promise<VoiceLines | null> | null = null
  /** Decoded recordings by file. */
  private readonly buffers = new Map<string, Promise<AudioBuffer>>()
  /** The Serbian recordings (voiceLines.sr.generated.ts), loaded the first time the screen is Serbian. */
  private serbian: Promise<typeof VOICE_SR> | null = null
  /** The variant played last, by the first clip of its group. */
  private readonly lastVariant = new Map<VoiceClip, VoiceClip>()
  private output: GainNode | null = null
  /** Volume of the Settings screen, 0-1, for the recordings and the speech fallback. */
  private volume = 1
  private unlocked = false

  constructor(private readonly audio: AudioManager) {
    if (!this.synth) return
    this.pickVoice()
    // The voice list often loads after the page
    this.synth.addEventListener('voiceschanged', () => this.pickVoice())
  }

  /** False when the browser can play neither recordings nor speech; the menu then hides the switch. */
  get available(): boolean {
    return this.webAudio || this.synth !== null
  }

  get enabled(): boolean {
    return this.on
  }

  /** Sets the voice volume, 0-1; it applies at once, also to the line being spoken. */
  setVolume(volume: number): void {
    this.volume = volume
    if (this.output) this.output.gain.value = volume
  }

  setEnabled(on: boolean): void {
    this.on = on
    try {
      localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off')
    } catch {
      // localStorage unavailable - the setting lasts until the page closes
    }
    if (!on) this.stop()
  }

  /**
   * Call in a tap handler, before any `await`: iOS plays sound only after a user gesture.
   * Opens the audio output, primes the speech fallback and loads the countdown.
   */
  unlock(): void {
    if (this.webAudio) this.audio.unlock()
    if (this.unlocked) return
    this.unlocked = true
    // iOS speaks later lines only after a line spoken in a gesture; an empty one is silent
    if (this.synth) this.synth.speak(new SpeechSynthesisUtterance(''))
    if (this.webAudio) {
      void this.recordings().then((lines) => {
        for (const text of lines ? PRELOAD : []) {
          for (const clips of findClips(text, lines!) ?? []) this.files(clips).then((files) => files.forEach((file) => this.load(file)), () => {})
        }
      })
    }
  }

  /**
   * Speaks one short line. The promise resolves when the line ends, or at once when it is
   * not spoken (voice off, muted, dropped, stopped), so a caller can wait for it.
   */
  say(text: string, options: SayOptions = {}): Promise<void> {
    if (!this.available || !this.on || this.audio.muted || this.volume === 0) return Promise.resolve()
    const now = performance.now()
    if (options.repeatAfter !== undefined && now - (this.lastSaid.get(text) ?? -Infinity) < options.repeatAfter) {
      return Promise.resolve()
    }
    this.lastSaid.set(text, now)
    if (options.interrupt) this.stop()
    return new Promise((done) => {
      this.waiting?.done()
      this.waiting = { text, at: now, done }
      if (!this.current) this.next()
    })
  }

  /** Stops the line being spoken and drops the waiting line. */
  stop(): void {
    const { current, waiting } = this
    this.current = null
    this.waiting = null
    if (current) {
      clearTimeout(current.timer)
      current.cut()
      this.audio.setDucked(false)
      current.done()
    }
    waiting?.done()
  }

  private next(): void {
    const line = this.waiting
    this.waiting = null
    if (!line) return
    if (performance.now() - line.at > STALE_MS) {
      line.done()
      this.next()
      return
    }
    const speaking: Speaking = { done: line.done, timer: 0, cut: () => {} }
    const finish = (): void => {
      // A stopped line also reports its end later; by then it is not the current line
      if (this.current !== speaking) return
      clearTimeout(speaking.timer)
      // The end timer can come first: then the line is still playing
      speaking.cut()
      this.audio.setDucked(false)
      this.current = null
      speaking.done()
      this.next()
    }
    this.current = speaking
    speaking.timer = window.setTimeout(finish, LOAD_MS)
    void (this.webAudio ? this.recordings() : Promise.resolve(null)).then((lines) => {
      if (this.current !== speaking) return
      clearTimeout(speaking.timer)
      this.start(line.text, lines, speaking, finish)
    })
  }

  /** The list of the recordings; a failed load (offline, say) is tried again next time. */
  private recordings(): Promise<VoiceLines | null> {
    this.lines ??= import('./voiceLines.generated').then((module) => module.VOICE_LINES, () => {
      this.lines = null
      return null
    })
    return this.lines
  }

  private start(text: string, lines: VoiceLines | null, speaking: Speaking, finish: () => void): void {
    const parts = lines && findClips(text, lines)
    if (parts) {
      this.play(parts.map((clips) => this.pick(clips)), text, speaking, finish)
    } else if (lang() === 'sr') {
      if (import.meta.env.DEV) console.warn(`[voice] no recording, not spoken: "${text}"`)
      finish()
    } else {
      if (import.meta.env.DEV) console.warn(`[voice] no recording, speech synthesis: "${text}"`)
      this.speak(text, speaking, finish)
    }
  }

  /**
   * The files to play for clips: on a Serbian screen the Serbian recording of each clip, else the
   * English one.
   */
  private files(clips: readonly VoiceClip[]): Promise<string[]> {
    if (lang() !== 'sr') return Promise.resolve(clips.map((clip) => clip.file))
    // A failed load (offline, say) is tried again next time
    this.serbian ??= import('./voiceLines.sr.generated').then((module) => module.VOICE_SR, (error: unknown) => {
      this.serbian = null
      throw error
    })
    return this.serbian.then((serbian) => clips.map((clip) => {
      const sr = serbian[clip.id]
      return sr ? `voice/sr/${clip.id}.${sr[0]}.mp3` : clip.file
    }))
  }

  /**
   * Plays recordings one after the other. When one does not load, an English screen falls back
   * to speech, and a Serbian screen skips the line.
   */
  private play(clips: VoiceClip[], text: string, speaking: Speaking, finish: () => void): void {
    speaking.timer = window.setTimeout(finish, LOAD_MS)
    this.files(clips).then((files) => Promise.all(files.map((file) => this.load(file)))).then((buffers) => {
      if (this.current !== speaking) return
      const ctx = this.audio.audioContext
      if (!this.output) {
        this.output = ctx.createGain()
        this.output.gain.value = this.volume
        this.output.connect(ctx.destination)
      }
      let at = ctx.currentTime + 0.02
      const sources = buffers.map((buffer) => {
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.connect(this.output!)
        source.start(at)
        at += buffer.duration + CLIP_GAP
        return source
      })
      sources[sources.length - 1].onended = finish
      this.audio.setDucked(true)
      speaking.cut = () => {
        for (const source of sources) {
          source.onended = null
          source.stop()
        }
      }
      // A suspended context never reports the end
      clearTimeout(speaking.timer)
      speaking.timer = window.setTimeout(finish, (at - ctx.currentTime) * 1000 + LINE_MS)
      if (import.meta.env.DEV) console.info(`[voice] ${clips.map((c) => c.id).join(' + ')}`)
    }, () => {
      if (this.current !== speaking) return
      clearTimeout(speaking.timer)
      if (lang() === 'sr') {
        if (import.meta.env.DEV) console.warn(`[voice] recording did not load, not spoken: "${text}"`)
        finish()
        return
      }
      if (import.meta.env.DEV) console.warn(`[voice] recording did not load, speech synthesis: "${text}"`)
      this.speak(text, speaking, finish)
    })
  }

  /** A random variant, but not the one played last time. */
  private pick(clips: readonly VoiceClip[]): VoiceClip {
    if (clips.length === 1) return clips[0]
    const last = this.lastVariant.get(clips[0])
    const others = clips.filter((clip) => clip !== last)
    const clip = others[Math.floor(Math.random() * others.length)]
    this.lastVariant.set(clips[0], clip)
    return clip
  }

  private load(file: string): Promise<AudioBuffer> {
    let buffer = this.buffers.get(file)
    if (!buffer) {
      buffer = fetch(import.meta.env.BASE_URL + file)
        .then((response) => {
          if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`)
          return response.arrayBuffer()
        })
        .then((data) => this.audio.audioContext.decodeAudioData(data))
      // A failed load (offline, say) is tried again next time
      buffer.catch(() => this.buffers.delete(file))
      this.buffers.set(file, buffer)
    }
    return buffer
  }

  /** Speaks only with a voice of this device: a network voice would send the text to another site (PRIVACY.md). */
  private speak(text: string, speaking: Speaking, finish: () => void): void {
    if (!this.synth || !this.voice) {
      finish()
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = this.voice.lang
    utterance.voice = this.voice
    utterance.volume = this.volume
    utterance.rate = RATE
    utterance.pitch = PITCH
    utterance.onend = finish
    utterance.onerror = finish
    speaking.cut = () => {
      utterance.onend = null
      utterance.onerror = null
      if (this.synth!.speaking) this.synth!.cancel()
    }
    speaking.timer = window.setTimeout(finish, LINE_MS + text.length * LINE_MS_PER_CHAR)
    this.synth.speak(utterance)
  }

  /**
   * An English voice that runs on the device, or none. A voice that is not `localService` (for
   * example "Google US English" in Chrome) sends the text to a server, so the game never uses it.
   */
  private pickVoice(): void {
    const local = this.synth!.getVoices().filter((v) => v.localService && v.lang.toLowerCase().startsWith('en'))
    this.voice = local.find((v) => v.default) ?? local.find((v) => v.lang === 'en-US') ?? local[0] ?? null
  }
}

function loadEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}
