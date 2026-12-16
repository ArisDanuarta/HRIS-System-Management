# Rencana Perbaikan Audit HRIS ↔ Core ↔ System Management

> **Sumber:** Hasil audit mendalam (15 Desember 2026) terhadap relasi skema (`core`, `hris`, `sysmgmt`), RBAC (`@pspk/rbac`), autentikasi (`@pspk/auth`), storage (`@pspk/storage`), serta keamanan & kelengkapan modul di `apps/sysmgmt`.
>
> **Aturan Eksekusi Wajib:**
> 1. **1 Task = 1 Respons**, maksimal **2 file kode per task** (tidak termasuk file test jika diperlukan penyesuaian test).
> 2. Setiap akhir task **WAJIB** menjalankan **Quality Guard Rules** (`pnpm typecheck`, `pnpm lint`, dan `vitest` terkait) serta melaporkan hasilnya.
> 3. **Dilarang `git commit` / `git push` otomatis** tanpa instruksi eksplisit pengguna.
> 4. Di akhir seluruh task, lakukan **pengecekan sinkronisasi ulang** lintas HRIS–Sysmgmt dan pengujian penuh (`pnpm typecheck && pnpm lint && pnpm test && pnpm build`).

---

## Ringkasan Task

| Fase | Task | Fokus Utama | Maks. File Kode |
| :--- | :--- | :--- | :--- |
| **Fase 1: Core Auth, RBAC & Storage** | Task 1 | Auto-heal `deletedAt: null` & `can()` scope guard (hanya saat `resource` ada) | 2 file |
| | Task 2 | Fail-closed `BETTER_AUTH_SECRET` (skip build phase), cookie attrs & `LocalDiskStorage` containment | 2 file |
| **Fase 2: Sinkronisasi Lintas Aplikasi** | Task 3 | Offboarding HRIS (cabut sesi, jaga `isActive` blokir IT, notif aset/kredensial) & `user.actions.ts` | 2 file |
| | Task 4 | Guard `isActive` di layout SysMgmt & cegah eskalasi peran di `role.actions.ts` | 2 file |
| | Task 5 | Guard `getAuthContext` & `isActive` di `dashboard/page.tsx` dan `pengguna/page.tsx` | 2 file |
| **Fase 3: Keamanan & Keandalan SysMgmt** | Task 6 | Auth `getNextDocumentCodeAction`, validasi upload/magic-bytes, `max_upload_mb`, & download RBAC | 2 file |
| | Task 7 | Cegah kebocoran metadata IDOR di `generateMetadata` (`dokumen/[id]` & `aset/[id]`) | 2 file |
| | Task 8 | Race condition & audit transaksional `asset.actions.ts` + header aman `assets/images` | 2 file |
| | Task 9 | Audit transaksional & validasi PIC di `credential.actions.ts` + `license.actions.ts` | 2 file |
| | Task 10 | Audit transaksional `settings.actions.ts` & perbaiki pola masking `audit-masking.ts` | 2 file |
| **Fase 4: Skema DB & Seed Produksi** | Task 11 | Perbaiki FK `EmploymentHistory` + index `Employee.deletedAt` & parity `sync-prod.ts` | 2 file |
| **Fase 5: Kelengkapan Fitur SysMgmt** | Task 12 | Fitur Undang / Tambah Pengguna baru di `/pengguna` | 2 file |
| | Task 13 | Fitur cetak BAST & tambah opsi Ekspor CSV (sanitasi formula) di `/aset` | 2 file |
| | Task 14 | Perbaikan prefix tag `PSPK-NONIT-` & CSPRNG shuffle di `password.service.ts` | 2 file |
| **Fase 6: Verifikasi Akhir** | Task 15 | Pengecekan sinkronisasi ulang HRIS ↔ SysMgmt & pengujian penuh | Verifikasi & tes |

---

## Rincian Task Pengerjaan

### Task 1 — Guard `deletedAt: null` di `@pspk/auth` & Scope Check di `@pspk/rbac`
- **File Target (2 file):**
  1. `packages/auth/src/session.ts`
  2. `packages/rbac/src/can.ts`
