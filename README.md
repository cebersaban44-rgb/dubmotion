# Dubmotion

**Don't read it. Hear it in Turkish.**

Dubmotion is a free Chrome extension that dubs English YouTube videos into Turkish while you watch. Click "Türkçe" in the player and, after a short wait, the Turkish voice starts. The voice is made on your own computer.

Coming soon to the Chrome Web Store · [Report a problem](https://github.com/cebersaban44-rgb/dubmotion/issues/new/choose) · [Türkçe](README.tr.md)

## At a glance

| | |
|---|---|
| **Who it's for** | Turkish speakers who want to watch English videos without reading subtitles |
| **Languages** | English to Turkish. Other source languages are experimental |
| **Requirements** | Windows, Chrome 138 or later, 6 GB of memory, a capable graphics card |
| **First run** | About 250 MB of files, downloaded once |
| **Price and account** | None |
| **Data that leaves your computer** | The video's audio and text stay there unless you add a cloud service |

## What it does

- Gives speakers different voices and says each sentence in time with the picture.
- Lowers the original audio. You choose how much, in the player.
- Shows Turkish subtitles too, if you want them. Pick their size and drag them where you like.
- Works on Shorts and live streams. You watch a live stream about 30 seconds behind.
- Starts by itself on the channels you choose, if you want it to.

## What it doesn't do well

- The translation makes mistakes, more often with idioms and names.
- In busy conversations, speakers' voices can get mixed up.
- When a Turkish sentence runs long, the video briefly slows down, by 15% at most.
- It doesn't dub songs.
- If the graphics card isn't enough, it shows Turkish subtitles instead of the voice.
- It works only on YouTube.

## Why not YouTube's own dubbing?

YouTube's automatic dubbing turns English into 20 languages, and Turkish isn't one of them ([YouTube Help](https://support.google.com/youtube/answer/15569972), December 30, 2026). Some channels upload their own Turkish track. If a video has one, Dubmotion offers to play that first.

## How it works

1. **It listens.** It reads the video's captions if there are any. If not, it turns the audio the player downloads ahead into text.
2. **It translates.** It uses Chrome's built-in translator. You can connect Groq, DeepL, Gemini or Cloudflare with your own key.
3. **It speaks.** It makes the Turkish voice on the graphics card and places each sentence where the speaker says it.

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Privacy

Dubmotion has no server and collects no usage data. If you connect a service, only what that service needs is sent to it, and you agree to it when you connect. In full: [PRIVACY.md](PRIVACY.md).

## Building from source

You need Node.js 24.

```
npm ci
npm run build -- --local
```

The speech models are not published yet, so for now a build from source has no Turkish voice.

Then turn on developer mode in `chrome://extensions` and load the `dist/extension` folder. To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Help

Questions and ideas: [SUPPORT.md](SUPPORT.md). Security problems: [SECURITY.md](SECURITY.md).

## License

The code is under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), whichever you prefer. **The models come with their own licenses.** Supertonic 3, which makes the Turkish voice, is under BigScience Open RAIL-M, which forbids some uses. The list: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Dubmotion is an independent project, not connected to YouTube or Google. The Turkish voice you hear is synthetic.
