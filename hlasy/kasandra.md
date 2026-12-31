---
license: cc-by-4.0
language:
- cs
base_model:
- rhasspy/piper-voices
base_model_relation: quantized
library_name: phoonnx
pipeline_tag: text-to-speech
tags:
- phoonnx
- onnx
- vits
- text-to-speech
---

# vits-cs_cz-kasandra-medium-espeak

VITS (Piper) voice for [phoonnx](https://github.com/TigreGotico/phoonnx), converted to ONNX from [rhasspy/piper-voices/cs/cs_CZ/kasandra/medium](https://huggingface.co/rhasspy/piper-voices/tree/e9c8a39444359388adaa94255becb37a5a2b8e51/cs/cs_CZ/kasandra/medium).

## Model details

| Field | Value |
| --- | --- |
| Repository | `Phoonnx/vits-cs_cz-kasandra-medium-espeak` |
| Voice id | `piper/cs_CZ-kasandra-medium` |
| Languages | `cs-CZ` |
| Architecture | VITS (Piper) |
| Text input | espeak phonemes, IPA alphabet |
| Punctuation | Trained with the clause punctuation , . ! ? : ;. phoonnx 1.96.1a1 and later keep it at synthesis. |
| Sample rate | 22050 Hz |
| Speakers | 1 |
| Training code | Upstream training code; see [rhasspy/piper-voices/cs/cs_CZ/kasandra/medium](https://huggingface.co/rhasspy/piper-voices/tree/e9c8a39444359388adaa94255becb37a5a2b8e51/cs/cs_CZ/kasandra/medium) |
| Phonemizer | espeak-ng, voice cs |
| Training data | Not recorded upstream |
| Base model | Not recorded |
| Training checkpoint | None in this repository |
| Upstream | [rhasspy/piper-voices/cs/cs_CZ/kasandra/medium](https://huggingface.co/rhasspy/piper-voices/tree/e9c8a39444359388adaa94255becb37a5a2b8e51/cs/cs_CZ/kasandra/medium) |
| Trained by | Ondřej Šimek (ondrazarici) (upstream) |
| Licence | CC BY 4.0 |

QA method: ASR nemo-parakeet-tdt-0.6b-v3 int8. Sentences: FLORES-200 devtest, 3 sentences.

| Check | fp32 | int8 |
| --- | --- | --- |
| Result | pass | pass |
| WER | 0.043 | 0.043 |
| Characters per second | 14.5 to 15.7 | - |
| Length, int8 / fp32 | - | 0.98 to 1.00 |
| Graph size | 63.5 MB | 19.3 MB |
| Peak RSS | 285.7 MB | 248.1 MB |
| RTF (median of 3, 4 threads) | 0.035 | 0.092 |

Measured on 11th Gen Intel(R) Core(TM) i9-11900H @ 2.50GHz. RTF is synthesis time divided by audio length.

Each `<graph>_int8.onnx` file is the int8 copy of `<graph>.onnx`, made with onnxruntime.quantization.quantize_dynamic (onnxruntime 1.32.0) and QInt8 weights. The copy passes the int8 gate: its audio is finite and not silent, its length is 0.8 to 1.25 of the fp32 length, and its WER is at most the fp32 WER + 0.05.

## How to use

Install [phoonnx](https://github.com/TigreGotico/phoonnx):

```bash
pip install --pre phoonnx
```

The phonemes come from the espeak-ng program, so install it too (for example
`apt install espeak-ng`). Without it, `pip install --pre "phoonnx[espeak]"` gives
phoonnx the espyak port of espeak-ng. Some espyak phonemes differ from those of
espeak-ng, so the voice can say some words wrong with espyak.

Then run:

```python
import wave
from phoonnx.model_manager import TTSModelManager

manager = TTSModelManager()
manager.load()
manager.merge_default_voices()

voice = manager.voices["piper/cs_CZ-kasandra-medium"].load()

with wave.open("output.wav", "wb") as wav_file:
    voice.synthesize_wav("Všichni občané Vatikánu jsou římskokatolického vyznání.", wav_file)
```

In OVOS, phoonnx installs the `ovos-tts-plugin-phoonnx` plugin. Select this voice in
`mycroft.conf`:

```json
{
  "tts": {
    "module": "ovos-tts-plugin-phoonnx",
    "ovos-tts-plugin-phoonnx": {
      "voice": "piper/cs_CZ-kasandra-medium"
    }
  }
}
```

## Training data

The upstream card gives: URL: https://huggingface.co/ondrazarici/Cassandra-Kasandra-piper-cz; License: Creative Commons Attribution 4.0 International (CC BY 4.0). Training, as the upstream card states it: The voice model was trained using my own original recordings, and I own the rights to the dataset.

## Related links

- Upstream model: [rhasspy/piper-voices/cs/cs_CZ/kasandra/medium](https://huggingface.co/rhasspy/piper-voices/tree/e9c8a39444359388adaa94255becb37a5a2b8e51/cs/cs_CZ/kasandra/medium)
- phoonnx: https://github.com/TigreGotico/phoonnx
- TigreGotico: https://tigregotico.pt

## Ownership and licensing

Ondřej Šimek (ondrazarici) trained this model and publishes it at [rhasspy/piper-voices/cs/cs_CZ/kasandra/medium](https://huggingface.co/rhasspy/piper-voices/tree/e9c8a39444359388adaa94255becb37a5a2b8e51/cs/cs_CZ/kasandra/medium) under CC BY 4.0. TigreGotico Lda converted it to ONNX for phoonnx and publishes the conversion under the same licence. The conversion does not change the weights; the int8 copies quantize them. Credit Ondřej Šimek (ondrazarici) when you use this voice.
