# Rencana Implementasi Timesheet Fleksibel untuk Peneliti & Pegawai Non-HOURLY

> **Status:** Rencana Final (siap dieksekusi; belum ada kode diubah). Gunakan alur kerja 1 task 1 respons dengan pemeriksaan **Quality Guard** di setiap akhir task. Jangan menjalankan `git commit` atau `git push` otomatis tanpa persetujuan eksplisit pengguna.

**Tujuan:** Membuka fitur pencatatan dan pengajuan **Timesheet** agar tidak hanya terbatas pada pegawai kontrak per jam (`wageType: "HOURLY"`), melainkan dapat diaktifkan secara eksplisit per pegawai (misalnya untuk **Peneliti** bergaji bulanan tetap/`MONTHLY`) melalui checkbox **"Aktifkan Pencatatan Timesheet"** pada Form Tambah/Ubah Pegawai (Langkah 3.3), sehingga mereka dapat mencatat aktivitas kerja/proyek dan mengajukannya ke banyak atasan tanpa memengaruhi perhitungan gaji tetap di Payroll.

**Arsitektur:** Memisahkan secara tegas antara **kelayakan mengisi timesheet** via satu helper terpusat `canUseTimesheet({ wageType, timesheetEnabled })` dan **skema perhitungan gaji** (`wageType === "HOURLY"` vs `"MONTHLY"`). Infrastruktur pengajuan multi-atasan (`TimesheetReviewer`) dan tag proyek (`TimesheetEntry.projectTag`) yang sudah ada tetap dipakai tanpa mengubah alur persetujuan atau kalkulasi payroll.

---

## Keputusan Bisnis (Final)

1. **Aturan Multi-Atasan:** Tetap mempertahankan aturan **"semua atasan yang dipilih harus menyetujui"** (perilaku `TimesheetReviewer` saat ini), dengan proteksi tambahan untuk mencegah persetujuan diri sendiri (*self-approval*).
2. **Pengingat Otomatis (`/api/cron/timesheet-reminder`):** Tahap pertama tetap khusus pegawai `HOURLY`. Peneliti `MONTHLY` belum dimasukkan ke pengingat otomatis sampai PSPK mewajibkannya.

---

## Global Constraints & Quality Guard Wajib

1. **Bahasa & Istilah UI Profesional:** Seluruh label, tooltip, dan pesan error menggunakan Bahasa Indonesia baku. Gunakan istilah **"Aktifkan Pencatatan Timesheet"** (hindari kata *"Wajib"* karena untuk `MONTHLY` tidak memblokir payroll maupun pengingat otomatis).
2. **Database & Migrasi:** Perubahan skema hanya melalui Prisma migration aditif di `packages/db/prisma/schema/hris.prisma`. **Sebelum menjalankan `prisma migrate deploy`**, wajib memeriksa `DATABASE_URL` di `.env` agar dipastikan mengarah ke database lokal/development dan **bukan** database produksi.
3. **Nilai Tersimpan Checkbox `HOURLY`:** Di Form Pegawai (Langkah 3.3), ketika `wageType === "HOURLY"`, checkbox tampil **tercentang & terkunci (`disabled`)** sebagai indikator UI, namun nilai `timesheetEnabled` yang disimpan ke database tetap mengikuti **pilihan eksplisit HR** (tidak otomatis dipaksa menjadi `true`), sehingga jika pegawai tersebut kelak berpindah ke kontrak `MONTHLY`, ia tidak otomatis membawa akses timesheet tanpa dipilih HR.
4. **Kebijakan Saat HR Mematikan `timesheetEnabled` (`MONTHLY`):**
   - **Entri baru & pengajuan baru diblokir** oleh guard server.
   - **Riwayat tetap dapat dibaca** (halaman `/timesheet` tetap menampilkan mode baca-saja bila pegawai memiliki riwayat entri/pengajuan sebelumnya).
   - **Pengajuan berjalan** (`PENDING`, `IN_REVIEW`, `REVISION_REQUESTED`) **tetap dapat diselesaikan** oleh peninjau maupun pemohon (atau dibatalkan) agar tidak menggantung.
