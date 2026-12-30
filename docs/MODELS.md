# Models

The speech models are not in this repository. They can reach a user in two ways, and the code is the same for both: it asks for `/models/…` and gets the downloaded file, or else the one in the package (`engine/yerel.js`).

| | Where the models are | Today |
|---|---|---|
| **The version in the Chrome Web Store** | The required packs are inside the package, about 250 MB. Setup downloads only Chrome's own translation pack | This is what people have. The maintainer makes this package on their own computer |
| **A build from this repository** | In releases of their own, tagged `models-v1`, `models-v2` and so on. The extension downloads them during setup | Not yet possible: the models have no public address. `npm run build` stops until `MODEL_BASE` in `tools/config.mjs` is set |

The optional pack, Whisper, is not in the store's package, and there is nowhere to download it from. So it can't be added yet.

`extension/paketler.json` is the list: which pack has which files, their size, and the SHA-256 of every 16 MB piece. It ships inside the extension, so a downloaded file that was changed on the way, or on the server, is refused. Each piece is a file of its own in the release, so the extension downloads plain files and no server needs to support partial downloads. The engines themselves (`.js`, `.wasm`) are code and always come inside the package; the store does not allow downloading code.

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

1. **A published model release is never changed or deleted.** Installed copies keep downloading from it.
2. **A changed file is downloaded again by everybody.** The extension knows each file by its content: when an update brings a list with a different file, the old copy is dropped and the new one is fetched, while unchanged files stay. Dubbing waits for a required pack until then. So change a required model only when it is worth 200 MB to every user, and never in the same version as an urgent fix.
3. **Each release holds every file of its list,** also the unchanged ones, because the list has one address.
4. **Every pack brings the licenses.** `models/NOTICE.txt` names each model, its license and what we changed; it is part of every pack. The same text is in [licenses/models-NOTICE.txt](../licenses/models-NOTICE.txt). `tools/check-models.mjs` checks it.
5. **The number of the models and the number of the extension are independent.** An extension version says which models it uses through its list.

## Publishing

The files are on the maintainer's computer in a folder with `models/…` in it, because some were [made there](#making-them).

1. Make the list and the folder to upload. `PACKS` in the script says which pack has which files:
   ```
   node tools/models.mjs --from <folder>
   ```
   It writes `extension/paketler.json` and `dist/models/`. A large file becomes `….000`, `….001` and so on; a small one keeps its name, with `__` for `/`.
2. Draft the release:
   ```
   gh release create models-v2 --draft --latest=false --title "Models 2" --notes-file licenses/models-NOTICE.txt dist/models/*
   ```
3. Set `MODEL_BASE` in `tools/config.mjs` to the new release, and open a pull request with it and the new list. The build stops if the address is missing or does not name one fixed version. It adds the address to `connect-src` in the manifest, without which Chrome blocks the download.
4. After it is merged, run **Actions › Publish models** with the tag: first as it is, to check, then with **Publish** ticked.
5. Only then tag an extension version that uses the new list.

The address may also be a Hugging Face repository at one commit (`…/resolve/<commit>/`), with the same files in it. The extension then needs no permission for the download; with GitHub it needs two (`tools/config.mjs`).

## Where the current files come from

| Model | Source | Revision | Changed by us |
|---|---|---|---|
| Supertonic 3 (Turkish voice) | `huggingface.co/Supertone/supertonic-3` | `3cadd1ee6394adea1bd021217a0e650ede09a323` | Four files converted from 32-bit to 16-bit, with the weights moved to files of their own. For cards that need 32 bits, the original graphs with new addresses for the weights, and maps |
| tinyasr en-ru-uk, tinylid | `github.com/dkaraush/tinyasr` | `c2e03f26442ab2e4b9e14c3919a85eede2f86d84` | No |
| Silero VAD | `huggingface.co/onnx-community/silero-vad` | `e71cae966052b992a7eca6b17738916ce0eca4ec` | No |
| WeSpeaker ResNet34-LM | `huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM` | `6a61a1833ff2583aabeba044f5c8221f00b67ceb` | No (8-bit version by onnx-community) |
| Whisper small.en (optional) | `huggingface.co/onnx-community/whisper-small.en_timestamped` | `8085393831131554ad978a4e438295a734d3d2c0` | No (smaller version by onnx-community) |
| English names read in Turkish | CMU Pronouncing Dictionary | To be recorded | Made from it with `tools/make-name-lexicon.py` |

Supertone, the maker of the voice, has archived its code repository. Our copy of the original files and of the license is kept, so the voice does not depend on theirs.
