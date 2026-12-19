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

## Install (developer mode)

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this repository's folder.
4. Pin the extension: click the puzzle-piece icon in the toolbar, then the pin next to BrowserSTM.

After you edit the code, click the ↻ reload icon on the extension's card in `chrome://extensions`. To change the keyboard shortcuts, go to `chrome://extensions/shortcuts`.

## How it's built

There's no build step and no dependencies: it's plain JavaScript modules using Chrome Manifest V3.

| File | Role |
|---|---|
| `manifest.json` | Extension metadata, permissions, shortcuts |
| `src/canonical.js` | URL → stable page identity (Jira / Confluence / generic rules). Pure and unit-tested. |
| `src/store.js` | All storage: entries, expiry, visit counting, suggestions, settings |
| `src/background.js` | Service worker: watches tab navigation/switching, updates badge, handles shortcut |
| `popup/` | The list UI |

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
