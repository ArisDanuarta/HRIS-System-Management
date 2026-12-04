# Rencana Implementasi Pusat Pengaturan Payroll, Template Komponen Gaji & Transparansi Pajak PPh 21

> **Untuk agen/engineer pelaksana:** Gunakan alur kerja `executing-plans` atau `subagent-driven-development` untuk mengerjakan tugas satu per satu. Jangan menjalankan `git commit` atau `git push` otomatis tanpa persetujuan eksplisit pengguna.

**Tujuan:** Memperbaiki keamanan dan akurasi mesin hitung PPh 21 (TER & Pasal 17 masa pajak terakhir), menyatukan pengaturan payroll ke halaman khusus `/tata-kelola/payroll` dengan model template komponen gaji hibrid (bawaan template + penyesuaian khusus di halaman matriks maupun di form karyawan), serta menghadirkan halaman transparansi pajak `/panduan-pajak`.

**Arsitektur:** Perubahan terbagi menjadi 6 tahap berurutan agar uji coba Januari 2027 aman: (1) `A1` keamanan, migrasi `EmployeeAnnualTaxProfile`, perbaikan mesin hitung `NON_TAXABLE`, masa pajak terakhir, dan `TAX_REFUND`; (2) `C1` halaman baca `/panduan-pajak` yang menurunkan seluruh angka dari `ter-tables.ts`; (3) `A2` `GROSS_UP` iteratif penuh setelah konfirmasi HR; (4) `B` backend RBAC berbasis `assertCan()`, audit log lengkap, validasi tarif, snapshot tarif/komponen, dan dukungan template komponen gaji; (5) `C2` UI Pusat Pengaturan Payroll `/tata-kelola/payroll` (7 tab termasuk Template & Matriks Penyesuaian Komponen Gaji serta integrasinya ke `Step4Compensation`); (6) `D` penggabungan THR ke masa pajak yang sama sebelum THR 2027.

**Tech Stack:** Next.js `16.3.5` (App Router), React `19.2.8`, TypeScript strict, Prisma `5.22.0` (`multiSchema` PostgreSQL 17), Better Auth `1.2.9`, `@pspk/rbac`, `@pspk/shared`, `@pspk/ui` (Tailwind CSS v4, token `brand.css`, Lucide icons), Zod `3.25.76`, ExcelJS `4.4.0`, PDFKit `0.20.2`, Vitest `5.0.1`.

**Dokumen Acuan (Spec):**
- `docs/rancangan-pusat-pengaturan-payroll.md` (Draf 4)
- `docs/audit-payroll-settings.md`
- Permintaan pengguna: model template komponen gaji hibrid (1 halaman khusus untuk mengisi template & menyesuaikan per pegawai, terbaca otomatis saat tambah karyawan baru, serta tetap bisa disesuaikan di form karyawan) + transparansi perhitungan pajak (TER & PTKP).

---

## Global Constraints

1. **Bahasa UI & Istilah:** Teks yang dilihat pengguna memakai Bahasa Indonesia baku dan profesional (hindari istilah slang atau bahasa Inggris mentah di label UI). Kode, nama simbol, dan komentar teknis memakai Bahasa Inggris.
2. **Tanpa Vercel/Supabase:** Seluruh fitur berjalan di stack Docker + PostgreSQL + filesystem `@pspk/storage`.
3. **Database & Migrasi:** Perubahan skema hanya melalui Prisma migration. Uji migrasi hanya pada database lokal/uji, dilarang menyentuh database produksi.
4. **Otorisasi di Server:** Setiap Server Action, query, dan API route wajib memeriksa sesi dan izin melalui `assertCan()` / `can()` dari `@pspk/rbac`, bukan pengecekan `role.key` langsung.
5. **Satu Sumber Angka Pajak:** Seluruh angka PTKP, kategori TER, lapisan bruto TER A/B/C, Pasal 17, dan Biaya Jabatan harus bersumber dari `apps/hris/src/server/services/tax/ter-tables.ts`.
6. **Batasan Lingkup Uji Coba:** Jangan mengimplementasikan zakat, saldo awal pajak tengah tahun, lembur, prorata masuk/keluar, maupun potongan absensi otomatis pada versi pertama ini.
7. **Verifikasi Wajib:** Setiap tugas selesai harus lolos `pnpm vitest run` (test terkait), `pnpm typecheck`, dan `pnpm lint`.

## Review Focus (Mode Kegagalan Kritis yang Wajib Diuji)

