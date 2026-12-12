#!/usr/bin/env python3
"""Records every line in lines.tsv with Kitten TTS and writes the game's voice files.

Runs offline on a developer machine, never at build time or in the browser. The game plays
only the MP3 files that this script writes, so a player downloads no model.

    npm run voice                      # record new and changed lines, delete old files
    npm run voice -- --force           # record every line again
    npm run voice -- --voice Max --ids count.3,count.go --out /tmp/max
                                       # try another voice or a few lines: files go to --out, and the
                                       # game is not changed

Writes:
    public/voice/en/<id>.<hash>.mp3    one mono MP3 per row; the hash changes when the text or the
                                       voice settings change, so a browser never plays an old file
    src/audio/voiceLines.generated.ts  the typed manifest that src/audio/Voice.ts reads

Needs ffmpeg with libmp3lame on the PATH (`brew install ffmpeg`), and the packages in
requirements.txt. The first run downloads the model (about 100 MB) to the Hugging Face cache.
"""

# ---- Voice configuration: change a value, then run `npm run voice` again ----------------------
MODEL = "KittenML/kitten-tts-2-mini"  # Apache-2.0. Never KittenML/kitten-tts-2: its license is not open
MODEL_REVISION = "8e89ae2a718ee4bb893c67d67657e520e6112faf"  # Hugging Face commit of MODEL
VOICE = "Serena"  # kitten-tts-2-mini English: Eleanor, Martha, Serena, Iris, Grace, Edith,
#                   Diana, Otis, Vincent, Max, Danny
SPEED = 1.1  # 1.0 is the model's normal speed; a row in lines.tsv can set its own
PITCH = 0.0  # semitones up (or down when negative), with the ffmpeg rubberband filter; 0 = off
BITRATE = "48k"  # MP3, mono, 24 kHz
# -------------------------------------------------------------------------------------------------

import argparse
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]
LINES = Path(__file__).with_name("lines.tsv")
OUT_DIR = ROOT / "public" / "voice" / "en"
MANIFEST = ROOT / "src" / "audio" / "voiceLines.generated.ts"
URL_DIR = "voice/en"
SAMPLE_RATE = 24000
# Silence that stays before and after the trimmed speech, in seconds
PAD_START = 0.03
PAD_END = 0.08
# Samples quieter than this (relative to the peak) count as silence when the ends are trimmed
SILENCE = 0.02
# Every clip is scaled to this peak, so all lines play at the same loudness
PEAK = 0.89


def normalize_key(text: str) -> str:
    """The lookup key of a line. src/audio/Voice.ts `normalize` must give the same result."""
    text = re.sub(r"[\u2018\u2019]", "'", text.lower())
    text = re.sub(r"\s+", " ", text).strip()
    return re.sub(r"[.!?]+$", "", text)


def spoken(text: str) -> str:
    """Text for the model: straight quotes read better than curly ones."""
    return re.sub(r"[\u2018\u2019]", "'", text)


def read_lines() -> list[dict]:
    rows, ids = [], set()
    for number, raw in enumerate(LINES.read_text(encoding="utf-8").splitlines(), start=1):
        if not raw.strip() or raw.startswith("#"):
            continue
        cells = raw.split("\t")
        if cells[0] == "id":
            continue
        if len(cells) < 2 or not cells[1].strip():
            sys.exit(f"lines.tsv:{number}: needs an id and a key, separated by a tab")
        line_id, key = cells[0].strip(), cells[1].strip()
        text = cells[2].strip() if len(cells) > 2 and cells[2].strip() else key
        speed = float(cells[3]) if len(cells) > 3 and cells[3].strip() else SPEED
        if not re.fullmatch(r"[a-z0-9_]+(\.[a-z0-9_]+)*", line_id):
            sys.exit(f"lines.tsv:{number}: id {line_id!r} may use only a-z, 0-9, _ and dots")
        if line_id in ids:
            sys.exit(f"lines.tsv:{number}: id {line_id!r} is used twice")
        if "{n}" in text:
            sys.exit(f"lines.tsv:{number}: the text cannot contain {{n}}; write the words to say in column 3")
        ids.add(line_id)
        rows.append({"id": line_id, "key": key, "text": text, "speed": speed})
    return rows


