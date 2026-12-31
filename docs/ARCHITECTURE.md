# How Dubmotion works

For somebody who opens the code for the first time. File names are links in your editor; words in `code` are names in the code. Many names are Turkish: [the glossary](#glossary) at the end translates them.

## The parts

Chrome runs an extension in several separate places. Dubmotion uses five:

| Where it runs | Files | What it can do, and what it does |
|---|---|---|
| **Inside YouTube's page** (main world) | `extension/yt-main.js`, `extension/yt-mse.js` | Sees the player's own objects, has no extension rights. Reads the captions and the video's language signals; copies the sound the player downloads ahead |
| **Beside YouTube's page** (content script) | `extension/yt-bridge.js`, `extension/yt-ui.js` | Sees the page, and may talk to the extension. The bridge passes sound, captions and the video's clock on, and slows, pauses and quiets the video when asked. `yt-ui.js` draws the button, its menu, the notices and the subtitles |
| **Service worker** | `extension/sw.js` | Starts and stops dubbing, stores settings, answers the pages, counts what is left of each service. Chrome may shut it down at any time, so it keeps nothing important in memory |
| **Offscreen document** | `engine/offscreen.js` and everything it imports | The engine: a hidden page that may use the graphics card and play sound. The models run in workers (`engine/*.worker.js`) |
| **The extension's own pages** | `extension/ui/` | The toolbar popup, the welcome page (setup) and the settings. Plain HTML, CSS and JavaScript |

`extension/` goes into the package as it is. `engine/` is bundled by Vite (`tools/build.mjs`). There is no framework and no server.

## From the video's sound to a Turkish sentence

What happens to one sentence, somebody saying *"We landed in the crater three years ago"* at 1:20:

1. **The player downloads ahead.** YouTube's player has the next 30–40 seconds in hand. `yt-mse.js` sees each piece of sound the player hands to the browser and copies it, with its exact time. It downloads nothing itself. The same tab also holds the sound of ads, of the video before this one and of the next Short, so each stream is first matched to its video by its length, which YouTube states to the millisecond. A live stream has no length; there it is the sound the player is using now. Only the sound of the video being dubbed travels on, as a page event to `yt-bridge.js` and then through a port to the engine.
2. **Is it a language we dub?** `lang-gate.js` decides from YouTube's own signals: the original sound track, then the automatic captions. If they are missing or disagree, the engine listens to a few seconds of speech. Turkish videos, music and languages that are turned off stop here, with a notice.
3. **Where does the text come from?** If a person wrote English captions, the text is taken from them ("captions" mode) and steps 4 and 5 are skipped. Otherwise the sound is used ("ahead" mode).
4. **Listening.** `ahead.js` cuts the sound into windows where somebody speaks (`vad.worker.js`) and has them turned into words with times: by tinyasr on the processor (`tiny.worker.js`), by Whisper on the graphics card if its pack is there (`asr.worker.js`), or by the user's cloud service (`cloud-asr.js`). If the cloud doesn't answer, the computer takes over.
5. **Sentences.** The words become units: a sentence, when it starts, when it ends. Units go to the engine well before they are heard.
6. **Translation.** The browser's built-in translator, or QuickMT on the processor where there is none (`ceviri.worker.js`), or the user's services in order, with one of these two as the safety net (`cloud-mt.js`). With captions there is time, so the best translator goes first; in "ahead" mode the fastest does (`MODES`). `shorten.js` drops filler words, and offers shorter versions if the Turkish will not fit.
7. **Who is speaking?** `spk.worker.js` turns the voice into 256 numbers that are alike for the same person. `speakers.js` keeps one Turkish voice for each person through the whole video; `pitch.js` chooses a man's or a woman's.
8. **Speaking.** `tr-speak.js` writes numbers, dates and abbreviations as words and `names.js` writes English names the way a Turkish speaker says them. Supertonic makes the sound on the graphics card (`tts.worker.js`, `supertonic.js`; on older cards also `f16-buyut.js`).
9. **On time.** `dub-engine.js` starts the clip when the picture reaches 1:20, quiets the original voice (`audio.js` asks the bridge to lower the video's volume) and sends the text to `yt-ui.js` for the subtitle.

If the Turkish is longer than the original, the engine uses these in order, from the one people notice least: borrow the silence before the sentence, speak faster up to a limit, slow the video by at most 15%, shorten the text, join it with the next sentence. Only then is a sentence left out, and the reason is recorded.

**What always holds** (`dub-engine.js`, at the top): every sentence ends in exactly one way; a clip starts inside its own sentence; nothing plays twice or over something else. `tests/engine.test.mjs` checks this without a browser. The order of importance is: in step with the picture, the whole meaning, every word, a natural pace.

**When a part breaks** in the middle of a video, for example because the graphics card was reset, `offscreen.js` builds it anew once: the voice after three failures in a row, or at once if the graphics device is gone. The translator and the listening models are tried again too. If it still doesn't work, the viewer is told and gets a **Restart** button. If the whole engine disappears, `yt-bridge.js` notices the closed port and `yt-ui.js` says the same (`DM.onLost`). `tests/recovery.test.mjs` checks all of this.

**Without a graphics card** the same path runs with silent clips of reading length, and only the subtitles are shown.

## Starting and stopping

```
button (yt-ui.js) ── dub-start ──▶ sw.js ── start ──▶ offscreen.js      loads what is missing
                                     └── dub-start ──▶ yt-bridge.js     opens the port "dublaj-page"
yt-bridge.js ══ clock, audio, captions ══▶ offscreen.js
yt-bridge.js ◀══ rate, hold, duck, sub, lang, state ══ offscreen.js
```

One tab is dubbed at a time. Turkish is played by the offscreen document and not by the tab, so `sw.js` watches whether Chrome muted the tab and tells the engine (`tab-muted`), which then plays on without a sound. When the page goes away, the port closes and dubbing stops. When dubbing starts in the middle of a video, the engine may hold the picture for a few seconds until the first sentences are ready (`hold`). If the video was paused when the button was pressed, the preparation is shown too, and the video starts only after the viewer presses play: once the sentences are ready, or at once if they press it again. After ten minutes without use the offscreen document closes and frees its memory.

When the viewer turns the services off or deletes a key, `applySettings` in `offscreen.js` closes the service chains at once, also in the middle of a video. Requests on their way are cut, nothing more is sent, and the computer does the rest. `tests/services-off.test.mjs` checks this.

### On the port, page → engine

| Message | Meaning |
|---|---|
| `clock` | Four times a second and at every change: position, speed, paused, ad |
| `audio` | A piece of the sound the player downloaded, and the video it belongs to (`vid`) |
| `units` / `no-captions` | The captions as sentences, or why there are none; both with the language signals (`sig`) and the video's title |
| `video-changed`, `live` | Another video in the same tab; a live stream and how far behind it is |
| `lang-force` | The user chose the language, or "dub it anyway" |
| `hold-cancel` | The user did not want to wait |
| `mt-reload`, `flags` | Chrome's translation pack arrived; test switches from the address, empty unless `DENEME` is on ([below](#trying-things)) |

### On the port, engine → page

| Message | Meaning |
|---|---|
| `rate` | Play the video at this fraction of the user's speed |
| `hold`, `hold-progress`, `seek` | Pause until the first sentences are ready, how far that is, where to go on |
| `duck`, `duck-base`, `native-audio` | Lower the original voice from here to there; its level between sentences; the original plays from the page |
| `sub` | A subtitle and the moment it starts |
| `lang` | Something the viewer should know: `uygun`, `dinleniyor`, `zaten`, `kapali`, `desteklenmiyor`, `servis-gerek`, `emin-degil`, `muzik`, `kendi-sesi`, `canli`, `ceviri`, `yalniz-altyazi`, `cihaz`, `yavas`, `hata` (with `why: 'bozuk'` if a repair failed) |
| `state`, `mt-status` | What the button shows; which translator is in use |

## Messages to the service worker

`chrome.runtime.sendMessage({ target: 'sw', type, … })`, answered with a promise. YouTube's page may send only those in `PAGE_OK` in `sw.js`, and may change only the settings in `PAGE_PREFS`. **It can never read a key.**

| `type` | Sent | Answer |
|---|---|---|
| `ui-state` | | The active tab (video, title, `reload` if the page is older than the extension) and its session |
| `dub-start`, `dub-stop` | `tabId` | `{ ok, error? }`: `kurulum` setup isn't finished, `yenileniyor` the voice files are being renewed (with the fields of `renewal`), `mesgul`, `iptal` |
| `prefs`, `set-prefs` | `prefs` | The settings below; for the player also `shortcut`, the keys the user really has, and `firstVideo` |
| `session` | `session` | The player reports its state; the toolbar icon and the popup follow |
| `key-test` | `provider`, `key` | `{ ok, left?, error? }`: `gecersiz` not valid, `baglanti` no connection, `limit`, `izin` permission missing |
| `key-save`, `key-remove` | `provider`, `key` | Encrypts and stores a key, or deletes it. No message ever returns a stored key |
| `usage`, `usage-left` | | What is left of each service; one line of it for the player's menu |
| `device-check` | | `{ state, gpu, ram, freeMB, needMB, speed }`: `tahmin` (the voice is not downloaded yet, only the card was looked at), `uygun`, `sinirda`, `yetmiyor`, `disk` |
| `demo` | `text`, `voice` | Says a sentence |
| `first-video` | | Opens the first video after setup, which starts by itself |
| `packs`, `pack-get`, `pack-pause`, `pack-resume`, `pack-remove` | `ids`, `id` | The packs: `yok`, `sirada`, `iniyor`, `duraklatildi`, `dogrulaniyor`, `var`, `hata` |
| `renewal` | `press` | How far the renewal of the voice files is: `{ hal, yuzde, sn, neden, yerMB }`, or `{ hal: 'bitti' }`. `press`: the viewer asked, so a paused download goes on too |
| `open`, `open-options` | `page`, `section` | Opens the settings or the welcome page |
| `wipe` | | Deletes keys, counters and the diagnostic log |
| `site` | | `{ kaldirma }`: whether a page of ours opens after the extension is removed (`SITE_ACIK` and `SITE` in `sw.js`). Its address carries only the version; the pages are `site/kaldirildi/` and `site/en/uninstalled/` |

From the engine: `offscreen-ready`, `packs-changed`, `use` (a service was used), `diag` (the log of this session), `idle`, `voice32` (the 16-bit voice failed on this graphics card and the 32-bit one works; remembered until the browser's next version). From a video page: `yt-page` (the engine may load early). To the pages (`target: 'ui'`): `packs` and `session` when they change.

## What is stored

`chrome.storage.local`, readable only by the extension's own pages. A page writes a setting and nothing more; the engine and the player notice it through `storage.onChanged`.

| Key | Default | Meaning |
|---|---|---|
| `langs` | `['en']` | Languages that may be dubbed |
| `autoMode` | `'dugme'` | When dubbing starts by itself: `dugme` never, `kanal` for the channels in `autoChannels`, `hepsi` for every video |
| `autoLangs`, `autoChannels`, `autoShorts` | `['en']`, `[]`, `false` | In which languages, for which channels (`{ id, name }`), also for Shorts |
| `view` | `'ses'` | `ses` voice, `ikisi` voice and subtitles, `altyazi` subtitles only |
| `subSize`, `subBg`, `subColor`, `subY`, `subOrig` | `normal`, `kutu`, `beyaz`, `null`, `false` | How the subtitles look and where they are; also show the original |
| `voice` | `'auto'` | `auto`: a voice for each speaker. Or one of `M1`–`M5`, `F1`–`F5` |
| `trLevel`, `origLevel` | `100`, `'kisik'` | How loud the Turkish is (0–150); the original while Turkish is heard: `kapali`, `kisik`, `orta`, `yuksek` |
| `cloudOn`, `cloudKeys`, `consent` | `true`, `{}`, `{}` | Use the services; their keys, encrypted (AES-GCM, with a key that cannot be exported, in IndexedDB) and the last four characters to show; when the user agreed to each |
| `theme`, `uiLang` | `'auto'`, `'tr'` | Look and language of the pages and the player |
| `setup` | `{ done: false }` | `mode` (`yerel`, or `altyazi` for subtitles only), `secim` (the answer to "who should translate": `yerel` only this computer, `bulut` hybrid, `sonra` later), `device` (the last computer check), `done` |
| `usage`, `diag`, `tips`, `lastUse`, `firstVideo` | | Counters; the last five sessions; hints already shown; for loading early; for the first video |
| `yenileme` | `false` | Files that setup had already downloaded are missing and on their way (see [Packs](#packs)) |
| `yenilik` | | The version whose news the user has seen. After an update the popup and the settings show what is new once (`YENILIKLER` in `extension/ui/metin.js`) |

Downloaded packs are in Chrome's Cache Storage, under `dubmotion-paketler`.

## Packs

The models come in packs, listed in `extension/paketler.json`. `packs.js` downloads them from Hugging Face: in pieces of 16 MB, each checked with its SHA-256, going on where it stopped after a broken connection or a restart. A file is known by its content, so an update of the list fetches only what changed. `yerel.js` is imported first by the engine and every worker: it answers requests for `/models/…` from the downloaded files, or else from the package. The code that loads a model does not know the difference.

| Pack | Needed | What |
|---|---|---|
| `ses` | Yes, except for subtitles only | The Turkish voice, with small extra files for graphics cards without `shader-f16` |
| `yardimci` | Yes | Speech detection, speakers, English names |
| `dinleme-en` | Yes | Listening: English, Russian, Ukrainian, and telling languages apart |
| `ceviri` | Only in a browser without a translator of its own | English to Turkish (QuickMT) |
| `whisper-en` | No; not offered, too heavy for most computers | Better understanding of English |

How they are made and published: [MODELS.md](MODELS.md).

**When a download stops,** the pack is `hata` with a reason (`neden`: `baglanti` the site can't be reached, `sunucu` it answered without the file, `disk` no room, `bozuk` the wrong file) and stays in line: `packs.js` tries again by itself after 15 seconds, then less and less often, and at once when the connection is back. Only after `bozuk` it doesn't, because each try would download megabytes again.

**When files are missing after setup was finished,** that is a renewal, not an unfinished setup. It happens once to everybody who comes from 1.0.0, where the files were inside the package, and later when an update brings a new model. `renew()` in `sw.js` starts the download and sets `yenileme` in the storage until all files are there; the popup and the settings show the percentage. If somebody presses the button meanwhile, `dub-start` answers `yenileniyor`; the player shows how far it is, asks `renewal` every two seconds and starts Turkish when the answer is `bitti`.

| Model | Worker | Runs on |
|---|---|---|
| Supertonic (voice) | `tts.worker.js` | Graphics card, ONNX Runtime (`rt/ort`, the `.jsep` files) |
| Silero (is somebody speaking?) | `vad.worker.js` | Processor, the smaller ONNX Runtime (`rt/ort`, the files without `.jsep`) |
| WeSpeaker (who is speaking?) | `spk.worker.js` | The same. Transformers.js only prepares the sound for it |
| tinyasr (listening, language) | `tiny.worker.js` | Processor, an engine of its own (`vendor/tinyasr`) |
| QuickMT (translation) | `ceviri.worker.js` | Processor, an engine of its own |
| Whisper (optional) | `asr.worker.js` | Graphics card, Transformers.js with the ONNX Runtime it brings along (`rt/ort-tf`) |

Import `onnxruntime-web/wasm` in a worker that needs no graphics card. With the large runtime, Chrome compiled it once more for the small models, and in our measurement that took more than half of all the memory. The runtime in `rt/ort-tf` is needed for Whisper alone, so the package has it only while Whisper is offered (`OPTIONAL_PACKS` in `tools/config.mjs`).

## Where to change what

| I want to… | Look at |
|---|---|
| change a text people see | `extension/ui/metin.js` for the pages, `EN` in `extension/yt-ui.js` for the player. Always both languages |
| change the button, menu or subtitles in the player | `extension/yt-ui.js`. Try it on a normal video, a Short, a live stream, full screen and the small player |
| fix the way a number or abbreviation is read | `engine/tr-speak.js` |
| fix the way an English name is read | `OVERRIDE` in `tools/make-name-lexicon.py`; the rule for unknown names is in `engine/names.js` |
| stop a filler word from being dubbed | `engine/shorten.js`, with a line in `tests/fillers.test.mjs` |
| change which languages are dubbed | `SOURCES` in `engine/lang-gate.js`, with a line in `tests/language.test.mjs` |
| add a translation or listening service | `PROVIDERS` in `engine/cloud-mt.js` or `ASR_PROVIDERS` in `engine/cloud-asr.js`; its address in the manifest (the optional permissions and `connect-src`), in `tools/package.mjs` and PRIVACY.md; its card and permission in `extension/ui/api.js`, what the pages say about it in `extension/ui/servis.js` and `extension/ui/metin.js` |
| change when a sentence starts, waits or is dropped | `engine/dub-engine.js`; the numbers are in `CFG.dub` in `engine/common.js` |
| follow a change YouTube made to its page | `extension/yt-main.js` (captions, languages), `extension/yt-mse.js` (sound), `player()` in `extension/yt-ui.js` and `playerEl()` in `extension/yt-bridge.js` |

## Trying things

- The console of the offscreen document (`chrome://extensions` › Dubmotion › *Inspect views*) shows every decision the engine makes.
- **Settings › Help › Report a problem** saves the technical log of the last five sessions as a file.
- Switches in the address, for tests. They are off: in your own copy, set `DENEME` to `true` in `extension/yt-bridge.js`, `extension/yt-main.js` and `extension/yt-mse.js`, and leave that out of your pull request. `#dublaj-asr` ignores captions written by people, `#dublaj-yalniztiny` listens with tinyasr only, `#dublaj-yerelasr` ignores the listening services, `#dublaj-nohold` never holds the picture, `#dublaj-dilserbest` skips the language check. They can be joined: `#dublaj-asr-nohold`.

## Glossary

| In the code | English | | In the code | English |
|---|---|---|---|---|
| `ses` | voice, sound | | `kapali` / `acik` | off / on |
| `altyazi` | subtitle, captions | | `hazirlaniyor` | getting ready |
| `yardimci` | helper | | `dinleniyor` | listening |
| `dinleme` | listening | | `zaten` | already (Turkish) |
| `paket`, `parca` | pack, piece | | `desteklenmiyor` | not supported |
| `kurulum` | setup | | `servis-gerek` | needs a service |
| `karsilama` | welcome page | | `emin-degil` | not sure |
| `ayarlar`, `ayar` | settings, setting | | `kendi-sesi` | the video's own Turkish track |
| `pencere` | popup | | `yalniz-altyazi` | subtitles only |
| `metin` | text | | `cihaz` | device: no usable graphics card |
| `yerel` / `bulut` | on this computer / cloud | | `yavas`, `hata`, `sorun` | too slow, error, problem |
| `kisik`, `orta`, `yuksek` | low, medium, high | | `erkek` / `kadin` | man / woman |
| `simge` | icon | | `uygun`, `sinirda`, `yetmiyor` | fine, borderline, not enough |
