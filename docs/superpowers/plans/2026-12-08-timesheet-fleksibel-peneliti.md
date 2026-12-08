# Rencana Implementasi Timesheet Fleksibel untuk Peneliti & Pegawai Non-HOURLY

> **Status:** Draf Rencana (belum dieksekusi). Gunakan alur kerja 1 task 1 respons dengan pemeriksaan **Quality Guard** di setiap akhir task. Jangan menjalankan `git commit` atau `git push` otomatis tanpa persetujuan eksplisit pengguna.

**Tujuan:** Membuka fitur pencatatan dan pengajuan **Timesheet** agar tidak hanya terbatas pada pegawai kontrak per jam (`wageType: "HOURLY"`), melainkan dapat diaktifkan secara fleksibel per pegawai (misalnya untuk **Peneliti** bergaji bulanan tetap/`MONTHLY`) melalui checkbox pada Form Tambah/Ubah Pegawai (Langkah 3.3), sehingga mereka dapat mencatat aktivitas kerja/proyek dan mengajukannya ke banyak atasan tanpa memengaruhi perhitungan gaji tetap di Payroll.

**Arsitektur:** Memisahkan secara tegas antara **kelayakan mengisi timesheet** (`requiresTimesheet || activeContract.wageType === "HOURLY"`) dan **skema perhitungan gaji** (`wageType === "HOURLY"` vs `"MONTHLY"`). Infrastruktur pengajuan multi-atasan (`TimesheetReviewer`) dan tag proyek (`TimesheetEntry.projectTag`) yang sudah ada tetap dipakai tanpa mengubah alur persetujuan atau kalkulasi payroll.

---

## Global Constraints & Quality Guard Wajib

1. **Bahasa UI Profesional:** Seluruh label, tooltip, dan pesan error menggunakan Bahasa Indonesia baku (hindari istilah slang atau bahasa Inggris mentah di UI).
2. **Database & Migrasi:** Perubahan skema hanya melalui Prisma migration aditif di `packages/db/prisma/schema/hris.prisma`. Dilarang mengubah database produksi.
3. **Otorisasi di Server:** Setiap Server Action, halaman server, dan service wajib memverifikasi sesi dan kelayakan timesheet (`isHourly || requiresTimesheet`) di sisi server, bukan hanya menyembunyikan menu di UI.
4. **Isolasi Payroll:** Validasi timesheet pada Payroll (`getTimesheetValidationForPayroll` di `timesheet.queries.ts` dan kalkulasi upah di `payroll.service.ts`) tetap hanya berlaku untuk kontrak `wageType: "HOURLY"`, sehingga peneliti `MONTHLY` yang mengisi timesheet tidak pernah memblokir proses penggajian bulanan.
5. **Verifikasi Wajib per Akhir Task:** Setiap task selesai wajib memeriksa seluruh pemanggil/dampak terhubung (*impact map*), lalu menjalankan `pnpm typecheck`, `pnpm lint`, `pnpm exec vitest run` (test terkait + suite HRIS), serta `pnpm --filter @pspk/hris build` pada task final.

---

## Peta Struktur Berkas

| Berkas | Aksi | Tanggung Jawab |
| --- | --- | --- |
| `packages/db/prisma/schema/hris.prisma` | Modify | Tambah `requiresTimesheet Boolean @default(false) @map("requires_timesheet")` pada `Employee` |
| `packages/db/prisma/migrations/<timestamp>_add_employee_requires_timesheet/migration.sql` | Create | Migrasi aditif kolom `requires_timesheet` pada `hris.employees` |
| `apps/hris/src/server/schemas/employee.schema.ts` | Modify | Tambah `requiresTimesheet: z.boolean().optional().default(false)` pada `createEmployeeSchema` & `updateEmployeeSchema` |
| `apps/hris/src/server/services/employee.service.ts` | Modify | Simpan `requiresTimesheet` saat `createEmployee` dan `updateEmployee` + catat di `AuditLog` |
| `apps/hris/src/server/queries/employee.queries.ts` | Modify | Pastikan `requiresTimesheet` ikut dikembalikan pada `getEmployeeById` |
| `apps/hris/src/components/karyawan/form/types.ts` & `employee-form.context.tsx` | Modify | Tambah state `requiresTimesheet` di `EmployeeFormData` & `InitialEmployeeData`, muat saat edit, kirim saat submit |
| `apps/hris/src/components/karyawan/form/steps/step-3-placement.tsx` & `step-5-review-confirm.tsx` | Modify | Tambah checkbox *"Aktifkan Pencatatan Timesheet"* + penjelasan perilaku `HOURLY` vs `MONTHLY` di Seksi 3.3 & ringkasan Step 5 |
| `apps/hris/src/app/(app)/karyawan/[id]/page.tsx` | Modify | Tampilkan status *"Wajib Timesheet: Ya / Tidak"* pada informasi kontrak/kepegawaian |
| `apps/hris/src/app/(app)/layout.tsx`, `app-sidebar.tsx`, `mobile-bottom-nav.tsx` | Modify | Ganti/perluas kondisi tampil menu *Timesheet Saya* menggunakan `canUseTimesheet` (`isHourly || employee.requiresTimesheet`) |
| `apps/hris/src/app/(app)/timesheet/page.tsx` & `apps/hris/src/components/timesheet/timesheet-view.tsx` | Modify | Izinkan pegawai dengan `isHourly || requiresTimesheet` mengakses `/timesheet` (termasuk jika sekaligus reviewer/manajer, dengan tautan ke `/timesheet/persetujuan`); sesuaikan badge *Catatan Aktivitas (Bulanan)* vs *Kontrak Per Jam* |
| `apps/hris/src/server/actions/timesheet.actions.ts` | Modify | Pastikan guard server pada entry/submission mengecek `isHourly || requiresTimesheet` |
| `apps/hris/src/server/queries/timesheet.queries.ts` | Check/Modify | Pastikan `getTimesheetValidationForPayroll` tetap khusus `HOURLY`, sedangkan query monitoring/pengingat bila perlu tetap konsisten |