- **Perubahan:**
  - Di `getAuthContext` dan `getUserProfile`, tambahkan `deletedAt: null` pada query auto-heal `prisma.employee.findFirst` dan abaikan relasi `employee` yang memiliki `deletedAt !== null` agar akun aktif tidak pernah tertaut ke profil pegawai yang sudah di-soft-delete.
  - Di `can()`, lewati short-circuit `ctx.permissions.has(permission)` **ketika `resource !== undefined` dan `permission` berakhiran `:own` atau `:team`**, sehingga pengecekan kepemilikan (`ownerEmployeeId`) / tim (`managerEmployeeId`) tidak ter-bypass sementara pemanggilan tanpa `resource` untuk cek kapabilitas menu/fitur tetap kompatibel. Tambahkan unit test kasus tersebut di `packages/rbac/src/can.test.ts`.
- **Verifikasi:** `pnpm exec vitest run packages/rbac/src/can.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 2 — Fail-Closed Auth Secret & Containment `LocalDiskStorage`
- **File Target (2 file):**
  1. `packages/auth/src/index.ts`
  2. `packages/storage/src/local.ts`
- **Perubahan:**
  - Di `packages/auth/src/index.ts`, wajibkan `BETTER_AUTH_SECRET` / `AUTH_SECRET` saat runtime produksi (lewati saat fase build Next.js `process.env.NEXT_PHASE === "phase-production-build"` agar `docker build` tetap berjalan) dan terapkan `defaultCookieAttributes` (`sameSite: "lax"`, `secure: process.env.NODE_ENV === "production"`) secara konsisten meski `AUTH_COOKIE_DOMAIN` tidak diset.
  - Di `packages/storage/src/local.ts`, batasi fallback `apps/hris/.data/uploads` hanya untuk operasi baca (`get` / `getBuffer` / `exists` — bukan `delete`), hanya ketika `baseDir` tidak diisi manual via constructor, serta tambahkan verifikasi `legacyPath.startsWith(legacyBase + path.sep)`.
- **Verifikasi:** `pnpm exec vitest run packages/auth/src/index.test.ts packages/storage/src/local.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 3 — Sinkronisasi Offboarding HRIS ↔ SysMgmt & Cabut Sesi Nonaktif
- **File Target (2 file):**
  1. `apps/hris/src/server/services/employee.service.ts`
  2. `apps/sysmgmt/src/server/actions/user.actions.ts`
- **Perubahan:**
  - Di `employee.service.ts`:
    - Pada `updateEmployee`, hanya ubah `user.isActive` ketika terjadi transisi status masuk/keluar `RESIGNED`/`TERMINATED` (agar blokir keamanan oleh Admin IT tidak tertimpa saat HR mengubah data profil rutin).
    - Saat offboarding (`deleteEmployee` dan transisi ke `RESIGNED`/`TERMINATED`), hapus sesi aktif di `core.sessions` (`tx.session.deleteMany`), lalu cek `AssetAssignment` (`returnedAt: null`) dan `Credential` (`picEmployeeId`) untuk mengirim `Notification` ke pengguna ber-role `admin_it`. Sesuaikan mock `employee-lifecycle.service.test.ts` bila diperlukan.
  - Di `user.actions.ts`:
    - Pada `toggleUserStatusAction`, hapus seluruh `core.sessions` saat `isActive === false`.
    - Blokir non-`super_admin` (`admin_it`) dari menetapkan, mengubah, menonaktifkan, atau mereset kata sandi pengguna dengan peran `admin_hr`.
    - Pindahkan pengecekan `activeSuperAdminCount` ke dalam `prisma.$transaction` (di `toggleUserStatusAction` dan `updateUserRolesSysAction`) dan sanitasi pesan error di blok `catch` agar tidak membocorkan detail internal DB.
