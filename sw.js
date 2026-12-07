// Service worker do EJH Obras: app instalável e abertura sem internet.
// Arquivos do app: rede primeiro (sempre a versão publicada mais nova), cache se offline.
// Bibliotecas de CDN (URLs com versão fixa): cache primeiro.
const CACHE = 'ejh-obras-v4';
const SHELL = ['./', './index.html', './manifest.webmanifest', './assets/icons/icon-192.png'];
const CDN = /^(www\.gstatic\.com|cdnjs\.cloudflare\.com|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/;
const TIMEOUT_REDE_MS = 5000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function guardar(req, resp) {
  if (resp && resp.ok && (resp.type === 'basic' || resp.type === 'cors')) {
    const copia = resp.clone();
    caches.open(CACHE).then(c => c.put(req, copia));
  }
  return resp;
}

// Arquivos sem ?v= (a página, o manifesto) sempre conferem com o servidor,
// senão o cache HTTP do GitHub Pages (10 min) devolve a versão antiga.
async function buscar(req) {
  if (new URL(req.url).searchParams.has('v')) return fetch(req);
  if (req.mode !== 'navigate') return fetch(req, { cache: 'no-cache' });
  const r = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });
  if (!r.redirected) return r;
  return new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: r.headers });
}

async function redePrimeiro(req) {
  const rede = buscar(req).then(r => guardar(req, r));
  rede.catch(() => {});
  const emCache = () => caches.match(req, { ignoreSearch: req.mode === 'navigate' })
    .then(r => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
  // Sinal fraco na obra: após o timeout usa o cache, se houver
  const timeout = new Promise(res => setTimeout(res, TIMEOUT_REDE_MS)).then(emCache);
  try {
    const r = await Promise.race([rede, timeout]);
    if (r) return r;
    return await rede;
  } catch (_) {
    const r = await emCache();
    if (r) return r;
    throw _;
  }
}

async function cachePrimeiro(req) {
  const r = await caches.match(req);
  return r || fetch(req).then(resp => guardar(req, resp));
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.url.startsWith(self.registration.scope)) {
    e.respondWith(redePrimeiro(req));
  } else if (CDN.test(url.hostname)) {
    e.respondWith(cachePrimeiro(req));
  }
});
