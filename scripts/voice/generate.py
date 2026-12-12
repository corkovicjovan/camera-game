#!/usr/bin/env python3
"""Records every line of the game's voice coach and writes the game's voice files.

English: ZONOS3-Mini through its local MLX server. Serbian: StyleTTS2-76M Serbian, voice "dragana".
Runs offline on a developer machine, never at build time or in the browser. The game plays only
the MP3 files that this script writes, so a player downloads no model.

    npm run voice -- en                record new and changed English lines, delete old files
    npm run voice -- sr                the same for Serbian
    npm run voice -- en --force        record every English line again
    npm run voice -- sr --ids count.3,count.go --out /tmp/try
                                       try a few lines: files go to --out, the game is not changed

Reads scripts/voice/lines.tsv (English text and emotion) and lines.sr.tsv (Serbian text). Writes:
    public/voice/<lang>/<id>.<hash>.mp3   one mono MP3 per row; the hash changes when the text or the
                                          voice settings change, so a browser never plays an old file
    src/audio/voiceLines.generated.ts     the English manifest (en), which src/audio/Voice.ts reads
    src/audio/voiceLines.sr.generated.ts  the Serbian manifest (sr), loaded when the screen is Serbian

Each row has a fixed seed. A take whose raw audio ends on the last sample, has a silence over
1.5 s, is almost silent or is much longer than its text is made again with the next seed.

The models, their Python environments and the ZONOS3 server live in VOICE_CACHE (default
~/.cache/camera-game-voice-pilot). scripts/voice/setup.sh makes them. The script runs itself again
with the Python of the language. Needs ffmpeg with libmp3lame on the PATH (`brew install ffmpeg`).
"""

import argparse
import hashlib
import io
import json
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

CACHE = Path(os.environ.get("VOICE_CACHE", "~/.cache/camera-game-voice-pilot")).expanduser()

# ---- Voice configuration: change a value, then run `npm run voice -- <lang>` again -------------
# ZONOS3-Mini (Apache-2.0 weights, MIT code). Savannah, raw reference mode, the quantized edit
# backbone, LACI on (HQ pick of the voice A/B, 2026-12-12)
ENGLISH = {
    "model": "Zyphra/ZONOS3-Mini",
    "revision": "2921b8821772b0bd10a04456863d21abf9d2f283",  # Hugging Face commit of the GGUF files
    "code": "77a3bafdeb2eb2b99d1c15d2bf3339b6062bfc74",  # github.com/Zyphra/ZONOS3-Mini commit of the server
    "backbone": "backbone-ptq-edit.gguf",
    "voice": "default_de4d191ca7574982",  # Savannah_en-American_F_1 of assets/default_voices
    "speakerMode": "reference",
    "laci": True,
    "bitrate": "48k",
}
# The ZONOS3 controls of each emotion of lines.tsv. The emotions and mood sets steer the hidden
# space, so they also act in reference mode. The usable window is narrow: a dose that works can run
# away at twice the value. Whole numbers stay whole: the hash of a row reads them as written.
EMOTIONS = {
    "neutral": {},
    "happy": {"emotions.happy": 2.5, "mood.valence": 1},
    "excited": {"emotions.happy": 2, "mood.arousal": 2, "mood.valence": 1},
    "surprised": {"emotions.surprised": 2.5, "mood.arousal": 1},
    "calm": {"emotions.serene": 4},
    "gentle": {"emotions.serene": 2, "emotions.happy": 1.5},
    "encouraging": {"mood.valence": 2, "mood.arousal": 1},
}
# StyleTTS2-76M Serbian (Apache-2.0), voice dragana (CC BY 4.0 dataset). It has no emotion control
SERBIAN = {
    "model": "adlinga/styletts2-76m-serbian",
    "revision": "5b451e8a938f94b4c38b6158fc72be74c67a0a09",
    "voice": "dragana",
    # The model ends a line on a vowel with an "m" sound when the line ends in . ! or ?: the text
    # goes to the model without its end mark
    "dropEndMark": True,
    "bitrate": "48k",
}
# -------------------------------------------------------------------------------------------------

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
ZONOS_DIR = CACHE / "zonos3-src"
STYLETTS_DIR = CACHE / "styletts2-sr"
PYTHON = {"en": ZONOS_DIR / ".venv", "sr": CACHE / "venv-styletts2"}
SERVER = "http://127.0.0.1:1919"
LANGS = {
    "en": {"lines": HERE / "lines.tsv", "manifest": ROOT / "src/audio/voiceLines.generated.ts"},
    "sr": {"lines": HERE / "lines.sr.tsv", "manifest": ROOT / "src/audio/voiceLines.sr.generated.ts"},
}
SAMPLE_RATE = 24000  # of the MP3 files
# Silence that stays before and after the trimmed speech, in seconds
PAD_START = 0.03
PAD_END = 0.08
# The last kept audio fades out over this time, in seconds
FADE_END = 0.05
# Samples quieter than this (relative to the peak) count as silence when the ends are trimmed
SILENCE = 0.02
# Every clip is scaled to this peak, so all lines play at the same loudness
PEAK = 0.89
# A take is made again (next seed) at most this many times
TAKES = 4
LONG_PAUSE = 1.5


