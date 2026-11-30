# Timesheet v2 (Input Langsung di Web/PWA) Implementation Plan

> **Untuk implementer:** Gunakan skill `executing-plans` atau `subagent-driven-development` untuk mengerjakan rencana ini **satu tahap per sesi/respon** sesuai instruksi pengguna. Gunakan checkbox (`- [ ]`) untuk melacak progres.

**Goal:** Merombak modul Timesheet PSPK dari pola tautan *Google Spreadsheet* menjadi sistem pencatatan entri jam kerja harian langsung di Web/PWA beserta lampiran bukti, alur persetujuan/revisi multi-atasan dengan jejak audit event, monitoring organisasi HR, dan integrasi penuh ke payroll & slip gaji sambil tetap mempertahankan kompatibilitas *read-only* data lama (`SPREADSHEET`).

**Architecture:**
- Menambahkan entitas `TimesheetEntry`, `TimesheetEntryAttachment`, dan `TimesheetReviewEvent` ke schema `hris`, serta memperluas `TimesheetSubmission`, `TimesheetReviewer`, dan `Payslip` (termasuk partial unique index `WHERE source = 'ENTRY'` dan check constraints SQL).
- Memisahkan helper kalkulasi periode tanggal murni (`getTimesheetPeriod`) dan pembacaan pengaturan `timesheet.*` di `@pspk/db`, serta memusatkan validasi otorisasi server pada satu guard `requireTimesheetContext`.
- Mengimplementasikan UI mobile-first 3 tab (`/timesheet`), route handler multipart `/api/timesheet/attachments`, halaman review khusus `/timesheet/persetujuan/[submissionId]` dengan tab Monitoring Organisasi, dan pembaruan mesin payroll (`calculatePeriodPayroll`, `getTimesheetValidationForPayroll`, `updatePayslipTimesheet`).

**Tech Stack:** Next.js 16 (App Router, Server Actions, Turbopack), React 19, TypeScript strict, Prisma ORM (PostgreSQL 17 multi-schema), Zod, Tailwind CSS, Vitest, `@pspk/storage`.

**Spec:** [rancangan-timesheet-v2.md](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/docs/rancangan-timesheet-v2.md), [analisis-fitur-timesheet.md](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/docs/audit/analisis-fitur-timesheet.md).

---

## Global Constraints

- **Aturan Eksekusi 1 Tahapan = 1 Respon:** Jangan mengeksekusi beberapa tahap sekaligus dalam satu respon. Selesaikan satu Tahap, verifikasi, laporkan hasil, lalu tunggu persetujuan pengguna sebelum lanjut ke Tahap berikutnya.
- **Diskusi Sebelum Eksekusi:** Setiap keputusan terbuka (Q1–Q8) dan pertanyaan desain harus disepakati pengguna sebelum mulai menulis kode Tahap 0/1.
- **Dilarang Push / Commit Otomatis:** Sesuai `AGENTS.md` §0.1, dilarang menjalankan `git commit` atau `git push` otomatis tanpa instruksi eksplisit pengguna.
- **Bahasa & Tata Bahasa UI Profesional:** Teks UI, pesan error, dan notifikasi memakai **Bahasa Indonesia** dengan tata bahasa profesional dunia kerja (natural, sopan, jelas, tanpa istilah teknis/slang seperti *"ACC"*, *"blocker"*, *"legacy"*, *"snapshot"* di antarmuka pengguna); nama tabel, kolom, variabel, dan komentar teknis dalam **Bahasa Inggris**.
- **Guard Server Wajib:** Setiap server action, route handler, dan query sensitif wajib mengecek `isModuleActive("timesheet")`, `assertCan(ctx, ...)`, dan (untuk aksi staf) kontrak aktif `wageType === "HOURLY"`.
- **Tanggal & Zona Waktu:** Perhitungan periode memakai tanggal murni `YYYY-MM-DD`; standar kantor (`cutoff`, `payroll`, `cron`, `audit`) memakai `Asia/Jakarta` (WIB), sedangkan validasi tanggal lokal entri harian (`BR-02` & `BR-07`) memakai IANA timezone perangkat pegawai (tervalidasi aman di server, fallback `Asia/Jakarta`).
- **Skill Desain UI (`.agents/skills/`):** Sebelum menyentuh komponen UI pada Tahap 1–3, baca skill UI/UX terkait di `.agents/skills/` (`ui-ux-pro-max`, `ui-styling`, `design-taste-frontend`, `modern-web-guidance`) tanpa mengubah design token HRIS PSPK (`#102E50`, `#F2AF3E`, Lora/Rubik).

## Review Focus

