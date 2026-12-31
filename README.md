<p align="center">
  <img src="docs/images/logo.svg" width="96" height="96" alt="The Dubmotion icon: a smiling letter ü">
</p>

<h1 align="center">Dubmotion</h1>

<p align="center">
  <b>Don’t read it. Hear it in Turkish.</b><br>
  A free Chrome extension that dubs English YouTube videos into Turkish while you watch.<br>
  Click “Turkish” in the player (“Türkçe” until you switch the interface to English) and, after a short wait, the Turkish voice starts. The voice is made on your own computer.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/dubmotion-turkish-dubbing/neofikkcjkbhlmbfhmnmfjphadbgapak"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/dugme-en-koyu.svg"><img src="docs/images/dugme-en-acik.svg" width="250" height="60" alt="Add to Chrome"></picture></a>
</p>

<p align="center">
  <a href="https://cebersaban44-rgb.github.io/dubmotion/en/">Website</a> ·
  <a href="docs/ENGINEERING.md">Engineering</a> ·
  <a href="https://github.com/cebersaban44-rgb/dubmotion/issues/new/choose">Report a problem</a> ·
  <a href="README.tr.md">Türkçe</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-en-koyu.svg">
    <img src="docs/images/hero-en-acik.svg" width="900" alt="A drawn example video: a building at night with its rooms open to view, and someone explaining something in each of them. The one in the lit room is speaking: first a person kneading dough in a kitchen, then a person looking at a star through a telescope, then a guitar maker. They speak English. After you click the Turkish button and wait a moment, the same sentences continue in Turkish and the English gets quieter.">
  </picture>
</p>

## At a glance

| | |
|---|---|
| **Who it’s for** | Turkish speakers who want to watch English videos without reading subtitles |
| **Languages** | English to Turkish. Other source languages are experimental |
| **Requirements** | Windows; Chrome 138 or Edge 148 or later, or a current Brave; 8 GB of memory, a capable graphics card |
| **Size** | The extension is small. Its voice and language files download once during setup, about 255 MB. Chrome and Edge also download their own Turkish translation file |
| **Price and account** | None |
| **Data that leaves your computer** | The video’s audio and text stay there unless you add a cloud service |

## Which browser do you use?

<table>
  <tr><th width="25%">Chrome</th><th width="25%">Edge</th><th width="25%">Brave</th><th width="25%">Is yours missing?</th></tr>
  <tr><td align="center"><img src="docs/images/tarayici-chrome.svg" width="200" alt="A lit kitchen; the person kneading dough speaks Turkish."></td><td align="center"><img src="docs/images/tarayici-edge.svg" width="200" alt="A lit workshop; the guitar maker speaks Turkish."></td><td align="center"><img src="docs/images/tarayici-brave.svg" width="200" alt="A lit room; two people at microphones are speaking Turkish."></td><td align="center"><a href="https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=browser.yml"><img src="docs/images/tarayici-baska.svg" width="200" alt="Tell us: a dark room, the microphone is waiting for you."></a></td></tr>
  <tr><td align="center" valign="top">138 or later. Nothing else needed.</td><td align="center" valign="top">148 or later. Nothing else needed.</td><td align="center" valign="top">Nothing else needed. Setup also downloads a translation model.</td><td align="center" valign="top">Firefox, Opera, Vivaldi… <a href="https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=browser.yml">Tell us</a></td></tr>
</table>

## Your eyes stay on the video

| Reading subtitles | Listening in Turkish |
|:---:|:---:|
| <img src="docs/images/bakis-okurken-en.svg" width="420" alt="Milk boils over on the stove, but the viewer’s gaze is on the subtitle and misses it."> | <img src="docs/images/bakis-dinlerken-en.svg" width="420" alt="The same milk rises, there is no subtitle; the viewer’s gaze is on the pot and the flame is turned down."> |
| The milk boiled over. You were on the line below. | You saw it rise, and heard what to do. |

## What it does

