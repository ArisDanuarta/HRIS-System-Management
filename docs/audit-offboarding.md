# Audit Teknis Pra-Implementasi Fitur Offboarding (`Task 0`)

Tanggal audit: 18 Desember 2026  
Cakupan: Hanya audit (tanpa perubahan kode sumber). Mengacu pada spesifikasi [rancangan-offboarding-pspk-hris.md](rancangan-offboarding-pspk-hris.md) (v1.3) dan rencana [2026-12-18-offboarding-karyawan.md](superpowers/plans/2026-12-18-offboarding-karyawan.md).

---

## 1. Audit Query & Service yang Memakai `Employee.status` / `deletedAt`

| Berkas | Baris | Filter saat ini | Perilaku untuk `RESIGNED` / `TERMINATED` | Tindak lanjut (Task) |
| --- | --- | --- | --- | --- |
| `apps/hris/src/server/queries/org-chart.queries.ts` | 42, 82 | `deletedAt: null, status: { not: "TERMINATED" }` | `TERMINATED` tersaring, namun **`RESIGNED` masih muncul** di bagan organisasi dan hitungan `directReports` | Task 13: periksa apakah `RESIGNED` harus ikut dikeluarkan (`notIn: ["RESIGNED", "TERMINATED"]`) |
| `apps/hris/src/server/services/payroll.service.ts` | 222–225 | `status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] }` OR (`status: { in: ["RESIGNED", "TERMINATED"] }` AND `endDate: { gte: periodStart, lte: periodEnd }`) | Aman: karyawan berhenti tetap masuk payroll bulan terakhirnya jika `Employee.endDate` terisi | Task 3 & 9: pastikan `applyEmployeeExit` selalu mengisi `Employee.endDate` |
| `apps/hris/src/server/queries/employee.queries.ts` | 77–87, 178–198 | `CURRENT` = `ACTIVE/PROBATION/ON_LEAVE`; `INACTIVE` = `RESIGNED/TERMINATED` | Sudah memisahkan pegawai aktif dan nonaktif | Task 13: tampilkan label sesuai `OffboardingType` |
| `apps/hris/src/server/queries/talent-pool.queries.ts` | 534, 1299 | `RESIGNED`, `TERMINATED` → kategori `'ALUMNI'` | Sudah tepat: alumni tetap dapat dicari di CV Vault | Tidak diubah (verifikasi regresi di Task 13) |
| `apps/hris/src/server/queries/attendance.queries.ts` | 127 | `status: { in: ["ACTIVE", "PROBATION"] }` | `RESIGNED`/`TERMINATED` tidak masuk rekap aktif | Aman |
| `apps/hris/src/server/queries/dashboard/hr-dashboard.ts` | 88, 98, 112–137 | Metrik aktif: `["ACTIVE", "PROBATION"]`; `expiringContracts`: `contract.status = "ACTIVE"` & `employee.deletedAt = null` | Saat pegawai memiliki kontrak `ACTIVE` dan status belum dinonaktifkan (mis. kasus `CONTRACT_END` berjalan), kontrak tetap muncul di widget | Task 13: integrasikan widget pengingat kontrak dan tandai jika sudah punya kasus `CONTRACT_END` |
| `apps/hris/src/server/queries/dashboard/manager-dashboard.ts` | 101 | `status: { in: ["ACTIVE", "PROBATION"] }` | `RESIGNED`/`TERMINATED` tersaring | Aman |
| `apps/hris/src/server/queries/dashboard/out-of-office.queries.ts` | 83, 117 | `status: { in: ["ACTIVE", "PROBATION"] }` | `RESIGNED`/`TERMINATED` tersaring | Aman |
| `apps/hris/src/server/queries/calendar.queries.ts` | 77–115 | `leaveRequest.status = "APPROVED"` tanpa filter `employee.status` | Cuti yang sudah disetujui untuk pegawai `RESIGNED`/`TERMINATED` di bulan berjalan masih muncul di kalender | Task 13: evaluasi apakah cuti mendatang pasca-berhenti perlu disaring |
| `apps/hris/src/server/queries/payroll-settings.queries.ts` | 211, 430, 630 | `status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] }` | `RESIGNED`/`TERMINATED` tersaring | Aman |
| `apps/hris/src/server/services/performance.service.ts` | 28 | `status: { in: ["ACTIVE", "PROBATION"] }` | `RESIGNED`/`TERMINATED` tidak dibuatkan review baru | Aman |
| `apps/hris/src/server/queries/performance.queries.ts` | 535 | `defaultManager`: `currentPosition.title` mengandung `"Kepala"` tanpa filter `status` & `deletedAt` | **Temuan:** berisiko memilih mantan pegawai jika posisi pernah diisi pegawai nonaktif | Task 13 / laporan saran |
| `apps/hris/src/server/services/employee.service.ts` | 211–285, 960–1577, 1578–1650 | `updateEmployee` dan `deleteEmployee` menonaktifkan `User.isActive`, hapus `Session`, hentikan kontrak, panggil `notifyAdminItOnEmployeeOffboarding` | Jalur manual saat ini bisa memilih `RESIGNED` bebas dan `deleteEmployee` memakai `new Date()` | Task 3: ekstrak `applyEmployeeExit`, tambah penjaga kasus aktif & aturan entri historis |
| `apps/hris/src/server/services/broadcast-email.service.ts` | 183, 281, 295, 309, 322 | `status: "ACTIVE"` | Hanya mengirim ke pegawai `ACTIVE` | Aman |
| `apps/hris/src/server/services/timesheet-guard.ts` | 61 | `status: "ACTIVE"` pada kontrak | Hanya mengecek kontrak aktif | Aman |

