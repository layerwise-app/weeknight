// Lets the app open without a signal. Pages come from the network first, with
// the last copy as the fallback. Built files and photos never change, so they
// come from the cache. Nothing from /api or server functions is ever kept.
const CACHE = 'weeknight-1';
const SHELL = ['/', '/list', '/recipes', '/kitchen', '/cook'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.all(SHELL.map((p) => fetch(p, { credentials: 'omit' }).then((r) => (r.ok ? c.put(p, r) : undefined)).catch(() => undefined))))
      .then(() => self.skipWaiting())
  );
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// A page never opened before: start at home, which then goes on to it.
const detour = async (url) => {
  const go = JSON.stringify(url.pathname + url.search).replaceAll('<', '\\u003c');
  return new Response(`<!doctype html><meta charset=utf-8><title>1 moment</title><script>sessionStorage.setItem('weeknight:go',${JSON.stringify(go).replaceAll('<', '\\u003c')});location.replace('/')</script>`, { headers: { 'content-type': 'text/html; charset=utf-8' } });
};

const keep = async (key, response) => {
  if (response.ok && response.type === 'basic') {
    const copy = response.clone();
    const c = await caches.open(CACHE);
    await c.put(key, copy);
  }
  return response;
};

// The page lists the code and fonts it loaded before this worker was here.
self.addEventListener('message', (e) => {
  const urls = (e.data?.keep ?? []).filter((u) => new URL(u, location.origin).origin === location.origin);
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(urls.map(async (u) => (await c.match(u)) ?? c.add(u).catch(() => undefined)))));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/_serverFn')) return;
  if (request.mode === 'navigate') {
    // Private addresses aren't written down.
    const plain = /^\/(r|join)\//.test(url.pathname);
    e.respondWith(
      fetch(request)
        .then((r) => {
          if (!plain) e.waitUntil(keep(url.pathname, r.clone()).catch(() => undefined));
          return r;
        })
        .catch(async () => (await caches.match(url.pathname, { ignoreVary: true })) ?? (await detour(url)))
    );
    return;
  }
  if (/^\/(assets|photos)\//.test(url.pathname)) e.respondWith(caches.match(request, { ignoreVary: true }).then((hit) => hit ?? fetch(request).then((r) => keep(request, r))));
});