def clip_hash(model: str, revision: str, voice: str, speed: float, pitch: float, text: str) -> str:
    """8 hex digits from everything that changes the sound. scripts/voice/check.mjs computes the same."""
    source = "|".join([model, revision, voice, f"{speed:.2f}", f"{pitch:.2f}", BITRATE, text])
    return hashlib.sha1(source.encode("utf-8")).hexdigest()[:8]


def load_model(model: str, revision: str):
    from huggingface_hub import hf_hub_download, snapshot_download
    from kittenml import KittenTTS

    config = json.loads(Path(hf_hub_download(model, "config.json", revision=revision)).read_text())
    # Only the English files: the repositories also hold other languages and other weights
    if "languages" in config:
        english = config["languages"]["en"]
        patterns = ["config.json", config.get("vocab", "vocab.json"), f"{config.get('g2p_dir', 'g2p')}/*",
                    english["model_file"], english["voices"]]
    else:
        patterns = ["config.json", config["model_file"], config["voices"]]
    folder = snapshot_download(model, revision=revision, allow_patterns=patterns)
    return KittenTTS(folder)


def tidy(audio: np.ndarray) -> np.ndarray:
    """Trims the silence at both ends and scales the clip to the same peak as the others."""
    audio = np.asarray(audio, dtype=np.float32).reshape(-1)
    peak = float(np.max(np.abs(audio))) or 1.0
    loud = np.flatnonzero(np.abs(audio) > peak * SILENCE)
    if loud.size:
        start = max(0, loud[0] - int(PAD_START * SAMPLE_RATE))
        end = min(audio.size, loud[-1] + int(PAD_END * SAMPLE_RATE))
        audio = audio[start:end]
    return audio * (PEAK / peak)