- **Verifikasi:** `pnpm exec vitest run apps/hris/src/server/services/employee-lifecycle.service.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 4 — Guard `isActive` di Layout SysMgmt & Cegah Eskalasi di `role.actions.ts`
- **File Target (2 file):**
  1. `apps/sysmgmt/src/app/(app)/layout.tsx`
  2. `apps/sysmgmt/src/server/actions/role.actions.ts`
- **Perubahan:**
  - Di `layout.tsx`, panggil `getAuthContext(session.user.id)` dan redirect ke `/login` bila `!authCtx || !userProfile || !userProfile.isActive`.
  - Di `role.actions.ts`, cegah aktor non-`super_admin` mengubah atau mereset peran yang memiliki izin `hris.*` (seperti `admin_hr`) serta cegah pemberian izin yang tidak dimilikinya atau berskop `hris.*` pada `updateRolePermissionsAction`, `batchUpdateRoleMatrixAction`, dan `resetRolePermissionsToDefaultAction`; selaraskan audit `batchUpdateRoleMatrixAction` dengan `validPermissions` yang tersimpan; serta sanitasi pesan error di blok `catch`.
- **Verifikasi:** `pnpm exec vitest run apps/sysmgmt/src/server/actions/role.actions.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 5 — Guard `getAuthContext` & `isActive` di Dashboard & Halaman Pengguna SysMgmt
- **File Target (2 file):**
  1. `apps/sysmgmt/src/app/(app)/dashboard/page.tsx`
  2. `apps/sysmgmt/src/app/(app)/pengguna/page.tsx`
- **Perubahan:**
  - Tambahkan verifikasi `getAuthContext(session.user.id)` dan `userProfile?.isActive` di kedua halaman (redirect ke `/login` bila tidak aktif/invalid).
  - Di `pengguna/page.tsx`, ganti pengecekan gerbang role-key hardcode (`super_admin`/`admin_it`) dengan permission `@pspk/rbac` (`sysmgmt.user.read:all` / `sysmgmt.role.read:all`).
- **Verifikasi:** `pnpm typecheck`, `pnpm lint`.

### Task 6 — Keamanan Upload/Download Dokumen & `getNextDocumentCodeAction`
- **File Target (2 file):**
  1. `apps/sysmgmt/src/server/actions/document.actions.ts`
  2. `apps/sysmgmt/src/app/api/documents/[versionId]/download/route.ts`
- **Perubahan:**
  - Di `document.actions.ts`:
    - Tambahkan `getAuthenticatedUser()` + pemeriksaan hak baca/kelola dokumen pada `getNextDocumentCodeAction`.
    - Tolak file dengan `file.type` kosong (`""`) dan tambahkan pengecekan magic-bytes sesuai MIME yang diizinkan (PDF, Office OpenXML ZIP untuk DOCX/XLSX, OLE2 compound untuk DOC/XLS, PNG, JPEG, dan validasi non-biner untuk `text/plain`).
    - Baca batas ukuran upload dari `SystemSetting` (`system.max_upload_mb`, fallback 25 MB).
    - Cegah `admin_hr` (tanpa `sysmgmt.document.manage:all`) mengubah `visibility` menjadi `IT_ONLY` di `updateDocumentMetadataAction`.
    - Bungkus mutasi + `writeAudit(..., tx)` di dalam `prisma.$transaction`, pindahkan pembacaan `versionNo` terakhir ke dalam transaksi, gunakan `extractClientIp`, dan sanitasi pesan error di blok `catch`.
  - Di `download/route.ts`:
    - Wajibkan `getAuthContext` + izin `@pspk/rbac` (`sysmgmt.document.read:*`) selain cek visibilitas `canUserViewDocument`.
    - Sanitasi `version.fileName` pada header `Content-Disposition`, tambahkan `X-Content-Type-Options: nosniff`, batasi `?preview=true` (`inline`) hanya untuk PDF/PNG/JPEG, tambahkan `cancel() { file.stream.destroy(); }`, dan gunakan `extractClientIp`.