| | |
|---|---|
| <img src="docs/images/ozellik-sesler.svg" width="260" alt="Two people in armchairs speak in turn, each with a different sound wave."> | **A voice for each speaker**<br>Gives speakers different voices and says each sentence in time with the picture. |
| <img src="docs/images/ozellik-kisma.svg" width="260" alt="The same person in two rooms: a slider darkens the room of the English voice on the left while the Turkish one on the right stays the same."> | **The original steps back**<br>Lowers the original audio. You choose how much, in the player. |
| <img src="docs/images/ozellik-altyazi.svg" width="260" alt="A person at a telescope; the subtitle box is dragged up, then its text grows."> | **Subtitles, if you want them**<br>Shows Turkish subtitles too. Pick their size and drag them where you like. |
| <img src="docs/images/ozellik-canli.svg" width="260" alt="An upright Short of the guitar maker, and a live stream watched 30 seconds behind."> | **Shorts and live streams**<br>Works on both. You watch a live stream about 30 seconds behind. |
| <img src="docs/images/ozellik-kanal.svg" width="260" alt="Six windows of a building at night; the two chosen ones light up in Turkish by themselves."> | **Starts by itself**<br>On the channels you choose, if you want it to. |

## What it doesn’t do well

- The translation makes mistakes, more often with idioms and names.
- In busy conversations, speakers’ voices can get mixed up.
- When a Turkish sentence runs long, the video briefly slows down, by 15% at most.
- It doesn’t dub songs.
- If the graphics card isn’t enough, it shows Turkish subtitles instead of the voice.
- It works only on YouTube.

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/nasil-en-koyu.svg">
    <img src="docs/images/nasil-en-acik.svg" width="900" alt="The path of one sentence: it is written down from the video’s sound, its parts move into Turkish word order, the Turkish voice lands on the same moment, 1:20, and the original gets quieter">
  </picture>
</p>

1. **It listens.** It reads the video’s English captions if a person wrote them. If not, it turns the audio the player downloads ahead into text.
2. **It translates.** It uses your browser’s built-in translator or, if there is none, the translation model that setup downloads. You can connect a cloud service with your own key.
3. **It speaks.** It makes the Turkish voice on the graphics card and places each sentence where the speaker says it.

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## How it got here

The first engine worked, but it was no good to watch with. We measured, dropped the ideas that failed, and rewrote it. In our own tests:

| | Before | Now |
|---|---|---|
| When Turkish starts in a video without captions | 11.2 seconds late | in step |
| Words of the video heard in Turkish (measured with cloud services) | 87% | 99.5% |
| Memory of the extension at its peak | 2.8 GB | 0.7 GB |

What we measured, which ideas failed and which tests misled us: **[The engineering behind Dubmotion](docs/ENGINEERING.md)**.

## First the cloud, then your computer

Dubmotion works on its own. If you connect a free cloud service, it becomes **hybrid**: the translation gets more accurate, and when the service’s allowance runs out, your computer carries on. There is no time limit.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hibrit-en-koyu.svg">
    <img src="docs/images/hibrit-en-acik.svg" width="900" alt="A cloud service translates first; when its daily allowance is used up, the computer takes over. The Turkish voice is made on the computer from start to end and never breaks off">
  </picture>
</p>

| | Hybrid (recommended)<br>First the cloud, then your computer | Only my computer<br>Always your computer |
|---|---|---|
| **Translation** | More accurate. It scored 13–20% higher in our test | Easy to follow, but gets idioms and names wrong more often |
| **Time** | No limit. When the service’s free allowance runs out, your computer carries on | No limit |
| **What is sent** | The text of the speech and the video’s title. With some services, the video’s audio too | Nothing from the video |
| **Turkish voice** | Made on your computer. Services don’t make a voice | Made on your computer |

### How good is each one?

Results of our own test. The percentages compare each service with your computer.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/kalite-en-koyu.svg">
    <img src="docs/images/kalite-en-acik.svg" width="900" alt="Translation score: Gemini 89 to 91, DeepL 88, Groq 86, your computer 76. Wrong words per 100: Groq 5, Cloudflare 6, your computer 9">
  </picture>
</p>

<details>
<summary><b>Where do these numbers come from?</b></summary>
<br>

| | Translation score, out of 100 | Wrong words in every 100 |
|---|---|---|
| **Gemini** | 89–91 | translates, doesn’t listen |
| **DeepL** | 88 | translates, doesn’t listen |
| **Groq** | 86 | 5 |
| **Cloudflare** | listens, doesn’t translate | 6 |
| **Your computer** | 76 | 9 |

