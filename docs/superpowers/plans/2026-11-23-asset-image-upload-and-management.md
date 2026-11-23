# Asset Image Upload & Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan fitur pengelolaan dan unggah foto/gambar aset inventaris (opsional) pada modul System Management (`apps/sysmgmt`), yang terintegrasi menyeluruh mulai dari skema database Prisma, backend API upload dengan validasi biner Magic Bytes & batas 3MB, streaming endpoint aman dengan caching & mitigasi IDOR, pencegahan file yatim (orphan cleanup) pada Server Actions, hingga UI/UX Pro Max modern pada modal form, tabel direktori (thumbnail + lightbox), dan halaman detail aset (hero photo card).

**Architecture:**
- **Database (`packages/db/prisma/schema/sysmgmt.prisma`):** Menambahkan field opsional `imageKey String? @map("image_key")` pada model `Asset`. Mengeluarkan migrasi Prisma skema `sysmgmt`.
- **Storage & Endpoints (`apps/sysmgmt`):**
  - `POST /api/assets/upload-image`: Memvalidasi sesi & izin `sysmgmt.asset.write:all`, memeriksa batas ukuran $\le 3$MB, memvalidasi MIME type (`image/jpeg`, `image/png`, `image/webp`), memverifikasi biner **Magic Bytes** (`isValidImageMagicBytes`), dan menyimpan berkas melalui `getStorageProvider().put(...)` dengan key berpola `assets/images/${uuid}_${Date.now()}.${ext}`.
  - `GET /api/assets/images/[...path]`: Endpoint streaming gambar aman dengan otorisasi sesi & RBAC (`sysmgmt.asset.read:all` atau `sysmgmt.asset.read:own`), sanitasi path (mencegah directory traversal), dan penyertaan header caching HTTP (`Cache-Control: public, max-age=86400, stale-while-revalidate=604800`).
- **Data Layer & Actions (`asset.schema.ts`, `asset.actions.ts`, `asset.queries.ts`):**
  - Menambahkan `imageKey: z.string().optional().nullable()` pada Zod schema create & update.
  - Pada `createAssetAction`: Menyimpan `imageKey` dan mencatatnya ke audit log.
  - Pada `updateAssetAction`: Memperbarui `imageKey`. Jika gambar diganti atau dihapus, otomatis menghapus file lama di storage via `getStorageProvider().delete(oldKey)` guna mencegah file yatim (orphan file).
  - Pada `deleteAssetAction`: Jika aset memiliki `imageKey`, otomatis menghapus file dari storage sebelum/setelah record database dihapus.
  - Pada `asset.queries.ts`: Menambahkan `imageKey` pada interface `SerializedAsset` dan memetakannya pada `getAssetsDirectory` serta `getAssetById`.
- **Frontend UI/UX Pro Max (`asset-form-modal.tsx`, `asset-list-view.tsx`, `asset-detail-view.tsx`):**
  - `asset-form-modal.tsx`: Menambahkan area dropzone unggah foto opsional dengan indikator format & ukuran, progress upload spinner, thumbnail preview interaktif, tombol "Ganti Foto", dan tombol "Hapus Foto".
  - `asset-list-view.tsx`: Menampilkan thumbnail foto aset $44\times 44$px di samping nama aset dengan efek hover elegan, fallback icon (`Laptop` untuk IT, `Package` untuk Non-IT), serta fitur klik untuk Quick Lightbox Preview.
  - `asset-detail-view.tsx`: Menampilkan Hero Asset Photo Card (rasio 16:9 / 4:3) di halaman detail dengan tombol zoom modal, atau placeholder ilustratif modern dengan CTA "Unggah Foto Aset" bagi pengguna dengan izin kelola aset.
  - `asset-excel-importer-modal.tsx`: Tetap kompatibel 100% tanpa perubahan breaking (aset impor Excel otomatis memiliki `imageKey: null`).

