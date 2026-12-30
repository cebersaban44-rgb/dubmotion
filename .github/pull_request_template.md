<!-- Write in English or Turkish. Anything larger than a small fix is agreed on in an issue first: see CONTRIBUTING.md. -->

## What changes

<!-- One or two sentences, and the issue it belongs to (Fixes #123). -->

## How it was tried

<!-- Which videos, on which graphics card, with or without your own API keys. For a change to timing, translation or voices: at least five different kinds of video, with what was better and what was worse. -->

## Checklist

- [ ] One change, without unrelated files.
- [ ] `npm run check`, `npm test` and `npm run build` pass.
- [ ] I loaded the built extension in Chrome and dubbed a video with it.
- [ ] It works for every video, not only for one. There are no rules for single videos or channels.
- [ ] No keys, paths of my computer, models, recordings or other people's videos are included.
- [ ] New texts are in both Turkish and English (`extension/ui/metin.js`, `extension/yt-ui.js`), and `CHANGELOG.md` and `CHANGELOG.tr.md` have a line under **Unreleased** if people will notice the change. (Only one of the languages? Say so here.)
- [ ] If it asks for a new permission, contacts a new address or sends anything new: `PRIVACY.md`, `PRIVACY.tr.md` and the list in `tools/package.mjs` are changed too.