def normalize_key(text: str) -> str:
    """The lookup key of a line. src/audio/voiceMatch.ts `normalize` must give the same result."""
    text = re.sub(r"[\u2018\u2019]", "'", text.lower())
    text = re.sub(r"\s+", " ", text).strip()
    return re.sub(r"[.!?]+$", "", text)


def spoken(text: str) -> str:
    """Text for the model: straight quotes read better than curly ones."""
    return re.sub(r"[\u2018\u2019]", "'", text)


def read_tsv(path: Path) -> list[tuple[int, list[str]]]:
    rows = []
    for number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not raw.strip() or raw.startswith("#"):
            continue
        cells = [cell.strip() for cell in raw.split("\t")]
        if cells[0] != "id":
            rows.append((number, cells))
    return rows


def take_of(path: Path, number: int, cell: str) -> int:
    if not cell:
        return 0
    if not cell.isdigit():
        sys.exit(f"{path.name}:{number}: take {cell!r} must be a whole number")
    return int(cell)


def read_lines() -> list[dict]:
    """The rows of lines.tsv, each with its Serbian text and take from lines.sr.tsv."""
    path = LANGS["en"]["lines"]
    rows, ids = [], set()
    for number, cells in read_tsv(path):
        cells += [""] * (5 - len(cells))
        line_id, key, text, emotion, take = cells[:5]
        if not key:
            sys.exit(f"lines.tsv:{number}: needs an id and a key, separated by a tab")
        if not re.fullmatch(r"[a-z0-9_]+(\.[a-z0-9_]+)*", line_id):
            sys.exit(f"lines.tsv:{number}: id {line_id!r} may use only a-z, 0-9, _ and dots")
        if line_id in ids:
            sys.exit(f"lines.tsv:{number}: id {line_id!r} is used twice")
        if emotion not in EMOTIONS:
            sys.exit(f"lines.tsv:{number}: emotion {emotion!r} is not one of {', '.join(EMOTIONS)}")
        text = text or key
        if "{n}" in text:
            sys.exit(f"lines.tsv:{number}: the text cannot contain {{n}}; write the words to say in column 3")
        ids.add(line_id)
        rows.append({"id": line_id, "key": key, "emotion": emotion,
                     "en": {"text": text, "take": take_of(path, number, take)}})
    path = LANGS["sr"]["lines"]
    by_id = {row["id"]: row for row in rows}
    for number, cells in read_tsv(path):
        cells += [""] * (3 - len(cells))
        line_id, text, take = cells[:3]
        if line_id not in by_id:
            sys.exit(f"lines.sr.tsv:{number}: id {line_id!r} is not in lines.tsv")
        if "sr" in by_id[line_id]:
            sys.exit(f"lines.sr.tsv:{number}: id {line_id!r} is used twice")
        if not text or re.search(r"[{}0-9]", text):
            sys.exit(f"lines.sr.tsv:{number}: needs a text without digits or {{}}: write numbers as words")
        by_id[line_id]["sr"] = {"text": text, "take": take_of(path, number, take)}
    missing = [row["id"] for row in rows if "sr" not in row]
    if missing:
        sys.exit(f"lines.sr.tsv: no Serbian text for {', '.join(missing)}")
    return rows


