import test from 'node:test';
import assert from 'node:assert/strict';
import sitemap from '../src/app/sitemap';
import robots from '../src/app/robots';
import { buildStructuredData } from '../src/components/SeoLandingPage';
import { config as cpapConfig } from '../src/app/cpap-whoop-oura-dashboard/page';
import { config as sleephqConfig } from '../src/app/sleephq-alternative/page';
import { config as guavaConfig } from '../src/app/guava-alternative/page';
import { config as gyroscopeConfig } from '../src/app/gyroscope-alternative/page';

test('sitemap and robots expose the 4 SEO landing pages and disallow /api/ and /report/', () => {
  const entries = sitemap();
  const urls = entries.map((e) => e.url);
  assert.ok(urls.some((u) => u.endsWith('/cpap-whoop-oura-dashboard')));
  assert.ok(urls.some((u) => u.endsWith('/sleephq-alternative')));
  assert.ok(urls.some((u) => u.endsWith('/guava-alternative')));
  assert.ok(urls.some((u) => u.endsWith('/gyroscope-alternative')));

  const r = robots();
  const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
  const disallowed = Array.isArray(rule.disallow) ? rule.disallow : [rule.disallow];
  assert.ok(disallowed.includes('/api/'));
  assert.ok(disallowed.includes('/report/'));
});

test('all 4 SEO landing pages have valid SoftwareApplication + FAQPage JSON-LD without fake ratings', () => {
  for (const cfg of [cpapConfig, sleephqConfig, guavaConfig, gyroscopeConfig]) {
    assert.ok(cfg.title.length <= 70, `Title too long for ${cfg.slug}`);
    assert.ok(cfg.description.length <= 165, `Description too long for ${cfg.slug}`);
    assert.ok(cfg.faqs.length >= 3, `Expected >= 3 FAQs for ${cfg.slug}`);

    const { softwareApp, faqPage } = buildStructuredData(cfg);
    assert.equal(softwareApp['@type'], 'SoftwareApplication');
    assert.equal(softwareApp.name, 'Lab of One');
    assert.equal(softwareApp.applicationCategory, 'HealthApplication');
    assert.equal('aggregateRating' in softwareApp, false);
    assert.equal(faqPage['@type'], 'FAQPage');
    assert.equal(faqPage.mainEntity.length, cfg.faqs.length);
  }
});
