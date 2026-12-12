#!/usr/bin/env python3
"""Transcribes the voice files of one language with Whisper and lists the lines it hears wrong.

    python3 scripts/voice/listen.py en [--ids count.3,count.go]
    python3 scripts/voice/listen.py sr

A line that Whisper hears with other words needs a listen, and often a new take: raise its take in
lines.tsv (en) or lines.sr.tsv (sr) and run `npm run voice -- <lang>` again. Whisper does not know
some words ("Ku-ku", "Bit bloks"), so read each hit before you change a take.

Whisper large-v3-turbo (MLX) runs in VOICE_CACHE/venv-asr; scripts/voice/setup.sh asr makes it.
Changes no file.
"""

import argparse
import os
import re
import sys
import unicodedata
from pathlib import Path

CACHE = Path(os.environ.get("VOICE_CACHE", "~/.cache/camera-game-voice-pilot")).expanduser()
VENV = CACHE / "venv-asr"
WHISPER = "mlx-community/whisper-large-v3-turbo"
ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
CYRILLIC = dict(zip("абвгдђежзијклљмнњопрстћуфхцчџш", ["a", "b", "v", "g", "d", "đ", "e", "ž", "z", "i", "j", "k", "l",
                                                        "lj", "m", "n", "nj", "o", "p", "r", "s", "t", "ć", "u", "f", "h",
                                                        "c", "č", "dž", "š"]))
# Words that Whisper writes another way for a correct line
SAME = {"en": {"3": "three", "2": "two", "1": "one", "to": "two", "too": "two", "won": "one", "peek a boo": "peekaboo",
               "hurray": "hooray", "xs": "x's", "ok": "okay", "woo hoo": "woohoo"},
        "sr": {"3": "tri", "2": "dva", "1": "jedan", "ku ku": "kuku", "100": "sto", "90": "devedeset"}}


def words(text: str, lang: str) -> list[str]:
    text = "".join(CYRILLIC.get(c, c) for c in unicodedata.normalize("NFC", text.lower()))
    text = re.sub(r"[\u2018\u2019]", "'", text).replace("-", " ")
    text = " ".join(re.sub(r"[^\w\s']", " ", text).split())
    for phrase, same in SAME[lang].items():
        text = re.sub(rf"\b{re.escape(phrase)}\b", same, text)
    return text.split()


def wer(ref: list[str], hyp: list[str]) -> float:
    d = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        prev, d[0] = d[0], i
        for j, h in enumerate(hyp, 1):
            prev, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, prev + (r != h))
    return d[len(hyp)] / max(1, len(ref))


def lines(lang: str) -> list[tuple[str, str]]:
    path = HERE / ("lines.tsv" if lang == "en" else "lines.sr.tsv")
    out = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        if not raw.strip() or raw.startswith("#"):
            continue
        cells = [cell.strip() for cell in raw.split("\t")]
        if cells[0] == "id":
            continue
        out.append((cells[0], (cells[2] or cells[1]) if lang == "en" else cells[1]))
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("lang", choices=("en", "sr"))
    parser.add_argument("--ids", help="comma-separated ids (default: all)")
    args = parser.parse_args()
    if Path(sys.prefix).resolve() != VENV.resolve():
        python = VENV / "bin" / "python"
        if not python.exists():
            sys.exit(f"{python} is missing. Run scripts/voice/setup.sh asr")
        os.execv(python, [str(python), __file__, *sys.argv[1:]])
    os.environ.setdefault("HF_HOME", str(CACHE / "hf"))  # where setup.sh asr put the model
    import mlx_whisper

    wanted = set(args.ids.split(",")) if args.ids else None
    hits, total = 0, 0
    for line_id, text in lines(args.lang):
        if wanted and line_id not in wanted:
            continue
        found = sorted((ROOT / "public/voice" / args.lang).glob(f"{line_id}.????????.mp3"))
        if not found:
            print(f"{line_id}\tno file")
            continue
        heard = mlx_whisper.transcribe(str(found[0]), path_or_hf_repo=WHISPER, language=args.lang, temperature=0.0,
                                       condition_on_previous_text=False)["text"].strip()
        total += 1
        error = wer(words(text, args.lang), words(heard, args.lang))
        if error:
            hits += 1
            print(f"{line_id}\t{error:.2f}\t{text}\t{heard}", flush=True)
    print(f"{hits} of {total} lines heard with other words", file=sys.stderr)


if __name__ == "__main__":
    main()