def settings_of(lang: str) -> dict:
    return {**ENGLISH, "emotions": EMOTIONS} if lang == "en" else dict(SERBIAN)


def canonical(value) -> str:
    """JSON as JavaScript's JSON.stringify writes it; scripts/voice/check.mjs compares the two."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def clip_hash(lang: str, row: dict) -> str:
    """8 hex digits from everything that changes the sound. scripts/voice/check.mjs computes the same."""
    settings = settings_of(lang)
    base = {k: v for k, v in settings.items() if k != "emotions"}
    controls = EMOTIONS[row["emotion"]] if lang == "en" else {}
    source = "|".join([canonical(base), canonical(controls), str(row[lang]["take"]), row[lang]["text"]])
    return hashlib.sha1(source.encode("utf-8")).hexdigest()[:8]


def seed_of(line_id: str, step: int) -> int:
    """Seed of a row: the first 8 hex digits of sha1(id), plus the step. Take t of a row tries the
    steps t * TAKES to t * TAKES + TAKES - 1, so a new take never repeats a seed of an old one."""
    return int(hashlib.sha1(line_id.encode()).hexdigest()[:8], 16) + step


# ---- Engines --------------------------------------------------------------------------------------

class Zonos:
    """The ZONOS3 MLX server, started for this run and stopped at its end."""

    def __init__(self) -> None:
        try:
            urllib.request.urlopen(f"{SERVER}/v2/capabilities", timeout=2)
            sys.exit(f"A server already runs on {SERVER}. Stop it: this script starts its own.")
        except (urllib.error.URLError, ConnectionError):
            pass
        env = {**os.environ, "SERVE_MODEL": str(ZONOS_DIR / "servers/ggml/gguf" / ENGLISH["backbone"]),
               "LACI_HEADS": "en_us=assets/laci_heads/zonos3_mini_heads.json", "UV_OFFLINE": "1"}
        env.pop("VIRTUAL_ENV", None)
        if (CACHE / "uv-cache").is_dir():
            env.setdefault("UV_CACHE_DIR", str(CACHE / "uv-cache"))
        self.log = open(CACHE / "zonos-server.log", "w")
        print(f"Starting the ZONOS3 server ({ENGLISH['backbone']}), log in {self.log.name}")
        self.process = subprocess.Popen(["bash", "servers/mlx/scripts/serve.sh"], cwd=ZONOS_DIR, env=env,
                                        stdout=self.log, stderr=subprocess.STDOUT, start_new_session=True)
        for _ in range(300):
            if self.process.poll() is not None:
                sys.exit(f"The ZONOS3 server stopped. See {self.log.name}")
            try:
                urllib.request.urlopen(f"{SERVER}/v2/capabilities", timeout=2)
                break
            except (urllib.error.URLError, ConnectionError):
                time.sleep(1)
        else:
            self.close()
            sys.exit("The ZONOS3 server did not start in 300 s")
        self.say("Warm up.", "neutral", 1)  # the first request compiles the graphs

    def say(self, text: str, emotion: str, seed: int):
        import soundfile as sf

        body = {"text": text, "language": "en_us", "speaker_embedding_id": ENGLISH["voice"],
                "speaker_mode": ENGLISH["speakerMode"], "controls": EMOTIONS[emotion], "seed": seed,
                "stream": False, "format": "wav", "laci": ENGLISH["laci"]}
        request = urllib.request.Request(f"{SERVER}/v2/generate", json.dumps(body).encode(),
                                         {"Content-Type": "application/json"})
        with urllib.request.urlopen(request, timeout=600) as response:
            return sf.read(io.BytesIO(response.read()), dtype="float32")

    def close(self) -> None:
        if self.process.poll() is None:
            os.killpg(self.process.pid, signal.SIGTERM)
            self.process.wait(timeout=60)
        self.log.close()


class StyleTTS2:
    def __init__(self) -> None:
        sys.path.insert(0, str(STYLETTS_DIR))
        from serbian_tts import SerbianTTS

        print(f"Loading {SERBIAN['model']}@{SERBIAN['revision'][:8]}, voice {SERBIAN['voice']}")
        self.tts = SerbianTTS(STYLETTS_DIR, device=os.environ.get("VOICE_DEVICE", "mps"))

    def say(self, text: str, emotion: str, seed: int):
        import torch

        torch.manual_seed(seed)
        if SERBIAN["dropEndMark"]:
            text = re.sub(r"[.!?]+$", "", text.strip())
        return self.tts.synthesize(text, SERBIAN["voice"]).numpy(), self.tts.sample_rate

    def close(self) -> None:
        pass


# ---- Audio ----------------------------------------------------------------------------------------

def problems_of(audio, rate: int, text: str) -> list[str]:
    """What is wrong with a raw take; empty when it is good."""
    import numpy as np

    audio = np.asarray(audio, dtype=np.float32).reshape(-1)
    peak = float(np.max(np.abs(audio))) if audio.size else 0.0
    if peak < 0.05:
        return [f"almost silent (peak {peak:.2f})"]
    loud = np.flatnonzero(np.abs(audio) > peak * SILENCE)
    out = []
    if ends_loud(audio, rate):
        out.append("ends on the last sample")
    speech = audio[loud[0]:loud[-1] + 1]
    if longest_pause(speech, rate) > LONG_PAUSE:
        out.append(f"silence over {LONG_PAUSE} s")
    seconds = speech.size / rate
    if seconds > 1.5 + 0.1 * len(text):
        out.append(f"{seconds:.1f} s, too long for the text")
    return out


def ends_loud(audio, rate: int) -> bool:
    """True when the last 20 ms are louder than -30 dB under the peak: the speech runs to the last
    sample, so the take was cut. scripts/voice/check.mjs uses the same rule on the MP3 files."""
    import numpy as np

    tail = audio[-int(0.02 * rate):]
    return float(np.sqrt(np.mean(tail ** 2))) > float(np.max(np.abs(audio))) * 10 ** (-30 / 20)


def longest_pause(audio, rate: int) -> float:
    """Longest run of 20 ms windows quieter than -40 dB under the loudest window, in seconds."""
    import numpy as np

    win = int(0.02 * rate)
    n = audio.size // win
    if not n:
        return 0.0
    rms = np.sqrt(np.mean(audio[: n * win].reshape(n, win) ** 2, axis=1) + 1e-12)
    quiet = rms < rms.max() * 10 ** (-40 / 20)
    run = best = 0
    for q in quiet:
        run = run + 1 if q else 0
        best = max(best, run)
    return best * 0.02


def tidy(audio, rate: int):
    """Trims the silence at both ends, keeps a short pad (silence added when the take has none),
    fades the end out, and scales the clip to the same peak as the others. ZONOS3 often stops
    inside the last sound of a line; the fade makes that end a short decay instead of a click."""
    import numpy as np

    audio = np.asarray(audio, dtype=np.float32).reshape(-1)
    peak = float(np.max(np.abs(audio))) or 1.0
    loud = np.flatnonzero(np.abs(audio) > peak * SILENCE)
    if loud.size:
        start = max(0, loud[0] - int(PAD_START * rate))
        end = loud[-1] + 1 + int(PAD_END * rate)
        audio = audio[start:end].copy()
        fade = min(audio.size, int(FADE_END * rate))
        audio[audio.size - fade:] *= np.cos(np.linspace(0, np.pi / 2, fade, dtype=np.float32)) ** 2
        audio = np.concatenate([audio, np.zeros(max(0, end - start - audio.size), dtype=np.float32)])
    return audio * (PEAK / peak)


def encode(audio, rate: int, target: Path, bitrate: str) -> None:
    """Resamples the clip to SAMPLE_RATE, scales it to PEAK again (the resampling filter moves the
    peaks of a 44.1 kHz take) and writes the MP3."""
    import numpy as np
    import soundfile as sf

    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "line.wav"
        sf.write(wav, audio, rate, subtype="FLOAT")
        if rate != SAMPLE_RATE:
            pcm = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(wav), "-ac", "1", "-ar", str(SAMPLE_RATE),
                                  "-f", "f32le", "-"], check=True, capture_output=True).stdout
            audio = np.frombuffer(pcm, dtype=np.float32)
            audio = audio * (PEAK / (float(np.max(np.abs(audio))) or 1.0))
            sf.write(wav, audio, SAMPLE_RATE, subtype="FLOAT")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-ac", "1", "-ar", str(SAMPLE_RATE),
                        "-c:a", "libmp3lame", "-b:a", bitrate, "-map_metadata", "-1", "-id3v2_version", "0",
                        str(target)], check=True)


def mp3_ms(path: Path) -> int:
    probe = subprocess.run(["ffprobe", "-loglevel", "error", "-show_entries", "format=duration",
                            "-of", "csv=p=0", str(path)], check=True, capture_output=True, text=True)
    return round(float(probe.stdout.strip()) * 1000)


# ---- Manifests ------------------------------------------------------------------------------------

HEADER = "// Generated by scripts/voice/generate.py from scripts/voice/lines.tsv and lines.sr.tsv. Do not edit.\n"


def write_english(rows: list[dict], hashes: dict[str, str], lengths: dict[str, int]) -> None:
    # Each clip as clip(id, hash, ms): the file path repeats the id, and the manifest is in the
    # first JS that the menu loads (scripts/size-budget.json), so the path is built in the code.
    groups: dict[str, list[str]] = {}
    for row in rows:
        groups.setdefault(normalize_key(row["key"]), []).append(
            f"clip({json.dumps(row['id'])}, \"{hashes[row['id']]}\", {lengths[row['id']]})")
    ids = "\n".join(f"  | '{row['id']}'" for row in rows)
    body = ",\n".join(f"  {json.dumps(key, ensure_ascii=False)}: [{', '.join(clips)}]"
                      for key, clips in groups.items())
    LANGS["en"]["manifest"].write_text(f"""{HEADER}