1. **Perbatasan Lapisan TER pada `GROSS_UP`:** Ketika penambahan `ALW_TAX` mendorong bruto tepat melewati batas lapisan (mis. tarif melonjak dari 2% ke 2,25%), rumus satu langkah meleset; wajib memakai iterasi konvergen dan diuji pada nilai tepat di bawah batas lapisan.
2. **Pegawai Berhenti Kerja dengan Kontrak `TERMINATED`/`EXPIRED`:** Saat HR menandai pegawai berhenti pada bulan berjalan, kontrak aktif bisa sudah berubah status menjadi `TERMINATED`/`EXPIRED`; query payroll wajib mengambil kontrak terakhir yang masih berlaku pada bulan periode tersebut agar tidak gagal hitung.
3. **Penutupan Tarif Otomatis (`autoClosePrevious`) pada Tarif Terpakai:** Mengunci edit/hapus baris tarif yang sudah dipakai slip tidak boleh memblokir penutupan otomatis `effectiveTo` saat menjadwalkan tarif baru, selama `effectiveTo` baru tidak lebih awal dari akhir periode terakhir yang memakai tarif itu.
4. **Konsistensi `TAX_REFUND` pada Slip, Ekspor Excel, dan `cashEarningsAmount`:** Baris `TAX_REFUND` tidak boleh masuk `cashEarningsAmount` atau `taxableGross`, tetapi wajib menambah `netAmount` dan dipetakan ke kolom pajak pada Excel Ledger berdasarkan `code`, bukan pencocokan teks label.
5. **Sinkronisasi Template Komponen vs *Override* di Form Karyawan:** Pegawai baru atau pegawai tanpa baris `EmployeeSalaryComponent` harus melihat nominal bawaan template sebagai pratinjau/bawaan di `Step4Compensation`, dan mengubah nominal di form harus membuat *override* tanpa merusak nilai template global/grade untuk pegawai lain.

---

## Peta Struktur Berkas

| Berkas | Aksi | Tanggung Jawab |
| --- | --- | --- |
| `packages/db/prisma/schema/hris.prisma` | Modify | Tambah model `EmployeeAnnualTaxProfile` (dan `SalaryTemplate` / `SalaryTemplateItem` bila HR memilih template per grade/ikatan kerja) |
| `packages/rbac/src/permissions.ts` & `roles.ts` | Modify | Tambah permission `hris.payroll.regulation:manage` dan tautkan ke `super_admin` |
| `apps/hris/src/server/actions/employee.actions.ts` | Modify | Cek sesi + `hris.employee.write:all` pada `checkEmployeeNoAvailabilityAction`, hapus kebocoran `fullName` |
| `apps/hris/src/app/api/documents/[...path]/route.ts` | Modify | Wajibkan login + izin baca slip/payroll pada prefix `branding/*` |
| `apps/hris/src/lib/payroll/payslip-calculator-core.ts` | Modify | Saring `NON_TAXABLE` dari `taxableGross`, `monthsWorked` unik, `TAX_REFUND` (non-`NETT`), tandai `NETT` lebih potong & `requireManualTaxCalc`, `GROSS_UP` iteratif, snapshot detail |
| `apps/hris/src/server/services/payroll.service.ts` | Modify | Filter slip final (`APPROVED`/`PUBLISHED`/`LOCKED`), blokir jika bulan sebelumnya belum final, cakupan status `ACTIVE`/`PROBATION`/`ON_LEAVE`/berhenti, inisialisasi/baca `EmployeeAnnualTaxProfile`, tolak hitung ulang pada `PUBLISHED`, wajibkan alasan `revert`, gabung bruto `THR` (Tahap D) |
| `apps/hris/src/lib/payslip-document-builder.ts` & `apps/hris/src/components/payslip/payslip-document.tsx` | Modify | Tampilkan baris `TAX_REFUND` tersendiri di luar `ALW_OTHER` dan rincian perhitungan Desember di detail slip |
| `apps/hris/src/lib/payroll-export.ts` | Modify | Kenali `code === "TAX_REFUND"` di Ledger & Ringkasan Eksekutif Excel |
| `apps/hris/src/lib/tax-explanation.ts` | Modify | Refaktor teks statis PTKP & batas 0% agar diturunkan langsung dari `ter-tables.ts` |
| `apps/hris/src/app/(app)/panduan-pajak/page.tsx` & `apps/hris/src/components/tax/tax-guide-view.tsx` | Create | Halaman baca `/panduan-pajak` untuk semua pengguna login, responsif mobile 2 kolom |
| `apps/hris/src/server/actions/payroll-settings.actions.ts` & `payroll.actions.ts` | Modify | Ganti `assertHrAdmin` ke `assertCan()`, validasi tumpang tindih tarif, kunci tarif terpakai (kecuali `autoClosePrevious` valid), skema Zod `SalaryComponent`, audit log lengkap |
| `apps/hris/src/server/queries/payroll-settings.queries.ts` & `payroll.queries.ts` | Modify | Tambah query kesehatan Ringkasan, riwayat `AuditLog` payroll, dampak tarif, dan matriks komponen gaji pegawai |
| `apps/hris/src/lib/pdf/employee-profile-pdf.ts` & `compensation-simulation.ts` & `app/(app)/karyawan/[id]/page.tsx` | Modify | Hapus hardcode `0.01` di PDF, seragamkan filter `isActive` & fallback `appliesBpjs` |
| `apps/hris/src/app/(app)/tata-kelola/payroll/page.tsx` & `apps/hris/src/components/payroll/payroll-hub-view.tsx` | Create | Halaman Pusat Pengaturan Payroll (7 tab: Ringkasan, Komponen & Template, BPJS & JKK, Pajak PPh 21, Simulasi, Slip & Bank, Riwayat) |
| `apps/hris/src/components/payroll/salary-matrix-panel.tsx` | Create | Panel Template Komponen Gaji & Matriks Penyesuaian per Pegawai di dalam tab Komponen Gaji |
| `apps/hris/src/components/karyawan/form/steps/step-4-compensation.tsx` | Modify | Tampilkan nilai bawaan template otomatis saat tambah/ubah karyawan + lencana Template vs Penyesuaian Khusus |
| `apps/hris/src/components/shell/app-sidebar.tsx` & `apps/hris/src/app/(app)/tata-kelola/page.tsx` & `apps/hris/next.config.ts` | Modify | Visibilitas menu berbasis permission, tautan `/panduan-pajak`, serta redirect URL pengaturan lama ke `/tata-kelola/payroll` |

