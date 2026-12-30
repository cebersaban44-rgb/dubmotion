# Contributing to Dubmotion

*Türkçe: [CONTRIBUTING.tr.md](CONTRIBUTING.tr.md).*

Thanks for helping. Issues, discussions and pull requests can be in English or Turkish. Commit messages are in English. The code's comments are in Turkish today; new ones may be in either language.

## Ways to help

- **Listen, and tell us what sounds wrong.** This helps most and needs no code: the [translation form](https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=translation.yml).
- **Try it on your graphics card.** Say in [Discussions](https://github.com/cebersaban44-rgb/dubmotion/discussions) which card you have, what **Settings › Help › Test your computer again** says and whether the voice keeps up.
- **Report a bug** from **Settings › Help › Report a problem**, or with the [bug form](https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=bug.yml).
- **Security problems** are reported privately: [SECURITY.md](SECURITY.md).

## Talk first, then write code

- **Go straight to a pull request** for a typo, a text or a small bug fix.
- **Open an [idea](https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=idea.yml) first** for anything else: a new feature or language, another model or service, a change to timing or voices. Wait until we have agreed on the approach. A large pull request nobody discussed may be closed, with the reason.

## The rules that matter here

1. **In step with the picture comes first.** Then the whole meaning, then every word, then a natural pace. A change that improves one must not make an earlier one worse.
2. **No rules for single videos or channels.** A problem in one video shows a rule that is wrong for all. Fix that rule, and try it on different kinds of video: somebody talking to a camera, an interview, news, a documentary, a Short.
3. **It works without any key.** Cloud services are an extra. When one stops, dubbing goes on.
4. **It never stops silently.** The viewer is told what happened and what to do, in one sentence without technical words.
5. **Nothing leaves the computer unless the user chose it.** A new address or permission changes [PRIVACY.md](PRIVACY.md) in the same pull request.
6. **No saving.** Dubmotion does not download or export videos, sound or dubbing, and pull requests that add it are not accepted.

## Setting up

You need Chrome, Node.js 24, 8 GB of memory and a capable graphics card.

```
npm ci
npm run build   # makes dist/extension
```

In `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick `dist/extension`. During setup it downloads the speech models from [Hugging Face](https://huggingface.co/dubmotion/dubmotion-models), about 255 MB, like the version in the store ([more](docs/MODELS.md)). The tests below need no model. [How the parts work together](docs/ARCHITECTURE.md) is the best thing to read first. After a change, build again and press the reload arrow on the extension's card.

```
npm run check          # nothing private in the files, versions agree
npm test               # rules that need no model: language choice, the right video's sound, seeking, services
```

| Folder | What is in it |
|---|---|
| `extension/` | What goes into the package as it is: the manifest, the service worker, the scripts in YouTube's page, the settings and welcome pages |
| `engine/` | Listening, translating, speaking and timing. It is bundled |
| `vendor/` | Code of others that we ship unchanged, with its license |
| `tools/` | Build, checks, release |
| `tests/` | Tests without a browser |
| `docs/` | How the parts talk to each other, releases, models |
| `site/`, `docs/images/` | The website and the drawings of the README. They are made by scripts that are not here yet, so for a change there please open an issue |

## Pull requests

- Open them against `main`. One change each, small enough to review.
- Say how you tried it: which videos, which graphics card, with or without keys.
- You are the author. AI tools are fine, but you have read every line, can explain it, and tried it yourself.
- Never include keys, models, recordings or other people's videos. `npm run check` looks for them.
- Texts people see are in Turkish and English. If you write only one of them, say so.
- If people will notice the change, add a line under the version marked **Unreleased** in `CHANGELOG.md` and `CHANGELOG.tr.md`.

The maintainer reviews it, may ask for changes, and squash-merges it when CI is green. For a first pull request, GitHub waits for the maintainer to start CI.

### Libraries and models

A new library must be under a license that allows it in an MIT / Apache-2.0 project (MIT, BSD, ISC, Apache-2.0; MPL-2.0 if its files stay unchanged). A new model must allow being passed on, and gets its line in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Models for non-commercial use only are not accepted. How models are published: [docs/MODELS.md](docs/MODELS.md).

## License

Dubmotion's code is licensed under MIT or Apache-2.0, at your option. Unless you say otherwise, a contribution you submit is licensed the same way, without any additional terms.

By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md).
