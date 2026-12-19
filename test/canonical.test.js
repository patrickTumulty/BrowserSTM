import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalize } from '../src/canonical.js';

const key = (u) => canonicalize(u)?.key;

test('Jira Cloud: many URLs for one issue collapse to one key', () => {
  const urls = [
    'https://acme.atlassian.net/browse/PROJ-123',
    'https://acme.atlassian.net/browse/PROJ-123?focusedCommentId=10001',
    'https://acme.atlassian.net/jira/software/projects/PROJ/boards/7?selectedIssue=PROJ-123',
    'https://acme.atlassian.net/jira/software/c/projects/PROJ/issues/PROJ-123?jql=foo',
    'https://acme.atlassian.net/jira/software/projects/PROJ/boards/7/backlog?selectedIssue=PROJ-123',
    'https://ACME.atlassian.net/browse/PROJ-123#comment',
  ];
  const keys = new Set(urls.map(key));
  assert.equal(keys.size, 1);
  const c = canonicalize(urls[2]);
  assert.equal(c.kind, 'jira');
  assert.equal(c.label, 'PROJ-123');
  assert.equal(c.url, 'https://acme.atlassian.net/browse/PROJ-123');
});

test('Jira: different issues stay different', () => {
  assert.notEqual(
    key('https://acme.atlassian.net/browse/PROJ-1'),
    key('https://acme.atlassian.net/browse/PROJ-12')
  );
});

test('Jira Server under a context path', () => {
  const c = canonicalize('https://jira.example.com/jira/browse/OPS-9?filter=1');
  assert.equal(c.url, 'https://jira.example.com/jira/browse/OPS-9');
  assert.equal(c.key, key('https://jira.example.com/secure/RapidBoard.jspa?rapidView=3&selectedIssue=OPS-9'));
});

test('Jira Service Management portal', () => {
  assert.equal(
    key('https://acme.atlassian.net/servicedesk/customer/portal/2/HELP-7'),
    key('https://acme.atlassian.net/browse/HELP-7')
  );
});

test('a board with no selected issue is not an issue', () => {
  assert.equal(canonicalize('https://acme.atlassian.net/jira/software/projects/PROJ/boards/7').kind, 'web');
});

test('issue-like text on non-Jira sites is not treated as Jira', () => {
  assert.equal(canonicalize('https://github.com/org/repo/issues/ABC-123').kind, 'web');
});

test('Confluence Cloud: view / edit / comment URLs collapse', () => {
  const urls = [
    'https://acme.atlassian.net/wiki/spaces/ENG/pages/123456/Design+Doc',
    'https://acme.atlassian.net/wiki/spaces/ENG/pages/123456/Design+Doc+Renamed',
    'https://acme.atlassian.net/wiki/spaces/ENG/pages/edit-v2/123456',
    'https://acme.atlassian.net/wiki/spaces/ENG/pages/123456/Design+Doc?focusedCommentId=99',
    'https://acme.atlassian.net/wiki/pages/viewpage.action?pageId=123456',
  ];
  assert.equal(new Set(urls.map(key)).size, 1);
  assert.equal(canonicalize(urls[2]).url, 'https://acme.atlassian.net/wiki/spaces/ENG/pages/123456');
});

test('Confluence Server pageId links', () => {
  const c = canonicalize('https://confluence.example.com/pages/viewpage.action?pageId=42&src=x');
  assert.equal(c.kind, 'confluence');
  assert.equal(c.url, 'https://confluence.example.com/pages/viewpage.action?pageId=42');
});

test('generic: tracking params, anchors, trailing slash, param order', () => {
  assert.equal(
    key('https://example.com/a/b/?x=1&y=2&utm_source=news#section'),
    key('https://example.com/a/b?y=2&x=1')
  );
  assert.equal(
    canonicalize('https://example.com/a/?utm_medium=x&q=1').url,
    'https://example.com/a?q=1'
  );
});

test('generic: SPA hash routes are kept, distinct', () => {
  assert.notEqual(key('https://app.example.com/#/projects/1'), key('https://app.example.com/#/projects/2'));
});

test('generic: meaningful query params are kept', () => {
  assert.notEqual(key('https://example.com/item?id=1'), key('https://example.com/item?id=2'));
});

test('non-web URLs are ignored', () => {
  assert.equal(canonicalize('chrome://extensions'), null);
  assert.equal(canonicalize('file:///tmp/x.html'), null);
  assert.equal(canonicalize('not a url'), null);
});