1. **Bug Tanggal Cutoff 28 Februari (`getTimesheetPeriod`):** Jika `cutoffDay` diatur ke `28` pada `payrollMonth = 3`, `min(cutoffDay, daysInPrevMonth) + 1` menghasilkan `YYYY-03-01` (bukan `YYYY-02-29`).
2. **Tambah Entri Baru saat Revisi (`BR-08` vs `BR-09`):** Ketika pengajuan berstatus `REVISION_REQUESTED`, staf harus bisa menambah entri baru pada tanggal yang masih kosong dalam rentang `[periodStart, periodEnd]` pengajuan tersebut, bukan hanya mengedit entri yang sudah ada.
3. **Jejak Audit saat `REJECTED` atau `WITHDRAWN`:** Saat `submissionId` dilepas dari entri (`ON` `REJECTED`/`WITHDRAWN`), `TimesheetReviewEvent.meta` harus menyimpan snapshot daftar entri yang pernah diajukan agar histori penolakan tetap terbaca.
4. **Masa Transisi `SPREADSHEET` vs `ENTRY`:** `submitTimesheetAction` harus memblokir pengajuan `ENTRY` baru jika sudah ada pengajuan `SPREADSHEET` aktif/disetujui pada `(employeeId, periodYear, periodMonth)` yang sama agar tidak terjadi ganda di payroll.
5. **Integrasi `revertPayrollPeriod` & Penyesuaian HR:** Saat HR menekan *"Kembalikan ke Draf"* (`revertPayrollPeriod`), slip gaji (`Payslip`) termasuk `hoursAdjusted` di-reset/dihapus kembali bersih ke jam `TimesheetSubmission` asli; riwayat penyesuaian tetap tersimpan di `TimesheetReviewEvent` dan `core.audit_logs`. Saat *"Hitung Ulang"* tanpa revert, slip yang `hoursAdjusted = true` tidak ditimpa.

---

## Peta Tahapan Implementasi (1 Tahap = 1 Respon)

| Tahap | Cakupan Utama | Prasyarat Lanjut |
| :--- | :--- | :--- |
| **Tahap 0** | Konfirmasi keputusan terbuka (Q1–Q8), setting `timesheet.*` di DB & SysMgmt, helper `getTimesheetPeriod` + unit test | Diskusi Q1–Q8 selesai & disepakati pengguna |
| **Tahap 1** | Skema Prisma & migrasi SQL, backfill `SPREADSHEET`/`actionAt`, guard `requireTimesheetContext`, CRUD entri harian, upload lampiran, UI tab *Hari Ini* & *Riwayat* | Tahap 0 lolos test & disetujui pengguna |
| **Tahap 2** | Alur pengajuan (`submit`, `resubmit`, `withdraw`), review multi-atasan (`startReview`, `submitDecision`), `TimesheetReviewEvent`, halaman `/timesheet/persetujuan/[submissionId]`, tab *Monitoring Organisasi*, perbaikan badge & `getEligibleReviewers` | Tahap 1 lolos test + verifikasi UI/mobile & disetujui pengguna |
| **Tahap 3** | Integrasi Payroll (`ENTRY` vs `SPREADSHEET`), blocker deterministik (`REGULAR` only), penyesuaian HR (`hoursAdjusted`), hapus fallback `30000`, update Slip Gaji, Ekspor Excel, Tab Presensi 360, nonaktifkan form spreadsheet baru | Tahap 2 lolos test & disetujui pengguna |
| **Tahap 4** | PWA offline queue (IndexedDB + `public/sw.js`), lampiran offline, timer kerja, kategori/proyek per penilai, pengingat otomatis H-2 cutoff, web push (opsional) | Tahap 3 lolos verifikasi penuh & disetujui pengguna |

---

## Tahap 0: Persiapan, Pengaturan Sistem, & Helper Periode Cutoff

**Tujuan Tahap 0:** Mengunci keputusan bisnis Q1–Q8, menambahkan konfigurasi `timesheet.*` di `core.system_settings` (serta panel pengaturan di `apps/sysmgmt`), dan membangun helper murni `getTimesheetPeriod` + zona waktu dengan unit test penuh.

### Task 0.1: Helper Periode Cutoff & Validasi Waktu (`@pspk/db` / `@pspk/shared`)

**Files:**
- Create: `packages/db/src/timesheet-period.ts`
- Modify: `packages/db/src/index.ts` (re-export `timesheet-period`)
- Test: `packages/db/src/timesheet-period.test.ts`

**Interfaces:**
- Consumes: `PrismaClient` (dari `@pspk/db`) untuk membaca `SystemSetting` kategori `"TIMESHEET"`.
- Produces:
  - `TimesheetPeriod = { payrollYear: number; payrollMonth: number; start: string; end: string }`
  - `TimesheetConfig = { cutoffDay: number; backdateDays: number; maxAttachmentsPerEntry: number; maxAttachmentMb: number; timezone: string }`
  - `getTimesheetPeriod(payrollYear: number, payrollMonth: number, cutoffDay: number): TimesheetPeriod`
  - `getAvailableTimesheetPeriods(referenceDateStr: string, cutoffDay: number, countBack?: number): TimesheetPeriod[]`
  - `getTimesheetConfig(dbClient: PrismaClient): Promise<TimesheetConfig>`

