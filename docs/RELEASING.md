# Making a release

For the maintainer. A change reaches people like this:

```
commit → pull request → main → tag v1.2.0 → GitHub builds the zip → you try it and approve
       → the store reviews it (a few days) → Chrome updates everybody (within hours)
```

**The last step is not connected yet.** The speech models are public ([MODELS.md](MODELS.md)), so GitHub can build the package, but the robot account for the store has not been set up. Until then a version goes out [by hand](#for-now-by-hand).

## For now: by hand

1. Raise the version (`npm version 1.0.2 --no-git-tag-version`, and the same number in `extension/manifest.json`) and write both changelogs under `## [1.0.2] - Unreleased` and `## [1.0.2] - Yayınlanmadı`.
2. Merge it into `main` when CI is green. If `site/` changed, the website is published now. A version that opens a new page of the website goes to the store only after that page is live.
3. If the models changed, publish them first and check them from their public address ([MODELS.md](MODELS.md#publishing)). An extension that is out before its models can't finish setup.
4. The maintainer makes the package on their own computer. It is small, because the models are not in it. They try it in an empty browser profile and over the version before it, and upload it in the developer dashboard.
5. On the day it goes to the store: `node tools/check-version.mjs --date 2027-01-15` writes the day into both changelogs. Merge that too.
6. Do not push a version tag: the **Release** run would wait for a store that is not connected.

## Each version, once the store is connected

1. On a branch, raise the version in `package.json`, `package-lock.json` and `extension/manifest.json`, and put the day into both changelogs with `node tools/check-version.mjs --date 2027-01-15`. Merge it when CI is green.
2. Tag that commit on `main` and push the tag:
   ```
   git tag v1.2.0 && git push origin v1.2.0
   ```
3. The **Release** run builds the zip and drafts the GitHub release. Download the zip, unzip it, **Load unpacked**, dub a video.
4. If it works, open the run and select **Review deployments › Approve**. The zip goes to the store and the GitHub release is published. If it doesn't, reject it, fix it, and use the next number.
5. The store publishes the version by itself once Google has approved it. **Actions › Chrome Web Store › Run workflow** shows where it is.

**Numbers.** `1.2.3`: the last one for fixes, the middle one for features, the first one when people have to do something again. The store never takes a number twice, or a lower one.

**A test version** is `1.3.0-beta.1` in `package.json` and in the manifest's `version_name`, and `1.3.0` in the manifest's `version`. It gets a draft on GitHub and nothing in the store. Publish the draft by hand.

**A bad version is out.** In the dashboard, choose **Roll back** on the item. The version before it is published again within about a minute, without a review, under a new number that you give: take the next one (`1.2.1` after a bad `1.2.0`) and note it in both changelogs. Then fix the problem and release the number after that. A rollback also throws away a version that is waiting for review. [How it works](https://developer.chrome.com/docs/webstore/rollback).

**What an update costs.** People download the package again with every version, about 20 MB, and a model only when its file changed. Whoever comes from 1.0.0 downloads the models once, because they were inside that package.

**A new permission** turns the extension off for everybody until they accept it. Avoid it; if it can't be avoided, say why in the changelog and in the store's text. The build fails until the list in `tools/package.mjs` is changed on purpose.

## Setting up, once

1. **Developer account.** Register at the [developer dashboard](https://chrome.google.com/webstore/devconsole) (one-time fee) and turn on two-step verification.
2. **The item.** Upload the first zip by hand, and fill in the texts, the pictures, the privacy answers and the reasons for each permission. Start as **Unlisted**.
3. **The robot account.** In the [Google Cloud console](https://console.cloud.google.com): new project › enable **Chrome Web Store API** › create a service account, without roles › **Keys › Add key › JSON**. In the dashboard, add the service account's e-mail address under **Account**. One is allowed per publisher.
4. **GitHub.** **Settings › Environments › New environment**, named `chrome-web-store`:
   - **Required reviewers:** you. Leave **Prevent self-review** off.
   - **Deployment branches and tags:** the tag pattern `v*` and the branch `main`.
   - **Secret** `CWS_SERVICE_ACCOUNT_JSON`: the whole JSON file. Then delete the file from your computer.
   - **Variables** `CWS_PUBLISHER_ID` (dashboard › Publisher › Settings) and `CWS_ITEM_ID` (the item's **Package** tab).
5. **Website.** **Settings › Pages › Build and deployment › Source: GitHub Actions.** From then on `.github/workflows/pages.yml` publishes `site/` at <https://cebersaban44-rgb.github.io/dubmotion/> whenever it changes on `main`.

The store's visibility (unlisted, public) is changed in the dashboard, and the first version after such a change is published there by hand.