From our own test. We had all of them translate the same 72 English sentences; your computer’s score is that of the translator in Chrome. AI judges, who didn’t know whose translation it was, scored each one out of 100. A 20% higher score doesn’t mean 20% more sentences are right; it’s only the gap between two scores. The number of sentences is small, so the gap may differ on your videos.

For turning speech into text, we counted the wrong words in 8 English videos. We tried Cloudflare on 5 of them.

</details>

<details>
<summary><b>Which service does what, and how long does it last?</b></summary>
<br>

| Service | Its job | Free allowance |
|---|---|---|
| **Gemini** | Translates | About 9 hours a day for videos with human-made captions, an estimated 20 minutes for others |
| **DeepL** | Translates | About 9 hours a month (500,000 characters) |
| **Groq** | Turns speech into text, translates when needed | About 105 minutes a day |
| **Cloudflare** | Turns speech into text, doesn’t translate | By our calculation, about 3.5 hours a day |

You connect a service with your own free key and can turn it off whenever you like.

</details>

## Privacy

**Only my computer:** nothing from the video is sent.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/gizlilik-en-koyu.svg">
    <img src="docs/images/gizlilik-en-acik.svg" width="900" alt="Listening, translating and making the voice happen inside the computer. The way to a cloud service is closed.">
  </picture>
</p>

**Hybrid:** the service you connect gets only what its job needs.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/gizlilik-hibrit-en-koyu.svg">
    <img src="docs/images/gizlilik-hibrit-en-acik.svg" width="900" alt="The way is open: the text of the speech, the video’s title and, with some services, the audio go to the service. The Turkish voice is still made on the computer.">
  </picture>
</p>

Dubmotion has no server and collects no usage data. If you connect a service, only what that service needs is sent to it, and you agree to it when you connect. In full: [PRIVACY.md](PRIVACY.md).

## Questions

<details>
<summary><b>Why not YouTube’s own dubbing?</b></summary>
<br>

YouTube’s automatic dubbing turns English into 20 languages, and Turkish isn’t one of them ([YouTube Help](https://support.google.com/youtube/answer/15569972), December 30, 2026). Some channels upload their own Turkish track. If a video has one, Dubmotion offers to play that first.

</details>

<a name="chrome-warning"></a>
<details>
<summary><b>Why does Chrome warn me when I install it?</b></summary>
<br>

If Enhanced protection is on in Chrome, you see: “Proceed with caution. This extension is not trusted by Enhanced Safe Browsing.” The warning is about the developer being new. Google comes to trust developers who follow the store’s policies, and says this generally takes a few months for new ones.

The warning doesn’t mention a problem found in Dubmotion. Still, it’s your decision: the code is here for you to check. If you want to install it, choose “Continue to install”. [Google’s explanation](https://support.google.com/chrome/answer/2664769?hl=en).

</details>

<details>
<summary><b>What if my graphics card isn’t enough?</b></summary>
<br>

Setup looks at your computer and tells you. If the Turkish voice can’t run smoothly, you watch the same videos with Turkish subtitles.

</details>

<details>
<summary><b>Videos in other languages?</b></summary>
<br>

English is ready, the others are experimental. Russian and Ukrainian run on your computer (Brave needs a translation service for them). Spanish, German, French, Italian, Portuguese and Polish become available once you connect Groq or Cloudflare.

</details>

<details>
<summary><b>Whose voice is the Turkish one?</b></summary>
<br>

Nobody’s. It is synthetic and chosen from ready-made Turkish voices; the speaker’s own voice is not copied.

</details>

<details>
<summary><b>What stays behind when I remove it?</b></summary>
<br>

The models, your settings and your keys are deleted with the extension. The browser’s own translation file stays in the browser.

</details>

## Building from source

You need Node.js 24.

```
npm ci
npm run build
```

During setup it downloads the speech models from Hugging Face, about 255 MB.

Then turn on developer mode in `chrome://extensions` and load the `dist/extension` folder. To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Help

Questions and ideas: [SUPPORT.md](SUPPORT.md). Security problems: [SECURITY.md](SECURITY.md).

## License

The code is under [MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), whichever you prefer. **The models come with their own licenses.** Supertonic 3, which makes the Turkish voice, is under BigScience Open RAIL-M, which forbids some uses. The list: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Dubmotion is an independent project, not connected to YouTube or Google. The Turkish voice you hear is synthetic.
