// عامل خدمة بسيط: يخزّن واجهة التطبيق للعمل بسرعة، ولا يخزّن بيانات الذكريات.
const CACHE = "zikra-v1";
const SHELL = ["/", "/index.html", "/styles.css", "/app.js", "/renderer.js", "/recorder.js", "/icon.svg", "/manifest.webmanifest", "/vendor/fix-webm-duration.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  // الشبكة أولاً ثم النسخة المخزّنة
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request)),
  );
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow("/"));
});