- **Verifikasi:** `pnpm exec vitest run apps/sysmgmt/src/server/queries/document.queries.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 7 — Cegah Kebocoran Metadata IDOR di `generateMetadata`
- **File Target (2 file):**
  1. `apps/sysmgmt/src/app/(app)/dokumen/[id]/page.tsx`
  2. `apps/sysmgmt/src/app/(app)/aset/[id]/page.tsx`
- **Perubahan:**
  - Di kedua `generateMetadata`, verifikasi `getSession` + `getAuthContext` + hak akses (`sysmgmt.document.read:*` + visibilitas untuk dokumen; `sysmgmt.asset.read:all` + modul aktif untuk aset) sebelum mengambil judul/kode dokumen atau nama/tag aset; kembalikan judul generik bila belum login atau tidak berhak.
- **Verifikasi:** `pnpm typecheck`, `pnpm lint`.

### Task 8 — Race Condition & Audit Transaksional Aset + Keamanan Endpoint Gambar Aset
- **File Target (2 file):**
  1. `apps/sysmgmt/src/server/actions/asset.actions.ts`
  2. `apps/sysmgmt/src/app/api/assets/images/[...path]/route.ts`
- **Perubahan:**
  - Di `asset.actions.ts`:
    - Pindahkan pengecekan status pada `checkoutAssetAction` dan `checkinAssetAction` ke dalam `prisma.$transaction` dengan `updateMany` bersyarat (`status: { not: "ASSIGNED" }` / `returnedAt: null`) dan cek `count === 0`.
    - Pastikan seluruh mutasi membungkus `writeAudit(..., tx)` di dalam transaksi.
    - Tambahkan filter `deletedAt: null` saat memvalidasi pegawai penerima aset dan sanitasi error di `formatAssetErrorMessage`.
  - Di `images/[...path]/route.ts`:
    - Ubah `Cache-Control` dari `public` menjadi `private, max-age=86400`, tambahkan `X-Content-Type-Options: nosniff`, tambahkan `cancel() { file.stream.destroy(); }`, dan hapus fallback role-key hardcode.
- **Verifikasi:** `pnpm exec vitest run apps/sysmgmt/src/server/queries/asset.queries.test.ts apps/sysmgmt/src/server/actions/asset.actions.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 9 — Audit Transaksional Kredensial & Validasi PIC + Lisensi
- **File Target (2 file):**
  1. `apps/sysmgmt/src/server/actions/credential.actions.ts`
  2. `apps/sysmgmt/src/server/actions/license.actions.ts`
- **Perubahan:**
  - Di `credential.actions.ts`: bungkus mutasi + `writeAudit(..., tx)` di dalam `prisma.$transaction`, validasi `picEmployeeId` (pegawai ada, `deletedAt: null`, status aktif), dan sanitasi pesan error di `formatCredentialErrorMessage`.
  - Di `license.actions.ts`: bungkus mutasi + `writeAudit(..., tx)` di dalam `prisma.$transaction`, tambahkan validasi `seatsUsed <= seatsTotal` di `createLicenseAction` & `updateLicenseAction` (menjaga tetap 2 file; pertahankan izin `sysmgmt.license.manage:all` pada `revealLicenseKeyAction` karena `sysmgmt.license.reveal:all` belum ada di `@pspk/rbac`), dan sanitasi `formatLicenseErrorMessage`.
- **Verifikasi:** `pnpm exec vitest run apps/sysmgmt/src/server/queries/credential.queries.test.ts apps/sysmgmt/src/server/queries/license.queries.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 10 — Audit Transaksional Pengaturan & Penyempurnaan `audit-masking.ts`
- **File Target (2 file):**
  1. `apps/sysmgmt/src/server/actions/settings.actions.ts`
  2. `apps/sysmgmt/src/lib/audit-masking.ts`
- **Perubahan:**
  - Di `settings.actions.ts`: bungkus mutasi master data, preferensi sistem, dan pengaturan timesheet bersama `writeAudit(..., tx)` di dalam `prisma.$transaction(async (tx) => ...)`, serta sanitasi pesan error di blok `catch`.
  - Di `audit-masking.ts`: perbaiki pola `/pin/i` menjadi `/\bpin\b/i` agar `isPinned` tidak ikut tersensor, serta tambahkan pola masking untuk `bpjs`, `passport`, `kitas`, `license_?key`, `gross_?amount`, `net_?amount`, `pph21`, dan `hourly_?rate`.
- **Verifikasi:** `pnpm exec vitest run apps/sysmgmt/src/server/queries/settings.queries.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 11 — Perbaikan Relasi Skema DB & Parity `sync-prod.ts`
- **File Target (2 file):**
  1. `packages/db/prisma/schema/hris.prisma` *(plus generate Prisma migration baru bila ada perubahan kolom/index)*
  2. `packages/db/src/sync-prod.ts`