**Tech Stack:** Next.js 15 (App Router, Server Actions, Route Handlers), React 19, TypeScript strict, Prisma ORM (multi-schema), `@pspk/storage` (LocalDiskStorage), `@pspk/rbac`, Vitest, Tailwind CSS, Lucide Icons.

**Spec & Rules:** `AGENTS.md` (Aturan 0.1 Alur Kerja, Bagian 7 RBAC, Bagian 8 Sysmgmt, Bagian 9 Keamanan & Storage).

---

## Global Constraints

- **Dilarang push / commit git otomatis:** Tidak menjalankan `git commit` atau `git push` tanpa instruksi eksplisit pengguna.
- **Prinsip "Cek Dulu, Perbaiki Nanti" (Rule 0.1 #2):** Seluruh rencana didokumentasikan dan disetujui sebelum modifikasi kode.
- **Eksekusi 1 respon 1 task:** Pengerjaan dilakukan secara bertahap, satu task per giliran respon, dan meminta konfirmasi sebelum lanjut ke task berikutnya.
- **Otorisasi selalu di server:** Seluruh endpoint dan Server Action wajib memeriksa session dan permission (`sysmgmt.asset.write:all` atau `sysmgmt.asset.read:*`).
- **Validasi Keamanan File Upload:** Ukuran file maksimal 3MB, MIME type dibatasi (JPG, PNG, WebP), dan wajib melewati validasi biner Magic Bytes.
- **Pembersihan File Yatim (Orphan Cleanup):** Menghapus file gambar fisik dari storage jika aset dihapus atau foto diganti.
- **Bahasa Indonesia:** Seluruh teks antarmuka (UI), pesan notifikasi, dan pesan error wajib dalam Bahasa Indonesia baku dan profesional.

---

## Review Focus

1. **Integritas Skema & Migrasi:** Kolom `image_key` bertipe `VARCHAR/TEXT` nullable berhasil diterapkan di PostgreSQL tanpa merusak relasi dan data aset yang ada.
2. **Keamanan Upload & Anti-Malware:** File selain format gambar yang valid atau file berbahaya dengan ekstensi palsu wajib ditolak oleh validasi biner Magic Bytes.
3. **Mitigasi Path Traversal & IDOR:** Endpoint streaming gambar memblokir karakter traversal seperti `..` dan memverifikasi izin baca pengguna.
4. **Zero Orphan Files:** Penggantian foto aset atau penghapusan aset lama membersihkan file fisik di storage.
5. **UI/UX Responsif & Aksesibel:** Thumbnail pada tabel tidak merusak layout pada layar mobile/tablet, modal form nyaman digunakan baik drag-and-drop maupun klik file picker.
6. **Kelulusan Verifikasi:** Seluruh unit test, linting, typecheck, dan build Next.js lulus 100%.

---

## Tasks

### Task 1: Skema Database & Migrasi Prisma (`imageKey` pada model `Asset`)

**Files:**
- Modify: `packages/db/prisma/schema/sysmgmt.prisma:37-60`
- Create: Migration via Prisma CLI (`packages/db/prisma/migrations/..._add_asset_image_key/migration.sql`)

**Interfaces:**
- Model `Asset`: Tambahkan `imageKey String? @map("image_key")`.

- [x] **Step 1: Perbarui definisi model `Asset` di `packages/db/prisma/schema/sysmgmt.prisma`**
Tambahkan field `imageKey String? @map("image_key")` setelah field `notes`.

- [x] **Step 2: Jalankan migrasi Prisma untuk skema sysmgmt**
Jalankan perintah migrasi dev di workspace `@pspk/db`:
`pnpm --filter @pspk/db exec dotenv -e ../../.env -- prisma migrate dev --name add_asset_image_key`

- [x] **Step 3: Generate ulang Prisma Client & verifikasi type check**
Jalankan `pnpm db:generate` dan pastikan Prisma Client mengenali field `imageKey` pada tipe `Asset`.

---

### Task 2: API Endpoints Upload & Streaming Gambar Aset

**Files:**
- Create: `apps/sysmgmt/src/app/api/assets/upload-image/route.ts`
- Create: `apps/sysmgmt/src/app/api/assets/images/[...path]/route.ts`
- Create: `apps/sysmgmt/src/app/api/assets/upload-image/route.test.ts`
- Create: `apps/sysmgmt/src/app/api/assets/images/[...path]/route.test.ts`

**Interfaces:**
- `POST /api/assets/upload-image`:
  - Request: `multipart/form-data` dengan field `file`.
  - Response: `{ ok: true, key: string, url: string }` atau error JSON (400, 401, 403, 500).
- `GET /api/assets/images/[...path]`:
  - Request: URL path mis. `/api/assets/images/assets/images/abc-123_17000000.png`.
  - Response: Image stream binary dengan header `Content-Type`, `Content-Length`, dan `Cache-Control`.

- [x] **Step 1: Buat route handler `POST /api/assets/upload-image`**
Implementasikan upload gambar dengan:
1. Pemeriksaan session & RBAC (`assertCan(authCtx, "sysmgmt.asset.write:all")` atau role `admin_it`/`super_admin`).
2. Validasi batas ukuran file (maksimal 3MB).
3. Validasi tipe MIME (`image/jpeg`, `image/png`, `image/webp`).
4. Validasi biner Magic Bytes (`isValidImageMagicBytes`).
5. Simpan ke storage dengan key: `assets/images/${crypto.randomUUID()}_${Date.now()}.${extension}`.
6. Catat audit log upload aset gambar.

- [x] **Step 2: Buat route handler `GET /api/assets/images/[...path]`**
Implementasikan streaming gambar dengan:
1. Pemeriksaan session & RBAC (`sysmgmt.asset.read:all` atau `sysmgmt.asset.read:own`).
2. Sanitasi path key (cegah `..` atau akses folder di luar `assets/images/`).
3. Cek keberadaan file di `getStorageProvider()`.
4. Stream file via Response Web Stream / Buffer dengan header caching HTTP yang optimal.

- [x] **Step 3: Buat automated tests untuk kedua endpoint API**
Buat `route.test.ts` untuk menguji:
1. Penolakan akses jika belum login (401) atau tidak memiliki role/permission (403).
2. Penolakan jika ukuran file > 3MB (400).
3. Penolakan jika Magic Bytes tidak cocok (mis. file teks berekstensi .jpg).
4. Keberhasilan upload dan pengembalian key serta URL yang benar.
5. Keberhasilan streaming gambar dan pencegahan path traversal pada route GET.

- [x] **Step 4: Jalankan tes API dan pastikan PASS**
`pnpm test run apps/sysmgmt/src/app/api/assets`

---

### Task 3: Backend Zod Schema, Server Actions, & Server Queries

**Files:**
- Modify: `apps/sysmgmt/src/server/schemas/asset.schema.ts`
- Modify: `apps/sysmgmt/src/server/actions/asset.actions.ts`
- Modify: `apps/sysmgmt/src/server/queries/asset.queries.ts`
- Modify: `apps/sysmgmt/src/server/actions/asset.actions.test.ts`
- Modify: `apps/sysmgmt/src/server/queries/asset.queries.test.ts`

**Interfaces:**
- `createAssetSchema` & `updateAssetSchema`: menerima `imageKey?: string | null`.
- `SerializedAsset`: memiliki properti `imageKey: string | null`.
- `createAssetAction`: menyimpan `imageKey` ke Prisma dan audit log.
- `updateAssetAction`: memperbarui `imageKey`, membersihkan file lama dari storage jika diganti/dihapus.
- `deleteAssetAction`: membersihkan file dari storage jika aset yang dihapus memiliki `imageKey`.

- [x] **Step 1: Perbarui Zod Schema di `asset.schema.ts`**
Tambahkan `imageKey: z.string().optional().nullable()` pada `createAssetSchema` (otomatis diwarisi `updateAssetSchema`).

- [x] **Step 2: Perbarui Server Queries di `asset.queries.ts`**
1. Tambahkan `imageKey: string | null` pada interface `SerializedAsset`.
2. Sertakan pemetaan `imageKey: item.imageKey ?? null` pada kueri `getAssetsDirectory` dan `getAssetById`.

- [x] **Step 3: Perbarui Server Actions di `asset.actions.ts`**
1. Pada `createAssetAction`: sertakan `imageKey: parsed.imageKey || null` pada `prisma.asset.create` dan `writeAudit`.
2. Pada `updateAssetAction`: jika `parsed.imageKey !== undefined && existing.imageKey && existing.imageKey !== parsed.imageKey`, hapus file lama di storage via `getStorageProvider().delete(existing.imageKey)`.
3. Pada `deleteAssetAction`: sebelum atau sesudah delete record Prisma, jika `existing.imageKey` ada, hapus file dari storage via `getStorageProvider().delete(existing.imageKey)`.

- [x] **Step 4: Perbarui dan jalankan unit test actions & queries**
Perbarui mock dan assertion pada `asset.actions.test.ts` dan `asset.queries.test.ts` untuk memvalidasi:
1. Pembuatan dan pembaruan aset dengan `imageKey`.
2. Pemanggilan `storage.delete` saat update mengganti foto dan saat delete aset berfoto.
3. Jalankan `pnpm test run apps/sysmgmt/src/server/actions/asset.actions.test.ts apps/sysmgmt/src/server/queries/asset.queries.test.ts`.

---

### Task 4: Frontend UI/UX Form Modal - Upload Dropzone, Preview, & Remove Foto Aset

**Files:**
- Modify: `apps/sysmgmt/src/components/assets/asset-form-modal.tsx`

**Interfaces:**
- Dropzone upload gambar opsional dengan preview instan, status loading, dan tombol hapus/ganti foto.

- [x] **Step 1: Tambahkan state upload dan dropzone pada `asset-form-modal.tsx`**
1. State: `imageKey` (string | null), `imagePreview` (string | null), `isUploadingImage` (boolean), `uploadError` (string | null).
2. Sinkronkan nilai awal dari `asset?.imageKey` saat modal dibuka dalam mode edit.

- [x] **Step 2: Implementasikan handler upload gambar ke `/api/assets/upload-image`**
1. Validasi awal di client (ekstensi gambar, ukuran $\le 3$MB).
2. Tampilkan progress / spinner loading saat mengunggah.
3. Simpan `key` yang dikembalikan dari API ke dalam state `imageKey`.
4. Buat URL preview lokal via `URL.createObjectURL` atau stream URL `/api/assets/images/${key}`.

- [x] **Step 3: Rancang tampilan UI/UX Pro Max untuk Dropzone & Image Preview Card**
1. Saat belum ada foto: Area drag-and-drop bergaris putus-putus (`border-dashed border-slate-300`), ikon kamera/gambar, tombol "Pilih Berkas", dan keterangan "Format JPG, PNG, WebP (Maks. 3 MB) - Opsional".
2. Saat ada foto: Card pratinjau elegan dengan aspek rasio rapi, tombol badge "Hapus Foto" (merah) dan "Ganti Foto" (navy).
3. Integrasikan `imageKey` ke dalam payload saat submit form memanggil `createAssetAction` atau `updateAssetAction`.

- [x] **Step 4: Uji interaksi form modal secara visual dan fungsional**
Pastikan proses tambah aset baru (tanpa foto dan dengan foto) serta edit aset berjalan mulus tanpa error konsol.

---

### Task 5: Frontend UI/UX Direktori & Detail Aset - Table Thumbnail, Lightbox, & Hero Photo Card

**Files:**
- Modify: `apps/sysmgmt/src/components/assets/asset-list-view.tsx`
- Modify: `apps/sysmgmt/src/components/assets/asset-detail-view.tsx`

**Interfaces:**
- `asset-list-view.tsx`: Kolom Nama & Spesifikasi memiliki thumbnail $44\times 44$px dengan fallback ikon kategori, hover zoom, dan lightbox preview modal saat diklik.
- `asset-detail-view.tsx`: Hero Photo Card modern (16:9 / 4:3) dengan tombol zoom modal, atau placeholder profesional dengan CTA upload cepat untuk admin.

- [ ] **Step 1: Perbarui tampilan baris tabel pada `asset-list-view.tsx`**
1. Tampilkan thumbnail gambar berukuran $44\times 44$px dengan `object-cover rounded-lg border border-slate-200/80 shadow-xs`.
2. Jika aset tidak memiliki foto (`!asset.imageKey`), tampilkan container ikon fallback elegan (`Laptop` untuk kategori IT dan `Package` untuk Non-IT) dengan latar belakang bernuansa brand PSPK (`bg-slate-100 text-[#102E50]`).
3. Tambahkan state `lightboxImage: { src: string; title: string; tag: string } | null` dan modal lightbox fullscreen sederhana saat thumbnail diklik.

- [ ] **Step 2: Perbarui tampilan halaman detail pada `asset-detail-view.tsx`**
1. Rancang Hero Photo Card pada kartu informasi utama aset:
   - Jika ada foto: Tampilkan foto aset resolusi tinggi dengan sudut membulat, border elegan, dan tombol overlay "Lihat Foto Penuh (Zoom)".
   - Jika belum ada foto: Tampilkan placeholder ilustratif modern yang rapi dengan keterangan "Belum ada foto fisik inventaris", dilengkapi tombol cepat "Unggah Foto" yang langsung membuka modal edit.
2. Tambahkan modal Lightbox Viewer resolusi tinggi dengan tombol tutup dan informasi tag aset.

- [ ] **Step 3: Pastikan responsivitas pada layar mobile, tablet, dan desktop**
Periksa bahwa penambahan thumbnail di tabel tidak menyebabkan layout shift atau teks terpotong pada layar sempit, dan lightbox modal mudah ditutup dengan tombol Escape maupun klik luar.

---

### Task 6: Automated Testing & Verifikasi Penuh Monorepo

**Files:**
- Run: `apps/sysmgmt/src/app/api/assets/**/*.test.ts`
- Run: `apps/sysmgmt/src/server/**/*.test.ts`
- Monorepo checks: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`

**Interfaces:**
- Seluruh verifikasi monorepo bebas error dan siap digunakan di production.

- [ ] **Step 1: Jalankan seluruh pengujian unit di `apps/sysmgmt`**
`pnpm --filter @pspk/sysmgmt test`

- [ ] **Step 2: Jalankan pemeriksaan TypeScript strict di seluruh monorepo**
`pnpm typecheck`

- [ ] **Step 3: Jalankan linting ESLint**
`pnpm lint`

- [ ] **Step 4: Jalankan build produksi**
`pnpm build`

- [ ] **Step 5: Dokumentasikan progress di `docs/PROGRESS.md`**
Catat penambahan kolom database, endpoint API upload/streaming, server actions, dan pembaruan UI aset ke dalam dokumen progres proyek.

---

## Order of Execution

Sesuai aturan kerja proyek, eksekusi dilakukan **1 respon = 1 task** secara berurutan:
1. **Task 1:** Skema Database & Migrasi Prisma (`imageKey` pada model `Asset`).
2. **Task 2:** API Endpoints Upload & Streaming Gambar Aset (`/api/assets/upload-image` & `/api/assets/images/[...path]`).
3. **Task 3:** Backend Zod Schema, Server Actions (Persistence & Cleanup), dan Server Queries.
4. **Task 4:** Frontend UI/UX Form Modal - Upload Dropzone, Preview, & Remove Foto Aset.
5. **Task 5:** Frontend UI/UX Direktori & Detail Aset - Table Thumbnail, Lightbox, & Hero Photo Card.
6. **Task 6:** Automated Testing & Verifikasi Penuh Monorepo.