export type VoiceLineId =
{ids}

export interface VoiceClip {{
  readonly id: VoiceLineId
  /** Path under the site root (BASE_URL). */
  readonly file: string
  readonly ms: number
}}

/** The settings that recorded the English clips. */
export const VOICE_SETTINGS = {canonical(settings_of('en'))} as const

/** One clip: the file name holds the line id and a hash of its text and the voice settings. */
function clip(id: VoiceLineId, hash: string, ms: number): VoiceClip {{
  return {{ id, file: `voice/en/${{id}}.${{hash}}.mp3`, ms }}
}}

/**
 * English clips by line key: the text the game says, lower case, curly quotes made straight and
 * the end . ! or ? removed. {{n}} in a key matches any number. More than one clip: variants of the
 * line. voiceLines.sr.generated.ts has the Serbian recording of each clip, by its id.
 */
export const VOICE_LINES: Readonly<Record<string, readonly VoiceClip[]>> = {{
{body}
}}
""", encoding="utf-8")


def write_serbian(rows: list[dict], hashes: dict[str, str], lengths: dict[str, int]) -> None:
    body = ",\n".join(f"  {json.dumps(row['id'])}: [\"{hashes[row['id']]}\", {lengths[row['id']]}]"
                      for row in rows if row["id"] in hashes)
    LANGS["sr"]["manifest"].write_text(f"""{HEADER}