5. **Satu Sumber Aturan Akses:** Buat satu fungsi helper `canUseTimesheet({ wageType, timesheetEnabled })` dan gunakan secara konsisten di `layout.tsx`, `timesheet/page.tsx`, `staff-dashboard.ts`, dan `timesheet-guard.ts` (tanpa duplikasi ekspresi `isHourly || timesheetEnabled`).
6. **Isolasi Payroll & Tampilan Estimasi Upah:** Validasi timesheet pada Payroll (`getTimesheetValidationForPayroll` di `timesheet.queries.ts` dan kalkulasi upah di `payroll.service.ts`) tetap khusus `wageType: "HOURLY"`. Komponen statistik/persetujuan tidak boleh menampilkan `"Tarif per jam belum diatur"` atau `"Rp 0"` untuk pegawai `MONTHLY`.
7. **Verifikasi Wajib per Akhir Task:** Cek dampak (*impact map*) di seluruh monorepo, lalu jalankan `pnpm typecheck`, `pnpm lint`, `pnpm exec vitest run` (test terkait + suite HRIS), serta `pnpm --filter @pspk/hris build` pada task final.

---

## Peta Struktur Berkas

| Berkas | Aksi | Tanggung Jawab |
| --- | --- | --- |
| `packages/db/prisma/schema/hris.prisma` | Modify | Tambah `timesheetEnabled Boolean @default(false) @map("timesheet_enabled")` pada `Employee` |
| `packages/db/prisma/migrations/<timestamp>_add_employee_timesheet_enabled/migration.sql` | Create | Migrasi aditif kolom `timesheet_enabled` pada `hris.employees` |
| `apps/hris/src/lib/timesheet-access.ts` | Create | Helper tunggal `canUseTimesheet({ wageType, timesheetEnabled })` |
| `apps/hris/src/server/schemas/employee.schema.ts` | Modify | Tambah `timesheetEnabled: z.boolean().optional().default(false)` pada `createEmployeeSchema` & `updateEmployeeSchema` |
| `apps/hris/src/server/services/employee.service.ts` | Modify | Simpan `timesheetEnabled` secara eksplisit sesuai input HR saat `createEmployee` & `updateEmployee` + catat di `AuditLog` |
| `apps/hris/src/server/queries/employee.queries.ts` | Modify | Kembalikan `timesheetEnabled` pada `getEmployeeById` |
| `apps/hris/src/components/karyawan/form/types.ts` & `employee-form.context.tsx` | Modify | Tambah state `timesheetEnabled` di `EmployeeFormData` & `InitialEmployeeData`, muat saat edit, kirim nilai eksplisit HR saat submit |
| `apps/hris/src/components/karyawan/form/steps/step-3-placement.tsx` & `step-5-review-confirm.tsx` | Modify | Tambah checkbox *"Aktifkan Pencatatan Timesheet"* (tercentang visual & terkunci saat `HOURLY`, bebas dipilih saat `MONTHLY`) + ringkasan Step 5 |
| `apps/hris/src/app/(app)/karyawan/[id]/page.tsx` | Modify | Tampilkan status *"Pencatatan Timesheet: Aktif / Tidak Aktif"* pada informasi kepegawaian |
| `apps/hris/src/app/(app)/layout.tsx`, `app-sidebar.tsx`, `mobile-bottom-nav.tsx`, `staff-dashboard.ts`, `staff-dashboard.tsx` | Modify | Gunakan `canUseTimesheet(...)` untuk menampilkan menu *Timesheet Saya* dan pintasan dasbor staf |
| `apps/hris/src/app/(app)/timesheet/page.tsx` & `apps/hris/src/components/timesheet/timesheet-view.tsx` | Modify | Gunakan `canUseTimesheet(...)` + dukung mode baca-saja riwayat saat flag dimatikan; tampilkan badge *Catatan Aktivitas (Gaji Tetap)* & tautan `/timesheet/persetujuan` |
| `apps/hris/src/components/timesheet/timesheet-stats-cards.tsx` | Modify | Sembunyikan/ganti kartu *"Estimasi Upah Disetujui / Tarif per jam belum diatur"* ketika `wageType !== "HOURLY"` |
| `apps/hris/src/components/timesheet/approval/timesheet-approval-table.tsx` & `submission-review-page.tsx` | Check/Modify | Pastikan halaman persetujuan menampilkan penanda skema (*Catatan Aktivitas — Gaji Tetap* vs *Kontrak Per Jam*) dan tidak memunculkan `"Rp 0"` / label tarif jam untuk `MONTHLY` |
| `apps/hris/src/server/services/timesheet-guard.ts` & `apps/hris/src/server/actions/timesheet.actions.ts` | Modify | Gunakan `canUseTimesheet(...)`, bedakan guard tulis/entri baru vs pengajuan berjalan, serta tambahkan proteksi anti *self-approval* pada aksi review (`startTimesheetReviewAction`, `submitTimesheetReviewDecisionAction`) |
| `apps/hris/src/server/queries/timesheet.queries.ts` | Check/Modify | Pastikan `getTimesheetValidationForPayroll` & cron pengingat tetap khusus `HOURLY`, serta sertakan info `wageType` bila dibutuhkan halaman persetujuan |

