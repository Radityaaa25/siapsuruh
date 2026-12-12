const CACHE = "siapsuruh-v4";
const SHELL = ["/manifest.webmanifest", "/icon.svg", "/icon-maskable.svg"];

// Hanya aset statis yang boleh masuk cache. Halaman HTML dan /api/* selalu
// diambil dari jaringan supaya data pengguna tidak pernah basi atau bocor antar sesi.
const STATIC_ASSET =
  /^\/(?:_next\/static|_next\/image|icon|icon-maskable|manifest\.webmanifest|.*\.(?:css|js|woff2?|svg|png|jpg|jpeg|gif|webp|ico))$/;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Jangan pernah cache rute dinamis: /api/* dan navigasi halaman HTML.
  if (!STATIC_ASSET.test(url.pathname) || url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === "basic") {
          const copy = response.clone();
          caches
            .open(CACHE)
            .then((cache) => cache.put(request, copy))
            .catch(() => undefined);
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached ?? Response.error())),
  );
});