**Catatan khusus Prisma Client cache (`packages/db/src/index.ts:6–28`):**  
Fungsi `isOutdated(client)` memeriksa keberadaan model/field di `_runtimeDataModel` agar Next.js dev mode tidak memakai cache `PrismaClient` lama. Saat menambahkan model offboarding di Task 2, tambahkan pengecekan model baru (mis. `!c.offboardingCase`) di `isOutdated` bila diperlukan.

---

## 2. Audit Dropdown / Pemilih Pegawai Lintas Modul

| Modul / Berkas | Fungsi & baris | Filter saat ini | Temuan |
| --- | --- | --- | --- |
| **Karyawan (Atasan)** (`employee.queries.ts`) | `getManagersList` (581–585) | `status: "ACTIVE", deletedAt: null` | Mantan pegawai (`RESIGNED`/`TERMINATED`) tidak muncul |
| **Cuti** (`leave.queries.ts`) | `getAllEmployeesLeaveBalances` (371–376) | `status: "ACTIVE", deletedAt: null` | Mantan pegawai tidak muncul |
| **Timesheet** (`timesheet.queries.ts`, `timesheet.actions.ts`) | `getEligibleReviewers` (474–495), `validateSelectedReviewers` (130–135) | `status: "ACTIVE"` + `user.isActive: true` | Mantan pegawai tidak muncul |
| **Kinerja** (`performance.queries.ts`, `performance.actions.ts`) | `getPerformanceReviewsByPeriod` (200+), `openPeriod` notif (100–106) | Notif: `status: { in: ["ACTIVE", "PROBATION"] }, deletedAt: null`. Query review menampilkan data historis per periode | Mantan pegawai tidak menerima notif periode baru; review historis tetap tampil per periode |
| **Kalender** (`calendar.queries.ts`) | `getWorkCalendarEvents` (67–115) | Tidak ada dropdown pegawai; filter divisi memakai `leaveRequest.status = "APPROVED"` | Perlu perhatian: cuti `APPROVED` milik mantan pegawai tidak otomatis dibatalkan saat offboarding (Task 11/13) |
| **Broadcast** (`broadcast.actions.ts`) | `getBroadcastFormData` (82, 114) | `status: "ACTIVE"` | Mantan pegawai tidak muncul |
| **Rekrutmen** (`recruitment.queries.ts`, `recruitment.service.ts`) | `getActiveInterviewerOptions` (796–797), validasi reviewer (802, 883) | `deletedAt: null, status: "ACTIVE"` | Mantan pegawai tidak muncul |
| **System Management — Aset** (`asset.queries.ts`) | `getActiveEmployeesForAssignment` (339–343) | `status: "ACTIVE", deletedAt: null` | Mantan pegawai tidak muncul |
| **System Management — Kredensial** (`credential.queries.ts`) | `getActiveEmployeesForPic` (297–302) | `status: "ACTIVE", deletedAt: null` | Mantan pegawai tidak muncul |

**Kesimpulan bagian 1 & 2:** Mayoritas dropdown sudah menyaring `status: "ACTIVE"` sehingga mantan pegawai tidak muncul. Titik paling rawan adalah `org-chart.queries.ts` (masih menampilkan `RESIGNED`), `performance.queries.ts:535` (`defaultManager` tanpa filter status), dan cuti `APPROVED` masa depan milik mantan pegawai di `calendar.queries.ts`.

---

