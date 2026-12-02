# Unifikasi Penginputan Gaji, Komponen Dinamis, & Form Pegawai Full-Width — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyatukan penginputan komponen gaji, grade, status BPJS, dan simulasi THP antara Form Tambah/Ubah Pegawai, Detail Pegawai, dan Master Komponen secara dinamis serta mengubah navigasi Form Pegawai menjadi horizontal di atas agar area form tampil penuh (*full-width*).

**Architecture:** Satu sumber kebenaran dari database (`SalaryComponent`, `StatutoryRate`, `Grade`, `EmploymentTypeMaster`, `PayrollSetting`) disalurkan dari Server Components (`/karyawan/baru`, `/karyawan/[id]/ubah`, `/karyawan/[id]`) ke form klien melalui `EmployeeFormProvider`. Input tunjangan statis 4 kotak diganti daftar komponen dinamis berbasis kategori (`ALLOWANCE_FIXED`, `ALLOWANCE_NONFIXED`, `OTHER`), kalkulasi simulasi THP memanggil `calculateEmployeePayslip` secara langsung di klien tanpa duplikasi rumus, dan navigasi kategori di layar Ubah Pegawai dipindahkan dari sidebar kiri ke bilah horizontal atas sejajar stepper Pendaftaran Pegawai.

**Tech Stack:** Next.js App Router (TypeScript strict), React, Tailwind CSS, Zod, Prisma (`@pspk/db`), `@pspk/shared`, Vitest.

## Global Constraints

- **Bahasa UI & Pesan Validasi:** Bahasa Indonesia baku yang profesional dan ramah HR (tanpa istilah teknis campuran atau slang internal seperti `override`, `legacy`, `ACC`).
- **Otorisasi Server & Keamanan Data:** Semua aksi simpan/ubah/hapus komponen tetap diverifikasi di server (`assertCan`), tanpa log atau dekripsi secret di komponen klien (`"use client"`).
- **Single Calculation Engine:** Tidak boleh menulis ulang rumus BPJS atau TER PPh 21 secara terpisah di UI form pegawai; gunakan `calculateEmployeePayslip` dan tarif DB `StatutoryRate`.
- **No Unapproved Side Edits / No Git Push:** Kerjakan hanya sesuai ruang lingkup rencana setelah disetujui pengguna; verifikasi wajib lulus `pnpm typecheck`, `pnpm lint`, `pnpm test`, dan `pnpm build`.

## Review Focus

1. Pegawai dengan ikatan kerja non-BPJS (misal `Freelance` / `Tenaga Ahli`, `appliesBpjs = false`) tidak boleh menampilkan potongan BPJS pada simulasi form pegawai.
2. Komponen sistem yang ditujukan untuk diisi nominalnya ke pegawai (`ALLOWANCE_POSITION`, `ALLOWANCE_COMMUNICATION`, `ALLOWANCE_DAILY`, `ALLOWANCE_OTHER`) harus muncul di Form Tambah/Ubah Pegawai DAN Detail Pegawai (`EmployeeCompensationPanel`), sedangkan komponen otomatis sistem (`BASE`, `EMPLOYER_BENEFIT`, `EMPLOYEE_CONTRIBUTION`, `TAX`) hanya bersifat informatif dan tidak bisa ditambahkan manual.
3. Mengubah data di kategori lain pada `/karyawan/[id]/ubah` (misal hanya ubah biodata/alamat) tidak boleh menghapus baris `EmployeeSalaryComponent` insidental/bertanggal yang sudah ada di Detail Pegawai.
4. Bilah **Kategori Data Pegawai** pada `/karyawan/[id]/ubah` dan **Langkah Pendaftaran** pada `/karyawan/baru` berada horizontal di atas untuk semua lebar layar sehingga area form menggunakan lebar penuh tanpa terpotong kolom samping.
5. Mengisi nilai default `> 0` pada komponen non-sistem di Master tetap terbedakan maknanya di UI dari `Rp 0` (isi per pegawai).

---

### File Structure Map

