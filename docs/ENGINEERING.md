# The engineering behind Dubmotion

Türkçe: [ENGINEERING.tr.md](ENGINEERING.tr.md)

Dubmotion speaks Turkish over an English YouTube video while it plays. The voice is made on the viewer's own computer, inside a Chrome extension, with no server of ours. This page tells what we measured on the way, what failed and what worked. How the code is organised: [ARCHITECTURE.md](ARCHITECTURE.md).

## In short

| | Before | Now |
|---|---|---|
| Turkish starts after the English sentence, in a video without captions | 11.2 s | in step; 99 clips in 100 within 0.3 s |
| Words of the video heard in Turkish, 12 test videos | 87%, worst video 0% | 99.5%, worst video 94% |
| Wrong words in the Turkish voice, 40 sentences | 2.7% | 0.2% |
| Memory of the extension's process, at its peak | 2.8 GB | 0.7 GB |
| The extension and the files it downloads | 1,061 MB at its largest | 306 MB |

Everything was measured on one laptop: Intel i5-10300H, 8 GB of memory, GeForce GTX 1650 with 4 GB. The last full run was on the night of 29 December 2026 and used free cloud services for listening and translation. The computer-only mode has not had a full run yet. "In step" is measured against the time stamps of the captions or the recogniser, which have errors of their own. More limits are [below](#what-is-still-weak).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/muh-kapsam-en-koyu.svg">
  <img src="images/muh-kapsam-en-acik.svg" width="900" alt="Share of the English words heard in Turkish in 12 videos. First engine: 85 to 100 percent in 11 videos, 0 in a fast product review. Last full run, the worse of two: 100 percent in ten videos, 99 in street interviews, 94 in a broadcast recording.">
</picture>

## How we decided

The same 12 videos are played in a real Chrome, in real time, two minutes each: a talk, a lecture, news, podcasts, street interviews, a fast product review. The set runs twice, because the same video could score 78% in one run and 97% in the next.

Two rules held for every change. Nothing is tuned to a single video. A change stays only if the whole set gets no worse. When goals collide, the order is fixed: in step with the picture, the whole meaning, every word, a natural pace.

## 1. Eleven seconds late

**Problem.** Turkish puts the verb at the end, so an English sentence can't be translated well before it is over. A dubber that listens live has to wait.

**Measured.** Turkish came 11.2 seconds after the English (median), although the models needed only about 1.4 seconds for each piece. The delay was waiting, not computing.

**Failed.** Smaller pieces brought it down to 5.5 seconds, but the video ran slowed for 47% of the time. Captions typed live during a broadcast lag by 3.5 to 6.1 seconds, differently for each sentence, so one fixed shift made the Turkish early in some places and late in others.

**Worked.** YouTube's player already holds the next 30 to 40 seconds of sound. We copy each piece when the player hands it to the browser, read its exact time from the WebM or MP4 container, and turn it into text before it is heard. We download nothing extra. ([`yt-mse.js`](../extension/yt-mse.js))

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/muh-gecikme-en-koyu.svg">
  <img src="images/muh-gecikme-en-acik.svg" width="900" alt="When the Turkish starts after the English sentence starts: 11.2 seconds when waiting for the sentence to end, 5.5 seconds with smaller pieces and a slowed video, the same moment when the sound is read ahead.">
</picture>

**Then it broke again.** The same tab also holds the sound of ads, of the previous video and of the next Short. Our rule was "take the longest". After a change of video, the engine read a 20-second ad instead, and the first 16 seconds stayed silent. Now each stream is matched to its video by length. YouTube states the length to the millisecond and the sound file carries the same number, for example 489.281 seconds in both. A live stream has no length, so there we take the stream attached to the player.

## 2. Turkish takes longer to say

**Problem.** In the first test, more than 85% of the sentences had to be sped up to fit. In fast conversation, even 1.3 times was not enough.

**Measured.** The first engine worked with thresholds that had grown around a few videos. In the fast product review it never had a sentence ready in time: 0%.

**Worked.** We rewrote it around rules instead of thresholds ([`dub-engine.js`](../engine/dub-engine.js)). Every sentence ends in exactly one way: played, joined to the next one, or left out with the reason on record. The engine learns what a sentence costs on this computer and corrects the estimate after each one. If a sentence can't be ready in time, no work is spent on it, and its text joins the next one.

If the Turkish doesn't fit, the engine uses these in order, from the least noticeable:

1. Start up to 0.3 seconds early, in the silence before the sentence.
2. Speak faster, up to 1.2 times.
3. Slow the video, gently and by 15% at most.
4. Shorten the text.
5. Join it with the next sentence.

**Failed.** Three ideas looked good until they were measured:

| Idea | Result |
|---|---|
| Try a sentence even if the estimate says it will be late | On a slow computer, in simulation, words heard fell from 83.6% to 77.6% |
| Shorten the wait at the start: load the larger listening model later, while the video plays | Loading got in the way of the live work. In the news video only 48% of the words were heard |
| Let a language model shorten what doesn't fit | Overflow fell from 30.8 to 2.1 seconds, but the score for meaning fell by 7.2 points out of 100. A more careful version still lost 3.5 |

## 3. The 2.8 GB that were not the model

**Problem.** With Turkish on, the extension took almost 3 GB, too much for a computer with 8 GB.

**First guess.** The voice model has 200 MB of weights. Inside the model file, they are first copied into WebAssembly memory, which never gets smaller again. We moved them into files of their own, which go straight to the graphics card. We kept that, but the peak stayed at 2.8 GB.

**Measured.** Our meter looked every two seconds and missed the spike. Another one attached itself to the workers and stalled the engine. The third reads the process from outside, about five times a second, and notes when each model loads.

**Cause.** Two small models, the speech detector and the speaker recogniser, run only on the processor. They were loaded with the 29 MB runtime made for graphics cards. Right after loading, Chrome compiled that runtime again, and this took the memory.

**Worked.** One import line in each of two files now loads the smaller, processor-only runtime. Same video, same settings: the peak fell from 2,808 to 670 MB. Both models give the same output as before, and the detector is about twice as fast.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/muh-bellek-en-koyu.svg">
  <img src="images/muh-bellek-en-acik.svg" width="900" alt="Memory of the extension's process over 35 seconds. Before: it climbs to 2.8 GB once the two small models have loaded, and stays at 2.2 GB. After: it stays below 0.7 GB.">
</picture>

**Open.** Two later runs peaked at 640 and 710 MB. One reached 1,520 MB before settling at 691, and we have not explained it.

## 4. The format of a number

**An 8-bit voice.** Our first Turkish voice came with 8-bit weights. The runtime has no graphics-card version of those operations, so the work fell back to the processor: 1.4 times real time. We wrote a converter that unpacks the weights, and the same voice ran at 18.9 times real time.

**A 16-bit voice.** The voice we use now has 16-bit weights. Older cards such as the GTX 900 and 1000 series can't calculate with those, and the same weights in 32 bits are another 401 MB. The download carries 1.4 MB more instead: a 32-bit version of the network without its weights, and a map. While the browser reads the 16-bit file, [`f16-buyut.js`](../engine/f16-buyut.js) widens each number and puts it where the map says. The result has the same checksum as a file converted beforehand.

**How we tested it.** Started with a developer switch, Chrome reports "no 16-bit" for our own card too. In that state everything worked, from setup to the first Turkish sentence; 1.0.0 said "Ready" and never started. No real GTX 900 or 1000 has run it yet. Soon more people will need this path: because of a driver crash, Google turns 16-bit support off for all AMD cards on Windows in Chrome 161 ([change](https://github.com/google/dawn/commit/d13cac883b)).

## 5. Parts chosen by contest, then changed

Candidates for a job were tested on the same material.

| Job | Test | Result |
|---|---|---|
| Voice | 40 sentences checked by a speech recogniser, then blind listening | Supertonic 3 beat our first voice 7 to 2. Another model made just as few mistakes and lost to Supertonic 9 to 1, so error counts alone don't choose a voice |
| Listening | 8 videos, wrong words in 100 | Whisper large in the cloud 5.2, Whisper small 6.1, tinyasr 8.9, our earlier Moonshine setup 17.3. We took tinyasr: about 33 MB, and no graphics card needed. Whisper small in the browser tripled the memory (0.7 to 2.1 GB), so we left it out |
| Translation | 72 sentences, scored by AI judges who didn't know whose they were | Gemini 3 Flash 90.9, DeepL 88.0, Chrome 75.8. The best small model we could run ourselves scored 80.5 but needed two minutes for 15 sentences |

Few of them fitted as they came:

| Part | What we did with it |
|---|---|
| Supertonic 3 | Rewrote its Python code for the browser and converted its weights. Added a step that writes numbers and abbreviations as words: of 8 difficult sentences it misread 3 without the step and none with it |
| WeSpeaker | Kept its voice fingerprints. The tracker and the classifier on top are ours (next section) |
| CMU Pronouncing Dictionary | Rewrote 126,000 English words in Turkish letters, so "Manchester City" is spoken as "mençestır siti" |
| QuickMT | For browsers without a translator of their own (Brave). There was no version that runs in a browser, so we wrote its engine. In a blind test of 240 sentences it was level with Chrome's (72.9 to 72.1), at 0.2 seconds a sentence on the processor |
| Chrome's translator | Gave it whole sentences. Clips that end in the middle of a sentence fell from about 17% to between 4 and 8% |

## 6. One person, one voice

The first version chose a voice for every sentence. In 44 conversations built from audiobook recordings, one person got 2.06 voices on average, and only 14 of 88 people kept a single one.

Now a voice belongs to a person ([`speakers.js`](../engine/speakers.js)). Sentences are grouped again as evidence comes in, a short sentence can't create a new person, and a voice, once given, changes only on strong evidence. In the same test, people got 1.08 to 1.09 voices, and 80 or 81 of 88 kept one.

The choice between a man's and a woman's voice came from a classifier that had learned from audiobooks. It was right in 64% of short YouTube clips. Trained on YouTube interviews too, it reached 92.4%, and a small neural network 97.0%. Adding pitch gained 3 points on short clips, but in real videos it took excited men for women, so we left it out.

## 7. When a service runs out, or the graphics card dies

With a free cloud service connected, Dubmotion is a hybrid: the service first, the computer when it fails. If an answer takes longer than 1.2 to 2.5 seconds, the next service is asked too. After 3.5 seconds at most, the translator on your computer takes the sentence.

**The best score is not always the best choice.** Gemini Flash-Lite scored slightly above DeepL. In 72 real requests from videos without captions, DeepL never failed. Flash-Lite failed in 14 of 39 tries. Where time is short, DeepL goes first.

**Allowances had to be measured.** Groq reports a reset time. We read it as "wait this long", up to a day. With 51 of 100 requests left it said 11 h 45 min, which is 49 times 14.4 minutes: the time until everything is back. One request returns every 14.4 minutes, and that is how long we wait now. Cloudflare documents a reset at midnight UTC. More than an hour later it still refused us, and we don't know why.

**The voice repairs itself once.** We ended Chrome's graphics process while a video was being dubbed. The engine rebuilt the voice, and Turkish was back after about 20 seconds. The second time, the viewer got a message and a Restart button.

## 8. Tests that misled us

- **A crash that never happened.** The first test for the graphics card passed. Chrome's crash page doesn't open in an automated browser, so nothing had crashed. The test now ends the real process and prints its number before and after.
- **A score with a blind spot.** Our score counted only sentences the engine knew. Words lost before they became a sentence were invisible: 2 to 4% of the speech in videos without captions, 6.2% in one run with cloud listening. We now also count from the recogniser's raw words.
- **A slow model that was fast.** Our development server was watching the test browser's files and kept a processor core busy. Whisper only looked slow.
- **A race.** Chrome allows one hidden page for each extension. If the page was loading ahead and the viewer clicked at that moment, both asked for it and dubbing sometimes didn't start. The new test sends two requests 0 to 100 ms apart. Older packages fail it, the current one passes.

## What is still weak

- **One computer.** Integrated graphics and older cards are not measured.
- **Small tests.** 12 videos, 8 for listening, 72 sentences for translation. The blind listening had one listener. The translation judges were AI models.
- **Computer-only mode.** In a short trial, four of six videos reached 100%. A vlog reached 69% while the computer was busy, and one session didn't start the first time.
- **The newest changes.** The work on memory, older cards and repair (version 1.0.1) has passed short live tests, not the full set.
- **The price of staying in step.** In the last full run the video was slowed for 13 to 15% of the time. Before Turkish started, the picture waited 8 to 9 seconds (median), 15 at most.
- **Chrome's translation.** In our contest, 31% of its sentences had a serious mistake.

## What we would do differently

- Trace memory in the first week. Version 1.0.0 went out with the 2.8 GB peak.
- Count lost words from the raw recogniser output from the start.
- Test the way people watch: one tab, many videos, ads in between. Our set opens each video in a fresh browser, so it could not catch the wrong sound of section 1.
- Make every failure test prove that the failure took place.
- Look for a way to imitate an older graphics card before writing code for it.
