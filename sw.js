/* Endócrino Fácil: guarda o app no aparelho para abrir sem internet.
   A lista de exames é guardada pela página (localStorage) a cada atualização; as condutas vêm com o app. */
const PREFIXO = 'ef-';
const VERSAO = PREFIXO + '601c4363';
const FONTES = PREFIXO + 'fontes';
const CASCA = ['./', 'index.html', 'manifest.webmanifest', 'texto.txt', 'condutas.json',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(CASCA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIXO) && k !== VERSAO && k !== FONTES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function comTempo(p, ms) {
  return new Promise((ok, nok) => {
    const t = setTimeout(() => nok(new Error('tempo')), ms);
    p.then(r => { clearTimeout(t); ok(r); }, e => { clearTimeout(t); nok(e); });
  });
}
const ehPagina = (resp, u) => resp && resp.ok &&
  (resp.headers.get('content-type') || '').includes('text/html') &&
  (u.pathname.endsWith('/') || u.pathname.endsWith('/index.html'));

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);

  // Abrir o app: tenta a rede (versão nova); se demorar ou estiver sem internet, usa a cópia guardada.
  if (r.mode === 'navigate' && u.origin === location.origin) {
    const rede = fetch(r.url, { cache: 'no-cache', credentials: 'same-origin' });
    e.waitUntil(rede.then(resp => {
      if (ehPagina(resp, u)) { const cp = resp.clone(); return caches.open(VERSAO).then(c => c.put('index.html', cp)); }
    }).catch(() => {}));
    e.respondWith(comTempo(rede, 4000).catch(async () => {
      const c = await caches.open(VERSAO);
      return (await c.match('index.html')) || (await c.match('./')) || rede;
    }));
    return;
  }

  // condutas.json: tenta a rede primeiro (conteúdo novo logo após publicar); sem internet, a cópia guardada.
  if (u.origin === location.origin && u.pathname.endsWith('/condutas.json')) {
    const rede = fetch(r, { cache: 'no-cache' });
    e.waitUntil(rede.then(resp => {
      if (resp && resp.ok) { const cp = resp.clone(); return caches.open(VERSAO).then(c => c.put('condutas.json', cp)); }
    }).catch(() => {}));
    e.respondWith(comTempo(rede, 4000).catch(async () => {
      const c = await caches.open(VERSAO);
      return (await c.match('condutas.json')) || rede;
    }));
    return;
  }

  // Demais arquivos do próprio app: responde com a cópia guardada e atualiza em segundo plano.
  if (u.origin === location.origin) {
    const rede = fetch(r);
    e.waitUntil(rede.then(resp => {
      if (resp && resp.ok) { const cp = resp.clone(); return caches.open(VERSAO).then(c => c.put(r, cp)); }
    }).catch(() => {}));
    e.respondWith(caches.open(VERSAO)
      .then(c => c.match(r, { ignoreSearch: true }))
      .then(hit => hit || rede));
    return;
  }

  // Fontes do Google: guarda na primeira vez.
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTES).then(async c => {
      const hit = await c.match(r);
      if (hit) return hit;
      const resp = await fetch(r);
      if (resp && (resp.ok || resp.type === 'opaque')) c.put(r, resp.clone());
      return resp;
    }));
  }
  // Demais endereços (inclusive a lista no Google): segue direto, sem passar pelo cache.
});