def encode(audio: np.ndarray, target: Path, pitch: float) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "line.wav"
        sf.write(wav, audio, SAMPLE_RATE, subtype="PCM_16")
        command = ["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav)]
        if pitch:
            command += ["-af", f"rubberband=pitch={2 ** (pitch / 12):.5f}"]
        command += ["-ac", "1", "-ar", str(SAMPLE_RATE), "-c:a", "libmp3lame", "-b:a", BITRATE,
                    "-map_metadata", "-1", "-id3v2_version", "0", str(target)]
        subprocess.run(command, check=True)


def mp3_ms(path: Path) -> int:
    probe = subprocess.run(["ffprobe", "-loglevel", "error", "-show_entries", "format=duration",
                            "-of", "csv=p=0", str(path)], check=True, capture_output=True, text=True)
    return round(float(probe.stdout.strip()) * 1000)


def write_manifest(rows: list[dict], files: dict[str, str], lengths: dict[str, int]) -> None:
    # Each clip as clip(id, hash, ms): the file path repeats the id, and the manifest is in the
    # first JS that the menu loads (scripts/size-budget.json), so the path is built in the code.
    groups: dict[str, list[str]] = {}
    for row in rows:
        digest = files[row["id"]].rsplit(".", 2)[1]
        groups.setdefault(normalize_key(row["key"]), []).append(
            f"clip({json.dumps(row['id'])}, \"{digest}\", {lengths[row['id']]})")
    ids = "\n".join(f"  | '{row['id']}'" for row in rows)
    body = ",\n".join(f"  {json.dumps(key, ensure_ascii=False)}: [{', '.join(clips)}]"
                      for key, clips in groups.items())
    settings = json.dumps({"model": MODEL, "revision": MODEL_REVISION, "voice": VOICE, "speed": SPEED,
                           "pitch": PITCH, "bitrate": BITRATE})
    MANIFEST.write_text(f"""// Generated by scripts/voice/generate.py from scripts/voice/lines.tsv. Do not edit.

export type VoiceLineId =
{ids}

export interface VoiceClip {{
  readonly id: VoiceLineId
  /** Path under the site root (BASE_URL). */
  readonly file: string
  readonly ms: number
}}

/** The settings that recorded the clips. */
export const VOICE_SETTINGS = {settings} as const

/** One clip: the file name holds the line id and a hash of its text and the voice settings. */
function clip(id: VoiceLineId, hash: string, ms: number): VoiceClip {{
  return {{ id, file: `{URL_DIR}/${{id}}.${{hash}}.mp3`, ms }}
}}

/**
 * Clips by line key: the text the game says, lower case, curly quotes made straight and the end
 * . ! or ? removed. {{n}} in a key matches any number. More than one clip: variants of the line.
 */
export const VOICE_LINES: Readonly<Record<string, readonly VoiceClip[]>> = {{
{body}
}}
""", encoding="utf-8")


def main() -> None:
    global VOICE, MODEL, MODEL_REVISION
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--force", action="store_true", help="record every line again")
    parser.add_argument("--voice", help="try another voice; needs --out")
    parser.add_argument("--model", help="try another model (Apache-2.0 Kitten TTS only); needs --out")
    parser.add_argument("--revision", default=None, help="commit of --model (default: main)")
    parser.add_argument("--ids", help="comma-separated ids to record (default: all); needs --out")
    parser.add_argument("--out", type=Path, help="write MP3 files here and leave the game unchanged")
    args = parser.parse_args()

    trial = args.out is not None
    if (args.voice or args.model or args.ids) and not trial:
        sys.exit("--voice, --model and --ids only write to --out. To change the game voice, edit VOICE at the top.")
    if args.model:
        MODEL, MODEL_REVISION = args.model, args.revision or "main"
    if args.voice:
        VOICE = args.voice
    if MODEL.rstrip("/").lower() == "kittenml/kitten-tts-2":
        sys.exit("KittenML/kitten-tts-2 uses the Stellon Labs Community License, which is not open. "
                 "Use kitten-tts-2-mini, -nano, -pico or a 0.8 model (Apache-2.0).")

    rows = read_lines()
    if args.ids:
        wanted = set(args.ids.split(","))
        unknown = wanted - {row["id"] for row in rows}
        if unknown:
            sys.exit(f"unknown ids: {', '.join(sorted(unknown))}")
        rows = [row for row in rows if row["id"] in wanted]

    out = args.out if trial else OUT_DIR
    out.mkdir(parents=True, exist_ok=True)
    model = None
    files, lengths, made = {}, {}, 0
    for row in rows:
        digest = clip_hash(MODEL, MODEL_REVISION, VOICE, row["speed"], PITCH, row["text"])
        name = f"{row['id']}.{VOICE.lower()}.mp3" if trial else f"{row['id']}.{digest}.mp3"
        target = out / name
        if args.force or trial or not target.exists():
            if model is None:
                print(f"Loading {MODEL}@{MODEL_REVISION[:8]}, voice {VOICE}")
                model = load_model(MODEL, MODEL_REVISION)
            audio = model.generate(spoken(row["text"]), voice=VOICE, speed=row["speed"])
            encode(tidy(audio), target, PITCH)
            made += 1
            print(f"  {name}  {row['text']}")
        files[row["id"]] = f"{URL_DIR}/{name}"
        lengths[row["id"]] = mp3_ms(target)

    if trial:
        print(f"Wrote {made} files to {out}")
        return

    keep = {Path(path).name for path in files.values()}
    removed = 0
    for old in OUT_DIR.glob("*.mp3"):
        if old.name not in keep:
            old.unlink()
            removed += 1
    write_manifest(rows, files, lengths)
    size = sum((OUT_DIR / name).stat().st_size for name in keep)
    print(f"Recorded {made}, kept {len(keep) - made}, deleted {removed} old files. "
          f"{len(keep)} files, {size / 1024:.0f} KiB in {OUT_DIR.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