- [x] **Step 1: Tulis unit test yang gagal (RED) di `packages/db/src/timesheet-period.test.ts`**
  - Uji `getTimesheetPeriod(2026, 11, 20)` → `{ start: "2026-10-21", end: "2026-11-20", payrollYear: 2026, payrollMonth: 11 }`.
  - Uji lintas tahun `getTimesheetPeriod(2026, 1, 20)` → `{ start: "2025-12-21", end: "2026-01-20", payrollYear: 2026, payrollMonth: 1 }`.
  - Uji kasus batas `cutoffDay` di Februari non-kabisat (`getTimesheetPeriod(2026, 3, 28)` atau validasi `1 <= cutoffDay <= 27`) tidak menghasilkan tanggal invalid `2026-02-29`.
  - Uji `getTimesheetConfig` mengembalikan default `{ cutoffDay: 20, backdateDays: 2, maxAttachmentsPerEntry: 5, maxAttachmentMb: 10 }` saat tabel `system_settings` kosong.
- [x] **Step 2: Jalankan test untuk memverifikasi kegagalan awal**
  - Run: `pnpm --filter @pspk/db test`
- [x] **Step 3: Implementasikan `packages/db/src/timesheet-period.ts` dan ekspor di `packages/db/src/index.ts`**
  - Gunakan perhitungan tanggal murni berbasis string `YYYY-MM-DD` dan helper `isValidCutoffDay` (`1..27` atau clamping tanggal akhir bulan untuk `28`).
- [x] **Step 4: Jalankan unit test & typecheck**
  - Run: `pnpm --filter @pspk/db test && pnpm --filter @pspk/db typecheck`

### Task 0.2: Konfigurasi `timesheet.*` di System Management (`apps/sysmgmt`)

**Files:**
- Modify: `packages/db/prisma/seed.ts` (seed default `timesheet.cutoff_day`, `timesheet.backdate_days`, `timesheet.max_attachments_per_entry`, `timesheet.max_attachment_mb` pada kategori `TIMESHEET`)
- Modify: `apps/sysmgmt/src/server/queries/settings.queries.ts`
- Modify: `apps/sysmgmt/src/server/actions/settings.actions.ts`
- Modify: UI pengaturan di `apps/sysmgmt/src/components/settings/` (tambahkan kartu/tab Pengaturan Timesheet)
- Test: `apps/sysmgmt/src/server/actions/settings.actions.test.ts`

**Interfaces:**
- Consumes: `getTimesheetConfig` dari `@pspk/db`, `assertCan(ctx, "sysmgmt.settings.manage:all")`, `writeAudit`.
- Produces: Server action `updateTimesheetSettingsAction(input)` dengan validasi Zod dan audit log `SystemSetting`.

- [x] **Step 1: Tulis test untuk `updateTimesheetSettingsAction` (validasi rentang `cutoffDay`, `backdateDays >= 0`, izin `sysmgmt.settings.manage:all`, audit log)**
- [x] **Step 2: Jalankan test untuk verifikasi gagal awal**
- [x] **Step 3: Implementasikan query, action, seed default, dan form UI di `apps/sysmgmt`**
- [x] **Step 4: Verifikasi Tahap 0**
  - Run: `pnpm typecheck && pnpm lint && pnpm test`

---

## Tahap 1: Database Schema, Migrasi, Backfill, Guard Server, & Entri Harian (`/timesheet`)

**Tujuan Tahap 1:** Membangun fondasi database timesheet v2 (tanpa merusak data lama `SPREADSHEET`), mengamankan seluruh akses lewat `requireTimesheetContext`, menyediakan upload lampiran multipart dengan verifikasi magic bytes, serta menghadirkan UI mobile-first tab **Hari Ini** dan **Riwayat**.

### Task 1.1: Skema Prisma, Migrasi SQL Manual, & Backfill

**Files:**
- Modify: `packages/db/prisma/schema/hris.prisma`
- Modify: `packages/db/src/index.ts` (perbarui `isOutdated` untuk model baru & re-export enum `TimesheetSource`, `TimesheetAttachmentType`, `TimesheetEventAction`, `TimesheetStatus`, `ReviewerStatus`)
- Modify: `packages/db/src/modules.ts` (tambahkan `/timesheet/persetujuan/[submissionId]` ke `affectedRoutes` modul `timesheet`)
- Create: `packages/db/prisma/migrations/<timestamp>_add_timesheet_v2_entries_and_events/migration.sql`

**Interfaces:**
- Produces model & enum baru di Prisma Client:
  - Enum: `TimesheetStatus` (`+ WITHDRAWN`), `ReviewerStatus` (`+ REVISION_REQUESTED`), `TimesheetSource` (`SPREADSHEET`, `ENTRY`), `TimesheetAttachmentType` (`FILE`, `IMAGE`, `LINK`), `TimesheetEventAction`.
  - Model: `TimesheetEntry`, `TimesheetEntryAttachment`, `TimesheetReviewEvent`.
  - Perubahan `TimesheetSubmission` (`+ source`, `+ periodStart`, `+ periodEnd`, `+ totalMinutes`, `+ revisionCount`, `spreadsheetUrl?`), `TimesheetReviewer` (gabung `reviewedAt` → `actionAt`), `Payslip` (`+ timesheetSubmissionId`, `+ hoursAdjusted`, `+ originalTotalHours`, `+ hoursAdjustmentNote`, relasi `timesheetSubmission`).

