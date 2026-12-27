// オフライン用。電波があればいつも最新を取り、なければ(または遅ければ)保存したものを返す。
// 最新を先に見るので、index.html を差し替えたときに版の番号を上げる必要はない。
// ファイルを増やしたら FILES に足すこと。
const FILES = [
  './index.html', './manifest.json',
  './auth/boot.js', './auth/gate.js', './auth/gate.css', './auth/cloud.js', './auth/config.js', './vendor/firebase.mjs',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png', './favicon.ico',
];
const SCOPE = self.registration.scope;
// 同じサイト(github.io)のほかのアプリと混ざらないように、場所を名前に入れる
const CACHE = `offline:${new URL(SCOPE).pathname}`;
const SLOW_MS = 4000;
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

const fresh = (url) => fetch(new Request(url, { cache: 'no-cache' }));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/** 同じサイトのほかのアプリが、更新のときにこのアプリの保存分まで消すことがある。足りないものを入れ直す */
async function refill() {
  const cache = await caches.open(CACHE);
  await Promise.all(FILES.map(async (f) => {
    if (await cache.match(f)) return;
    const res = await fresh(new URL(f, SCOPE));
    if (res.ok) await cache.put(f, res);
  }));
}

/** Google Fonts。一度使った文字の形は保存したものを使う(オフラインでも同じ書体になる) */
async function font(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok || res.type === 'opaque') await cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method === 'GET' && FONT_HOSTS.includes(url.hostname)) { event.respondWith(font(request)); return; }
  if (request.method !== 'GET' || !url.href.startsWith(SCOPE)) return;
  const path = url.origin + url.pathname;
  const key = path === SCOPE ? new URL('index.html', SCOPE).href : path;
  if (!FILES.some((f) => new URL(f, SCOPE).href === key)) return;

  const network = fresh(key).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(key, res.clone());
    return res;
  });
  event.waitUntil(network.catch(() => {}));
  if (request.mode === 'navigate') event.waitUntil(network.then(refill).catch(() => {}));

  event.respondWith((async () => {
    const slow = new Promise((resolve) => { setTimeout(resolve, SLOW_MS); });
    const res = await Promise.race([network.catch(() => null), slow]);
    if (res?.ok) return res;
    return (await (await caches.open(CACHE)).match(key)) || network;
  })());
});
