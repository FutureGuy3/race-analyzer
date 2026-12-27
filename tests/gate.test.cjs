// ログインの自動テスト。node tests/gate.test.cjs(Playwright が要る)
// Firebase の SDK は本物を動かし、Google・Firebase のサーバーの応答だけを偽物にする。
// 引数に元の html を渡すと、保存データが同じかも比べる:node tests/gate.test.cjs 元の.html
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const BASELINE = process.argv[2];
const TYPES = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', ico: 'image/x-icon' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (o) => `${b64({ alg: 'none' })}.${b64(o)}.x`;

const server = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  let file = path.join(ROOT, p.replace(/^\/race-analyzer\//, '') || 'index.html');
  if (p === '/baseline/') file = BASELINE;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file).slice(1)] || 'text/plain' }).end(fs.readFileSync(file));
});

async function open(browser, mock) {
  const context = await browser.newContext({ viewport: { width: 1024, height: 768 }, acceptDownloads: true });
  const email = 'swimmer@example.com';
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  await context.route(/^https:/, async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    if (mock.offline) return route.abort('internetdisconnected');
    if (url.hostname === 'fonts.googleapis.com') return route.fulfill({ contentType: 'text/css', body: ':root{--font-test:ok}' });
    if (url.hostname === 'accounts.google.com') {
      const q = url.searchParams;
      mock.redirectUri = q.get('redirect_uri');
      const hash = mock.cancel ? new URLSearchParams({ error: 'access_denied', state: q.get('state') })
        : new URLSearchParams({ state: mock.badState ? 'bad' : q.get('state'), id_token: jwt({ sub: 'g1', email, nonce: q.get('nonce') }) });
      return route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${mock.redirectUri}#${hash}`)})</script>` });
    }
    const now = Math.floor(Date.now() / 1000);
    const idToken = jwt({ sub: 'u1', user_id: 'u1', email, iat: now, exp: now + 3600, firebase: { sign_in_provider: 'google.com' } });
    if (url.pathname.includes('signInWithIdp')) return json(route, { localId: 'u1', email, emailVerified: true, idToken, refreshToken: 'r', expiresIn: '3600', providerId: 'google.com' });
    if (url.pathname.includes('accounts:lookup')) return json(route, { users: [{ localId: 'u1', email, emailVerified: true, providerUserInfo: [{ providerId: 'google.com', email, rawId: 'g1' }] }] });
    if (url.hostname === 'firestore.googleapis.com') {
      if (mock.firestoreDown) return route.abort('failed');
      const name = JSON.parse(route.request().postData()).documents[0];
      mock.asked = decodeURIComponent(name);
      const at = new Date().toISOString();
      return json(route, mock.admin === undefined ? [{ missing: name, readTime: at }]
        : [{ found: { name, fields: { admin: { booleanValue: mock.admin } }, createTime: at, updateTime: at }, readTime: at }]);
    }
    console.log('unexpected', url.href);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => { throw e; });
  return { context, page };
}
const gate = (page, text) => page.locator('#authGate', { hasText: text }).waitFor({ timeout: 10000 });
const opened = (page) => page.locator('#stagewrap').waitFor({ timeout: 10000 });
const isHidden = (page) => page.evaluate(() => getComputedStyle(document.body).display === 'none');
const login = (page) => page.getByRole('button', { name: 'Google でログイン' }).click();