- **Modifikasi Layout & Navigasi Form Pegawai:**
  - `apps/hris/src/components/karyawan/form/navigation/edit-category-sidebar.tsx` — ubah menjadi bilah navigasi kategori horizontal atas untuk desktop, tablet, dan mobile.
  - `apps/hris/src/components/karyawan/form/employee-workspace-edit.tsx` — hapus grid/flex dua kolom (`lg:flex-row`) dan gunakan lebar kontainer penuh di dalam main shell.
  - `apps/hris/src/components/karyawan/form/employee-wizard-create.tsx` & `navigation/wizard-stepper-bar.tsx` — samakan lebar kontainer penuh dengan mode edit dan pastikan stepper horizontal atas ringkas.
- **Modifikasi Server Queries, Schemas, & Services:**
  - `apps/hris/src/server/queries/employment-type.queries.ts` — sertakan `appliesBpjs` di `getActiveEmploymentTypes()`.
  - `apps/hris/src/server/queries/employee.queries.ts` — pastikan `getOrgStructureData()` menyertakan relasi `grade` (`id`, `code`, `name`) pada setiap `Position` serta `getEmployeeById()` mengembalikan metadata lengkap `salaryComponents` (`valueType`, `effectiveFrom`, `effectiveTo`, `note`, `type`, `category`) dan `gradeOverrideId`.
  - `apps/hris/src/app/(app)/karyawan/baru/page.tsx` & `apps/hris/src/app/(app)/karyawan/[id]/ubah/page.tsx` — muat dan teruskan `masterSalaryComponents`, `grades`, `statutoryRates`, dan `jkkRiskClass` ke `WizardEmployeeForm`.
  - `apps/hris/src/server/schemas/employee.schema.ts` & `apps/hris/src/server/services/employee.service.ts` — dukung `gradeOverrideId` dan array `dynamicSalaryComponents` pada `createEmployee` & `updateEmployee` (termasuk `valueType`, `effectiveFrom`, `effectiveTo`, `note`), dengan mekanisme aman agar update non-kompensasi tidak menghapus baris kompensasi existing.
- **Modifikasi UI Kompensasi, Detail Pegawai, & Master Komponen:**
  - `apps/hris/src/components/karyawan/form/types.ts` & `employee-form.context.tsx` — simpan state `gradeOverrideId` dan `dynamicSalaryComponents`, serta muat referensi master (`masterSalaryComponents`, `grades`, `statutoryRates`, `jkkRiskClass`).
  - `apps/hris/src/components/karyawan/form/steps/step-4-compensation.tsx` & `step-5-review-confirm.tsx` — tampilkan Grade bawaan/penyesuaian, info status BPJS otomatis, input komponen tunjangan & potongan dinamis dari Master, serta simulasi THP berbasis `calculateEmployeePayslip`.
  - `apps/hris/src/components/karyawan/employee-compensation-panel.tsx` — ubah filter `selectableComps` ke filter kategori (`!AUTO_SYSTEM_CATEGORIES.has(c.category)`) agar selaras penuh dengan Form Tambah/Ubah Pegawai.
  - `apps/hris/src/components/payroll/salary-components-table.tsx` — pisahkan secara visual antara *Katalog Tunjangan & Potongan Pegawai* dan *Komponen Otomatis Sistem (BPJS & PPh 21)* beserta penjelasan arti Nilai Default.

---

### Task 1: Bilah Navigasi Horizontal Atas & Form Pegawai Lebar Penuh (*Full-Width*)

**Files:**
- Modify: `apps/hris/src/components/karyawan/form/navigation/edit-category-sidebar.tsx`
- Modify: `apps/hris/src/components/karyawan/form/employee-workspace-edit.tsx`
- Modify: `apps/hris/src/components/karyawan/form/employee-wizard-create.tsx`
- Modify: `apps/hris/src/components/karyawan/form/navigation/wizard-stepper-bar.tsx`

- [ ] **Step 1: Ubah `EditCategorySidebar` menjadi bilah horizontal atas responsif**
  - Hapus split sidebar desktop (`aside w-52 xl:w-56`) di `edit-category-sidebar.tsx`.
  - Buat satu komponen bar horizontal di bagian atas form:
    - Strip aksen brand atas (`#102E50` → `#F2AF3E`) agar selaras secara visual dengan `WizardStepperBar`.
    - Pada mobile (`< 768px`): scroll horizontal (*pills*) agar tetap ringkas.
    - Pada tablet/desktop (`>= 768px`): bar tab horizontal 7 kategori dalam satu baris/grid adaptif (`grid-cols-4 xl:grid-cols-7` atau `flex flex-wrap gap-1.5`) lengkap dengan ikon, label, dan lencana `"Diubah"` untuk `dirtyCategories`.