## 3. Versi Library Terpasang, Dokumentasi Next.js, & Konfigurasi `apps/hris`

- **Next.js:** `16.3.5` (`apps/hris/package.json`)
- **Prisma & `@prisma/client`:** `^5.22.0` (`packages/db/package.json`)
- **Better Auth:** `^1.2.9` (`packages/db/package.json`, `packages/auth/package.json`)
- **PDF library terpasang:** `pdfkit` `^0.20.2` dan `@types/pdfkit` `^0.17.7` (`apps/hris/package.json`). Tidak ada `pdf-lib` atau `sharp` (sesuai v1.3, tidak dipasang).

**Dokumentasi Next.js lokal (`apps/hris/node_modules/next/dist/docs/`):**
- Mutasi & Server Actions: `01-app/01-getting-started/07-mutating-data.md` — Server Actions dijalankan lewat `POST`, wajib memvalidasi autentikasi dan otorisasi di dalam setiap fungsi.
- Route Handlers: `01-app/01-getting-started/15-route-handlers.md` — mendukung `GET`, `POST`, dst. pada `route.ts` di dalam `app/`.
- `forbidden()`: `01-app/03-api-reference/04-functions/forbidden.md` — membutuhkan `experimental: { authInterrupts: true }` di `next.config.ts`.

**Temuan penting dari `apps/hris/next.config.ts`:**
1. `experimental.authInterrupts` **belum diaktifkan**. Halaman eksisting di `apps/hris/src/app/(app)/` menggunakan `redirect("/forbidden")` (mis. `pengumuman/[id]/page.tsx:186`, `slip-gaji/page.tsx:32`) atau merender pesan akses ditolak. Halaman offboarding di Task 10–12 sebaiknya mengikuti pola `redirect("/forbidden")` agar konsisten dan tidak butuh ubahan `next.config.ts`.
2. `experimental.serverActions.bodySizeLimit` disetel `"2mb"`. Karena rancangan mewajibkan unggahan surat resign maksimal **5 MB** (Task 8), unggahan **wajib** memakai Route Handler (seperti pola `/api/broadcast/upload-attachment` atau `/api/lamar/[slug]/submit`), bukan Server Action `FormData`, atau perlu menaikkan `bodySizeLimit`. Memakai Route Handler untuk upload dokumen offboarding lebih aman dan tidak mengganggu batas Server Action modul lain.

---

## 4. Signature API Inti yang Akan Dipakai Ulang

### 4.1 Audit Log (`packages/db/src/audit.ts`)
```ts
export type AuditLogInput = {
  actorUserId?: string | null;
  actorEmail: string;
  app: "hris" | "sysmgmt" | "system";
  action: "CREATE" | "UPDATE" | "DELETE" | "LOGIN" | "LOGOUT" | "LOGIN_FAILED" | "EXPORT" | "VIEW_SENSITIVE" | "PERMISSION_CHANGE" | "IMPORT" | string;
  entityType: string;
  entityId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
};

export async function writeAudit(
  data: AuditLogInput,
  tx?: Prisma.TransactionClient | PrismaClient,
): Promise<void>
```
Catatan: `writeAudit` menangkap error internal agar tidak menggagalkan transaksi utama.

### 4.2 Storage (`packages/storage/src/`)
- `getStorageProvider(): StorageProvider` (`index.ts:9`), default membaca `STORAGE_DRIVER` (`"local"` → `LocalDiskStorage`).
- `LocalDiskStorage` (`local.ts:22–153`) menolak `..`, null byte, path absolut, dan akses di luar `baseDir`.
- Interface `StorageProvider` (`types.ts:19–25`):
  - `put(key: string, body: Buffer | Readable, opts: { contentType: string }): Promise<{ key: string; size: number; sha256: string }>`
  - `get(key: string): Promise<{ stream: Readable; size: number; contentType?: string }>`
  - `getBuffer(key: string): Promise<Buffer>`
  - `delete(key: string): Promise<void>`
  - `exists(key: string): Promise<boolean>`
- Endpoint baca file terproteksi: `apps/hris/src/app/api/documents/[...path]/route.ts` (`checkDocumentAccess(key, authCtx)`). Untuk Task 8, tambahkan cabang `if (key.startsWith("offboarding/"))`.

### 4.3 Autentikasi & Sesi (`packages/auth/src/session.ts`)
- `getSession(headers: Headers)` (`session.ts:8–10`)
- `getAuthContext(userId: string): Promise<AuthContext | null>` (`session.ts:16–89`) — mengembalikan `null` jika `!user || !user.isActive`; memetakan `roles: string[]`, `permissions: Set<string>`, dan `employeeId: string | null`.
- `getUserProfile(userId: string)` (`session.ts:94–210`) — catatan: `getUserProfile` tidak memfilter `isActive` sendiri karena bergantung pada pemeriksaan `getAuthContext` dan penghapusan tabel `Session` saat akun dinonaktifkan.

