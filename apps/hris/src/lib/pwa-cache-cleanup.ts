const HRIS_CACHE_PREFIX = "pspk-hris-cache-";
const PROTECTED_CACHE_PATHS = ["/timesheet"] as const;

/**
 * Membersihkan entri halaman terautentikasi (seperti shell /timesheet) dari Cache Storage PWA
 * saat pengguna keluar atau diarahkan ke halaman login, tanpa menghapus aset statis maupun /offline.
 */
export async function clearProtectedPwaCache(): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return;
  }

  try {
    const cacheNames = await window.caches.keys();
    const hrisCaches = cacheNames.filter((name) => name.startsWith(HRIS_CACHE_PREFIX));

    await Promise.all(
      hrisCaches.map(async (cacheName) => {
        const cache = await window.caches.open(cacheName);
        await Promise.all(
          PROTECTED_CACHE_PATHS.map((path) => cache.delete(path, { ignoreSearch: true })),
        );
      }),
    );
  } catch {
    // Jangan menghambat alur logout atau login jika Cache API tidak tersedia/diblokir
  }
}
