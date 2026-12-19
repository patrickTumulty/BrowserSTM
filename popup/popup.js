import { canonicalize } from '../src/canonical.js';
import * as store from '../src/store.js';
import { DAY } from '../src/store.js';

const $ = (id) => document.getElementById(id);

let currentTab = null;
let settings = null;
let rows = []; // { entry, el } currently shown, in order
let selected = 0;

// ---------- heat ----------

// Colour stops from hot to cold, keyed by fraction of the expiry window elapsed.
const STOPS = [
  [0.0, [239, 68, 68]], // red
  [0.07, [249, 115, 22]], // orange   (~1 day at 14-day expiry)
  [0.25, [234, 179, 8]], // amber
  [0.35, [59, 130, 246]], // blue      (short hop so we skip the muddy middle)
  [1.0, [148, 163, 184]], // slate
];

function heatColor(frac) {
  frac = Math.min(Math.max(frac, 0), 1);
  for (let i = 1; i < STOPS.length; i++) {
    const [f1, c1] = STOPS[i];
    const [f0, c0] = STOPS[i - 1];
    if (frac <= f1) {
      const t = (frac - f0) / (f1 - f0);
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * t));
      return `rgb(${c.join(',')})`;
    }
  }
  return `rgb(${STOPS.at(-1)[1].join(',')})`;
}

function ago(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

// ---------- rendering ----------

function faviconUrl(pageUrl) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', pageUrl);
  u.searchParams.set('size', '32');
  return u.href;
}

function hostOf(url) {
  try { return new URL(url).host; } catch { return ''; }
}