---

## Tahap A1: Keamanan, Migrasi Data Pajak Tahunan & Perbaikan Inti PPh 21

### Task 1: Pengamanan `checkEmployeeNoAvailabilityAction` dan `/api/documents/branding/*`

**Files:**
- Modify: `apps/hris/src/server/actions/employee.actions.ts:99-132`
- Modify: `apps/hris/src/app/api/documents/[...path]/route.ts:311-335`
- Test: `apps/hris/src/server/actions/employee.actions.test.ts` (Create)
- Test: `apps/hris/src/app/api/documents/[...path]/route.test.ts:508-511`

- [ ] **Step 1: Tulis unit test yang gagal** untuk memastikan permintaan tanpa sesi ditolak pada `checkEmployeeNoAvailabilityAction` (dan nama pegawai tidak dikembalikan), serta permintaan tanpa sesi/izin ditolak (`401`/`403`) pada `/api/documents/branding/*` sementara pemilik slip (`hris.payslip.read:own`) tetap mendapat `200` untuk aset kop/logo lembaga.
- [ ] **Step 2: Jalankan test untuk verifikasi gagal:**
  `pnpm vitest run apps/hris/src/server/actions/employee.actions.test.ts apps/hris/src/app/api/documents/\[...path\]/route.test.ts`
- [ ] **Step 3: Implementasikan perubahan minimal:**
  - Di `employee.actions.ts`: panggil `getAuthenticatedActor()` dan `assertCan(authCtx, "hris.employee.write:all")`; ubah `select: { id: true }`; hapus `existingName` dan `existing.fullName` dari pesan respons.
  - Di `route.ts`: hapus `key.startsWith("branding/")` dari `isPublicAsset`; tambahkan izin `branding/` di `checkDocumentAccess` untuk pemegang `hris.payslip.read:own`, `hris.payroll.read:all`, atau `hris.payroll.manage:all`.
- [ ] **Step 4: Jalankan verifikasi:**
  `pnpm vitest run apps/hris/src/server/actions/employee.actions.test.ts apps/hris/src/app/api/documents/\[...path\]/route.test.ts apps/hris/src/components/payslip/payslip-document.test.ts && pnpm --filter @pspk/hris typecheck && pnpm --filter @pspk/hris lint`

### Task 2: Migrasi Prisma `EmployeeAnnualTaxProfile`

**Files:**
- Modify: `packages/db/prisma/schema/hris.prisma` (relasi di `Employee` dan model baru `EmployeeAnnualTaxProfile`)
- Create: `packages/db/prisma/migrations/<timestamp>_add_employee_annual_tax_profile/migration.sql`

- [ ] **Step 1: Tambahkan model `EmployeeAnnualTaxProfile`** (`id`, `employeeId`, `year`, `initialPtkpStatus`, `requireManualTaxCalc`, `manualTaxReason`, `createdAt`, `updatedAt`, `@@unique([employeeId, year])`, `@@index([year])`, `@@map("employee_annual_tax_profiles")`, `@@schema("hris")`) dan relasi `annualTaxProfiles` di `Employee`.
- [ ] **Step 2: Buat berkas migrasi aditif** (pastikan hanya `CREATE TABLE` baru agar tidak menyentuh indeks GIN/trigram lokal pada `candidates`), lalu jalankan di DB lokal:
  `pnpm --filter @pspk/db migrate:deploy && pnpm --filter @pspk/db generate`