---

## Rincian Task Pengerjaan (Bertahap & Quality Guard per Task)

### Task 1: Skema Database (`Employee.requiresTimesheet`), Schema Zod, & Service Pegawai
**Files:**
- Modify: `packages/db/prisma/schema/hris.prisma`
- Create: `packages/db/prisma/migrations/<timestamp>_add_employee_requires_timesheet/migration.sql`
- Modify: `apps/hris/src/server/schemas/employee.schema.ts`
- Modify: `apps/hris/src/server/services/employee.service.ts`
- Modify: `apps/hris/src/server/queries/employee.queries.ts`
- Test: `apps/hris/src/server/schemas/employee.schema.test.ts` & `apps/hris/src/server/services/employee-compensation-sync.test.ts`

**Langkah:**
1. Tambahkan field `requiresTimesheet Boolean @default(false) @map("requires_timesheet")` pada model `Employee` di `hris.prisma`.
2. Buat migrasi SQL aditif (`ALTER TABLE "hris"."employees" ADD COLUMN "requires_timesheet" BOOLEAN NOT NULL DEFAULT false;`), lalu jalankan `pnpm --filter @pspk/db migrate:deploy && pnpm --filter @pspk/db generate`.
3. Tambahkan `requiresTimesheet: z.boolean().optional().default(false)` pada skema create & update pegawai di `employee.schema.ts`.
4. Perbarui `createEmployee` dan `updateEmployee` di `employee.service.ts` untuk menyimpan `requiresTimesheet` (untuk `HOURLY` tetap bisa diset `true` atau mengikuti input, sementara aturan efektif di aplikasi adalah `wageType === "HOURLY" || employee.requiresTimesheet`).
5. Pastikan `getEmployeeById` mengembalikan `requiresTimesheet` ke form edit dan halaman detail pegawai.
6. **Quality Guard Task 1:** Cek semua pemanggil `createEmployee`/`updateEmployee`/`getEmployeeById`, tambahkan unit test skema/service, jalankan `pnpm typecheck`, `pnpm lint`, dan `pnpm exec vitest run`.

---

### Task 2: Form Tambah & Ubah Pegawai (Checkbox di Seksi 3.3) & Detail Pegawai
**Files:**
- Modify: `apps/hris/src/components/karyawan/form/types.ts`
- Modify: `apps/hris/src/components/karyawan/form/employee-form.context.tsx`
- Modify: `apps/hris/src/components/karyawan/form/steps/step-3-placement.tsx`
- Modify: `apps/hris/src/components/karyawan/form/steps/step-5-review-confirm.tsx`
- Modify: `apps/hris/src/app/(app)/karyawan/[id]/page.tsx`

