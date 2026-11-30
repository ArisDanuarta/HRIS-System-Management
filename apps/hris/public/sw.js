// PSPK HRIS Progressive Web App Service Worker
const CACHE_NAME = "pspk-hris-cache-v4";

const PRECACHE_ASSETS = [
  "/offline",
  "/favicon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable.png",
  "/icons/apple-touch-icon.png",
  "/images/logo_pspk_horizontal.png",
  "/images/logo_pspk_circle.jpg",
  "/images/logo_pspk_vertikal.jpg",
];

// 1. Install Event: Pra-simpan aset statis kritis dan halaman offline
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
      .catch((err) => {
        console.warn("[PSPK SW] Gagal memuat pra-cache aset:", err);
      }),
  );
});

// 2. Activate Event: Bersihkan cache versi lama saat service worker baru aktif
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
          }),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// 3. Fetch Event: Strategi Network-First untuk Navigasi, Cache-First untuk Aset Statis
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Jangan tangani permintaan pada lingkungan development/localhost, non-GET, panggilan API, dan Server Actions
  const isLocalhost =
    self.location.hostname === "localhost" ||
    self.location.hostname === "127.0.0.1" ||
    self.location.hostname === "::1";

  if (
    isLocalhost ||
    request.method !== "GET" ||
    url.pathname.startsWith("/api/") ||
    request.headers.get("x-action") ||
    request.headers.get("next-action")
  ) {
    return;
  }

  // A. Permintaan Navigasi Rute (Halaman HTML) -> Network-First dengan cache khusus /timesheet & fallback /offline
  if (request.mode === "navigate") {
    const isTimesheetShell = url.pathname === "/timesheet";
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (
            isTimesheetShell &&
            networkResponse &&
            networkResponse.status === 200 &&
            !networkResponse.redirected
          ) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/timesheet", clone));
          }
          return networkResponse;
        })
        .catch(async () => {
          if (isTimesheetShell) {
            const cachedTimesheet = await caches.match("/timesheet");
            if (cachedTimesheet) {
              return cachedTimesheet;
            }
          }
          const cachedOffline = await caches.match("/offline");
          if (cachedOffline) {
            return cachedOffline;
          }
          return new Response(
            "<!DOCTYPE html><html lang='id'><head><meta charset='utf-8'><title>Offline - HRIS PSPK</title></head><body style='font-family:sans-serif;text-align:center;padding:40px;'><h2>Koneksi Terputus</h2><p>HRIS PSPK membutuhkan koneksi internet. Buka kembali saat terhubung ke internet.</p></body></html>",
            {
              headers: { "Content-Type": "text/html; charset=utf-8" },
            },
          );
        }),
    );
    return;
  }

  // B. Aset Statis (CSS, JS Chunks, Gambar, Ikon, Web Fonts) -> Cache-First
  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/_next/image") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".jpg") ||
    url.pathname.endsWith(".jpeg") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".webp") ||
    url.pathname.endsWith(".woff2") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".js");

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const responseClone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, responseClone);
              });
            }
            return networkResponse;
          })
          .catch(() => {
            // Fallback jika fetch gagal saat koneksi terputus
            return caches.match(request);
          });
      }),
    );
    return;
  }

  // C. Permintaan Lainnya -> Network dengan Fallback Cache
  event.respondWith(
    fetch(request).catch(() => caches.match(request)),
  );
});

// 4. Background Sync Event: Beri tahu halaman /timesheet agar mengirim antrean offline
self.addEventListener("sync", (event) => {
  if (event.tag === "pspk-timesheet-sync") {
    event.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: "TIMESHEET_SYNC_REQUEST" });
        }
      }),
    );
  }
});