- **Perubahan:**
  - Di `hris.prisma`: ubah relasi `EmploymentHistory.position` / `department` dari `onDelete: SetNull` pada kolom non-null menjadi non-nullable dengan `onDelete: Restrict`, dan tambahkan `@@index([deletedAt, status])` pada model `Employee`.
  - Di `sync-prod.ts`: tambahkan sinkronisasi idempoten master data dasar `sysmgmt` (`DocumentCategory`, `AssetType`, `AssetLocation`) tanpa menimpa data yang sudah diubah admin, serta sesuaikan mock di `packages/db/src/sync-prod.test.ts`.
- **Verifikasi:** `pnpm db:generate`, `pnpm exec vitest run packages/db/src/sync-prod.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 12 — Fitur SysMgmt: Undang / Tambah Pengguna Baru (`/pengguna`)
- **File Target (2 file):**
  1. `apps/sysmgmt/src/server/actions/user.actions.ts`
  2. `apps/sysmgmt/src/components/users/user-management-table.tsx`
- **Perubahan:**
  - Tambahkan `inviteUserAction` (validasi email unik, cegah non-`super_admin` menugaskan `super_admin` atau `admin_hr`, buat `User` dengan kata sandi sementara acak via `password.service.ts`, buat `Account` provider `credential`, set `mustChangePassword: true`, tetapkan `UserRole`, dan catat `writeAudit(..., tx)`).
  - Tambahkan dialog **"Tambah / Undang Pengguna"** di `UserManagementTable` yang menampilkan kata sandi sementara sekali salin setelah berhasil dibuat.
- **Verifikasi:** `pnpm typecheck`, `pnpm lint`, dan unit test untuk `inviteUserAction`.

### Task 13 — Fitur SysMgmt: Cetak BAST & Ekspor CSV Inventaris Aset (`/aset`)
- **File Target (2 file):**
  1. `apps/sysmgmt/src/components/assets/asset-detail-view.tsx`
  2. `apps/sysmgmt/src/components/assets/asset-list-view.tsx`
- **Perubahan:**
  - Di `asset-detail-view.tsx`, tambahkan tombol/tampilan cetak **Berita Acara Serah Terima (BAST)** untuk riwayat penugasan aset (`window.print()` dengan layout cetak `@media print` yang rapi).
  - Di `asset-list-view.tsx`, lengkapi menu **Excel / Ekspor** yang sudah ada dengan opsi **"Ekspor CSV (Halaman Aktif)"** sesuai daftar yang tampil/filter aktif (dengan sanitasi formula CSV agar aman dibuka di Excel).
- **Verifikasi:** `pnpm typecheck`, `pnpm lint`.

### Task 14 — Perbaikan Prefix Tag Aset & CSPRNG Shuffle Password
- **File Target (2 file):**
  1. `apps/sysmgmt/src/server/queries/asset.queries.ts`
  2. `apps/sysmgmt/src/server/services/password.service.ts`
- **Perubahan:**
  - Di `asset.queries.ts`, seragamkan prefix `PSPK-NONIT-YYYY-XXXX` pada `getNextAssetTag` sesuai komentar/spesifikasi & unit test.
  - Di `password.service.ts`, ganti `.sort(() => Math.random() - 0.5)` dengan Fisher-Yates shuffle menggunakan `crypto.randomInt`.
- **Verifikasi:** `pnpm exec vitest run apps/sysmgmt/src/server/queries/asset.queries.test.ts apps/sysmgmt/src/server/actions/asset.actions.test.ts`, `pnpm typecheck`, `pnpm lint`.

### Task 15 — Verifikasi Sinkronisasi Akhir & Pengujian Penuh
- **Aktivitas:**
  - Verifikasi silang ulang alur HRIS ↔ SysMgmt (offboarding menonaktifkan sesi tanpa tertimpa edit HR, `admin_it` tidak bisa eskalasi ke `admin_hr`, `audit-masking`, dan `sync-prod`).
  - Jalankan verifikasi lengkap: `pnpm typecheck`, `pnpm lint`, `pnpm test`, dan `pnpm build`.