**Langkah:**
1. Tambahkan `requiresTimesheet: boolean` ke `EmployeeFormData` dan `InitialEmployeeData` di `types.ts`, serta inisialisasi & payload submit di `employee-form.context.tsx` (tandai kategori `penempatan` dirty saat diubah).
2. Pada `Step3Placement` Seksi `3.3 Status Kepegawaian & Periode Perjanjian`, tambahkan kartu/kotak checkbox **"Aktifkan Pencatatan Timesheet (Wajib Isi Timesheet)"**:
   - Jika `formData.wageType === "HOURLY"`: checkbox tampil **tercentang & terkunci (`disabled`)** dengan keterangan bahwa kontrak per jam wajib mengisi timesheet untuk perhitungan gaji.
   - Jika `formData.wageType === "MONTHLY"`: checkbox **bebas dicentang/dilepas** dengan penjelasan bahwa pegawai tetap menerima gaji bulanan tetap, namun menu **Timesheet Saya** aktif untuk mencatat pekerjaan dan mengajukan persetujuan ke banyak atasan.
3. Tampilkan status **Pencatatan Timesheet** (`Aktif / Wajib` vs `Tidak Aktif`) pada `Step5ReviewConfirm` dan halaman detail `/karyawan/[id]`.
4. **Quality Guard Task 2:** Cek alur Create, Edit, dan Detail Pegawai pada ukuran desktop/tablet/mobile, jalankan `pnpm typecheck`, `pnpm lint`, dan `pnpm exec vitest run`.

---

### Task 3: Pembukaan Akses Menu, Halaman `/timesheet`, Guard Server, & Verifikasi Akhir
**Files:**
- Modify: `apps/hris/src/app/(app)/layout.tsx`
- Modify: `apps/hris/src/components/shell/shell-container.tsx`, `app-sidebar.tsx`, `mobile-bottom-nav.tsx`
- Modify: `apps/hris/src/app/(app)/timesheet/page.tsx`
- Modify: `apps/hris/src/components/timesheet/timesheet-view.tsx`
- Modify: `apps/hris/src/server/actions/timesheet.actions.ts`
- Test: `apps/hris/src/server/queries/timesheet-payroll-validation.test.ts`

**Langkah:**
1. Di `app/(app)/layout.tsx`, hitung `canUseTimesheet = Boolean(activeContract?.wageType === "HOURLY" || employee?.requiresTimesheet)` dan teruskan ke `ShellContainer` → `AppSidebar` & `MobileBottomNav` agar menu **Timesheet Saya** tampil bagi pegawai `HOURLY` maupun pegawai `MONTHLY` yang dicentang `requiresTimesheet`.
2. Di `timesheet/page.tsx`:
   - Hitung `canUseTimesheet = activeContract?.wageType === "HOURLY" || Boolean(employee?.requiresTimesheet)`.
   - Jika `!canUseTimesheet && canReview`, tetap redirect ke `/timesheet/persetujuan`.
   - Jika `canUseTimesheet`, tampilkan `TimesheetView` (meskipun pegawai tersebut juga seorang Manajer/Reviewer; tambahkan tombol/tautan cepat menuju `/timesheet/persetujuan` bila `canReview` bernilai `true`).
   - Jika `!canUseTimesheet && !canReview`, tampilkan pesan informatif bahwa pencatatan timesheet belum diaktifkan oleh HR pada profil kepegawaiannya.
3. Di `timesheet.actions.ts`, tambahkan/pastikan helper otorisasi `assertCanUseTimesheet(employeeId)` memeriksa `activeContract.wageType === "HOURLY" || employee.requiresTimesheet` sebelum membuat/mengubah entry atau mengajukan timesheet.
4. Di `timesheet-view.tsx`, pastikan pegawai `MONTHLY` dengan `requiresTimesheet` melihat badge **"Catatan Aktivitas (Gaji Tetap)"** (bukan estimasi upah per jam) dan tetap bisa memilih **banyak atasan** (`TimesheetReviewer`) saat mengajukan.
5. Verifikasi bahwa `getTimesheetValidationForPayroll` (`timesheet.queries.ts`) dan `payroll.service.ts` tetap hanya memeriksa pegawai `wageType: "HOURLY"` sehingga peneliti `MONTHLY` tidak memblokir payroll.
6. **Quality Guard Task 3 (Akhir):** Jalankan `git grep` dampak di seluruh monorepo, `pnpm typecheck` (9 package), `pnpm lint`, `pnpm exec vitest run apps/hris`, dan `pnpm --filter @pspk/hris build`.

---

## Prasyarat Keputusan Bisnis Sebelum Eksekusi
1. Untuk peneliti `MONTHLY` yang mengajukan ke **banyak atasan** sekaligus: apakah aturan persetujuan tetap **"Sah jika seluruh atasan yang dipilih menyetujui"** (perilaku `TimesheetReviewer` saat ini)?
2. Apakah peneliti `MONTHLY` perlu masuk ke daftar pengingat otomatis (`/api/cron/timesheet-reminder`) atau cukup opsional/khusus `HOURLY`?
