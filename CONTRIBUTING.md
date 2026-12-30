# Contributing

Thanks for helping. The extension is plain JavaScript modules with no dependencies and no build step: load the folder with **Load unpacked** in `chrome://extensions`, edit, and click reload. You only need Node.js 20 or later for the tests and scripts.

```bash
npm test
```

## How the code fits together

| File | What it does |
| --- | --- |
| `src/core.js` | Templates, search, normalising settings, and merging shared files. No `chrome.*` calls, so it's fully unit-tested. Put logic here when you can. |
| `src/shared.js` | Loads settings plus the shared files from GitHub, fetches and caches them, stores tokens. |
| `src/background.js` | Address-bar suggestions and the hourly sync alarm. |
| `src/popup.*` | The toolbar list. |
| `src/options.*` | The settings page. |

### Two configs: the user's own and the effective one

- `config` is what the user set, saved in `chrome.storage.sync` under `"config"`. It's the only thing the settings page ever saves.
- It holds the behaviour settings (`openIn`, `groupTabs`), the shared `sources`, and `groups`: **environment groups**, each with its own `variableNames`, `globals`, `environments`, `links`, `environmentOrder` and `variableOrder`. There's always at least one. `normalizeConfig` turns a config from before groups (those fields at the top level) into one group called Default.
- Each source feeds one group (`source.group`; `sourceGroupId()` falls back to the first group). A shared file has the shape of one group.
- `resolveConfig(config, layers)` lays shared files underneath each group (`resolveGroup`) to produce the **effective** config, which the address bar, popup and previews use. It's never saved. `search()` covers every group; a filter word that starts a group's name picks that group.
- On the settings page, `settings` is the saved config and `config` / `effective` are the group being edited, so the Environments, Links and Shared links code works on one group.
- Editing a shared environment creates the user's own entry with the same `id`. Shared items are never changed in place.
- Variable precedence, lowest first: shared default, own default, shared environment value, own environment value.
- Own links win over shared links with the same name (case-insensitive). With several sources, the first one wins.
- `environmentOrder` and `variableOrder` are each one list covering own and shared items, so any row or column can be moved. They're set by dragging the ⋮⋮ handles, or with the arrow keys on a focused handle.

### Settings from Chrome policy

Administrators can set `openIn`, `groups` and `sources` (see [`POLICY.md`](POLICY.md)). They're declared in `src/managed-schema.json`, in the same format as an exported settings file, and read from `chrome.storage.managed`.

- `applyPolicy(config, policy)` combines them with the user's settings. The policy's groups become layers underneath the user's own, like a shared file, and `config.managed` says what came from it.
- Always save and export `ownSettings(config)`, which leaves the policy out.
- A group made for the policy has an id starting with `managed:`. The saved settings keep an empty copy, for its place in the tabs, and it's dropped when the policy no longer has it.
- **A field added to groups, links or sources also goes in the schema.** A test compares it with an exported file.
- Chrome refuses to load the extension if the schema is invalid. Packing checks it: `npm run crx` fails.

### Storage

- `chrome.storage.sync` → `config`. Chrome limits one synced item to about 8 KB.
- `chrome.storage.local` → `shared` (the last good copy of each shared file, with its ETag) and `tokens` (GitHub tokens). Tokens must never go into `sync` or the JSON export.
- `chrome.storage.managed` → the administrator's policy. Read-only.
- `localStorage` → only `tutorial-hidden` and `current-group` (the group the settings page shows), which are conveniences. Wrap any use in `try`.

### Things that look changeable but aren't

- **The address-bar keyword** (`e`) only comes from `manifest.json`. Change it with `npm run keyword -- <word>` and reload the extension; it can't be a setting.
- **The toolbar list's keyboard shortcut** is the `_execute_action` command in `manifest.json`. Its `suggested_key` only applies when nothing else has claimed the key. Users change it at `chrome://extensions/shortcuts`, and extensions can't set it; the settings page reads it with `chrome.commands.getAll()` and links there.
- **Address-bar suggestion text** is XML. Always pass user text through `escapeXml` (`describe()` does this).
- **Opening tabs** with `chrome.tabs.update/create` doesn't need the `tabs` permission. Don't add it.
- **Tab groups** are a setting of each environment group (`group.groupTabs`). They use the *optional* `tabGroups` permission, requested when a group turns the setting on and removed once no group has it on. `src/open.js` opens a link and groups its tab; the address bar and popup both use it.
- **GitHub access** is an *optional* host permission (`api.github.com`). `chrome.permissions.request()` only shows its prompt during a click, so call it before any `await` in the handler.

## Before you open a pull request

- `npm test` passes. Add tests to `test/core.test.js` for logic, or `test/shared.test.js` for sync behaviour (it uses a fake `chrome` and `fetch`).
- Check UI changes in **light and dark** mode. Colours come from the CSS variables in `options.css` (the popup loads it too). Derive new shades from `--accent` with `color-mix()` rather than hard-coding them.
- In the popup, selecting a row must not change its size. Rows reserve a transparent border for this.
- If you change the popup or settings page, re-render the store images (below) and look at them.

