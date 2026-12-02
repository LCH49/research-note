// 서비스 워커 (v12)
// - 앱 껍데기(HTML·CSS·JS·아이콘): 저장본으로 바로 열고, 뒤에서 새 버전을 받아 다음 실행에 반영 (stale-while-revalidate)
// - 리서치 데이터(data/*.json): 항상 네트워크 먼저(새 리포트 누락 방지), 실패하면 한 번 받아 둔 사본으로 (오프라인 열람)
// - 네트워크 요청은 브라우저 HTTP 캐시(GitHub Pages 10분)를 건너뛰고 서버에 확인한다 → 파일 버전이 섞이지 않게
// - index.html이 app.js?v=N / app.css?v=N 으로 버전을 지정하므로, 껍데기는 '같은 버전 묶음'으로만 맞춰진다
const CACHE = "rn-cache-v12";
const SHELL = ["./", "index.html", "app.css?v=12", "app.js?v=12", "manifest.json", "icon.svg", "icon-180.png", "icon-192.png", "icon-512.png"];

// 껍데기 저장이 끝까지 성공해야만 새 워커가 설치·활성화된다(실패하면 예전 워커가 그대로 일함)
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// 서버에 직접 확인 (페이지 이동 요청은 옵션을 못 붙여서 같은 주소로 새 요청을 만든다)
const fresh = (req) => fetch(new Request(req.url, { cache: "no-cache", credentials: "same-origin" }));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const isData = url.pathname.includes("/data/");

  if (isData) {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fresh(req);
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
    // 버전 표시(?v=)가 다르면 다른 파일로 취급해야 하므로 검색어를 무시하지 않는다
    const hit = await cache.match(req);
    const update = fresh(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(update); return hit; }
    const res = await update;
    if (res) return res;
    // 오프라인에서 저장본이 없을 때: 페이지 이동만 index.html로, JS·CSS·그림은 실패로 돌려준다
    if (req.mode === "navigate") return (await cache.match("index.html")) || Response.error();
    return Response.error();
  })());
});
