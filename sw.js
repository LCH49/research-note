// 서비스 워커
// - 앱 껍데기(HTML·CSS·JS·아이콘): 저장본으로 바로 열고, 뒤에서 새 버전을 받아 다음 실행에 반영 (stale-while-revalidate)
// - 리서치 데이터(data/*.json): 항상 네트워크 먼저(새 리포트 누락 방지), 실패하면 한 번 받아 둔 사본으로 (오프라인 열람)
const CACHE = "rn-cache-v2";
const SHELL = ["./", "index.html", "app.css", "app.js", "manifest.json", "icon.svg", "icon-180.png", "icon-192.png", "icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const isData = url.pathname.includes("/data/");

  if (isData) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        throw err;
      }
    })());
    return;
  }

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    const update = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(update); return hit; }
    const res = await update;
    if (res) return res;
    return (await cache.match("index.html")) || Response.error();
  })());
});