## Settings file format

Export writes the user's `config` with a `"formatVersion"` (`SETTINGS_FORMAT` in `src/core.js`), and Import reads any format up to that one. A file from a newer format is refused with a message asking the user to update the extension, so an older version never half-reads it.

- Bump `SETTINGS_FORMAT` for any change an older version couldn't read correctly, such as renaming, moving or re-meaning a field. Adding an optional field that older versions can ignore doesn't need it.
- When you bump it, add a line for the new format to the list above `SETTINGS_FORMAT`, and make `normalizeConfig` upgrade the older shapes. Synced settings go through the same function, so they upgrade too.
- Add a test that a file in the previous format still imports.
- A format bump is a breaking change to exported files, so it's a **major** version (see below).

## Permissions and the store listing

Adding a permission, a network request or any kind of stored user data changes the Chrome Web Store privacy answers. Update `store/PRIVACY-PRACTICES.md` (permission justifications and data usage) and [`PRIVACY.md`](PRIVACY.md) (with a new "Last updated" date) in the same change, and mention it in the pull request. `store/description.txt` is pasted into the store as plain text, so don't use Markdown in it.

## Store images

```bash
python3 scripts/build-assets.py
```

This renders the icons and every image in `store/` from `store/source/` with headless Google Chrome:

- The settings page and popup screenshots use the real pages, run against a fake `chrome` API with sample data from the script. Add `?shared` to the page URL for a synced shared file (screenshot 5), or `#id` to scroll to a section.
- The icons come from `store/source/icon.svg`, except the sizes with their own drawing on the pixel grid: `icon-16.svg` and `icon-32.svg` for the toolbar, and `icon-96.svg` for the 128px icon (96px of artwork inside 16px of padding) and the 256px one, which is the same drawing at twice the size for screens with twice the pixels. Change those together. The store's own icon can only be 128px.
- The tutorial is forced closed so it doesn't cover the screenshots. (With an empty setup it opens anyway, but the sample data isn't empty.)
- Headless Chrome won't make a window narrower than about 500px, so small images are rendered larger and cropped by the script.
- The popup is 400px wide. Frame it at exactly that width or the screenshot gets a blank strip.
- The store allows at most 5 screenshots, at 1280×800.

## Releases and signing

