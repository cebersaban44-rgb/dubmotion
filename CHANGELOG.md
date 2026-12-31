# Changelog

Changes people notice in Dubmotion. Türkçe: [CHANGELOG.tr.md](CHANGELOG.tr.md).

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). Google reviews every version before the Chrome Web Store offers it, usually within a few days, so the newest one here may not have reached you yet. **Settings › Help** shows which one you have.

## [1.0.2] - Unreleased

### Fixed

- In 1.0.1, Dubmotion couldn't tell the speakers apart: a man could be given a woman's voice, and in videos with several people everybody spoke with the same one. Now everyone has their own voice again.
- When a video began with applause, music or silence, the voice was picked by chance and could stay wrong. Now the first words decide.

## [1.0.1] - 2026-12-31

### Fixed

- A new video no longer starts with words from the video before it, or from an ad.
- Pressing the button right after Chrome has started no longer ends in "Turkish couldn't start" now and then.
- **Watch your first video in Turkish** at the end of setup now starts Turkish even when YouTube reloads the page by itself.
- If you press the button while the video is paused, you now see that Turkish is being prepared. Press play and the video starts when it is ready. Press play once more if you don't want to wait.
- Muting the tab in Chrome now silences the Turkish voice too, and reloading or leaving the page stops it.
- If the Turkish voice breaks in the middle of a video, Dubmotion repairs it once by itself. If that doesn't work, it says so and shows a **Restart** button. Before, the button could say "on" while nothing was heard.
- The hint on the button shows the shortcut you really have, or none if you have none.
- Turning the cloud services off, or deleting a key, now works at once, also in the middle of a video: nothing more is sent, and your computer does the rest.
- A translation service now gets the title of the video and nothing else about the page. Before, the words of a YouTube search could go along with it.

### Changed

- The voice and language files are no longer inside the extension. They download once, about 255 MB, during setup. If you already use Dubmotion, this happens by itself after the update: you see "Voice files are being renewed" with the percentage, your settings and keys stay as they are, and if you press the button meanwhile, Turkish starts when the files are there. From now on an update is small.
- If a service no longer accepts your key, Dubmotion tells you once; Turkish goes on.
- Dubmotion uses much less memory.
- Dubmotion now also works in Brave, and in a Chrome that reports its own translator as unavailable, without any key: setup downloads a translation model of about 200 MB. In our blind test it was as good as Chrome's translator. We also tried Microsoft Edge; it needs nothing else.
- If the usual voice fails on your graphics card, Dubmotion switches to the one for older cards by itself.
- The Turkish voice should now also work on older graphics cards, such as the GTX 900 and 1000 series, which only got subtitles before. We haven't been able to try it on such a card yet. If you have one, tell us [how it went](https://github.com/cebersaban44-rgb/dubmotion/discussions).
- Setup now asks who should translate: **Hybrid**, first a free cloud service and then your computer, or only your computer. You see all four services, what each one does, how much of it is free and how it did in our own test. The same is in the settings, where "Better translation" is now called "Cloud services".
- The technical log that you can add to a problem report no longer contains playlists, searches or the channels you chose. If you delete the log while a video is being dubbed, it stays deleted.

### Added

- After an update, the popup and the settings show once what is new.
- When a download stops, Dubmotion says why (no connection, the site doesn't respond, the disk is full), keeps what it has and goes on by itself.
- You can report a problem by e-mail too. The message opens in your own app, and nothing is sent until you send it.
- When you remove Dubmotion, Chrome opens a page where you can say what went wrong, if you like. Its address contains only the version number.
- Dubmotion now has a [website](https://cebersaban44-rgb.github.io/dubmotion/en/).

### Security

- The extension can now connect only to the four services you can add and to Hugging Face, where its voice and language files come from. Chrome blocks every other address. Each file is checked against a list inside the extension.
- The extension takes only the parts it expects from what YouTube's page sends it.

## [1.0.0] - 2026-12-30

The first version in the Chrome Web Store.

- **Dubbing while you watch.** Press "Türkçe" in the player, or Alt+T, and after a short wait an English video speaks Turkish. The voice is made on your own computer, without an account and without a daily limit.
- **In time with the picture.** Each sentence is heard where the speaker says it. If the Turkish is longer, the video slows down for a moment, by 15% at most.
- **Different voices** for the people in a video, or one voice that you choose for all of them.
- **The original sound** gets quieter while Turkish is heard. You choose how much, in the player.
- **Turkish subtitles** with the voice or in place of it. Choose their size and drag them where you like. If the graphics card isn't enough for the voice, you get the subtitles.
- **Shorts and live streams.** You watch a live stream about 30 seconds behind.
- **Starting by itself,** if you want it: on the channels you choose, or on every video.
- **A short notice when a video isn't dubbed:** it is already in Turkish, it is music, or we can't translate its language yet. If the video has a Turkish track of its own, you are offered that first.
- **Cloud services, only if you want them.** Connect Groq, DeepL, Gemini or Cloudflare with your own key. The keys are stored encrypted on your computer.
- **Other languages, as an experiment.** Russian and Ukrainian work on your computer. Spanish, German, French, Italian, Portuguese and Polish need a service that listens.
- The player, the settings and the setup are in Turkish and English.
