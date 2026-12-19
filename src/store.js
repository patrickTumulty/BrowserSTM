// All persistence lives here. Everything is stored locally in
// chrome.storage.local; nothing leaves the browser.
//
// Shape:
//   entries:    { [key]: Entry }       the hot list
//   candidates: { [key]: Candidate }   untagged pages being watched for auto-suggest
//   dismissed:  { [key]: timestamp }   suggestions the user said "no" to
//   settings:   Settings
//
// Entry     = { key, url, title, kind, label?, addedAt, lastVisited, visitCount }
// Candidate = { key, url, title, kind, label?, visits: number[] }

import { canonicalize } from './canonical.js';

export const DAY = 24 * 60 * 60 * 1000;

// Repeated hits on the same page within this gap count as one visit
// (reloads, SPA URL changes, flipping between tabs).
export const VISIT_GAP_MS = 30 * 60 * 1000;

const DISMISS_FOR_MS = 30 * DAY;
const MAX_CANDIDATES = 300;

export const DEFAULT_SETTINGS = {
  expiryDays: 14, // untouched this long -> falls off the list
  autoSuggest: true, // watch untagged pages and suggest frequent ones
  suggestThreshold: 3, // distinct visits ...
  suggestWindowDays: 3, // ... within this many days
};

const get = (k) => chrome.storage.local.get(k).then((r) => r[k]);
const set = (k, v) => chrome.storage.local.set({ [k]: v });

// ---------- settings ----------

export async function getSettings() {
  return { ...DEFAULT_SETTINGS, ...((await get('settings')) || {}) };
}

export async function saveSettings(patch) {
  const s = { ...(await getSettings()), ...patch };
  await set('settings', s);
  return s;
}

// ---------- entries ----------

/** Returns live entries, deleting any that have gone fully cold. */
export async function getEntries() {
  const [entries = {}, settings] = await Promise.all([get('entries'), getSettings()]);
  const cutoff = Date.now() - settings.expiryDays * DAY;
  let changed = false;
  for (const k of Object.keys(entries)) {
    if (entries[k].lastVisited < cutoff) {
      delete entries[k];
      changed = true;
    }
  }
  if (changed) await set('entries', entries);
  return entries;
}

export async function tagUrl(url, title) {
  const c = canonicalize(url);
  if (!c) return null;
  const entries = await getEntries();
  const now = Date.now();
  const existing = entries[c.key];
  entries[c.key] = existing
    ? { ...existing, lastVisited: now }
    : {
        key: c.key,
        url: c.url,
        title: cleanTitle(title) || c.label || c.url,
        kind: c.kind,
        label: c.label,
        addedAt: now,
        lastVisited: now,
        visitCount: 1,
      };
  await set('entries', entries);
  await forgetCandidate(c.key);
  return entries[c.key];
}

export async function removeEntry(key) {
  const entries = await getEntries();
  delete entries[key];
  await set('entries', entries);
}

export async function clearAll() {
  await chrome.storage.local.set({ entries: {}, candidates: {} });
}

/** Called whenever the user lands on / switches to a page. */
export async function recordVisit(url, title) {
  const c = canonicalize(url);
  if (!c) return { tagged: false };

  const entries = await getEntries();
  const e = entries[c.key];
  const now = Date.now();

  if (e) {
    if (now - e.lastVisited > VISIT_GAP_MS) e.visitCount = (e.visitCount || 0) + 1;
    e.lastVisited = now;
    const t = cleanTitle(title);
    if (t) e.title = t;
    await set('entries', entries);
    return { tagged: true };
  }

  await noteCandidateVisit(c, title, now);
  return { tagged: false };
}

/** Title-only update (titles often arrive after the URL in SPAs like Jira). */
export async function updateTitle(url, title) {
  const c = canonicalize(url);
  const t = cleanTitle(title);
  if (!c || !t) return;
  const entries = await getEntries();
  if (entries[c.key] && entries[c.key].title !== t) {
    entries[c.key].title = t;
    await set('entries', entries);
    return;
  }
  const candidates = (await get('candidates')) || {};
  if (candidates[c.key] && candidates[c.key].title !== t) {
    candidates[c.key].title = t;
    await set('candidates', candidates);
  }
}

export async function isTagged(url) {
  const c = canonicalize(url);
  if (!c) return false;
  return Boolean((await getEntries())[c.key]);
}

// ---------- auto-suggest ----------

async function noteCandidateVisit(c, title, now) {
  const settings = await getSettings();
  if (!settings.autoSuggest) return;

  const dismissed = (await get('dismissed')) || {};
  if (dismissed[c.key] && now - dismissed[c.key] < DISMISS_FOR_MS) return;

  const windowStart = now - settings.suggestWindowDays * DAY;
  const candidates = (await get('candidates')) || {};
  const cand = candidates[c.key] || { key: c.key, url: c.url, kind: c.kind, label: c.label, visits: [] };
  cand.visits = cand.visits.filter((t) => t >= windowStart);
  const last = cand.visits[cand.visits.length - 1];
  if (!last || now - last > VISIT_GAP_MS) cand.visits.push(now);
  const t = cleanTitle(title);
  if (t) cand.title = t;
  candidates[c.key] = cand;

  // Prune: drop stale candidates, cap total size.
  for (const k of Object.keys(candidates)) {
    candidates[k].visits = candidates[k].visits.filter((v) => v >= windowStart);
    if (!candidates[k].visits.length) delete candidates[k];
  }
  const keys = Object.keys(candidates);
  if (keys.length > MAX_CANDIDATES) {
    keys
      .sort((a, b) => lastOf(candidates[a]) - lastOf(candidates[b]))
      .slice(0, keys.length - MAX_CANDIDATES)
      .forEach((k) => delete candidates[k]);
  }
  await set('candidates', candidates);
}

export async function getSuggestions() {
  const settings = await getSettings();
  if (!settings.autoSuggest) return [];
  const [candidates = {}, entries] = await Promise.all([get('candidates'), getEntries()]);
  const windowStart = Date.now() - settings.suggestWindowDays * DAY;
  return Object.values(candidates)
    .filter((c) => !entries[c.key])
    .map((c) => ({ ...c, visits: c.visits.filter((t) => t >= windowStart) }))
    .filter((c) => c.visits.length >= settings.suggestThreshold)
    .sort((a, b) => b.visits.length - a.visits.length || lastOf(b) - lastOf(a));
}

export async function acceptSuggestion(key) {
  const candidates = (await get('candidates')) || {};
  const c = candidates[key];
  if (!c) return;
  const entry = await tagUrl(c.url, c.title);
  if (entry) {
    const entries = await getEntries();
    entries[entry.key].visitCount = c.visits.length;
    await set('entries', entries);
  }
}

export async function dismissSuggestion(key) {
  const dismissed = (await get('dismissed')) || {};
  dismissed[key] = Date.now();
  for (const k of Object.keys(dismissed)) {
    if (Date.now() - dismissed[k] > DISMISS_FOR_MS) delete dismissed[k];
  }
  await set('dismissed', dismissed);
  await forgetCandidate(key);
}

async function forgetCandidate(key) {
  const candidates = (await get('candidates')) || {};
  if (candidates[key]) {
    delete candidates[key];
    await set('candidates', candidates);
  }
}

// ---------- helpers ----------

const lastOf = (c) => c.visits[c.visits.length - 1] || 0;

function cleanTitle(title) {
  if (!title) return '';
  const t = title.trim();
  // Tabs briefly report the URL as the title while loading.
  if (/^https?:\/\//.test(t)) return '';
  return t;
}