- [x] **Step 1: Perbarui `packages/db/prisma/schema/hris.prisma` sesuai rancangan §5.1–§5.3 + relasi `Payslip.timesheetSubmission`**
- [x] **Step 2: Buat migrasi Prisma (`--create-only`) lalu tambahkan constraint SQL manual & backfill pada file `migration.sql`:**
  - Partial unique index `timesheet_submissions_one_active_per_period` (`WHERE source = 'ENTRY' AND status IN ('PENDING','IN_REVIEW','REVISION_REQUESTED','APPROVED')`).
  - `CHECK` constraint `timesheet_entries_duration_chk` & `timesheet_entries_range_chk`.
  - Backfill: `UPDATE hris.timesheet_submissions SET source = 'SPREADSHEET'` untuk row lama; `UPDATE hris.timesheet_reviewers SET action_at = COALESCE(action_at, reviewed_at)` sebelum drop `reviewed_at`.
- [x] **Step 3: Jalankan migrasi & generate Prisma Client**
  - Run: `pnpm db:migrate && pnpm db:generate` (diterapkan via `pnpm db:deploy && pnpm db:generate`)
- [x] **Step 4: Perbarui `packages/db/src/index.ts` dan `packages/db/src/modules.ts`, lalu uji `pnpm --filter @pspk/db test && pnpm --filter @pspk/db typecheck`**

### Task 1.2: Guard Bersama & Service Validasi Entri Harian

**Files:**
- Create: `apps/hris/src/server/services/timesheet-guard.ts`
- Create: `apps/hris/src/server/services/timesheet-entry.service.ts`
- Test: `apps/hris/src/server/services/timesheet-entry.service.test.ts`

**Interfaces:**
- Consumes: `getSession`, `getAuthContext` (`@pspk/auth`), `assertCan` (`@pspk/rbac`), `getModuleFlags`, `isModuleActive`, `getTimesheetConfig` (`@pspk/db`).
- Produces:
  - `requireTimesheetContext(options: { permission: PermissionKey; requireHourly?: boolean }): Promise<TimesheetActorContext>`
  - `validateEntryBusinessRules(params)` (cek `BR-02` s/d `BR-09`: tanggal tidak masa depan, `endMinute > startMinute`, tidak overlap, total harian ≤ 1440 menit, deskripsi 5–2000 char, `isLate` + `lateReason` jika > `backdateDays`, tidak terkunci, serta pengecualian `REVISION_REQUESTED` pada `BR-09`).

- [x] **Step 1: Tulis unit test `timesheet-entry.service.test.ts` (RED)**
  - Uji penolakan jika modul nonaktif, tidak punya izin, atau bukan kontrak `HOURLY`.
  - Uji penolakan overlap rentang waktu (`09:00–11:00` vs `10:30–12:00`), batas > 1440 menit/hari, tanggal masa depan.
  - Uji penolakan entry terlambat (> `backdateDays`) tanpa `lateReason`, dan penerimaan dengan `lateReason` (`isLate = true`).
  - Uji izin membuat/mengubah entri saat periode berstatus `REVISION_REQUESTED`, serta penolakan saat `PENDING` / `APPROVED`.
- [x] **Step 2: Jalankan test untuk verifikasi RED**
- [x] **Step 3: Implementasikan `timesheet-guard.ts` & `timesheet-entry.service.ts`**
- [x] **Step 4: Jalankan test & typecheck (GREEN)**

### Task 1.3: Server Actions & Queries Entri Harian + Endpoint Lampiran Multipart

**Files:**
- Modify: `apps/hris/src/server/actions/timesheet.actions.ts`
- Modify: `apps/hris/src/server/queries/timesheet.queries.ts`
- Create: `apps/hris/src/app/api/timesheet/attachments/route.ts` (`POST` & `DELETE`)
- Modify: `apps/hris/src/app/api/documents/[...path]/route.ts` (tambahkan rule otorisasi prefix `timesheet-evidence/`)
- Test: `apps/hris/src/server/actions/timesheet-entry.actions.test.ts`

**Interfaces:**
- Produces Server Actions:
  - `createTimesheetEntryAction(input)` (idempoten via `@@unique([employeeId, clientId])`, tulis `writeAudit` `TimesheetEntry`).
  - `updateTimesheetEntryAction(entryId, input)` (cek `BR-08`, tulis `writeAudit`).
  - `deleteTimesheetEntryAction(entryId)` (cek `BR-08`, hapus file terkait di `StorageProvider`, tulis `writeAudit`).
- Produces Queries:
  - `getTimesheetDaySummaries(employeeId, start, end)` (agregasi SQL `groupBy workDate`).
  - `getTimesheetEntriesByDate(employeeId, date)` (lazy load saat dropdown/tab dibuka).
  - `getTimesheetPeriodPreview(employeeId, period)` (total jam, hari terisi, hari kerja kosong berdasarkan `WorkScheduleSetting` & `Holiday`, jumlah entri terlambat).
