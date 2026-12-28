// PSPK HRIS Progressive Web App Service Worker
const CACHE_NAME = "pspk-hris-cache-v5";
const MAX_STATIC_CACHE_ENTRIES = 80;

const PRECACHE_ASSETS = [
  "/offline",
  "/favicon.png",
  "/icons/icon-192.png",
  "/images/logo_pspk_horizontal.png",
];

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const protectedSet = new Set(
      PRECACHE_ASSETS.map((p) => new URL(p, self.location.origin).href),
    );
    let excess = keys.length - maxEntries;
    for (const req of keys) {
      if (excess <= 0) break;
      if (protectedSet.has(req.url)) continue;
      await cache.delete(req);
      excess--;
    }
  } catch {
    // Abaikan kegagalan pembersihan cache agar tidak mengganggu respons
  }
}

// 1. Install Event: Pra-simpan halaman offline dan aset kritis yang ringan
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

// 3. Fetch Event: Same-origin saja; Network-First untuk navigasi, Cache-First terbatas untuk aset statis
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  const isLocalhost =
    self.location.hostname === "localhost" ||
    self.location.hostname === "127.0.0.1" ||
    self.location.hostname === "::1";

  // Lewati development/localhost, permintaan lintas-origin, non-GET, API, Server Actions, dan file SW/manifest
  if (
    isLocalhost ||
    url.origin !== self.location.origin ||
    request.method !== "GET" ||
    url.pathname.startsWith("/api/") ||
    url.pathname === "/sw.js" ||
    url.pathname === "/manifest.webmanifest" ||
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
            networkResponse.type === "basic" &&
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
            "<!DOCTYPE html><html lang='id'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Offline - HRIS PSPK</title></head><body style='font-family:sans-serif;text-align:center;padding:40px;'><h2>Koneksi Terputus</h2><p>HRIS PSPK membutuhkan koneksi internet. Buka kembali saat terhubung ke internet.</p></body></html>",
            {
              headers: { "Content-Type": "text/html; charset=utf-8" },
            },
          );
        }),
    );
    return;
  }

  // B. Aset Statis Terverifikasi (/_next/static/, /icons/, /images/, /favicon.png) -> Cache-First dengan batas entri
  const isStaticAsset =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname === "/favicon.png";

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(request)
          .then((networkResponse) => {
            if (
              networkResponse &&
              networkResponse.status === 200 &&
              networkResponse.type === "basic"
            ) {
              const responseClone = networkResponse.clone();
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, responseClone))
                .then(() => trimCache(CACHE_NAME, MAX_STATIC_CACHE_ENTRIES));
            }
            return networkResponse;
          })
          .catch(() => caches.match(request));
      }),
    );
    return;
  }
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