- [ ] **Step 2: Ubah tata letak `EmployeeWorkspaceEdit` & `EmployeeWizardCreate` menjadi *full-width* tidak terbagi**
  - Di `EmployeeWorkspaceEdit`: ubah kontainer utama dari `max-w-6xl` + `lg:flex-row` menjadi `w-full` (penuh mengikuti area `<main>` shell) dengan susunan vertikal tunggal: Header → `<EditCategorySidebar />` (horizontal di atas) → `<ErrorSummaryBanner />` → `<main className="w-full ...">` berisi isi form.
  - Di `EmployeeWizardCreate`: samakan lebar dari `max-w-5xl` menjadi `w-full` agar baik Pendaftaran Pegawai Baru maupun Ubah Data Pegawai sama-sama memanfaatkan ruang penuh tanpa penyempitan.
  - Perbarui kalimat subtitle header pada `EmployeeWorkspaceEdit` dari *"di sebelah kiri"* menjadi *"di atas"*.

- [ ] **Step 3: Verifikasi kompilasi TypeScript & cek visual**
  - Jalankan: `pnpm --filter @pspk/hris typecheck && pnpm --filter @pspk/hris lint`
  - Pastikan lolos tanpa error maupun warning.

---

### Task 2: Salurkan Referensi Master Payroll & Dukung Komponen Dinamis di Backend Pegawai

**Files:**
- Modify: `apps/hris/src/server/queries/employment-type.queries.ts`
- Modify: `apps/hris/src/server/queries/employee.queries.ts`
- Modify: `apps/hris/src/app/(app)/karyawan/baru/page.tsx`
- Modify: `apps/hris/src/app/(app)/karyawan/[id]/ubah/page.tsx`
- Modify: `apps/hris/src/server/schemas/employee.schema.ts`
- Modify: `apps/hris/src/server/services/employee.service.ts`
- Create/Test: `apps/hris/src/server/services/employee-compensation-sync.test.ts`

**Interfaces:**
- Produces pada query:
  - `EmploymentTypeOption.appliesBpjs: boolean`
  - `DepartmentOption.positions`: `{ id: string; title: string; gradeId?: string | null; grade?: { id: string; code: string; name: string } | null }[]`
  - `DynamicSalaryComponentInput`: `{ componentId: string; valueType: "AMOUNT" | "PERCENT"; amount: number; effectiveFrom?: string | null; effectiveTo?: string | null; note?: string | null }`

- [ ] **Step 1: Tulis unit test untuk skema & sinkronisasi komponen dinamis di `employee.service.ts`**
  - Tulis test pada `apps/hris/src/server/services/employee-compensation-sync.test.ts` yang memverifikasi:
    1. Pembuatan pegawai menyimpan `gradeOverrideId` dan seluruh item `dynamicSalaryComponents` (termasuk `ALW_DAILY` dan komponen kustom baru) ke `EmployeeSalaryComponent`.
    2. Pembaruan pegawai dengan `categoryUpdated: "identitas"` (tidak menyentuh `kompensasi`) **tidak** menghapus atau mengubah baris `EmployeeSalaryComponent` existing.
    3. Pembaruan pada `kompensasi` mengganti/menyinkronkan komponen tetap/berulang sesuai daftar terbaru sambil mempertahankan histori audit.

- [ ] **Step 2: Jalankan test untuk memverifikasi kegagalan awal (TDD)**
  - Jalankan: `pnpm vitest run apps/hris/src/server/services/employee-compensation-sync.test.ts`
  - Harapan: GAGAL karena field/fungsi sinkronisasi dinamis belum ditambahkan.