function actionButton(label, title, onClick) {
  const b = document.createElement('button');
  b.className = 'icon';
  b.textContent = label;
  b.title = title;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

function itemEl({ url, title, metaText, heat, ageText, actions, onOpen }) {
  const li = document.createElement('li');
  li.className = 'item';
  if (heat) li.style.setProperty('--heat', heat);

  const img = document.createElement('img');
  img.src = faviconUrl(url);
  img.alt = '';

  const text = document.createElement('div');
  text.className = 'text';
  const t = document.createElement('div');
  t.className = 'title';
  t.textContent = title;
  t.title = title;
  const m = document.createElement('div');
  m.className = 'meta';
  m.textContent = metaText;
  text.append(t, m);

  const act = document.createElement('div');
  act.className = 'actions';
  act.append(...actions);

  li.append(img, text);
  if (ageText) {
    const a = document.createElement('span');
    a.className = 'age';
    a.textContent = ageText;
    li.append(a);
  }
  li.append(act);
  li.addEventListener('click', (e) => onOpen(e));
  return li;
}

async function render() {
  settings = await store.getSettings();
  const entries = Object.values(await store.getEntries()).sort((a, b) => b.lastVisited - a.lastVisited);
  const q = $('filter').value.trim().toLowerCase();
  const shown = q
    ? entries.filter((e) => `${e.title} ${e.url} ${e.label || ''}`.toLowerCase().includes(q))
    : entries;

  const expiryMs = settings.expiryDays * DAY;
  const list = $('list');
  list.replaceChildren();
  rows = shown.map((entry) => {
    const frac = (Date.now() - entry.lastVisited) / expiryMs;
    const visits = entry.visitCount === 1 ? '1 visit' : `${entry.visitCount} visits`;
    const el = itemEl({
      url: entry.url,
      title: entry.title,
      metaText: [entry.label, hostOf(entry.url), visits].filter(Boolean).join(' · '),
      heat: heatColor(frac),
      ageText: ago(entry.lastVisited),
      actions: [actionButton('✕', 'Remove from list', () => store.removeEntry(entry.key).then(render))],
      onOpen: (e) => openEntry(entry, e),
    });
    if (frac > 0.6) el.style.opacity = String(1 - (frac - 0.6) * 1.2);
    list.append(el);
    return { entry, el };
  });
  selected = Math.min(selected, Math.max(rows.length - 1, 0));
  highlight();

  $('empty').hidden = entries.length > 0;
  $('count').textContent = entries.length ? `${entries.length} page${entries.length === 1 ? '' : 's'}` : '';
  $('clearBtn').hidden = entries.length === 0;

  await renderSuggestions(q);
  await renderTagButton();
}

async function renderSuggestions(q) {
  let sugg = await store.getSuggestions();
  if (q) sugg = sugg.filter((s) => `${s.title} ${s.url}`.toLowerCase().includes(q));
  const ul = $('suggestions');
  ul.replaceChildren(
    ...sugg.slice(0, 5).map((s) =>
      itemEl({
        url: s.url,
        title: s.title || s.label || s.url,
        metaText: [s.label, hostOf(s.url), `${s.visits.length} visits in ${settings.suggestWindowDays}d`]
          .filter(Boolean)
          .join(' · '),
        actions: [
          actionButton('＋', 'Add to list', () => store.acceptSuggestion(s.key).then(render)),
          actionButton('✕', "Don't suggest this", () => store.dismissSuggestion(s.key).then(render)),
        ],
        onOpen: (e) => openEntry(s, e),
      })
    )
  );
  $('suggestBox').hidden = sugg.length === 0;
}

async function renderTagButton() {
  const btn = $('tagBtn');
  const c = currentTab?.url && canonicalize(currentTab.url);
  if (!c) {
    btn.disabled = true;
    btn.textContent = 'Tag this page';
    btn.classList.remove('tagged');
    return;
  }
  const tagged = await store.isTagged(currentTab.url);
  btn.disabled = false;
  btn.textContent = tagged ? '✓ Tagged' : 'Tag this page';
  btn.title = tagged ? 'Click to remove this page from the list' : 'Add this page to your short-term memory';
  btn.classList.toggle('tagged', tagged);
  btn.onclick = async () => {
    if (tagged) await store.removeEntry(c.key);
    else await store.tagUrl(currentTab.url, currentTab.title);
    render();
  };
}

function highlight() {
  rows.forEach((r, i) => r.el.classList.toggle('selected', i === selected));
  rows[selected]?.el.scrollIntoView({ block: 'nearest' });
}

// ---------- opening ----------

/** Focus an existing tab showing this page if there is one; otherwise open it. */
async function openEntry(entry, evt) {
  const background = evt && (evt.ctrlKey || evt.metaKey || evt.button === 1);
  if (!background) {
    const tabs = await chrome.tabs.query({});
    const match = tabs.find((t) => t.url && canonicalize(t.url)?.key === entry.key);
    if (match) {
      await chrome.tabs.update(match.id, { active: true });
      await chrome.windows.update(match.windowId, { focused: true });
      window.close();
      return;
    }
  }
  await chrome.tabs.create({ url: entry.url, active: !background });
  if (!background) window.close();
}

// ---------- settings ----------

async function initSettings() {
  const s = await store.getSettings();
  $('expiryDays').value = s.expiryDays;
  $('autoSuggest').checked = s.autoSuggest;
  $('suggestThreshold').value = s.suggestThreshold;
  $('suggestWindowDays').value = s.suggestWindowDays;

  const num = (id, min, max) => {
    const v = parseInt($(id).value, 10);
    return Number.isFinite(v) ? Math.min(Math.max(v, min), max) : undefined;
  };
  const save = async () => {
    const patch = {
      expiryDays: num('expiryDays', 1, 365),
      autoSuggest: $('autoSuggest').checked,
      suggestThreshold: num('suggestThreshold', 2, 50),
      suggestWindowDays: num('suggestWindowDays', 1, 30),
    };
    Object.keys(patch).forEach((k) => patch[k] === undefined && delete patch[k]);
    await store.saveSettings(patch);
    render();
  };
  for (const id of ['expiryDays', 'autoSuggest', 'suggestThreshold', 'suggestWindowDays']) {
    $(id).addEventListener('change', save);
  }
  $('settingsBtn').addEventListener('click', () => ($('settings').hidden = !$('settings').hidden));
}

// ---------- wiring ----------

$('filter').addEventListener('input', () => {
  selected = 0;
  render();
});

$('filter').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (!rows.length) return;
    selected = (selected + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
    highlight();
  } else if (e.key === 'Enter' && rows[selected]) {
    openEntry(rows[selected].entry, e);
  } else if (e.key === 'Delete' && e.shiftKey && rows[selected]) {
    store.removeEntry(rows[selected].entry.key).then(render);
  }
});

$('clearBtn').addEventListener('click', async () => {
  if (confirm('Clear every page from BrowserSTM?')) {
    await store.clearAll();
    render();
  }
});

(async () => {
  [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await initSettings();
  await render();
  $('filter').focus();
})();
