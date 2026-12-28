# Rencana Implementasi Optimasi & Perbaikan Menyeluruh PWA HRIS PSPK

> **Status:** Rencana Final (siap dieksekusi; belum ada kode diubah). Menggunakan alur kerja **1 task 1 respons** dengan pemeriksaan **Quality Guard** di setiap akhir task. Dilarang menjalankan `git commit` atau `git push` otomatis tanpa persetujuan eksplisit pengguna.

**Tujuan:** Memperbaiki seluruh temuan audit PWA pada aspek performa, caching Service Worker, isolasi data offline IndexedDB, responsivitas & safe-area mobile/iOS, aksesibilitas (WCAG), serta microcopy antarmuka di `apps/hris` (dan perbaikan minor viewport/favicon di `apps/sysmgmt`).

**Arsitektur:** Perubahan terfokus dan minimal (*ponytail* / tanpa dependensi baru): merampingkan precache & memperketat aturan cache di `public/sw.js` + header HTTP di `next.config.ts`, mengisolasi antrean IndexedDB per `ownerEmployeeId`, memperbaiki state/layout/safe-area/aksesibilitas di `PwaInstaller` & `layout.tsx` mengacu **Modern Web Guidance**, serta merapikan `manifest.ts` dan `/offline` dengan standar UX writing **Bahasa Website**.

**Tech Stack:** Next.js App Router (`MetadataRoute.Manifest`, `Viewport`), Service Worker API, Cache Storage API, IndexedDB, Tailwind CSS, Vitest.

---

## Global Constraints & Quality Guard Wajib

1. **Tanpa Dependensi Baru:** Kompresi gambar memakai utilitas sistem (`sips` di macOS) atau optimasi aset lokal; tidak menambah package npm baru.
2. **Aksesibilitas (Modern Web Guidance / WCAG):**
   - Jangan memblokir zoom pengguna (`maximumScale: 1` dan `userScalable: false` dihapus).
   - Target sentuh tombol interaktif minimal `44px` (`min-h-[44px]` / `min-w-[44px]`).
   - Ikon dekoratif wajib memakai `aria-hidden="true"`, indikator fokus memakai `:focus-visible`, dan status dinamis memakai `role="status"` / `role="alert"` secara tepat.
3. **Bahasa & UX Writing (`bahasa-inti` + `bahasa-website`):**
   - Sapaan konsisten **Anda**, istilah baku (bukan *silahkan*, *merubah*, dsb.), pesan galat selalu menyebut apa yang terjadi + cara keluar, tombol menyebut hasil aksi (maks. ±3 kata).
4. **Isolasi Data Offline:** Antrean timesheet di IndexedDB tidak boleh tersinkronkan ke akun pengguna lain pada perangkat bersama.
5. **Verifikasi Wajib per Akhir Task:** Cek *impact map*, jalankan unit test terkait, `pnpm typecheck`, dan `pnpm lint` di setiap task, serta `pnpm test` + production build `@pspk/hris` & `@pspk/sysmgmt` di Task 4.

---

## Review Focus (Skenario Kritis yang Wajib Diuji)

1. **Instalasi SW di jaringan lambat:** Ukuran precache turun drastis (< 300 KB total) sehingga `cache.addAll()` cepat selesai dan `/offline` selalu ter-cache.
2. **Pembaruan rilis produksi:** `/sw.js` tidak pernah di-cache oleh dirinya sendiri maupun browser (`Cache-Control: no-cache, no-store, must-revalidate`) dan permintaan lintas-origin dilewati.
3. **Perangkat bersama (User A -> logout -> User B login):** Draft timesheet offline milik User A di IndexedDB tidak muncul dan tidak tersinkronkan ke akun User B; item lama tanpa `ownerEmployeeId` juga diabaikan saat sinkronisasi.
4. **iPhone dengan Notch / Dynamic Island (mode standalone) & Tablet lanskap:** Banner offline/online tidak tertutup status bar (`safe-area-inset-top`), pinch-to-zoom aktif, orientasi lanskap diizinkan (`orientation: "any"`), dan banner install tidak bertabrakan dengan sidebar maupun halaman non-sidebar.
5. **Browser Private/Strict Mode (`localStorage` diblokir):** `PwaInstaller` tidak melempar `SecurityError` yang memutus render aplikasi.