- Produces API Route:
  - `POST /api/timesheet/attachments`: validasi `requireTimesheetContext`, cek entry milik actor & belum terkunci (`BR-08`), cek batas `maxAttachmentsPerEntry` & `maxAttachmentMb`, validasi **magic bytes** file (JPG/PNG/WebP/PDF/XLSX/DOCX/CSV), simpan ke `timesheet-evidence/{employeeId}/{entryId}/{uuid}_{safeFileName}`.
  - `DELETE /api/timesheet/attachments?id=...`: hapus file dari storage & DB.

- [x] **Step 1: Tulis test untuk idempotency `clientId`, validasi magic bytes, dan otorisasi `timesheet-evidence/`**
- [x] **Step 2: Jalankan test (RED)**
- [x] **Step 3: Implementasikan action, query, upload route, dan update `/api/documents/[...path]`**
- [x] **Step 4: Jalankan test & typecheck (GREEN)**

### Task 1.4: UI Mobile-First `/timesheet` (Tab *Hari Ini* & *Riwayat*)

**Files:**
- Baca terlebih dahulu skill UI di `.agents/skills/` (`ui-ux-pro-max`, `ui-styling`, `design-taste-frontend`, `modern-web-guidance`).
- Modify: `apps/hris/src/app/(app)/timesheet/page.tsx`
- Modify: `apps/hris/src/components/timesheet/timesheet-view.tsx`
- Create: `apps/hris/src/components/timesheet/entry/entry-form.tsx`
- Create: `apps/hris/src/components/timesheet/entry/entry-list.tsx`
- Create: `apps/hris/src/components/timesheet/entry/attachment-input.tsx`
- Create: `apps/hris/src/components/timesheet/history/day-accordion.tsx`
- Create: `apps/hris/src/components/timesheet/history/period-progress.tsx`

**Interfaces:**
- Consumes: `getTimesheetPeriod`, `getTimesheetDaySummaries`, `getTimesheetEntriesByDate`, `getTimesheetPeriodPreview`, `createTimesheetEntryAction`, `updateTimesheetEntryAction`, `deleteTimesheetEntryAction`, `POST /api/timesheet/attachments`.
- Memenuhi seluruh standar §9.4: responsif 5 breakpoint (`360, 390, 768, 1024, 1440 px`), target sentuh ≥ 44×44 px, kompresi gambar klien maks 1600 px, `useOptimistic`, toast *"Urungkan"* 5 detik saat hapus, validasi inline saat blur, `aria-live` total jam, `prefers-reduced-motion`, dan empty/loading/error state.

- [x] **Step 1: Baca skill `.agents/skills/` yang relevan dan catat keputusan desain**
- [x] **Step 2: Bangun komponen `entry/*` dan `history/*` serta integrasikan ke `timesheet-view.tsx` (Tab `Hari Ini` | `Riwayat` | `Pengajuan`)**
- [x] **Step 3: Verifikasi Tahap 1**
  - Run: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
  - Uji tampilan mobile/desktop & Lighthouse mobile sesuai §9.4-F, lalu laporkan ke pengguna dan tunggu persetujuan ke Tahap 2.

---

## Tahap 2: Pengajuan, Multi-Lead Approval, Revisi, & Monitoring Organisasi

**Tujuan Tahap 2:** Mengganti alur pengajuan lama dengan pengajuan berbasis periode + snapshot entri, menambahkan alur revisi (`resubmitTimesheetAction`) dan penarikan (`withdrawTimesheetAction`), membangun halaman detail review `/timesheet/persetujuan/[submissionId]`, serta memperbaiki seluruh celah audit TS-01 s/d TS-06 & TS-10.

### Task 2.1: Actions & Queries Pengajuan, Revisi, & Persetujuan Multi-Penilai

**Files:**
- Modify: `apps/hris/src/server/actions/timesheet.actions.ts`
- Modify: `apps/hris/src/server/queries/timesheet.queries.ts`
- Modify: `apps/hris/src/app/(app)/layout.tsx` (samakan sumber count badge dengan query monitoring)
- Test: `apps/hris/src/server/actions/timesheet-workflow.actions.test.ts`

**Interfaces:**
- Produces Actions (semua melewati `requireTimesheetContext` + `writeAudit` + `TimesheetReviewEvent` + `createNotification`):
  - `submitTimesheetAction(input: { title: string; payrollYear: number; payrollMonth: number; reviewerIds: string[]; description?: string })` — validasi `BR-10` s/d `BR-15` (blokir duplikat `ENTRY` maupun `SPREADSHEET` aktif), ikat entri unbound di rentang cutoff ke `submissionId`, snapshot `totalMinutes` & `totalHours`.
  - `resubmitTimesheetAction(input: { submissionId: string; title?: string; reviewerIds?: string[]; description?: string })` — hanya `REVISION_REQUESTED` (`BR-18`), ikat entri baru di rentang cutoff, hitung ulang `totalMinutes`, increment `revisionCount`, reset semua `TimesheetReviewer` ke `PENDING`.
  - `withdrawTimesheetAction(submissionId: string)` — hanya `PENDING` tanpa reviewer `IN_REVIEW`/`APPROVED`/`REJECTED` (`BR-19`), lepas `submissionId` dari entri, simpan snapshot di `TimesheetReviewEvent (WITHDRAWN)`.
  - `startTimesheetReviewAction(submissionId: string)` — gunakan `requireTimesheetContext({ permission: "hris.timesheet.review:team" })`.
  - `submitReviewDecisionAction(input: { submissionId: string; decision: "APPROVE" | "REQUEST_REVISION" | "REJECT"; notes?: string; dayNotes?: Array<{ date: string; note: string }> })` — evaluasi `BR-17`, guard `BR-20` (tolak jika sudah `APPROVED` & payroll `PUBLISHED`/`LOCKED`), lepas entri + simpan snapshot bila `REJECTED`.
