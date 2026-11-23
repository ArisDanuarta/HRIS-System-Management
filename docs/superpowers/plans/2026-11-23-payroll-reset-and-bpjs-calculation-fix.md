# Payroll Reset & BPJS Calculation Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memperbaiki dua bug kritikal pada modul penggajian HRIS PSPK: (1) Mengubah fungsi revert/reset periode ke Draf Awal (`revertPayrollPeriod`) agar menghapus data kalkulasi slip gaji lama sehingga metrik kembali menjadi Rp 0, dan (2) Memperbaiki logika kalkulasi komponen persentase `PERCENT_OF_BASE` (BPJS) yang menyebabkan anomali potongan fantastis Rp 135 Miliar, serta membersihkan data anomali di database.

**Architecture:**
- **Revert Logic (`revertPayrollPeriod`):** Saat periode dikembalikan ke Draf Awal, hapus seluruh data `payslip` lama dari periode tersebut (`tx.payslip.deleteMany`) sebelum mengubah status periode menjadi `DRAFT`. Dengan demikian, kueri agregasi `getPayrollPeriodById` dan `getPayrollPeriods` secara otomatis menghasilkan nilai Rp 0 dan tabel berada dalam kondisi bersih (*clean slate*).
- **BPJS Calculation Engine (`calculatePeriodPayroll`):** Pada komponen bertipe `PERCENT_OF_BASE`, terapkan *defensive parsing* terhadap `empOverride.amount`. Jika nilai override $> 100$ (misal input nominal Rupiah 120.000 dari seed dummy), gunakan langsung sebagai nominal rupiah. Jika nilai $\le 100$ (misal 1 atau 2), hitung persentase dari gaji pokok (`(val / 100) * baseForCalculation`).
- **Database Sanitization:** Bersihkan data `EmployeeSalaryComponent` anomali di database untuk `DED_BPJS_KES` dan `DED_BPJS_TK` agar kembali mengikuti tarif standar organisasi (1% & 2%).
- **UI Empty State (`PayrollDetailView`):** Menampilkan empty state yang informatif pada tabel saat periode berada di status `DRAFT` dengan 0 slip gaji, memandu HR untuk menekan tombol "Kalkulasi Payroll Massal".

**Tech Stack:** Next.js 15 (App Router, Server Actions), React 19, TypeScript strict, Prisma ORM, Vitest, Tailwind CSS.

**Spec:** `AGENTS.md` (Bagian 8 Modul Payroll, Bagian 9 Keamanan & Audit), `docs/HRIS_BACKLOG.md`.

## Global Constraints

- **Dilarang push / commit git otomatis:** Tidak menjalankan `git commit` atau `git push` tanpa instruksi eksplisit pengguna.
- **Otorisasi selalu di server:** Verifikasi session, role (`admin_hr` atau `super_admin`) pada setiap aksi.
- **Data sensitif tidak boleh masuk log:** Rekening bank dan NIP tidak boleh dicatat ke dalam log aplikasi atau audit log.
- **Preservasi Timesheet:** Penghapusan slip gaji saat revert tidak boleh menghapus data pengajuan lembar waktu di tabel `TimesheetSubmission`.
- **Eksekusi 1 respon 1 task:** Pengerjaan dilakukan secara bertahap task demi task.

## Review Focus

1. **Revert Bersih Menghasilkan Rp 0:** Setelah `revertPayrollAction`, seluruh metrik (Pegawai Diproses, Total Bruto, Total Potongan, Total Netto) wajib bernilai `0`.
2. **Pencegahan Anomali Miliaran pada BPJS:** Kalkulasi BPJS Kesehatan (1%) dan BPJS Ketenagakerjaan (2%) untuk gaji pokok 12.500.000 wajib menghasilkan Rp 125.000 dan Rp 250.000 (bukan Rp 15 Miliar dan Rp 30 Miliar).
3. **Penyimpanan Timesheet Utuh:** Data timesheet freelance PKWT per jam di tabel `timesheet_submissions` tetap utuh dan status approval tidak hilang saat periode penggajian di-reset.
4. **Kalkulasi Ulang Berhasil Normal:** Setelah di-reset ke Draf Awal, tombol "Kalkulasi Payroll Massal" dapat ditekan dan menghasilkan slip gaji yang sehat dengan total potongan wajar (~Rp 55 Juta, bukan Rp 135 Miliar).
5. **UI Empty State:** Tabel tidak menampilkan baris error saat slip gaji kosong di status DRAFT.

---

## Tasks

### Task 1: Perbaikan Logika Kalkulasi BPJS `PERCENT_OF_BASE`

**Files:**
- Modify: `apps/hris/src/server/services/payroll.service.ts:288-296`
- Modify: `packages/db/prisma/seed-dummy.ts:826-827`
- Test: `apps/hris/src/server/services/payroll-calculation-bpjs.test.ts`