- [ ] **Step 3: Verifikasi status & kompilasi:**
  `pnpm --filter @pspk/db exec dotenv -e ../../.env -- prisma migrate status && pnpm typecheck`

### Task 3: Perbaikan `NON_TAXABLE`, `monthsWorked` Unik & Filter Slip Final

**Files:**
- Modify: `apps/hris/src/lib/payroll/payslip-calculator-core.ts:603-661`
- Modify: `apps/hris/src/server/services/payroll.service.ts:95-125,216-264`
- Test: `apps/hris/src/server/services/payroll/payslip-calculator.test.ts` & `apps/hris/src/server/services/payroll.service.test.ts`

**Interfaces:**
- `PastPayslipInput` menerima properti `month: number` dan `kind?: "REGULAR" | "THR"`.
- `calculateEmployeePayslipPure` menghitung `monthsWorked` dari `new Set([...pastPayslips.map(p => p.month), month]).size`.

- [ ] **Step 1: Tulis unit test yang gagal** untuk:
  - Komponen `EARNING` bertanda `taxTreatment: "NON_TAXABLE"` (kode non-`ER_`) tidak masuk `taxableGross`, tetap masuk `cashEarningsAmount` dan `netAmount`.
  - Slip `THR` di tahun yang sama ikut menyumbang penghasilan bruto & pajak terpotong, tetapi tidak menggandakan `monthsWorked` pada bulan yang sama.
  - `calculatePeriodPayroll` pada masa pajak terakhir menolak kalkulasi jika ada `PayrollPeriod` bulan sebelumnya di tahun yang sama berstatus `DRAFT` atau `CALCULATED` (menyebutkan nama bulannya), dan hanya memuat `pastPayslips` berstatus `APPROVED`, `PUBLISHED`, atau `LOCKED`.
- [ ] **Step 2: Jalankan test untuk verifikasi gagal:**
  `pnpm vitest run apps/hris/src/server/services/payroll/payslip-calculator.test.ts apps/hris/src/server/services/payroll.service.test.ts`
- [ ] **Step 3: Implementasikan perbaikan** di `payslip-calculator-core.ts` dan `payroll.service.ts`.
- [ ] **Step 4: Jalankan test & typecheck untuk verifikasi lulus.**

### Task 4: Masa Pajak Terakhir (Desember & Bulan Berhenti), Cakupan Status Pegawai & `EmployeeAnnualTaxProfile`

**Files:**
- Modify: `apps/hris/src/server/services/payroll.service.ts:125-160,265-430`
- Modify: `apps/hris/src/lib/payroll/payslip-calculator-core.ts:248-270,612-662,730-753`
- Test: `apps/hris/src/server/services/payroll.service.test.ts` & `apps/hris/src/server/services/payroll/payslip-calculator.test.ts`

- [ ] **Step 1: Tulis unit test yang gagal** untuk:
  - Query `calculatePeriodPayroll` mencakup pegawai `ACTIVE`, `PROBATION`, `ON_LEAVE`, serta pegawai `RESIGNED`/`TERMINATED` yang `endDate`-nya jatuh pada bulan dan tahun periode tersebut (dengan kontrak yang berlaku pada bulan itu).
  - Penentuan `isLastTaxPeriod = month === 12 || (employee.endDate berada di bulan & tahun periode)` memicu rekonsiliasi Pasal 17 pada bulan berhenti kerja (mis. April).
  - Auto-inisialisasi `EmployeeAnnualTaxProfile` dari `Employee.ptkpStatus` pada slip pertama tahun berjalan tanpa menimpa saat hitung ulang; memakai `initialPtkpStatus` untuk rekonsiliasi meski `Employee.ptkpStatus` berubah di tengah tahun.
  - Pegawai dengan `requireManualTaxCalc = true` dilewati dari kalkulasi otomatis PPh 21 masa pajak terakhir dan dicatat dalam daftar peringatan hasil kalkulasi (`skippedManualTax` / catatan pada snapshot).
- [ ] **Step 2: Jalankan test untuk verifikasi gagal.**
- [ ] **Step 3: Implementasikan logika** di `payroll.service.ts` dan `payslip-calculator-core.ts`, termasuk menyimpan rincian langkah 1 sampai 6 Pasal 17 ke `Payslip.snapshot.taxReconciliation`.
- [ ] **Step 4: Jalankan test & typecheck untuk verifikasi lulus.**

### Task 5: Pengembalian Lebih Potong `TAX_REFUND`, Builder Dokumen, Excel & Simulasi 12 Bulan

