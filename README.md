# BrowserSTM — short-term memory for your browser

Bookmarks suit pages you'll want for years. BrowserSTM is for pages that matter **this week**: a Jira ticket you're working, a Confluence design doc, a few research tabs. You tag them, they stay **hot** while you keep visiting, and they **cool down and fall off** on their own once you stop.

![popup](docs/screenshot.png)

## Features

- **Tag a page** with the popup button or <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd>. Open the list with <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>.
- **Sorted by recency, colour-coded by heat**: red (just now) → orange → amber → blue → faded grey. A tagged page refreshes whenever you load it *or switch to its tab*.
- **Fades out automatically**: a page you haven't visited for 14 days (configurable) drops off the list.
- **Smart page identity**: the many URLs for one Jira issue (`/browse/ABC-1`, `…/boards/7?selectedIssue=ABC-1`, `…/issues/ABC-1?jql=…`) count as one entry. The same goes for Confluence pages (view, edit and comment links) and for ordinary URLs that differ only by `utm_*` tracking params, `#anchors` or a trailing slash.
- **Suggestions**: if you visit an untagged page 3+ times in 3 days (configurable), it shows up under "You keep visiting" with ＋ / ✕ buttons. You can turn this off in ⚙ settings.
- **Fast keyboard use**: the popup opens with the filter focused. Type to filter, use ↑/↓ to move, Enter to open, Shift+Delete to remove.
- **Reuses open tabs**: clicking an entry switches to a tab already showing that page instead of opening a duplicate. Ctrl/⌘-click opens it in a background tab.
- **Remove / clear**: the ✕ on a row removes it, and "Clear list" in the footer removes everything.
- **Private**: everything is stored in `chrome.storage.local` on your machine. There are no servers and no network requests.

## Installing the extension

BrowserSTM isn't on the Chrome Web Store, so you install it in Chrome's **developer mode**. This works in Chrome, Edge, Brave and other Chromium browsers. It takes about a minute.

### Option A: from a release (recommended)

1. Go to this repo's **Releases** page on GitHub and download `browserstm-<version>.zip` from the latest release.
   - If there are no releases yet, open the **Actions** tab, click the latest successful **Build extension** run, and download the `browserstm-<version>` file under **Artifacts**. GitHub wraps artifacts in an extra zip: unzip that first to get `browserstm-<version>.zip`. You need to be signed in to GitHub to download artifacts.
2. **Unzip** `browserstm-<version>.zip` into a folder you'll keep, e.g. `Documents/BrowserSTM`. Chrome loads the extension from this folder every time it starts, so don't delete it or leave it in Downloads.
3. In Chrome, go to `chrome://extensions` (paste it into the address bar).
4. Turn on **Developer mode** with the toggle in the top-right corner.
5. Click **Load unpacked** and select the folder you unzipped into: the one that directly contains `manifest.json`.
6. Pin it to the toolbar: click the puzzle-piece icon 🧩 next to the address bar, then the pin next to **BrowserSTM**.

You're done. Press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd> on any page to tag it, and <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> to open the list.

### Option B: from the source code

```sh
git clone https://github.com/patrickTumulty/BrowserSTM.git
```

Then follow steps 3–6 above, selecting the cloned `BrowserSTM` folder.

### Updating to a new version

Download and unzip the new release **over the same folder** (replacing the files), then click the ↻ reload icon on BrowserSTM's card in `chrome://extensions`. Your list is kept, because it's stored by Chrome rather than in the folder.

If you instead load the new version from a *different* folder, Chrome treats it as a separate extension, and your list won't carry over.

### Troubleshooting

- **"Manifest file is missing or unreadable"**: you selected the wrong folder. Pick the folder that directly contains `manifest.json`, not a parent folder or the zip itself.
- **Shortcuts don't work**: another extension may already use them. Set your own at `chrome://extensions/shortcuts`.
- **"Disable developer mode extensions" banner on startup**: Chrome shows this for every extension that isn't from the Web Store. Click ✕ to dismiss it. *Don't* click "Disable".
- **Work-managed Chrome**: some company policies block developer-mode extensions. If **Load unpacked** is missing or greyed out, that's why.

## Building the package

The extension has no build step. "Packaging" just means zipping the files Chrome needs:

```sh
bash scripts/package.sh     # -> dist/browserstm-<version>.zip
```

The GitHub Actions workflow (`.github/workflows/build.yml`) does this automatically:

- **Every push and pull request**: it runs the tests, builds the zip, and attaches it to the run as a downloadable artifact.
- **Pushing a version tag**: it also creates a GitHub Release with the zip attached. To cut a release:
  1. Bump `"version"` in `manifest.json` (e.g. `0.2.0`) and commit it.
  2. Tag and push the tag. It must match the manifest version or the release fails:
     ```sh
     git tag v0.2.0
     git push origin v0.2.0
     ```

## How it's built

There's no build step and no dependencies: it's plain JavaScript modules using Chrome Manifest V3.

| File | Role |
|---|---|
| `manifest.json` | Extension metadata, permissions, shortcuts |
| `src/canonical.js` | URL → stable page identity (Jira / Confluence / generic rules). Pure and unit-tested. |
| `src/store.js` | All storage: entries, expiry, visit counting, suggestions, settings |
| `src/background.js` | Service worker: watches tab navigation/switching, updates badge, handles shortcut |
| `popup/` | The list UI |
| `scripts/package.sh` | Builds the installable zip |
| `.github/workflows/build.yml` | CI: test, package, release |

Permissions: `tabs` (to read the URL of the page you're on), `storage`, and `favicon` (to show site icons in the list).

### Tests

```sh
npm test   # runs the URL-canonicalisation tests with Node's built-in test runner
```

### Adding rules for other sites

If another tool also uses several URLs for one page (Linear, GitHub PRs with `/files`, Google Docs `/edit` vs `/view`, …), add a matcher in `src/canonical.js` that returns a `{ key, url, kind }` before the generic fallback, and add a test case.

## Ideas for later

- Pin an entry so it never decays
- Sync across machines (`chrome.storage.sync` has small quotas, so it would need care)
- Let you add your own self-hosted Jira/Confluence hostnames when they don't contain "jira"/"confluence"
- Open the list in the side panel instead of a popup