- Bump the version for every store upload, following [semantic versioning](https://semver.org). The command updates `manifest.json` and `package.json` together and doesn't commit:

  ```bash
  npm run bump -- patch
  ```

  - **patch** (1.1.0 → 1.1.1): fixes and small visual changes.
  - **minor** (1.1.0 → 1.2.0): new features that keep existing settings and shared files working.
  - **major** (1.1.0 → 2.0.0): anything that breaks saved settings, exported or shared files, or the address-bar shortcut, or that adds a permission users must approve again.
  - You can also give an exact version (`npm run bump -- 1.4.0`). It must be higher than the current one, because the store rejects anything else, and it can't have a suffix like `-beta`, because Chrome only accepts numbers.
- `npm run package` builds the zip for the store.
- Pushing a new version to `main` publishes it (see below), so only bump when you mean to release.
- `npm run crx` builds a signed `.crx` with the key at `~/.environment-links/environment-links.pem`. **Never put a `.pem` inside the project.** Chrome warns about it and would ship it inside the extension. `.gitignore` excludes `*.pem`, `*.crx` and `dist/` as a backstop.
- The key fixes the extension ID (`moojonbkkhlihbdeffiojklpkiingpnm`). Every `.crx` release has to use the same key.

## Publishing from GitHub

[`.github/workflows/publish.yml`](.github/workflows/publish.yml) publishes automatically. When `manifest.json` changes on `main` and there's no `v<version>` tag yet, it:

1. runs the tests and checks that `manifest.json` and `package.json` have the same version
2. builds the zip
3. checks whether the store listing changed since the last release (see below)
4. uploads the zip to the Chrome Web Store, and submits it for review if the listing didn't change
5. tags the commit `v<version>` and creates a GitHub release with the zip attached

The store publishes the version once review passes, with the item's existing visibility. You can also run the workflow from the **Actions** tab, and untick **Submit for review** to upload only. The upload and publish logic is in [`scripts/publish-chrome-web-store.sh`](scripts/publish-chrome-web-store.sh), which uses Chrome Web Store API v2 and a service account.

### When the store listing changes

The store's API can upload and submit a package, but it can't edit the listing: the description, screenshots, promo tiles, store icon or privacy answers. The store also refuses listing edits while a version is in review. So [`scripts/store-listing-checklist.sh`](scripts/store-listing-checklist.sh) compares the release with the previous `v*` tag, and if any of these changed, the workflow uploads the zip **without submitting it**:

- `store/description.txt`
- `store/screenshot-*.png`, `store/promo-*.png` or `store/store-icon-128.png`
- `store/PRIVACY-PRACTICES.md`
- the permissions in `manifest.json`

The GitHub release (and the run's summary) then starts with a checklist of exactly what to change in the Developer Dashboard. The changed files are attached to the release, ready to upload. Make the edits, then click **Submit for review** in the dashboard. A change to `PRIVACY.md` alone doesn't hold the release back, because the policy's URL already serves the new version.

To preview the checklist before releasing, run `scripts/store-listing-checklist.sh`. It compares your last commit with the latest tag, so commit first and `git fetch --tags` if the tag was created by the workflow.

A release looks like this:

```bash
npm run bump -- minor
git commit -am "Release 1.2.0"
git push
```

### One-time setup

1. **Publish the first version by hand.** Upload the zip in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole) and fill in the Store listing and Privacy tabs from `store/LISTING.md`. The API can only update an item that already exists, and Google requires 2-step verification on the account. Then tag that version so the workflow doesn't try to publish it again:

   ```bash
   git tag v1.1.0
   git push origin v1.1.0
   ```
2. **Note two IDs.** The **publisher ID** is under Publisher > Settings, and the **extension ID** is on the item's page.
3. **Create a service account and let GitHub use it.** GitHub signs in with Workload Identity Federation, so no keys or tokens are stored anywhere. Run these with the [gcloud CLI](https://cloud.google.com/sdk/docs/install), signed in to your Google Cloud project:

   ```bash
   PROJECT_ID="your-project-id"
   REPO="xontab/environment-links"
   SA="chrome-web-store@${PROJECT_ID}.iam.gserviceaccount.com"
   PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"

   gcloud services enable chromewebstore.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project "$PROJECT_ID"

   gcloud iam service-accounts create chrome-web-store --project "$PROJECT_ID" --display-name "Chrome Web Store publisher"

   gcloud iam workload-identity-pools create github --project "$PROJECT_ID" --location global --display-name "GitHub Actions"

   gcloud iam workload-identity-pools providers create-oidc environment-links \
     --project "$PROJECT_ID" --location global --workload-identity-pool github \
     --issuer-uri "https://token.actions.githubusercontent.com" \
     --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository" \
     --attribute-condition "assertion.repository == '${REPO}'"

   gcloud iam service-accounts add-iam-policy-binding "$SA" --project "$PROJECT_ID" \
     --role roles/iam.workloadIdentityUser \
     --member "principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/attribute.repository/${REPO}"
   ```

   The attribute condition means only this repository's workflows can use the pool. The service account needs no other roles.

4. **Add the service account to the Chrome Web Store.** In the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), go to **Account** and add the service account's email (`chrome-web-store@<project-id>.iam.gserviceaccount.com`). A publisher can have one service account, and it can only manage that publisher's items.

5. **Add the settings to the GitHub repository** as variables (Settings > Secrets and variables > Actions > Variables). None of them are secret:

   | Name | Value |
   | --- | --- |
   | `CWS_PUBLISHER_ID` | the publisher ID |
   | `CWS_EXTENSION_ID` | the extension ID |
   | `GCP_SERVICE_ACCOUNT` | `chrome-web-store@<project-id>.iam.gserviceaccount.com` |
   | `GCP_WORKLOAD_IDENTITY_PROVIDER` | `projects/<project-number>/locations/global/workloadIdentityPools/github/providers/environment-links` |

   Or with the GitHub CLI, using the shell variables from step 3:

   ```bash
   gh variable set CWS_PUBLISHER_ID --repo "$REPO"
   gh variable set CWS_EXTENSION_ID --repo "$REPO"
   gh variable set GCP_SERVICE_ACCOUNT --repo "$REPO" --body "$SA"
   gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --repo "$REPO" \
     --body "projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/github/providers/environment-links"
   ```

6. **Optional:** the job runs in the `chrome-web-store` environment. Add required reviewers to it (Settings > Environments) if you want to approve each release before it's submitted.

To publish from your own machine instead, get a token for the service account and run the script. Your Google account needs `roles/iam.serviceAccountTokenCreator` on the service account for this:

```bash
CWS_ACCESS_TOKEN="$(gcloud auth print-access-token --impersonate-service-account="$SA" --scopes=https://www.googleapis.com/auth/chromewebstore)" \
CWS_PUBLISHER_ID=… CWS_EXTENSION_ID=… scripts/publish-chrome-web-store.sh environment-links.zip
```

If a run fails, the error in the log says why: the service account isn't added to the publisher, a version that isn't higher than the store's, or a failed review check. Fix it, then re-run the workflow. Nothing is tagged until the submission succeeds, so a re-run tries again.

### When another version is still in review

The store refuses uploads, and submissions, while a version is in review. The workflow doesn't fail then: it still tags the commit and creates the GitHub release, and the release notes start with a warning that this version may not be on the Chrome Web Store yet, followed by what to do once the review ends:

- **The upload was refused:** upload the attached `environment-links.zip` in the Developer Dashboard and click **Submit for review**.
- **The upload worked but submitting was refused:** click **Submit for review** in the dashboard.

Because the version is tagged, re-running the workflow won't retry it. Upload it by hand as above, or release the next version instead. Run locally, `scripts/publish-chrome-web-store.sh` still fails in this case unless you set `CWS_ALLOW_IN_REVIEW=true`.

