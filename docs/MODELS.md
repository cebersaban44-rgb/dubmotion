# Models

The speech models are not in the repository and not in the extension's package. They are files of their own releases, tagged `models-v1`, `models-v2` and so on. The extension downloads them during setup.

`extension/paketler.json` is the list: which pack has which files, their size, and the SHA-256 of every 16 MB piece. It ships inside the extension, so a file that was changed on the way, or on the server, is refused. Each piece is a file of its own in the release, so the extension downloads plain files and no server needs to support partial downloads. The engines themselves (`.js`, `.wasm`) are code and always come inside the package; the store does not allow downloading code.

## Rules

1. **A published model release is never changed or deleted.** Installed copies keep downloading from it.
2. **A changed file is downloaded again by everybody.** The extension knows each file by its content: when an update brings a list with a different file, the old copy is dropped and the new one is fetched, while unchanged files stay. Dubbing waits for a required pack until then. So change a required model only when it is worth 200 MB to every user, and never in the same version as an urgent fix.
3. **Each release holds every file of its list,** also the unchanged ones, because the list has one address.
4. **Every pack brings the licenses.** `models/NOTICE.txt` names each model, its license and what we changed; it is part of every pack. The same text is in [licenses/models-NOTICE.txt](../licenses/models-NOTICE.txt). `tools/check-models.mjs` checks it.
5. **The number of the models and the number of the extension are independent.** An extension version says which models it uses through its list.

## Publishing

The files are on the maintainer's computer in a folder with `models/…` in it, because some were converted there.

1. Make the list and the folder to upload. `PACKS` in the script says which pack has which files:
   ```
   node tools/models.mjs --from <folder>
   ```
   It writes `extension/paketler.json` and `dist/models/`. A large file becomes `….000`, `….001` and so on; a small one keeps its name, with `__` for `/`.
2. Draft the release:
   ```
   gh release create models-v2 --draft --latest=false --title "Models 2" --notes-file licenses/models-NOTICE.txt dist/models/*
   ```
3. Set `MODEL_BASE` in `tools/config.mjs` to the new release, and open a pull request with it and the new list. The build stops if the address is missing or does not name one fixed version.
4. After it is merged, run **Actions › Publish models** with the tag: first as it is, to check, then with **Publish** ticked.
5. Only then tag an extension version that uses the new list.

The address may also be a Hugging Face repository at one commit (`…/resolve/<commit>/`), with the same files in it. The extension then needs no permission for the download; with GitHub it needs two (`tools/config.mjs`).

## Where the current files come from

| Model | Source | Revision | Changed by us |
|---|---|---|---|
| Supertonic 3 (Turkish voice) | `huggingface.co/Supertone/supertonic-3` | `3cadd1ee6394adea1bd021217a0e650ede09a323` | Four files converted from 32-bit to 16-bit; the large pack is unchanged |
| tinyasr en-ru-uk, tinylid | `github.com/dkaraush/tinyasr` | `c2e03f26442ab2e4b9e14c3919a85eede2f86d84` | No |
| Silero VAD | `huggingface.co/onnx-community/silero-vad` | `e71cae966052b992a7eca6b17738916ce0eca4ec` | No |
| WeSpeaker ResNet34-LM | `huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM` | `6a61a1833ff2583aabeba044f5c8221f00b67ceb` | No (8-bit version by onnx-community) |
| Whisper small.en (optional) | `huggingface.co/onnx-community/whisper-small.en_timestamped` | `8085393831131554ad978a4e438295a734d3d2c0` | No (smaller version by onnx-community) |
| English names read in Turkish | CMU Pronouncing Dictionary | To be recorded | Made from it with `tools/make-name-lexicon.py` |

Supertone, the maker of the voice, has archived its code repository. Our copy of the original files and of the license is kept, so the voice does not depend on theirs.