async function exported(page) {
  // 時刻を固定し、作業中データを仮に入れて、「分析データを保存」と「結果をコピー」の中身を取り出す
  await page.addInitScript(() => {
    const at = Date.parse('2026-01-02T03:04:05Z');
    Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } }; // eslint-disable-line
    delete window.showSaveFilePicker;
    const rows = [[10, 6.0], [15, 8.8], [20, 11.7], [25, 14.6]];
    localStorage.setItem('race-analyzer-v2', JSON.stringify({ race: { pool: 25, dist: 25, rt: 0.68, final: 14.6, splits: { 25: 14.6 }, rdate: '2026-01-02', meet: 'テスト大会', swimmer: 'テスト', stroke: '自由形' },
      sources: [{ name: 'カメラ1', fps: 59.94, calib: [[100, 900], [1800, 900], [300, 300], [1600, 300]], nearX: 0, farX: 25, laneW: 2.5, offset: 0, syncDesc: 'テスト', calibType: 'rope' }],
      points: rows.flatMap(([d, t]) => [-0.4, 0, 0.4].map((k) => ({ src: 0, frame: Math.round((t + k) * 59.94), uv: [100 + (d + k * 1.7) * 60, 600], lap: 1 }))) }));
  });
  await page.reload(); await opened(page);
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#saveBtn').click()]);
  return { name: d.suggestedFilename(), json: fs.readFileSync(await d.path(), 'utf8'), results: await page.locator('#results').innerText() };
}

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://localhost:${server.address().port}`;
  const APP = `${origin}/race-analyzer/`;
  const browser = await chromium.launch();
  const test = async (name, mock, fn) => { const o = await open(browser, mock); await fn(o.page, mock, o.context); await o.context.close(); console.log('ok  ', name); };
  try {
    await test('管理者は使える。戻り先は登録する URL と同じ。許可の一覧だけを読む', { admin: true }, async (page, mock) => {
      await page.goto(APP); await gate(page, '許可された Google アカウント'); assert(await isHidden(page));
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/login.png` });
      await login(page); await opened(page);
      assert.equal(mock.redirectUri, APP); assert.match(mock.asked, /documents\/allowlist\/swimmer@example\.com$/);
      assert.equal(page.url(), APP); assert(await page.evaluate(() => new Promise((r) => setTimeout(() => r(document.getElementById('cv').width > 300 && document.getElementById('chart').width > 300), 300)))); assert.equal(await page.locator('#authGate').count(), 0);
      if (process.env.SHOT) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.SHOT}/app.png`, fullPage: true }); }
    });
    await test('2回目以降はオフラインで開く(ほかのアプリに保存分を消されても、次の起動で戻る)', { admin: true }, async (page, mock, context) => {
      await page.goto(`${APP}index.html`); await login(page); await opened(page);
      await page.evaluate(() => navigator.serviceWorker.ready); await page.reload(); await opened(page);
      const count = () => page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).length))).reduce((a, b) => a + b, 0));
      const full = await count(); assert(full >= 12);
      await page.evaluate(async () => { for (const k of await caches.keys()) await caches.delete(k); });
      await page.reload(); await opened(page); await page.waitForTimeout(1000); assert.equal(await count(), full);
      mock.offline = true; await context.setOffline(true);
      for (const u of [APP, `${APP}index.html`]) { await page.goto(u); await opened(page); await page.waitForTimeout(1500); assert(!(await isHidden(page)));
        assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-test')), 'ok'); }
    });
    await test('許可の一覧にない人は使えない。ログアウトできる', {}, async (page) => {
      await page.goto(APP); await login(page); await gate(page, '利用が許可されていません'); assert(await isHidden(page));
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/blocked.png` });
      await page.reload(); await gate(page, '利用が許可されていません');
      await page.getByRole('button', { name: 'ログアウト' }).click(); await gate(page, '許可された Google アカウント');
      await page.reload(); await gate(page, '許可された Google アカウント');
    });
    await test('一覧にあっても admin でない人は使えない', { admin: false }, async (page) => {
      await page.goto(APP); await login(page); await gate(page, '利用が許可されていません'); assert(await isHidden(page));
    });
    await test('許可を外されたら、次に電波のあるときに閉じる', { admin: true }, async (page, mock) => {
      await page.goto(APP); await login(page); await opened(page);
      mock.admin = false; await page.reload(); await gate(page, '利用が許可されていません');
      mock.offline = true; await page.reload(); await gate(page, '確認できませんでした'); assert(await isHidden(page));
    });
    await test('初回に確認できなければ開かない。確認できれば開く', { admin: true, firestoreDown: true }, async (page, mock) => {
      await page.goto(APP); await login(page); await gate(page, '確認できませんでした'); assert(await isHidden(page));
      mock.firestoreDown = false; await page.getByRole('button', { name: 'もう一度確かめる' }).click(); await opened(page);
    });
    await test('アプリの中からログアウトできる。取り消しと偽の戻りでは開かない', { admin: true }, async (page, mock) => {
      page.on('dialog', (d) => d.accept());
      await page.goto(APP); mock.cancel = true; await login(page); await gate(page, '許可された Google アカウント');
      mock.cancel = false; mock.badState = true; await login(page); await gate(page, 'もう一度ログイン'); assert(await isHidden(page));
      mock.badState = false; await login(page); await opened(page);
      await page.locator('#authLogout').click(); await gate(page, '許可された Google アカウント');
      await page.reload(); await gate(page, '許可された Google アカウント');
    });
    await test('Velocity Quest のログインの保存と混ざらない', { admin: true }, async (page) => {
      await page.goto(APP); await login(page); await opened(page);
      const keys = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('firebaseLocalStorageDb'); r.onsuccess = () => { const q = r.result.transaction('firebaseLocalStorage').objectStore('firebaseLocalStorage').getAllKeys(); q.onsuccess = () => res(q.result); }; }));
      assert(keys.some((k) => k.endsWith(':dive-tools'))); assert(!keys.some((k) => k.includes('[DEFAULT]')));
    });
    if (BASELINE) await test('保存データと結果の表示は元の版と1文字も違わない', { admin: true }, async (page) => {
      await page.goto(`${origin}/baseline/`); const before = await exported(page);
      await page.goto(APP); await login(page); await opened(page); const after = await exported(page);
      const o = JSON.parse(after.json); assert(o.data.points.length === 12 && o.results.rows.length > 0);
      console.log('     ', after.name, after.json.length, '文字、結果', o.results.rows.length, '行');
      assert.deepEqual(after, before);
    });
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
