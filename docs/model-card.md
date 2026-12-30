---
license: other
license_name: each-model-keeps-its-own-license
license_link: https://huggingface.co/dubmotion/dubmotion-models/blob/main/models__NOTICE.txt
language:
  - tr
  - en
  - ru
  - uk
tags:
  - text-to-speech
  - automatic-speech-recognition
  - voice-activity-detection
  - translation
  - onnx
  - browser-extension
base_model:
  - Supertone/supertonic-3
  - onnx-community/silero-vad
  - onnx-community/wespeaker-voxceleb-resnet34-LM
  - onnx-community/whisper-small.en_timestamped
  - quickmt/quickmt-en-tr
inference: false
---

# The speech models of Dubmotion

[Dubmotion](https://cebersaban44-rgb.github.io/dubmotion/en/) is a free browser extension that dubs YouTube videos into Turkish on the viewer's own computer ([source code](https://github.com/cebersaban44-rgb/dubmotion)). It downloads these files once, during setup. They are here for the extension. If you want to use one of the models yourself, take the original: the table below links to each.

We made none of these models. Each keeps its own license, and we are not affiliated with their makers.

## What is here

{{PACKS}}

| Model | Files that begin with | Origin | License | What we changed |
|---|---|---|---|---|
| **Supertonic 3**, the Turkish voice, with its ten voice styles | `models__Supertone__` | [Supertone/supertonic-3](https://huggingface.co/Supertone/supertonic-3), revision `3cadd1ee6394adea1bd021217a0e650ede09a323` | BigScience Open RAIL-M ([text](https://huggingface.co/dubmotion/dubmotion-models/blob/main/licenses/supertonic-3-OpenRAIL-M.txt)). **It has use restrictions, see below** | Four files were converted from 32-bit to 16-bit numbers, and their weights were moved to files of their own (.data). For graphics cards that need 32-bit numbers, the original graphs are added with new addresses for the weights and without the large weights themselves, and with maps we made |
| **tinyasr** en-ru-uk and **tinylid**, speech to text and spoken language | `models__tinyasr__` | [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr), commit `c2e03f26442ab2e4b9e14c3919a85eede2f86d84` | Apache-2.0. Trained mainly on [YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (ESPnet), CC BY 3.0 | Nothing |
| **Silero VAD**, finds where somebody speaks. A second copy comes with tinyasr | `models__onnx-community__silero-vad__` | [snakers4/silero-vad](https://github.com/snakers4/silero-vad), through [onnx-community/silero-vad](https://huggingface.co/onnx-community/silero-vad), revision `e71cae966052b992a7eca6b17738916ce0eca4ec` | MIT, © 2020-present Silero Team ([text](https://huggingface.co/dubmotion/dubmotion-models/blob/main/licenses/silero-vad-MIT.txt)) | Nothing |
| **WeSpeaker** ResNet34-LM, tells speakers apart | `models__onnx-community__wespeaker-voxceleb-resnet34-LM__` | [Wespeaker/wespeaker-voxceleb-resnet34-LM](https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM), made smaller (8-bit) by [onnx-community](https://huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM), revision `6a61a1833ff2583aabeba044f5c8221f00b67ceb` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), by the WeSpeaker team | Nothing |
| **QuickMT** en-tr, translates English into Turkish. Downloaded only in browsers without a translator of their own | `models__ceviri-entr__` | [quickmt/quickmt-en-tr](https://huggingface.co/quickmt/quickmt-en-tr) by the quickmt project, through the 8-bit version [value-productions/quickmt-en-tr-int8](https://huggingface.co/value-productions/quickmt-en-tr-int8), revision `220134531ec6e5c0f9c44379659ad94518bd21bc` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), by the quickmt project | Put into one file for our own engine: the weights keep their values, the scales of the rows are stored as reciprocals, small tables were widened to 32 bits, and the table of positions was cut to the first 288 |
| **Whisper** small.en, optional | `models__onnx-community__whisper-small.en_timestamped__` | [openai/whisper-small.en](https://huggingface.co/openai/whisper-small.en), converted by [onnx-community](https://huggingface.co/onnx-community/whisper-small.en_timestamped), revision `8085393831131554ad978a4e438295a734d3d2c0` | Apache-2.0 on OpenAI's model page | Nothing |
| **English names read in Turkish**, a word list | `models__lexicon__` | [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) | BSD-style, © 1993-2015 Carnegie Mellon University ([text](https://huggingface.co/dubmotion/dubmotion-models/blob/main/licenses/cmudict-BSD.txt)) | We made it from the dictionary: its sounds are written with Turkish letters |

The same is in `models__NOTICE.txt`, which the extension downloads with every pack. The full license texts are in [`licenses`](https://huggingface.co/dubmotion/dubmotion-models/tree/main/licenses).

## The Turkish voice may not be used for everything

Supertonic 3 is open to use, change and pass on, but its license forbids some uses, and that applies to everybody who takes these files. In short, it must not be used to break the law, to harm or exploit people, to spread false information meant to harm, to imitate a person without their consent, to harass or discriminate, to give medical advice, for decisions about somebody's legal rights or for law enforcement, or to publish generated speech without saying that a machine made it. The binding text is Attachment A of [the license](https://huggingface.co/dubmotion/dubmotion-models/blob/main/licenses/supertonic-3-OpenRAIL-M.txt).

## How the files are named

- `/` in a path is written as `__`: `models/tinyasr/LICENSE` is `models__tinyasr__LICENSE`.
- A file larger than 16 MB is cut into pieces that end in `.000`, `.001` and so on. Put together in this order, they are the original file.
- The extension carries a list with the SHA-256 of every piece and refuses anything else. How the files are made and checked: [MODELS.md](https://github.com/cebersaban44-rgb/dubmotion/blob/main/docs/MODELS.md).

Installed copies of the extension download from one fixed commit of this repository. So files are added here, but the history is never rewritten.

Downloading them sends Hugging Face what every download does, such as your IP address, and nothing about the videos you watch.

## Türkçe

Bu dosyalar, YouTube videolarını bilgisayarında Türkçe seslendiren ücretsiz [Dubmotion](https://cebersaban44-rgb.github.io/dubmotion/) eklentisinin ses ve dil modelleridir. Eklenti onları kurulumda bir kez indirir; elle indirmen gerekmez. Modelleri biz yapmadık: her birinin kaynağı, sürümü, lisansı ve bizim neyi değiştirdiğimiz yukarıdaki tabloda yazar. Türkçe sesi üreten Supertonic 3'ün lisansı bazı kullanımları yasaklar: yasa dışı işler, birine zarar vermek, birini izinsiz taklit etmek ve yalan bilgi yaymak bunların arasındadır.