---

## Rincian Task Pengerjaan (Bertahap & Quality Guard per Task)

### Task 1: Skema Database (`Employee.timesheetEnabled`), Helper `canUseTimesheet()`, Schema Zod, & Service Pegawai
**Files:**
- Modify: `packages/db/prisma/schema/hris.prisma`
- Create: `packages/db/prisma/migrations/<timestamp>_add_employee_timesheet_enabled/migration.sql`
- Create: `apps/hris/src/lib/timesheet-access.ts`
- Modify: `apps/hris/src/server/schemas/employee.schema.ts`
- Modify: `apps/hris/src/server/services/employee.service.ts`
- Modify: `apps/hris/src/server/queries/employee.queries.ts`
- Test: `apps/hris/src/server/schemas/employee.schema.test.ts` & `apps/hris/src/server/services/employee-compensation-sync.test.ts`

**Langkah:**
1. Tambahkan field `timesheetEnabled Boolean @default(false) @map("timesheet_enabled")` pada model `Employee` di `hris.prisma`.
2. Buat migrasi SQL aditif (`ALTER TABLE "hris"."employees" ADD COLUMN "timesheet_enabled" BOOLEAN NOT NULL DEFAULT false;`). **Periksa `DATABASE_URL` di `.env` untuk memastikan mengarah ke DB lokal/dev (bukan produksi)**, lalu jalankan `pnpm --filter @pspk/db migrate:deploy && pnpm --filter @pspk/db generate`.
3. Buat `canUseTimesheet({ wageType, timesheetEnabled })` di `apps/hris/src/lib/timesheet-access.ts` (mengembalikan `wageType === "HOURLY" || Boolean(timesheetEnabled)`).
4. Tambahkan `timesheetEnabled: z.boolean().optional().default(false)` pada skema create & update pegawai di `employee.schema.ts`.
5. Perbarui `createEmployee` dan `updateEmployee` di `employee.service.ts` untuk menyimpan `timesheetEnabled` **persis sesuai pilihan eksplisit HR** (jangan memaksa `true` saat `wageType === "HOURLY"`), serta pastikan `getEmployeeById` mengembalikannya.
6. **Quality Guard Task 1:** Cek semua pemanggil `createEmployee`/`updateEmployee`/`getEmployeeById`, tambahkan unit test skema/service & helper `canUseTimesheet`, jalankan `pnpm typecheck`, `pnpm lint`, dan `pnpm exec vitest run`.

---

### Task 2: Form Tambah & Ubah Pegawai (Checkbox di Seksi 3.3) & Detail Pegawai
**Files:**
- Modify: `apps/hris/src/components/karyawan/form/types.ts`
- Modify: `apps/hris/src/components/karyawan/form/employee-form.context.tsx`
- Modify: `apps/hris/src/components/karyawan/form/steps/step-3-placement.tsx`
- Modify: `apps/hris/src/components/karyawan/form/steps/step-5-review-confirm.tsx`
- Modify: `apps/hris/src/app/(app)/karyawan/[id]/page.tsx`

**Langkah:**
1. Tambahkan `timesheetEnabled: boolean` ke `EmployeeFormData` dan `InitialEmployeeData` di `types.ts`, serta inisialisasi & payload submit di `employee-form.context.tsx` (tandai kategori `penempatan` dirty saat diubah).
2. Pada `Step3Placement` Seksi `3.3 Status Kepegawaian & Periode Perjanjian`, tambahkan kartu/kotak checkbox **"Aktifkan Pencatatan Timesheet"**:
   - Jika `formData.wageType === "HOURLY"`: checkbox tampil **tercentang secara visual (`checked={true}`) dan terkunci (`disabled`)** dengan keterangan bahwa kontrak per jam otomatis menggunakan timesheet untuk perhitungan upah, sementara state `formData.timesheetEnabled` tetap mempertahankan nilai pilihan eksplisit HR (tidak ikut ditimpa `true`).
   - Jika `formData.wageType === "MONTHLY"`: checkbox **bebas dicentang/dilepas** dengan penjelasan bahwa pegawai tetap menerima gaji bulanan tetap, namun menu **Timesheet Saya** aktif untuk mencatat aktivitas kerja/proyek dan mengajukan persetujuan ke atasan.
3. Tampilkan status **Pencatatan Timesheet** (`Aktif` vs `Tidak Aktif`) pada `Step5ReviewConfirm` dan halaman detail `/karyawan/[id]`.
4. **Quality Guard Task 2:** Cek alur Create, Edit, perpindahan `HOURLY` ↔ `MONTHLY`, dan Detail Pegawai pada ukuran desktop/tablet/mobile, jalankan `pnpm typecheck`, `pnpm lint`, dan `pnpm exec vitest run`.

