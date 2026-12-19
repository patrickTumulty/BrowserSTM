// Service worker: watches tab activity to keep "last visited" fresh,
// shows a badge on tagged pages, and handles the keyboard shortcut.

import * as store from './store.js';
import { canonicalize } from './canonical.js';

// Serialise storage read-modify-write cycles so rapid tab events don't race.
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn).catch((e) => console.error('[BrowserSTM]', e)));

async function onVisit(tab) {
  if (!tab || !tab.url) return;
  const { tagged } = await store.recordVisit(tab.url, tab.title);
  setBadge(tab.id, tagged);
}

function setBadge(tabId, tagged) {
  if (tabId == null) return;
  chrome.action.setBadgeText({ tabId, text: tagged ? '●' : '' }).catch(() => {});
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#ef4444' }).catch(() => {});
}

// Navigation within the active tab (including SPA URL changes, e.g. Jira).
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (!tab.active) return;
  if (info.url || info.status === 'complete') serial(() => onVisit(tab));
  else if (info.title) serial(() => store.updateTitle(tab.url, info.title));
});

// Switching to an already-open tab counts as a revisit.
chrome.tabs.onActivated.addListener(({ tabId }) => {
  serial(async () => onVisit(await chrome.tabs.get(tabId)));
});

// Keyboard shortcut: toggle tag on the current page.
chrome.commands.onCommand.addListener((command) => {
  if (command !== 'toggle-tag') return;
  serial(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) return;
    if (await store.isTagged(tab.url)) {
      await store.removeEntry(canonicalize(tab.url).key);
      setBadge(tab.id, false);
    } else if (await store.tagUrl(tab.url, tab.title)) {
      setBadge(tab.id, true);
    }
  });
});

// Keep the badge in sync when the popup tags/untags/clears.
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local' || !changes.entries) return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.url) setBadge(tab.id, await store.isTagged(tab.url));
});
