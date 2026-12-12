#!/bin/bash
# Makes the models and Python environments that scripts/voice/generate.py and listen.py use, in
# VOICE_CACHE (default ~/.cache/camera-game-voice-pilot). A part that is there already is skipped.
#
#   scripts/voice/setup.sh en     ZONOS3-Mini: code, MLX server environment, GGUF files (about 1.2 GB)
#   scripts/voice/setup.sh sr     StyleTTS2-76M Serbian: model files and its environment (about 1 GB)
#   scripts/voice/setup.sh asr    Whisper large-v3-turbo (MLX) for listen.py (about 1.6 GB)
#   scripts/voice/setup.sh all
#
# Needs an Apple Silicon Mac (MLX), uv (`brew install uv`), git and ffmpeg (`brew install ffmpeg`).
# The commits below are the ones that recorded the game's files; keep them in step with ENGLISH
# and SERBIAN in generate.py.
set -euo pipefail

cache="${VOICE_CACHE:-$HOME/.cache/camera-game-voice-pilot}"
zonos_code=77a3bafdeb2eb2b99d1c15d2bf3339b6062bfc74      # github.com/Zyphra/ZONOS3-Mini
zonos_files=2921b8821772b0bd10a04456863d21abf9d2f283     # huggingface.co/Zyphra/ZONOS3-Mini
styletts_files=5b451e8a938f94b4c38b6158fc72be74c67a0a09  # huggingface.co/adlinga/styletts2-76m-serbian
mkdir -p "$cache"
export UV_CACHE_DIR="${UV_CACHE_DIR:-$cache/uv-cache}" HF_HOME="${HF_HOME:-$cache/hf}"
unset VIRTUAL_ENV

hf() { uvx --from "huggingface-hub[cli]==2.7.0" hf "$@"; }

english() {
    local src="$cache/zonos3-src"
    if [[ ! -d "$src/.git" ]]; then
        git clone https://github.com/Zyphra/ZONOS3-Mini "$src"
    fi
    git -C "$src" checkout --quiet "$zonos_code"
    (cd "$src" && uv sync --locked --package zonos3-mlx --group phonemize)
    # The quantized edit backbone (pause rows for one-word lines), the codec decoder, the speaker
    # encoder, the steering controls and the default voices
    hf download Zyphra/ZONOS3-Mini --revision "$zonos_files" --local-dir "$src/servers/ggml" \
        gguf/backbone-ptq-edit.gguf gguf/zac-keep2.gguf gguf/spk-encoder.gguf gguf/steer.gguf
    echo "ZONOS3-Mini ready in $src"
}

serbian() {
    local dir="$cache/styletts2-sr" venv="$cache/venv-styletts2"
    hf download adlinga/styletts2-76m-serbian --revision "$styletts_files" --local-dir "$dir"
    if [[ ! -x "$venv/bin/python" ]]; then
        uv venv --python 3.11 "$venv"
    fi
    uv pip install --python "$venv/bin/python" -r "$dir/requirements.txt" \
        torch==2.15.0 transformers==5.16.1 numpy==2.4.6 soundfile==0.14.0 scipy==1.17.1 safetensors==0.8.0
    echo "StyleTTS2 Serbian ready in $dir"
}

asr() {
    local venv="$cache/venv-asr"
    if [[ ! -x "$venv/bin/python" ]]; then
        uv venv --python 3.12 "$venv"
    fi
    uv pip install --python "$venv/bin/python" mlx==0.32.5 mlx-whisper==0.4.3
    hf download mlx-community/whisper-large-v3-turbo
    echo "Whisper ready in $venv"
}

case "${1:-}" in
    en) english ;;
    sr) serbian ;;
    asr) asr ;;
    all) english; serbian; asr ;;
    *) echo "usage: $0 en|sr|asr|all" >&2; exit 2 ;;
esac
