# Security

Dubmotion runs inside YouTube's page, keeps the API keys you give it, and runs speech models. If you find a way to misuse any of that, please tell us privately first, so it can be fixed before it's public.

*Türkçe: güvenlik sorunlarını aşağıdaki gizli yolla bildirin; Türkçe yazabilirsiniz.*

## How to report

Open the repository's **Security** tab and choose **Report a vulnerability**, or go straight to [the private report form](https://github.com/cebersaban44-rgb/dubmotion/security/advisories/new). Only you and the maintainer see the report. Please don't open a public issue, discussion or pull request for it. Without a GitHub account, write to cebersaban44@gmail.com with "Security" in the subject.

Helpful to include:

- what someone could do, and what they need for it (a web page you visit, a video, a file, another extension);
- the steps to make it happen;
- the Dubmotion version (**Settings › Help**) and your browser with its version.

Never include a real API key, not even in a private report.

## What happens next

Dubmotion is maintained by one person, so this is best effort: a first reply within a week, a fix in a new version with a note about what was fixed, and credit in that note if you'd like it. A new version has to pass the store's review first, which usually takes a few days.

## What counts

In scope:

- a web page, a video's title or captions, or another extension reading your keys, your settings or the diagnostic log;
- anything that makes Dubmotion send a key, sound or text to an address other than the ones in [PRIVACY.md](PRIVACY.md);
- text from a video, a caption or a cloud service running as code or as HTML in YouTube's page or in Dubmotion's own pages;
- a changed or damaged model being accepted: when models are downloaded, every piece is checked against a list inside the extension;
- the way releases are built and sent to the store.

Out of scope:

- problems in Chrome, YouTube or the cloud services themselves: please report those to them;
- problems that need someone who already controls your computer account (the keys are encrypted, but what unlocks them is on the same computer, see [PRIVACY.md](PRIVACY.md));
- a wrong or misleading translation, which is a [normal report](https://github.com/cebersaban44-rgb/dubmotion/issues/new?template=translation.yml).

## Is this zip the real one?

The version in the Chrome Web Store is the one to install. Versions 1.0.0 and 1.0.1 were built on the maintainer's computer and uploaded by hand; there is no zip of them here. When zips appear under **Releases**, each one is built by GitHub from the tagged code and carries a signed statement of it. For version 1.2.0, for example:

```
gh attestation verify dubmotion-1.2.0.zip --repo cebersaban44-rgb/dubmotion
```

## Supported versions

Only the latest version gets fixes. Chrome installs it by itself.