### 4.4 Pengembalian Aset (`apps/sysmgmt/src/server/actions/asset.actions.ts:491–576`)
- `checkinAssetAction(rawInput: CheckinAssetInput)` (`491–576`):
  - Memanggil `getActorInfo()` (default mensyaratkan `"sysmgmt.asset.write:all"`), `assertAssetModuleEnabled("asset_assignment")`, dan `assertAssetModuleEnabled("asset_management")`.
  - Validasi Zod `checkinAssetSchema`: `{ assignmentId, returnedAt?, conditionIn?, nextStatus, notes? }`.
  - Dalam `prisma.$transaction`:
    1. `tx.assetAssignment.findUnique({ where: { id: parsed.assignmentId }, include: { asset: true, employee: { select: { fullName: true } } } })`
    2. `tx.assetAssignment.updateMany({ where: { id: existingAssignment.id, returnedAt: null }, data: { returnedAt: returnDate, conditionIn: parsed.conditionIn || "Baik / Lengkap", notes } })` → cek `updated.count === 0` untuk mencegah *double-checkin*.
    3. `tx.asset.update({ where: { id: existingAssignment.assetId }, data: { status: parsed.nextStatus } })`
    4. `writeAudit(..., tx)`
- Untuk Task 7, inti langkah 1–3 diekstrak ke `packages/db/src/assets.ts` (`returnAssetAssignment(tx, ...)`).

### 4.5 Notifikasi (`apps/hris/src/server/services/notification.service.ts`)
- `createNotification(input: CreateNotificationInput)`
- `createNotificationForRole(roleKey: string, input: Omit<CreateNotificationInput, "userId">)`
- `createNotificationForEmployeeManager(employeeId: string, input: Omit<CreateNotificationInput, "userId">)`
- `CreateNotificationInput.category` saat ini: `"LEAVE" | "ATTENDANCE" | "PAYROLL" | "CONTRACT" | "PERFORMANCE" | "SYSTEM"`. Perlu ditambah `"OFFBOARDING"` di Task 13 (atau lebih awal di Task 6 agar tidak error tipe). Kolom database `core.notifications.category` bertipe `String`, sehingga tidak perlu migrasi database.

### 4.6 Sinkronisasi RBAC (`packages/db/src/sync-prod.ts` & `packages/db/prisma/seed.ts`)
- `syncProductionData(prisma)` membaca `PERMISSIONS` dan `SYSTEM_ROLES` dari `@pspk/rbac`.
- Penting untuk Task 1: `syncProductionData` menyertakan mekanisme perlindungan kustomisasi role lewat `AuditLog` (`PERMISSION_CHANGE`), namun tetap menautkan *permission* baru yang baru saja dibuat di database (`permissionsCreated`) ke role default di `SYSTEM_ROLES`. Jadi menambahkan 4 permission baru ke `PERMISSIONS` dan `SYSTEM_ROLES` otomatis aman saat `seed` maupun `sync:prod`.

---

## 5. Hasil Pengujian Alur Penuh & Verifikasi Lintas Peran (`Task 14`)

Tanggal verifikasi: 21 Desember 2026

### 5.1 Tes Integrasi Alur Penuh (`offboarding-flow.test.ts`)
- Menguji alur lengkap secara otomatis pada lapisan layanan dan server action (`apps/hris/src/server/services/offboarding/offboarding-flow.test.ts`):
  1. **Alur `DELEGATED` penuh:** karyawan mengajukan resign (aturan 30 hari) -> atasan konfirmasi -> HR setuju (checklist fasilitas terbentuk) -> serah terima terverifikasi -> aset dikembalikan oleh HR -> item kredensial & akun dikonfirmasi Admin IT -> umpan balik & exit interview selesai -> pengesah akhir menyetujui -> cron mencabut akses dan menutup kasus secara idempoten.
  2. **Alur `HR_DIRECT`, tanpa atasan, keberatan atasan, lewati syarat dengan alasan, pencabutan akses terpisah, dan pembatalan:**
     - Karyawan tanpa atasan langsung masuk `PENDING_HR`.
     - Keberatan atasan dicatat (`MANAGER_OBJECTION`) dan kasus tetap berlanjut ke HR tanpa menahan pengajuan.
     - Ketika tanggal terakhir bekerja lewat sementara syarat belum lengkap, cron tetap mencabut akses login (`exitAppliedAt` terisi, `User.isActive = false`, sesi dihapus) tanpa menutup kasus.
     - HR melewati serah terima, umpan balik, dan exit interview dengan alasan tertulis, lalu mengesahkan lewat `HR_DIRECT`; cron berikutnya menutup kasus menjadi `COMPLETED` tanpa menjalankan `applyEmployeeExit` dua kali.
     - Pembatalan kasus mencatat alasan dan membebaskan karyawan untuk pengajuan baru.