**Files:**
- Modify: `apps/hris/src/lib/payroll/payslip-calculator-core.ts:650-767`
- Modify: `apps/hris/src/lib/payslip-document-builder.ts:10-34,190-275`
- Modify: `apps/hris/src/components/payslip/payslip-document.tsx`
- Modify: `apps/hris/src/lib/payroll-export.ts:451-515,641-664`
- Modify: `apps/hris/src/components/payroll/payslip-detail-modal.tsx` (tampilkan rincian langkah 1–6 bila ada)
- Test: `apps/hris/src/server/services/payroll/payslip-calculator.test.ts`, `apps/hris/src/lib/payroll-export.test.ts`, `apps/hris/src/components/payslip/payslip-document.test.ts`, `apps/hris/src/server/services/tax/pph21-calculator.test.ts`

- [ ] **Step 1: Tulis unit test yang gagal** mencakup seluruh kasus Bagian 7.5 (kecuali `GROSS_UP`):
  - Kurang potong, lebih potong (`TAX_REFUND` bertipe `EARNING`, `NON_TAXABLE`, tidak masuk `cashEarningsAmount`, tidak masuk `taxableGross`, menambah `netAmount`), nihil.
  - Pegawai `NETT` saat lebih potong tidak menghasilkan baris `TAX_REFUND` otomatis melainkan ditandai butuh hitung manual.
  - Invariant baru: `netAmount === cashEarningsAmount - employeeDeductions - pph21Amount + taxRefundAmount`.
  - Simulasi 12 bulan sesuai contoh Bagian 7.3 (`TK_0`, bruto Rp10.454.000/bln, iuran pegawai Rp300.000/bln): kasus setahun penuh + THR Rp10.000.000 menghasilkan kurang potong **Rp322.840**, dan kasus berhenti April tanpa THR menghasilkan lebih potong **Rp784.050**.
  - Test `payslip-document-builder` dan `payroll-export` memastikan `TAX_REFUND` tampil sebagai baris tersendiri (bukan Tunjangan Lainnya) dan masuk kolom pajak di Excel Ledger.
- [ ] **Step 2: Jalankan test untuk verifikasi gagal.**
- [ ] **Step 3: Implementasikan** `TAX_REFUND` di engine, document builder, komponen slip, dan Excel export.
- [ ] **Step 4: Jalankan seluruh suite test payroll & typecheck/lint:**
  `pnpm vitest run && pnpm typecheck && pnpm lint`

---

## Tahap C1: Halaman Panduan Pajak (`/panduan-pajak`) & Single Source of Truth

### Task 6: Refaktor `tax-explanation.ts` dan Pembuatan Halaman `/panduan-pajak`

**Files:**
- Modify: `apps/hris/src/lib/tax-explanation.ts:30-135`
- Create: `apps/hris/src/app/(app)/panduan-pajak/page.tsx`
- Create: `apps/hris/src/components/tax/tax-guide-view.tsx`
- Modify: `apps/hris/src/components/slip-gaji/payslip-list-view.tsx`, `apps/hris/src/components/payroll/payroll-detail-view.tsx`, `apps/hris/src/components/shell/app-sidebar.tsx` (tautan baca untuk semua user login)
- Test: `apps/hris/src/lib/tax-explanation.test.ts` (Create)

- [ ] **Step 1: Tulis unit test** yang memverifikasi seluruh nominal PTKP, kategori TER, dan batas bruto 0% pada `PTKP_EXPLANATION_MAP` identik dengan `PTKP_ANNUAL_AMOUNT`, `PTKP_TO_TER_CATEGORY`, dan `TER_*_TABLE` di `ter-tables.ts`.
- [ ] **Step 2: Refaktor `tax-explanation.ts`** agar mengekstrak angka dinamis dari `ter-tables.ts`.
- [ ] **Step 3: Bangun `/panduan-pajak` (`tax-guide-view.tsx`)** sesuai Bagian 8:
  - 7 bagian berurutan (Jan–Nov vs Des, tabel PTKP + kode TK/K, tab TER A/B/C dengan kolom cari bruto yang menyorot lapisan berlaku, alur Desember Pasal 17, 2 contoh kasus fiktif 7.3, penjelasan metode pajak, FAQ).
  - Responsif mobile: tabel TER 2 kolom (rentang bruto & tarif) tanpa geser horizontal; dasar aturan & tanggal terakhir diperiksa tercantum.
  - Tidak menampilkan data pegawai lain; dapat diakses semua pengguna login.
- [ ] **Step 4: Jalankan test, `typecheck`, `lint`, dan verifikasi tampilan desktop & mobile.**

---

## Tahap A2: `GROSS_UP` Penuh (Menunggu Keputusan HR atas Butir 6.2)

### Task 7: Kalkulasi `GROSS_UP` Iteratif untuk Bulanan (TER) dan Masa Pajak Terakhir (Pasal 17)