- [ ] **Step 3: Perbarui queries, server pages, Zod schema, dan `employee.service.ts`**
  - Tambah `appliesBpjs` di `getActiveEmploymentTypes()`.
  - Tambah `grade` (`id`, `code`, `name`) di `getOrgStructureData()` dan metadata lengkap `salaryComponents` + `gradeOverrideId` di `getEmployeeById()`.
  - Oper `masterSalaryComponents` (dari `getSalaryComponents()`), `grades` (dari `getGrades()`), `statutoryRates` (dari `getStatutoryRates()`), dan `jkkRiskClass` (dari `getPayrollSettings()`) pada `baru/page.tsx` dan `ubah/page.tsx`.
  - Tambahkan `gradeOverrideId` dan `dynamicSalaryComponents` di `employeeSchema` (`create` & `update`), sambil menjaga fallback kompatibilitas bila `allowancePosition/Transport/Communication/Other` masih dikirim dari jalur impor Excel lama.
  - Implementasikan sinkronisasi `dynamicSalaryComponents` di `createEmployee()` dan `updateEmployee()` (hanya menyinkronkan jika payload `dynamicSalaryComponents` dikirim eksplisit agar edit biodata/alamat tidak menghapus data kompensasi).

- [ ] **Step 4: Jalankan test & typecheck**
  - Jalankan: `pnpm vitest run apps/hris/src/server/services/employee-compensation-sync.test.ts && pnpm --filter @pspk/hris typecheck`
  - Harapan: PASS seluruh test dan 0 error TypeScript.

---

### Task 3: Antarmuka Komponen Dinamis & Simulasi Slip Real-Time di `Step4Compensation` & `Step5ReviewConfirm`

**Files:**
- Modify: `apps/hris/src/components/karyawan/form/types.ts`
- Modify: `apps/hris/src/components/karyawan/form/employee-form.context.tsx`
- Modify: `apps/hris/src/components/karyawan/form/steps/step-4-compensation.tsx`
- Modify: `apps/hris/src/components/karyawan/form/steps/step-5-review-confirm.tsx`
- Create/Test: `apps/hris/src/components/karyawan/form/compensation-simulation.test.ts`

**Interfaces:**
- Consumes: `calculateEmployeePayslip` dari `@/server/services/payroll/payslip-calculator`
- Produces helper murni: `buildFormCompensationPreview(params)` di helper `apps/hris/src/components/karyawan/form/compensation-simulation.ts` untuk menghitung preview BPJS, PPh 21, Penghasilan Tunai, dan Take Home Pay dari state form pegawai secara akurat dan dapat diuji dengan unit test.

- [ ] **Step 1: Tulis unit test untuk `buildFormCompensationPreview`**
  - Verifikasi 3 skenario pada `compensation-simulation.test.ts`:
    1. Pegawai tetap (`appliesBpjs = true`) dengan tunjangan tetap (`inBpjsBase = true`) → menghitung dasar upah BPJS + batas upah sesuai `StatutoryRate` + PPh 21 TER.
    2. Pegawai `Freelance` (`appliesBpjs = false`) → 0 potongan BPJS, PPh 21 sesuai status pajak.
    3. Pegawai dengan komponen potongan kustom (mis. kasbon `DEDUCTION`) → mengurangi `netAmount` sesuai rumus slip gaji.

- [ ] **Step 2: Jalankan test untuk verifikasi awal (gagal sebelum implementasi)**
  - Jalankan: `pnpm vitest run apps/hris/src/components/karyawan/form/compensation-simulation.test.ts`

- [ ] **Step 3: Implementasikan `compensation-simulation.ts`, perbarui context & `Step4Compensation`**
  - Muat daftar komponen aktif berkategori `ALLOWANCE_FIXED`, `ALLOWANCE_NONFIXED`, `OTHER` dari `masterSalaryComponents`.
  - Di Seksi 4.1 (`Step4Compensation`):
    - Tampilkan **Grade Jabatan & Penyesuaian Grade** (`gradeOverrideId`).
    - Tampilkan **Status Kepesertaan BPJS Otomatis** sesuai `employmentType.appliesBpjs`.
    - Tampilkan input **Gaji Pokok** / **Tarif per Jam**, lalu daftar **Tunjangan & Potongan Dinamis dari Master** (komponen utama langsung tersedia + tombol `+ Tambah Komponen dari Master` untuk komponen lain, lengkap dengan pilih Nominal/Persen, tanggal mulai/akhir, catatan, dan tautan *"Kelola Katalog Komponen →"* ke `/tata-kelola?tab=komponen` untuk Admin).
    - Tampilkan ringkasan **Simulasi Rincian Gaji Bulanan** hasil `buildFormCompensationPreview`: *Penghasilan Tunai*, *Premi Yayasan (Info)*, *Potongan BPJS Karyawan*, *Estimasi PPh 21*, dan *Estimasi Gaji Diterima (Take Home Pay)*.
  - Perbarui `Step5ReviewConfirm` untuk menampilkan Grade, status BPJS, seluruh daftar `dynamicSalaryComponents`, dan angka estimasi dari `buildFormCompensationPreview`.