---

### Task 3: Pembukaan Akses Menu, Dasbor, Halaman `/timesheet`, Persetujuan, Guard Server, & Verifikasi Akhir
**Files:**
- Modify: `apps/hris/src/app/(app)/layout.tsx`, `app-sidebar.tsx`, `mobile-bottom-nav.tsx`
- Modify: `apps/hris/src/server/queries/dashboard/staff-dashboard.ts` & `apps/hris/src/components/dashboard/staff-dashboard.tsx`
- Modify: `apps/hris/src/app/(app)/timesheet/page.tsx` & `apps/hris/src/components/timesheet/timesheet-view.tsx`
- Modify: `apps/hris/src/components/timesheet/timesheet-stats-cards.tsx`
- Check/Modify: `apps/hris/src/components/timesheet/approval/timesheet-approval-table.tsx` & `submission-review-page.tsx`
- Modify: `apps/hris/src/server/services/timesheet-guard.ts` & `apps/hris/src/server/actions/timesheet.actions.ts`
- Test: tambah unit test otorisasi (`MONTHLY` tanpa flag ditolak, `MONTHLY` dengan flag diterima, nominal gaji tetap tidak berubah, dan pencegahan *self-approval*)

**Langkah:**
1. Gunakan `canUseTimesheet({ wageType, timesheetEnabled })` di `layout.tsx`, `app-sidebar.tsx`, `mobile-bottom-nav.tsx`, dan `staff-dashboard.ts` / `staff-dashboard.tsx` agar menu **Timesheet Saya** dan pintasan dasbor tampil konsisten.
2. Di `timesheet/page.tsx` dan `timesheet-view.tsx`:
   - Jika `canUseTimesheet === true`: tampilkan `TimesheetView` penuh (meski juga seorang Manajer/Reviewer; tampilkan tautan cepat ke `/timesheet/persetujuan`).
   - Jika `canUseTimesheet === false` namun pegawai punya riwayat entri/pengajuan atau pengajuan berjalan (`hasHistory`): tampilkan `TimesheetView` dalam mode **baca-saja** (entri baru & pengajuan baru dinonaktifkan, riwayat tetap terbaca, pengajuan berjalan tetap bisa dipantau/diselesaikan).
   - Jika `!canUseTimesheet && !hasHistory && canReview`: redirect ke `/timesheet/persetujuan`.
   - Jika `!canUseTimesheet && !hasHistory && !canReview`: tampilkan pesan informatif bahwa pencatatan timesheet belum diaktifkan oleh HR.
3. Di `timesheet-stats-cards.tsx`: jika `wageType !== "HOURLY"`, jangan tampilkan teks `"Tarif per jam belum diatur"` atau estimasi upah; tampilkan kartu ringkasan status *"Catatan Aktivitas (Gaji Tetap)"*.
4. Audit `timesheet-approval-table.tsx` & `submission-review-page.tsx` agar pengajuan dari pegawai `MONTHLY` menampilkan lencana *"Catatan Aktivitas (Gaji Tetap)"* tanpa angka `"Rp 0"` atau tarif jam.
5. Di `timesheet-guard.ts` & `timesheet.actions.ts`:
   - Ganti pemeriksaan `requireHourly` dengan `canUseTimesheet(...)` untuk aksi membuat/mengubah entri baru dan mengajukan timesheet baru, sambil tetap mengizinkan penyelesaian/pembatalan pengajuan berjalan ketika flag baru saja dimatikan.
   - Tambahkan validasi eksplisit di `startTimesheetReviewAction` dan `submitTimesheetReviewDecisionAction` agar `reviewerRecord.submission.employeeId !== actor.employeeId` (mencegah *self-approval* bila peneliti juga seorang manajer).
6. Verifikasi bahwa `getTimesheetValidationForPayroll` (`timesheet.queries.ts`) dan `payroll.service.ts` tetap khusus `wageType: "HOURLY"` sehingga gaji peneliti `MONTHLY` tidak berubah dan tidak terblokir.
7. **Quality Guard Task 3 (Akhir):** Tambahkan unit test otorisasi (`MONTHLY` tanpa flag ditolak, `MONTHLY` dengan flag diterima, gaji `MONTHLY` tidak berubah, anti *self-approval*), cek dampak di seluruh monorepo, jalankan `pnpm typecheck`, `pnpm lint`, `pnpm exec vitest run`, dan `pnpm --filter @pspk/hris build`.