**Files:**
- Modify: `apps/hris/src/server/services/tax/pph21-calculator.ts`
- Modify: `apps/hris/src/lib/payroll/payslip-calculator-core.ts:617-708`
- Test: `apps/hris/src/server/services/tax/pph21-calculator.test.ts` & `apps/hris/src/server/services/payroll/payslip-calculator.test.ts`

- [ ] **Step 1: Tulis unit test yang gagal** untuk:
  - `GROSS_UP` Jan–Nov di mana penambahan `ALW_TAX` menggeser bruto ke lapisan TER berikutnya hingga konvergen (`ALW_TAX === Math.round((baseTaxableGross + ALW_TAX) * findTerRate(..., baseTaxableGross + ALW_TAX))`).
  - Kasus tepat di perbatasan dua lapisan TER (verifikasi tidak terjadi osilasi tak hingga; sediakan batas iterasi aman).
  - `GROSS_UP` masa pajak terakhir (Desember / berhenti) di mana `ALW_TAX` Desember dihitung iteratif atas Pasal 17 tahunan sehingga pajak terutang setahun dikurangi potongan Jan–Nov sama dengan `ALW_TAX` Desember.
- [ ] **Step 2: Jalankan test untuk verifikasi gagal.**
- [ ] **Step 3: Implementasikan fungsi solver `calculateGrossUpTer` dan `calculateGrossUpAnnualPasal17`** serta hubungkan ke `payslip-calculator-core.ts`.
- [ ] **Step 4: Jalankan seluruh unit test, `typecheck`, dan `lint`.**

---

## Tahap B: Backend Pusat Pengaturan, RBAC, Audit & Template Komponen Gaji

### Task 8: RBAC Berbasis `assertCan()` dan Permission `hris.payroll.regulation:manage`

**Files:**
- Modify: `packages/rbac/src/permissions.ts` & `packages/rbac/src/roles.ts`
- Modify: `apps/hris/src/server/actions/payroll.actions.ts`, `payroll-settings.actions.ts`, `grade.actions.ts`, `employment-type.actions.ts`
- Modify: `apps/hris/src/app/(app)/payroll/page.tsx`, `payroll/[id]/page.tsx`, `tata-kelola/page.tsx`, `apps/hris/src/components/shell/app-sidebar.tsx`
- Test: `apps/hris/src/server/actions/payroll-settings.actions.test.ts`

- [ ] **Step 1: Tambahkan `hris.payroll.regulation:manage`** di `PERMISSIONS` dan tautkan ke `super_admin` di `SYSTEM_ROLES`.
- [ ] **Step 2: Tulis test otorisasi** (peran kustom dengan `hris.payroll.read:all` bisa membaca tetapi ditolak mutasi; `admin_hr` dengan `hris.payroll.manage:all` bisa ubah komponen/JKK/slip/bank tetapi ditolak ubah `StatutoryRate`; `super_admin` bisa semua).
- [ ] **Step 3: Ganti pengecekan `role.key` langsung** di semua Server Action payroll/settings/grade/ikatan-kerja, halaman server, dan visibilitas menu `AppSidebar` dengan `assertCan()` / `can()`.
- [ ] **Step 4: Jalankan `sync-prod` di DB lokal** untuk menyinkronkan permission baru, lalu jalankan test, `typecheck`, dan `lint`.

### Task 9: Validasi Tarif, Penguncian Status `PUBLISHED`, Snapshot Lengkap, Audit & Konsistensi Simulasi/PDF

**Files:**
- Modify: `apps/hris/src/server/actions/payroll-settings.actions.ts`, `payroll.actions.ts`, `grade.actions.ts`
- Modify: `apps/hris/src/server/services/payroll.service.ts` & `apps/hris/src/lib/payroll/payslip-calculator-core.ts`
- Modify: `apps/hris/src/lib/pdf/employee-profile-pdf.ts:941`, `apps/hris/src/components/karyawan/form/compensation-simulation.ts`, `apps/hris/src/app/(app)/karyawan/[id]/page.tsx:585-655`
- Test: `apps/hris/src/server/actions/payroll-settings.actions.test.ts`, `apps/hris/src/server/services/payroll-revert.test.ts`, `apps/hris/src/lib/pdf/employee-profile-pdf.test.ts`

