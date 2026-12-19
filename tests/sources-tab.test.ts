import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SourcesTab } from '../src/components/SourcesTab';

function renderSourcesTab() {
  const noop = async () => {};
  const respond = async () => '';
  return renderToStaticMarkup(createElement(SourcesTab, {
    sources: [],
    mediaEvents: [],
    oauthConfig: { whoopOAuthEnabled: false, ouraOAuthEnabled: false, appUrl: 'https://lab.example.com' },
    onConnectOuraToken: respond,
    onStartOuraOAuth: noop,
    onSyncOura: respond,
    onConnectWhoopToken: respond,
    onStartWhoopOAuth: noop,
    onSyncWhoop: respond,
    onImportWhoopCsv: respond,
    onImportCpapFile: respond,
    onConnectMyAir: respond,
    onSyncMyAir: respond,
    onDisconnect: noop,
    onSendTestCameraEvent: respond,
    onExportData: respond,
    onDeleteAccount: noop,
  }));
}

test('Sources disclosure identifies Lab of One', () => {
  const markup = renderSourcesTab();
  assert.match(markup, /AI Coach disclosure:[^<]*Lab of One\s+is for personal tracking only/);
  assert.doesNotMatch(markup, /Health\s+Lab/);
});

test('Workspace Camera Feeds and its test action render only outside production', (t) => {
  const original = process.env.NODE_ENV;
  t.after(() => {
    if (original === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV');
    else Object.assign(process.env, { NODE_ENV: original });
  });

  Object.assign(process.env, { NODE_ENV: 'production' });
  assert.doesNotMatch(renderSourcesTab(), /Workspace Camera Feeds|Send Test Camera Event/);

  Object.assign(process.env, { NODE_ENV: 'development' });
  const markup = renderSourcesTab();
  assert.match(markup, /Workspace Camera Feeds/);
  assert.match(markup, /Send Test Camera Event/);
});
