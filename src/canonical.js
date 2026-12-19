// Turns a raw URL into a stable identity ("key") so that different URLs for
// the same logical page collapse into one entry.
//
//   canonicalize(url) -> { key, url, kind, label? } | null
//
//   key   - identity used for de-duplication (never shown to the user)
//   url   - clean URL to open when the entry is clicked
//   kind  - 'jira' | 'confluence' | 'web'
//   label - short human label (e.g. the Jira issue key), optional
//
// Pure module: no chrome.* APIs, so it can be unit-tested with Node.

const JIRA_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;
const JIRA_KEY_PARAMS = ['selectedIssue', 'issueKey', 'issue'];
const TRACKING_PARAM = /^(utm_.*|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|_ga|_gl|ref_src|igshid)$/i;

export function canonicalize(rawUrl) {
  let u;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;

  const host = u.host.toLowerCase();

  const issue = jiraIssueKey(u, host);
  if (issue) {
    const base = jiraBasePath(u.pathname);
    return {
      key: `jira:${host}:${issue}`,
      url: `${u.protocol}//${host}${base}/browse/${issue}`,
      kind: 'jira',
      label: issue,
    };
  }

  const page = confluencePage(u, host);
  if (page) {
    return {
      key: `confluence:${host}:${page.id}`,
      url: page.url,
      kind: 'confluence',
    };
  }

  return genericPage(u, host);
}

// ---------- Jira ----------

function looksLikeJira(u, host) {
  if (u.pathname.startsWith('/wiki')) return false; // Confluence on atlassian.net
  return (
    host.endsWith('.atlassian.net') ||
    host.includes('jira') ||
    /\/browse\/[A-Z][A-Z0-9_]+-\d+/.test(u.pathname)
  );
}

function jiraIssueKey(u, host) {
  if (!looksLikeJira(u, host)) return null;

  // An issue opened in a modal / side panel over a board, backlog, search, etc.
  // e.g. /jira/software/projects/ABC/boards/1?selectedIssue=ABC-12
  for (const p of JIRA_KEY_PARAMS) {
    const v = u.searchParams.get(p);
    if (v && JIRA_KEY.test(v.toUpperCase())) return v.toUpperCase();
  }

  // Issue key somewhere in the path:
  //   /browse/ABC-12
  //   /jira/software/c/projects/ABC/issues/ABC-12
  //   /jira/servicedesk/projects/HELP/queues/custom/1/HELP-7
  //   /servicedesk/customer/portal/2/HELP-7
  const segments = u.pathname.split('/').filter(Boolean);
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = decodeURIComponent(segments[i]);
    if (JIRA_KEY.test(seg)) return seg;
  }
  return null;
}

// Self-hosted Jira is sometimes served under a context path, e.g. /jira/browse/X-1.
function jiraBasePath(pathname) {
  const i = pathname.indexOf('/browse/');
  return i > 0 ? pathname.slice(0, i) : '';
}

// ---------- Confluence ----------

function confluencePage(u, host) {
  const path = u.pathname;
  const isConfluence = path.startsWith('/wiki/') || host.includes('confluence');
  if (!isConfluence) return null;

  const prefix = path.startsWith('/wiki/') ? '/wiki' : '';
  const origin = `${u.protocol}//${host}`;

  // /wiki/spaces/ENG/pages/123456/Some+Title
  // /wiki/spaces/ENG/pages/edit-v2/123456
  // /wiki/spaces/ENG/pages/123456/Some+Title?focusedCommentId=...
  const m = path.match(/\/spaces\/([^/]+)\/pages\/(?:edit-v2\/|edit\/|resume-draft\/)?(\d+)/);
  if (m) {
    return { id: m[2], url: `${origin}${prefix}/spaces/${m[1]}/pages/${m[2]}` };
  }

  // /pages/viewpage.action?pageId=123456 (Server / Data Center, older links)
  const pageId = u.searchParams.get('pageId');
  if (pageId && /^\d+$/.test(pageId)) {
    return { id: pageId, url: `${origin}${prefix}/pages/viewpage.action?pageId=${pageId}` };
  }

  return null;
}

// ---------- Everything else ----------

function genericPage(u, host) {
  const clean = new URL(u.href);
  clean.host = host;

  for (const k of [...clean.searchParams.keys()]) {
    if (TRACKING_PARAM.test(k)) clean.searchParams.delete(k);
  }

  // Keep hash-based SPA routes (#/foo, #!/foo); drop in-page anchors (#section).
  const keepHash = /^#!?\//.test(clean.hash);
  if (!keepHash) clean.hash = '';

  // Normalise trailing slash (but keep the root "/").
  if (clean.pathname.length > 1) clean.pathname = clean.pathname.replace(/\/+$/, '');

  const openUrl = clean.href;

  // Identity ignores query-param order.
  const keyUrl = new URL(openUrl);
  keyUrl.searchParams.sort();
  const query = keyUrl.searchParams.toString();
  const key = `${keyUrl.protocol}//${host}${keyUrl.pathname}${query ? '?' + query : ''}${keepHash ? clean.hash : ''}`;

  return { key, url: openUrl, kind: 'web' };
}
