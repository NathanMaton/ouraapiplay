import test from 'node:test';
import assert from 'node:assert/strict';
import { getDashboardTab, setDashboardTab } from '../src/lib/dashboard-tab';

test('selected dashboard tabs survive a URL round-trip', () => {
  const url = new URL('https://example.com/');
  for (const tab of ['chat', 'experiments', 'sources', 'overview'] as const) {
    setDashboardTab(url, tab);
    assert.equal(getDashboardTab(new URL(url.toString())), tab);
  }
  assert.equal(url.search, '');
});

test('dashboard tab changes preserve unrelated URL details and invalid tabs fall back to overview', () => {
  const url = new URL('https://example.com/?tab=unknown&foo=bar#anchor');
  assert.equal(getDashboardTab(url), 'overview');
  setDashboardTab(url, 'sources');
  assert.equal(url.toString(), 'https://example.com/?tab=sources&foo=bar#anchor');
});
