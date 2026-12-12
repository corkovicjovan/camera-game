# Voice credits

The MIT license of this repo covers the code only. The voice coach files in `public/voice/` are
synthetic: text-to-speech models made them on a developer computer with
`scripts/voice/generate.py`. No person recorded these lines. The models and the data behind them
keep the licenses below.

## English: ZONOS3-Mini

The files in `public/voice/en/`.

| Part | Author | License | Source |
| --- | --- | --- | --- |
| ZONOS3-Mini model weights (GGUF files, the default voice Savannah) | Zyphra | Apache-2.0 | https://huggingface.co/Zyphra/ZONOS3-Mini (commit 2921b8821772b0bd10a04456863d21abf9d2f283) |
| ZONOS3-Mini code (the MLX server that ran the model) | Zyphra | MIT | https://github.com/Zyphra/ZONOS3-Mini (commit 77a3bafdeb2eb2b99d1c15d2bf3339b6062bfc74) |

Settings: the voice Savannah in reference mode, the quantized edit backbone
`backbone-ptq-edit.gguf`, LACI on, one fixed seed per line. `ENGLISH` and `EMOTIONS` at the top of
`scripts/voice/generate.py` hold every setting.

## Serbian: StyleTTS2-76M Serbian, voice dragana

The files in `public/voice/sr/`.

| Part | Author | License | Source |
| --- | --- | --- | --- |
| StyleTTS2-76M Serbian model weights, voice presets and code | Viktor Skliznev (adlinga) | Apache-2.0 | https://huggingface.co/adlinga/styletts2-76m-serbian (commit 5b451e8a938f94b4c38b6158fc72be74c67a0a09) |
| Code of the model derived from StyleTTS2 | Yinghao Aaron Li and the StyleTTS2 authors | MIT | https://github.com/yl4579/StyleTTS2 |
| Serbian Common Voice Style TTS Dataset (the recordings behind the voice dragana) | Darko Milošević (daremc86) | CC BY 4.0 | https://huggingface.co/datasets/daremc86/serbian_common_voice |

The voice dragana comes from the recordings of the Serbian Common Voice Style TTS Dataset by
Darko Milošević, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). The
dataset card says that the speaker gave permission to use, process and publicly release the
recordings "for research and open-source TTS purposes". The game is open source.

Changes: the model read the Serbian text of `scripts/voice/lines.sr.tsv`. Each clip is trimmed at
both ends, scaled to one peak level and encoded as mono MP3 at 48 kbit/s.