- Produces Queries:
  - `getEligibleReviewers(excludeEmployeeId)` — **hanya** `Employee` `ACTIVE` yang memiliki izin `hris.timesheet.review:team` (`manager`, `admin_hr`, `super_admin`), dengan `isDirectManager` flag (TS-03).
  - `getTimesheetSubmissionDetail(submissionId, actorCtx)` — cek otorisasi (pemilik, penilai terdaftar, atau `read:all`).
  - `getTimesheetOrganizationOverview(filters)` & `getMissingTimesheets(period)` — wajib izin `hris.timesheet.read:all` (TS-01).

- [x] **Step 1: Tulis unit/integration test `timesheet-workflow.actions.test.ts` (RED)**
  - Uji `submitTimesheetAction` menghitung `totalMinutes` dari entri server, menolak pilih diri sendiri atau `staff` non-reviewer, dan menolak dobel periode (`ENTRY` atau `SPREADSHEET`).
  - Uji `BR-17`: 1 `REJECTED` → `REJECTED` & lepas entri; 1 `REQUEST_REVISION` → `REVISION_REQUESTED`; semua `APPROVED` → `APPROVED`.
  - Uji `resubmitTimesheetAction` mereset semua penilai ke `PENDING` dan menaikkan `revisionCount`.
  - Uji `BR-20`: keputusan ditolak jika periode payroll sudah `PUBLISHED` atau `LOCKED`.
  - Uji `getTimesheetOrganizationOverview` menolak user tanpa `hris.timesheet.read:all`.
- [x] **Step 2: Jalankan test (RED)**
- [x] **Step 3: Implementasikan action, query, dan sinkronisasi badge di `layout.tsx`**
- [x] **Step 4: Jalankan test & typecheck (GREEN)**

### Task 2.2: UI Tab Pengajuan Staf & Halaman Review + Monitoring Organisasi

**Files:**
- Modify: `apps/hris/src/components/timesheet/timesheet-view.tsx`
- Create/Replace: `apps/hris/src/components/timesheet/submission/submit-timesheet-modal.tsx` (hapus `timesheet-submission-modal.tsx` setelah diganti)
- Create/Modify: `apps/hris/src/components/timesheet/submission/submission-table.tsx` (gantikan `timesheet-table.tsx`; dukung seluruh status termasuk `WITHDRAWN`, `REVISION_REQUESTED`, `REJECTED`, dan badge `SPREADSHEET` read-only)
- Create/Modify: `apps/hris/src/components/timesheet/submission/submission-detail.tsx` (gantikan `timesheet-detail-modal.tsx`; tampilkan rincian harian, catatan per hari, dan timeline `TimesheetReviewEvent`)
- Modify: `apps/hris/src/app/(app)/timesheet/persetujuan/page.tsx`
- Create: `apps/hris/src/app/(app)/timesheet/persetujuan/[submissionId]/page.tsx`
- Modify: `apps/hris/src/components/timesheet/approval/timesheet-approval-view.tsx` (tambah tab *Monitoring Organisasi* khusus `read:all`)
- Modify: `apps/hris/src/components/timesheet/approval/timesheet-approval-table.tsx` (arah navigasi ke `/timesheet/persetujuan/[submissionId]`)
- Create: `apps/hris/src/components/timesheet/approval/submission-review-page.tsx` (layout 2 kolom desktop / 1 kolom mobile, grafik harian via `dynamic import`, catatan per hari, 3 tombol keputusan, timeline event; hapus `timesheet-approval-modal.tsx` setelah migrasi)
- Create: `apps/hris/src/components/timesheet/approval/org-monitoring-table.tsx`

- [x] **Step 1: Implementasikan modal & daftar tab *Pengajuan* staf (termasuk aksi Tarik Kembali & Ajukan Ulang saat `REVISION_REQUESTED`)**
- [x] **Step 2: Implementasikan halaman `/timesheet/persetujuan` (dengan tab *Butuh Review*, *Riwayat Review*, *Monitoring Organisasi*) dan `/timesheet/persetujuan/[submissionId]`**
- [x] **Step 3: Verifikasi Tahap 2**
  - Run: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
  - Cek UI responsif & komponen dynamic import; laporkan ke pengguna dan tunggu persetujuan ke Tahap 3.

---

## Tahap 3: Integrasi Payroll, Slip Gaji, Ekspor Excel, & Tab Presensi 360

**Tujuan Tahap 3:** Menghubungkan timesheet v2 (`totalMinutes`) ke kalkulasi payroll, memperbaiki blocker agar deterministik dan khusus `PayrollKind.REGULAR` (TS-02, TS-08), menambah mekanisme override HR terdokumentasi (`hoursAdjusted`) (TS-07), menghapus fallback tarif `30000` di UI, serta memperbarui slip gaji, ekspor Excel, dan profil 360.