### 5.2 Pengujian Live E2E Terhadap Dev Server & PostgreSQL Lokal (44/44 Asersi Lulus)
Pengujian dijalankan langsung terhadap `http://localhost:3001` (HRIS), `http://localhost:3002` (System Management), dan PostgreSQL lokal menggunakan persona uji terisolasi (seluruh data uji dibersihkan kembali setelah selesai):
- **Kontrol akses rute per peran (Better Auth):**
  - Staf biasa: `/resign-saya` (`200`), ditolak (`-> /forbidden`) di `/persetujuan-offboarding`, `/offboarding`, dan `/offboarding/tugas-it`.
  - Atasan (`manager`): `/persetujuan-offboarding` (`200`), ditolak di `/offboarding`.
  - Admin HR: `/offboarding` (`200`) & `/dashboard` (`200`, widget Kontrak akan berakhir tampil), ditolak di `/offboarding/tugas-it`.
  - Admin IT: `/offboarding/tugas-it` (`200`), ditolak di `/offboarding`.
  - Calon pengesah (staf biasa): sebelum ditunjuk ditolak di `/persetujuan-offboarding` (`-> /forbidden`); setelah ditunjuk menjadi `finalApproverId` langsung dapat membuka `/persetujuan-offboarding` dan detail kasus (`200`).
- **Dokumen & keamanan berkas:** unggah PDF valid via `POST /api/offboarding/documents` (`201`), unggah `.pdf` palsu ditolak validasi *magic bytes* (`400`); akses `/api/documents/offboarding/...` diizinkan untuk pemilik, atasan, dan HR (`200`), ditolak untuk staf lain dan Admin IT (`403`).
- **Kerahasiaan data lintas peran:**
  - Halaman detail atasan menampilkan aksi Konfirmasi & Catat keberatan (tanpa tombol Tolak), tanpa Umpan Balik maupun Exit Interview.
  - Halaman Pengesah Akhir menampilkan Umpan Balik tanpa membocorkan Exit Interview dan catatan pewawancara HR.
  - Halaman Tugas IT hanya menampilkan item kredensial & akun tanpa `passwordEnc` maupun data rahasia kasus.
  - PDF Exit Interview hanya bisa diunduh Admin HR (`200`, header `%PDF-`), ditolak untuk atasan & pengesah (`403`). PDF Exit Clearance diizinkan untuk atasan (`200`) dan ditolak untuk Admin IT (`403`).
- **Integrasi lintas modul:** profil karyawan menampilkan badge "Offboarding Berjalan" (tombol Nonaktifkan terkunci), halaman Aset System Management (`:3002/aset`) menampilkan badge "Terkait offboarding", dan Bagan Organisasi (`/karyawan/struktur`) tidak menampilkan pegawai `RESIGNED` maupun `TERMINATED`.
- **Cron harian live (`/api/cron/offboarding-daily`):** token salah ditolak (`401`), token benar mencabut akses & menutup kasus `APPROVED` (`200`), tetap mencabut akses kasus `CONTRACT_END` belum lengkap tanpa menutup kasusnya, bersifat idempoten saat dijalankan ulang, `User.isActive = false`, sesi aktif `0`, cookie sesi lama diarahkan ke `/login`, dan label profil `CONTRACT_END` tampil sebagai "Kontrak Berakhir".

### 5.3 Catatan Pengujian Visual Browser (360px & 1366px)
- Inspeksi visual interaktif melalui otomasi Google Chrome lokal belum dapat dijalankan karena fitur remote debugging Chrome (`DevToolsActivePort`) sedang tidak aktif di perangkat saat pengujian.
- Seluruh komponen telah dirancang mengikuti tata letak responsif (tabel berubah menjadi kartu pada layar kecil, target sentuh minimal 44px, serta pratinjau watermark CSS non-blocking). Disarankan melakukan inspeksi visual singkat di browser pada viewport 360px, 768px, dan 1366px sebelum fitur digunakan nyata.