---

## Peta Struktur Berkas

| Berkas | Aksi | Tanggung Jawab |
| --- | --- | --- |
| `apps/hris/public/favicon.png`, `apps/sysmgmt/public/favicon.png`, `apps/hris/public/images/logo_pspk_*.{png,jpg}` | Modify | Kompresi/resize aset gambar publik dari ~6,9 MB menjadi ringan (< 100 KB per file) |
| `apps/hris/public/sw.js` | Modify | Bump cache `v5`, rampingkan `PRECACHE_ASSETS`, filter same-origin, kecualikan `/sw.js` & `/manifest.webmanifest`, batasi Cache-First hanya untuk aset statis + batas entri cache |
| `apps/hris/next.config.ts` | Modify | Tambah header `Cache-Control` anti-stale untuk `/sw.js` dan `/manifest.webmanifest` |
| `apps/hris/src/lib/timesheet-offline-db.ts` & `timesheet-offline-db.test.ts` | Modify | Tambah `ownerEmployeeId` pada `OfflineTimesheetQueueItem`, filter `listOfflineEntries(ownerEmployeeId)`, serta unit test isolasi |
| `apps/hris/src/hooks/use-timesheet-offline-sync.ts` | Modify | Terima `employeeId`, filter pembacaan & sematkan `ownerEmployeeId` saat enqueue |
| `apps/hris/src/app/(app)/timesheet/page.tsx` & `apps/hris/src/components/timesheet/timesheet-view.tsx` | Modify | Teruskan `employeeId={ctx.employeeId}` ke `TimesheetView` & `useTimesheetOfflineSync` |
| `apps/hris/src/app/layout.tsx` & `apps/sysmgmt/src/app/layout.tsx` | Modify | Hapus `maximumScale: 1` & `userScalable: false` di HRIS; tambah `viewport` di SysMgmt |
| `apps/hris/src/components/shell/pwa-installer.tsx` | Modify | Perbaiki bug `prevOnlineRef`, tambah `safe-area-inset-top`, perbaiki deteksi iOS `navigator.standalone`, pindah posisi banner ke kanan bawah (`md:right-6 md:left-auto`), perbesar target sentuh ≥ 44px, `try/catch` `localStorage`, rapikan a11y & microcopy |
| `apps/hris/src/app/manifest.ts` | Modify | Ubah `orientation: "any"`, urutkan `shortcuts` dari fitur universal |
| `apps/hris/src/app/offline/page.tsx` | Modify | Cleanup `setTimeout` saat unmount, tambah safe-area padding, `min-h-[44px]`, `aria-hidden="true"`, `role="alert"/"status"`, dan microcopy ringkas |

---

## Rincian Task Pengerjaan (1 Task = 1 Respons)

### Task 1: Kompresi Aset PWA, Perketat `sw.js`, & Header `Cache-Control` `/sw.js`

**Files:**
- Modify: `apps/hris/public/favicon.png`, `apps/sysmgmt/public/favicon.png`, `apps/hris/public/images/logo_pspk_horizontal.png`, `apps/hris/public/images/logo_pspk_circle.jpg`, `apps/hris/public/images/logo_pspk_vertikal.jpg`
- Modify: `apps/hris/public/sw.js`
- Modify: `apps/hris/next.config.ts`

**Langkah:**
- [ ] **Step 1: Optimalkan ukuran gambar aset publik**
  - Cek dimensi asli aset di `apps/hris/public/` & `apps/sysmgmt/public/favicon.png`, lalu resize/kompres secara proporsional (favicon ≤ 192×192, logo horizontal lebar maks. 600px, logo circle/vertikal maks. 400px) agar total precache jauh di bawah 300 KB tanpa buram di layar Retina.