### Task 3.1: Blocker Deterministik & Kalkulasi Payroll v2

**Files:**
- Modify: `apps/hris/src/server/queries/timesheet.queries.ts` (`getTimesheetValidationForPayroll(year, month, kind)`)
- Modify: `apps/hris/src/server/services/payroll.service.ts` (`calculatePeriodPayroll`, `approvePeriodPayroll`, `publishPeriodPayroll`, `lockPeriodPayroll`, `updatePayslipTimesheet`, `revertPayrollPeriod`)
- Modify: `apps/hris/src/server/actions/payroll.actions.ts` (`updatePayslipTimesheetAction` + parameter `hoursAdjustmentNote` & opsi `resetToTimesheet` jika diperlukan)
- Modify: `apps/hris/src/server/queries/payroll.queries.ts`
- Modify: `apps/hris/src/server/queries/payslip.queries.ts`
- Test: `apps/hris/src/server/services/payroll.service.test.ts`

**Interfaces:**
- `getTimesheetValidationForPayroll(year: number, month: number, kind?: PayrollKind)`: jika `kind !== "REGULAR"`, langsung mengembalikan `canProceed: true`; jika `REGULAR`, memakai `orderBy: { submittedAt: "desc" }` dan memprioritaskan `APPROVED` vs pengajuan aktif (`PENDING`, `IN_REVIEW`, `REVISION_REQUESTED`) tanpa tertimpa record `REJECTED`/`WITHDRAWN`.
- `calculatePeriodPayroll`:
  - Mendukung `source === "ENTRY"` (`Math.round((totalMinutes / 60) * effectiveHourlyRate)`) dan `source === "SPREADSHEET"` (kompatibilitas lama).
  - Mengisi `Payslip.timesheetSubmissionId`.
  - Tidak menimpa `totalHours` dan nilai slip apabila `existingPayslip.hoursAdjusted === true` (kecuali flag reset eksplisit).
- `updatePayslipTimesheet`:
  - Wajib `hoursAdjustmentNote` jika berbeda dari `timesheetSubmission.totalHours`; simpan `originalTotalHours`, `hoursAdjusted = true`, `hoursAdjustmentNote`, dan tulis `TimesheetReviewEvent (HR_ADJUSTED)`.

- [x] **Step 1: Tambahkan test kasus v2 di `apps/hris/src/server/services/payroll.service.test.ts` (RED)**
  - Kalkulasi periode campuran `ENTRY` (`totalMinutes = 5130` = `85.5` jam) dan `SPREADSHEET` lama.
  - `PayrollKind.THR` tidak terblokir oleh timesheet.
  - Record `REJECTED` lama tidak menutupi record `APPROVED` baru pada validasi blocker.
  - Penyesuaian manual HR (`hoursAdjusted = true`) bertahan saat *"Hitung Ulang"* (`calculatePeriodPayroll`).
- [x] **Step 2: Jalankan test (RED)**
- [x] **Step 3: Implementasikan perubahan pada `timesheet.queries.ts`, `payroll.service.ts`, `payroll.actions.ts`, `payroll.queries.ts`, `payslip.queries.ts`**
- [x] **Step 4: Jalankan seluruh test payroll (GREEN)**

### Task 3.2: UI Payroll, Slip Gaji, Ekspor Excel, & Tab Presensi 360

**Files:**
- Modify: `apps/hris/src/components/payroll/payroll-detail-view.tsx` (hapus fallback `30000`, tampilkan status `REVISION_REQUESTED` pada widget blocker, tautan ke `/timesheet/persetujuan/[id]`)
- Modify: `apps/hris/src/components/payroll/timesheet-input-modal.tsx` (hapus fallback `30000`, wajibkan `hoursAdjustmentNote` saat mengubah jam hasil ACC)
- Modify: `apps/hris/src/components/payroll/payslip-detail-modal.tsx` (tampilkan penanda koreksi HR & ringkasan harian, sembunyikan link spreadsheet untuk `source = ENTRY`)
- Modify: `apps/hris/src/components/slip-gaji/payslip-printable-modal.tsx` (tampilkan ringkasan harian untuk `ENTRY`, tanpa link spreadsheet)
- Modify: `apps/hris/src/lib/payroll-export.ts` (tambah sheet rincian harian per pegawai `ENTRY` pada ekspor Excel)
- Modify: `apps/hris/src/server/queries/attendance.queries.ts` (hitung `timesheetTotalHours` dari entri milik `TimesheetSubmission` `APPROVED` dalam rentang bulan)
- Modify: `apps/hris/src/components/karyawan/tabs/employee-attendance-tab.tsx`
- Test: `apps/hris/src/lib/payroll-export.test.ts`

- [x] **Step 1: Tambahkan test di `payroll-export.test.ts` untuk memastikan sheet rincian harian timesheet terbentuk untuk pegawai `ENTRY`**
- [x] **Step 2: Implementasikan pembaruan UI payroll, slip gaji, ekspor Excel, dan tab Presensi 360**
- [x] **Step 3: Verifikasi Tahap 3**
  - Run: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
  - Laporkan hasil ke pengguna dan tunggu persetujuan ke Tahap 4.

