# Models

The speech models are not in this repository and not in the extension's package. They are in a public repository on Hugging Face, [dubmotion/dubmotion-models](https://huggingface.co/dubmotion/dubmotion-models), and the extension downloads them once, during setup: about 255 MB, and 199 MB more in a browser without a translator of its own (Brave). Whisper is published there too, but version 1.0.1 doesn't offer it. The code that loads a model asks for `/models/…` and gets the downloaded file (`engine/yerel.js`). In version 1.0.0 the files were inside the package; whoever updates from it gets them once more by themselves ([how](ARCHITECTURE.md#packs)).

`extension/paketler.json` is the list: which pack has which files, their size, and the SHA-256 of every 16 MB piece. It ships inside the extension, so a downloaded file that was changed on the way, or on the server, is refused. The engines themselves (`.js`, `.wasm`) are code and always come inside the package; the store does not allow downloading code.

**Why pieces.** Hugging Face could also send a part of a large file (`Range`). A piece that is a file of its own needs nothing but a plain download, so it also works through a proxy or a security program that drops such requests, and the same files could move to any other server. A download that broke off goes on with the next missing piece, and each is checked before it is kept.

**Why the address names a commit.** `MODEL_BASE` in `tools/config.mjs` is `https://huggingface.co/dubmotion/dubmotion-models/resolve/<commit>/`. What is behind it never changes, whatever is uploaded later, so an old version of the extension keeps working. `main` would not do: a new file with an old name would break every installed copy.

**What it needs from the browser.** No permission: Hugging Face lets every page read public files, and so does the server under `hf.co` that it forwards large ones to. Both are in `connect-src`, which the build writes into the manifest (`tools/config.mjs`).

## The voice model's files

The voice model is four networks, and each is two files: `.onnx` says how the network is built, `.data` holds its weights. ONNX Runtime puts the weights from a `.data` file straight on the graphics card. When they were inside the `.onnx` file, it first copied them into WebAssembly memory, and that memory never gets smaller again.

The weights are 16-bit numbers. Some graphics cards, such as the GTX 900 and 1000 series, cannot calculate with those (they lack `shader-f16`), and the same weights in 32 bits would add 400 MB. So the pack has a second set of small files, about 1.4 MB, for these cards:

| Folder | Files | For |
|---|---|---|
| `onnx_fp16d` | `.onnx` and `.data` | Cards with `shader-f16` |
| `onnx_buyut` | `.onnx`, a graph for 32-bit numbers, and `.harita.json`, a map | Cards without it. While `engine/f16-buyut.js` reads the `.data` file of the other folder, it widens each number to 32 bits and puts it where the map says |

`tts.worker.js` picks the folder; `CFG.tts` in `engine/common.js` names them. Widened numbers are no more exact than before, so both kinds of card speak from the same weights. `tests/voice-weights.test.mjs` checks the widening. The path was tried on a card that has `shader-f16`, by making it take the other folder, and not yet on a card without it.

### Making them

Both tools need Python with `onnx` and `numpy`, and are run in the folder that has `models/` in it:

1. Put the original files (see [the table](#where-the-current-files-come-from)) into `models/Supertone/supertonic-3`, and the four networks in 16 bits into `onnx_fp16` beside `onnx`. Ours were converted with the float16 converter in ONNX Runtime's Python package (`onnxruntime.transformers`). There is no script for that step here yet, so a new conversion may differ from ours in some bytes.
2. `python <repository>/tools/split-voice-weights.py` makes `onnx_fp16d` and `onnxd`, with the weights in files of their own, and checks that no number changed. `onnxd` is only needed for the next step.
3. `python <repository>/tools/make-voice-maps.py` makes `onnx_buyut` and checks it against the 16-bit weights.

## Rules for downloaded models

1. **What was published stays.** Installed copies keep downloading from their commit. So the repository on Hugging Face is never deleted, renamed or made private, and its history is never rewritten or squashed. New files are a new commit.
2. **A changed file is downloaded again by everybody.** The extension knows each file by its content: when an update brings a list with a different file, the old copy is dropped and the new one is fetched, while unchanged files stay. Until then the player, the popup and the settings say that the voice files are being renewed, and how far it is. So change a required model only when it is worth 200 MB to every user, and never in the same version as an urgent fix.
3. **Each commit holds every file of its list,** also the unchanged ones, because the list has one address.
4. **Every pack brings the licenses.** `models/NOTICE.txt` names each model, its license and what we changed; it is part of every pack. The same text is in [licenses/models-NOTICE.txt](../licenses/models-NOTICE.txt). `tools/check-models.mjs` checks it.
5. **The models and the extension have no common number.** An extension version says which models it uses through its list and the commit in its address.
6. **A pack is needed always, never, or only by some browsers.** `required` in `PACKS` (`tools/models.mjs`) is `true`, `false`, or `'cevirmen-yok'`: only in a browser without a translator of its own. `isRequired` in `engine/packs.js` decides it, and everything else gets a plain yes or no. A pack that is not needed is offered in the settings only if `OPTIONAL_PACKS` in `tools/config.mjs` names it; with `[]`, Whisper and its 27 MB runtime stay out.

## Publishing

The files are on the maintainer's computer in a folder with `models/…` in it, because some were [made there](#making-them).

1. Make the list and the folder to upload. `PACKS` in the script says which pack has which files:
   ```
   node tools/models.mjs --from <folder>
   ```
   It writes `extension/paketler.json` and `dist/models/`, with the page people see ([model-card.md](model-card.md)) and the licenses. A large file becomes `….000`, `….001` and so on; a small one keeps its name, with `__` for `/`.
2. Upload the folder, with a token of your own that may write to the repository:
   ```
   hf upload dubmotion/dubmotion-models dist/models . --commit-message "Models 2"
   ```
3. Take the 40 characters of the new commit from **Files › History** on Hugging Face and put them into `MODEL_BASE` in `tools/config.mjs`. The build stops if the address is missing or does not name one commit.
4. Check what others get: download the repository without a token and compare it with the list.
   ```
   hf download dubmotion/dubmotion-models --revision <commit> --local-dir check
   node tools/check-models.mjs check
   ```
5. Open a pull request with the address and the new list. Only after that, make an extension version that uses them.

If Hugging Face ever goes away, the same folder can be a GitHub release (**Actions › Publish models** checks and publishes one). The extension then needs two more permissions, which turn it off for everybody until they accept (`tools/config.mjs`).

## Where the current files come from

| Model | Source | Revision | Changed by us |
|---|---|---|---|
| Supertonic 3 (Turkish voice) | `huggingface.co/Supertone/supertonic-3` | `3cadd1ee6394adea1bd021217a0e650ede09a323` | Four files converted from 32-bit to 16-bit, with the weights moved to files of their own. For cards that need 32 bits, the original graphs with new addresses for the weights, and maps |
| tinyasr en-ru-uk, tinylid | `github.com/dkaraush/tinyasr` | `c2e03f26442ab2e4b9e14c3919a85eede2f86d84` | No |
| Silero VAD | `huggingface.co/onnx-community/silero-vad` | `e71cae966052b992a7eca6b17738916ce0eca4ec` | No |
| WeSpeaker ResNet34-LM | `huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM` | `6a61a1833ff2583aabeba044f5c8221f00b67ceb` | No (8-bit version by onnx-community) |
| QuickMT en-tr (translation, only where the browser has none) | `huggingface.co/value-productions/quickmt-en-tr-int8`, made from `huggingface.co/quickmt/quickmt-en-tr` | `220134531ec6e5c0f9c44379659ad94518bd21bc` | Put into one file for our engine (`engine/ceviri-motor.js`), values unchanged. Made with `tools/make-translation-model.py` |
| Whisper small.en (optional) | `huggingface.co/onnx-community/whisper-small.en_timestamped` | `8085393831131554ad978a4e438295a734d3d2c0` | No (smaller version by onnx-community) |
| English names read in Turkish | CMU Pronouncing Dictionary | To be recorded | Made from it with `tools/make-name-lexicon.py` |

Supertone, the maker of the voice, has archived its code repository. Our copy of the original files and of the license is kept, so the voice does not depend on theirs.