- [ ] **Step 2: Perketat `apps/hris/public/sw.js`**
  - Naikkan `CACHE_NAME` ke `"pspk-hris-cache-v5"`.
  - Rampingkan `PRECACHE_ASSETS` hanya ke aset yang benar-benar diperlukan offline (`/offline`, `/favicon.png`, `/icons/icon-192.png`, `/images/logo_pspk_horizontal.png`).
  - Di handler `fetch`:
    - Abaikan permintaan lintas-origin (`if (url.origin !== self.location.origin) return;`).
    - Kecualikan `/sw.js` dan `/manifest.webmanifest` agar tidak pernah masuk *Cache-First*.
    - Batasi *Cache-First* hanya pada `/_next/static/`, `/icons/`, `/images/`, `/favicon.png` dengan verifikasi `networkResponse.type === "basic"` sebelum menyimpan ke cache.
    - Tambahkan helper pembatas jumlah entri cache statis (`trimCache(CACHE_NAME, 80)`) agar cache tidak tumbuh tanpa batas.
- [ ] **Step 3: Tambah header `Cache-Control` di `apps/hris/next.config.ts`**
  - Tambahkan rule header untuk `source: "/sw.js"` (`Cache-Control: no-cache, no-store, must-revalidate`) dan `source: "/manifest.webmanifest"` (`Cache-Control: no-cache`).
- [ ] **Step 4: Quality Guard Task 1**
  - Verifikasi ukuran file hasil kompresi (`ls -lh`), validasi sintaks `node --check apps/hris/public/sw.js`, lalu jalankan `pnpm typecheck && pnpm lint`.

---

### Task 2: Isolasi Data Antrean Timesheet Offline (IndexedDB) Per Pengguna

**Files:**
- Modify: `apps/hris/src/lib/timesheet-offline-db.ts`
- Modify: `apps/hris/src/hooks/use-timesheet-offline-sync.ts`
- Modify: `apps/hris/src/app/(app)/timesheet/page.tsx`
- Modify: `apps/hris/src/components/timesheet/timesheet-view.tsx`
- Test: `apps/hris/src/lib/timesheet-offline-db.test.ts`

**Interfaces:**
- Modifies:
  - `OfflineTimesheetQueueItem` — tambah field opsional-kompatibel `ownerEmployeeId?: string` (wajib diisi saat enqueue baru)
  - `listOfflineEntries(ownerEmployeeId?: string): Promise<OfflineTimesheetQueueItem[]>`
  - `filterQueueByOwner(items: OfflineTimesheetQueueItem[], ownerEmployeeId: string): OfflineTimesheetQueueItem[]` (fungsi murni untuk unit test)
  - `useTimesheetOfflineSync({ employeeId, onSynced }: { employeeId: string; onSynced?: () => void })`

**Langkah:**
- [ ] **Step 1: Tulis unit test yang gagal di `timesheet-offline-db.test.ts`**
  - Uji `filterQueueByOwner(items, "emp-A")` hanya mengembalikan item dengan `ownerEmployeeId === "emp-A"`, menolak item milik `"emp-B"`, dan mengabaikan item lama tanpa `ownerEmployeeId` agar tidak bocor ke akun lain.
- [ ] **Step 2: Jalankan test untuk memastikan gagal**
  - Run: `pnpm exec vitest run apps/hris/src/lib/timesheet-offline-db.test.ts`
- [ ] **Step 3: Implementasi isolasi di `timesheet-offline-db.ts`, `use-timesheet-offline-sync.ts`, `timesheet/page.tsx`, & `timesheet-view.tsx`**
  - Di `timesheet-offline-db.ts`: tambah `ownerEmployeeId?: string` pada `OfflineTimesheetQueueItem`, ekspor `filterQueueByOwner()`, dan gunakan di `listOfflineEntries(ownerEmployeeId)`.
  - Di `use-timesheet-offline-sync.ts`: terima `employeeId`, pakai `listOfflineEntries(employeeId)` di `reloadQueue` & `useEffect`, serta sematkan `ownerEmployeeId: employeeId` di `enqueueEntry`.
  - Di `timesheet/page.tsx` & `timesheet-view.tsx`: teruskan `employeeId={ctx.employeeId}` sebagai prop `TimesheetView` dan ke `useTimesheetOfflineSync`.
- [ ] **Step 4: Quality Guard Task 2**
  - Cek seluruh pemanggil `TimesheetView` & `useTimesheetOfflineSync`, jalankan `pnpm exec vitest run apps/hris/src/lib/timesheet-offline-db.test.ts && pnpm typecheck && pnpm lint`.

