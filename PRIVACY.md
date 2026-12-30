# Privacy policy

*Türkçe: [PRIVACY.tr.md](PRIVACY.tr.md).*

Last changed: 31 December 2026.

Dubmotion is a browser extension that dubs YouTube videos into Turkish. It listens, translates and speaks on your own computer. There is no account, no usage statistics and no server of ours: we receive nothing from you unless you write to us. What you watch leaves your computer only if you connect a cloud service with your own key.

## When Dubmotion goes online

| When | What goes out | To |
|---|---|---|
| During setup, and after an update that brings new voice or language files (from version 1.0.1). | The usual request for a file: your IP address, your browser's version, and that it is Dubmotion asking. Nothing about you or the videos you watch, and no cookies | Hugging Face, where the speech models are published ([its privacy policy](https://huggingface.co/privacy)) |
| When you press the button that gets the browser's Turkish translation pack | The browser downloads the pack itself | The browser's maker; in Chrome, Google |
| When you dub a video that has captions | A request for that video's captions, from the YouTube page you have open, like the one YouTube's own player makes | YouTube |
| **Only with your own key** | See the next table | The service you connected |
| When you choose **Send on GitHub** in **Report a problem** | The text you see in the form. It reaches GitHub when the form opens, and becomes public when you press **Create** there | GitHub |
| When you choose **Send by email** there | A message opens in your own e-mail app. In it are what went wrong, your note, the video's address if you left it in the form, the versions of Dubmotion and the browser, and your graphics card and memory. You read it, change it if you like, and send it yourself | Us, once you send it. We then also see your e-mail address |
| When you remove Dubmotion (from version 1.0.1) | The browser opens a page of ours, where you can say what went wrong if you like. Its address contains the version number of Dubmotion and nothing else. The page sends nothing by itself | GitHub, which hosts the page and, like any website, sees your IP address |

It makes no other connections.

### Cloud services you connect yourself

All of them are off until you paste your own key, and you can turn them off again with one switch.

| Service | What it receives while a video is being dubbed |
|---|---|
| **Groq** | Pieces of the video's sound, unless Dubmotion can use English captions written by a person. If it is also translating: the text of the speech, the sentences before it with their Turkish, and the video's title |
| **DeepL** | The text of the speech, the sentences before it, and the video's title |
| **Gemini** (Google) | The text of the speech, the sentences before it with their Turkish, and the video's title |
| **Cloudflare** | Pieces of the video's sound, unless Dubmotion can use English captions written by a person |

- The sound is the video's. Dubmotion never uses your microphone.
- Your key goes only to the service it belongs to: with each request, when you test it, and, for DeepL, to ask how much of your monthly allowance is left.
- The services do not receive the video's address or your name from Dubmotion. They know whose key it is, and they see your IP address.
- Each service has its own privacy policy. Some free plans allow the company to use what you send to improve its models.

## What is kept on your computer

Everything below stays in the browser's storage for this extension. Web pages, YouTube included, cannot read it.

- **Your settings**, the names of the channels you chose to dub always, when you agreed to use each service, and the result of the computer check (graphics card, memory, speed).
- **Your keys, encrypted.** Dubmotion's own pages show only the last four characters. What unlocks them is in the same browser profile, so they are not lying around as plain text, but somebody who controls your computer account or has a copy of that profile could still get them.
- **Counters** of how much of each service you used, to show the time left.
- **A technical log of the last five videos you dubbed:** the video's address and title, what was said and its translation, timings, errors, your settings and which services are connected, and your browser version, graphics card, memory and processor count. It is never sent by itself. If you add it to a report, it is saved on your computer as a file, and it goes out only if you attach that file yourself. Your keys are not part of it.
- **Small notes for the pages:** which hints and which news you have already seen.
- **The speech models**, which are downloaded once during setup. In version 1.0.0 they came inside the extension.

The video's sound is held in memory while it is needed and is not saved. Dubmotion cannot save or export videos, sound or the dubbing.

## Deleting it

**Settings › Privacy and storage** has a button for each: delete the technical log, delete the service keys, reset the settings (your channels too). **Remove Dubmotion** there, or removing the extension in the browser, deletes everything, the speech models included. The browser's own translation pack stays in the browser.

## Why it asks for these permissions

| Permission | Why |
|---|---|
| `www.youtube.com` | Asked at installation. To add the button, read the captions and the sound of the video you dub, and lower the original voice |
| `api.groq.com`, `api-free.deepl.com`, `api.cloudflare.com` | Asked only when you connect that service. To reach it. Gemini needs no permission |
| `offscreen` | To make and play the Turkish voice in the background |
| `storage`, `unlimitedStorage` | To keep your settings and the speech models: about 255 MB, or 454 MB in a browser without a translator of its own (Brave) |
| `system.memory` | To check whether your computer has enough memory |

Dubmotion's use of information follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements. We do not sell data, use it for advertising, or let people read it: Dubmotion never gives it to us. What you send us by e-mail we use only to answer you and to fix the problem.

## Changes and questions

Changes to this text are listed in the [changelog](CHANGELOG.md), and its [history](https://github.com/cebersaban44-rgb/dubmotion/commits/main/PRIVACY.md) is public. Questions go to [Discussions](https://github.com/cebersaban44-rgb/dubmotion/discussions/categories/q-a); for something private, write to cebersaban44@gmail.com.
