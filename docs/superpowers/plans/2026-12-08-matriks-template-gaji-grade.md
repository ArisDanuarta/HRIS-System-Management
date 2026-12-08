# Rencana Eksekusi: Penyederhanaan Template Komponen Gaji Berbasis Grade

> **Sumber Analisis:** [analisis-dan-rancangan-template-gaji-grade.md](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/docs/analisis-dan-rancangan-template-gaji-grade.md)  
> **Aturan Eksekusi:** 1 Task = 1 Respons, disertai pemeriksaan **Quality Guard** (`typecheck`, `lint`, `vitest`, dan cek dampak pemanggil) di setiap akhir task. Tidak ada migrasi database baru karena model `Grade`, `GradeAllowanceDefault`, `SalaryComponent`, dan `EmployeeSalaryComponent` sudah tersedia.

---

### Task 1: Backend Query & Batch Action Matriks Template Grade (`Komponen × P1..P5`)
**Target Berkas:**
- Modify: `apps/hris/src/server/queries/payroll-settings.queries.ts` (tambah `getGradeSalaryTemplateMatrix()`)
- Modify: `apps/hris/src/server/actions/grade.actions.ts` (tambah `batchUpsertGradeSalaryTemplateAction()`)
- Test: `apps/hris/src/server/actions/payroll-settings.actions.test.ts` (tambah unit test RBAC & simpan batch matriks Grade)

**Detail:**
- Query `getGradeSalaryTemplateMatrix()` mengambil seluruh Grade aktif (`P1`–`P5` urut `level`), seluruh `SalaryComponent` non-sistem aktif, `GradeAllowanceDefault` yang terpasang, serta jumlah pegawai aktif per Grade (termasuk `gradeOverrideId` vs `currentPosition.gradeId`) untuk pratinjau dampak.
- Action `batchUpsertGradeSalaryTemplateAction()` memeriksa `assertCan(authCtx, "hris.payroll.manage:all")`, memvalidasi input via Zod, menjalankan transaksi upsert/delete `GradeAllowanceDefault`, mencatat `AuditLog` (`before`/`after`), dan merevalidasi `/tata-kelola`, `/tata-kelola/payroll`, `/karyawan`, serta `/karyawan/baru`.
- **Quality Guard Task 1:** `pnpm --filter @pspk/hris typecheck`, `pnpm --filter @pspk/hris lint`, dan `vitest run` test terkait.

---

### Task 2: UI Matriks Template Grade di `/tata-kelola/payroll?tab=komponen` & Tautan dari `/tata-kelola`
**Target Berkas:**
- Create: `apps/hris/src/components/payroll/grade-template-matrix-panel.tsx`
- Modify: `apps/hris/src/app/(app)/tata-kelola/payroll/page.tsx` & `apps/hris/src/components/payroll/payroll-hub-view.tsx`
- Modify: `apps/hris/src/components/tata-kelola/grade-management.tsx`

**Detail:**
- Bangun `GradeTemplateMatrixPanel`: 1 tabel matriks **Variabel Komponen × Grade (`P1`–`P5`)** lengkap dengan acuan rentang Gaji Pokok Min–Max per Grade, input nominal/`%` per sel, label satuan `/hari` untuk `DAILY_ATTENDANCE`, ringkasan jumlah pegawai aktif terdampak per Grade, tombol **Simpan Template Grade**, serta pembungkus `overflow-x-auto` agar aman di tablet/mobile.
- Pasang panel di tab `komponen` pada `PayrollHubView`, dan tambahkan tombol pintas *"Kelola Template di Matriks Payroll"* di `GradeManagement` (`/tata-kelola?tab=grade`).
- **Quality Guard Task 2:** `pnpm --filter @pspk/hris typecheck`, `pnpm --filter @pspk/hris lint`, dan `vitest run`.

---

### Task 3: Penyempurnaan UX Form Karyawan (`Step4Compensation`) & Matriks Pegawai (`SalaryMatrixPanel`)
**Target Berkas:**
- Modify: `apps/hris/src/components/karyawan/form/steps/step-4-compensation.tsx`
- Modify: `apps/hris/src/server/queries/payroll-settings.queries.ts` (`EmployeeSalaryMatrixRow` sertakan `gradeCode`)
- Modify: `apps/hris/src/components/payroll/salary-matrix-panel.tsx`

**Detail:**
- Di `Step4Compensation`: tampilkan kode Grade aktif pada lencana (`Mengikuti Grade P2` vs `Penyesuaian Khusus`) dan tombol `Kembalikan ke Grade P2`, serta tampilkan nilai bawaan Grade secara jelas (bukan sekadar placeholder samar) agar HR langsung melihat paket kompensasi aktif pegawai tersebut.
- Di `SalaryMatrixPanel`: perjelas lencana status per pegawai dengan kode Grade-nya (`Mengikuti Grade P2`).
- **Quality Guard Task 3:** `pnpm --filter @pspk/hris typecheck`, `pnpm --filter @pspk/hris lint`, dan `vitest run`.

---

### Task 4: Sinkronisasi Detail Pegawai (`/karyawan/[id]`) & Quality Guard Penuh
**Target Berkas:**
- Modify: `apps/hris/src/app/(app)/karyawan/[id]/page.tsx`
- Modify: `apps/hris/src/components/karyawan/employee-compensation-panel.tsx`

**Detail:**
- Tampilkan daftar utuh komponen aktif di tab **Kontrak & Remunerasi** pada `/karyawan/[id]` (gabungan komponen bawaan Grade/template dan penyesuaian khusus `EmployeeSalaryComponent`, dengan lencana status masing-masing) agar angka rincian komponen selalu sama dengan angka *Total Tunjangan Aktif* dan simulasi THP.
- **Quality Guard Task 4 (Akhir):** `git grep` seluruh pemanggil terdampak, `pnpm typecheck` (9 package), `pnpm lint`, `pnpm exec vitest run apps/hris`, dan `pnpm --filter @pspk/hris build`.