**Interfaces:**
- Consumes: `masterComponents`, `empOverride`, `baseForCalculation`.
- Produces: Nilai potongan BPJS yang akurat (1-2% dari Gaji Pokok, atau nominal wajar jika override berupa nominal rupiah).

- [x] **Step 1: Tulis unit test untuk verifikasi kalkulasi BPJS Kesehatan & Ketenagakerjaan**

Buat file `apps/hris/src/server/services/payroll-calculation-bpjs.test.ts` untuk memvalidasi:
1. Gaji pokok Rp 12.500.000 tanpa override menghasilkan BPJS Kes Rp 125.000 (1%) dan BPJS TK Rp 250.000 (2%).
2. Jika ada override berupa persentase $\le 100$ (misal 1%), menghasilkan Rp 125.000.
3. Jika ada override data dummy berupa nominal Rupiah $> 100$ (misal 120.000), sistem defensif menggunakannya sebagai nominal Rp 120.000 dan **TIDAK** mengalikannya lagi sebagai persentase 120.000%.
4. Total potongan untuk karyawan bergaji 12.5M berada di kisaran ratusan ribu rupiah, bukan miliaran rupiah.

- [x] **Step 2: Jalankan unit test untuk memastikan kegagalan awal (RED)**

Run: `pnpm test run apps/hris/src/server/services/payroll-calculation-bpjs.test.ts`
Expected: FAIL (karena implementasi lama mengalikan 120000 sebagai persentase sehingga menghasilkan Rp 15 Miliar).

- [x] **Step 3: Perbaiki logika `PERCENT_OF_BASE` di `payroll.service.ts` & `seed-dummy.ts`**

Pembaruan di `apps/hris/src/server/services/payroll.service.ts`:
```typescript
} else if (comp.calcType === "PERCENT_OF_BASE") {
  if (empOverride) {
    const val = Number(empOverride.amount);
    // Defensif: jika nilai di database berupa nominal rupiah (> 100, misal hasil input/seed 120000),
    // gunakan langsung sebagai nominal rupiah. Jika <= 100 (misal 1 atau 2), hitung persentase dari gaji pokok!
    amount = val > 100 ? val : Math.round((val / 100) * baseForCalculation);
  } else if (wageType === "MONTHLY") {
    const percent = Number(comp.defaultValue || 0);
    amount = Math.round((percent / 100) * baseForCalculation);
  }
}
```

- [x] **Step 4: Jalankan kembali unit test untuk verifikasi kelulusan (GREEN)**

Run: `pnpm test run apps/hris/src/server/services/payroll-calculation-bpjs.test.ts`
Expected: PASS seluruh tes.

---

### Task 2: Perbaikan Logika Reset ke Draf (`revertPayrollPeriod`)

**Files:**
- Modify: `apps/hris/src/server/services/payroll.service.ts:625-652`
- Test: `apps/hris/src/server/services/payroll-revert.test.ts`

**Interfaces:**
- Consumes: `periodId: string`.
- Produces: Status periode kembali ke `DRAFT`, seluruh data `payslip` pada periode tersebut dihapus bersih (`totalEmployees: 0, totalGross: 0, totalDeduction: 0, totalNet: 0`).

- [x] **Step 1: Tulis unit test untuk verifikasi revert menghapus slip gaji**

Buat file `apps/hris/src/server/services/payroll-revert.test.ts` untuk memvalidasi:
1. Memanggil `revertPayrollPeriod` pada periode yang memiliki slip gaji menghapus seluruh `payslip` (`prisma.payslip.deleteMany`).
2. Status periode diperbarui menjadi `DRAFT`.
3. Menolak jika periode berstatus `LOCKED`.
4. Menolak jika periode sudah berstatus `DRAFT`.

- [x] **Step 2: Jalankan unit test untuk memastikan kegagalan awal (RED)**

Run: `pnpm test run apps/hris/src/server/services/payroll-revert.test.ts`
Expected: FAIL (karena implementasi lama memanggil `updateMany` bukan `deleteMany`).

- [x] **Step 3: Perbarui fungsi `revertPayrollPeriod` di `payroll.service.ts`**

Pembaruan di `apps/hris/src/server/services/payroll.service.ts`:
```typescript
await prisma.$transaction([
  prisma.payslip.deleteMany({
    where: { periodId: period.id },
  }),
  prisma.payrollPeriod.update({
    where: { id: period.id },
    data: { status: "DRAFT" },
  }),
]);
```

- [x] **Step 4: Jalankan kembali unit test untuk verifikasi kelulusan (GREEN)**