- [ ] **Step 4: Jalankan unit test, typecheck, dan lint**
  - Jalankan: `pnpm vitest run apps/hris/src/components/karyawan/form/compensation-simulation.test.ts && pnpm --filter @pspk/hris typecheck`

---

### Task 4: Sinkronkan `EmployeeCompensationPanel` di Detail Pegawai

**Files:**
- Modify: `apps/hris/src/components/karyawan/employee-compensation-panel.tsx`
- Test: perbarui atau tambahkan uji filter komponen pada `apps/hris/src/components/karyawan/form/compensation-simulation.test.ts` atau file test terpisah.

- [ ] **Step 1: Perbaiki filter `selectableComps` & label bahasa Indonesia di `EmployeeCompensationPanel`**
  - Ubah filter dari `masterComponents.filter((c) => c.isActive && !c.isSystem)` menjadi filter berbasis kategori: kecualikan hanya komponen otomatis sistem (`BASE`, `EMPLOYER_BENEFIT`, `EMPLOYEE_CONTRIBUTION`, `TAX`).
  - Akibatnya seluruh tunjangan inti (`Tunjangan Jabatan`, `Tunjangan Komunikasi`, `Tunjangan Harian`, `Tunjangan Lainnya`, `Tunjangan Transportasi`) maupun komponen baru buatan HR (`Bonus`, `Kasbon`, dll.) **konsisten muncul** di Detail Pegawai dan Form Ubah Pegawai.
  - Perhalus label *"Override Grade Pegawai"* menjadi *"Penyesuaian Grade Pegawai"* (mengikuti standar tata bahasa UI profesional tanpa istilah teknis internal).
  - Tambahkan badge kecil apakah komponen bertanda *Masuk Dasar BPJS* dan *Kena Pajak* sebagai informasi kontekstual saat HR menambah komponen.

- [ ] **Step 2: Verifikasi TypeScript & Lint**
  - Jalankan: `pnpm --filter @pspk/hris typecheck && pnpm --filter @pspk/hris lint`

---

### Task 5: Perapian Visual Master Komponen (`SalaryComponentsTable`) & Verifikasi Menyeluruh

**Files:**
- Modify: `apps/hris/src/components/payroll/salary-components-table.tsx`
- Modify: `apps/hris/src/components/payroll/salary-component-modal.tsx` (bila perlu perjelas teks bantuan *Nilai Default*)
- Modify: `docs/PROGRESS.md` (catatan penyelesaian setelah disetujui & selesai)

- [ ] **Step 1: Pisahkan tampilan tabel di `SalaryComponentsTable`**
  - Bagi tabel menjadi dua bagian yang jelas secara visual:
    1. **Katalog Tunjangan & Potongan Pegawai** (`ALLOWANCE_FIXED`, `ALLOWANCE_NONFIXED`, `OTHER`) — dengan catatan jelas bahwa komponen di sini otomatis muncul sebagai pilihan saat mengisi/mengubah data pegawai.
    2. **Komponen Otomatis Sistem (BPJS Yayasan, BPJS Pegawai, & PPh 21)** — dikelompokkan dalam bagian terpisah yang ringkas dengan keterangan bahwa nominalnya dihitung otomatis oleh sistem dari *Tarif BPJS* & *Aturan Pajak* (tautan ke tab *Pengaturan Payroll*).
  - Perjelas keterangan pada kolom **Nilai Default**: jika `Rp 0`, artinya nominal diisi per kontrak masing-masing pegawai; jika `> Rp 0`, otomatis diterapkan untuk semua pegawai kecuali disesuaikan per orang.

- [ ] **Step 2: Jalankan verifikasi penuh seluruh monorepo**
  - Jalankan: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
  - Konfirmasi seluruh test, typecheck, lint, dan build Next.js untuk `@pspk/hris` dan `@pspk/sysmgmt` sukses tanpa error.