---

### Task 3: Perbaikan UI/UX, Responsiveness, Safe-Area, & Aksesibilitas `PwaInstaller` + `layout.tsx`

**Files:**
- Modify: `apps/hris/src/app/layout.tsx`
- Modify: `apps/sysmgmt/src/app/layout.tsx`
- Modify: `apps/hris/src/components/shell/pwa-installer.tsx`

**Langkah:**
- [ ] **Step 1: Perbaiki konfigurasi `viewport` di `apps/hris/src/app/layout.tsx` & `apps/sysmgmt/src/app/layout.tsx`**
  - Di HRIS: hapus `maximumScale: 1` dan `userScalable: false` agar pinch-to-zoom WCAG bekerja.
  - Di SysMgmt: tambahkan `export const viewport: Viewport` (`themeColor: "#102e50"`, `width: "device-width"`, `initialScale: 1`, `viewportFit: "cover"`).
- [ ] **Step 2: Perbaiki bug, layout, safe-area, dan aksesibilitas di `pwa-installer.tsx`**
  - Perbaiki bug `prevOnlineRef`: perbarui `prevOnlineRef.current = isOnline` di awal cabang `useEffect` sebelum `return () => clearTimeout(timer)`.
  - Perbarui `isStandalone` untuk juga memeriksa `(navigator as Navigator & { standalone?: boolean }).standalone === true`.
  - Bungkus akses `localStorage` dengan `try/catch` aman.
  - Tambahkan `pt-[max(0.375rem,env(safe-area-inset-top,0px))]` pada *Offline Warning Bar* dan *Online Restored Bar* agar aman di iPhone notch / Dynamic Island.
  - Sembunyikan install banner pada `/offline` (selain `/lamar`) dan posisikan secara responsif: di mobile `left-4 right-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom,0px))]`, di desktop `md:left-auto md:right-6 md:bottom-6 md:max-w-md` agar tidak pernah bertabrakan dengan sidebar (*expanded*/*collapsed*) maupun halaman auth.
  - Tingkatkan target sentuh tombol menjadi `min-h-[44px]` (tombol tutup `min-h-[44px] min-w-[44px] flex items-center justify-center`), tambah `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102e50]`, `aria-hidden="true"` pada ikon dekoratif, dan selaraskan copy sesuai `bahasa-website`.
- [ ] **Step 3: Quality Guard Task 3**
  - Cek konsistensi posisi pada breakpoint `360px`, `768px`, `1366px`, jalankan `pnpm typecheck && pnpm lint`.

---

### Task 4: Penyempurnaan `manifest.ts`, Halaman `/offline`, & Verifikasi Akhir Penuh

**Files:**
- Modify: `apps/hris/src/app/manifest.ts`
- Modify: `apps/hris/src/app/offline/page.tsx`

**Langkah:**
- [ ] **Step 1: Perbarui `apps/hris/src/app/manifest.ts`**
  - Ubah `orientation: "portrait"` menjadi `orientation: "any"`.
  - Urutkan `shortcuts` dari fitur universal ke spesifik: (1) *Presensi Hari Ini* (`/absensi`), (2) *Ajukan Cuti* (`/cuti/ajukan`), (3) *Beranda HRIS* (`/dashboard`), (4) *Catat Timesheet* (`/timesheet`).
- [ ] **Step 2: Sempurnakan `apps/hris/src/app/offline/page.tsx`**
  - Simpan timer redirect `handleRetry` di `useRef` dan bersihkan pada `useEffect` unmount (serta batalkan `AbortController` saat unmount).
  - Tambahkan safe-area padding pada container (`pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1rem,env(safe-area-inset-bottom,0px))]`), `min-h-[44px]` pada tombol aksi, `aria-hidden="true"` pada ikon dekoratif, `role="alert"` pada pesan galat & `role="status"` pada pesan terhubung kembali, serta rapikan copy sesuai `bahasa-website`.
- [ ] **Step 3: Quality Guard & Verifikasi Penuh Akhir**
  - Jalankan:
    - `pnpm typecheck`
    - `pnpm lint`
    - `pnpm test`
    - `pnpm --filter @pspk/hris build`
    - `pnpm --filter @pspk/sysmgmt build`
