/* Google AdSense integration: npx tsx tests/adsense.ts */
import assert from 'assert';
import os from 'os';
import path from 'path';
import fs from 'fs';

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acx-ads-'));
  process.chdir(dir);
  process.env.ACAD_STORAGE = 'file';
  delete process.env.DB_HOST;
  delete process.env.NEXT_PUBLIC_GOOGLE_ADSENSE_ID; delete process.env.GOOGLE_ADSENSE_ID;
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const A = await import('../lib/adsense');
  const PUB = 'ca-pub-1234567890123456'; // test value only

  // IDs
  assert(A.isPublisherId(PUB));
  assert(!A.isPublisherId('ca-pub-123'), 'short id');
  assert(!A.isPublisherId('pub-1234567890123456'));
  assert.equal(A.cleanPublisherId(' pub-1234567890123456 '), PUB);
  assert.equal(A.cleanPublisherId('nonsense'), '');
  assert(A.isSlotId('1234567890') && !A.isSlotId('abc') && !A.isSlotId('12'));
  assert.equal(A.adsTxtLine(PUB), 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0');

  // Page rules
  const ok = ['/blog', '/blog/', '/blog/how-to-clear-ugc-net', '/jobs', '/jobs/abc', '/events', '/events/ev1', '/conferences'];
  const never = ['/', '/login', '/register', '/candidate/ai-resume', '/candidate/ai-tools/cover-letter', '/institute/ats', '/admin', '/premium', '/invoice/x', '/events/post', '/tools/co-helper', '/tools', '/account', '/salary-calculator', '/blog/a/b', '/api/ai'];
  for (const p of ok) assert(A.pageGroupOf(p), `${p} should be eligible`);
  for (const p of never) assert.equal(A.pageGroupOf(p), null, `${p} must never show ads`);

  // Off by default, and off without a real ID even if "enabled"
  assert.equal(A.clientConfig(A.DEFAULT_ADS_SETTINGS).active, false);
  assert.equal(A.clientConfig({ ...A.DEFAULT_ADS_SETTINGS, enabled: true, publisherId: 'ca-pub-0' }).active, false);
  const cfg = A.clientConfig({ ...A.DEFAULT_ADS_SETTINGS, enabled: true, publisherId: PUB, slots: { display: '1234567890', inArticle: 'bad' } });
  assert(cfg.active && cfg.client === PUB);
  assert.deepEqual(cfg.pages, ['blog'], 'only the blog by default');
  assert.deepEqual(cfg.slots, { display: '1234567890' }, 'invalid slot ids are dropped');
  assert(A.adsAllowedOn(cfg, '/blog/x') && !A.adsAllowedOn(cfg, '/jobs') && !A.adsAllowedOn(cfg, '/login'));

  // Server settings + ads.txt
  const S = await import('../lib/server/adsense');
  const { GET } = await import('../app/ads.txt/route');
  assert.equal((await GET()).status, 404, 'no ads.txt without a publisher ID');
  assert(!(await S.saveAdsSettings({ enabled: true })).ok, 'cannot switch on without an ID');
  assert(!(await S.saveAdsSettings({ publisherId: 'ca-pub-12' })).ok, 'rejects a made-up ID');
  assert(!(await S.saveAdsSettings({ slots: { display: 'x1' } })).ok, 'rejects a bad slot');
  const r = await S.saveAdsSettings({ publisherId: PUB, slots: { display: '1234567890' }, pages: { jobs: true } });
  assert(r.ok && r.settings.publisherId === PUB && !r.settings.enabled, 'saved, still off');
  const txt = await GET();
  assert.equal(txt.status, 200);
  assert.equal(await txt.text(), 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  assert.equal((await S.adsClientConfig()).active, false, 'ads stay off until switched on');
  assert((await S.saveAdsSettings({ enabled: true })).ok);
  const live = await S.adsClientConfig();
  assert(live.active && live.pages.includes('jobs') && live.pages.includes('blog'));

  // The environment variable wins and cannot be overwritten from the console
  process.env.NEXT_PUBLIC_GOOGLE_ADSENSE_ID = 'ca-pub-6543210987654321';
  const s2 = await S.adsSettings();
  assert(s2.publisherFromEnv && s2.publisherId === 'ca-pub-6543210987654321');
  await S.saveAdsSettings({ publisherId: PUB });
  assert.equal((await S.adsSettings()).publisherId, 'ca-pub-6543210987654321');
  console.log('adsense: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