- [ ] **Step 1: Wajibkan tarif BPJS aktif** (lempar error jelas jika program wajib tidak punya tarif aktif pada bulan periode, hentikan silent zero).
- [ ] **Step 2: Validasi tarif berversi:** tolak `effectiveFrom` bukan tanggal 1, tolak rentang tumpang tindih, tolak edit/hapus baris yang sudah dipakai slip (cek ID tarif di `Payslip.snapshot` atau irisan tanggal untuk slip lama), tetapi izinkan `autoClosePrevious` memperbarui `effectiveTo` selama tidak lebih awal dari periode terakhir pemakai tarif.
- [ ] **Step 3: Penguncian & Audit:** tolak hitung ulang & koreksi jam pada periode `PUBLISHED`/`LOCKED`; wajibkan alasan eksplisit pada `revertPayrollPeriod`; tambahkan skema Zod di `createOrUpdateSalaryComponentAction`; lengkapi `before`/`after` audit pada komponen, pengaturan, upload/hapus branding, dan komponen pegawai; simpan ID & nilai tarif + komponen di `Payslip.snapshot`.
- [ ] **Step 4: Samakan simulasi & PDF profil:** saring `isActive: true` dan samakan fallback `appliesBpjs` di simulasi; ganti hardcode `0.01` di `employee-profile-pdf.ts` dengan hasil mesin hitung / `StatutoryRate` aktif.
- [ ] **Step 5: Jalankan test, `typecheck`, dan `lint`.**

### Task 10: Backend Query Pusat Pengaturan & Sistem Template Komponen Gaji Hibrid

**Files:**
- Modify (jika HR memilih template per Grade/Ikatan Kerja): `packages/db/prisma/schema/hris.prisma` + migrasi baru untuk `SalaryTemplate` & `SalaryTemplateItem`; jika standar global cukup memakai `SalaryComponent.defaultValue` + `calcType`.
- Modify: `apps/hris/src/server/queries/payroll-settings.queries.ts` & `payroll.queries.ts`
- Modify: `apps/hris/src/server/actions/payroll.actions.ts` (atau buat `salary-template.actions.ts` terpisah agar fokus)
- Test: `apps/hris/src/server/actions/payroll-settings.actions.test.ts`

- [ ] **Step 1: Buat query tab Ringkasan & Riwayat** (deteksi program BPJS tanpa tarif aktif, tumpang tindih, batas JP kadaluarsa, pegawai tanpa kontrak/ikatan kerja, serta riwayat `AuditLog` entitas payroll + endpoint pratinjau dampak tarif sebelum-sesudah).
- [ ] **Step 2: Buat query & action Matriks Komponen Gaji Pegawai** (membaca seluruh pegawai aktif beserta nilai efektif komponen: *"Mengikuti Template"* vs *"Penyesuaian Khusus"*, plus action batch/tunggal untuk menyetel atau menghapus *override* `EmployeeSalaryComponent` dengan audit log).
- [ ] **Step 3: Jalankan test & `typecheck`.**

---

## Tahap C2: UI Pusat Pengaturan Payroll, Template Komponen & Integrasi Form Karyawan

### Task 11: Halaman `/tata-kelola/payroll` (7 Tab), Redirect URL Lama & Tab Matriks/Template Komponen

**Files:**
- Create: `apps/hris/src/app/(app)/tata-kelola/payroll/page.tsx`
- Create: `apps/hris/src/components/payroll/payroll-hub-view.tsx`
- Create: `apps/hris/src/components/payroll/salary-matrix-panel.tsx`
- Modify: `apps/hris/src/components/tata-kelola/tata-kelola-view.tsx`, `apps/hris/src/app/(app)/payroll/page.tsx`, `apps/hris/next.config.ts:45-53`, `apps/hris/src/app/(app)/payroll/pengaturan/page.tsx`, `apps/hris/src/app/(app)/payroll/komponen/page.tsx`

- [ ] **Step 1: Bangun `PayrollHubView` di `/tata-kelola/payroll`** dengan 7 tab (`ringkasan`, `komponen`, `bpjs`, `pajak`, `simulasi`, `slip-bank`, `riwayat`):
  - Desktop: tab horizontal di atas konten; Mobile: dropdown mengikuti pola `TataKelolaView`.
  - Setiap tab memiliki state *loading*, *empty*, *error*, dan *no-permission*.
  - Tab **Komponen Gaji** memisahkan Komponen Otomatis (terkunci + info dampak) dan Komponen Yayasan + **Template & Matriks Penyesuaian Pegawai** (`SalaryMatrixPanel`) tempat HR bisa memilih pegawai untuk penyesuaian khusus.
  - Tab **BPJS** menampilkan alur *"Jadwalkan tarif baru"* dengan pratinjau dampak gaji sebelum-sesudah dan konfirmasi tutup tarif lama (hanya aktif untuk pemilik `hris.payroll.regulation:manage`).
  - Tab **Pajak PPh 21** menampilkan ringkasan parameter aktif dari `ter-tables.ts` + tautan ke `/panduan-pajak`.
  - Tab **Slip & Bank** menggabungkan pengaturan rekening pengirim, kop surat (`logoKey`, `headerBannerKey`), serta teks keterangan elektronik (`disclaimerText`) tanpa field tanda tangan/stempel yang sudah tidak dipakai pada cetakan slip.
  - Tab **Simulasi** menjalankan `calculateEmployeePayslipPure` secara transparan langkah demi langkah tanpa menyimpan ke DB.