---

## Tahap 4: PWA Offline Queue, Timer, Kategori Proyek, & Pengingat Otomatis

**Tujuan Tahap 4:** Menambahkan kapabilitas pencatatan offline (IndexedDB + sinkronisasi otomatis melalui Service Worker eksisting `public/sw.js`), lampiran offline, timer kerja langsung di tab *Hari Ini*, pemfilteran proyek/penilai (`projectTag`), pengingat H-2 cutoff, dan opsional Web Push.

### Task 4.1: Antrean Offline IndexedDB & Integrasi Service Worker (`apps/hris`)

**Files:**
- Create: `apps/hris/src/lib/timesheet-offline-db.ts` (wrapper IndexedDB untuk entri + blob lampiran + status sync)
- Create: `apps/hris/src/hooks/use-timesheet-offline-sync.ts`
- Modify: `apps/hris/public/sw.js` (caching shell `/timesheet` & background sync hook)
- Modify: `apps/hris/src/components/timesheet/timesheet-view.tsx` & `entry/entry-form.tsx` (indikator status *tersimpan di perangkat → menyinkron → tersinkron → gagal* + resolusi konflik jika periode keburu terkunci)

### Task 4.2: Timer Kerja, Pengingat H-2 Cutoff, & Pemisahan Kategori Proyek

**Files:**
- Modify: `apps/hris/src/components/timesheet/entry/entry-form.tsx` (timer lokal `localStorage` mulai/jeda/selesai yang mengisi `startMinute` & `endMinute`)
- Create: `apps/hris/src/app/api/cron/timesheet-reminder/route.ts` (cron endpoint dengan `CRON_SECRET` + `crypto.timingSafeEqual` untuk mengirim notifikasi pengingat H-2 sebelum `cutoffDay` ke pegawai `HOURLY` yang belum mengajukan)
- Opsional: Web Push VAPID & filter per `projectTag` pada review atasan (sesuai konfirmasi pengguna).

- [x] **Verifikasi Akhir Tahap 4:**
  - Run: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
  - Antrean IndexedDB + idempotensi `clientId` terverifikasi lewat unit test `timesheet-offline-db.test.ts` & `timesheet-entry.actions.test.ts`; cron reminder H-2 terverifikasi lewat `route.test.ts`.

---

## Diskusi & Konfirmasi Sebelum Eksekusi (Mohon Jawaban Anda)

Sebelum saya mulai menulis kode pada **Tahap 0**, mari kita konfirmasi beberapa hal berikut agar implementasinya 100% sesuai kebijakan PSPK:

1. **Keputusan Terbuka (Q1–Q8 dari `rancangan-timesheet-v2.md`):**
   - **Q1 (Input jam):** Mulai–selesai + opsi "durasi saja" (sudah OK?)
   - **Q2 (Periode cutoff):** Tanggal `21` bulan lalu s/d `20` bulan berjalan = payroll bulan berjalan (misal 21 Okt–20 Nov = payroll November). Sudah sesuai?
   - **Q3 (Batas isi mundur tanpa alasan):** `H-2` (2 hari ke belakang), lebih lama wajib `lateReason`. Sudah pas?
   - **Q4 (Lintas proyek):** Pada v2 awal (Tahap 1–3), semua penilai melihat semua entri; pemisahan per `projectTag` masuk Tahap 4. Setuju?
   - **Q5 (Batas maksimal jam per periode):** Tidak ada batas bulanan selain maksimal 24 jam/hari. Setuju?
   - **Q6 (Revisi):** Revisi keseluruhan pengajuan + catatan opsional per tanggal (`dayNotes`). Setuju?
   - **Q7 (Koreksi HR setelah ACC):** Diperbolehkan lewat penyesuaian terdokumentasi (`hoursAdjusted` + catatan wajib). Setuju?
   - **Q8 (Pengingat otomatis & Push):** Dikerjakan di Tahap 4. Setuju?

2. **Tiga Detail Teknis Tambahan dari Kode Eksisting:**
   - **Zona waktu resmi aplikasi (`BR-02` & `BR-07`):** Di rancangan tertulis **`Asia/Makassar` (WITA)**, sedangkan di modul payroll eksisting tertulis `WIB` (`Asia/Jakarta`). Kita pakai **`Asia/Jakarta` (WIB)** atau **`Asia/Makassar` (WITA)**?
   - **Perilaku `revertPayrollPeriod` terhadap koreksi HR (`hoursAdjusted`):** Jika HR sudah mengoreksi jam di slip gaji lalu menekan *"Kembalikan ke Draf"*, apakah penyesuaian HR pada slip tersebut ikut ter-reset (kembali mengikuti timesheet asli) atau harus dipertahankan?
   - **Batas `cutoffDay` di Februari:** Saya sarankan membatasi `cutoff_day` maksimal **27** (atau menangani tanggal 28 Februari dengan aman) agar tidak muncul bug tanggal `29 Feb` pada periode Maret. Setuju?