import type {{ VoiceLineId }} from './voiceLines.generated'

/** The settings that recorded the Serbian clips. */
export const VOICE_SETTINGS_SR = {canonical(settings_of('sr'))} as const

/**
 * The Serbian recording of each line, by the id of its English clip: [hash, ms]. The file is
 * voice/sr/<id>.<hash>.mp3. src/audio/Voice.ts loads this module only when the screen is Serbian.
 */
export const VOICE_SR: Readonly<Partial<Record<VoiceLineId, readonly [string, number]>>> = {{
{body}
}}
""", encoding="utf-8")


# ---- Main -----------------------------------------------------------------------------------------

def use_python_of(lang: str) -> None:
    """Runs this script again with the Python environment of the language, when it is another one."""
    venv = PYTHON[lang]
    if Path(sys.prefix).resolve() == venv.resolve():
        return
    python = venv / "bin" / "python"
    if not python.exists():
        sys.exit(f"{python} is missing. Run scripts/voice/setup.sh {lang} (VOICE_CACHE={CACHE})")
    os.execv(python, [str(python), __file__, *sys.argv[1:]])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("lang", choices=LANGS, help="en (ZONOS3-Mini) or sr (StyleTTS2 Serbian)")
    parser.add_argument("--force", action="store_true", help="record every line again")
    parser.add_argument("--ids", help="comma-separated ids to record (default: all); needs --out")
    parser.add_argument("--out", type=Path, help="write MP3 files here and leave the game unchanged")
    args = parser.parse_args()
    if args.ids and not args.out:
        sys.exit("--ids only writes to --out")
    rows = read_lines()
    use_python_of(args.lang)
    lang, settings = args.lang, settings_of(args.lang)
    if args.ids:
        wanted = set(args.ids.split(","))
        unknown = wanted - {row["id"] for row in rows}
        if unknown:
            sys.exit(f"unknown ids: {', '.join(sorted(unknown))}")
        rows = [row for row in rows if row["id"] in wanted]

    trial = args.out is not None
    out_dir = args.out if trial else ROOT / "public" / "voice" / lang
    out_dir.mkdir(parents=True, exist_ok=True)
    engine = None
    hashes, lengths, retakes, made = {}, {}, [], 0
    try:
        for row in rows:
            line = row[lang]
            digest = clip_hash(lang, row)
            target = out_dir / f"{row['id']}.{digest}.mp3"
            if args.force or trial or not target.exists():
                if engine is None:
                    engine = Zonos() if lang == "en" else StyleTTS2()
                best = None
                for attempt in range(TAKES):
                    audio, rate = engine.say(spoken(line["text"]), row["emotion"], seed_of(row["id"], line["take"] * TAKES + attempt))
                    problems = problems_of(audio, rate, line["text"])
                    if best is None or len(problems) < len(best[2]):
                        best = (audio, rate, problems, attempt)
                    if not problems:
                        break
                audio, rate, problems, attempt = best
                if attempt or problems:
                    retakes.append(f"{row['id']}: take {line['take']}, seed +{line['take'] * TAKES + attempt}"
                                   + (f", still {'; '.join(problems)}" if problems else ""))
                encode(tidy(audio, rate), rate, target, settings["bitrate"])
                made += 1
                print(f"  {target.name}  {line['text']}" + (f"  (seed +{line['take'] * TAKES + attempt})" if attempt else ""))
            hashes[row["id"]] = digest
            lengths[row["id"]] = mp3_ms(target)
    finally:
        if engine is not None:
            engine.close()

    if retakes:
        print("Made again with the next seed:\n  " + "\n  ".join(retakes))
    if trial:
        print(f"Wrote {made} files to {out_dir}")
        return
    keep = {f"{row['id']}.{hashes[row['id']]}.mp3" for row in rows}
    removed = 0
    for old in out_dir.glob("*.mp3"):
        if old.name not in keep:
            old.unlink()
            removed += 1
    (write_english if lang == "en" else write_serbian)(rows, hashes, lengths)
    size = sum((out_dir / name).stat().st_size for name in keep)
    total = sum(lengths.values()) / 1000
    print(f"Recorded {made}, kept {len(keep) - made}, deleted {removed} old files. {len(keep)} files, "
          f"{total:.0f} s, {size / 1024:.0f} KiB in {out_dir.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