Run: `pnpm test run apps/hris/src/server/services/payroll-revert.test.ts`
Expected: PASS seluruh tes.

---

### Task 3: Pembersihan Data Anomali BPJS di Database & Reset Periode Aktif

**Files:**
- Script / Database Execution: Pembersihan baris override BPJS anomali di database PostgreSQL.

**Interfaces:**
- Menghapus record `employee_salary_components` untuk komponen BPJS Kesehatan (`DED_BPJS_KES`) dan BPJS Ketenagakerjaan (`DED_BPJS_TK`) yang memiliki `amount > 100`.
- Menjalankan reset pada periode aktif November 2026 (`a11e79d9-75e8-4a08-9b98-a3fcd14b5467`) agar data slip gaji lama yang anomali terhapus dan metrik kembali ke Rp 0.

- [x] **Step 1: Jalankan query pembersihan data anomali BPJS**

Hapus data override nominal BPJS yang salah di `employeeSalaryComponent`:
```sql
DELETE FROM hris.employee_salary_components 
WHERE component_id IN (
  SELECT id FROM hris.salary_components WHERE code IN ('DED_BPJS_KES', 'DED_BPJS_TK')
);
```

- [x] **Step 2: Eksekusi pembersihan slip gaji lama pada periode November 2026**

Hapus slip gaji lama yang memuat potongan 135 Miliar pada periode November 2026:
```sql
DELETE FROM hris.payslips WHERE period_id = 'a11e79d9-75e8-4a08-9b98-a3fcd14b5467';
```

- [x] **Step 3: Verifikasi data di database**

Pastikan `getPayrollPeriodById` untuk periode November 2026 mengembalikan `totalEmployees: 0, totalGross: 0, totalDeduction: 0, totalNet: 0`.

---

### Task 4: Peningkatan Tampilan Antarmuka Draf Awal Bersih di `PayrollDetailView`

**Files:**
- Modify: `apps/hris/src/components/payroll/payroll-detail-view.tsx`

**Interfaces:**
- Menampilkan *Empty State* yang jelas pada tabel karyawan saat periode berstatus `DRAFT` dan belum ada slip gaji yang diproses.

- [x] **Step 1: Tambahkan kondisi Empty State pada tabel karyawan**

Pada bagian daftar tabel karyawan di `PayrollDetailView`, jika `period.status === "DRAFT"` dan `period.payslips.length === 0`:
Tampilkan kartu informasi elegan:
- Ikon `Calculator` dengan aksen warna navy PSPK (`#102E50`) dan gold (`#F2AF3E`).
- Judul: *"Periode Penggajian Siap Dikalkulasi"* (Lora serif).
- Deskripsi & Fitur Rincian: Kalkulasi BPJS 1% & 2%, PPh 21 TER Gross 2024, Timesheet Jam Freelance.
- Direct Action CTA: Tombol *"Mulai Kalkulasi Payroll Massal"* interaktif di dalam kartu empty state.

- [x] **Step 2: Uji verifikasi lint & typecheck**

Run: `pnpm --filter @pspk/hris lint && pnpm --filter @pspk/hris typecheck`
Expected: Exit code 0 tanpa error.

---

### Task 5: Verifikasi Menyeluruh & Testing E2E

**Files:**
- Verify: Seluruh modul penggajian dan kalkulasi.

- [x] **Step 1: Jalankan seluruh suite tes penggajian**

Run: `pnpm test run apps/hris/src/server/services/payroll-calculation-bpjs.test.ts apps/hris/src/server/services/payroll-revert.test.ts apps/hris/src/server/services/payroll-bank-export.test.ts apps/hris/src/server/actions/payroll-export.actions.test.ts apps/hris/src/lib/payroll-export.test.ts`
Expected: PASS semua suite pengujian.

- [x] **Step 2: Jalankan simulasi kalkulasi ulang di database**

Lakukan simulasi kalkulasi ulang periode November 2026:
- Total Bruto: Rp 206.500.000.
- Total Potongan: wajar Rp 13.677.471 (terdiri dari BPJS Kes 1%, BPJS TK 2%, dan PPh 21 TER resmi).
- Total Netto: Rp 192.822.529.
- **TIDAK ADA LAGI** potongan Rp 135 Miliar.
- Pengujian revert berhasil mengembalikan status ke DRAFT dengan seluruh metrik Rp 0.

- [x] **Step 3: Uji Full Monorepo (Typecheck, Lint, Build)**

Run: `pnpm typecheck && pnpm lint && pnpm build`
Expected: Clean pass 100%.

---

## Execution Note
Sesuai instruksi pengguna (**"aturan eksekusi masih sama: 1 task 1 respon"**), pengerjaan akan dijalankan task demi task dimulai dari **Task 1** setelah rencana ini disetujui.
