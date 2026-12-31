# Third-party software, models and data

Dubmotion's own code is under MIT or Apache-2.0. Everything below was made by others and keeps its own license. Checked on 30 December 2026 against the license files and model pages of the exact versions named here.

## In the extension's package

| What | Version | Used for | License | Source |
|---|---|---|---|---|
| ONNX Runtime Web | 1.31.1, and 1.31.0-dev.20260914-8d85527a0 (inside Transformers.js) | Running the speech models | MIT, © Microsoft Corporation. It includes work of others, some under other licenses such as Apache-2.0 and MPL-2.0: see [its notices](https://github.com/microsoft/onnxruntime/blob/v1.31.1/ThirdPartyNotices.txt) | [microsoft/onnxruntime](https://github.com/microsoft/onnxruntime) |
| Transformers.js | 4.3.2 | Running Whisper, in a build that offers it; `fbank.js` follows its way of preparing the sound for the speaker model | Apache-2.0, © Hugging Face | [huggingface/transformers.js](https://github.com/huggingface/transformers.js) |
| @huggingface/tokenizers | 0.2.0 | Part of Transformers.js | Apache-2.0, © Hugging Face | [huggingface/tokenizers.js](https://github.com/huggingface/tokenizers.js) |
| @huggingface/jinja | 0.5.13 | Part of Transformers.js | MIT, © 2023 Hugging Face | [huggingface/huggingface.js](https://github.com/huggingface/huggingface.js) |
| tinyasr engine (`.wasm`) | commit `c2e03f2` (29 December 2026) | Understanding speech, finding the language | Apache-2.0 | [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr) |
| Supertonic inference code | Rewritten in JavaScript from the Python SDK (`engine/supertonic.js`) | Making the Turkish voice | MIT, © 2025 Supertone Inc. | [supertone-inc/supertonic](https://github.com/supertone-inc/supertonic) |

The package itself contains `third-party-notices.txt`, with the full text of these licenses and of ONNX Runtime's notices.

## Models

They are not inside the package. The extension downloads them during setup from [dubmotion/dubmotion-models](https://huggingface.co/dubmotion/dubmotion-models) on Hugging Face, the translation model only in browsers without a translator of their own; Whisper is published there and not used yet ([docs/MODELS.md](docs/MODELS.md)). In version 1.0.0 they came inside the package.

| Model | Pack | Used for | License | Source, and what we changed |
|---|---|---|---|---|
| **Supertonic 3** and its ten voices | Turkish voice | Speaking Turkish | **BigScience Open RAIL-M** ([full text](licenses/supertonic-3-OpenRAIL-M.txt)). It has use restrictions: see below | [Supertone/supertonic-3](https://huggingface.co/Supertone/supertonic-3), revision `3cadd1e`. Four files were converted from 32-bit to 16-bit numbers, and their weights were moved to files of their own (.data). For graphics cards that need 32-bit numbers, the original graphs are added with new addresses for the weights and without the large weights themselves, and with maps we made; the browser widens the 16-bit weights to 32 bits |
| **tinyasr** en-ru-uk, **tinylid** | Listening | Speech to text, spoken language | Apache-2.0. Trained mainly on [YODAS v3](https://huggingface.co/datasets/espnet/yodas3) (ESPnet), CC BY 3.0 | [dkaraush/tinyasr](https://github.com/dkaraush/tinyasr), commit `c2e03f2`. Unchanged |
| **Silero VAD** (two copies: one comes with tinyasr) | Helper files, Listening | Finding where somebody speaks | MIT, © 2020-present Silero Team ([text](licenses/silero-vad-MIT.txt)) | [snakers4/silero-vad](https://github.com/snakers4/silero-vad), through [onnx-community](https://huggingface.co/onnx-community/silero-vad). Unchanged |
| **WeSpeaker** ResNet34-LM | Helper files | Telling speakers apart | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), by the WeSpeaker team | [Wespeaker/wespeaker-voxceleb-resnet34-LM](https://huggingface.co/Wespeaker/wespeaker-voxceleb-resnet34-LM), made smaller (8-bit) by [onnx-community](https://huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM). Unchanged by us |
| **QuickMT** en-tr | Translation | English to Turkish, in browsers without a translator of their own | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), by the quickmt project | [quickmt/quickmt-en-tr](https://huggingface.co/quickmt/quickmt-en-tr) by the quickmt project, through the 8-bit version [value-productions/quickmt-en-tr-int8](https://huggingface.co/value-productions/quickmt-en-tr-int8), revision `2201345`. Put into one file for our own engine: the weights keep their values, the scales of the rows are stored as reciprocals, small tables were widened to 32 bits, and the table of positions was cut to the first 288 |
| **Whisper** small.en (optional) | Better understanding of English | Speech to text | Apache-2.0 on OpenAI's model page | [openai/whisper-small.en](https://huggingface.co/openai/whisper-small.en), converted by [onnx-community](https://huggingface.co/onnx-community/whisper-small.en_timestamped). Unchanged by us |
| **English names read in Turkish** | Helper files | Saying English names | BSD-style, © 1993-2015 Carnegie Mellon University ([text](licenses/cmudict-BSD.txt)) | Made by us from the [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict): its sounds are written with Turkish letters |

### The Turkish voice may not be used for everything

Supertonic 3 is open to use, change and pass on, but its license forbids some uses. The restrictions apply to everybody who uses the voice through Dubmotion, and to anybody who passes it on. In short, it must not be used to break the law, to harm or exploit people, to spread false information meant to harm, to imitate a person without their consent, to harass or discriminate, to give medical advice, for decisions about somebody's legal rights or for law enforcement, or to publish generated speech without saying that a machine made it. The binding text is Attachment A of [the license](licenses/supertonic-3-OpenRAIL-M.txt).

The MIT and Apache-2.0 licenses of our code do not lift these restrictions.

## Data used to make parts of our code

| Part | Made with |
|---|---|
| `engine/gender-weights.js`, which chooses a man's or a woman's voice | The WeSpeaker model above, recordings from VoxCeleb, and [LibriSpeech](https://www.openslr.org/12) (CC BY 4.0, V. Panayotov, G. Chen, D. Povey and S. Khudanpur) |

## Used to build, not shipped

Vite (MIT) and sharp (Apache-2.0; the libvips it brings is LGPL-3.0-or-later). They run on the builder's computer and none of their code is in the package.

## Services you can connect

Groq, DeepL, Google Gemini and Cloudflare are used with your own key and under their own terms. Chrome's built-in translator is part of Chrome. None of them is part of Dubmotion.

## MIT License

The text below applies to each item marked MIT above, with the copyright line given there.

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The Apache License 2.0 is in [LICENSE-APACHE](LICENSE-APACHE).
