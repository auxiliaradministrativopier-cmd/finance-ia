// Gestão Financeira: service worker. Permite instalar o app e abrir a tela mesmo sem internet.
// Arquivos do próprio site: busca na internet primeiro e guarda uma cópia; sem conexão, usa a última cópia.
// Os dados (planilha) não passam por aqui e nunca ficam guardados no aparelho.
const CACHE = 'financas-v11';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    try {
      const resp = await fetch(r);
      if (resp.ok && resp.type === 'basic') { const c = await caches.open(CACHE); c.put(r, resp.clone()).catch(() => {}); }
      return resp;
    } catch (err) {
      const salvo = await caches.match(r) || (r.mode === 'navigate' ? await caches.match('./') : null);
      if (salvo) return salvo;
      throw err;
    }
  })());
});
