---
license: mit
library_name: phoonnx
pipeline_tag: text-to-speech
language:
- cs
tags:
- phoonnx
- vits
---

# vits-cs_cz-jirka-medium-espeak

A VITS model by Rhasspy, from [rhasspy/piper-voices/cs/cs_CZ/jirka/medium](https://huggingface.co/rhasspy/piper-voices/tree/main/cs/cs_CZ/jirka/medium), packaged for [phoonnx](https://github.com/TigreGotico/phoonnx), our ONNX text-to-speech library.

Upstream retrained this voice on the Piper 1.5 base models. The retrained voice is [Phoonnx/vits-cs_cz-jirka-medium-espeak-v2](https://huggingface.co/Phoonnx/vits-cs_cz-jirka-medium-espeak-v2), which replaces this repository.

## Model details

| | |
|---|---|
| Architecture | [VITS](https://huggingface.co/collections/Phoonnx/vits-6af8ea9ae9adb8b94ec31a65) |
| Upstream | [rhasspy/piper-voices/cs/cs_CZ/jirka/medium](https://huggingface.co/rhasspy/piper-voices/tree/main/cs/cs_CZ/jirka/medium) |
| Author | Rhasspy |
| Languages | `cs-CZ` |
| Text input | espeak phonemes, IPA alphabet |

## How to use

```bash
pip install --pre phoonnx
```

The phonemes come from the espeak-ng program, so install it too (for example
`apt install espeak-ng`). Without it, `pip install --pre "phoonnx[espeak]"` gives
phoonnx the espyak port of espeak-ng. Some espyak phonemes differ from those of
espeak-ng, so the voice can say some words wrong with espyak.

```python
import wave
from phoonnx.model_manager import TTSModelManager

manager = TTSModelManager()
manager.load()
manager.merge_default_voices()

voice = manager.voices["piper/cs_CZ-jirka-medium"].load()

with wave.open("output.wav", "wb") as wav_file:
    text = "..."  # a sentence in cs-CZ
    voice.synthesize_wav(text, wav_file)
```

In OVOS, phoonnx installs the `ovos-tts-plugin-phoonnx` plugin. Select the voice in `mycroft.conf`:

```json
{"tts": {"module": "ovos-tts-plugin-phoonnx", "ovos-tts-plugin-phoonnx": {"voice": "piper/cs_CZ-jirka-medium"}}}
```

## Text front end

phoonnx hands the text to [scriptconv](https://github.com/TigreGotico/scriptconv), our text conversion library, which normalises it and turns it into the model's input:

- `espeak`: `EspeakPhonemizer` from `scriptconv_copyleft.phonemizers.mul`, installed by the `scriptconv[espeak]` extra.

## phoonnx voices

- `piper/cs_CZ-jirka-medium`

## Licence

The upstream declares the licence `mit` in the model card of rhasspy/piper-voices.

## Related projects

- [phoonnx](https://github.com/TigreGotico/phoonnx): runs this model, in Python and in OVOS.
- [scriptconv](https://github.com/TigreGotico/scriptconv): text normalisation, script conversion and phonemizers for phoonnx.
- [phoonnx.js](https://github.com/TigreGotico/phoonnx.js): runs VITS voices with espeak or unicode input in the browser; live demo at [tigregotico.pt/demo](https://tigregotico.pt/demo).
- The [VITS](https://huggingface.co/collections/Phoonnx/vits-6af8ea9ae9adb8b94ec31a65) collection: every VITS model packaged for phoonnx.