- [ ] **Step 2: Arahkan semua URL & tautan lama** (`?tab=payroll-komponen`, `payroll-tarif`, `bank-pengirim`, `kop-dokumen`, `/payroll/komponen`, `/payroll/pengaturan`) ke `/tata-kelola/payroll?tab=...`, dan perbarui `revalidatePath` di seluruh action terkait.

### Task 12: Integrasi Template Otomatis ke Form Tambah/Ubah Karyawan (`Step4Compensation`)

**Files:**
- Modify: `apps/hris/src/components/karyawan/form/steps/step-4-compensation.tsx`
- Modify: `apps/hris/src/components/karyawan/form/employee-form.context.tsx`
- Modify: `apps/hris/src/app/(app)/karyawan/baru/page.tsx` & `apps/hris/src/app/(app)/karyawan/[id]/ubah/page.tsx`

- [ ] **Step 1: Saat membuka form tambah karyawan baru** (`/karyawan/baru`) dan memilih Grade / Ikatan Kerja, tampilkan komponen template yang berlaku beserta nominal bawaannya secara otomatis dengan lencana **"Mengikuti Template"** dan ikutkan langsung ke simulasi THP di bagian bawah Seksi 4.1.
- [ ] **Step 2: Pada mode tambah maupun ubah karyawan**, izinkan HR mengubah nominal komponen di form (otomatis menyimpan sebagai *override* `EmployeeSalaryComponent` dengan lencana **"Penyesuaian Khusus"**) atau menekan *"Kembalikan ke Template"* untuk menghapus *override*.
- [ ] **Step 3: Perbarui tautan `"Kelola Katalog"`** di Seksi 4.1 ke `/tata-kelola/payroll?tab=komponen`.
- [ ] **Step 4: Jalankan `pnpm typecheck`, `pnpm lint`, `pnpm build`, dan uji responsivitas desktop/tablet/mobile.**

---

## Tahap D: Penggabungan THR ke Masa Pajak yang Sama (Sebelum Akhir Februari 2027)

### Task 13: Kalkulasi `PayrollKind.THR` tanpa Mengulang Gaji Pokok/BPJS + TER Gabungan

**Files:**
- Modify: `apps/hris/src/server/services/payroll.service.ts`
- Modify: `apps/hris/src/lib/payroll/payslip-calculator-core.ts`
- Test: `apps/hris/src/server/services/payroll.service.test.ts` & `apps/hris/src/server/services/payroll/payslip-calculator.test.ts`

- [ ] **Step 1: Tulis unit test yang gagal** untuk periode `THR` pada bulan yang sama dengan periode `REGULAR`:
  - Periode `THR` tidak menghitung ulang `BASE_SALARY`/`WAGE_HOURLY` maupun premi BPJS bulanan.
  - Bruto pajak periode `THR` digabung dengan bruto periode `REGULAR` di bulan & tahun yang sama untuk mencari tarif TER gabungan, lalu PPh 21 periode `THR` = `PPh21_TER(Bruto_Gabungan) - PPh21_Sudah_Dipotong_Bulan_Sama` (dan sebaliknya bila THR terbit lebih dulu sebelum `REGULAR`).
- [ ] **Step 2: Implementasikan dan verifikasi** dengan contoh perhitungan THR Maret 2027, `pnpm vitest run`, `pnpm typecheck`, `pnpm lint`, dan `pnpm build`.

---

## Prasyarat Keputusan Bisnis dari HR Sebelum Tahap Terkait Dikerjakan

1. **Untuk Task 10–12 (Template Komponen Gaji):** Apakah template cukup satu standar global per komponen (`SalaryComponent.defaultValue`) atau perlu berbeda per **Grade / Jabatan / Ikatan Kerja**?
2. **Untuk Tahap A1 (Task 4):** Bagaimana aturan pembayaran pegawai berstatus `ON_LEAVE` (cuti berbayar vs cuti di luar tanggungan)?
3. **Untuk Tahap A2 (Task 7):** Apakah yayasan memiliki pegawai dengan metode `GROSS_UP`?
4. **Untuk Tahap B (Task 8–9):** Apakah tarif regulasi (`StatutoryRate`) dikunci khusus untuk `super_admin`, bolehkah `PUBLISHED` dibatalkan via revert beralasan, dan apakah ekspor periode lama memakai rekening snapshot atau rekening terbaru?
5. **Untuk Tahap D (Task 13):** Bagaimana kebijakan resmi nominal THR (1x gaji/tunjangan tetap, prorata `< 12` bulan, dan urutan penerbitan terhadap gaji reguler Maret 2027)?
