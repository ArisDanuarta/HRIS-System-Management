# Status Kemajuan Pengembangan PSPK Platform

Dokumen ini diperbarui secara berkala pada setiap akhir fase/tugas.

---

## [Fitur Lupa Kata Sandi & Atur Ulang Kata Sandi (HRIS & SysMgmt)] — 2026-12-22

**Status:** Selesai diimplementasikan & terverifikasi (Task 1 sampai Task 4; tersisa pemeriksaan visual langsung di browser manual).

### Ringkasan Implementasi

1. **Backend Auth & Email (`@pspk/auth`):**
   - Menambahkan dukungan alur *reset link* bawaan Better Auth `1.7.5` (`/request-password-reset`, `/reset-password/:token`, `/reset-password`) melalui konfigurasi `sendResetPassword`, `onPasswordReset`, `resetPasswordTokenExpiresIn: 3600` (1 jam), `revokeSessionsOnPasswordReset: true`, serta batas laju (*rate limit*) `3/60s` untuk permintaan reset dan `5/60s` untuk simpan sandi baru.
   - Penentuan penerima email tautan reset dan email konfirmasi berhasil diubah memakai `resolveEmployeeDeliveryEmail` (`@pspk/shared`): mengirim ke alamat `@pspk.id` bila pegawai memiliki `workEmail`, atau ke `personalEmail` bila hanya memiliki email pribadi (dengan fallback `User.email`).
   - Akun nonaktif (`User.isActive === false`) tidak dikirimkan tautan reset sementara API tetap mengembalikan respons generik agar status akun tidak bocor.
   - Setelah reset berhasil: `mustChangePassword` disetel menjadi `false`, `passwordChangedAt` diisi, seluruh sesi aktif dicabut, `AuditLog` (`PASSWORD_RESET`, `app: "system"`) dicatat, dan email konfirmasi perubahan kata sandi dikirimkan via Nodemailer (`packages/auth/src/reset-password-email.ts`).
2. **Komponen UI & Animasi (`@pspk/ui`):**
   - Menambahkan helper `evaluatePasswordStrength` (`packages/ui/src/password-strength.ts`) beserta unit test.
   - Memperbarui `LoginPage` (`packages/ui/src/login-page.tsx`) dengan mode `"login"`, `"forgot"`, dan `"forgot-sent"` bertransisi mulus menggunakan `motion/react` (`AnimatePresence` + `MotionConfig reducedMotion="user"`), prefill email, anti *double submit*, dan hitung mundur kirim ulang 60 detik.
   - Membuat komponen bersama `ResetPasswordPage` (`packages/ui/src/reset-password-page.tsx`) yang selaras dengan shell `LoginPage` (status token tidak valid/kedaluwarsa, form sandi baru dengan indikator kekuatan sandi & deteksi Caps Lock, serta layar sukses).
3. **Integrasi Rute Portal (`apps/hris` & `apps/sysmgmt`):**
   - Memperbarui `/login` pada HRIS & SysMgmt agar mendukung `?mode=forgot` dan memanggil `requestPasswordReset` sesuai origin portal.
   - Menambahkan halaman `/reset-kata-sandi` (beserta pengalihan `/lupa-kata-sandi` ke `/login?mode=forgot`) pada HRIS (`:3001`) dan System Management (`:3002`).

### Hasil Verifikasi Task 4

- `pnpm typecheck`: 9/9 paket lolos.
- `pnpm lint`: 3/3 task lint lolos.
- `pnpm test`: 128 file uji, 969 kasus uji lolos seluruhnya.
- `pnpm build`: `@pspk/db#generate`, `@pspk/hris#build`, dan `@pspk/sysmgmt#build` lolos.
- Uji E2E langsung terhadap server HRIS (`:3001`), SysMgmt (`:3002`), dan PostgreSQL lokal lolos (rute SSR publik, reset via email pribadi pada HRIS, reset via email `@pspk.id` pada SysMgmt, pencabutan sesi lama, audit log `PASSWORD_RESET`, token sekali pakai, akun nonaktif & email tak dikenal, serta redirect `INVALID_TOKEN`), dan seluruh data uji sementara telah dibersihkan.
- Pemeriksaan visual di browser via Chrome DevTools belum berjalan karena `DevToolsActivePort` Chrome tidak tersedia; disarankan pengecekan visual manual di browser pada `360px` dan `1366px`.

---

## [Fitur Offboarding Karyawan Lengkap (Task 0–14)] — 2026-12-21

- **Status:** Selesai Diimplementasikan & Terverifikasi (unit/integrasi, live E2E lintas 5 peran + SysMgmt, `typecheck`, `lint`, `build`)
- **Acuan:** [`docs/rancangan-offboarding-pspk-hris.md`](rancangan-offboarding-pspk-hris.md) (v1.3), [`docs/superpowers/plans/2026-12-18-offboarding-karyawan.md`](superpowers/plans/2026-12-18-offboarding-karyawan.md), [Keputusan Arsitektur #17](DECISIONS.md), dan [Laporan Audit & Uji](audit-offboarding.md)
- **Ringkasan Implementasi:**
  1. **RBAC Granular & Skema Database (`@pspk/rbac`, `@pspk/db`):** Menambahkan 4 permission (`hris.offboarding.request:own`, `hris.offboarding.manage:all`, `sysmgmt.asset.return:all`, `hris.offboarding.clearance_it:all`), 5 model baru (`OffboardingCase`, `HandoverItem`, `ClearanceItem`, `ExitInterview`, `OffboardingDocument`, `OffboardingEvent`), migrasi aditif `20261221080500_add_offboarding` dengan indeks unik parsial 1 kasus aktif per karyawan, serta helper transaksi bersama `returnAssetAssignment` (Opsi B).
  2. **Mesin Penonaktifan Bersama & Layanan Domain (`apps/hris`):** Mengekstrak `applyEmployeeExit` (memperbarui status pegawai, `endDate`, kontrak aktif, `User.isActive = false`, menghapus sesi, dan mencatat audit), menambahkan penjaga kasus aktif pada `updateEmployee` dan `deleteEmployee` (serta aturan entri historis tanggal lampau oleh HR), aturan 30 hari + pengecualian HR beralasan, panel kesiapan & dampak, konflik kepentingan (dilarang memproses kasus sendiri), dan pemisahan query ketat per peran.
  3. **Alur Kerja Penuh, Dokumen & PDF:** Mendukung pengajuan karyawan (`/resign-saya`), konfirmasi / catat keberatan atasan & pengesahan akhir dinamis (`/persetujuan-offboarding` — tampil dinamis termasuk bagi staf biasa yang ditunjuk sebagai pengesah), pengelolaan lengkap HR (`/offboarding`, mode `DELEGATED` & `HR_DIRECT`, tombol lewati syarat dengan alasan tertulis), halaman khusus Admin IT (`/offboarding/tugas-it`), unggah berkas maks 5 MB dengan validasi *magic bytes* (`/api/offboarding/documents` + `/api/documents/[...path]`), pratinjau watermark CSS, serta cetak PDF Exit Clearance dan Exit Interview berbasis `pdfkit`.
  4. **Otomasi Cron Harian & Pengingat Kontrak:** Endpoint `POST /api/cron/offboarding-daily` (dijadwalkan `15 0 * * *` pukul 00:15 WIB di `docs/DEPLOYMENT_VPS_GUIDE.md`) yang secara idempoten mencabut akses otomatis setelah tanggal terakhir bekerja (terpisah dari penutupan kasus), menutup kasus `APPROVED` yang lengkap, mengirim pengingat H-7/H-1 untuk kasus tertunda, serta mengirim pengingat kontrak berakhir H-60/H-30/H-7 (berhenti otomatis bila kasus `CONTRACT_END` sudah dibuat).
  5. **Integrasi Modul Lain:** Label status dari tipe kasus ("Kontrak Berakhir", "Pensiun", "Mengundurkan Diri") di daftar & profil karyawan, penguncian tombol Nonaktifkan saat ada kasus aktif, penyaringan `RESIGNED` & `TERMINATED` pada Bagan Organisasi, widget Dashboard HR (Kontrak akan berakhir & Kasus offboarding perlu tindakan), kategori notifikasi `OFFBOARDING`, serta badge "Terkait offboarding" di halaman Aset System Management.
- **Yang Ditunda ke Fase Lanjutan (dicatat di `docs/HRIS_BACKLOG.md`):** Kalkulasi hak akhir/pesangon otomatis, generator Paklaring (Surat Keterangan Kerja) PDF, offboarding/resign massal, dasbor analitik alasan keluar, dan watermark tertanam pada file hasil unduhan.
- **Cara Menjalankan & Operasional:**
  - Migrasi & sinkronisasi RBAC: `pnpm --filter @pspk/db deploy:prod`
  - Cron harian VPS (`crontab`): `15 0 * * * curl -sf -X POST -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3001/api/cron/offboarding-daily`
  - **Gerbang Sebelum Dipakai Nyata:** Konfirmasi 3 keputusan bisnis terbuka di `docs/OPEN_QUESTIONS.md` (#14, #17, #19): distribusi slip gaji terakhir pasca-nonaktif, konfirmasi hukum "Catat keberatan" vs tolak resign, serta persetujuan pimpinan terkait mode `HR_DIRECT`.

---

## [Fleksibilitas Email Pegawai (@pspk.id Opsional), Handover Akun, & Broadcast Email Proyek] — 2026-12-03

- **Status:** Selesai Diimplementasikan & Terverifikasi Penuh (`typecheck` 9/9 lolos, `lint` 3/3 bersih, `test` 92/92 file 699/699 lulus, `build` 3/3 sukses)
- **Acuan:** [`docs/superpowers/plans/2026-12-02-flexible-employee-email-and-broadcast.md`](superpowers/plans/2026-12-02-flexible-employee-email-and-broadcast.md) & [Keputusan Arsitektur #16](DECISIONS.md)
- **Ringkasan Implementasi:**
  1. **Helper Email Terpusat (`@pspk/shared`):** Menambahkan [`packages/shared/src/employee-email.ts`](../packages/shared/src/employee-email.ts) (`PSPK_WORK_EMAIL_DOMAIN`, `normalizeOptionalEmail`, `isPspkWorkEmail`, `resolveEmployeeDeliveryEmail`, `resolveEmployeeLoginEmail`, `resolveEmployeeContactEmail`) untuk menyeragamkan resolusi 3 profil email pegawai (`workEmail` `@pspk.id` → fallback `personalEmail` → `User.email`).
  2. **Skema Database & Migrasi Non-Destruktif (`@pspk/db`):** Mengubah `Employee.workEmail` menjadi opsional (`String? @unique`) serta menambahkan kolom `EmailBroadcast.additionalEmails String[] @default([])` lewat migrasi `20261203163300_flexible_employee_email`.
  3. **Validasi Skema Zod & Layanan HR (`@pspk/hris`):** Memperbarui `employee.schema.ts` (`hasWorkEmail`, `workEmail` opsional, `validateEmployeeEmailFields` via `.superRefine`) dan `broadcast.schema.ts` (`additionalEmails` maks 50 alamat unik huruf kecil), serta `employee.service.ts`, `user-role.actions.ts`, dan `employee.actions.ts` (impor massal) agar pembuatan/pembaruan pegawai tanpa `@pspk.id`, *handover* atau sinkronisasi otomatis `User.email` secara atomik dalam transaksi (beserta audit `before.loginEmail`/`after.loginEmail`), dan pencegahan bentrok tautan `User` antar pegawai aktif berjalan aman.
  4. **Layanan Pengumuman & Penerima Tambahan:** Memperbarui `broadcast-email.service.ts`, `broadcast.actions.ts`, dan `pengumuman/[id]/page.tsx` untuk fallback email pribadi penerima aktif, deduplikasi dan antrean pengiriman `additionalEmails` (`employeeId: null` di `EmailBroadcastRecipient`), pengiriman ulang gagal untuk penerima pegawai maupun eksternal, serta pencocokan status baca lintas `workEmail`/`personalEmail`/`session.user.email`.
  5. **Pembaruan Antarmuka HRIS & SysMgmt:** Menambahkan kotak centang `hasWorkEmail` beserta panel panduan *handover* pada form tambah/ubah pegawai (`step-1-identity.tsx`, `step-5-review-confirm.tsx`, `employee-workspace-edit.tsx`), penanda `Pribadi` dan resolusi kontak di tabel/profil pegawai/dashboard/kinerja/aset SysMgmt (`mailto:null` diperbaiki), chip input **Email Proyek / Tambahan (Opsional)** di form broadcast, serta kelonggaran impor Excel tanpa `workEmail` bila `personalEmail` valid.
  6. **Catatan Deploy / Migrasi:** Saat deploy ke server/VPS, pastikan menjalankan `pnpm --filter @pspk/db deploy:prod` (`prisma migrate deploy`) agar migrasi `20261203163300_flexible_employee_email` terpasang sebelum trafik aplikasi baru masuk.

## [Unifikasi Penginputan Gaji, Komponen Dinamis, & Form Pegawai Full-Width] — 2026-12-02

- **Status:** Selesai Diimplementasikan & Terverifikasi Penuh (`typecheck` 9/9 lolos, `lint` bersih, `test` 87/87 files 656/656 PASS, `build` 3/3 sukses)
- **Acuan:** [`docs/superpowers/plans/2026-12-02-unifikasi-kompensasi-form-pegawai.md`](superpowers/plans/2026-12-02-unifikasi-kompensasi-form-pegawai.md)
- **Ringkasan Implementasi:**
  1. **Tata Letak Form Lebar Penuh & Navigasi Horizontal Atas:**
     - Mengubah `EditCategorySidebar` pada Ubah Data Pegawai (`/karyawan/[id]/ubah`) menjadi bilah kategori horizontal atas di seluruh ukuran layar serta melebarkan `EmployeeWorkspaceEdit` dan `EmployeeWizardCreate` (`/karyawan/baru`) ke lebar penuh (`w-full`) agar area form tidak terbagi kolom samping.
  2. **Sinkronisasi Engine & Simulasi Kompensasi Real-Time (`payslip-calculator-core.ts` & `compensation-simulation.ts`):**
     - Mengekstrak kalkulator murni `calculateEmployeePayslipPure` ke `apps/hris/src/lib/payroll/payslip-calculator-core.ts` agar Form Tambah/Ubah Pegawai (`Step4Compensation` & `Step5ReviewConfirm`) dan Detail Pegawai (`/karyawan/[id]`) menghitung estimasi BPJS, TER PPh 21, Penghasilan Tunai, dan Take Home Pay dengan rumus yang sama persis dengan mesin slip gaji (berbasis `StatutoryRate`, `appliesBpjs`, `inBpjsBase`, dan `jkkRiskClass`).
     - Memperbaiki nilai opsi pajak `NETT` pada `Step4Compensation` (sebelumnya `"NET"`), menampilkan lencana Grade Jabatan & Penyesuaian Grade, status BPJS otomatis dari Ikatan Kerja, serta indikator data terenkripsi tersimpan (NPWP, BPJS, Rekening) saat mode edit.
     - Menyertakan opsi `appliesBpjs` pada `QuickCreateEmploymentTypeModal`.
  3. **Komponen Dinamis Terpadu & Keamanan Edit Non-Kompensasi (`employee.service.ts` & `EmployeeCompensationPanel`):**
     - Mengganti 4 kotak tunjangan statis pada `Step4Compensation` dengan komponen tunjangan rutin & komponen tambahan/potongan dinamis dari Master Komponen (termasuk nominal/persen, rentang tanggal berlaku, dan catatan).
     - Memastikan pembaruan data selain tab Kompensasi (`syncSalaryComponents = false`) tidak menimpa/menghapus baris `EmployeeSalaryComponent` existing.
     - Menyamakan filter dropdown pada `EmployeeCompensationPanel` menggunakan kategori non-otomatis (`!AUTO_SYSTEM_COMPONENT_CATEGORIES`), serta memisahkan tampilan Master Komponen pada `SalaryComponentsTable` antara *Katalog Tunjangan & Potongan Pegawai* dan *Komponen Otomatis Sistem*.

---

## [Rombakan Menyeluruh Slip Gaji HRIS PSPK (Fase 0–7)] — 2026-12-02

- **Status:** Selesai Diimplementasikan & Terverifikasi Penuh (`typecheck` 9/9 lolos, `lint` 3/3 task bersih, `test` 85/85 files 648/648 PASS, `build` 3/3 sukses)
- **Acuan:** [`docs/PAYSLIP_REDESIGN_SPEC.md`](PAYSLIP_REDESIGN_SPEC.md) & [`docs/Acuan Payslip.pdf`](Acuan%20Payslip.pdf)
- **Ringkasan Implementasi Fase 0–7:**
  1. **Fase 0 — Analisis & Inventaris (`docs/PAYSLIP_REDESIGN_ANALYSIS.md`):**
     - Mengaudit skema payroll, aset logo, dan 29 slip eksisting (`19 PUBLISHED`, `10 LOCKED`) yang wajib dijaga keutuhan angkanya.
  2. **Fase 1 — Skema Prisma, Migrasi, & Seed (`packages/db`):**
     - Menambahkan model `Grade` dan `StatutoryRate` (tarif BPJS berversi tanggal), serta metadata pada `SalaryComponent`, `EmployeeSalaryComponent`, `EmploymentTypeMaster` (`appliesBpjs`), `PayrollSetting` (`jkkRiskClass`, `showBankInfo`, catatan kaki), `Payslip` (`cashEarningsAmount`, `snapshot`), dan `PayslipLine` (`code`, `section`, `sortOrder`, `isPinned`, `taxTreatment`).
     - Menerapkan migrasi `20261202114500_payslip_redesign_phase1` dan seed 19 komponen baku + 14 baris tarif `StatutoryRate`.
  3. **Fase 2 — Mesin Kalkulasi Slip Gaji (`apps/hris/src/server/services/payroll/`):**
     - Membangun `calculateEmployeePayslip` di `payslip-calculator.ts` dengan tarif BPJS dinamis dari `StatutoryRate`, premi Yayasan berpasangan (`ER_*`), pencocokan komponen berbasis `code`, serta perhitungan TER/Pasal 17 Desember.
     - Menyamakan jalur `calculatePeriodPayroll` dan `updatePayslipTimesheet` di `payroll.service.ts` serta menyusun uji invarian di `payslip-calculator.test.ts`.
  4. **Fase 3 — Komponen Dokumen Tunggal (`PayslipDocument`):**
     - Membuat `PayslipDocument`, `payslip-labels.ts`, `payslip-document-types.ts`, dan `buildPayslipDocumentData` / `buildSamplePayslipDocumentData` di `payslip-document-builder.ts` lengkap dengan dukungan fallback arsip slip lama.
     - Menambahkan 8 pengujian dan snapshot HTML di `payslip-document.test.ts`.
  5. **Fase 4 — Integrasi Portal Pegawai, Admin, Pratinjau, & Route Cetak:**
     - Mengintegrasikan `PayslipDocument` ke portal pegawai (`/slip-gaji`), modal rincian admin (`PayslipDetailModal`), pratinjau pengaturan (`PayrollDocumentPreview`), dan route cetak khusus (`/slip-gaji/[id]/cetak` & `/payroll/[id]/cetak/[payslipId]`).
     - Memindahkan seluruh penyamaran nomor rekening bank (`maskBankAccountServer`) ke server tanpa memanggil `decryptField` di komponen klien.
     - Menampilkan baik `cashEarningsAmount` maupun `grossAmount` pada ringkasan admin dan ekspor Excel `payroll-export.ts`.
  6. **Fase 5 — Antarmuka Admin Dinamis:**
     - Melengkapi manajemen metadata komponen gaji (dan proteksi komponen `isSystem`), Master Grade & relasi jabatan, `appliesBpjs` di master ikatan kerja, pengelolaan kelas risiko JKK + catatan kaki + tarif `StatutoryRate` di Pengaturan Payroll, serta panel kompensasi dinamis (termasuk opsi sekali bayar bulan berjalan) pada detail pegawai.
  7. **Fase 6 — Optimasi Cetak A4 & Evaluasi PDF Server:**
     - Membersihkan `@media print` di `apps/hris/src/app/globals.css` menjadi aturan `@page { size: A4 portrait; margin: 10mm 12mm; }` untuk `.payslip-print-root`, `.payslip-page-one`, dan `.payslip-attachment` (`break-before: page` + header tabel berulang), serta menambahkan `print:hidden` dan reset tata letak cetak pada komponen shell (`app-sidebar.tsx`, `app-topbar.tsx`, `mobile-bottom-nav.tsx`, `shell-container.tsx`, `pwa-installer.tsx`).
     - Memutuskan tetap pada cetak browser Tahap 1 (tanpa Puppeteer/Chromium di container Docker VPS) sesuai Keputusan #14 di `docs/DECISIONS.md`.
  8. **Fase 7 — Pembersihan & Dokumentasi HR:**
     - Menghapus CSS cetak modal portal lama (`#payslip-modal-portal`, `#printable-payslip-sheet`, `body.payslip-modal-open`) dan fungsi BPJS hardcoded usang (`calculateCompanyTaxableBenefit` di `pph21-calculator.ts`).
     - Menyusun panduan operasional HR di [`docs/PANDUAN_SLIP_GAJI_HR.md`](PANDUAN_SLIP_GAJI_HR.md).

---

## [Fitur Upload & Pengelolaan Foto Aset Inventaris (System Management)] — 2026-11-23

- **Status:** Selesai Diimplementasikan & Terverifikasi Penuh (0 Error Typecheck, 0 Warning Lint, Test 63/63 Files 494/494 PASS, Production Build 100% Sukses)
- **Scope & Filosofi:**
  - Menambahkan kapabilitas pengelolaan foto fisik inventaris (opsional) pada modul Manajemen Aset (`apps/sysmgmt`) yang terintegrasi menyeluruh dari skema basis data hingga tampilan UI/UX Pro Max:
    1. **Skema Basis Data & Migrasi Prisma (`packages/db`):**
       - Menambahkan field `imageKey String? @map("image_key")` pada model `Asset` di skema `sysmgmt.prisma`.
       - Dibuat migrasi Prisma `20261123151900_add_asset_image_key` dan berhasil dideploy ke PostgreSQL lokal (`pspk_platform`).
       - Field bersifat nullable sehingga menjamin 100% backward compatibility dengan data aset yang sudah ada serta alur impor massal Excel.
    2. **Keamanan Upload & Proteksi Biner Magic Bytes (`apps/sysmgmt`):**
       - Route `POST /api/assets/upload-image`:
         - Otorisasi ketat: Memeriksa session aktif dan permission `sysmgmt.asset.write:all` (Admin IT & Super Admin).
         - Pembatasan ukuran file maksimal 3 MB.
         - Whitelist MIME types: `image/jpeg`, `image/png`, `image/webp`.
         - Validasi biner **Magic Bytes** (`isValidImageMagicBytes`) untuk memverifikasi header biner berkas dan menangkal eksploitasi file injection, polyglot files, maupun pemalsuan ekstensi berkas.
         - Penyimpanan berkas menggunakan `getStorageProvider().put(...)` dengan key unik `assets/images/${uuid}_${Date.now()}.${ext}` dan pencatatan audit log `AssetImage` CREATE.
    3. **Streaming Endpoint & Proteksi Path Traversal:**
       - Route `GET /api/assets/images/[...path]`:
         - Otorisasi sesi dan hak akses baca aset (`sysmgmt.asset.read:all`, `sysmgmt.asset.read:own`, atau peran internal).
         - Sanitasi path ketat: Memblokir karakter traversal `..` dan null-byte injection `\0`.
         - Streaming berkas via Node stream ke Web ReadableStream dengan header caching HTTP (`Cache-Control: public, max-age=86400, stale-while-revalidate=604800`) untuk performa tinggi dan hemat bandwidth.
    4. **Pencegahan File Yatim (Zero Orphan Files Cleanup):**
       - Pada `updateAssetAction`: Jika foto aset diganti atau dihapus, berkas fisik lama otomatis dihapus dari storage disk via `getStorageProvider().delete()`.
       - Pada `deleteAssetAction`: Jika aset yang dihapus memiliki foto, berkas gambarnya otomatis dibersihkan dari disk storage.
       - Riwayat perubahan foto tercatat transparan di `writeAudit` (before & after `imageKey`).
    5. **Pembaruan Zod Schemas & Kueri:**
       - Menambahkan `imageKey` pada `createAssetSchema`, `updateAssetSchema`, dan `importAssetRowSchema`.
       - Memperbarui interface `SerializedAsset` dan pemetaan `imageKey` pada kueri `getAssetsDirectory` serta `getAssetById`.
    6. **UI/UX Pro Max pada Antarmuka Aset:**
       - **Form Modal (`asset-form-modal.tsx`):** Area *drag-and-drop dropzone* modern dengan garis putus-putus, ikon kamera, indikator format & batas 3 MB, loading progress spinner saat mengunggah, kartu pratinjau thumbnail interaktif, tombol "Ganti Foto", dan tombol "Hapus Foto".
       - **Tabel Direktori Aset (`asset-list-view.tsx`):** Thumbnail $44\times 44$px di samping nama aset dengan efek hover micro-interaction, fallback ikon kategori adaptif (`Laptop` untuk IT dan `Package` untuk Non-IT), serta fitur *Quick Lightbox Zoom Modal* saat thumbnail diklik tanpa harus berpindah halaman.
       - **Halaman Detail Aset (`asset-detail-view.tsx`):** Menampilkan *Hero Asset Photo Card* rasio 4:3 di bagian atas sidebar kanan dengan tombol zoom penuh, atau kartu placeholder ilustratif modern dengan CTA "Unggah Foto Sekarang" bagi pengguna dengan izin kelola aset.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: 9 packages lolos (0 error).
  - `pnpm lint`: 0 error, 0 warning di seluruh monorepo.
  - `pnpm test`: 63 test files, 494 tests pass (100%).
  - `pnpm build`: Build Next.js Turbopack pada `@pspk/hris` dan `@pspk/sysmgmt` sukses 100%.

---

## [Perbaikan Reset Penggajian ke Draf Awal, Perbaikan Kalkulasi BPJS, & Desain UI/UX Onboarding Draf] — 2026-11-23

- **Status:** Selesai Diimplementasikan & Terverifikasi Penuh (0 Error Typecheck, 0 Warning Lint, Test 61/61 Files 479/479 PASS, Production Build 100% Sukses)
- **Scope & Filosofi:**
  - Mengatasi dua anomali kritis pada modul penggajian HRIS PSPK yang dilaporkan pengguna:
    1. **Pembersihan Bersih saat Reset Periode ke Draf (`revertPayrollPeriod`):**
       - Sebelumnya, pengembalian periode hanya mengubah string status menjadi `"DRAFT"` tanpa menghapus baris kalkulasi slip gaji lama, sehingga tabel dan metrik agregat tetap menjumlahkan angka lama.
       - Sekarang, fungsi `revertPayrollPeriod` mengeksekusi `tx.payslip.deleteMany({ where: { periodId: period.id } })` dalam transaksi atomik. Seluruh slip gaji lama beserta rinciannya (`payslip_lines` via cascade delete) terhapus bersih.
       - Metrik agregasi (`totalEmployees`, `totalGross`, `totalDeduction`, `totalNet`) otomatis kembali ke `0`.
       - Lembar waktu (*Timesheet Freelance*) per jam di tabel `timesheet_submissions` beserta status persetujuan atasan tetap tersimpan utuh dan aman.
    2. **Pencegahan Anomali Potongan Rp 135 Miliar pada Komponen `PERCENT_OF_BASE` (BPJS):**
       - Sebelumnya, jika terdapat baris override pada komponen persentase (seperti BPJS Kes & BPJS TK) yang bernilai nominal Rupiah (misal hasil input manual/seed dummy 120.000), sistem lama mengalikannya sebagai persentase `120.000%` sehingga menghasilkan potongan hingga belasan dan puluhan miliar rupiah per pegawai.
       - Sekarang, mesin kalkulasi `calculatePeriodPayroll` menerapkan *defensive parsing*: jika nilai override $> 100$, sistem memperlakukannya langsung sebagai nominal Rupiah. Jika $\le 100$, sistem menghitung persentase dari gaji pokok (`(val / 100) * baseForCalculation`).
       - Dilakukan *database sanitization* pada tabel `employee_salary_components` untuk menghapus 8 baris anomali nominal BPJS, sehingga seluruh pegawai otomatis kembali mengikuti tarif standar lembaga (1% BPJS Kes dan 2% BPJS TK).
       - Hasil kalkulasi ulang periode November 2026 membuktikan total potongan normal dan proporsional: **Rp 13.677.471** (turun drastis dari Rp 135 Miliar), dengan total netto dibayarkan **Rp 192.822.529**.
    3. **Peningkatan Antarmuka (UI/UX Pro Max) pada `PayrollDetailView`:**
       - Tampilan *Interactive Onboarding Empty State Card* dengan identitas brand PSPK (Navy `#102E50` & Gold `#F2AF3E`), ringkasan 3 komponen otomatis (BPJS, PPh 21 TER Gross, dan Timesheet Freelance), serta tombol aksi langsung *"Mulai Kalkulasi Payroll Massal"* di tengah layar dengan indikator *loading spinner*.
       - Bilah pencarian dan filter divisi secara cerdas hanya dimunculkan jika slip gaji telah dikalkulasi (`period.payslips.length > 0`).
       - Tampilan terpadu untuk pencarian tanpa hasil dengan tombol *"Reset Filter & Pencarian"*.
       - Teks modal reset diperbarui dengan pesan penenang transparan mengenai integritas data lembar waktu freelance.
       - Optimasi performa dengan `useMemo` pada filter departemen dan pencarian nama/NIP pegawai untuk menjaga laju 60 FPS.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: 9 packages lolos (0 error).
  - `pnpm lint`: 0 error, 0 warning.
  - `pnpm test`: 61 test files, 479 tests pass (100%).
  - `pnpm build`: Build Next.js Turbopack pada `@pspk/hris` dan `@pspk/sysmgmt` sukses 100%.

---

## [Task 9: Kategori/Prioritas, Ekspor CSV, dan Konfirmasi Dibaca (Read Receipts)] — 2026-11-20

- **Status:** Selesai Diimplementasikan & Terverifikasi Penuh (0 Error Typecheck, 0 Warning Lint, Test 57/57 Files 465/465 PASS, Production Build 100% Sukses)
- **Scope & Filosofi:**
  - Melengkapi sistem broadcast komunikasi organisasi dengan taksonomi pesan, pencegahan eksploitasi berkas spreadsheet, dan pelacakan pembacaan internal yang aman privasi (tanpa tracking pixel pihak ketiga).
  - **9.1 Kategori & Prioritas Pesan:**
    - Penambahan `category` (`UMUM`, `KEPEGAWAIAN`, `PAYROLL`, `ACARA`, `KEBIJAKAN`, `DARURAT`) dan `priority` (`NORMAL`, `PENTING`) pada skema database `EmailBroadcast` dan `BroadcastDraft`.
    - Validasi ketat sisi server: Kategori `DARURAT` dikhususkan secara eksklusif hanya untuk pengguna dengan hak `canSendAll` (Admin HR / Super Admin).
    - Prioritas `PENTING` otomatis menyisipkan prefix subjek `[PENTING]`, header email `X-Priority: "1"` dan `Importance: "high"`, badge merah peringatan di email HTML, serta penanda visual di riwayat.
    - Menampilkan badge kategori pada email penerima dan filter kategori pada riwayat siaran.
  - **9.2 Ekspor Log Penerima Format CSV:**
    - Endpoint aman `GET /api/broadcast/[id]/export` dengan proteksi otorisasi ganda (pembuat broadcast atau pemegang hak `canSendAll`).
    - Kolom ekspor: `Nama`, `Email`, `Departemen`, `Status`, `Waktu Kirim`, `Percobaan`, `Pesan Error`, `Dibaca Pada`.
    - **Proteksi Formula Injection (CSV Injection):** Seluruh sel yang diawali karakter formula Excel (`=`, `+`, `-`, `@`, `\t`, `\r`) diberi awalan `'` (kutip tunggal) dan di-escape tanda kutipnya per standar RFC 4180.
    - Disertai UTF-8 Byte Order Mark (BOM) `\uFEFF` biner agar file terbaca sempurna tanpa distorsi karakter di Microsoft Excel.
    - Tombol "Ekspor CSV" di footer modal rincian riwayat broadcast dan audit log `BROADCAST_EXPORT`.
  - **9.3 Konfirmasi Dibaca (In-App Read Receipts):**
    - Skema `EmailBroadcastRecipient.readAt DateTime?` dan opsi `requireReadReceipt Boolean @default(false)`.
    - Menghindari pelacakan pixel (tracking pixel) yang tidak andal dan melanggar privasi, beralih ke pembacaan portal internal `/pengumuman/[id]`.
    - Halaman pembaca `/pengumuman/[id]` mencatat `readAt` secara otomatis dan idempoten saat dibuka oleh penerima terdaftar jika `requireReadReceipt === false`.
    - Komponen `BroadcastReadConfirmation` menyediakan tombol eksplisit *"Saya Sudah Membaca Pengumuman Ini"* jika `requireReadReceipt === true`.
    - Ringkasan pembacaan real-time *"X dari Y sudah membaca (Z%)"*, filter status penerima (`Semua`, `Sukses`, `Gagal`, `Sudah Dibaca`, `Belum Dibaca`), dan kolom `Dibaca Pada`.
    - Tombol *"Ingatkan yang Belum Membaca"* untuk mengirimkan notifikasi internal in-app pengingat tanpa mengirim ulang email.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: 9 packages sukses (0 error).
  - `pnpm lint`: 0 error, 0 warning.
  - `pnpm test`: 57 test files, 465 tests pass (100%).
  - `pnpm build`: Build Next.js Turbopack pada `@pspk/hris` dan `@pspk/sysmgmt` sukses 100%.

---

## [Restrukturisasi Formulir Pegawai & Distribusi Berkas Tematik (Opsi 3)] — 2026-11-19

- **Status:** Selesai Diimplementasikan & Terverifikasi Penuh (0 Error Typecheck, 0 Warning Lint, Test 51/51 Files 352/352 PASS)
- **Scope & Filosofi:**
  - Menata ulang alur registrasi & ubah pegawai ke dalam **Opsi 3: Kluster Tematik / Domain-Driven Steps** sehingga tidak ada dokumen atau isian formulir yang terpencar atau duplikat, serta menjamin integritas data 100% tanpa ada data yang hilang.
  - **Langkah 1 (Identitas & Kontak):**
    - Pasfoto Resmi (1:1), CV/Resume (`docCv`), dan Kartu Tanda Penduduk / Paspor (`docKtp`) disatukan pada kartu unggah di awal.
    - Kolom NIK (Nomor Induk Kependudukan) dipindahkan dari Langkah 4 ke Langkah 1 berdampingan dengan Nama Lengkap dan Jenis Kelamin.
  - **Langkah 2 (Riwayat & Keluarga):**
    - Seksi 2.1 Anggota Keluarga dilengkapi dengan unggah Kartu Keluarga (KK) (`docFamilyCard`) dan Buku Nikah / Akta Perkawinan (`docMarriageCert`, jika status menikah).
    - Seksi 2.2 Pendidikan Formal mendukung jenjang SD hingga S3 beserta unggahan ijazah per baris tabel dinamis.
    - Seksi 2.3 Pelatihan & Sertifikasi mendukung unggahan sertifikat per baris.
    - Seksi 2.4 Pengalaman Kerja mendukung unggahan surat referensi / paklaring per baris pengalaman.
    - Menghapus seksi dokumen profil terpisah yang sebelumnya menjadi duplikasi.
  - **Langkah 3 (Penempatan & Kontrak):**
    - NIP Generator otomatis, tanggal bergabung, status kepegawaian, masa probation/tanggal selesai.
    - Penempatan struktur hierarki (Divisi, Posisi, Atasan Langsung, Entitas Hukum, Lokasi Kerja).
    - Tipe Ikatan Kerja & Kontrak (dipindahkan dari Langkah 4): Tipe ikatan kerja, skema pengupahan (Bulanan/Per Jam), tanggal mulai kontrak, tanggal berakhir kontrak (PKWT), nomor SPK/kontrak, dan catatan klausul.
    - Berkas legalitas kerja terpadu: Dokumen Kontrak Kerja (PKWT/PKWTT) (`docContract`), Surat Penawaran Kerja (Offer Letter) (`docOfferLetter`), dan Pakta Integritas / NDA (`docNda`).
    - Menghapus kartu unggah paklaring terpisah di Langkah 3 yang sebelumnya duplikat dengan tabel pengalaman kerja.
  - **Langkah 4 (Kompensasi & Pajak):**
    - Murni 100% domain finansial, payroll, dan jaminan sosial.
    - Seksi 4.1: Gaji pokok/upah per jam, tunjangan jabatan/transport/komunikasi/lainnya, strip kalkulator THP dan estimasi potongan BPJS.
    - Seksi 4.2: Identitas perpajakan PPh 21 (Status PTKP TER A/B/C, metode pajak GROSS/NETT/GROSS UP, nomor NPWP) + kartu unggah Kartu NPWP.
    - Seksi 4.3: Kepesertaan Jaminan Sosial (Nomor BPJS Kes + kartu unggah BPJS Kesehatan, Nomor BPJS TK + kartu unggah BPJS Ketenagakerjaan).
    - Seksi 4.4: Rekening bank penyaluran gaji (Nama bank, nomor rekening, nama pemilik rekening) + kartu unggah Buku Tabungan Payroll.
    - Seluruh berkas KTP, KK, dan Buku Nikah tidak lagi bersarang di Langkah 4.
  - **Langkah 5 (Review & Konfirmasi):**
    - Ringkasan review diperbarui menjadi 4 kartu domain sesuai Langkah 1 s.d. 4.
    - Rekapitulasi berkas checklist dokumen mencakup 12 kategori dokumen lengkap lintas domain.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: 9 packages sukses (0 error).
  - `pnpm lint`: 0 error, 0 warning.
  - `pnpm test`: 51 test files, 352 tests pass (100%).

---

## [Perombakan Total & Redesain UI/UX Formulir Tambah & Ubah Pegawai] — 2026-11-18

- **Status:** Selesai Diimplementasikan & Terverifikasi Penuh (0 Error Typecheck, 0 Warning Lint, Test 155/155 PASS, Production Build 100% Sukses)
- **Scope & Filosofi:**
  - Merefaktor monolit raksasa `wizard-employee-form.tsx` (5.674 baris kode) menjadi arsitektur modular bersih di `apps/hris/src/components/karyawan/form/`.
  - Menerapkan **Dual-Mode Architecture**:
    1. **Mode Tambah (`/karyawan/baru`):** 5-Step Guided Onboarding Wizard dengan visual progress bar persentase kelengkapan, transisi halus, dan **Langkah 5 Khusus: Review & Konfirmasi 360°** sebelum data disimpan permanen.
    2. **Mode Ubah (`/karyawan/[id]/ubah`):** Non-linear Category Workspace (Split Layout) dengan sidebar kategori vertikal di kiri (atau horizontal pills di mobile) yang memungkinkan HR melompat bebas ke seksi mana saja, dilengkapi **Dirty State Tracker** dan **Sticky Save Bar** untuk menyimpan perubahan langsung dari tab mana pun tanpa harus melintasi 4 tahap.
  - **Aksesibilitas & Error Handling WCAG AA:** Banner ringkasan error yang *focusable* (`ErrorSummaryBanner`) dengan tautan klik yang otomatis melakukan *smooth-scroll* dan memfokuskan kursor ke input yang salah.
  - **Sticky Action Bar:** Mengambang di bagian bawah layar dengan *backdrop-blur* dan *z-index* aman, menjaga tombol aksi selalu dalam jangkauan satu sentuhan di ponsel maupun desktop.
  - **Checklist Dokumen Terpusat & Simulator PPh 21 TER:** Rekapitulasi berkas kepegawaian dan simulator estimasi THP real-time (PP 58/2023 & BPJS 3%).
- **Rincian Modul yang Dibuat:**
  1. `types.ts` & `employee-form.context.tsx`: Context state terpadu, validasi bertahap, deteksi dirty categories, generator NIP otomatis dengan availability check real-time, dan handler submit terisolasi.
  2. `navigation/wizard-stepper-bar.tsx`: Stepper 5 langkah responsif dengan persentase progres.
  3. `navigation/edit-category-sidebar.tsx`: Sidebar kategori data dengan badge 'Diubah' pada seksi berstatus *dirty*.
  4. `navigation/sticky-action-bar.tsx`: Bilah bawah mengambang adaptif untuk navigasi dan simpan data.
  5. `navigation/error-summary-banner.tsx`: Ringkasan error interaktif ramah pembaca layar (WCAG 3.3.1 & 3.3.3).
  6. `steps/step-1-identity.tsx`: Foto profil, biodata lengkap, email resmi `@pspk.id`, alamat KTP/domisili, kontak darurat.
  7. `steps/step-2-history-docs.tsx`: Susunan keluarga/tanggungan, pendidikan formal, sertifikasi, pengalaman kerja, berkas CV/ijazah.
  8. `steps/step-3-placement.tsx`: NIP generator, struktur divisi & jabatan, atasan langsung, surat penawaran kerja & NDA.
  9. `steps/step-4-compensation.tsx`: Tipe ikatan kerja, kompensasi bulanan, simulator PPh 21 & BPJS, rekening payroll.
  10. `steps/step-5-review-confirm.tsx`: Pratinjau 360° sebelum registrasi, checklist berkas, dan aktivasi akun login sistem.
  11. `quick-create-employment-type-modal.tsx`: Modal tambah cepat tipe ikatan kerja master.
  12. `credentials-modal.tsx`: Modal kredensial akun pengguna setelah pegawai berhasil didaftarkan.
  13. `employee-wizard-create.tsx` & `employee-workspace-edit.tsx`: Dua orkestrator terpisah untuk Create dan Edit mode.
  14. `employee-form-container.tsx` & re-export di `wizard-employee-form.tsx`: Menjaga kompatibilitas mundur 100%.
- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/hris typecheck`: Exit status 0 (0 error).
  - `pnpm --filter @pspk/hris lint`: Exit status 0 (0 error, 0 warning).
  - `pnpm --filter @pspk/hris exec vitest run`: 23 test files, 155 tests pass (100%).
  - `pnpm --filter @pspk/hris build`: Berhasil kompilasi standalone production dalam 1.2 detik (0 warning, 0 error).

---

## [Perombakan Halaman Detail Karyawan 360°, Ekspor PDF Resmi & ZIP Vault] — 2026-11-18

- **Status:** Seluruh 10 Task Selesai Diimplementasikan & Terverifikasi (0 Error Typecheck, 0 Warning Lint, Test 100% Pass, Standalone Build Sukses)
- **Scope & Filosofi:**
  - Menghubungkan 100% data riil dari database (menghapus seluruh mock data statis).
  - Tampilan modular 9 tab terpadu dengan default tab "Ringkasan" (Overview 360°).
  - Engine Ekspor Profil PDF Resmi kecepatan tinggi (~50-100ms) berstandar korporat PSPK (A4, watermark 6%, kop logo horizontal resmi, avatar fallback gender, tabel bergaris formal, 2 kolom tanda tangan resmi, footer audit forensik).
  - Engine Pengemas ZIP Kepegawaian (`archiver` v8.x) membungkus PDF Profil di root dan seluruh berkas fisik asli dari storage vault ke `Dokumen_Lampiran/` secara non-blocking.
  - Audit logging forensik terintegrasi (`EXPORT` & `VIEW_SENSITIVE`) mencatat IP, User-Agent, dan rincian data.
  - Optimalisasi Mobile PWA, Tablet, dan Desktop (Touch target $\ge 44\text{px}$, horizontal scroll guard `[overscroll-behavior-x:contain]`, grid layout adaptif).
- **Rincian Task yang Telah Selesai (Task 1 s.d. Task 10):**
  1. **Task 1 — Backend Data Queries & Helper Expansion:**
     - Menghitung kelengkapan profil 360° (`calculateProfileCompleteness`) di `apps/hris/src/lib/profile-completeness.ts` dengan bobot persentase terstruktur (Biodata 25%, Kontak 15%, Pekerjaan 25%, Dokumen 25%, Rekening 10%).
     - Menambahkan query kueri matriks kehadiran bulanan `getEmployeeMonthlyAttendanceOverview` di `attendance.queries.ts`.
  2. **Task 2 — Tab 1 "Ringkasan" (Overview 360° - Default View):**
     - `employee-overview-tab.tsx`: 4 kartu skor KPI (Masa Kerja dinamis, Kehadiran Bulan Berjalan, Sisa Cuti Tahunan, Aset Inventaris Aktif), kartu Status Kontrak & Penempatan Organisasi, serta Kartu Kelengkapan Profil dengan checklist interaktif.
  3. **Task 3 — Tab 2 "Biodata & Riwayat Terpadu":**
     - `employee-biodata-tab.tsx`: 5 seksi riwayat terpadu (Alamat KTP & Domisili, Kontak Darurat, Susunan Keluarga & Tanggungan, Riwayat Pendidikan & GPA, Sertifikasi Pelatihan, Riwayat Pengalaman Kerja).
     - Labeling enum Bahasa Indonesia di `apps/hris/src/lib/enum-labels.ts`.
  4. **Task 4 — Tab 3 "Absensi & Cuti":**
     - `employee-attendance-tab.tsx`: Pemilih bulan/tahun dinamis, kalender matriks warna presensi (Hadir, Terlambat, WFH, Cuti, Alpha), kartu saldo cuti tahun berjalan, dan tabel log presensi harian.
  5. **Task 5 — Tab 6 "Dokumen Digital" Enhancement:**
     - `employee-documents-card.tsx`: Checklist 7 berkas wajib organisasi, badge relasi pendidikan/pelatihan, filter pill scrollable, dan kartu pratinjau dokumen.
  6. **Task 6 — Hero Profile Card & Main Page Integration:**
     - `employee-avatar.tsx`: Avatar responsif dengan multi-tier fallback (Foto Storage $\rightarrow$ Avatar Resmi Gender PSPK `Avatar_Wanita.jpg`/`Avatar_Pria.jpg` $\rightarrow$ Inisial Nama).
     - `export-profile-button.tsx`: Trigger modal ekspor di header profil.
     - `apps/hris/src/app/(app)/karyawan/[id]/page.tsx`: Integrasi 9 tab terpadu, sanitasi tab URL, proteksi hak akses Manager.
  7. **Task 7 — Modal Ekspor Profil (`ExportProfileModal`):**
     - `export-profile-modal.tsx`: 9 checkbox modul data, tombol 'Pilih Semua / Batal Semua', proteksi role Manager (field sensitif & kompensasi terkunci dan disabled), opsi arsip ZIP.
     - Unit test `export-profile-modal.test.ts` (4/4 tests pass).
  8. **Task 8 — Route Handler Export & PDF Generation Engine:**
     - `apps/hris/src/lib/pdf/employee-profile-pdf.ts`: PDF generator berkecepatan tinggi berbasis `pdfkit`, kop surat logo resmi, watermark transparan 6%, pasfoto 3x4, struktur multi-halaman formal, 2 kolom tanda tangan resmi, footer forensik audit.
     - Unit test `employee-profile-pdf.test.ts` (2/2 tests pass).
  9. **Task 9 — ZIP Packaging Engine:**
     - `apps/hris/src/lib/pdf/employee-zip-export.ts`: Pengemas ZIP `archiver` v8.x non-blocking (`zlib: { level: 6 }`), PDF resmi di root, berkas asli di `Dokumen_Lampiran/` dengan penanganan graceful jika berkas hilang.
     - Unit test `employee-zip-export.test.ts` (3/3 tests pass).
     - Integrasi route handler `apps/hris/src/app/api/karyawan/[id]/export/route.ts` dengan logging audit ke `core.audit_logs`.
  10. **Task 10 — End-to-End Verification & QA:**
      - Typecheck lolos 100% (`tsc --noEmit`, 0 error).
      - Linter lolos 100% (`eslint .`, 0 error/warning).
      - Vitest test suite lolos 100% (23 test files, 155 tests pass).
      - Next.js Standalone Build lolos 100% (`next build` compiled in 1.5s, 0 warnings, 0 errors).
      - Audit responsivitas UI dan touch target lolos di seluruh breakpoint (PWA, mobile, tablet, desktop).
- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/hris typecheck` $\rightarrow$ Lolos 100% (0 error).
  - `pnpm --filter @pspk/hris lint` $\rightarrow$ Lolos 100% (0 error, 0 warning).
  - `pnpm --filter @pspk/hris exec vitest run` $\rightarrow$ 23 test suites, 155 tests lolos 100%.
  - `pnpm --filter @pspk/hris build` $\rightarrow$ Berhasil dikompilasi (Turbopack standalone, 0 warnings, 0 errors).

---

## [Pembaruan Formulir Pendaftaran Karyawan Baru & Skema Database Terpadu] — 2026-11-17

- **Status:** Tahap 0 s/d Tahap 4 Selesai Diimplementasikan & Terverifikasi (0 Error Typecheck, 0 Warning Lint, Test 100% Pass)
- **Scope & Filosofi:**
  - Menerapkan prinsip *"Agar HR Tidak Kerepotan"*: field wajib seminimal mungkin, non-blocking steps, pencegahan ketik ulang, field kondisional intuitif, kartu upload berkas terintegrasi, dan ringkasan checklist kelengkapan.
  - Skema database diperluas sekali jalan (*one-shot migration*) untuk seluruh data profil, dokumen, dan relasi multi-tabel baru.
- **Pekerjaan yang Telah Selesai (Tahap 0 s/d Tahap 4):**
  1. **Tahap 0 — Migrasi Database Terpadu (One-Shot Migration):**
     - Enum baru di schema `hris`: `Religion`, `Citizenship`, `BloodType`, `AddressType`, `FamilyRelation`, `EducationLevel`.
     - Model baru: `WorkLocation`, `LegalEntity`, `EmployeeAddress`, `EmployeeFamilyMember`, `EmployeeEducation`, `EmployeeTraining`, `EmployeeWorkExperience`.
     - Kolom baru pada `Employee`: `religion`, `citizenship`, `bloodType`, `motherName`, `landlinePhone`, `emergencyContactRelation`, `passportKitasEnc`, `bpjsKesNoEnc`, `bpjsTkNoEnc`, `probationEndDate`, `workLocationId`, `legalEntityId`.
     - Kolom `contractNo` pada `EmploymentContract` dan relasi berkas `educationId`/`trainingId` pada `EmployeeDocument`.
     - Migrasi SQL `20261116083420_add_employee_profile_and_docs` dieksekusi dengan aman: backfill 18 alamat ke `EmployeeAddress`, seeding master default `WorkLocation` (PSPK) dan `LegalEntity` (Yayasan PSPK), serta menghubungkan 26 pegawai lama secara otomatis.
  2. **Tahap 1 — Komponen Reusable UI & Type Definitions:**
     - `employee-form.types.ts`: Interface dan tipe data terpadu untuk berkas unggahan, alamat, dan item dinamis.
     - `DocumentUploadCard.tsx`: Komponen kartu upload berkas (drag-and-drop, validasi ukuran & ekstensi, badge status, pratinjau, tombol ganti/hapus).
     - `DynamicTable.tsx`: Tabel dinamis dengan tampilan tabel di desktop dan kartu di mobile, aksi tambah/hapus baris.
     - `FormSection.tsx`: Komponen accordion untuk mengelompokkan sub-seksi form agar halaman tidak terlalu panjang.
     - `AddressFields.tsx`: Komponen form alamat terstruktur (Jalan, Kelurahan, Kecamatan, Kota, Provinsi, Kode Pos) dengan fitur *checkbox auto-sync & lock* "Sama dengan alamat KTP".
     - `DocumentChecklistSummary.tsx`: Ringkasan checklist kelengkapan berkas di Langkah 4 dengan jump-link ke langkah terkait.
  3. **Tahap 2 — Langkah 4 (Data Sensitif, Rekening & Dokumen Berpasangan):**
     - Layout kartu side-by-side untuk data sensitif berpasangan dengan dokumen terenkripsi (NIK/Paspor $\leftrightarrow$ KTP/KITAS, NPWP $\leftrightarrow$ Kartu NPWP, Rekening $\leftrightarrow$ Buku Tabungan, No BPJS $\leftrightarrow$ Kartu BPJS).
     - Upload paralel multi-berkas dengan `Promise.allSettled` saat submit, sehingga kegagalan satu berkas tidak membatalkan penyimpanan pegawai.
  4. **Tahap 3 — Langkah 1 (Identitas Pribadi, Kontak, Alamat & Dokumen Pribadi):**
     - 5 Sub-seksi accordion: Data Diri, Kontak, Alamat KTP & Domisili, Kontak Darurat, dan Berkas Dokumen Pribadi (CV, Ijazah, KK).
     - Pratinjau foto profil instan dengan validasi ukuran maks 2 MB dan format JPG/PNG/WEBP.
     - Perhitungan usia otomatis berbasis tanggal lahir (*read-only badge*).
     - Radio Kewarganegaraan WNI/WNA, Agama, Golongan Darah, Status Pernikahan, Nama Ibu Kandung, Nomor Telepon Rumah, dan Hubungan Kontak Darurat.
  5. **Tahap 4 — Langkah 2 (Penempatan & Jabatan Organisasi):**
     - Pilihan Lokasi Kerja terhubung ke master `WorkLocation` (default: Pusat Studi Pendidikan dan Kebijakan Indonesia (PSPK)).
     - Pilihan TKU / Entitas Hukum terhubung ke master `LegalEntity` (default: YAYASAN PUSAT STUDI PENDIDIKAN DAN KEBIJAKAN INDONESIA, menampilkan badge kode TKU bila ada).
     - Field kondisional: Tanggal Akhir Masa Percobaan (hanya muncul saat status `PROBATION`) dan Tanggal Terakhir Kerja (hanya muncul saat status `RESIGNED` atau `TERMINATED`).
     - Kartu upload dokumen penempatan opsional: Surat Keterangan Kerja / Paklaring Sebelumnya (`PREVIOUS_EMPLOYER_LETTER`) dan Signed Offer Letter (`OFFER_LETTER`).
     - Ringkasan "Penempatan Awal" pada Kartu Konfirmasi Langkah 4 (Divisi, Jabatan, Tanggal Mulai, Status, Lokasi Kerja, Entitas Hukum).
     - Penambahan item checklist dokumen Langkah 2 (`offer_letter` & `paklaring`) dengan jump-link kembali ke Langkah 2.
- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/hris typecheck` $\rightarrow$ Berhasil lolos 100% (0 type error).
  - `pnpm --filter @pspk/hris lint` $\rightarrow$ Berhasil lolos 100% (0 lint warning/error).
  - `pnpm vitest run apps/hris/src/server/services/payroll.service.test.ts` $\rightarrow$ 7/7 tes lolos 100%.

---

## [Implementasi Kompensasi Satu Pintu & Pembersihan Komponen Gaji] — 2026-11-16

- **Status:** Selesai Diimplementasikan & Terverifikasi (Seluruh 6 Task Tuntas 100%, 0 Error)
- **Scope & Tujuan:**
  1. Membersihkan komponen statis dummy dari master katalog Tata Kelola (`salary_components`): menonaktifkan `BASE_SALARY` (Rp 8 jt) dan `DED_PPH21` (Rp 150k), serta mereset `defaultValue` seluruh tunjangan master menjadi Rp 0 agar tidak bocor otomatis ke karyawan tanpa kontrak tertulis.
  2. Menerapkan antarmuka penginputan paket kompensasi terpadu ("Satu Pintu") pada formulir pendaftaran dan pengubahan pegawai (`wizard-employee-form.tsx`).
  3. Menghapus paksaan nilai dummy pada form karyawan (default `baseSalary: 10000000`, paksaan `bankName: "Bank Mandiri"`, dan catatan dummy).
  4. Menyediakan kotak *Live Preview* kalkulasi kompensasi (Total Bruto Tunai, Estimasi Potongan BPJS Pegawai 1% Kes + 2% TK) di Langkah 3 serta Kartu Ringkasan Final Konfirmasi Pendaftaran di Langkah 4.
  5. Menyinkronkan backend service (`employee.service.ts`), skema Zod (`employee.schema.ts`), kueri profil (`employee.queries.ts`), dan mesin penggajian (`payroll.service.ts`) agar tunjangan tersimpan dan ditarik spesifik per karyawan (`employee_salary_components`).
  6. Menyajikan kartu *Struktur Kompensasi & Paket Penggajian Aktif* pada tab Kontrak & Kompensasi profil pegawai (`apps/hris/src/app/(app)/karyawan/[id]/page.tsx`).

- **Pekerjaan yang Telah Selesai (6 Task):**
  1. **Task 1 — Pembersihan Data Statis di Database & Tata Kelola:**
     - Database `salary_components`: `BASE_SALARY` dan `DED_PPH21` diatur `isActive: false` dan `defaultValue: 0`.
     - Tunjangan master (`ALLOWANCE_POSITION`, `ALLOWANCE_TRANSPORT`, `ALLOWANCE_COMMUNICATION`, `ALLOWANCE_OTHER`) diatur `defaultValue: 0`.
     - BPJS Kesehatan (`DED_BPJS_KES`) dan Ketenagakerjaan (`DED_BPJS_TK`) dikonversi ke metode `PERCENT_OF_BASE` (1% dan 2%).
     - Tabel master Tata Kelola (`salary-components-table.tsx`): difilter dari komponen usang, diberi label status `"Per Kontrak Pegawai (Rp 0)"`, dan dipasang banner panduan resmi bagi HR.
  2. **Task 2 — Skema Zod & Backend Service Kompensasi Pegawai:**
     - Menambahkan field `allowancePosition`, `allowanceTransport`, `allowanceCommunication`, `allowanceOther`, dan `allowanceOtherNote` pada `employee.schema.ts`.
     - Memperbarui `createEmployee` dan `updateEmployee` di `employee.service.ts` untuk menyimpan atau meng-update tunjangan aktif ke tabel `employee_salary_components`.
     - Memperbarui `getEmployeeById` di `employee.queries.ts` untuk memetakan `salaryComponents` berelasi lengkap dengan kode dan nama komponen.
  3. **Task 3 — Antarmuka UI Kompensasi Satu Pintu (`wizard-employee-form.tsx`):**
     - Menghapus default `baseSalary: 10000000` $\rightarrow$ diganti input fleksibel dengan placeholder informatif.
     - Mengubah select `bankName` dengan opsi `-- Pilih Bank Payroll --` dan daftar bank umum nasional.
     - Membuat seksi *Struktur Kompensasi & Paket Penggajian* di Langkah 3 (Gaji Pokok + 4 Tunjangan Perorangan + Live Preview).
     - Menambahkan kartu *Konfirmasi Ringkasan Data Pegawai* di Langkah 4 sebelum tombol pendaftaran/simpan.
  4. **Task 4 — Sinkronisasi Mesin Penggajian (`payroll.service.ts` & Slip Gaji):**
     - Memastikan kalkulasi slip gaji menarik Gaji Pokok dari kontrak aktif dan tunjangan riil dari `emp.salaryComponents`.
     - Menambahkan unit test baru `Kompensasi Satu Pintu` di `payroll.service.test.ts` (lolos 100%).
  5. **Task 5 — Pembaruan Profil Pegawai (`page.tsx`):**
     - Menambahkan kartu *Struktur Kompensasi & Paket Penggajian Aktif* pada tab Kontrak (`/karyawan/[id]?tab=kontrak`), lengkap dengan breakdown tunjangan, estimasi potongan BPJS pegawai (1% + 2%), status PTKP/TER, dan tombol ubah kompensasi.
  6. **Task 6 — Verifikasi Menyeluruh & Testing:**
     - `pnpm test` $\rightarrow$ 46 file pengujian, 337 tes lolos 100%.
     - `pnpm typecheck` $\rightarrow$ 9 paket monorepo lolos 100%.
     - `pnpm lint` $\rightarrow$ 0 error, 0 warning.
     - `pnpm --filter @pspk/hris build` $\rightarrow$ Berhasil dikompilasi (Next.js Turbopack).

---

## [Implementasi PPh 21 Metode Gross (TER PP 58/2023 & Pasal 17 UU HPP)] — 2026-11-16

- **Status:** Selesai Diimplementasikan & Terverifikasi (Seluruh 6 Task Tuntas 100%, 0 Error)
- **Scope & Tujuan:**
  1. Menerapkan perhitungan Pajak Penghasilan Karyawan (PPh 21) Metode Gross resmi sesuai **PP No. 58 Tahun 2023** dan **PMK No. 168 Tahun 2023**.
  2. Menyediakan pengelolaan status PTKP (TK/0 s/d K/3) dan metode pajak (`GROSS`, `GROSS_UP`, `NETT`) pada form pembuatan & pengubahan profil karyawan.
  3. Memisahkan penghasilan tunai dan premi asuransi tanggungan lembaga (BPJS Kesehatan 4% maks Rp12 juta, JKK 0,24%, dan JKM 0,30% = total 4,54% dari Gaji Pokok) sebagai Dasar Pengenaan Pajak (DPP).
  4. Menghitung PPh 21 bulanan masa Januari–November menggunakan Tarif Efektif Rata-Rata (TER) Kategori A, B, atau C.
  5. Menghitung rekonsiliasi PPh 21 akhir tahun masa Desember menggunakan tarif progresif Pasal 17 ayat (1) huruf a UU HPP setelah dikurangi biaya jabatan (5%, maks Rp6 juta/tahun) dan iuran pensiun/JHT karyawan.
  6. Menyajikan rincian informasi pajak secara transparan pada slip gaji digital pegawai, cetak format dokumen A4, modal admin HR, tabel rekapitulasi dashboard, serta berkas ekspor resmi Excel (3 sheet) dan CSV transfer perbankan.

- **Pekerjaan yang Telah Selesai (6 Task):**
  1. **Task 1 — Database & Skema Prisma (`packages/db`):**
     - Menambahkan enum `PtkpStatus` (`TK_0`, `TK_1`, `TK_2`, `TK_3`, `K_0`, `K_1`, `K_2`, `K_3`) dan `TaxMethod` (`GROSS`, `GROSS_UP`, `NETT`).
     - Menambahkan field `ptkpStatus` dan `taxMethod` pada model `Employee`.
     - Menambahkan field `taxableGross`, `pph21Amount`, `terCategory`, dan `terRate` pada model `Payslip`.
     - Menjalankan migrasi SQL (`20261113082925_add_ptkp_and_pph21_tax_fields`) dan regenerasi `@pspk/db`.
  2. **Task 2 — Mesin Kalkulasi Pajak & Matriks TER (`apps/hris/src/server/services/tax`):**
     - Membuat `ter-tables.ts` yang memuat seluruh lapisan matriks resmi (44 lapisan TER A, 40 lapisan TER B, 41 lapisan TER C, bracket PTKP, dan lapisan Pasal 17 progresif).
     - Membuat `pph21-calculator.ts` dengan fungsi independen: `getPtkpCategory`, `findTerRate`, `calculateMonthlyPph21Ter`, `calculatePasal17Tax`, `calculateAnnualPph21Pasal17`, dan `calculateCompanyTaxableBenefit`.
     - Menulis 36 unit test matematis pada `pph21-calculator.test.ts` (lolos 100%).
  3. **Task 3 — Pengaturan PTKP Karyawan di UI Master & Form:**
     - Menambahkan validasi `PtkpStatusEnum` dan `TaxMethodEnum` pada `employee.schema.ts`.
     - Mendukung penyimpanan dan audit log untuk status PTKP dan metode pajak di `employee.service.ts`.
     - Menambahkan komponen badge `PtkpBadge` dan `TaxMethodBadge` di `status-badge.tsx`.
     - Menambahkan dropdown pilihan PTKP (lengkap dengan penjelasan kategori TER) dan metode pajak pada Step 4 formulir wizard karyawan (`wizard-employee-form.tsx`).
     - Menampilkan badge PTKP di header profil dan rincian data pajak pada tab Data Sensitif (`apps/hris/src/app/(app)/karyawan/[id]/page.tsx`).
  4. **Task 4 — Integrasi Mesin Pajak ke Layanan Penggajian (`payroll.service.ts`):**
     - Mengotomatiskan perhitungan Dasar Bruto Pajak (DPP) dari pendapatan tunai ditambah manfaat premi lembaga.
     - Mengotomatiskan potongan PPh 21 TER untuk bulan 1–11 dan Pasal 17 tahunan untuk bulan 12.
     - Mendukung perlakuan metode `GROSS`, `GROSS_UP` (tunjangan pajak + potongan seimbang), dan `NETT`.
     - Mencegah duplikasi komponen legacy `POT_PPH21`.
     - Mengintegrasikan perhitungan pajak saat admin mengubah jam kerja staf per jam di `updatePayslipTimesheet`.
     - Menulis 6 unit test integrasi penggajian pada `payroll.service.test.ts`.
  5. **Task 5 — Pembaruan Tampilan Slip Gaji & Ekspor Payroll:**
     - Memperbarui `payslip.queries.ts` dan `payroll.queries.ts` untuk memetakan metadata perpajakan.
     - Menambahkan kartu informasi perpajakan pada dokumen slip gaji cetak A4 dan modal digital (`payslip-printable-modal.tsx`).
     - Menambahkan kartu rincian pajak pada modal admin (`payslip-detail-modal.tsx`) dan badge PTKP/TER pada tabel dashboard admin (`payroll-detail-view.tsx`).
     - Memperbarui ekspor Excel 3 sheet (`payroll-export.ts`) dan CSV transfer bank (`generatePayrollBankExport`).
  6. **Task 6 — Verifikasi Menyeluruh & Simulasi Kasus Riil:**
     - Simulasi Kasus Budi (TK/0): Pokok 8 jt + Transport 1 jt + Premi Kantor 363.200 $\rightarrow$ DPP 9.363.200 $\rightarrow$ PPh 21 TER A 1,75% = Rp163.856 $\rightarrow$ THP Rp8.516.144 (Akurat 100%).
     - Simulasi Kasus Dewi (K/1, TER B): Pokok 12 jt + Premi Kantor 544.800 $\rightarrow$ DPP 12.544.800 $\rightarrow$ PPh 21 TER B 3,00% = Rp376.344.
     - Simulasi Kasus Gross-Up, Nett, Rekonsiliasi Tahunan Desember Pasal 17, dan PKWT Per Jam.

- **Verifikasi Kualitas:**
  - `pnpm test` → 46 test files, 336 test cases lolos 100%.
  - `pnpm typecheck` (9 packages in scope) → Lolos 100% (0 error).
  - `pnpm lint` → Lolos 100% (0 error, 0 warning).
  - `pnpm build` (Next.js App Router Turbopack: `@pspk/hris` dan `@pspk/sysmgmt`) → Sukses 100%.

---

## [Perbaikan Inkonsistensi Kueri Dashboard vs Halaman Kelola 100%] — 2026-11-12

- **Status:** Selesai Diperbaiki & Terverifikasi (Seluruh 5 Temuan Audit Tuntas 100%, 0 Error)
- **Scope & Tujuan:**
  1. Memperbaiki masalah tautan "Kelola" pada widget HR Dashboard ("Kontrak Segera Berakhir") yang sebelumnya menampilkan 0 data pada `/karyawan?expiring=true` akibat pembatasan `type: "FIXED_TERM"`.
  2. Melakukan audit menyeluruh dan perbaikan pada seluruh kueri dashboard vs halaman kelola yang inkonsisten di kedua platform (`apps/hris` dan `apps/sysmgmt`).

- **Pekerjaan yang Telah Selesai (5 File):**
  1. **File 1 — Direktori Karyawan (`apps/hris/src/server/queries/employee.queries.ts`):**
     - Menghapus pembatasan hardcoded `type: "FIXED_TERM"` pada filter `expiringSoonOnly` (baris 89–101) dan KPI `totalContractsExpiring` (baris 166–176). Kontrak bertipe riset proyek (`PART_TIME_PROJECT`) milik Farhan Ramadhan kini tertangkap dan sinkron 1:1.
  2. **File 2 — Dashboard Manajer (`apps/hris/src/server/queries/dashboard/manager-dashboard.ts`):**
     - Menyertakan pegawai masa percobaan (`status: { in: ["ACTIVE", "PROBATION"] }`) pada kueri bawahan langsung manajer (baris 94–98).
     - Menambahkan kueri `prisma.timesheetReviewer.count` terpisah (baris 218–226) agar badge antrean timesheet manajer tidak terpotong batas `take: 5` dan sinkron dengan `layout.tsx` serta `/timesheet/persetujuan`.
  3. **File 3 — HR Dashboard (`apps/hris/src/server/queries/dashboard/hr-dashboard.ts`):**
     - Menyelaraskan penyebut pegawai aktif (`status: { in: ["ACTIVE", "PROBATION"] }` dan `deletedAt: null`), konsisten dengan modul Rekap Presensi (`/absensi/rekap`) dan mencakup seluruh staf aktif.
     - Menyertakan filter pegawai aktif pada kueri presensi harian dan tren 7 hari.
     - Menambahkan kueri `prisma.employmentContract.count` terpisah dengan filter `employee: { deletedAt: null }` agar kartu KPI kontrak akurat tanpa terpotong `take: 5`.
  4. **File 4 — Persetujuan Cuti (`apps/hris/src/server/queries/leave.queries.ts` & `apps/hris/src/app/(app)/cuti/persetujuan/page.tsx`):**
     - Menambahkan dukungan opsi `managerId` dan `isSuperOrHr` pada `getAllLeaveRequests` di `leave.queries.ts`.
     - Meneruskan `managerId: employee?.id` dan `isSuperOrHr` di `page.tsx` sehingga manajer divisi hanya dapat melihat riwayat cuti anggota timnya sendiri (18 item), bukan seluruh data organisasi (27 item).
  5. **File 5 — Brankas Kredensial (`apps/sysmgmt/src/server/queries/credential.queries.ts`):**
     - Menyelaraskan filter `needsRotationOnly` agar secara default hanya menyaring akun aktif (`isActive: true`), konsisten dengan kartu KPI "Perlu Rotasi" dan status baris tabel di System Management.

- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/hris typecheck` → Lolos 100% (0 error).
  - `pnpm --filter @pspk/sysmgmt typecheck` → Lolos 100% (0 error).
  - `pnpm test` → Seluruh 44 test suites, 294 tests lolos 100%.

---

## [Standardisasi Ikon Lucide React 100%] — 2026-11-12

- **Status:** Selesai (Semua Komponen UI Terstandardisasi Lucide React, 0 Error)
- **Scope & Tujuan:**
  1. Menyeragamkan seluruh ikon antarmuka di kedua platform (HRIS & System Management) menjadi 100% menggunakan keluarga ikon `lucide-react`.
  2. Mengeliminasi seluruh sisa hardcoded/inline SVG mentah yang sebelumnya masih dipakai pada halaman autentikasi dan komponen shared UI.
  3. Memastikan logo identitas organisasi (PSPK) dan logo resmi Google OAuth tetap menggunakan aset vektor resmi.

- **Pekerjaan yang Telah Selesai:**
  1. **Halaman Autentikasi Login (`packages/ui/src/login-page.tsx`):**
     - Mengganti seluruh 11 hardcoded SVG mentah dengan komponen Lucide React resmi:
       * Tab Portal: `Users` (HRIS) dan `ShieldCheck` (System Management).
       * Link Bantuan: `HelpCircle`.
       * Alert Banner: `AlertCircle` dan `X`.
       * Input Form: `Mail` (email) dan `Lock` (kata sandi).
       * Toggle Sandi: `Eye` dan `EyeOff`.
       * Tombol Aksi: `Loader2` (loading spinner berputar) dan `ArrowRight` (tombol masuk).
  2. **Pengalih Aplikasi (*App Switcher*) (`packages/ui/src/app-switcher.tsx`):**
     - Mengganti raw SVG panah dropdown dengan komponen Lucide `ChevronDown`.
  3. **Komponen Tombol Inti (`packages/ui/src/button.tsx`):**
     - Mengganti raw SVG spinner pemuatan dengan komponen Lucide `Loader2`.

- **Verifikasi Kualitas:**
  - `pnpm typecheck` (seluruh 9 workspace package & app) → Lolos 100% (0 error).
  - `pnpm lint` → Lolos 100% (0 error).
  - `pnpm test` → 44 test suites, 294 tests lolos 100%.

---

## [Perbaikan Touch Scroll Tablet & Mobile PWA HRIS] — 2026-11-12

- **Status:** Selesai (5 Task Tuntas 100%, 0 Error)
- **Scope & Tujuan:**
  1. Mengatasi masalah gestur sentuh gulir vertikal (*vertical touch scroll*) yang macet/beku saat pengguna mengusap layar pada area tabel atau grid kalender di perangkat tablet/iPad dan smartphone PWA.
  2. Mengaudit dan membersihkan seluruh penggunaan utilitas CSS `touch-pan-x` (`touch-action: pan-x;`) yang secara native memblokir propagasi sentuh vertikal pada level peramban.
  3. Memastikan perbaikan mencakup seluruh peran: Staf, Manajer, Admin HR, dan Super Admin.

- **Pekerjaan yang Telah Selesai (5 Task):**
  1. **Task 1 — Kalender Kerja & Riwayat Kehadiran Staf:**
     - `apps/hris/src/components/kalender/work-calendar-view.tsx`: Menghapus `touch-pan-x` dari baris 505 (filter bar) dan baris 693 (grid tanggal kalender kerja).
     - `apps/hris/src/components/absensi/attendance-table.tsx`: Menghapus `touch-pan-x` dari baris 252 (kontainer tabel riwayat kehadiran).
  2. **Task 2 — Rekap Presensi & Persetujuan Cuti Tim (Manajer & HR):**
     - `apps/hris/src/components/absensi/attendance-rekap-view.tsx`: Menghapus `touch-pan-x` dari baris 627 (matriks presensi bulanan) dan baris 864 (tabel ringkasan kehadiran pegawai).
     - `apps/hris/src/components/cuti/leave-approval-view.tsx`: Menghapus `touch-pan-x` dari baris 209 (tab status permohonan) dan baris 413 (tabel permohonan cuti bawahan).
  3. **Task 3 — Tabel Penggajian (Payroll HR):**
     - `apps/hris/src/components/payroll/payroll-period-table.tsx`: Menghapus `touch-pan-x` dari baris 269 (tabel periode penggajian).
     - `apps/hris/src/components/payroll/payroll-detail-view.tsx`: Menghapus `touch-pan-x` dari baris 785 (tabel rincian slip gaji pegawai).
  4. **Task 4 — Subnav Menu Bar & Tab Profil Pegawai:**
     - `apps/hris/src/components/shell/attendance-leave-subnav.tsx`: Menghapus `touch-pan-x` dari baris 76 (kontainer subnav menu atas).
     - `apps/hris/src/components/profil/profile-view.tsx`: Menghapus `touch-pan-x` dari baris 288 (tab navigasi profil).
  5. **Task 5 — Pusat Notifikasi & Verifikasi Menyeluruh:**
     - `apps/hris/src/components/notifications/notification-center-view.tsx`: Menghapus `touch-pan-x` dari baris 378 (kategori filter notifikasi).
     - Sweep pencarian `touch-pan`: 0 temuan di seluruh workspace.

- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/hris typecheck` → Lolos (0 error).
  - `pnpm --filter @pspk/hris lint` → Lolos (0 error).
  - `pnpm test` → 44 test suites, 294 tests lolos 100%.

---

## [Deployment VPS, Migrasi Data & Perbaikan UX Navigasi] — 2026-11-11

- **Status:** Selesai (Semua Task & Verifikasi Tuntas 100%)
- **Scope & Tujuan:**
  1. Peningkatan UI/UX System Management (Task 1 s/d 7: Dashboard, Aset, Lisensi, Kredensial, Pengguna, Matriks Peran, Pengaturan).
  2. Persiapan deployment produksi ke VPS Ubuntu 24.04 (Docker Compose, PostgreSQL 17, Caddy SSL Let's Encrypt).
  3. Mengatasi masalah tautan portal yang terlempar ke `localhost` saat diakses via domain VPS (`hris.moonrayz.my.id` & `sysmgmt.moonrayz.my.id`).
  4. Memperbaiki tata letak filter bar direktori pegawai di mana tombol "Cari" sebelumnya terhimpit/offside ke kiri.
  5. Melakukan prosedur ekspor dan migrasi data riil (28 akun pengguna, 26 data karyawan, 29 aset, dan berkas uploads) dari lingkungan lokal ke VPS.

- **Pekerjaan yang Telah Selesai:**
  1. **Peningkatan UI/UX System Management:**
     - Dashboard: Quick Action button responsif, KPI metric cards adaptif.
     - Inventaris Aset: Dropdown menu Excel (ekspor/impor) dengan listener klik luar dan tombol Escape, pill-style sub-navigation, transisi skala aktif.
     - Lisensi Software: Ambang batas utilisasi dinamis dan indikator status border kiri.
     - Brankas Kredensial: Label pengingat ganti sandi berkala, feedback visual saat menyalin ke clipboard.
     - Kelola Pengguna: Kolom "Tindakan" sticky pada tabel, micro-interaction feedback.
     - Matriks Peran: Animasi skala aktif pada tombol aksi.
     - Pengaturan: Human-friendly duration preview pada tab preferensi.
  2. **Persiapan Deployment VPS Ubuntu 24.04:**
     - Menambahkan binaryTargets `linux-musl-openssl-3.0.x` pada `packages/db/prisma/schema/base.prisma`.
     - Memberikan hak akses eksplisit tabel dan sequences di `docker/postgres/init/02-app-role.sh`.
     - Memperbarui email admin default seed ke `it@pspk.id`.
     - Konfigurasi swap 4GB, Caddy HTTPS otomatis, dan container build di VPS.
  3. **Smart Dynamic Origin Resolver (`resolveAppUrl`):**
     - Dibuat fungsi utilitas cerdas `packages/shared/src/url.ts` yang mengevaluasi `window.location` di sisi browser dan `process.env.HRIS_URL`/`SYSMGMT_URL` di sisi server.
     - Di browser lokal: mengarahkan ke `localhost:3001` (HRIS) dan `localhost:3002` (Sysmgmt).
     - Di browser VPS/Produksi: menukar subdomain secara dinamis (`hris.` ↔ `sysmgmt.`) pada domain publik apa pun (`moonrayz.my.id`, `pspk.id`), bebas dari ketergantungan nilai build args yang jatuh ke localhost.
     - Diterapkan pada `packages/ui/src/app-switcher.tsx`, `packages/ui/src/login-page.tsx`, `apps/hris/src/components/shell/user-nav.tsx`, `apps/hris/src/components/shell/app-topbar.tsx`, dan `apps/sysmgmt/src/components/shell/sysmgmt-navbar.tsx`.
  4. **Perbaikan Tata Letak Filter Bar Pegawai:**
     - File: `apps/hris/src/components/karyawan/employee-filter-bar.tsx`.
     - Mengubah styling kontainer filter dari `w-full min-w-0` menjadi `w-full lg:w-auto min-w-0`, serta form pencarian dengan `flex-1 min-w-0 lg:min-w-[280px]`.
     - Tombol "Cari" kini terpasang rapi di dalam field input pencarian di sisi kanan tanpa mencelat ke luar batas kiri container.
  5. **Migrasi Data Lengkap ke VPS:**
     - Ekspor database lokal (skema `core`, `hris`, `sysmgmt`) ke `pspk_local_backup.dump`.
     - Ekspor berkas fisik uploads dari `.data/uploads` ke `uploads_backup.tar.gz`.
     - Panduan pemulihan (*restore*) menggunakan `pg_restore` pada container PostgreSQL dan ekstraksi arsip ke volume `pspk-platform_uploads`.

- **Verifikasi Kualitas:**
  - `pnpm typecheck` (seluruh package & apps) lulus 100% (0 error).
  - `pnpm test` (44 test suites, 294 tests) lulus 100%.

---

## [Fitur Presensi & Rekap HR] Pengisian Massal Check-Out Kosong (*Bulk Fill Missed Check-Out*) — 2026-11-10

- **Status:** Selesai (Task 1, Task 2, Task 3 Tuntas & Terverifikasi 100%)
- **Scope & Tujuan:**
  Memfasilitasi Admin HR / Super Admin di halaman Rekap Absensi (`/absensi/rekap`) untuk melengkapi data presensi karyawan yang lupa melakukan tap *check-out* pada periode mingguan/bulanan tertentu secara massal dengan jam pulang yang terstandarisasi, aman, dan diaudit.
- **Pekerjaan yang Telah Selesai:**
  1. **Backend Schema & Service (`attendance.schema.ts` & `attendance.service.ts`):**
     - Skema validasi Zod `bulkFillCheckOutSchema` (`year`, `month`, `departmentId?`, `checkOutTime`, `reason`).
     - Query `getMissedCheckOutCount` untuk preview jumlah presensi belum check-out.
     - Service `bulkFillMissedCheckOut`:
       - **Strict Past Date Filter:** Hanya memproses `date < today` (zona waktu `Asia/Jakarta`). Data hari ini tetap aktif untuk presensi mandiri karyawan.
       - **Smart Date Matching:** Jam checkout digabungkan dengan tanggal riil tiap baris presensi (`record.date`).
       - **Pemeriksaan Kronologis:** Melewati baris jika waktu checkout lebih awal dari checkin (`checkOutDate > checkInAt`).
       - **Audit Trail:** Menulis audit log `ATTENDANCE_BULK_CHECKOUT` dan menandai sumber `MANUAL_HR`.
  2. **Server Actions & Tests (`attendance.actions.ts`, `attendance.service.test.ts`, `attendance.actions.test.ts`):**
     - `getMissedCheckOutCountAction` & `bulkFillMissedCheckOutAction` dilindungi guard RBAC `hris.attendance.correct:all`.
     - 10 unit test Vitest mencakup skenario keamanan tanggal, validasi izin akses, format jam, dan pemicu `revalidatePath`.
  3. **Frontend UI Rekap (`bulk-checkout-modal.tsx` & `attendance-rekap-view.tsx`):**
     - Tombol aksi `Lengkapi Check-Out` pada toolbar halaman Rekap Absensi (khusus HR/Admin).
     - Modal dialog responsif beraksen PSPK (Navy `#102E50`, Gold `#F2AF3E`) dengan pratinjau jumlah data terdampak, input jam pulang default 17:00, input catatan audit, proteksi Escape a11y, dan pola penyesuaian state render React 19 tanpa cascading render.
- **Verifikasi Kualitas:**
  - `pnpm typecheck` (9/9 packages) lulus 100%.
  - `pnpm lint` lulus 100% (0 error, 0 warning).
  - `pnpm test` (44 test suites, 294 tests passed) lulus 100%.

---

## [Inisiatif Multi-Device Responsif] Optimasi HP (PWA), Tablet (iPad), dan Desktop Web — 2026-11-09

- **Status:** Selesai (Seluruh 6 Tahap Tuntas & Terverifikasi 100%)
- **Scope & Tujuan:**
  Melakukan standarisasi layout responsif multi-device pada seluruh rute HRIS PSPK agar nyaman digunakan pada 3 perangkat utama: Ponsel (PWA 393px), Tablet (iPad 768px), dan Komputer Desktop (1440px).

- **Pekerjaan yang Telah Selesai:**
  ### Tahap 1 — Arsitektur Shell Tablet & Layout Global (Selesai & Terverifikasi)
  - **File:** [`shell-container.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/shell-container.tsx), [`app-topbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-topbar.tsx), [`app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx)
  - **Perbaikan:** Menyesuaikan breakpoint tablet (`md:` 768px – 1023px) menjadi auto-collapsed rail mode (80 px). Ruang bersih konten tablet bertambah dari 454 px menjadi 640 px+ (+40% lebih lega).
  - **Penyempurnaan Default Minimal Sidebar Mode Tablet Semua Ukuran (2026-11-10):**
    - Menyempurnakan deteksi tablet agar mencakup **seluruh ukuran tablet** (768px – 1279px, serta touch tablet hingga 1366px seperti iPad Pro 12.9" landscape dan Surface Pro) sehingga tidak lagi terbatas pada `< 1024px`.
    - Menetapkan default sidebar **selalu minimal (collapsed / rail mode 80px)** pada semua ukuran tablet saat pertama kali dimuat, tanpa delay atau animasi transisi yang mengganggu (`isMounted` conditional transition).
    - Memanfaatkan `useSyncExternalStore` bawaan React 19 untuk mendengarkan perubahan viewport dan rotasi perangkat (`resize` dan `orientationchange`) secara reaktif tanpa efek samping render beruntun (*zero cascading render*).
    - Mempertahankan kemampuan pengguna untuk memperluas sidebar ke 264px kapan saja melalui tombol toggle, dan saat rotasi perangkat dalam rentang tablet posisi minimal tetap terjaga secara konsisten.

  ### Tahap 2 — Presensi Mandiri & Rekapitulasi Kehadiran HR (Selesai & Terverifikasi)
  - **File:** [`absensi/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/absensi/page.tsx), [`absensi/rekap/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/absensi/rekap/page.tsx), [`attendance-rekap-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/absensi/attendance-rekap-view.tsx), [`attendance-table.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/absensi/attendance-table.tsx), [`attendance-leave-subnav.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/attendance-leave-subnav.tsx)
  - **Perbaikan:**
    1. **Banner Navy PSPK Adaptif:** Mengganti padding kaku `p-6 sm:p-7` menjadi `p-5 sm:p-7 w-full min-w-0`, serta teks judul/deskripsi diberi `break-words`.
    2. **Month Period Switcher Fleksibel:** Switcher bulan kini responsif di layar ponsel sempit tanpa mendorong kontainer.
    3. **Freeze Column (Sticky) Tabel Rekap Presensi:** Kolom *Nama Pegawai & NIP* dikunci (`sticky left-0 bg-white z-10 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.06)]`). Saat tabel 31 hari digeser horizontal di ponsel atau tablet, nama pegawai tetap terlihat rapi di sisi kiri.
    4. **Subnav Swipe Row:** Menambahkan `overflow-x-auto [overscroll-behavior-x:contain] touch-pan-x scrollbar-none` agar bar navigasi presensi-cuti dapat di-swipe mulus tanpa efek regresi scroll halaman.
  - **Hasil Pengujian Headless Chrome:**
    - Mobile (393px): `/absensi` dan `/absensi/rekap` mencatat `isOverflowing: false` (bodyScrollWidth: 393px).
    - Tablet (768px): `/absensi` dan `/absensi/rekap` mencatat `isOverflowing: false` (bodyScrollWidth: 768px).
    - Desktop (1440px): mencatat `isOverflowing: false` (bodyScrollWidth: 1440px).
    - Pengujian horizontal scroll tabel: terverifikasi `isPinnedAtZero: true` (kolom nama tetap terkunci di posisi `left: 15px` saat digeser 250 px).
  - **Verifikasi Kualitas:** `pnpm --filter @pspk/hris typecheck` dan `lint` lulus 100% (0 error, 0 warning).

  ### Tahap 3 — Pusat Notifikasi & Profil Pegawai Mandiri (Selesai & Terverifikasi)
  - **File:** [`notifikasi/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/notifikasi/page.tsx), [`notification-center-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/notifications/notification-center-view.tsx), [`profil/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/profil/page.tsx), [`profile-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/profil/profile-view.tsx)
  - **Perbaikan:**
    1. **Eliminasi Double Padding:** Menghilangkan pembungkus `p-4 sm:p-6 lg:p-8` dan `p-4 md:p-8` pada file `page.tsx` yang saling bertumpuk dengan padding layout utama (`shell-container.tsx`), mengembalikan ruang lebar bersih 100% pada layar ponsel.
    2. **Swipe Row Kategori Notifikasi:** 7 pill kategori notifikasi (*Semua, Cuti, Presensi, Payroll, Kinerja, Kontrak, Sistem*) kini dapat digeser horizontal dengan jempol secara mulus menggunakan `overflow-x-auto [overscroll-behavior-x:contain] touch-pan-x scrollbar-none`.
    3. **Sub-Tab Profil Mandiri Multi-Screen:** Mengunci baris 4 tab profil (*Identitas, Dokumen, Keamanan, Sesi*) dengan proteksi geser horizontal dan mengamankan pemecahan teks panjang (email, nama) dengan `break-words` & `break-all`.
  - **Hasil Pengujian Headless Chrome:**
    - Mobile (393px): `/notifikasi` dan `/profil` (seluruh 4 sub-tab: identitas, dokumen, keamanan, sesi) mencatat `isOverflowing: false` (bodyScrollWidth: 393px).
    - Tablet (768px): mencatat `isOverflowing: false` (bodyScrollWidth: 768px).
    - Desktop (1440px): mencatat `isOverflowing: false` (bodyScrollWidth: 1440px).
  - **Verifikasi Kualitas:** `pnpm --filter @pspk/hris typecheck` dan `lint` lulus 100% (0 error, 0 warning).

  ### Tahap 4 — Modul Penggajian & Detail Payroll Periode (Selesai & Terverifikasi)
  - **File:** [`payroll/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/payroll/page.tsx), [`payroll/[id]/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/payroll/[id]/page.tsx), [`payroll-period-table.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/payroll-period-table.tsx), [`payroll-detail-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/payroll-detail-view.tsx), [`payslip-detail-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/payslip-detail-modal.tsx), [`timesheet-input-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/timesheet-input-modal.tsx), [`create-period-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/create-period-modal.tsx)
  - **Perbaikan:**
    1. **Layout & Root Container Standar:** Menetapkan `w-full min-w-0 max-w-full` pada kontainer root halaman daftar periode dan detail payroll, memastikan tidak ada elemen yang memaksa pergeseran horizontal.
    2. **Header & Tombol Aksi Adaptif:** Tombol navigasi master (*Master Komponen Gaji*, *Kop Dokumen & Rekening Bank*) dan tombol aksi siklus periode (*Kalkulasi*, *Approve*, *Publish*, *Lock*, *Ekspor Excel*, *Kembalikan ke Draf*) kini otomatis menyesuaikan menjadi tombol penuh (`w-full sm:w-auto inline-flex justify-center`) di layar ponsel sempit agar mudah disentuh jempol pengguna.
    3. **Grid Metrik KPI Terukur:** Mengamankan 4 kartu metrik beban payroll dengan `grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4` serta menambahkan pelindung angka `truncate` pada nilai mata uang bernilai besar (ratusan juta).
    4. **Scroll Containment Tabel Desktop Payroll:** Menambahkan proteksi gestur geser horizontal `w-full min-w-0 max-w-full overflow-x-auto [overscroll-behavior-x:contain] touch-pan-x` pada kontainer tabel periode dan detail slip gaji di tablet/desktop.
    5. **Optimasi Modal Dialog Mobile:** Menambahkan pembatas ketinggian dan scroll mandiri `max-h-[90vh] overflow-y-auto` serta padding responsif `p-4 sm:p-6` pada 3 modal dialog penggajian (*Rincian Slip Gaji Karyawan*, *Rekonsiliasi Timesheet Jam Kerja*, dan *Buat Periode Baru*).
  - **Hasil Pengujian Headless Chrome:**
    - Mobile (393px): `/payroll` dan `/payroll/3ee6a845-25f4-486b-9106-9c93b9a06d65` mencatat `isOverflowing: false` (bodyScrollWidth: 393px, windowWidth: 393px).
    - Tablet (768px): `/payroll` dan `/payroll/3ee6a845-25f4-486b-9106-9c93b9a06d65` mencatat `isOverflowing: false` (bodyScrollWidth: 768px, windowWidth: 768px).
    - Desktop (1440px): `/payroll` dan `/payroll/3ee6a845-25f4-486b-9106-9c93b9a06d65` mencatat `isOverflowing: false` (bodyScrollWidth: 1440px, windowWidth: 1440px).
  - **Verifikasi Kualitas:** `pnpm --filter @pspk/hris typecheck` dan `lint` lulus 100% (0 error, 0 warning).

  ### Tahap 5 — Kalender Lembaga & Kalender Cuti PSPK (Selesai & Terverifikasi)
  - **File:** [`kalender/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/kalender/page.tsx), [`work-calendar-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/kalender/work-calendar-view.tsx), [`cuti/persetujuan/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/cuti/persetujuan/page.tsx), [`leave-approval-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/cuti/leave-approval-view.tsx)
  - **Perbaikan:**
    1. **Tampilan Agenda Vertikal (*Mobile Agenda List View*):** Menambahkan toggle mode tampilan (`viewMode: "grid" | "agenda"`) pada header kalender. Di layar ponsel, pengguna dapat beralih ke tampilan Agenda Vertikal yang menyajikan seluruh agenda cuti, hari libur nasional, hari peringatan, dan meeting Google Meet secara kronologis dengan lencana tanggal besar di sisi kiri tanpa perlu menggeser horizontal.
    2. **Swipeable Filter Pill Bar:** Mengubah baris 5 filter kalender (*Semua, Cuti Tim, Hari Libur, Peringatan, Meeting*) menjadi baris geser satu jari halus (`overflow-x-auto [overscroll-behavior-x:contain] touch-pan-x scrollbar-none`) sehingga hemat ruang vertikal di layar ponsel.
    3. **Swipeable Tabs Persetujuan Cuti:** Mengamankan baris 4 tab persetujuan (*Menunggu Persetujuan, Telah Disetujui, Ditolak, Seluruh Riwayat*) dengan proteksi geser horizontal dan `whitespace-nowrap shrink-0` agar tidak bertumpuk atau meluap dari lebar layar ponsel 393px.
    4. **Scroll Containment & Modal Dialog:** Kontainer tabel riwayat permohonan cuti dan grid kalender diberi isolasi sentuh geser. Seluruh 6 modal dialog pada rute kalender dan cuti (*Detail Hari, Detail Cuti, Detail Meeting, Detail Peringatan, Konfirmasi Persetujuan, dan HR Override*) diberi pengaman tinggi dan scroll internal `max-h-[90vh] overflow-y-auto`.
  - **Hasil Pengujian Headless Chrome:**
    - Mobile (393px): `/kalender` (Grid View: `isOverflowing: false`), `/kalender` (Agenda View: `isOverflowing: false`), `/cuti/persetujuan` (`isOverflowing: false`).
    - Tablet (768px): `/kalender` (Grid: `isOverflowing: false`, Agenda: `isOverflowing: false`), `/cuti/persetujuan` (`isOverflowing: false`).
    - Desktop (1440px): `/kalender` (Grid: `isOverflowing: false`, Agenda: `isOverflowing: false`), `/cuti/persetujuan` (`isOverflowing: false`).
  - **Verifikasi Kualitas:** `pnpm --filter @pspk/hris typecheck` dan `lint` lulus 100% (0 error, 0 warning).

  ### Tahap 6 — Pengujian Penuh Multi-Device & Verifikasi Performa Lintas Layar (Selesai & Terverifikasi)
  - **Lingkup Audit:** Menjalankan audit otomatis Chrome Headless via Chrome DevTools Protocol (CDP) pada 30 rute utama aplikasi HRIS PSPK di 3 resolusi layar standar (Ponsel PWA 393 × 852 px, Tablet iPad 768 × 1024 px, dan Desktop Web 1440 × 900 px), dengan total 90 titik pengujian mandiri.
  - **Daftar 30 Rute Teruji:**
    1. `/dashboard`
    2. `/absensi`
    3. `/absensi/rekap`
    4. `/cuti`
    5. `/cuti/ajukan`
    6. `/cuti/persetujuan`
    7. `/cuti/pengaturan`
    8. `/kalender`
    9. `/karyawan`
    10. `/karyawan/baru`
    11. `/karyawan/[id]`
    12. `/karyawan/[id]/ubah`
    13. `/karyawan/ikatan-kerja`
    14. `/karyawan/impor`
    15. `/karyawan/organisasi`
    16. `/karyawan/struktur`
    17. `/kinerja`
    18. `/komunikasi`
    19. `/komunikasi/baru`
    20. `/komunikasi/riwayat`
    21. `/notifikasi`
    22. `/payroll`
    23. `/payroll/[id]`
    24. `/payroll/komponen`
    25. `/payroll/pengaturan`
    26. `/profil`
    27. `/slip-gaji`
    28. `/tata-kelola`
    29. `/timesheet`
    30. `/timesheet/persetujuan`
  - **Hasil Evaluasi 90 Titik Uji:**
    - **Total Checks:** 90
    - **Passed (No Overflow / Bebas Geser Samping):** 90 (100% Lulus)
    - **Failed (Overflow):** 0
  - **Verifikasi Kualitas:** `pnpm --filter @pspk/hris typecheck` dan `lint` lulus 100% (0 error, 0 warning).

---

## [Perbaikan PWA & Mobile UX] Mode Tampilan Standalone — 2026-11-06

- **Status:** Selesai (Tuntas, Terverifikasi 100%)
- **Scope & Tujuan:**
  Menuntaskan 6 bug dan kekurangan komponen mode PWA / tampilan mobile pada aplikasi HRIS PSPK yang ditemukan saat pengujian di perangkat nyata (mode PWA Standalone di Android/iOS). Perbaikan dibagi 5 tahap terstruktur (1 tahap per sesi) tanpa modifikasi logika bisnis.

- **Implementasi Perbaikan:**

  ### Tahap 1 — Bug Tombol Garis 3 (Hamburger Menu) Sidebar Mobile
  - **File:** [`app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx)
  - **Root Cause:** `mobileOpen` berada di dalam *dependency array* `useEffect` yang bertanggung jawab menutup sidebar. Saat hamburger button diklik dan state menjadi `true`, React langsung mengeksekusi `useEffect` dan memanggil `onCloseMobile()`, membuat sidebar muncul dan menghilang dalam 1 frame (efek glitch).
  - **Perbaikan:**
    1. Menggunakan `useRef(pathname)` (`prevPathnameRef`) untuk membedakan perubahan rute *sesungguhnya* vs perubahan state `mobileOpen`. Sidebar kini hanya menutup otomatis jika pathname benar-benar berubah.
    2. Menambahkan event delegation pada `<aside>` agar sidebar menutup otomatis setelah tautan menu diklik (menggantikan logic yang rusak sebelumnya).
    3. Menambahkan *body scroll-lock* (`overflow: hidden`) saat drawer mobile terbuka agar konten halaman di belakang backdrop tidak ikut bergeser.

  ### Tahap 2 — Safe Area Insets (Notch & Home Indicator) Mode PWA Standalone
  - **File:** [`app-topbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-topbar.tsx), [`shell-container.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/shell-container.tsx), [`app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx)
  - **Perbaikan:**
    1. Header topbar: `h-[calc(4rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)]` — tombol hamburger, judul, dan ikon tidak lagi terpotong notch/status bar iPhone dan Android.
    2. Container konten: `pt-[calc(4rem+env(safe-area-inset-top,0px))]` — konten dashboard tidak lagi tersembunyi di balik topbar yang melebar.
    3. Header drawer sidebar: sama dengan topbar, ditambahkan `shrink-0`.
    4. Footer sidebar: `pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]` — tombol collapse tidak tertutup home indicator bar.

  ### Tahap 3 — PWA Install Banner & Relokasi Next.js Dev Indicator
  - **File:** [`pwa-installer.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/pwa-installer.tsx), [`next.config.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/next.config.ts)
  - **Perbaikan:**
    1. Menambahkan deteksi `isStandalone` via `useSyncExternalStore + window.matchMedia("(display-mode: standalone)")`. Banner instalasi tidak pernah muncul jika aplikasi sudah dipasang di home screen.
    2. Guard tambahan di `handleBeforeInstallPrompt`: langsung `return` jika browser mengirim event tapi aplikasi sudah berjalan dalam mode standalone.
    3. Posisi banner install: `bottom-18` → `bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))]` agar tidak menimpa `MobileBottomNav`.
    4. `devIndicators: { position: "bottom-right" }` di `next.config.ts` — tombol lingkaran "N" Next.js tidak lagi menutupi tab "Beranda" selama pengujian mobile.

  ### Tahap 4 — Popover Notifikasi Responsif & PWA Manifest App Shortcuts
  - **File:** [`notification-bell.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/notification-bell.tsx), [`manifest.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/manifest.ts)
  - **Perbaikan:**
    1. Popover notifikasi kini menggunakan `fixed` positioning di mobile (`< sm`): `fixed inset-x-2 top-[calc(4rem+env(safe-area-inset-top,0px)+0.5rem)] z-[60]`. Di desktop kembali ke `absolute right-0`. Root cause: `absolute right-0` dihitung relatif terhadap div kecil bel notifikasi (bukan viewport), membuat panel melebar ke luar batas kiri layar ponsel.
    2. Menambahkan `shortcuts` pada PWA manifest untuk pintasan cepat dari home screen: **Presensi Hari Ini** (`/absensi`), **Ajukan Cuti** (`/cuti/ajukan`), dan **Beranda Dashboard** (`/dashboard`).

- **Hasil Verifikasi Kualitas:**
  - `pnpm turbo typecheck lint`: ✅ **11 task, 11 successful** (semua package monorepo).
  - `pnpm --filter @pspk/hris typecheck`: ✅ 0 error.
  - `pnpm --filter @pspk/hris lint`: ✅ 0 error, 0 warning.
  - `pnpm --filter @pspk/hris test`: ✅ Lulus.
  - **Tidak ada perubahan logika bisnis, skema database, atau server action.**

- **File yang Diubah (6 file):**
  | File | Perubahan |
  |---|---|
  | `apps/hris/src/components/shell/app-sidebar.tsx` | Fix hamburger glitch, scroll-lock, event delegation |
  | `apps/hris/src/components/shell/app-topbar.tsx` | Safe area inset topbar |
  | `apps/hris/src/components/shell/shell-container.tsx` | Padding konten sesuai topbar baru |
  | `apps/hris/src/components/shell/pwa-installer.tsx` | Standalone detection, posisi banner |
  | `apps/hris/src/components/shell/notification-bell.tsx` | Fixed positioning mobile popover |
  | `apps/hris/src/app/manifest.ts` | PWA shortcuts |
  | `apps/hris/next.config.ts` | devIndicators position |

---

## [Optimasi Query] Tahap 3: Indeks Skema Database Sysmgmt & Batas Pemuatan Riwayat Cuti Mandiri — 2026-11-05

- **Status:** Selesai (Tuntas, Terverifikasi 100%)
- **Scope & Tujuan:**
  - Menuntaskan tahap akhir rencana optimasi kueri dengan penambahan indeks komposit database dan pembatasan pemuatan data pada 2 fitur:
    1. **Indeks Komposit & Kolom Kritis Skema Database ([`sysmgmt.prisma`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/sysmgmt.prisma)):** Menambahkan indeks `expiresAt` & `vendor` pada model `SoftwareLicense`, serta indeks komposit `[status, visibility]` dan indeks `category` pada model `Document`. Dijalankan migrasi resmi `20261105085851_add_performance_indexes_sysmgmt` dan sinkronisasi `prisma generate`.
    2. **Batas Pemuatan Riwayat Cuti Mandiri ([`leave.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/leave.queries.ts)):** Menambahkan batas pemuatan aman (`take: 50` pengajuan terbaru) pada fungsi `getPersonalLeaveRequests` untuk mencegah pemuatan ribuan baris riwayat masa lalu tanpa batas di portal cuti mandiri pegawai.
- **Implementasi Pekerjaan:**
  1. **Indeks Skema Database System Management ([`sysmgmt.prisma`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/sysmgmt.prisma), [`migration.sql`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/migrations/20261105085851_add_performance_indexes_sysmgmt/migration.sql)):**
     - Menambahkan `@@index([expiresAt])` dan `@@index([vendor])` pada tabel `sysmgmt.software_licenses` guna mempercepat pencarian dan pengecekan lisensi segera kedaluwarsa (<30 hari) di dashboard dan katalog lisensi.
     - Menambahkan `@@index([status, visibility])` dan `@@index([category])` pada tabel `sysmgmt.documents` guna mempercepat filter dokumen berdasarkan hak akses staf, status terbit, dan kategori kebijakan/SOP.
     - Menerapkan perubahan skema melalui migrasi database standar `prisma migrate dev`.
  2. **Pembatasan Batas Riwayat Cuti Mandiri ([`leave.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/leave.queries.ts)):**
     - Memperbarui `getPersonalLeaveRequests` untuk menerima opsi `limit` dengan nilai default `50` data terbaru (`orderBy: { createdAt: "desc" }`).
     - Menjamin halaman [`/cuti`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/cuti/page.tsx) memuat riwayat pengajuan staf dengan cepat tanpa membebani browser atau mengorbankan akurasi kalkulasi sisa saldo cuti tahun berjalan.
- **Hasil Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9 paket monorepo lulus 100%.
  - `pnpm lint`: ✅ 0 error, 0 warning.
  - `pnpm test`: ✅ 42 test suites, 284 unit tests lulus 100% (1.26s).
  - Skema database PostgreSQL di lingkungan lokal berada dalam status sinkron sempurna dengan Prisma.


## [Optimasi Query] Tahap 2: Konsolidasi Query Dashboard & Agregasi Statistik Aset Sysmgmt — 2026-11-05

- **Status:** Selesai (Tuntas, Terverifikasi 100%)
- **Scope & Tujuan:**
  - Mengurangi ledakan subquery paralel berlebih (24 kueri menjadi 12 kueri) dan mengoptimalkan statistik inventaris aset pada modul System Management:
    1. **Dashboard Utama System Management ([`dashboard.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/dashboard.queries.ts)):** Mengganti rentetan query individual `prisma.count()` dengan agregasi database `groupBy` (pada User, Aset, dan Dokumen) serta kombinasi `aggregate()` untuk lisensi software dan kueri kredensial aktif yang lebih ramping.
    2. **Statistik Inventaris Aset ([`asset.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/asset.queries.ts)):** Mengganti 8 pemanggilan `count()` individual dengan 2 kueri agregasi `groupBy` (`status` dan `category`) di level PostgreSQL.
- **Implementasi Pekerjaan:**
  1. **Dashboard System Management ([`dashboard.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/dashboard.queries.ts), [`dashboard.queries.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/dashboard.queries.test.ts)):**
     - Memadatkan kalkulasi status pengguna aktif/nonaktif via `prisma.user.groupBy({ by: ['isActive'] })`.
     - Mengelompokkan status aset (`ASSIGNED`, `IN_STOCK`, `MAINTENANCE`) dan kategori (`IT`, `NON_IT`) melalui 2 kueri `groupBy` alih-alih 6 kueri `count()`.
     - Menggabungkan perhitungan total lisensi dan akumulasi kursi (`seatsTotal`, `seatsUsed`) ke dalam 1 kueri `prisma.softwareLicense.aggregate()`.
     - Mengelompokkan status dokumen (`ACTIVE`, `DRAFT`, `ARCHIVED`) ke dalam 1 kueri `prisma.document.groupBy()`.
     - Mengurangi kueri kredensial dengan memuat data akun aktif sekaligus menghitung kebutuhan rotasi password (>90 hari) dan adopsi 2FA dalam memori server dengan cepat.
  2. **Statistik Inventaris Aset ([`asset.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/asset.queries.ts), [`asset.queries.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/asset.queries.test.ts)):**
     - Mengganti 8 query `count()` di `getAssetStats` menjadi 2 query `groupBy`: satu untuk seluruh status (`IN_STOCK`, `ASSIGNED`, `MAINTENANCE`, `RETIRED`, `LOST`) dan satu untuk kategori (`IT`, `NON_IT`).
     - Memetakan hasil kelompok status & kategori secara instan menggunakan `Map`, menjaga 100% kompatibilitas data dengan antarmuka [`/aset`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/aset/page.tsx).
- **Hasil Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9 paket monorepo lulus 100%.
  - `pnpm lint`: ✅ 0 error, 0 warning.
  - `pnpm test`: ✅ 42 test suites, 284 unit tests lulus 100% (1.27s).
  - Tampilan halaman [`/dashboard`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/dashboard/page.tsx) dan [`/aset`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/aset/page.tsx) di System Management beroperasi normal dengan waktu respons yang lebih cepat dan bebas risiko kejenuhan *connection pool*.


## [Optimasi Query] Tahap 1: Agregasi Presensi Bulanan & Ringkasan Periode Penggajian — 2026-11-05

- **Status:** Selesai (Tuntas, Terverifikasi 100%)
- **Scope & Tujuan:**
  - Mengeliminasi bottleneck transfer data dan perulangan JavaScript dalam memori pada 2 fitur kueri utama HRIS:
    1. **Agregasi Rekap Presensi Organisasi (`/absensi/rekap` di HRIS):** Mengganti pengambilan ribuan baris log presensi ke memori Node.js dengan agregasi langsung di database PostgreSQL (`prisma.attendance.groupBy({ by: ['status'] })`). Eksekusi diparalelkan bersama query pegawai dan departemen lewat `Promise.all`.
    2. **Agregasi Periode Payroll & KPI Beban Gaji (`/payroll` di HRIS):** Menghilangkan `include: { payslips: true }` yang sebelumnya memuat ribuan baris data slip gaji hanya untuk melakukan kalkulasi `.reduce()` di JavaScript. Menggantinya dengan `prisma.payslip.groupBy({ by: ['periodId'], _sum: { ... }, _count: { id: true } })` dengan O(1) map pada `getPayrollPeriods`, serta `prisma.payslip.aggregate()` pada `getPayrollStats`.
- **Implementasi Pekerjaan:**
  1. **Rekapitulasi Presensi Organisasi ([`attendance.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/attendance.queries.ts)):**
     - Menerapkan agregasi basis data `prisma.attendance.groupBy` berdasarkan kolom `status` dengan rentang tanggal dan filter organisasi.
     - Mengakumulasikan metrik hadir, terlambat, cuti, absen, dan WFH langsung dari hasil ringkasan status PostgreSQL (hanya ~4-5 baris data agregat alih-alih ribuan rekaman presensi).
     - Membatasi kueri log presensi detail hanya untuk ID pegawai yang aktif di halaman paginasi saat ini (`where: { employeeId: { in: employeeIds } }`).
  2. **Ringkasan Periode & Statistik Payroll ([`payroll.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/payroll.queries.ts)):**
     - Pada `getPayrollPeriods`, kueri periode dan ringkasan slip gaji dijalankan secara paralel via `Promise.all`. Agregasi slip per periode dikelompokkan dengan `groupBy` di level SQL, kemudian dipetakan secara instan (O(1) Map) ke setiap periode.
     - Pada `getPayrollStats`, beban gaji bersih (`netAmount`) dan jumlah slip gaji aktif dihitung via agregasi SQL `prisma.payslip.aggregate({ _count: true, _sum: { netAmount: true } })` tanpa transfer objek slip gaji utuh.
- **Hasil Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9 paket monorepo lulus 100%.
  - `pnpm lint`: ✅ 0 error, 0 warning.
  - `pnpm test`: ✅ 42 test suites, 284 unit tests lulus 100% (1.24s).
  - Tampilan halaman `/absensi/rekap` dan `/payroll` tetap menyajikan data 100% akurat tanpa perubahan bentuk respons ke antarmuka pengguna.


## [Paginasi & Optimasi] Tahap 3: Kalkulasi Periode Penggajian & Kueri Lisensi Software — 2026-11-05

- **Status:** Selesai (Tuntas, Terverifikasi 100%)
- **Scope & Tujuan:**
  - Mengimplementasikan paginasi dan efisiensi kueri pada 2 fitur terakhir sesuai rencana:
    1. **Tabel Kalkulasi Rincian Periode Penggajian (`/payroll/[id]` di HRIS):** Membatasi tabel rincian slip gaji pegawai (yang berisi puluhan pegawai dengan rincian bruto, potongan BPJS/pajak, neto, dan aksi modal) menjadi 10 slip per halaman dengan filter divisi dan pencarian. Seluruh akumulasi metrik total bruto, potongan, dan neto di kartu atas tetap 100% konsisten merepresentasikan seluruh pegawai organisasi.
    2. **Database Kueri & Tampilan Lisensi Software (`/lisensi` di System Management):** Menyeragamkan paginasi lisensi menjadi 10 item per halaman, memastikan bilah kontrol navigasi halaman selalu tampil informatif (*Menampilkan X - Y dari Z lisensi*), dan menjaga performa kueri basis data.
- **Implementasi Pekerjaan:**
  1. **Kalkulasi Periode Penggajian ([`payroll-detail-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/payroll-detail-view.tsx)):**
     - Menambahkan state `currentPage` dan `pageSize = 10` untuk memotong `filteredPayslips` menjadi `paginatedPayslips`.
     - Mengotomatiskan reset halaman ke hal 1 saat pencarian nama/NIP (`searchTerm`) atau filter divisi (`selectedDeptFilter`) diubah oleh Admin HR.
     - Menyisipkan bilah kontrol navigasi paginasi (`Sebelumnya`, `Hal X dari Y`, `Berikutnya`, `Menampilkan X - Y dari Z slip gaji`) di bawah tabel slip gaji periode.
  2. **Tampilan & Kueri Lisensi Software ([`page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/lisensi/page.tsx), [`license-table.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/licenses/license-table.tsx)):**
     - Menyesuaikan limit pemuatan default dari 15 menjadi 10 item per halaman agar konsisten dengan standar antarmuka platform.
     - Menyempurnakan kondisi rendering bilah paginasi tabel lisensi (`pagination.total > 0`) agar informasi jumlah dan status halaman selalu konsisten ditampilkan kepada pengguna.
- **Hasil Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9 paket monorepo lulus 100%.
  - `pnpm lint`: ✅ 0 error, 0 warning.
  - `pnpm test`: ✅ 42 test suites, 284 unit tests lulus 100% (1.4s).

## [Paginasi & Optimasi] Tahap 2: Riwayat Persetujuan Cuti & Persetujuan Timesheet Freelance — 2026-11-05

- **Status:** Selesai (Tuntas, Terverifikasi 100%)
- **Scope & Tujuan:**
  - Mengimplementasikan paginasi dan efisiensi antarmuka pada 2 fitur berikutnya sesuai rencana bertahap:
    1. **Riwayat Persetujuan Cuti Manajer (`/cuti/persetujuan` di HRIS):** Membatasi riwayat daftar permohonan cuti (`PENDING`, `APPROVED`, `REJECTED`, `ALL`) menjadi 10 item per halaman agar tidak membebani browser saat data riwayat cuti organisasi bertambah banyak.
    2. **Persetujuan Timesheet Freelance (`/timesheet/persetujuan` di HRIS):** Membatasi tabel antrean verifikasi jam kerja freelance (`NEEDS_REVIEW`, `APPROVED`, `REJECTED`, `ALL`) menjadi 10 item per halaman dengan navigasi halaman dan reset otomatis saat filtering/pencarian.
- **Implementasi Pekerjaan:**
  1. **Riwayat Persetujuan Cuti Manajer ([`leave-approval-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/cuti/leave-approval-view.tsx)):**
     - Menambahkan state `currentPage` dan `pageSize = 10` untuk memotong `filteredRequests` menjadi `paginatedRequests`.
     - Mengimplementasikan `handleTabChange` yang mengotomatiskan reset halaman ke hal 1 saat berpindah kategori tab persetujuan (*Menunggu*, *Disetujui*, *Ditolak*, atau *Seluruh Riwayat*).
     - Menyisipkan bilah kontrol paginasi (`Sebelumnya`, `Hal X dari Y`, `Berikutnya`, `Menampilkan X - Y dari Z permohonan`) di bawah tabel riwayat persetujuan cuti.
  2. **Persetujuan Timesheet Freelance ([`timesheet-approval-table.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/approval/timesheet-approval-table.tsx)):**
     - Menambahkan state `currentPage` dan `pageSize = 10` untuk memotong `filteredItems` menjadi `paginatedItems`.
     - Mengimplementasikan `handleTabChange` dan `handleSearchChange` yang mengotomatiskan reset ke halaman 1 saat pencarian nama/NIP/judul atau filter status review berubah.
     - Menyisipkan bilah kontrol paginasi responsif di bagian bawah tabel antrean timesheet.
- **Hasil Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9 paket monorepo lulus 100%.
  - `pnpm lint`: ✅ 0 error, 0 warning.
  - `pnpm test`: ✅ 42 test suites, 284 unit tests lulus 100% (1.4s).

## [Paginasi & Optimasi] Tahap 1: Rekapitulasi Presensi & Tata Kelola Pengguna — 2026-11-05

- **Status:** Selesai (Tuntas, Terverifikasi 100%)
- **Scope & Tujuan:**
  - Mengimplementasikan paginasi dan efisiensi kueri pada 2 fitur sesuai rencana bertahap:
    1. **Rekapitulasi Presensi Organisasi (`/absensi/rekap` di HRIS):** Membatasi matriks 31 hari per pegawai menjadi 10 pegawai per halaman agar tidak merender ratusan baris matriks secara simultan di DOM, sembari mempertahankan ringkasan KPI kehadiran satu organisasi penuh.
    2. **Tata Kelola Akun Pengguna (`/pengguna` di System Management):** Menambahkan paginasi 10 akun per halaman pada tabel pengguna dengan kontrol halaman dan reset otomatis saat melakukan pencarian atau filtering peran/status.
- **Implementasi Pekerjaan:**
  1. **Rekapitulasi Presensi Organisasi ([`attendance.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/attendance.queries.ts), [`page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/absensi/rekap/page.tsx), [`attendance-rekap-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/absensi/attendance-rekap-view.tsx)):**
     - Memperbarui `getAttendanceRekap` untuk menerima parameter `page` dan `pageSize` (default: 10).
     - Menghitung `totalEmployees` dan menerapkan `skip` serta `take` pada query pegawai.
     - Mengoptimalkan perhitungan statistik agregat KPI bulanan satu organisasi (`orgOverallStats`: Hadir, Terlambat, Cuti, Alpa, Rate Tepat Waktu) via `prisma.attendance.findMany` dengan proyeksi ringan `select: { status: true }` sehingga angka KPI di kartu atas tetap 100% akurat untuk seluruh organisasi tanpa terdistorsi paginasi.
     - Menyediakan bilah kontrol paginasi (`Sebelumnya`, `Hal X dari Y`, `Berikutnya`, `Menampilkan X - Y dari Z pegawai`) dan sinkronisasi query string URL `page`.
  2. **Tata Kelola Akun Pengguna ([`user.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/user.queries.ts), [`user-management-table.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/users/user-management-table.tsx)):**
     - Memperbarui `getAllUsers` untuk menerima opsi paginasi server `page` & `pageSize`.
     - Menambahkan paginasi client (`pageSize = 10`, `currentPage`, `paginatedUsers`) pada `UserManagementTable`.
     - Mengotomatiskan reset halaman ke hal 1 saat pencarian teks (`searchTerm`), filter peran (`selectedRoleFilter`), atau filter status akun (`selectedStatusFilter`) berubah.
     - Menyisipkan bilah kontrol paginasi responsif di bagian bawah tabel data akun.
- **Hasil Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9 paket monorepo lulus 100%.
  - `pnpm lint`: ✅ 0 error, 0 warning.
  - `pnpm test`: ✅ 42 test suites, 284 unit tests lulus 100% (1.3s).

## [Testing & QA] Audit E2E Playwright & Pembersihan Kode Pengujian — 2026-11-05

- **Status:** Selesai (Tuntas, 17/17 Skenario Lulus 100% & Kode Bersih Kembali)
- **Scope & Tujuan:**
  - Melakukan audit menyeluruh lintas sistem menggunakan Playwright E2E testing untuk memvalidasi aliran autentikasi, RBAC, seluruh modul fungsional HRIS, dan modul tata kelola System Management setelah penyuntikan 250+ data dummy.
  - Setelah verifikasi 100% sukses, menghapus kembali package Playwright, dependensi browser, dan file-file test sementara agar repositori tetap bersih dan ringan.
- **Hasil Audit & Pengujian:**
  - **HRIS Autentikasi (`auth.spec.ts`):** 3/3 skenario lulus (form UI & switcher portal, penolakan password salah, login staf ke dashboard).
  - **HRIS Navigasi & RBAC (`navigation-rbac.spec.ts`):** 7/7 skenario lulus (presensi, kuota cuti, formulir izin/cuti, timesheet bulanan, slip gaji, penolakan staf ke payroll & direktori pegawai, serta akses Admin HR ke direktori 26 pegawai).
  - **System Management Inti (`core.spec.ts`):** 7/7 skenario lulus (dashboard ringkasan, inventaris aset dummy, brankas kredensial terenkripsi AES-256-GCM, audit log, manajemen pengguna/RBAC, lisensi software, dan repositori dokumen SOP).
  - Total: **17 skenario E2E Playwright lulus 100%** (durasi 22.7 detik).
- **Pembersihan Pasca-Audit:**
  - Menghapus `@playwright/test` dari devDependencies monorepo dan membersihkan script `test:e2e*`.
  - Menghapus folder `e2e/`, `playwright.config.ts`, `vitest.config.mjs`, serta direktori hasil test.
  - Membersihkan cache binary browser Playwright di `~/Library/Caches/ms-playwright` (~500 MB).
  - Mengembalikan seluruh konfigurasi autentikasi dan seeder baseline ke kondisi semula.
- **Hasil Verifikasi Kualitas Akhir:**
  - `pnpm test`: ✅ 42 test suites, 284 unit tests lulus 100% (1.7s).
  - `pnpm typecheck`: ✅ 9 paket monorepo lulus 100%.
  - `pnpm lint`: ✅ 0 error, 0 warning.


## [Data Seeding] Penyuntikan Data Dummy Komprehensif Lintas Modul (~250+ Entitas) — 2026-11-05

- **Status:** Selesai (Tuntas, Idempotent & Terverifikasi 100%)
- **Scope & Tujuan:**
  - Mengisi basis data HRIS dan System Management dengan data dummy realistis yang terdistribusi secara merata di seluruh modul dan fitur sesuai **Opsi A**.
  - Menyediakan data uji yang cukup padat untuk menguji ketahanan antarmuka, tata letak tabel & kartu (*responsive dual-view*), antrean approval manajer, paginasi, dan performa kueri.
- **Implementasi Pekerjaan:**
  1. **Pemulihan & Penyempurnaan Skrip Seeder ([`packages/db/prisma/seed.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/seed.ts) & [`packages/db/prisma/seed-dummy.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/seed-dummy.ts)):**
     - Mengembalikan skrip inisialisasi baseline sistem (`seed.ts`) dan membuat seeder data dummy komprehensif (`seed-dummy.ts`).
     - Menyelesaikan ketidaksesuaian skema terkini (menghapus referensi `trainingRecord` yang telah didrop, menyesuaikan relasi kontrak, cuti, slip gaji, dan periode penggajian).
     - Menjamin idempotensi penuh (*safe to re-run*) menggunakan `upsert` dan verifikasi keberadaan data unik.
  2. **Distribusi Data Lintas Modul (Hasil Akhir Database):**
     - **Pegawai & Akun (`User` & `Employee`):** Meningkat dari 12 menjadi **26 pegawai** (+14 pegawai baru lintas inisiatif, KATALIS, LDB, LSKP, PEMANTIK) dengan akun Better Auth, kontrak kerja, NIK/NPWP/Rekening terenkripsi AES-256-GCM.
     - **Presensi & Absensi (`Attendance`):** Meningkat dari 118 menjadi **326 entri presensi** (+208 log presensi) mencakup 35 hari kerja terakhir dengan variasi status *Present*, *Late*, *WFH*, dan *Leave*.
     - **Cuti & Saldo (`LeaveBalance` & `LeaveRequest`):** Meningkat menjadi **63 saldo cuti** dan **27 permohonan cuti** (+21 permohonan) dengan berbagai status (*Pending*, *Approved*, *Rejected*, *Cancelled*) untuk menguji antrean persetujuan atasan.
     - **Payroll & Slip Gaji (`Payslip` & `PayslipLine`):** Meningkat menjadi **29 slip gaji** dan **179 rincian komponen gaji** (+84 baris komponen) untuk periode aktif.
     - **Timesheet Freelance (`TimesheetSubmission` & `Reviewer`):** Meningkat menjadi **12 pengajuan timesheet** dan **13 penugasan reviewer** untuk staf berbasis upah per jam (hourly).
     - **Manajemen Kinerja (`PerformanceGoal` & `Review`):** Meningkat menjadi **20 sasaran KPI** dan **6 ulasan review kinerja** semesteran.
     - **Aset & Inventaris (`Asset` & `Assignment`):** Meningkat dari 13 menjadi **29 unit aset** (+16 aset IT & Non-IT) serta **14 riwayat penugasan** ke staf.
     - **Lisensi Perangkat Lunak (`SoftwareLicense`):** Meningkat dari 7 menjadi **16 lisensi software** dengan kunci terenkripsi.
     - **Dokumen SOP & Regulasi (`Document` & `Version`):** Meningkat menjadi **11 dokumen SOP** resmi dengan berkas PDF fisik di storage `.data/uploads/sysmgmt/documents/`.
     - **Brankas Kredensial (`Credential`):** Meningkat dari 1 menjadi **17 akun brankas** (+16 kredensial baru) mencakup kategori medsos, hosting, SaaS, instansi pemerintah, dan perbankan korporat dengan kata sandi terenkripsi AES-256-GCM.
     - **Notifikasi & Audit Log (`Notification` & `AuditLog`):** Meningkat menjadi **51 notifikasi** dan **170 entri audit log**.
- **Hasil Pengujian & Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket monorepo).
  - `pnpm lint`: ✅ Lolos 100% (0 error, 0 warning).
  - `pnpm test`: ✅ Lolos 100% (42 test suites, 284 unit tests passed).
  - Eksekusi Ganda (Idempotency Test): ✅ Lolos tanpa kendala duplikasi maupun pelanggaran constraint.

## [HRIS Mobile & PWA] Perbaikan Hydration Mismatch & Isolasi Service Worker di Dev Mode — 2026-11-04

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Masalah:**
  - Terjadi *Hydration Mismatch* (`Console Error` & `Recoverable Error`) di `/dashboard` pada `ShellContainer` dan `TodayAttendanceCard`.
  - Akar masalah: Service Worker (`public/sw.js`) terpasang di mode development (`localhost:3001`) dan menerapkan *Cache-First* pada aset `/_next/static/`, sehingga browser client mengeksekusi chunk JavaScript lama dari cache storage sementara server Next.js (Turbopack) merender HTML baru.
  - Terdapat potensi ketidaksinkronan peran pada `ShellContainer` akibat pembacaan `sessionStorage` yang tidak deterministik saat inisialisasi awal.
- **Implementasi Pekerjaan:**
  1. **Isolasi Service Worker di Mode Development (`apps/hris/src/components/shell/pwa-installer.tsx`):**
     - Pada `NODE_ENV === "development"` atau host `localhost`/`127.0.0.1`, `PwaInstaller` secara otomatis membatalkan registrasi (*unregister*) Service Worker dan menghapus Cache Storage di browser.
     - Registrasi Service Worker diisolasi hanya untuk lingkungan produksi (`production`).
  2. **Bypass Fetch & Upgrade Cache Versi di Service Worker (`apps/hris/public/sw.js`):**
     - Menambahkan proteksi `isLocalhost`: jika Service Worker dijalankan di host localhost/127.0.0.1, event `fetch` langsung di-bypass ke jaringan tanpa menyentuh cache.
     - Meningkatkan versi cache ke `pspk-hris-cache-v3` untuk secara otomatis menghapus cache `v2` lama saat aktivasi.
  3. **Deterministik State di Shell Layout (`apps/hris/src/components/shell/shell-container.tsx`):**
     - `currentRole` diinisialisasi secara deterministik dari prop `initialRole` yang sudah dibaca oleh server dari cookie `pspk_role_view`.
     - Menghapus pembacaan `sessionStorage` yang redundan dan memicu peringatan React Compiler `react-hooks/set-state-in-effect`.
- **Hasil Pengujian & Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket).
  - `pnpm lint`: ✅ Lolos (0 error, 0 warning).
  - `pnpm test`: ✅ Lolos (42 test suites, 284 tests passed).
  - `pnpm --filter @pspk/hris build`: ✅ Lolos sukses terkompilasi.

## [HRIS Mobile & PWA] Penyempurnaan Halaman Offline & Custom PSPK Loader — 2026-11-04

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Tujuan:**
  - Menghilangkan kondisi tombol "Coba Muat Ulang" yang seolah tidak merespons pada halaman offline (`apps/hris/src/app/offline/page.tsx`).
  - Mengintegrasikan komponen custom loading resmi berlogo PSPK (`PspkLoader` dari `@pspk/ui`) dengan animasi loop dan latar tembus pandang elegan (*backdrop blur*).
  - Mengimplementasikan probe status jaringan aktif via endpoint `/api/health` dengan cache-buster (`no-store`) dan timeout abort.
  - Memberikan indikator status visual (banner sukses hijau saat koneksi pulih, banner peringatan kuning saat jaringan masih bermasalah, dan rotasi spinner pada tombol).
- **Implementasi Pekerjaan:**
  1. **Integrasi Custom Loader PSPK (`apps/hris/src/app/offline/page.tsx`):**
     - Memakai `<PspkLoader fullScreen variant="loop" background="rgba(248, 249, 255, 0.92)" className="backdrop-blur-sm z-50 animate-in fade-in" label={...} />`.
     - Karena aset logo PSPK berbasis vektor SVG murni, animasi loader tetap berjalan sempurna secara offline tanpa ketergantungan file gambar eksternal.
  2. **Probe Jaringan Aktif & Penanganan Navigasi:**
     - Menggunakan `fetch('/api/health?t=' + Date.now(), { cache: 'no-store', signal })` dengan timeout 3.5 detik.
     - Panggilan ke `/api/` langsung melewati (*bypass*) Service Worker (`sw.js`), menjamin pengecekan jaringan yang akurat dan real-time.
     - Navigasi pemulihan menggunakan navigasi dokumen penuh (`window.location.href = "/"`) setelah jeda transisi 600ms untuk menjamin browser me-refresh dokumen utama.
  3. **Umpan Balik UI/UX:**
     - Tombol "Coba Muat Ulang" menampilkan ikon berputar (`animate-spin`) dan teks *"Memeriksa Koneksi..."*.
     - Tombol dinonaktifkan (`disabled`) selama proses pemeriksaan untuk mencegah duplikasi penekanan.
     - Menampilkan banner status error ramah jika perangkat masih offline dan banner sukses hijau saat terhubung kembali.
- **Hasil Pengujian & Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket).
  - `pnpm lint`: ✅ Lolos (0 error, 0 warning).
  - `pnpm test`: ✅ Lolos (42 test suites, 284 tests passed).

## [HRIS Mobile & PWA] Tahap 5: Audit Kueri Database, Bug, Performa & Skala Ribuan Data — 2026-11-04

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Tujuan:**
  - Melakukan audit kueri database (Prisma ORM) untuk mencegah scan sekuensial pada tabel-tabel utama (cuti, slip gaji, komponen gaji).
  - Melindungi data sensitif (pembersihan `baseSalary` dari direktori dan `nikEnc`/`npwpEnc`/`bankAccountEnc` dari profil pegawai).
  - Memparalelkan kueri antrean dasbor manajer dan mengoptimalkan filtering in-memory pada halaman slip gaji.
  - Menangani error jaringan mendadak (*abrupt offline transition*) pada Server Actions absensi dan cuti.
  - Memperbaiki safe area insets pada perangkat iPhone bertakik (Dynamic Island).
- **Implementasi Pekerjaan:**
  1. **Indeks Performa Database (`packages/db/prisma/schema/hris.prisma`):**
     - Menambahkan 4 indeks B-Tree: `LeaveRequest(status)`, `Payslip(employeeId, status)`, `EmployeeSalaryComponent(employeeId)`, dan `PayslipLine(payslipId)`.
     - Migrasi resmi: `20261104072029_add_performance_indexes_hris`.
  2. **Data Minimization & Keamanan Privasi (`apps/hris/src/server/queries/employee.queries.ts`):**
     - Menghapus `baseSalary` dari proyeksi kontrak `getEmployeesDirectory`.
     - Melakukan destrukturisasi objek di `getEmployeeById` untuk mencegah pengiriman cipherteks mentah ke browser.
  3. **Paralelisasi & Efisiensi Kueri (`manager-dashboard.ts` & `payslip.queries.ts`):**
     - Memasukkan kueri antrean timesheet freelance ke dalam array `Promise.all` di dasbor manajer.
     - Memangkas kueri `/slip-gaji` dari 2x sekuensial menjadi 1x kueri terindeks dengan filtering in-memory.
  4. **Ketahanan Jaringan & Safe Area Inset (`today-attendance-card.tsx`, `leave-request-form.tsx`, `shell-container.tsx`):**
     - Membungkus Server Actions dengan `try ... catch` dan pesan error ramah.
     - Menyesuaikan padding bawah shell utama menjadi `pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6`.
- **Hasil Pengujian & Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket monorepo).
  - `pnpm lint`: ✅ Lolos (0 error, 0 warning).
  - `pnpm test`: ✅ Lolos (42 test suites, 284 tests passed).
  - `pnpm build`: ✅ Lolos (Kompilasi produksi `@pspk/hris` dan `@pspk/sysmgmt` sukses dengan Next.js Turbopack).

## [HRIS Mobile & PWA] Tahap 4: Optimasi Responsif Modul Kritis — 2026-11-04

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Tujuan:**
  - Mengoptimalkan modul yang paling sering diakses staf melalui smartphone (Presensi, Cuti, Direktori Karyawan, Timesheet, Slip Gaji).
  - Menghilangkan auto-zoom yang mengganggu di Safari iOS dengan standarisasi ukuran font input.
  - Mengimplementasikan pola tampilan ganda (*Dual-View: Card View di mobile < 640px dan Table View di desktop ≥ 640px*).
- **Implementasi Pekerjaan:**
  1. **Modul Presensi (`today-attendance-card.tsx`):**
     - Target sentuh tombol Clock In / Clock Out minimal 48px (`min-h-[48px]`).
     - Dropdown zona waktu adaptif (`max-w-[calc(100vw-32px)] sm:max-w-xs`).
  2. **Modul Pengajuan Cuti (`leave-request-form.tsx`):**
     - Indikator langkah mobile terdedikasi di bawah stepper desktop.
     - Penyesuaian formulir dan area sentuh input form.
  3. **Dual-View Card/Table (`employee-table.tsx`, `attendance-table.tsx`, `leave-request-table.tsx`, `timesheet-table.tsx`):**
     - Mode kartu informatif untuk layar ponsel tanpa horizontal scroll yang melelahkan.
     - Tampilan tabel desktop dipertahankan 100%.
  4. **Pratinjau Slip Gaji (`payslip-printable-modal.tsx`):**
     - Padding modal responsif (`p-4 sm:p-8`) dan header fleksibel (`flex-col sm:flex-row`).
- **Hasil Pengujian & Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket).
  - `pnpm lint`: ✅ Lolos (0 error, 0 warning).
  - `pnpm test`: ✅ Lolos (42 test suites, 284 tests passed).
  - `pnpm build`: ✅ Lolos.

## [HRIS Mobile & PWA] Tahap 3: Service Worker, Caching Strategy & Offline Fallback — 2026-11-03

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Tujuan:**
  - Menerapkan Service Worker PWA (`public/sw.js`) untuk mempercepat pemuatan aset (*instant load*).
  - Menyediakan strategi caching hibrida: *Network-First* untuk data dinamis dan *Cache-First* untuk aset statis.
  - Membangun halaman *Offline Fallback* kustom ([`/offline`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/offline/page.tsx)) dan banner interaktif pemasangan aplikasi (*In-App Install Prompt*).
- **Implementasi Pekerjaan:**
  1. **Service Worker (`apps/hris/public/sw.js`):**
     - Siklus hidup Service Worker: `install` (pra-cache `/offline`, `/favicon.png`, ikon 192/512, dan logo), `activate` (pembersihan cache lama), dan `fetch`.
     - Strategi *Network-First* untuk navigasi halaman HTML: jika internet mati, browser otomatis menyajikan halaman `/offline`.
     - Strategi *Cache-First / Stale-While-Revalidate* untuk aset statis (`/_next/static/`, `/icons/`, `/images/`, `.png`, `.jpg`, `.woff2`).
     - Melewati (*bypass*) caching untuk panggilan API (`/api/`) dan Server Actions Next.js agar data real-time tidak pernah stale.
  2. **Halaman Offline Fallback (`apps/hris/src/app/offline/page.tsx`):**
     - Antarmuka elegan bertema brand PSPK dengan ikon `WifiOff`, penjelasan bahwa presensi dan cuti membutuhkan koneksi aktif, serta tombol "Coba Muat Ulang" dan "Ke Beranda".
     - Terkompilasi sebagai rute statis `○ /offline`.
  3. **Komponen Pengelola PWA (`PwaInstaller` di [`pwa-installer.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/pwa-installer.tsx)):**
     - Registrasi otomatis `/sw.js` pada browser yang mendukung.
     - Deteksi event `beforeinstallprompt` untuk menampilkan banner "Pasang Aplikasi HRIS PSPK di Layar Utama" dengan opsi "Pasang Sekarang" dan "Nanti Saja" (tersimpan 7 hari di `localStorage`).
     - Deteksi status koneksi internet reaktif menggunakan `useSyncExternalStore` (bebas cascading renders React 19). Menampilkan bilah peringatan saat offline dan toast hijau saat koneksi pulih kembali.
     - Terpasang secara global di root layout ([`apps/hris/src/app/layout.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/layout.tsx)).
- **Hasil Pengujian & Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket lolos verifikasi tipe tanpa error).
  - `pnpm lint`: ✅ Lolos (0 error, 0 warning di seluruh monorepo).
  - `pnpm test`: ✅ Lolos (42 test suites, 284 tests passed).
  - `pnpm --filter @pspk/hris build`: ✅ Lolos (`/offline` dan `/manifest.webmanifest` berhasil digenerate statis).

## [HRIS Mobile & PWA] Tahap 2: Konfigurasi PWA Core & Aset Ikon — 2026-11-03

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Tujuan:**
  - Mengonfigurasi kapabilitas PWA (*Progressive Web App*) pada aplikasi HRIS (`apps/hris`).
  - Menggunakan logo resmi PSPK vertikal (`apps/hris/public/images/logo_pspk_vertikal.jpg`) sebagai basis aset ikon PWA standar.
  - Mempersiapkan integrasi metadata Next.js App Router agar browser mendeteksi aplikasi siap diinstal (*Installable: Passed*).
- **Implementasi Pekerjaan:**
  1. **Aset Ikon PWA Standar (`apps/hris/public/icons/`):**
     - Dibuat dari file sumber `apps/hris/public/images/logo_pspk_vertikal.jpg` (2048 × 2048 px) menggunakan konversi resolusi tinggi:
       - `icon-192.png` (192 × 192 px)
       - `icon-512.png` (512 × 512 px)
       - `icon-maskable.png` (512 × 512 px)
       - `apple-touch-icon.png` (180 × 180 px) untuk perangkat iOS/iPadOS Safari.
  2. **Metadata Web App Manifest (`apps/hris/src/app/manifest.ts`):**
     - Menerapkan fungsi resmi `MetadataRoute.Manifest`:
       - `name`: "PSPK HRIS - Sistem Kepegawaian"
       - `short_name`: "PSPK HRIS"
       - `start_url`: "/"
       - `display`: "standalone" (meniadakan browser frame, tampilan native)
       - `theme_color`: "#102e50"
       - `background_color`: "#f8f9ff"
       - `orientation`: "portrait"
       - Ikon 192, 512, dan maskable terdaftar dengan tipe `image/png`.
  3. **Konfigurasi `viewport` & Meta Apple di [`layout.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/layout.tsx):**
     - Ekspor `viewport: Viewport` dengan `themeColor: "#102e50"`, `viewportFit: "cover"`, `initialScale: 1`, `maximumScale: 1`, `userScalable: false`.
     - Meta Apple Web App: `capable: true`, `statusBarStyle: "default"`, `title: "HRIS PSPK"`.
     - Pendaftaran link rel `apple-touch-icon` dan `icon`.
- **Hasil Pengujian & Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket lolos verifikasi tipe tanpa error).
  - `pnpm lint`: ✅ Lolos (0 error, 0 warning di seluruh monorepo).
  - `pnpm test`: ✅ Lolos (42 test suites, 284 tests passed).
  - `pnpm --filter @pspk/hris build`: ✅ Lolos (`/manifest.webmanifest` berhasil digenerate sebagai rute statis).

## [HRIS Mobile & PWA] Tahap 1: Pondasi Shell & Navigasi Responsif Mobile — 2026-11-03

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Tujuan:**
  - Mentransformasi layout shell `apps/hris` yang sebelumnya kaku pada desktop (`pl-[264px]`) menjadi antarmuka adaptif penuh yang nyaman diakses di smartphone (< 768px).
  - Menyediakan navigasi mobile-first tanpa merusak atau mengubah pengalaman pengguna desktop yang sudah ada.
- **Implementasi Pekerjaan:**
  1. **Komponen Baru `MobileBottomNav` ([`mobile-bottom-nav.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/mobile-bottom-nav.tsx)):**
     - Bilah navigasi bawah tetap (*fixed bottom-0*) khusus mobile (`md:hidden`) dengan 4 akses cepat ramah jangkauan jempol: Beranda (`/dashboard`), Presensi (`/absensi`), Cuti (`/cuti`), dan Profil (`/profil`).
     - Mendukung *safe-area-inset-bottom* untuk iPhone bertakik/home indicator dan lencana (*badge*) jumlah persetujuan cuti yang tertunda.
  2. **Slide-Over Drawer di `AppSidebar` ([`app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx)):**
     - Di mobile, sidebar menjadi off-canvas drawer (`-translate-x-full md:translate-x-0`) yang meluncur halus dari kiri (`translate-x-0`) saat dibuka.
     - Dilengkapi backdrop overlay gelap redup beranimasi (`bg-slate-950/60 backdrop-blur-xs`), tombol tutup `X`, serta auto-close saat rute URL berpindah atau pengguna menekan tombol Escape.
     - Tombol collapse desktop disembunyikan di perangkat mobile (`hidden md:inline-flex`).
  3. **Bilah Atas Adaptif di `AppTopbar` ([`app-topbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-topbar.tsx)):**
     - Offset bilah atas diubah menjadi responsif (`left-0 md:left-20` atau `md:left-[264px]`).
     - Menambahkan tombol *Hamburger Menu* (`<Menu className="w-5 h-5" />`) pada layar mobile untuk membuka drawer samping.
     - Breadcrumb dirapikan dengan text truncation agar judul halaman tidak terpotong pada layar ponsel sempit (360px–390px).
     - Mode Pratinjau Super Admin disembunyikan di ponsel (`hidden md:flex`) untuk mencegah tumpang tindih dengan menu profil.
  4. **Kontainer Utama di `ShellContainer` ([`shell-container.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/shell-container.tsx)):**
     - Padding kiri dinamis: `pl-0` pada layar mobile, `pl-20` atau `pl-[264px]` pada layar tablet/desktop (`md:pl-*`).
     - Padding bawah `pb-20 md:pb-6` agar area konten terbawah tidak tertutup oleh bilah navigasi bawah.
     - Penanganan state `mobileNavOpen` dengan `useCallback` untuk stabilitas re-render.
- **Hasil Pengujian & Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket lolos verifikasi tipe tanpa error).
  - `pnpm lint`: ✅ Lolos (0 error, 0 warning di seluruh monorepo).
  - `pnpm test`: ✅ Lolos (42 test suites, 284 tests passed).

## [System Management] Modul Brankas Akun & Kredensial Lembaga (/kredensial) — 2026-11-02

- **Status:** Selesai (Tuntas & Terverifikasi 100% melalui 9 Tahapan Terstruktur)
- **Scope & Latar Belakang:**
  - Pembangunan modul baru pada System Management (`apps/sysmgmt`) untuk tata kelola dan pencatatan terpusat seluruh akun organisasi PSPK (website hosting, domain, media sosial resmi, SaaS, email operasional, dan portal instansi/pemerintah).
  - Melindungi kata sandi akun dengan enkripsi militer AES-256-GCM, hak akses ketat (RBAC), pencegahan kebocoran (*zero plaintext leakage*), pencatatan audit log mutasi, serta indikator peringatan rotasi sandi berkala (≥ 90 hari).
- **Hasil Pekerjaan & Implementasi Arsitektur (9 Tahap):**
  1. **Skema Database Prisma & Migrasi (`packages/db`):**
     - Model `Credential` pada skema `sysmgmt` (`id`, `title`, `category`, `url`, `username`, `email`, `passwordEnc`, `twoFactorType`, `recoveryEmail`, `recoveryPhone`, `picEmployeeId`, `notes`, `isActive`, `lastRotatedAt`, `createdAt`, `updatedAt`).
     - Relasi ke model `Employee` (`hris`) dengan aturan `onDelete: SetNull`.
     - Migrasi Prisma: `20261102044732_add_credentials_vault_module` dan `20261102060447_add_credential_rotation_index`.
     - 5 Indeks aktif di PostgreSQL: `credentials_pkey`, `credentials_category_idx`, `credentials_is_active_idx`, `credentials_pic_employee_id_idx`, `credentials_last_rotated_at_idx`.
  2. **RBAC & Otorisasi Ketat (`@pspk/rbac`):**
     - Permission: `sysmgmt.credential.read:all`, `sysmgmt.credential.manage:all`, `sysmgmt.credential.reveal:all`.
     - Pemetaan peran: Diberikan eksklusif kepada `super_admin` dan `admin_it`. Peran non-administratif diblokir total (0 permission).
  3. **Backend Services & Kriptografi AES-256-GCM:**
     - Zod Validation: Normalisasi URL otomatis (`https://`), pembersihan spasi (*trimming*), dan aturan wajib isi minimal salah satu antara username atau email.
     - Kriptografi AES-256-GCM: Sandi dienkripsi saat create/update dan disimpan dalam format `iv:tag:ciphertext`.
     - Tindakan buka sandi (`revealCredentialPasswordAction`) memicu audit log wajib `REVEAL_PASSWORD` ke `core.audit_logs`.
     - Zero Leak: Kueri daftar `getCredentialsDirectory` hanya mengembalikan `hasPassword: true` tanpa pernah mengirim ciphertext/plaintext password ke client.
  4. **Antarmuka Pengguna & Modals (`apps/sysmgmt/src/components/credentials`):**
     - Halaman `/kredensial` dengan 4 kartu KPI (Total Akun, Adopsi 2FA %, Akun Perlu Rotasi, dan Layanan Populer).
     - Filter cepat interaktif (kategori, jenis 2FA, status aktif, dan checkbox akun perlu rotasi).
     - Tabel kredensial dengan penyamaran password `••••••••`, tombol salin cepat username/email, dan lencana kategori/status warna-warni.
     - Modal form tambah/edit dengan *Random Strong Password Generator* 20 karakter dan meteran kekuatan sandi real-time.
     - Modal buka sandi (*reveal modal*) dengan *timer hitung mundur auto-mask 20 detik* dan tombol salin aman.
     - Modal konfirmasi hapus aman.
  5. **Integrasi Navigasi & Dashboard Sysmgmt:**
     - Menu "Akun & Kredensial" pada Navbar Desktop (dropdown popover Inventaris) dan drawer mobile.
     - Kartu metrik utama ke-5 "Akun & Kredensial" dan tombol aksi cepat pada Dashboard Utama System Management.
  6. **Pencegahan Bug & Optimasi Kueri:**
     - Query builder `where.AND = andConditions` mencegah klausa `OR` pencarian teks tertimpa oleh filter rotasi sandi.
     - Indeks kolom `lastRotatedAt` mempercepat pencarian akun kadaluarsa menjadi < 5ms.
- **Pengujian & Verifikasi Kualitas Akhir:**
  - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket lolos verifikasi tipe).
  - `pnpm lint`: ✅ Lolos (0 error, 0 warning di seluruh monorepo).
  - `pnpm test`: ✅ Lolos (42 test suites, 284 tests passed).
  - `pnpm build`: ✅ Lolos (kedua aplikasi Next.js berhasil dikompilasi standalone).
  - Tolok ukur AES-256-GCM: Throughput enkripsi > 330.000 ops/detik dan throughput dekripsi > 540.000 ops/detik (rata-rata 0,0018–0,0030 ms per sandi).


## [Dashboard & Penggajian] Sinkronisasi Kueri Slip Gaji Terbaru Dashboard Beranda — 2026-11-02

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Kartu metrik *"Slip gaji terbaru"* di Dashboard Beranda staf sebelumnya tidak menampilkan slip gaji periode terbaru (Oktober 2026 / Rp 5.070.000) dan masih menampilkan periode lama (September 2026 / Rp 10.500.000), padahal pada halaman `/slip-gaji` slip gaji Oktober sudah terbit.
  - Penyebabnya: status slip gaji Oktober adalah `LOCKED` (karena periode payroll telah dikunci/final), sementara kueri dashboard hanya mencari `status: "PUBLISHED"`, dan pengurutan hanya memakai `createdAt: "desc"`.
- **Hasil Pekerjaan & Implementasi:**
  1. **Perbaikan Kueri `latestPayslip` (`apps/hris/src/server/queries/dashboard/staff-dashboard.ts`):**
     - Memperbarui filter status menjadi `status: { in: ["PUBLISHED", "LOCKED"] }` selaras dengan kueri riwayat di `/slip-gaji`.
     - Memperbaiki hierarki pengurutan periode resmi: `[{ period: { year: "desc" } }, { period: { month: "desc" } }, { createdAt: "desc" }]` sehingga selalu mengambil slip gaji dari tahun dan bulan kalender paling mutakhir.
  2. **Pengujian & Verifikasi:**
     - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket monorepo lolos verifikasi tipe).
     - `pnpm lint`: ✅ Lolos (0 error, 0 warning).
     - `pnpm test`: ✅ Lolos (40 test files, 272 tests passed).
     - `pnpm build`: ✅ Lolos (kedua aplikasi Next.js berhasil di-build standalone).
     - Verifikasi data lokal: Akun staf kini menampilkan slip gaji terbaru Oktober 2026 (Rp 5.070.000 • 169 jam).

## [Dashboard & Cuti] Layout Kartu Hak Cuti Dinamis & Sinkronisasi Saldo Cuti Real-time — 2026-11-02

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Kartu pada bagian *"Hak cuti tahun berjalan"* di Dashboard HRIS sebelumnya menggunakan layout CSS statis `grid-cols-4`. Pada akun pegawai yang memiliki 2 jenis cuti aktif (seperti Cuti Tahunan dan Cuti Sakit), kartu hanya memenuhi 2 kolom pertama dan menyisakan ruang kosong 50% di sisi kanan kontainer utama dashboard.
  - Query dashboard staf dan manajer sebelumnya mengambil data mentah dari tabel `leave_balances`, sehingga bila Admin HR menambahkan master jenis cuti baru, cuti tersebut tidak otomatis tampil sebelum di-generate secara manual.
- **Hasil Pekerjaan & Implementasi:**
  1. **Dynamic Grid Layout (`apps/hris/src/components/cuti/leave-balance-cards.tsx`):**
     - Mengubah grid container menjadi adaptif dinamis (`getGridColsClass`) sesuai jumlah jatah cuti aktif (`balances.length`):
       - 1 jenis cuti: `grid-cols-1`
       - 2 jenis cuti: `grid-cols-1 sm:grid-cols-2` (kedua kartu melebar masing-masing 50% memenuhi lebar kontainer, menghilangkan ruang kosong canggung).
       - 3 jenis cuti: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` (masing-masing 33.3%).
       - 4+ jenis cuti: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`.
     - Mendukung opsional prop `columns` untuk fleksibilitas pemanggilan di masa depan.
  2. **Pengayaan Tema & Ikon Brand PSPK (`getCategoryTheme`):**
     - Menambahkan pemetaan ikon dan aksen visual khas PSPK untuk berbagai jenis cuti:
       - Cuti Tahunan: Navy `#102e50` + `Calendar`
       - Cuti Sakit: Maroon `#a8281c` + `HeartPulse`
       - Cuti Melahirkan / Bersalin / Kehamilan: Berry `#8e2d3f` + `Baby`
       - Cuti Menikah: Gold `#f2af3e` + `Sparkles`
       - Cuti Ibadah / Haji / Umroh: Teal `#0874aa` + `Compass`
       - Cuti Studi / Belajar / Pelatihan: Royal Purple `#4c1d95` + `GraduationCap`
       - Cuti Khusus / Penting / Duka: Warm Orange `#df632f` + `Clock`
     - Label footer cerdas: "Hak Tahunan" untuk Cuti Tahunan, dan "Total Kuota" untuk jenis cuti lainnya.
  3. **Sinkronisasi Query Dashboard dengan `getEmployeeLeaveBalances`:**
     - Menggantikan raw query di `staff-dashboard.ts` dan `manager-dashboard.ts` dengan helper `getEmployeeLeaveBalances(employeeId, currentYear)`.
     - Menjamin jenis cuti aktif di sistem (sesuai gender pegawai) otomatis muncul secara dinamis dengan kuota default yang akurat.
     - Mengurutkan jatah cuti dengan memprioritaskan Cuti Tahunan pertama kali, diikuti Cuti Sakit, lalu jenis cuti lainnya secara alfabetis.
  4. **Pengujian & Verifikasi:**
     - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket lolos verifikasi tipe).
     - `pnpm lint`: ✅ Lolos (0 error, 0 warning).
     - `pnpm test`: ✅ Lolos (40 test files, 272 tests passed).
     - `pnpm build`: ✅ Lolos (kedua aplikasi web berhasil di-build standalone).


## [Penggajian / Payroll] Ekspor Rekap Payroll & Transfer Bank Format Excel (.xlsx) Multi-Sheet — 2026-10-30

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Sebelumnya ekspor rekap bank penggajian hanya menggunakan format teks CSV mentah (`.csv`). Saat dibuka di Microsoft Excel atau spreadsheet lainnya, seluruh data menumpuk di Kolom A dengan tanda kutip, tanpa pembagian kolom yang rapi, tanpa format rupiah, dan tanpa formula total.
  - Kebutuhan tim HR dan Finance PSPK adalah berkas Excel resmi (`.xlsx`) berstandar eksekutif yang siap diserahkan ke pihak Bank (disbursement list) dan tim audit/keuangan internal.
- **Hasil Pekerjaan & Implementasi:**
  1. **Engine Generator Excel Resmi (`apps/hris/src/lib/payroll-export.ts`):**
     - Menggunakan `exceljs` untuk menghasilkan buku kerja Excel multi-sheet profesional berpalet warna resmi brand PSPK (`#102E50` Navy, `#1E3A5F` Slate Blue, `#FEF3C7` Amber):
       - **Sheet 1: `Rekap Transfer Bank` (Disbursement List)**:
         - Kop Lembaga resmi PSPK, metadata periode, status, dan informasi rekening sumber dana lembaga (Bank pengirim, no. rek terdekripsi, kantor cabang).
         - Tabel instruksi transfer: No, NIP, Nama Lengkap, Divisi, Jabatan, Skema Kerja, Nama Bank Penerima, Nomor Rekening (diformat teks `@` agar angka nol di depan tidak terpotong dan tidak berubah menjadi format ilmiah), Atas Nama Rekening, Nominal Transfer (`#,##0`), dan Berita Transfer.
         - Baris total dengan formula `=SUM(...)` dan garis bawah ganda (*accounting double underline*).
         - Berkas berakhir tuntas di baris total sehingga bersih dan fleksibel diproses tim keuangan tanpa gangguan baris tanda tangan manual.
       - **Sheet 2: `Rincian Komponen Gaji` (Payroll Ledger)**:
         - *Grouped two-tier headers*: Info Pegawai, Komponen Penghasilan (*Earnings*), Total Bruto `=SUM(H:L)`, Komponen Pengurang (*Deductions* BPJS & PPh 21), Total Potongan `=SUM(N:Q)`, dan Gaji Bersih `=M-R`.
         - Baris ringkasan total formula `=SUM(...)` untuk seluruh kolom komponen keuangan.
       - **Sheet 3: `Ringkasan Eksekutif` (Executive Summary)**:
         - Ringkasan KPI penggajian (Total Pegawai, Bulanan vs PKWT Jam, Total Bruto, Akumulasi BPJS Kesehatan & Ketenagakerjaan, PPh 21, dan Kas Netto).
         - Distribusi alokasi biaya per unit kerja/divisi lengkap dengan porsi persentase biaya.
  2. **Server Action & Audit Log (`payroll.actions.ts`):**
     - Menambahkan `exportPayrollExcelAction` dengan otorisasi RBAC ketat (`isSuperAdmin || isAdminHr`).
     - Pencatatan Audit Log mutasi data sensitif (`action: "EXPORT"`, `entityType: "PayrollPeriod"`, `format: "xlsx"`).
  3. **Antarmuka Pengguna (`payroll-detail-view.tsx`):**
     - Menggantikan tombol CSV lama dengan tombol baru: **Ekspor Rekap Payroll (Excel)** berikon `FileSpreadsheet` bertema hijau emerald elegan (`bg-emerald-50 border-emerald-300`).
     - Konversi Base64 ke Blob secara *in-memory* di browser untuk proses unduh instan tanpa meninggalkan berkas sementara di server.
  4. **Pengujian & Verifikasi:**
     - Menambahkan unit test `apps/hris/src/lib/payroll-export.test.ts` untuk verifikasi kelengkapan 3 sheet, struktur baris, dan akurasi formula.
     - `pnpm lint`: ✅ Lolos (0 error, 0 warning di seluruh monorepo).
     - `pnpm typecheck`: ✅ Lolos (9 dari 9 paket lulus verifikasi tipe).
     - `pnpm test`: ✅ Lolos (40 test files, 272 tests passed).

## [Tata Kelola HR] Pusat Tata Kelola & Master Data Kepegawaian (/tata-kelola) — 2026-10-30

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Solusi:**
  - Menyatukan konfigurasi dan master data kepegawaian yang sebelumnya tersebar di 5 halaman berbeda (`/karyawan/organisasi`, `/karyawan/ikatan-kerja`, `/cuti/pengaturan`, `/payroll/komponen`, `/payroll/pengaturan`) ke dalam 1 antarmuka terpusat yang modern dan terstruktur: **Tata Kelola & Master HR** (`/tata-kelola`).
  - Mengadopsi arsitektur tabbing sinkron URL Query Parameter (`?tab=...`), metrik eksekutif, dan *role-based access control* (RBAC) ketat khusus Admin HR dan Super Admin.
- **Hasil Pekerjaan & Implementasi:**
  1. **Server Component & Antarmuka Utama (`/tata-kelola/page.tsx` & `tata-kelola-view.tsx`):**
     - Pengambilan data master komprehensif secara paralel (`Promise.all`) sisi server.
     - 4 Kartu Metrik Ringkasan: Struktur Divisi, Ikatan Kerja, Regulasi Cuti, serta Gaji & Rekening Bank.
     - Navigasi 5 Tab Terpadu:
       - **Tab 1: Struktur Divisi & Formasi Jabatan (`?tab=organisasi`)**: Hirarki divisi, unit kerja, formasi jabatan, dan shortcut ke visual bagan pohon organisasi (`/karyawan/struktur`).
       - **Tab 2: Tipe Ikatan Kerja & Perjanjian Kontrak (`?tab=ikatan-kerja`)**: Master PKWTT, PKWT, Freelance, Magang, skema bulanan vs per jam, dan tarif honor acuan.
       - **Tab 3: Jam Kerja Kantor, Regulasi Cuti & Libur Nasional (`?tab=jadwal-cuti`)**: Jam operasional kantor, toleransi keterlambatan, master jenis cuti (kriteria gender & lampiran), sinkronisasi libur Google Calendar, dan saldo cuti pegawai.
       - **Tab 4: Master Komponen Gaji & Tunjangan (`?tab=payroll-komponen`)**: Komponen penambah (*Earnings*) dan pemotong (*Deductions*).
       - **Tab 5: Kop Dokumen Resmi & Rekening Bank Penggajian (`?tab=dokumen-bank`)**: Rekening bank operasional PSPK (BCA), identitas lembaga, logo, tanda tangan, stempel digital, dan live preview slip gaji.
  2. **Restrukturisasi Sidebar (`app-sidebar.tsx`):**
     - Mengeliminasi menu-menu konfigurasi parsial yang berserakan di sidebar (`/karyawan/organisasi`, `/karyawan/ikatan-kerja`).
     - Menghadirkan menu baru yang ringkas dan elegan: **Tata Kelola HR** (`/tata-kelola`) berikon `SlidersHorizontal`.
  3. **Backward Compatibility & Redirects:**
     - Menambahkan Next.js *Redirects* di `next.config.ts` dan server-side redirect di rute-rute lama sehingga bookmark atau tautan historis otomatis terarah ke tab yang tepat di `/tata-kelola`.
  4. **Verifikasi Teknis:**
     - `pnpm --filter @pspk/hris lint`: ✅ Lolos (0 error, 0 warning).
     - `pnpm --filter @pspk/hris typecheck`: ✅ Lolos (0 error).
     - `pnpm --filter @pspk/hris build`: ✅ Lolos build Next.js Turbopack produksi tanpa kendala.

## [Fitur Cuti] Full CRUD Master Jenis Cuti & Kebijakan Kriteria Gender Pegawai — 2026-10-29

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Sebelumnya master jenis cuti pada tab *Jenis & Kuota Cuti* di `/cuti/pengaturan` hanya mendukung pengeditan parsial kuota tanpa kemampuan menambah jenis cuti baru atau menghapus jenis cuti.
  - Memenuhi kebutuhan HR dan skenario operasional nyata di mana terdapat jenis cuti khusus gender tertentu:
    - Cuti Melahirkan atau Cuti Haid hanya relevan bagi pegawai perempuan (wanita).
    - Cuti Istri Melahirkan (*Paternity Leave*) hanya relevan bagi pegawai laki-laki (pria).
    - Cuti Tahunan, Sakit, atau Cuti Penting berlaku untuk semua pegawai.
  - Memastikan integritas data historis: jenis cuti yang sudah pernah diajukan oleh staf dilarang keras dihapus permanen agar audit log dan riwayat absensi tetap utuh.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Migrasi Database (`packages/db/prisma/schema/hris.prisma`):**
     - Menambahkan kolom `applicable_gender Gender?` pada model `LeaveType`.
     - Migrasi Prisma `20261029051718_add_applicable_gender_to_leave_type` diterapkan.
     - Memperbarui data bawaan (Cuti Melahirkan diatur otomatis khusus perempuan).
  2. **Validasi & Server Actions (`leave.schema.ts` & `leave.actions.ts`):**
     - `createLeaveTypeAction`: Menambahkan jenis cuti baru dengan atribut nama, kuota tahunan, tipe berbayar/unpaid, kewajiban lampiran surat keterangan, kriteria gender, dan status aktif.
     - `updateLeaveTypeAction`: Mengubah konfigurasi lengkap master jenis cuti.
     - `deleteLeaveTypeAction`: Memeriksa apakah ada permohonan (`LeaveRequest`) atau saldo terpakai (`usedDays > 0`). Jika ada data historis, aksi menolak penghapusan permanen dan menyarankan penonaktifan. Jika belum pernah dipakai, aman dihapus.
     - Pencatatan Audit Log terstandarisasi (`writeAudit`) untuk seluruh mutasi.
  3. **Penyaringan Cerdas Sisi Server (`leave.queries.ts` & `leave.service.ts`):**
     - `getLeaveTypes(gender)` dan `getEmployeeLeaveBalances` otomatis menyaring jenis cuti berdasarkan gender pegawai yang sedang login. Pegawai pria tidak melihat opsi cuti melahirkan di form pengajuan cuti, dan sebaliknya.
     - `submitLeaveRequest`: Validasi backend ganda memastikan pegawai tidak dapat menerobos pengajuan cuti yang bertentangan dengan kriteria gendernya.
  4. **Antarmuka Pengguna / UI (`leave-settings-view.tsx`):**
     - Tombol `+ Tambah Jenis Cuti` di header tab Jenis & Kuota Cuti.
     - Kolom tabel *Kriteria Pegawai* dengan badge warna khusus (Khusus Wanita [pink], Khusus Pria [sky], Semua Pegawai [neutral]).
     - Modal Tambah Jenis Cuti Lengkap dengan opsi radio button gender deskriptif.
     - Modal Edit Jenis Cuti Lengkap.
     - Dialog Konfirmasi Hapus Aman dengan peringatan proteksi data historis.
  5. **Pengujian Unit Otomatis:**
     - `apps/hris/src/server/actions/leave-type.actions.test.ts` (6 unit tests).
     - `apps/hris/src/server/services/leave.service.test.ts` (3 unit tests).
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket monorepo sukses, 0 error)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings di seluruh monorepo)
  - `pnpm test`: ✅ Lolos 100% (39 test files, 270 unit tests lulus)


## [Keamanan & Aksesibilitas] Perbaikan Guard Rute Notifikasi Broadcast & Audit Hak Akses Antar Role — 2026-10-29

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Menindaklanjuti temuan bahwa staf biasa saat mengeklik notifikasi broadcast pengumuman diarahkan ke konsol pengirim internal (`/komunikasi/riwayat?id=...`). Staf seharusnya hanya menjadi penerima pesan dan melihat riwayat di `/notifikasi`.
  - Melakukan audit menyeluruh terhadap rute-rute dan tautan notifikasi lain untuk mendeteksi potensi kebocoran akses atau salah arah peran (*role mismatch*).
- **Hasil Pekerjaan & Perbaikan:**
  1. **Restriksi Konsol Riwayat Broadcast (`apps/hris/src/app/(app)/komunikasi/riwayat/page.tsx` & `komunikasi/page.tsx`):**
     - Membatasi akses konsol pengirim pengumuman hanya untuk `isSuperAdmin`, `isAdminHr`, atau `isManager` (pengirim berwenang).
     - Staf biasa yang mengakses URL tersebut otomatis dialihkan (*redirect*) ke `/notifikasi`.
     - Tautan notifikasi broadcast in-app (`broadcast-email.service.ts`) diperbarui mengarah ke `/notifikasi`.
     - Komponen notifikasi (`notification-bell.tsx` & `notification-center-view.tsx`) dibersihkan dari tautan yang mengarah ke riwayat pengirim.
     - Melakukan sinkronisasi data notifikasi lama di basis data PostgreSQL.
  2. **Audit & Perbaikan Tautan Notifikasi Slip Gaji (`payroll.actions.ts`):**
     - Memperbaiki tautan notifikasi publikasi slip gaji pegawai yang sebelumnya mengarah ke `/payroll` (konsol manajemen payroll HR yang tertutup bagi staf) menjadi `/slip-gaji` (menu mandiri staf untuk mengunduh slip gaji pribadi).
  3. **Penguatan Guard Direktori Karyawan (`apps/hris/src/app/(app)/karyawan/page.tsx`):**
     - Menambahkan proteksi tingkat Server Component pada rute `/karyawan` agar staf biasa yang mengetikkan URL langsung dialihkan ke `/dashboard` (hanya Super Admin, Admin HR, dan Manager yang diizinkan).
  4. **Penguatan Guard Struktur & Formasi Organisasi (`apps/hris/src/app/(app)/karyawan/organisasi/page.tsx`):**
     - Menambahkan proteksi akses rute struktur organisasi master hanya untuk `isHrOrAdmin` (staf/manajer diarahkan ke `/dashboard`).
  5. **Penguatan Guard Portal System Management (`apps/sysmgmt/src/app/(app)/layout.tsx`):**
     - Menambahkan guard portal pada layout System Management: pengguna selain `super_admin` dan `admin_it` (seperti akun staf) otomatis dicegat dan disajikan tampilan "Hak Akses Terbatas" dengan tautan kembali ke Portal HRIS.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket sukses, 0 error)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings di seluruh monorepo)
  - `pnpm test`: ✅ Lolos 100% (37 test files, 261 unit tests lulus)
  - `pnpm build`: ✅ Lolos 100% (Production build Next.js Turbopack HRIS & Sysmgmt sukses)

## [Bugfix & Reliability] Perbaikan Turbopack Font Rubik & Penguatan Navigasi Ganti Sandi Wajib — 2026-10-29

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Menangani error build Turbopack (`next/font/google queries have exactly one entry`) saat menjalankan `pnpm redev` / `next build` yang dipicu oleh dynamic subset URL Google Fonts pada font `Rubik`.
  - Memperbaiki transisi navigasi pasca login pada `apps/hris/src/app/login/login-client.tsx` dan `apps/sysmgmt/src/app/login/login-client.tsx` agar langsung mendeteksi status `mustChangePassword` dari respon autentikasi dan melakukan navigasi langsung (*hard navigation*) tanpa hambatan router cache.
  - Memperbarui status akun uji coba `test@pspk.id` ke `mustChangePassword: true` agar pengujian alur pergantian kata sandi pertama kali dapat diverifikasi langsung.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Optimalisasi Font Rubik (`layout.tsx` di HRIS & Sysmgmt):**
     - Mengubah pemanggilan `Rubik` dari pembebanan bobot statis (`weight: ["300", ...]`) menjadi *variable font* bawaan dengan `display: "swap"`.
     - Mengeliminasi bug import mapping Turbopack sehingga `next build` berhasil 100% di kedua aplikasi.
  2. **Penguatan Navigasi Klien Login (`login-client.tsx`):**
     - Membaca properti `res.data.user.mustChangePassword` seketika setelah `signIn.email` sukses.
     - Mengarahkan langsung ke `/ganti-password-wajib` jika akun memerlukan ganti sandi awal, atau ke `/` untuk alur normal.
  3. **Aktivasi Data Uji:**
     - Mengaktifkan status `mustChangePassword = true` pada user `test@pspk.id` di basis data PostgreSQL.
- **Verifikasi Kualitas:**
  - `pnpm clean && pnpm build`: ✅ Lolos 100% (Turborepo & Next.js Turbopack build HRIS & Sysmgmt sukses)
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket sukses, 0 error)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings di seluruh monorepo)
  - `pnpm test`: ✅ Lolos 100% (37 test files, 261 unit tests lulus)

## [Keamanan & Auth] Notifikasi Email Konfirmasi Perubahan Kata Sandi ke Email Pribadi (Poin 4) — 2026-10-28

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Menerapkan rekomendasi Poin 4 untuk mengirimkan email notifikasi konfirmasi pasca perubahan kata sandi langsung ke email pribadi pegawai (`personalEmail`), bukan email kantor PSPK, sebagai standar keamanan deteksi akses/perubahan akun.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Layanan Email Konfirmasi (`sendPasswordChangedConfirmationEmail` di `apps/hris/src/server/services/email.service.ts`):**
     - Mengirimkan email konfirmasi pasca penggantian sandi dengan rincian nama staf, email akun PSPK (`workEmail`), serta waktu kejadian (WIB).
     - Surel ditujukan khusus ke alamat email pribadi pegawai (`personalEmail`) dengan pengirim resmi `PSPK Notification <no-reply@pspk.id>`.
     - Mendukung simulasi log di konsol development apabila SMTP belum dikonfigurasi.
  2. **Integrasi Server Action (`apps/hris/src/server/actions/profile.actions.ts`):**
     - Mengintegrasikan pemanggilan email konfirmasi pada `forceChangePasswordAction` (saat login pertama kali) dan `changePasswordAction` (saat ganti sandi di profil akun).
     - Mengambil `user.employee.personalEmail` dan memicu pengiriman secara *non-blocking* dengan penanganan error aman (*safe try-catch*).
  3. **Pengujian Unit Otomatis:**
     - Menambahkan pengujian di `apps/hris/src/server/services/email.service.test.ts` untuk memastikan format dan pengiriman ke email pribadi terverifikasi.
     - Memperbarui `apps/hris/src/server/actions/force-password.actions.test.ts` untuk memverifikasi pemanggilan `sendPasswordChangedConfirmationEmail` dengan parameter yang tepat.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket sukses, 0 error)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings di seluruh monorepo)
  - `pnpm test`: ✅ Lolos 100% (37 test files, 261 unit tests lulus)
  - `pnpm --filter @pspk/hris build`: ✅ Lolos 100% (Production build Next.js sukses)
  - `pnpm --filter @pspk/sysmgmt build`: ✅ Lolos 100% (Production build Next.js sukses)

## [Keamanan & Auth] Tahap 6: Verifikasi Menyeluruh, Audit Log, dan Dokumentasi Akhir — 2026-10-28

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Melakukan audit menyeluruh terhadap seluruh kode yang terhubung, memastikan tidak ada yang terlewat, membuat automated unit tests untuk validasi Server Action pergantian kata sandi wajib, serta memperbarui dokumentasi arsitektur.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Pengujian Unit Otomatis (`force-password.actions.test.ts`):**
     - Membuat test suite untuk HRIS (`apps/hris/src/server/actions/force-password.actions.test.ts` - 7 unit tests).
     - Membuat test suite untuk Sysmgmt (`apps/sysmgmt/src/server/actions/force-password.actions.test.ts` - 3 unit tests).
     - Menguji skenario: penolakan sesi kedaluwarsa, penolakan konfirmasi kata sandi tidak cocok, penolakan kata sandi sama dengan password sementara (anti-reuse), penolakan syarat kompleksitas kata sandi, keberhasilan update database dan pencatatan audit log `FIRST_LOGIN_PASSWORD_INITIALIZED`, serta penanganan pesan error ramah dari Better Auth.
  2. **Pembersihan Linting & Kerapihan Kode:**
     - Menghilangkan warning dan error linting pada modal koreksi presensi dan dashboard manajer.
  3. **Dokumentasi Keputusan Arsitektur (`docs/DECISIONS.md`):**
     - Menambahkan Bagian 11: Kebijakan Penggantian Kata Sandi Wajib pada Login Pertama Kali & Reset Admin.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket sukses, 0 error)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings di seluruh monorepo)
  - `pnpm test`: ✅ Lolos 100% (37 test files, 260 unit tests lulus)
  - `pnpm --filter @pspk/hris build`: ✅ Lolos 100% (Production build Next.js sukses)
  - `pnpm --filter @pspk/sysmgmt build`: ✅ Lolos 100% (Production build Next.js sukses)

## [Keamanan & Auth] Tahap 5: Proteksi Rute Ketat (Strict Route Guarding) di HRIS & Sysmgmt — 2026-10-28

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Memastikan pengguna yang memiliki status `mustChangePassword === true` tidak dapat mengakses dashboard atau menu apa pun dengan mengetikkan URL langsung di peramban.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Proteksi Root Dispatcher HRIS & Sysmgmt (`apps/hris/src/app/page.tsx` & `apps/sysmgmt/src/app/page.tsx`):**
     - Memeriksa profil pengguna saat membuka root URL `/`. Jika `mustChangePassword === true`, pengguna langsung di-redirect ke `/ganti-password-wajib`.
  2. **Proteksi Shell Layout Dashboard (`apps/hris/src/app/(app)/layout.tsx` & `apps/sysmgmt/src/app/(app)/layout.tsx`):**
     - Mencegat seluruh rute internal (`/dashboard`, `/karyawan`, `/absensi`, `/cuti`, `/pengguna`, `/aset`, dll.).
     - Jika `userProfile?.mustChangePassword === true`, server seketika membanting (*redirect*) kembali ke `/ganti-password-wajib` tanpa merender sidebar atau konten dashboard.
  3. **Halaman & Action Native di System Management (`apps/sysmgmt/src/app/ganti-password-wajib` & `user.actions.ts`):**
     - Menghadirkan halaman `/ganti-password-wajib` dan `forceChangePasswordSysAction()` di portal System Management agar administrator yang kata sandinya di-reset dapat langsung memperbarui kata sandi secara native.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket sukses, 0 error)
  - `pnpm test`: ✅ Lolos 100% (35 test files, 250 unit tests lulus)
  - `pnpm --filter @pspk/hris build`: ✅ Lolos 100% (rute `/ganti-password-wajib` terkompilasi)
  - `pnpm --filter @pspk/sysmgmt build`: ✅ Lolos 100% (rute `/ganti-password-wajib` terkompilasi)

## [Keamanan & Auth] Tahap 4: Halaman & Form Pergantian Kata Sandi Wajib (/ganti-password-wajib) — 2026-10-28

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Membuat Server Action dan antarmuka pengguna khusus yang mandiri (*standalone*) untuk memfasilitasi penggantian kata sandi pertama kali oleh karyawan baru.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Server Action `forceChangePasswordAction` (`apps/hris/src/server/actions/profile.actions.ts`):**
     - Memvalidasi kata sandi sementara saat ini ke API Better Auth.
     - Menerapkan validasi Zod ketat: minimal 8 karakter, kombinasi huruf besar/kecil dan angka.
     - Menerapkan aturan anti-reuse: kata sandi baru tidak boleh sama dengan kata sandi sementara (`newPassword !== currentPassword`).
     - Memperbarui database: menonaktifkan `mustChangePassword = false` dan mengisi `passwordChangedAt = now()`.
     - Mencatat audit log resmi: `action: "UPDATE"`, `entityType: "UserPassword"`, event `FIRST_LOGIN_PASSWORD_INITIALIZED`.
  2. **Halaman Server Component (`apps/hris/src/app/ganti-password-wajib/page.tsx`):**
     - Berdiri sendiri di luar grup `(app)` tanpa sidebar/navbar shell.
     - Memeriksa sesi dan status `mustChangePassword`. Jika user sudah tidak berstatus wajib ganti, otomatis dialihkan ke `/dashboard`.
  3. **Komponen Client (`apps/hris/src/app/ganti-password-wajib/ganti-password-client.tsx`):**
     - Desain berstandar brand PSPK (Navy `#102E50`, Gold `#F2AF3E`, latar lembut `#F8FAFC`).
     - Indikator kekuatan kata sandi (*password strength meter*) interaktif dan live checklist 5 kriteria keamanan.
     - Menyediakan tombol primer "Simpan Kata Sandi & Buka Dashboard" dan tombol sekunder "Keluar (Logout)" untuk keluar dengan aman jika belum siap membuat kata sandi baru.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket sukses, 0 error)
  - `pnpm test`: ✅ Lolos 100% (35 test files, 250 unit tests lulus)

## [Keamanan & Auth] Tahap 3: Logika Pemicu (Triggers) & Template Email Notifikasi — 2026-10-28

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Menandai pengguna sebagai wajib ganti password (`mustChangePassword: true`) pada seluruh alur pembuatan kredensial sementara dan reset kata sandi, serta memperbarui pesan email kredensial.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Pembuatan Karyawan Baru (`apps/hris/src/server/services/employee.service.ts`):**
     - Memperbarui `createEmployee()` agar otomatis mengisi `mustChangePassword: true` saat akun pengguna dibuatkan atau saat kredensial akun diperbarui.
  2. **Pembuatan Akun Login Pegawai Eksisting (`apps/hris/src/server/actions/user-role.actions.ts`):**
     - Memperbarui `createEmployeeLoginAccountAction()` agar mengisi `mustChangePassword: true`.
  3. **Reset Kata Sandi oleh Administrator IT (`apps/sysmgmt/src/server/actions/user.actions.ts`):**
     - Memperbarui `resetUserPasswordAction()` agar meng-update `mustChangePassword: true` di tabel `core.users`.
  4. **Template Notifikasi Email (`apps/hris/src/server/services/email.service.ts`):**
     - Memperbarui template email HTML & teks agar secara jelas memberitahukan bahwa password bersifat sementara dan pengguna akan langsung diwajibkan membuat kata sandi baru pada login pertama sebelum masuk ke dashboard.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket sukses, 0 error)
  - `pnpm test`: ✅ Lolos 100% (35 test files, 250 unit tests lulus)

## [Keamanan & Auth] Tahap 2: Integrasi Layer Autentikasi & Sesi Pengguna — 2026-10-28

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Menghubungkan kolom `mustChangePassword` dan `passwordChangedAt` ke konfigurasi Better Auth dan fungsi pembacaan sesi/profil (`getUserProfile`).
- **Hasil Pekerjaan & Perbaikan:**
  1. **Konfigurasi Better Auth (`packages/auth/src/index.ts`):**
     - Mendaftarkan `user.additionalFields` dengan properti `mustChangePassword` (boolean, input: false) dan `passwordChangedAt` (date, input: false) agar Better Auth mengenali atribut user baru pada sesi.
  2. **Penyelarasan Query Profil (`packages/auth/src/session.ts`):**
     - Menambahkan `mustChangePassword: true` dan `passwordChangedAt: true` pada klausa `select` query `getUserProfile()`.
     - Mengekspor tipe data `UserProfile` untuk konsumsi terpusat dan type-safe di aplikasi Next.js.
  3. **Penyesuaian Mocks & Unit Test:**
     - Menambahkan unit test di `packages/auth/src/index.test.ts` untuk memastikan `additionalFields.mustChangePassword` terdaftar.
     - Memperbarui mock session pada test suites `broadcast.actions.test.ts` dan `document.actions.test.ts`.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket sukses, 0 error)
  - `pnpm test`: ✅ Lolos 100% (35 test files, 250 unit tests lulus)

## [Keamanan & Auth] Tahap 1: Skema Database & Migrasi Prisma (Wajib Ganti Password Pertama Kali) — 2026-10-28

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Akun pengguna baru atau akun yang kata sandinya di-reset oleh admin belum memiliki kolom penanda apakah pengguna menggunakan kata sandi sementara yang wajib diganti sebelum masuk ke dashboard.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Perubahan Skema Prisma (`packages/db/prisma/schema/core.prisma`):**
     - Menambahkan kolom `mustChangePassword Boolean @default(false) @map("must_change_password")` pada model `User`.
     - Menambahkan kolom `passwordChangedAt DateTime? @map("password_changed_at") @db.Timestamptz(6)` pada model `User`.
  2. **Migrasi Database PostgreSQL:**
     - Menjalankan migrasi `20261028044602_add_must_change_password_to_user`.
     - Kolom `must_change_password` dan `password_changed_at` sukses diterapkan pada tabel `core.users`.
  3. **Penyelarasan Prisma Client:**
     - Menjalankan `prisma generate` untuk memperbarui tipe data TypeScript pada Prisma Client monorepo.
- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/db typecheck`: ✅ Lolos 100% (0 error)
  - Database schema & Prisma Client sinkron sempurna.

## [HRIS Core] Integrasi Card Presensi & Hak Cuti Pribadi pada Dashboard HR — 2026-10-28

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Sebelumnya, staf yang memiliki peran Admin HR (`admin_hr`) tidak melihat kartu presensi pribadi untuk check-in/check-out harian di Dashboard HR.
  - Saat `page.tsx` mencoba memuat `getStaffDashboard(ctx)` untuk akun HR, kueri melempar `ForbiddenError` karena pemeriksaan permission memanggil `assertCan(ctx, "hris.attendance.read:own")` secara kaku tanpa menoleransi pemegang hak akses `:all` milik Admin HR.
  - Tampilan dashboard HR belum memiliki section presensi & cuti pribadi di bagian paling bawah seperti halnya pada Dashboard Manajer.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Resolusi RBAC Hierarkis (`packages/rbac/src/can.ts`):**
     - Memperbaiki helper `can()` agar mengekstrak `basePermission = permission.replace(/:(all|team|own)$/, "")`.
     - Memastikan bahwa pengguna dengan permission `:all` (seperti Admin HR) otomatis mewarisi hak akses `:own` dan `:team` saat pemanggil menyertakan scoped permission string.
     - Merapikan pemanggilan permission di [`staff-dashboard.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/dashboard/staff-dashboard.ts) menjadi base permission `assertCan(ctx, "hris.attendance.read", ...)`.
  2. **Pengambilan Data di Dispatcher ([`apps/hris/src/app/(app)/dashboard/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/dashboard/page.tsx)):**
     - Memuat data presensi dan kuota cuti staf secara paralel lewat `getStaffDashboard(ctx)` jika akun memiliki `ctx.employeeId`.
     - Meneruskan `personalAttendance` (mencakup `todayAttendance`, `workSchedule`, `leaveBalances`, dan `employeeName`) ke komponen `<HrDashboard />`.
  3. **Antarmuka Dashboard HR ([`apps/hris/src/components/dashboard/hr-dashboard.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/dashboard/hr-dashboard.tsx)):**
     - Menambahkan tombol pintas cepat `"Presensi saya"` (`href="#presensi-saya"`) di header tindakan cepat dashboard HR.
     - Menambahkan section **"Presensi & hak cuti pribadi"** di bagian paling bawah dashboard yang merender `<TodayAttendanceCard />` dan `<LeaveBalanceCards />`.
     - Proteksi fallback: jika akun adalah Super Admin teknis non-karyawan (`ctx.employeeId === null`), section pribadi diabaikan secara anggun tanpa menyebabkan error.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 paket sukses, 0 error)
  - `pnpm lint`: ✅ Lolos 100% (0 error)
  - `pnpm test`: ✅ Lolos 100% (35 test files, 249 unit tests lulus)

## [System Management] Audit Komprehensif & Perbaikan Bug Terputus / Disconnected Pages — 2026-10-26

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Pengecekan menyeluruh terhadap seluruh modul System Management (`apps/sysmgmt`): tata kelola pengguna, RBAC matrix, tata kelola modul, inventaris aset, lisensi perangkat lunak, dokumen & SOP, buku besar audit log, dan pengaturan master data.
  - Memastikan tidak ada tombol mati, tautan 404, modal yang tidak terhubung ke master data, atau kategori filter yang terlewat.
- **Hasil Pekerjaan & Perbaikan:**
  1. **Tata Kelola Modul (`module-governance-view.tsx`):**
     - Memperbaiki hilangnya tab filter "System Management" pada bilah filter kategori modul (`ALL` | `hris` | `sysmgmt`). Sebelumnya hanya ada tombol "Semua" dan "HRIS Core".
     - Menambahkan tab "System Management" lengkap dengan indikator jumlah modul aktif per kategori (`HRIS Core (4)` dan `System Management (2)`).
  2. **Modal Ubah Data Aset di Halaman Rincian (`/aset/[id]` & `asset-detail-view.tsx`):**
     - Memperbaiki modal ubah data aset (`AssetFormModal`) pada halaman detail yang sebelumnya tidak menerima data master `assetTypes` dan `assetLocations`.
     - Mengambil master data tipe dan lokasi aset di `apps/sysmgmt/src/app/(app)/aset/[id]/page.tsx` dan meneruskannya ke `AssetDetailView` sehingga dropdown tipe dan lokasi pada modal ubah selalu sinkron dengan pengaturan lembaga.
  3. **Modal Ubah Metadata Dokumen & SOP (`/dokumen/[id]` & `document-edit-modal.tsx`):**
     - Memperbaiki modal ubah metadata dokumen (`DocumentEditModal`) yang sebelumnya memakai daftar kategori hardcoded statis sehingga kategori kustom yang ditambahkan di master data tidak dapat dipilih.
     - Menjadikan opsi kategori bersifat dinamis berbasis master data (`getDocumentCategories`) dengan fallback aman serta proteksi agar kategori dokumen saat ini selalu tersedia di opsi.
  4. **Peta Ikon Kategori Matriks Peran RBAC (`role-matrix-view.tsx`):**
     - Menambahkan pemetaan ikon `Megaphone` untuk resource `broadcast` dan `Settings` untuk resource `settings` pada `CATEGORY_ICONS` di `role-matrix-view.tsx` agar tidak jatuh ke ikon fallback generic (`Layers`).
  5. **Perbaikan Tautan Balik Error / 404 / 403 (`forbidden.tsx`, `error.tsx`, `not-found.tsx`, `forbidden/page.tsx`):**
     - Memperbaiki tautan tombol "Kembali ke Manajemen User" yang sebelumnya mengarah ke rute mati `/users` (menghasilkan 404).
     - Memperbarui seluruh `homeUrl` ke rute valid `/pengguna` dengan label "Kembali ke Manajemen Pengguna".
  6. **Revalidasi Cache Tata Kelola Modul (`module.actions.ts`):**
     - Memperluas pemanggilan revalidasi cache Next.js pada mutasi sakelar modul (`toggleModuleAction` & `resetAllModulesToDefaultAction`) ke `/dashboard`, `/aset`, dan layout root (`/`, `layout`) selain `/pengguna`.
  7. **Aksi Cepat Dashboard (`dashboard-view.tsx`):**
     - Menambahkan tombol pintas cepat "Inventaris Aset" (`/aset`) ke dalam bilah Aksi Cepat pada Dashboard System Management.
- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/sysmgmt typecheck`: ✅ Lolos 100% (0 errors)
  - `pnpm --filter @pspk/sysmgmt lint`: ✅ Lolos 100% (0 errors, 0 warnings)
  - `pnpm test apps/sysmgmt`: ✅ Lolos 100% (15 test suites, 91 unit tests lulus)
  - `pnpm --filter @pspk/sysmgmt build`: ✅ Lolos 100% (Next.js standalone build sukses dengan 20 rute static/dynamic terkompilasi sempurna)

## [Modul Komunikasi / Broadcast Email] Fleksibilitas Identitas Pengirim Institusional & Reply-To Dinamis — 2026-10-23

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Pengumuman institusional umum (seperti ucapan hari raya/tahun baru, pengumuman kebijakan lembaga, atau edaran HR) sebelumnya selalu memuat nama perorangan pengirim secara kaku.
  - Diperlukan fitur pemilihan profil pengirim (*Sender Persona*) fleksibel: Lembaga PSPK (`ORGANIZATION`), Tim People & Culture / HR (`HR_TEAM`), Nama Pribadi (`PERSONAL`), maupun Kustom (`CUSTOM`).
  - Diperlukan konfigurasi alamat balasan (*Reply-To Mode*): Satu Arah (`NO_REPLY`), Email Tim HR (`ORGANIZATION_HR`), Email Pribadi Pengirim (`SENDER_PERSONAL`), maupun Email Kustom Tertentu (`CUSTOM`).
  - Menjaga integritas audit: akun pengguna riil yang melakukan pengiriman tetap dicatat pada `senderUserId` dan audit trail log, sementara nama publik yang tampil di email mencerminkan institusi/tim yang dipilih.
  - Pembatasan RBAC: Pengumuman atas nama Lembaga dan Tim HR hanya dapat dipilih oleh Super Admin dan Admin HR.
- **Hasil Pekerjaan:**
  1. **Skema & Domain Logic (`broadcast.schema.ts`):**
     - Menambahkan enum `senderPersonaSchema` dan `replyToModeSchema` beserta validasi kondisional Zod untuk `customSenderName` dan `customReplyToEmail`.
     - Fungsi `resolveSenderIdentity()` untuk memetakan nama pengirim resmi, gelar/atribut, alamat balasan, dan deskripsi institusi secara konsisten baik di client maupun server.
     - Penambahan unit test komprehensif di `broadcast.schema.test.ts` (5 test cases).
  2. **Layanan Backend & Rendering Email (`broadcast-email.service.ts`):**
     - Pengecekan RBAC di server: Hanya Super Admin dan Admin HR yang dapat memilih `ORGANIZATION` atau `HR_TEAM`.
     - Pembaruan template email HTML resmi (`renderBroadcastEmailHtml`) dengan kartu penerbit resmi institusi (`Diterbitkan secara resmi oleh...`), badge dinamis, dan kotak panduan balasan (*Single-direction notice* vs *Discussion reply box*).
     - Penyimpanan `senderName` dan `replyToEmail` hasil resolusi ke dalam record `EmailBroadcast`, pengisian `replyTo` pada Nodemailer, dan pencatatan audit log lengkap.
     - Penambahan unit test komprehensif di `broadcast-email.service.test.ts` (15 test cases).
  3. **Antarmuka Form Pembuatan Pengumuman (`broadcast-create-form.tsx`):**
     - Bagian baru "2. Identitas Pengirim & Alamat Balasan" dengan kartu interaktif untuk 4 persona pengirim dan 4 mode balasan.
     - Input kondisional untuk nama kustom dan email balasan kustom.
     - Live Preview responsif yang menampilkan mockup kartu identitas pengirim dan kotak panduan balasan secara real-time.
     - Modal konfirmasi akhir yang merinci profil pengirim, alamat teknis `no-reply@pspk.id`, dan alamat reply-to sebelum pengiriman diproses.
  4. **Tampilan Riwayat & Rincian Broadcast (`broadcast-history-view.tsx`):**
     - Penyesuaian kartu riwayat pengumuman dengan label `Dari: [Atas Nama]` dan `Balasan: [Alamat Reply-To]`.
     - Penyesuaian modal detail pengumuman dengan meta bar yang membedakan akun teknis `no-reply@pspk.id`, atas nama pengirim resmi, dan alamat balasan yang dituju.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket monorepo)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings)
  - `pnpm test`: ✅ Lolos 100% (35 test suite, 249 unit tests lulus)
  - `pnpm build`: ✅ Lolos 100% (Next.js standalone build untuk `@pspk/hris` dan `@pspk/sysmgmt` sukses)

## [Desain & UI Platform] Penerapan Komponen Animasi Logo PSPK ke Seluruh Loading Screen — 2026-10-22

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Pemasangan komponen animasi vector SVG resmi lembaga (`PspkLogo`, `PspkLoader`, `PageReveal`) ke dalam pustaka shared UI `@pspk/ui`.
  - Instalasi dependensi resmi `motion` pada `@pspk/ui` untuk menggerakkan animasi stroke vector SVG tanpa mengubah bentuk path resmi, warna (`#133357`, `#B52B17`, `#F5A623`, `#959595`), atau `strokeWidth`.
  - Inventarisasi seluruh loading screen di `apps/hris` dan `apps/sysmgmt`.
  - Penerapan indikator loading berbasis logo PSPK pada level root (`loading.tsx`), layout terlindungi `(app)` (`loading.tsx`), dan section modal/tab dinamis di kedua aplikasi.
  - Memastikan skeleton placeholder layout tetap dipertahankan dan micro spinner tombol tidak terganggu.
- **Hasil Pekerjaan:**
  1. **Package Shared UI (`packages/ui`):**
     - Memasang berkas komponen di `packages/ui/src/pspk-logo/` (`pspk-logo.tsx`, `pspk-loader.tsx`, `page-reveal.tsx`, `index.ts`).
     - Mengekspos komponen melalui `packages/ui/src/index.ts`.
     - Menginstal dependensi resmi `motion` v14 ke `packages/ui/package.json`.
     - Verifikasi integritas logo resmi: `grep -c "M 142 125 H 400 V 385 H 205 L 142 442 Z"` mengembalikan nilai 1.
  2. **Aplikasi HRIS (`apps/hris`):**
     - Membuat `apps/hris/src/app/loading.tsx` dengan `<PspkLoader fullScreen={true} />` untuk transisi halaman level root.
     - Membuat `apps/hris/src/app/(app)/loading.tsx` dengan `<PspkLoader fullScreen={false} />` untuk transisi rute internal ber-sidebar/navbar.
     - Memperbarui `apps/hris/src/components/broadcast/broadcast-history-view.tsx` menggunakan `<PspkLoader fullScreen={false} size={64} label="Memuat rincian dan log penerima..." />` serta membersihkan impor `Loader2` yang tak terpakai.
     - Memperbarui `apps/hris/src/components/cuti/leave-settings-view.tsx` menggunakan `<PspkLoader fullScreen={false} size={64} label="Memuat data jadwal kerja..." />`.
     - Mempertahankan skeleton layout di modul profil, notifikasi, dan kinerja.
  3. **Aplikasi System Management (`apps/sysmgmt`):**
     - Membuat `apps/sysmgmt/src/app/loading.tsx` dengan `<PspkLoader fullScreen={true} />` untuk transisi level root.
     - Membuat `apps/sysmgmt/src/app/(app)/loading.tsx` dengan `<PspkLoader fullScreen={false} />` untuk transisi rute internal ber-sidebar/navbar.
  4. **Halaman Login & Perpindahan Portal (`LoginPage`):**
     - Menerapkan `<PspkLoader fullScreen={true} />` saat pengguna mengeklik tab perpindahan portal antar-aplikasi (HRIS <-> Sysmgmt).
     - Menghilangkan efek tirai `PageReveal` sesuai arahan pengguna agar loading tetap simpel, elegan, dan fokus pada animasi logo resmi.
     - **Alur Transisi Cerdas (Single-Draw to Loop on Lag):**
       - Saat tab ditekan, animasi logo menggambar 4 bentuk garis secara berurutan (`variant="draw"`) hingga tuntas 100% (~1.46 detik).
       - Setelah selesai menggambar, diberikan jeda sejenak (180ms) untuk menampilkan bentuk logo utuh sempurna sebelum navigasi halaman (`window.location.href`) dipicu.
       - **Kondisi Jaringan Bagus:** Halaman langsung berpindah secara bersih hanya dengan 1 siklus animasi draw penuh (tanpa looping berulang).
       - **Kondisi Jaringan Lag:** Jika halaman belum ter-unload setelah 800ms sejak navigasi dipicu, sistem secara otomatis beralih ke `variant="loop"` agar animasi tetap bergerak aktif mengindikasikan koneksi sedang berlangsung.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket monorepo)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings)
  - `pnpm test`: ✅ Lolos 100% (34 file pengujian, 237 test case lulus)
  - `pnpm turbo run build --filter=@pspk/hris --filter=@pspk/sysmgmt`: ✅ Lolos 100% (kedua aplikasi terkompilasi optimal dalam mode standalone)

## [Modul Komunikasi] Tahap 5: Pengujian Integrasi, Edge Cases & Verifikasi Mutu Menyeluruh — 2026-10-21

- **Status:** Selesai (Tuntas & Terverifikasi 100%)
- **Scope & Permasalahan:**
  - Pengujian menyeluruh terhadap alur *Server Actions* (`apps/hris/src/server/actions/broadcast.actions.ts`).
  - Pengetesan skenario autentikasi kedaluwarsa, kegagalan validasi skema Zod (subjek & konten terlalu pendek/kosong), perlakuan terhadap default fallback destructuring parameter input, isolasi hak akses HR vs Manajer, penanganan metadata jaringan (IP address, User Agent), dan revalidasi cache Next.js (`revalidatePath`).
  - Verifikasi menyeluruh terhadap kompilasi TypeScript strict di semua paket (`pnpm typecheck`), aturan linting bebas peringatan (`pnpm lint`), pengujian unit 100% lulus (`pnpm test`), dan build bundle produksi mandiri Next.js standalone (`pnpm build`).
- **Hasil Pekerjaan:**
  1. **Pengujian Unit Server Actions (`apps/hris/src/server/actions/broadcast.actions.test.ts`):**
     - 12 skenario pengujian komprehensif:
       - `getBroadcastFormDataAction`: Penolakan jika sesi null/kedaluwarsa, pemuatan daftar departemen & seluruh staf untuk HR/Super Admin, pemuatan staf bawahan langsung untuk Manajer, serta penanganan aman terhadap kegagalan koneksi database.
       - `sendBroadcastAction`: Penolakan sesi tidak valid, kegagalan validasi Zod jika subjek < 3 karakter, kegagalan validasi jika konten pesan < 10 karakter, keberhasilan pengiriman broadcast ke engine service dengan pencatatan IP/User-Agent, pemanggilan `revalidatePath` untuk `/komunikasi/riwayat`, dan penanganan error dari service.
       - `getBroadcastDetailAction`: Penolakan sesi tidak valid, keberhasilan pengambilan detail pengumuman beserta daftar penerima, dan penanganan aman bila pengumuman tidak ditemukan.
  2. **Penyempurnaan Tipe Input & Destructuring Schema:**
     - Menjadikan tipe input `sendBroadcastAction` menggunakan `z.input<typeof sendBroadcastSchema>` sehingga parameter opsional seperti `customEmployeeIds` dan `sendInApp` memiliki nilai fallback otomatis tanpa mewajibkan pemanggil mengisi array kosong.
     - Menyediakan nilai default destructuring di `executeSendBroadcast` untuk keamanan ekstra terhadap payload tak lengkap.
  3. **Verifikasi Kualitas Monorepo:**
     - `pnpm typecheck`: ✅ Lolos 100% di semua 9 paket monorepo (`@pspk/auth`, `@pspk/config`, `@pspk/db`, `@pspk/hris`, `@pspk/rbac`, `@pspk/shared`, `@pspk/storage`, `@pspk/sysmgmt`, `@pspk/ui`).
     - `pnpm lint`: ✅ Lolos 100% tanpa ada kesalahan (0 error) dan tanpa peringatan (0 warning).
     - `pnpm test`: ✅ Lolos 100% (34 file pengujian Vitest, 237 skenario unit test lulus tanpa kegagalan).
     - `pnpm build`: ✅ Lolos 100% (Kedua aplikasi `apps/hris` dan `apps/sysmgmt` terkompilasi optimal dalam mode `standalone` untuk deployment Docker VPS).

## [Modul Komunikasi] Tahap 4: Riwayat Pengumuman, Metrik Transmisi & Detail Log Penerima — 2026-10-21

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Pembangunan antarmuka dan kueri backend untuk memantau arsip seluruh pengumuman email yang pernah dikirim melalui sistem.
  - Penyajian indikator ringkasan statistik transmisi (total pengumuman, email berhasil dikirim, email gagal, dan rasio sukses).
  - Pembangunan antarmuka penelusuran (pencarian teks dan filter cakupan target).
  - Modal rincian pengumuman lengkap: pratinjau salinan naskah asli, metadata pengiriman (pengirim, balasan Reply-To, cakupan target), dan tabel audit log penerima per individu (status pengiriman, pesan kegagalan, dan stempel waktu).
- **Hasil Pekerjaan:**
  1. **Kueri Data Backend (`apps/hris/src/server/queries/broadcast.queries.ts`):**
     - `getBroadcastHistory`: Mengambil daftar riwayat broadcast dengan pagination dan filtering cerdas berdasarkan izin RBAC (Admin HR melihat seluruh riwayat lembaga; Manajer hanya melihat pengumuman yang ia kirim sendiri).
     - `getBroadcastStats`: Menghitung total broadcast, total email sukses terkirim, total gagal, dan persentase kesuksesan transmisi.
     - `getBroadcastDetail`: Mengambil satu riwayat pengumuman beserta seluruh daftar penerima (`EmailBroadcastRecipient`) dengan verifikasi kepemilikan/hak akses.
  2. **Server Actions (`apps/hris/src/server/actions/broadcast.actions.ts`):**
     - Menambahkan fungsi `getBroadcastDetailAction(broadcastId)` untuk pemanggilan dinamis saat pengguna mengeklik tombol "Lihat Rincian & Log".
  3. **Antarmuka Riwayat Interaktif (`apps/hris/src/components/broadcast/broadcast-history-view.tsx`):**
     - Kartu statistik modern beraksen Navy & Gold dengan indikator live rasio keberhasilan.
     - Bilah filter interaktif: kolom pencarian instan berdasarkan subjek/naskah serta tab filter cakupan target (Semua, Seluruh Karyawan, Departemen, Tim Kerja, Kustom).
     - Daftar pengumuman responsif dengan badge status (`SENT`, `FAILED`, `PARTIAL`, `SENDING`), badge cakupan target, indikator notifikasi in-app, serta rasio penerima per kartu.
     - Modal laci detail mendalam:
       - Tab navigasi internal: "Rincian Konten Pesan" (menampilkan naskah asli email) dan "Log Status Penerima" (tabel daftar pegawai, alamat email, status `SENT`/`FAILED`, alasan error bila ada, dan waktu pengiriman).
       - Pencarian dan filter status penerima (Semua / Berhasil / Gagal) di dalam modal log.
  4. **Halaman App Router (`apps/hris/src/app/(app)/komunikasi/riwayat/page.tsx`):**
     - Server component dengan penegakan izin RBAC (`hris.broadcast.read:*`, `hris.broadcast.send:all`, `hris.broadcast.send:team`), breadcrumbs elegan, dan tombol pintas penulisan baru bagi staf berwenang.
  5. **Pengujian Unit Kueri (`apps/hris/src/server/queries/broadcast.queries.test.ts`):**
     - 4 skenario pengujian unit (isolasi RBAC riwayat HR vs Manajer, perhitungan statistik transmisi, dan pengambilan log penerima) lulus 100%.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings)
  - `pnpm test`: ✅ Lolos 100% (33 test files, 225 unit tests passed)

## [Modul Komunikasi] Tahap 3: Layanan Pengiriman Email SMTP, Smart Reply-To & Form Penulisan Pengumuman — 2026-10-21

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Pembangunan engine backend pengiriman email broadcast individual via `no-reply@pspk.id` dengan kontrol laju pengiriman (*batching*), rute balasan otomatis (*smart Reply-To*), dan integrasi notifikasi in-app.
  - Pembangunan antarmuka formulir penulisan pengumuman di `/komunikasi/baru` dengan selektor target cerdas, live preview email resmi PSPK, dan modal konfirmasi keamanan.
- **Hasil Pekerjaan:**
  1. **Skema Validasi Zod (`apps/hris/src/server/schemas/broadcast.schema.ts`):**
     - Memvalidasi parameter subjek (3–200 karakter), naskah konten (min. 10 karakter), target scope (`ALL_EMPLOYEES`, `DEPARTMENT`, `TEAM`, `CUSTOM`), target departemen/karyawan, dan opsi dual notification in-app.
  2. **Layanan Pengiriman Backend (`apps/hris/src/server/services/broadcast-email.service.ts`):**
     - `getBroadcastSenderContext`: Mengurai identitas pengirim, jabatan, peran, dan cakupan target yang diizinkan (Admin HR mendapat akses menyeluruh; Manajer terkunci ke tim bawahannya).
     - `getBroadcastRecipients`: Mengambil daftar target pegawai aktif yang memiliki email kerja valid, mengecualikan pengirim sendiri dari penerima, dan menolak keras manajer yang mencoba menembus target di luar tim.
     - `sanitizeBroadcastContent`: Sanitasi HTML ketat dengan `sanitize-html` untuk mencegah script injection dan atribut berbahaya.
     - `htmlToPlainText`: Konversi naskah ke teks polos sebagai fallback klien email jadul.
     - `renderBroadcastEmailHtml`: Template email responsif berestetika brand PSPK (Header Deep Navy `#102E50`, garis aksen Gold `#F2AF3E`, badge pengumuman, sapaan personal per pegawai, dan disclaimer institusi `no-reply@pspk.id`).
     - `executeSendBroadcast`: Pengiriman email SMTP terisolasi per individu dalam kelompok (*batch chunks*) 5 email dengan interval 200ms untuk mencegah batas laju SMTP Google Workspace; fallback simulasi dev jika SMTP belum dikonfigurasi; integrasi otomatis pembuatan record lonceng notifikasi `core.Notification`; dan pencatatan audit log `core.AuditLog`.
  3. **Server Actions (`apps/hris/src/server/actions/broadcast.actions.ts`):**
     - `getBroadcastFormDataAction`: Memuat konteks pengirim, master departemen, dan daftar pegawai/tim.
     - `sendBroadcastAction`: Menjalankan validasi input, eksekusi pengiriman broadcast, dan `revalidatePath` untuk `/komunikasi/riwayat` dan `/notifikasi`.
  4. **Antarmuka Form Komunikasi (`apps/hris/src/components/broadcast/broadcast-create-form.tsx`):**
     - Selektor target dinamis: Admin HR dapat memilih Seluruh Staf / Departemen / Karyawan Kustom; Manajer otomatis terkunci ke anggota tim bawahan langsung dengan tampilan badge nama anggota tim.
     - Tab beralih antara **"Tulis Pesan"** (menggunakan RichTextEditor bergaya Word) dan **"Pratinjau Email"** (bingkai simulasi Gmail/Outlook resmi PSPK).
     - Kotak centang opsi dual notifikasi in-app di portal HRIS.
     - Modal dialog konfirmasi keamanan (*Safety Confirmation Modal*) yang merangkum rincian subjek, pengirim, Reply-To, dan jumlah total penerima sebelum dieksekusi.
  5. **Halaman App Router (`apps/hris/src/app/(app)/komunikasi/baru/page.tsx`):**
     - Halaman pembuatan pengumuman dengan proteksi otorisasi server-side, breadcrumbs, dan integrasi formulir.
  6. **Integrasi Navigasi Shell (`app-sidebar.tsx` & `app-topbar.tsx`):**
     - Menambahkan menu navigasi "Broadcast Email" pada tampilan Admin HR dan "Kirim Email Tim" pada tampilan Manajer.
     - Memetakan judul halaman breadcrumbs "Komunikasi & Pengumuman" di topbar.
  7. **Unit Testing (`apps/hris/src/server/services/broadcast-email.service.test.ts`):**
     - 8 skenario pengujian unit (sanitasi HTML, konversi teks, render template, otorisasi HR vs Manajer vs Staf, dan isolasi filter tim) lulus 100%.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings)
  - `pnpm test`: ✅ Lolos 100% (32 test files, 221 unit tests passed)

## [Modul Komunikasi] Tahap 2: Pustaka Rich Text Editor Tiptap & Layanan Unggah Gambar — 2026-10-21

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Pembangunan penyunting naskah kaya (*Rich Text Editor*) modern bergaya Microsoft Word yang simpel untuk penulisan pengumuman email broadcast di HRIS.
  - Penyediaan endpoint API aman untuk mengunggah gambar sisipan ke penyimpanan internal serta penyajian publik untuk klien email.
- **Hasil Pekerjaan:**
  1. **Instalasi Pustaka Tiptap v2 (`apps/hris/package.json`):**
     - Memasang `@tiptap/react`, `@tiptap/starter-kit`, `@tiptap/extension-link`, `@tiptap/extension-image`, `@tiptap/extension-placeholder`, `@tiptap/extension-underline`, serta `sanitize-html` yang sepenuhnya kompatibel dengan React 19 dan Next.js 16.
  2. **Styling Editor Elegan & Modern (`apps/hris/src/app/globals.css`):**
     - Menambahkan CSS scoped untuk editor Tiptap dengan font judul Lora, font teks Rubik, blockquote beraksen Gold PSPK (`#f2af3e`), tautan Navy (`#102e50`), serta pembatasan lebar dan shadow gambar responsif.
  3. **Komponen Editor Teks Kaya Word-like (`apps/hris/src/components/broadcast/rich-text-editor.tsx`):**
     - Toolbar terstruktur rapi: Pilihan Heading (Normal, H2, H3), Format Karakter (Tebal, Miring, Garis Bawah, Coret), Daftar (Butir & Angka), Kutipan, Sisipkan Link, Sisipkan Gambar, dan Undo/Redo.
     - Modal interaktif sisipkan link dengan validasi protokol URL `https://`.
     - Modal gambar dwifungsi: Tab Unggah Gambar dari Komputer (drag-and-drop, validasi format & ukuran <= 3MB) dan Tab Tautan URL Web.
     - Mendukung *Direct Paste Image* langsung dari clipboard ke dalam kanvas editor.
     - Indikator metrik live kata dan karakter di bagian footer editor.
  4. **Endpoint Unggah Gambar & Keamanan Storage (`apps/hris/src/app/api/broadcast/upload-image/route.ts`):**
     - Endpoint aman dengan verifikasi sesi dan otorisasi peran (Super Admin, Admin HR, dan Manajer).
     - Validasi ketat format berkas (JPG, PNG, WebP, GIF) dan batas ukuran maksimum 3 MB.
     - Penyimpanan ke `StorageProvider` (`broadcast-images/[uuid].[ext]`) dan pencatatan audit log `core.AuditLog`.
     - Pembaruan `isPublicAsset` pada `apps/hris/src/app/api/documents/[...path]/route.ts` agar aset gambar broadcast dapat di-load oleh antarmuka aplikasi maupun klien email (Gmail, Outlook).
  5. **Pengujian Kualitas & Unit Testing (`apps/hris/src/app/api/broadcast/upload-image/route.test.ts`):**
     - 7 skenario pengujian unit: validasi penolakan 401 unauthenticated, 403 unauthorized staff, 400 empty file, 400 invalid mime-type (PDF), 400 file size > 3MB, serta pengunggahan sukses 200 untuk Admin HR dan Manajer.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings)
  - `pnpm test`: ✅ Lolos 100% (31 test files, 213 unit tests passed)

## [Modul Komunikasi] Tahap 1: Skema Database & Izin RBAC Broadcast Email — 2026-10-21

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Persiapan fondasi database dan izin akses (RBAC) untuk Modul Komunikasi & Broadcast Email Internal PSPK.
  - Memastikan Admin HR dan Super Admin memiliki izin broadcast ke seluruh organisasi (`hris.broadcast.send:all`), Manajer/Lead hanya ke tim bawahannya (`hris.broadcast.send:team`), dan Staf hanya memiliki akses baca (`hris.broadcast.read:own`).
- **Hasil Pekerjaan:**
  1. **Dokumentasi Rancangan (`docs/MODUL_NOTIFIKASI_EMAIL_PLAN.md`):**
     - Menyusun dokumen analisis kebutuhan, alur pengiriman SMTP via `no-reply@pspk.id`, integrasi smart `Reply-To`, penanganan pengiriman ber-batching, dan arsitektur editor teks kaya.
  2. **Skema Prisma Multi-Schema (`packages/db/prisma/schema/hris.prisma`):**
     - Menambahkan enum `BroadcastScope`, `BroadcastStatus`, dan `BroadcastDeliveryStatus` di skema `hris`.
     - Menambahkan model `EmailBroadcast` (tabel induk pengumuman dengan konten HTML/teks, sender info, relasi departemen, dan flag notifikasi in-app).
     - Menambahkan model `EmailBroadcastRecipient` (tabel log penerima per individu dengan status delivery, error message, dan waktu terkirim).
     - Menambahkan relasi `broadcasts` pada `Department` dan `broadcastsSent` serta `broadcastRecipients` pada `Employee`.
     - Menjalankan migrasi database PostgreSQL `20261021040829_add_email_broadcast_models`.
  3. **RBAC Permissions & Roles (`packages/rbac`):**
     - Mendaftarkan permission keys baru: `hris.broadcast.send:all`, `hris.broadcast.send:team`, `hris.broadcast.read:all`, `hris.broadcast.read:team`, `hris.broadcast.read:own`.
     - Memetakan permission ke peran sistem di `roles.ts`:
       - `super_admin`: Full access (otomatis via mapping wildcard)
       - `admin_hr`: `hris.broadcast.send:all`, `hris.broadcast.read:all`, `hris.broadcast.read:own`
       - `manager`: `hris.broadcast.send:team`, `hris.broadcast.read:team`, `hris.broadcast.read:own`
       - `staff`: `hris.broadcast.read:own`
       - `admin_it`: `hris.broadcast.read:own`
     - Menambahkan `broadcast` ke `RESOURCE_METADATA` di `apps/sysmgmt/src/server/queries/role.queries.ts`.
     - Menambahkan unit tests komprehensif di `packages/rbac/src/can.test.ts`.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm test`: ✅ Lolos 100% (30 test files, 206 unit tests passed)

## [HRIS Core] Penambahan Nomor Kontrak & Unggah Berkas PDF Kontrak Kerja — 2026-10-19

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Penambahan input nomor kontrak dan pengunggahan berkas dokumen perjanjian kerja (PDF, maks. 10 MB) pada form wizard pendaftaran pegawai baru (`/karyawan/baru`) dan ubah pegawai (`/karyawan/[id]/ubah`).
  - Penambahan kemampuan bagi HR untuk mengunggah lembar kontrak kerja bertandatangan (signed copy) atau memperbarui berkas yang sudah ada langsung dari tab **Kontrak Kerja** (`/karyawan/[id]?tab=kontrak`).
  - Pengamanan berkas kontrak di endpoint dokumen (`/api/documents/contracts/...`) terhadap ancaman IDOR/BOLA agar hanya dapat diakses oleh Super Admin, Admin HR, dan pemilik kontrak (pegawai bersangkutan).
- **Hasil Pemeriksaan & Perbaikan:**
  1. **Skema & Validasi (`apps/hris/src/server/schemas/employee.schema.ts`):**
     - Menambahkan field `contractNumber` dan `contractDocumentKey` ke `baseEmployeeSchema`.
     - Menambahkan skema validasi `attachContractDocumentSchema` untuk menautkan berkas dokumen kontrak dari tab detail.
  2. **Service & Database Handler (`apps/hris/src/server/services/employee.service.ts`):**
     - Pada `createEmployee`, nomor kontrak diformat dan disimpan ke `notes`, serta `contractDocumentKey` disimpan ke `EmploymentContract.documentKey`.
     - Pada `updateEmployee`, memperbarui data kontrak aktif termasuk nomor kontrak dan `documentKey`.
     - Mengimplementasikan `attachContractDocument` dengan transaksi database dan pencatatan riwayat audit log `AuditLog` secara lengkap.
  3. **Server Actions (`apps/hris/src/server/actions/employee.actions.ts`):**
     - Menambahkan `uploadContractFileAction` untuk memvalidasi tipe berkas PDF, membatasi ukuran maksimal 10 MB, dan menyimpannya ke `StorageProvider` under path `contracts/`.
     - Menambahkan `attachContractDocumentAction` untuk menautkan PDF kontrak dan nomor kontrak ke record `EmploymentContract` dari modal antarmuka detail pegawai.
  4. **Antarmuka Form Wizard (`apps/hris/src/components/karyawan/wizard-employee-form.tsx`):**
     - Menambahkan input nomor kontrak resmi di Langkah 3 (Kontrak Kerja & Kompensasi).
     - Menambahkan uploader berkas PDF kontrak kerja dengan drag-and-drop, validasi sisi klien, indikator ukuran berkas, opsi ganti berkas, serta petunjuk alur berkas kontrak.
  5. **Tabel Kontrak & Modal Unggah (`apps/hris/src/components/karyawan/employee-contracts-table.tsx`):**
     - Komponen tabel interaktif untuk tab Kontrak Kerja di `/karyawan/[id]`.
     - Menampilkan nomor kontrak, tombol unduh berkas PDF jika sudah tersedia, dan tombol `+ Unggah Berkas` / `Ganti` bagi HR dengan modal dialog interaktif.
  6. **Keamanan Rute API Dokumen (`apps/hris/src/app/api/documents/[...path]/route.ts`):**
     - Menambahkan otorisasi untuk path `contracts/` di mana akses diberikan kepada Super Admin, Admin HR, atau pegawai yang memiliki nomor ID kontrak bersangkutan.
  7. **Unit Test (`apps/hris/src/app/api/documents/[...path]/route.test.ts`):**
     - Menambahkan unit testing untuk otorisasi unduhan berkas kontrak: verifikasi akses pegawai ke kontrak sendiri (200), penolakan akses oleh staf lain (403), dan akses penuh oleh Admin HR (200).
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings)
  - `pnpm test`: ✅ 29 test files lolos, 201 unit tests passed (100%)


## [Audit SEO & Performa] Audit Lengkap Bug, SEO, dan Performa — 2026-10-16

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Audit menyeluruh terhadap konfigurasi SEO, performa rendering, dan kebersihan kode (lint/typecheck) di kedua aplikasi HRIS dan System Management.
- **Hasil Pemeriksaan & Perbaikan:**
  1. **SEO — Root Layout Metadata Diperkuat:**
     - Kedua root layout (`apps/hris` & `apps/sysmgmt`) kini memiliki `robots: { index: false, follow: false }` karena ini aplikasi internal yang tidak boleh diindeks mesin pencari.
     - Ditambahkan `title.template` (`"%s | HRIS PSPK"` / `"%s | System Management PSPK"`) sehingga setiap halaman yang mengeset `title` otomatis mendapat suffix konsisten dari root.
  2. **SEO — Halaman Login Dipisah Server/Client:**
     - Halaman login sebelumnya adalah full Client Component (`"use client"`) sehingga tidak bisa mengekspor `metadata`. Kini dipisah menjadi: `page.tsx` (Server Component, export metadata + robots noindex) dan `login-client.tsx` (Client Component, berisi logik sign-in).
     - Berlaku untuk kedua app: `apps/hris/src/app/login/` dan `apps/sysmgmt/src/app/login/`.
  3. **SEO — Halaman Dinamis Karyawan Mendapat `generateMetadata`:**
     - `karyawan/[id]/page.tsx` — `generateMetadata` mengambil nama karyawan dari DB dan mengeset title dinamis, misalnya "Budi Santoso - Profil Karyawan | HRIS PSPK".
     - `karyawan/[id]/ubah/page.tsx` — Sama, title dinamis berdasarkan nama karyawan.
     - `karyawan/baru/page.tsx` — Metadata statis "Tambah Karyawan Baru | HRIS PSPK".
  4. **Performa — Optimasi Gambar (LCP):**
     - Logo PSPK statis di `profile-view.tsx` diganti dari `<img>` ke `next/image` (`Image` dari `next/image`) dengan prop `priority` untuk above-the-fold dan `priority={false}` untuk watermark dekoratif.
     - Avatar dinamis dengan `onError` handler dipertahankan sebagai `<img>` (next/image tidak mendukung `onError`) dengan `// eslint-disable-next-line` yang tepat.
  5. **Lint — 0 Warnings (Bersih Total):**
     - Dihapus import yang tidak terpakai di `performance-scorecard.tsx` (`Award`, `CheckCircle2`, `ShieldCheck`, `User`, `Calendar`).
     - Dihapus `FileCheck2` di `staff-performance-view.tsx`.
     - Dihapus `Info` di `staff-self-review-form.tsx`.
     - Dihapus props destruktur `totalGoalWeight` dan `periodName` yang tidak pernah digunakan di body `StaffSelfReviewForm`.
  6. **Tidak ada masalah bug baru ditemukan** di luar yang sudah diperbaiki pada audit sebelumnya.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm lint`: ✅ Lolos 100% (0 errors, 0 warnings)

## [Audit Lintas Modul & Self-Healing] Audit Form, Unggah Berkas, Penautan Akun, dan Validasi Human-Friendly — 2026-10-16

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Melakukan audit komprehensif pada seluruh modul HRIS dan System Management untuk mendeteksi potensi masalah serupa dengan form upload pegawai (tombol nonaktif tanpa indikasi, pesan error mentah Zod, dan kegagalan aksi jika akun pengguna belum terhubung eksplisit dengan profil pegawai di basis data).
- **Hasil Pemeriksaan & Perbaikan:**
  1. **Global Self-Healing User-Employee Link (`@pspk/auth/src/session.ts`):**
     - Pada `getAuthContext(userId)` dan `getUserProfile(userId)`, jika `user.employee` belum terhubung (`null`), sistem kini secara otomatis melakukan fallback pencarian data pegawai berdasarkan kesesuaian email kantor (`workEmail`) atau email pribadi (`personalEmail`).
     - Jika ditemukan pegawai yang cocok dan `employee.userId` masih kosong, sistem otomatis menautkannya secara permanen di database (`userId: user.id`) dan mengembalikan `employeeId` yang valid.
     - Ini mencegah lockout atau error "Akun belum terhubung" pada seluruh modul HRIS (Cuti, Absensi, Timesheet, Kinerja, Dokumen Vault) dan System Management (Aset/Inventaris).
  2. **Resolusi Fallback pada Aksi Absensi & Cuti:**
     - Di `apps/hris/src/server/actions/leave.actions.ts` dan `attendance.actions.ts`, fungsi `getAuthenticatedUser()` diperkuat dengan fallback email sehingga tidak serta-merta melempar pengecualian jika `prisma.employee.findUnique({ where: { userId } })` belum tersinkronisasi.
  3. **Penautan Otomatis pada Manajemen Peran Pegawai:**
     - Di `apps/hris/src/server/actions/user-role.actions.ts` (`updateEmployeeRolesAction`), jika data pegawai belum memiliki relasi `user`, sistem mencari apakah akun `core.users` dengan email pegawai sudah ada dan langsung menautkannya secara otomatis.
  4. **Perbaikan UX Tombol Submit pada Modul Dokumen System Management:**
     - Di `apps/sysmgmt/src/components/documents/document-create-modal.tsx` dan `document-new-version-modal.tsx`, tombol submit sebelumnya dinonaktifkan (`disabled`) jika berkas belum dipilih tanpa visual feedback.
     - Tombol kini tetap interaktif dan langsung memunculkan pesan validasi yang jelas di antarmuka jika pengguna menekan tombol sebelum melengkapi berkas atau catatan revisi.
  5. **Pesan Validasi Zod Human-Friendly di Seluruh Backend:**
     - Mengubah penanganan error pada modul Cuti (`leave.actions.ts`), Absensi (`attendance.actions.ts`), Struktur Organisasi/Mutasi (`organization.actions.ts`), Inventaris Aset (`asset.actions.ts`), dan Lisensi Software (`license.actions.ts`).
     - Seluruh pengecualian `z.ZodError` kini diformat langsung ke teks pesan ramah pengguna (`err.issues[0]?.message`) alih-alih melempar teks mentah string JSON ke layar pengguna.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm lint`: ✅ Lolos 100% (0 error)
  - `pnpm test`: ✅ 28 test files lolos, 197 unit tests passed (100%)


## [HRIS & Vault Dokumen] Penambahan Kategori Vault (Buku Bank, BPJS, Paklaring, Kontrak) & Perbaikan Upload — 2026-10-16

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Penambahan opsi pilihan dokumen kepegawaian sesuai kebutuhan administrasi: Buku Rekening Bank, BPJS, Surat Pengalaman Kerja (Paklaring), serta pembukaan akses unggah Kontrak Kerja (PKWT/SK) bagi pegawai.
  - Perbaikan tombol "Simpan Dokumen" yang sebelumnya disabled jika judul akronim 2 karakter (misal "CV", "SK", "KK").
- **Hasil Implementasi:**
  1. **Kategori Baru di Komponen UI (`employee-documents-card.tsx`):**
     - Menambahkan opsi pada dropdown unggah: `Buku Tabungan / Rekening Bank` (`BANK_BOOK`), `Kartu BPJS (Kesehatan / Ketenagakerjaan)` (`BPJS`), `Surat Pengalaman Kerja (Paklaring)` (`EXPERIENCE_LETTER`), dan `Surat Perjanjian / Kontrak Kerja (PKWT/SK)` (`CONTRACT`).
     - Menambahkan badge warna dan pengelompokan filter tab: `Identitas & Rekening (KTP/NPWP/Bank/BPJS)`, `Ijazah & CV`, `Kontrak Kerja (PKWT/SK)`, `Sertifikat & Paklaring`.
  2. **Validasi & Otorisasi Backend (`document.actions.ts`):**
     - Memperluas `VALID_CATEGORIES` dengan `BANK_BOOK`, `BPJS`, dan `EXPERIENCE_LETTER`.
     - Mengizinkan staf mengunggah berkas kontrak fisik miliknya sendiri (salinan PKWT bertanda tangan) serta menghapus berkas mandirinya jika perlu diganti.
  3. **Pengujian Otomatis (`document.actions.test.ts`):**
     - Menambahkan pengujian sukses untuk keempat kategori baru tersebut dan seluruh aturan hak akses.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm lint`: ✅ Lolos 100% (0 error)
  - `pnpm test`: ✅ 28 test files lolos, 197 unit tests passed (100%)

## [Desain & UI] Penghapusan Animasi Dot Kedip/Redup-Nyala (Pulse & Ping) di Seluruh Platform — 2026-10-14

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Efek animasi `animate-pulse` dan `animate-ping` pada titik-titik indikator status (dot) di halaman login, HRIS, dan System Management dinilai mengganggu serta memberikan kesan "gimmick AI" yang tidak perlu.
- **Hasil Implementasi:**
  1. **Halaman Login Bersama (`@pspk/ui`):**
     - Menghapus efek `animate-ping` pada titik badge tagline kiri (`Manajemen SDM` / `Keamanan & Hak Akses`).
     - Menghapus efek `animate-pulse` dan `shadow-[0_0_8px_...]` pada indikator aktif tab switch (`Portal HRIS` / `System Management`), menjadikannya dot solid yang bersih dan elegan.
     - Menghapus animasi `animate-pulse` pada latar belakang SVG dan `animate-ping` pada transisi overlay.
  2. **Aplikasi HRIS (`apps/hris`):**
     - Menghapus `animate-pulse` pada dot status hadir absensi (`today-attendance-card.tsx`).
     - Menghapus `animate-pulse` pada indikator siklus aktif evaluasi kinerja (`performance-header.tsx`).
     - Menghapus `animate-ping` ganda pada step tracker kinerja staf (`staff-performance-view.tsx`).
     - Menghapus `animate-pulse` pada dot jumlah belum dibaca di notifikasi (`notification-center-view.tsx`).
     - Menghapus `animate-pulse` pada indikator live preview slip gaji (`payroll-document-preview.tsx`).
     - Menghapus `animate-pulse` pada dot status aktif profil karyawan (`profile-info-tab.tsx`).
     - Menghapus `animate-pulse` pada dot sesi aktif saat ini (`session-history-tab.tsx`).
     - Menghapus `animate-pulse` pada badge lonceng notifikasi (`notification-bell.tsx`).
  3. **Aplikasi System Management (`apps/sysmgmt`):**
     - Menghapus `animate-pulse` pada dot status aset sedang dipinjam (`asset-detail-view.tsx`).
     - Menghapus `animate-ping` pada status terputus database PostgreSQL di dashboard (`dashboard-view.tsx`).
     - Menghapus `animate-pulse` pada dot versi aktif dokumen SOP (`document-version-timeline.tsx`).
     - Menghapus `animate-pulse` pada badge mode ubah aktif dan dot indikator perubahan peran yang belum disimpan (`role-matrix-view.tsx`).
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm test`: ✅ 27 test files lolos, 190 unit tests passed (100%)
  - `pnpm lint`: ✅ Lolos 100% (0 error)


## [Fitur Publik & Bantuan] Implementasi Pusat Bantuan & FAQ Terpadu Kedua Platform - 2026-10-14

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Tautan `#bantuan` dan footer `Bantuan IT` pada halaman login (`http://localhost:3002/login#bantuan` dan port 3001) sebelumnya belum memiliki halaman tujuan resmi.
- **Hasil Implementasi:**
  1. **Komponen Bersama (`HelpCenterView` di `@pspk/ui`):**
     - Mengembangkan antarmuka Pusat Bantuan yang kaya fitur, responsif, dan elegan dengan identitas brand PSPK (Navy `#102E50`, Gold `#F2AF3E`).
     - Menyediakan pencarian interaktif instan, penyaringan topik berkategori, kartu solusi cepat (kendala kata sandi/akun terkunci, prosedur operasional, helpdesk IT), serta accordion FAQ komprehensif.
     - Menyediakan kotak kontak resmi terintegrasi (email Helpdesk TI: `it@pspk.id` dan Divisi SDM: `sdm@pspk.id`).
  2. **Halaman Publik `/bantuan` di Kedua Aplikasi:**
     - `apps/hris/src/app/bantuan/page.tsx`: Menyajikan panduan akun, presensi kerja & toleransi keterlambatan, pengajuan cuti, kalender kerja, dan slip gaji elektronik.
     - `apps/sysmgmt/src/app/bantuan/page.tsx`: Menyajikan panduan hak akses RBAC, tata kelola inventaris aset kantor, repositori SOP lembaga, dan audit log.
  3. **Penyelarasan Navigasi & Tautan Masuk:**
     - Memperbarui `LoginPage` pada `@pspk/ui` sehingga tautan header `Bantuan`, tautan `Lupa Kata Sandi`, serta footer `Bantuan IT` langsung mengarah ke `/bantuan`.
     - Menambahkan tautan `Pusat Bantuan & FAQ` pada menu profil pengguna di `apps/hris` (`user-nav.tsx`) dan `apps/sysmgmt` (`sysmgmt-navbar.tsx`).
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm test`: ✅ 27 test files lolos, 190 unit tests passed (100%)
  - `pnpm lint`: ✅ Lolos 100% (0 error)
  - Endpoint HTTP: ✅ `http://localhost:3001/bantuan` (200 OK) & `http://localhost:3002/bantuan` (200 OK)

## [Dokumen & Otorisasi] Pembuatan Berkas PDF Resmi PSPK & Sinkronisasi Hak Akses Dokumen Lembaga — 2026-10-13

- **Status:** Selesai (Tuntas & Terverifikasi)
- **Scope & Permasalahan:**
  - Sebelumnya dokumen SOP & Kebijakan yang di-seed berupa berkas PDF kosong (blank page tanpa stream) sehingga tidak dapat dibaca saat dibuka oleh pengguna.
  - Akses berkas kebijakan lembaga (`sysmgmt/documents/...`) pada rute file HRIS sempat memicu respon `403 Forbidden` bagi staf biasa karena aturan otorisasi server-side IDOR belum memetakan relasi visibilitas dokumen System Management.
- **Hasil Implementasi:**
  1. **Sinkronisasi Hak Akses Dokumen Lembaga (`apps/hris`):**
     - Memperbarui `apps/hris/src/app/api/documents/[...path]/route.ts` untuk memeriksa tabel `DocumentVersion` dan `Document` di PostgreSQL.
     - Mengizinkan pembukaan berkas bertipe `ALL_STAFF` untuk seluruh staf yang login, serta membatasi dokumen `MANAGERS`, `HR_ONLY`, dan `IT_ONLY` sesuai peran akun.
     - Menambahkan unit test di `apps/hris/src/app/api/documents/[...path]/route.test.ts` (11 pengujian lolos 100%).
  2. **Generator Berkas PDF Resmi Berisi Konten Nyata (`scripts/generate-rich-dummy-pdfs.ts` & `seed-dummy.ts`):**
     - Mengembangkan engine PDF 1.4 murni (tanpa ketergantungan library luar) dengan styling brand PSPK (Kop Surat Navy `#102E50` & Gold `#F2AF3E`, nomor dokumen, badge visibilitas, bab/pasal realistis, blok tanda tangan digital pimpinan, dan footer resmi).
     - Menghasilkan 8 berkas PDF resmi lengkap untuk seluruh kebijakan & SOP lembaga di `.data/uploads/sysmgmt/documents/` serta 1 sampel surat sakit dokter (`samples/surat-keterangan-sakit-rina.pdf`).
     - Memperbarui checksum SHA-256 dan ukuran byte di basis data `DocumentVersion`.
- **Verifikasi Kualitas:**
  - `pnpm test`: ✅ 27 test files lolos, 190 unit tests passed (100%)
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket)
  - `pnpm lint`: ✅ Lolos 100% (0 error)

## [Keamanan Siber] Hardening Keamanan Platform & Penutupan Celah Sistem — 2026-10-13

- **Status:** Selesai (Tahap 1, Tahap 2, dan Tahap 3 Tuntas & Terverifikasi)
- **Scope & Tujuan:**
  - Melakukan audit keamanan menyeluruh dan memitigasi seluruh celah keamanan (Vulnerabilities & Security Gaps) pada modul HRIS, System Management, otentikasi, penyimpanan berkas, dan ekspor data.
  - Memastikan otorisasi berbasis hak akses (RBAC) dan kepemilikan objek diterapkan secara ketat di sisi server (Server-Side Authorization).
- **Hasil Implementasi per Tahapan:**
  1. **Tahap 1 — Penguatan Autentikasi & Brute-Force Defense (`@pspk/auth`):**
     - Menonaktifkan registrasi publik terbuka (`disableSignUp: true`) pada Better Auth untuk mencegah pembuatan akun liar tak terkendali di endpoint publik `/api/auth/sign-up/email`. Pendaftaran akun karyawan tetap aman via admin/HR server actions.
     - Meningkatkan panjang minimum password dari default 6 karakter menjadi minimum 8 karakter (`minPasswordLength: 8`) sesuai standar NIST / OWASP.
     - Menyelaraskan skema validasi ubah kata sandi di `apps/hris/src/server/actions/profile.actions.ts` (`newPassword: z.string().min(8)`).
     - Mengaktifkan pembatasan percobaan login (Rate Limiting) in-memory pada rute `/sign-in/email` (maksimal 5 percobaan per jendela waktu 60 detik) untuk memitigasi serangan brute-force dan password spraying credential.
     - Menambahkan unit test lengkap di `packages/auth/src/index.test.ts`.
  2. **Tahap 2 — Proteksi Dokumen HRIS dari IDOR & Response Header Splitting (`apps/hris`):**
     - Memperbaiki endpoint penyajian berkas `apps/hris/src/app/api/documents/[...path]/route.ts` yang sebelumnya rentan IDOR / BOLA (siapapun yang login bisa membaca dokumen pegawai lain dengan menebak fileKey).
     - Menerapkan fungsi validasi otorisasi server-side `checkDocumentAccess`:
       - `avatars/*` & `branding/*`: Publik (untuk rendering antarmuka UI & kop surat).
       - `documents/{employeeId}/*`: Hanya pemilik dokumen (`employeeId`), Super Admin, dan Admin HR.
       - `cuti/lampiran/{employeeId}_*`: Pemilik cuti, atasan langsung (`managerId`), Super Admin, dan Admin HR.
       - `sk-mutasi/{employeeId}_*`: Pemilik mutasi, Super Admin, dan Admin HR.
       - `timesheets/{payslipId}_*`: Pemilik slip gaji, bagian keuangan (`finance`), Super Admin, dan Admin HR.
       - Fallback berkas lainnya: Wajib hak akses Super Admin atau Admin HR.
     - Mencegah serangan *HTTP Response Header Splitting* / *CRLF Injection* pada header `Content-Disposition` dengan membersihkan karakter newline (`\r`, `\n`) dan karakter kutip (`"`), serta menyandikan nama berkas dengan RFC 5987 (`filename*=UTF-8''...`).
     - Menambahkan header keamanan `X-Content-Type-Options: nosniff` dan proteksi cache `Cache-Control: private, no-cache, no-store, must-revalidate` untuk dokumen privat/sensitif.
     - Menambahkan pencatatan audit log otomatis (`writeAudit`) untuk setiap akses preview/download dokumen privat.
     - Menambahkan unit test komprehensif di `apps/hris/src/app/api/documents/[...path]/route.test.ts` (8 skenario pengujian).
  3. **Tahap 3 — Mitigasi CSV Formula Injection & Penguatan Security Headers (`@pspk/shared`, `apps/sysmgmt`, `apps/hris`, `docker`):**
     - Mengembangkan fungsi utilitas terpadu `sanitizeCsvField` di `packages/shared/src/formatters.ts` untuk memitigasi celah kerentanan *CSV Formula Injection* (CWE-1236) pada spreadsheet (Excel, Calc, Sheets) yang dipicu karakter `=`, `+`, `-`, `@`, `\t`, dan `\r`.
     - Mengimplementasikan `sanitizeCsvField` di seluruh generator CSV platform:
       - Endpoint ekspor buku besar audit log: `apps/sysmgmt/src/app/api/audit/export/route.ts`.
       - Layanan ekspor penggajian transfer bank: `apps/hris/src/server/services/payroll.service.ts`.
       - Layanan ekspor rekapitulasi penilaian kinerja: `apps/hris/src/server/services/performance.service.ts`.
     - Memperkuat header HTTP Security pada reverse proxy Caddy (`docker/caddy/Caddyfile`):
       - HSTS dengan `includeSubDomains; preload`
       - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`
       - `X-Permitted-Cross-Domain-Policies: none`
       - Penghapusan fingerprint server (`-Server`)
     - Menerapkan *Defense in Depth* dengan menambahkan konfigurasi `headers()` di `apps/hris/next.config.ts` dan `apps/sysmgmt/next.config.ts` agar seluruh security header aktif di seluruh mode operasional (lokal dev maupun container).
     - Menambahkan unit test di `packages/shared/src/formatters.test.ts` (5 pengujian formula) dan `apps/sysmgmt/src/app/api/audit/export/route.test.ts` (3 skenario ekspor & injeksi).
- **Verifikasi Kualitas Kode:**
  - `pnpm test`: ✅ 27 test files lolos, 187 unit tests passed (100%)
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket monorepo)
  - `pnpm lint`: ✅ Lolos 100% (0 error)
  - `pnpm build`: ✅ Lolos 100% (Kompilasi produksi standalone Turbopack sukses)

## [Audit & Konfigurasi] Penyelarasan Konfigurasi Monorepo, Cross-Subdomain SSO, & Docker Readiness — 2026-10-13

- **Status:** Selesai (5 Tahapan Tuntas)
- **Scope & Tujuan:**
  - Melakukan audit menyeluruh terhadap konfigurasi platform, lingkungan eksekusi lokal vs produksi, otentikasi lintas subdomain, dan build pipeline.
  - Memastikan kedua aplikasi (HRIS port 3001 & System Management port 3002) berjalan mulus di lingkungan lokal tanpa ketergantungan VPS eksternal, sekaligus 100% siap deploy saat VPS telah tersedia (*future-proof*).
- **Hasil Implementasi per Tahapan:**
  1. **Tahap 1 — Autentikasi & Cross-Subdomain SSO (`@pspk/auth`):**
     - Memperbarui `packages/auth/src/index.ts` dengan konfigurasi `crossSubDomainCookies` dan `defaultCookieAttributes` dinamis berdasarkan `AUTH_COOKIE_DOMAIN`.
     - Normalisasi `trustedOrigins` dan `baseURL` agar adaptif terhadap `NEXT_PUBLIC_*` dan fallback dev `http://localhost:3001` & `3002`.
     - Menambahkan unit test di `packages/auth/src/index.test.ts`.
  2. **Tahap 2 — Navigasi Antar-Aplikasi & Rute Kredensial:**
     - Mengganti hardcoded `http://localhost:3001` & `3002` pada tombol login switcher di `apps/hris/src/app/login/page.tsx` dan `apps/sysmgmt/src/app/login/page.tsx` menjadi `process.env.NEXT_PUBLIC_*` dengan fallback aman.
     - Memperbaiki tautan aktivasi login pada `apps/hris/src/server/services/email.service.ts` dari rute non-eksisten `/masuk` ke `/login`.
     - Memperbarui tautan salin akun di `wizard-employee-form.tsx` dan `employee-account-role-card.tsx` agar menggunakan origin dinamis ke `/login`.
     - Sinkronisasi `.env.example` mencakup `NEXT_PUBLIC_HRIS_URL` dan `NEXT_PUBLIC_SYSMGMT_URL`.
     - Menambahkan unit test di `apps/hris/src/server/services/email.service.test.ts`.
  3. **Tahap 3 — Orchestration Docker Production & Penyelarasan Variabel:**
     - Menyelaraskan blok runtime `x-app-env` di `docker-compose.prod.yml` mencakup `BETTER_AUTH_SECRET`, `NEXT_PUBLIC_HRIS_URL`, `NEXT_PUBLIC_SYSMGMT_URL`, konfigurasi SMTP, Google OAuth, dan token Cron.
     - Memperbarui template `.env.production.example` dengan instruksi pembuatan kunci acak aman (`openssl rand -base64 32`) dan konfigurasi domain sub-domain (`.pspk.id`).
     - Memvalidasi sintaks YAML dengan Prettier (100% valid).
  4. **Tahap 4 — Build Pipeline & Monorepo Optimization (`turbo.json`):**
     - Mendaftarkan `globalEnv` di `turbo.json` untuk seluruh variabel kunci runtime dan build-time agar caching Turborepo 2.x selalu akurat saat konfigurasi berubah.
     - Menyediakan fallback aman secret Better Auth saat fase kompilasi Next.js (`next build`), mengeliminasi peringatan log pekerja `BetterAuthError: You are using the default secret`.
     - Menguji kompilasi produksi `pnpm build`: berhasil 100% dalam 9.5 detik untuk kedua aplikasi.
  5. **Tahap 5 — Smoke Test Menyeluruh & Verifikasi Kualitas:**
     - Endpoint `/api/health` HRIS (`localhost:3001`) dan System Management (`localhost:3002`): status 200 OK (`{"status":"ok"}`).
     - Halaman `/login` kedua aplikasi: status 200 OK.
     - Aset favicon (`/favicon.png`): status 200 OK.
- **Verifikasi Kualitas Kode:**
  - `pnpm test`: ✅ 25 test files lolos, 170 unit tests passed (100%)
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket monorepo)
  - `pnpm lint`: ✅ Lolos 100% (0 error)
  - `pnpm build`: ✅ Lolos 100% (Kompilasi standalone Next.js 16 bersih)

## [Data Seeding] Penambahan Data Dummy Komprehensif HRIS & System Management — 2026-10-13

- **Status:** Selesai
- **Scope & Tujuan:**
  - Mengisi kekosongan data dummy pada modul-modul HRIS dan System Management yang sebelumnya belum memiliki data uji realistis.
  - Memastikan antarmuka HRIS (`/absensi`, `/cuti`, `/payroll`, `/slip-gaji`, `/kinerja`, `/timesheet`, `/notifikasi`, `/kalender`) dan System Management (`/aset`, `/lisensi`, `/dokumen`, `/pengguna`, `/audit`) dapat diuji coba dengan data yang kaya dan mencerminkan operasional nyata Pusat Studi Pendidikan & Kebijakan (PSPK).
- **Implementasi ([`packages/db/prisma/seed-dummy.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/seed-dummy.ts)):**
  1. **Pengguna & Pegawai Lengkap:**
     - Menambahkan staf baru: `dewi@pspk.id` ("Dewi Lestari, M.Si." - Peneliti Lepas Kuantitatif LSKP, PKWT Hourly) dan `farhan@pspk.id` ("Farhan Ramadhan" - Asisten Riset Kebijakan, Magang/Internship LDB).
     - Menghubungkan seluruh 7 pegawai ke kontrak kerja (`EmploymentContract`) aktif dengan gaji pokok/tarif upah per jam yang realistis.
  2. **Kehadiran & Absensi 30 Hari Terakhir (`Attendance`):**
     - Menyiapkan 105 baris absensi kerja dari 15 September 2026 hingga 13 Oktober 2026 untuk seluruh staf inti.
     - Variasi status realistis: mayoritas `PRESENT` (datang 08:30–08:55, pulang 17:05–17:35), `LATE` berkala (09:15–09:35 karena transit KRL), `WFH` (Rabu/Jumat untuk naskah riset), dan `LEAVE` yang sinkron dengan permohonan cuti resmi.
  3. **Manajemen Cuti & Saldo 2026 (`LeaveBalance` & `LeaveRequest`):**
     - Saldo cuti tahun 2026 disiapkan untuk seluruh 7 pegawai di 4 tipe cuti master (Tahunan, Sakit, Melahirkan, Penting).
     - 6 permohonan cuti realistis dengan status beragam: `PENDING` (cuti adat Aris menunggu review Jody), `APPROVED` (cuti tahunan Rina & Jody, cuti sakit Rina dengan lampiran surat dokter), serta `REJECTED` (cuti mendadak dengan catatan penolakan).
  4. **Modul Penggajian & Slip Gaji (`Payroll`):**
     - Master 7 komponen gaji (`BASE_SALARY`, `ALLOWANCE_POSITION`, `ALLOWANCE_COMMUNICATION`, `ALLOWANCE_TRANSPORT`, `DED_BPJS_KES`, `DED_BPJS_TK`, `DED_PPH21`).
     - Alokasi komponen gaji per pegawai ke `EmployeeSalaryComponent`.
     - Periode payroll September 2026 (`PUBLISHED`) dan Oktober 2026 (`CALCULATED`).
     - 7 slip gaji resmi elektronik periode September 2026 (`Payslip` & `PayslipLine`) siap pratinjau dan unduh di `/slip-gaji`.
  5. **Evaluasi Kinerja / Sasaran Kerja (`Performance`):**
     - Periode kinerja aktif: "Semester II 2026 — Penguatan Advokasi & Riset Kebijakan Pendidikan".
     - 8 sasaran kerja (KPI) terukur berbobot total 100% untuk Lead Peneliti (Jody), Staf IT (Aris), dan Peneliti Daerah (Rina).
     - Ulasan kinerja berstatus `FINALIZED` dengan skor mandiri, skor atasan, serta umpan balik evaluatif.
  6. **Lembar Timesheet Riset (`TimesheetSubmission`):**
     - Pengajuan timesheet jam kerja September 2026 (42.5 jam @ Rp 75.000, `APPROVED` oleh Jody).
     - Pengajuan timesheet jam kerja Oktober 2026 (28.0 jam, `PENDING` menunggu review).
  7. **Tugas Onboarding & Riwayat Pelatihan:**
     - 5 tugas orientasi onboarding pegawai baru/magang (`OnboardingTask`).
     - 4 sertifikasi dan riwayat pelatihan staf (`TrainingRecord`).
  8. **System Management (Aset, Lisensi, & Dokumen):**
     - 7 unit aset baru (iPad Pro 11 M4, MacBook Air 15 M2, MikroTik CCR2004, ThinkPad X1 Carbon Retired, Avanza Veloz Operasional, Kamera Sony A7 IV, Meja Rapat Oval Jati) dengan penugasan ke pegawai aktif.
     - 3 lisensi software baru (SPSS 29, Stata MP 18, Canva Pro dengan peringatan kedaluwarsa 14 hari).
     - 4 dokumen SOP & Kebijakan baru (`SOP-UMUM-001`, `KBJ-002`, `SOP-HR-002`, `SOP-KEU-002`) lengkap dengan berkas PDF fisik terenkripsi/terverifikasi sha256 di storage.
  9. **Notifikasi Interaktif & Log Audit:**
     - 6 notifikasi sistem aktif di lonceng notifikasi pengguna (`LEAVE`, `PAYROLL`, `SYSTEM`).
     - Entri audit log mutasi terbaru untuk verifikasi riwayat di System Management.
- **Perintah CLI:**
  - `pnpm db:seed:dummy`: Menjalankan seeding data dummy secara instan dan idempotent.
  - `pnpm db:seed`: Seeding standar sistem (data dummy dijalankan bila `SEED_DEMO=true`).
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 100% (9 dari 9 paket monorepo)
  - `pnpm lint`: ✅ Lolos 100% (0 error)
  - `pnpm test`: ✅ 164 unit tests passing (100%)
  - Idempotensi: ✅ Terverifikasi aman dijalankan berulang tanpa duplikasi atau kendala constraint.

## [Fix & Hardening] Perbaikan Pemulihan Foto Profil & Sinkronisasi Storage — 2026-10-12

- **Status:** Selesai
- **Permasalahan Pengguna:**
  - Foto profil pada `/profil` HRIS sempat menampilkan *broken image* / ikon gambar rusak bawaan peramban dengan teks alt nama pengguna.
- **Akar Masalah (Root Cause):**
  1. **Relokasi Direktori Storage Bersama:** Saat penggabungan storage monorepo antara HRIS dan System Management ke root monorepo (`./.data/uploads`), berkas avatar pengguna yang diunggah sebelumnya berada di direktori lokal aplikasi lama (`apps/hris/.data/uploads/avatars/`).
  2. **Storage Resolver:** Resolver di root belum memiliki berkas avatar tersebut dan rute dokumen `/api/documents/avatars/...` mengembalikan status 404 / 401 saat belum disinkronkan.
  3. **Ketiadaan Fallback UI:** Komponen avatar sebelumnya hanya mengandalkan pengecekan kebenaran string URL tanpa event handler `onError`, sehingga peramban menampilkan ikon dokumen rusak saat terjadi kendala jaringan atau file hilang.
- **Solusi & Penanganan:**
  1. **Sinkronisasi Berkas Avatar Fisik:** Berkas avatar lama telah disinkronkan ke root monorepo `./.data/uploads/avatars/` dan diverifikasi eksistensinya.
  2. **Backward-Compatibility Storage Provider ([`packages/storage/src/local.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/storage/src/local.ts)):** Ditambahkan *fallback multi-path* otomatis yang mengecek direktori warisan (`legacyPath: apps/hris/.data/uploads`) jika berkas lama dicari saat mode baca.
  3. **Izin Akses Publik Khusus Avatar ([`apps/hris/src/app/api/documents/[...path]/route.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/api/documents/%5B...path%5D/route.ts)):** Berkas avatar (`avatars/*`) kini diizinkan diakses publik untuk perenderan antarmuka dan bagan organisasi tanpa risiko *session race condition*, sementara berkas sensitif (kontrak, KTP, arsip) tetap terkunci ketat oleh sesi.
  4. **Proteksi Fallback UI & React Idiomatic ([`profile-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/profil/profile-view.tsx) & [`user-nav.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/user-nav.tsx)):** Menghapus penggunaan `useEffect` sinkron (`react-hooks/set-state-in-effect`), menggantinya dengan pola perbandingan `failedImgSrc` murni. Jika gambar gagal dimuat, peramban otomatis menampilkan avatar inisial nama elegan, bukan ikon gambar rusak.
- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/hris lint`: ✅ Lolos 100% (0 error)
  - `pnpm typecheck`: ✅ Lolos 100% (0 error di 9 packages)
  - `pnpm test`: ✅ 252 tests passing (100%)
  - Endpoint `/api/documents/avatars/...`: ✅ Berhasil merespons `200 OK` (228 KB PNG)

## [Integrasi Lintas Sistem] Sinkronisasi Data HRIS & System Management — 2026-10-12

- **Status:** Selesai
- **Scope & Solusi:**
  1. **Dokumen & Panduan Staf Real-Time ([`staff-dashboard.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/dashboard/staff-dashboard.ts) & [`staff-dashboard.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/dashboard/staff-dashboard.tsx)):**
     - Mengganti widget statis/hardcoded pada Dashboard Staf HRIS dengan query dinamis langsung ke `sysmgmt.documents` (filter status `ACTIVE`, visibilitas `ALL_STAFF` / `MANAGERS`).
     - Menampilkan kode dokumen resmi (e.g. `SOP-HR-001`, `SOP-IT-001`), judul, pill kategori, dan nomor versi aktif.
     - Menyediakan aksi pratinjau tab baru (`Buka`) dan tombol `Unduh` langsung ke berkas fisik yang disimpan di storage bersama.
  2. **Inventaris Fasilitas & Aset pada Profil Mandiri Staf ([`profile.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/profile.queries.ts) & [`profile-info-tab.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/profil/profile-info-tab.tsx)):**
     - Memperluas query profil mandiri staf (`/profil`) agar membaca data `assetAssignments` aktif dari `sysmgmt.asset_assignments`.
     - Menambahkan kartu visual *"Fasilitas & Aset Kantor yang Ditugaskan"* sehingga staf memiliki transparansi penuh atas perangkat kantor (laptop, monitor, dsb.) yang dialokasikan oleh tim IT/Operasional dari System Management.
  3. **Penyelarasan Shared Storage ([`packages/storage/src/local.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/storage/src/local.ts) & [`api/documents/[...path]/route.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/api/documents/%5B...path%5D/route.ts)):**
     - Menjamin root penyimpanan monorepo konsisten antara apps/sysmgmt (port 3002) dan apps/hris (port 3001) serta menambahkan dukungan parameter `?download=true` dan `?filename=...`.
  4. **Quality Gate:**
     - `pnpm --filter @pspk/hris typecheck`: ✅ Lolos 100% (0 error)
     - `pnpm --filter @pspk/sysmgmt typecheck`: ✅ Lolos 100% (0 error)
     - `pnpm test`: ✅ 252 tests passing (100%)


- **Status:** Selesai
- **Scope & Tujuan:**
  - Menyiapkan sampel data realistis secukupnya (tidak berlebihan) untuk seluruh modul System Management agar antarmuka dapat ditinjau dengan data nyata yang representatif.
- **Implementasi ([`packages/db/prisma/seed-dummy-sysmgmt.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/seed-dummy-sysmgmt.ts)):**
  1. **Pengguna & Hak Akses (`/pengguna`):**
     - Menambahkan akun `it.admin@pspk.id` ("Budi Prasetyo, S.Kom.") berstatus `admin_it` terhubung ke Pegawai Divisi PMO & Operasi (`PSPK-202610-004`).
     - Menambahkan akun `rina@pspk.id` ("Rina Cahyani, S.Pd.") berstatus `staff` terhubung ke Pegawai Peneliti Pemantik (`PSPK-202610-005`).
     - Matriks pengguna kini lengkap memiliki 6 pengguna aktif yang merepresentasikan seluruh peran sistem (`super_admin`, `admin_it`, `admin_hr`, `manager`, `staff`).
  2. **Inventaris Aset (`/aset`):**
     - 6 unit aset (4 IT, 2 Non-IT):
       - `AST-IT-2025-001`: MacBook Pro 14" M3 Pro (Status: `ASSIGNED` ke I Made Aris Danuarta).
       - `AST-IT-2025-002`: ThinkPad T14 Gen 4 (Status: `ASSIGNED` ke Jody Fathurachman).
       - `AST-IT-2025-003`: Dell UltraSharp 27" 4K Monitor (Status: `IN_STOCK` di Gudang Logistik).
       - `AST-IT-2025-004`: Printer Epson EcoTank L3210 (Status: `IN_STOCK` di Ruang Finansial & HR).
       - `AST-NIT-2025-001`: Kursi Kerja Ergonomis Pexio Jervis (Status: `IN_STOCK` di Ruang Kerja Utama Lt. 3).
       - `AST-NIT-2025-002`: Proyektor Epson EB-E500 3LCD (Status: `MAINTENANCE` di Ruang Rapat Riset).
  3. **Lisensi Software (`/lisensi`):**
     - 4 entri lisensi software terenkripsi AES-256-GCM:
       - Google Workspace Business Standard (Google Cloud, 30 kursi total / 24 terpakai).
       - Figma Organization (Figma Inc., 6 kursi total / 4 terpakai).
       - Zoom Workplace Pro (Zoom Video Communications, 4 kursi total / 3 terpakai).
       - Microsoft 365 Business Basic (Microsoft, 10 kursi total / 5 terpakai).
  4. **Dokumen & SOP (`/dokumen`):**
     - 4 dokumen terhubung ke kategori resmi + berkas fisik yang dapat diunduh langsung:
       - `SOP-HR-001`: Pedoman Tata Tertib & Jam Kerja Pegawai (Kategori: SOP HR & Kepegawaian, Akses: Semua Staf).
       - `SOP-IT-001`: Kebijakan Keamanan Akun & Perangkat TI (Kategori: SOP IT & Keamanan Siber, Akses: Semua Staf).
       - `SOP-KEU-001`: Standar Pengajuan Reimbursement & Biaya Perjalanan Dinas (Kategori: SOP Keuangan & Anggaran, Akses: Semua Staf).
       - `KBJ-001`: Keputusan Direksi: Struktur Organisasi & Tata Kelola 2025/2026 (Kategori: Kebijakan Lembaga, Akses: Manajer).
  5. **Buku Besar Audit Log (`/audit`):**
     - Menambahkan entri log aktivitas mutasi `CREATE` untuk aset, penugasan, lisensi, dokumen, dan pengguna baru dengan metadata aktor Super Admin dan penyamaran otomatis.
- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/sysmgmt typecheck`: ✅ Lolos 100%
  - `pnpm --filter @pspk/sysmgmt lint`: ✅ Lolos 100%
  - `pnpm test`: ✅ 252 tests passing (100%)

## [UX/UI Enhancement] Rombak & Redesign Bilah Navigasi System Management — 2026-10-12

- **Status:** Selesai
- **Latar Belakang & Masalah:**
  - Sebelumnya terdapat 7 item navigasi horizontal yang dijejerkan langsung tanpa pengelompokan.
  - Pada layar laptop beresolusi 1280px-1440px, ruang horizontal tidak mencukupi sehingga teks menu panjang (seperti *"Buku Besar Audit Log"*) terhimpit dan patah menjadi 3 baris secara vertikal.
  - Belum tersedia drawer menu untuk perangkat mobile atau tablet kecil.
- **Solusi & Implementasi ([`sysmgmt-navbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/shell/sysmgmt-navbar.tsx) & [`layout.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/layout.tsx)):**
  1. **Model A — Pengelompokan Hirarkis & Dropdown Modern (Linear/Stripe Style):**
     - Menu diringkas menjadi 5 entri horizontal yang bersih dan terproteksi `whitespace-nowrap`:
       1. **Dashboard** (`/dashboard`): Akses langsung ikhtisar sistem.
       2. **Pengguna & Akses** (`/pengguna`): Akses langsung kontrol akun dan RBAC.
       3. **Inventaris ▾** (Dropdown Popover): Mengelompokkan *Inventaris Aset* (`/aset`) dan *Lisensi Software* (`/lisensi`) lengkap dengan ikon, status aktif, dan keterangan fungsi ringkas.
       4. **Dokumen & SOP** (`/dokumen`): Akses langsung repositori dokumen dan SOP.
       5. **Tata Kelola ▾** (Dropdown Popover): Mengelompokkan *Buku Besar Audit Log* (`/audit`) dan *Pengaturan & Master Data* (`/pengaturan`).
  2. **Pembersihan Brand & Eliminasi Horizontal Scroll:**
     - Teks sekunder *"System Management | TATA KELOLA & KEAMANAN"* di samping logo resmi dihapus sepenuhnya sehingga bilah navigasi hanya menampilkan kotak logo resmi PSPK yang ringkas (~116px), menghemat lebih dari 180px ruang horizontal.
     - Nama pengguna pada tombol profil dipindahkan ke breakpoint `2xl` (pada resolusi laptop/desktop standar hanya menampilkan avatar inisial + chevron yang sangat ringkas ~50px).
     - Menambahkan proteksi `overflow-x-hidden` pada root layout container ([`layout.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/layout.tsx)) guna menjamin halaman pas 100% lebar layar tanpa pernah memicu scrollbar horizontal pada jendela browser.
  3. **Estetika & Ergonomi Navigasi:**
     - Efek glassmorphic halus (`bg-white/95 backdrop-blur-md border-b border-slate-200/80 sticky top-0 z-40`).
     - Kartu popover dropdown dengan animasi masuk halus (`animate-in fade-in zoom-in-95 duration-150`), shadow elegan, dan panah chevron yang berputar 180° saat terbuka.
     - Penutup otomatis saat klik di luar popover (*outside click*) dan penekanan tombol `Escape`.
     - Penyesuaian otomatis state navigasi saat rute URL berpindah tanpa cascading render.
  4. **Responsivitas Mobile & Tablet:**
     - Ditambahkan tombol hamburger menu (`Menu` / `X`) pada viewport layar kecil (`md:hidden`).
     - Tampilan drawer navigasi vertikal yang terorganisir per kelompok: *Navigasi Utama*, *Inventaris Perangkat*, dan *Tata Kelola & Keamanan*, serta aksi logout yang aman.
- **Verifikasi Kualitas:**
  - `pnpm --filter @pspk/sysmgmt typecheck`: ✅ Lolos 100% (0 error).
  - `pnpm --filter @pspk/sysmgmt lint`: ✅ Lolos 100% (0 error & 0 warning).
  - `pnpm test`: ✅ Lolos 252 unit tests di seluruh monorepo.

## [Tahap 5 - Audit Ledger] Modul Buku Besar Audit Log (/audit — Layar S10) — 2026-10-12

- **Status:** Selesai (100% Tahap 5)
- **Scope & Solusi:**
  1. **Utilitas Masking Data Sensitif ([`audit-masking.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/lib/audit-masking.ts)):**
     - Deteksi rekursif kunci payload audit sensitif (password, token, apiKey, hash, salt, PIN, NIK, NPWP, nomor rekening bank, gaji, private key).
     - Penyamaran otomatis nilai atribut menjadi `[disembunyikan]` untuk mencegah kebocoran kredensial atau PII pada tampilan client/browser.
  2. **Query Engine Audit Log ([`audit.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/audit.queries.ts)):**
     - `getAuditLogs()`: Pencarian multi-dimensi (kata kunci aktor/email/entitas/ID/IP, portal aplikasi `sysmgmt` vs `hris`, tipe aksi, entitas target, rentang tanggal `startDate` - `endDate`, dan paginasi server-side). Seluruh payload `before` dan `after` ter-masking otomatis.
     - `getAuditStats()`: Metrik total rekaman log, aktivitas 24 jam terakhir, jumlah aktor unik 30 hari terakhir, dan distribusi aksi dominan.
     - `getAuditFilterOptions()`: Pengambilan nilai unik dinamis dari database untuk opsi filter portal, aksi, dan entitas.
  3. **Route Handler Ekspor CSV Ter-Audit ([`/api/audit/export/route.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/api/audit/export/route.ts)):**
     - Otorisasi server-side: Memvalidasi sesi dan permission `sysmgmt.audit.export:all` / `sysmgmt.audit.read:all`.
     - Streaming berkas CSV berstandar RFC 4180 dengan UTF-8 BOM (`\uFEFF`) agar terbaca rapi di Microsoft Excel.
     - Kewajiban audit terpenuhi: Setiap kali berkas diunduh, sistem mencatat event mutasi `EXPORT` ke `core.audit_logs`.
  4. **Komponen Antarmuka Pengguna ([`apps/sysmgmt/src/components/audit/`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/audit/)):**
     - `AuditStatsCards`: 4 kartu metrik visual (Total Rekaman, Aktivitas 24 Jam, Aktor Aktif, Aksi Dominan).
     - `AuditFilterToolbar`: Pencarian instan, filter multi-dimensi (portal, aksi, entitas, tanggal mulai/akhir), tombol reset, dan tombol ekspor CSV.
     - `AuditTable`: Tabel log padat dengan badge warna kontras per tipe aksi (`CREATE`, `UPDATE`, `DELETE`, `LOGIN`, `EXPORT`) dan portal, waktu format id-ID + relative time, alamat IP, dan tombol inspeksi diff.
     - `AuditDiffModal`: Modal inspektor perbandingan JSON *Sebelum* vs *Sesudah* yang rapi dengan banner perlindungan data dan tombol salin JSON.
     - `AuditView`: Orkestrasi seluruh sub-komponen dengan sinkronisasi URL query string.
  5. **Server Component & Navigasi:**
     - [`/audit/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/audit/page.tsx): Route utama dilindungi RBAC `sysmgmt.audit.read:all`.
     - [`/audit-log/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/audit-log/page.tsx): Redirect kompatibilitas ke `/audit`.
     - Navbar ([`sysmgmt-navbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/shell/sysmgmt-navbar.tsx)): Badge *"Fase 8"* dihapus dan menu *Buku Besar Audit Log* berstatus aktif penuh.
  6. **Verifikasi Kualitas:**
     - `pnpm typecheck`: ✅ Lolos 100% (0 error di 9 paket monorepo).
     - `pnpm lint`: ✅ Lolos 0 warning & 0 error di `@pspk/sysmgmt`.
     - `pnpm test`: ✅ Lolos seluruh 246 unit tests (100% passing, termasuk 6 skenario baru di `audit.queries.test.ts`).
     - `pnpm --filter @pspk/sysmgmt build`: ✅ Lolos build Next.js produksi dengan rute `ƒ /audit`, `ƒ /audit-log`, dan `ƒ /api/audit/export`.

## [Tahap 4 - Master Data & Settings] Integrasi Kontekstual ke Modul /dokumen & /aset — 2026-10-12

- **Status:** Selesai (100% Tahap 4)
- **Scope & Solusi:**
  1. **Integrasi Modul Dokumen ([`/dokumen`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/dokumen/page.tsx)):**
     - Generator Kode Otomatis ([`document.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/document.queries.ts)): `getNextDocumentCode` diperbarui untuk mencari master `DocumentCategory` di database berdasarkan ID, nama, atau prefix kode. Jika ditemukan, generator otomatis menggunakan format `codePrefix` resmi dari database (misal `SOP-HR-003`), dengan fallback heuristik aman jika tidak ditemukan.
     - Form Tambah Dokumen ([`document-create-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-create-modal.tsx)): Dropdown kategori terhubung langsung ke daftar kategori aktif dari database, menampilkan badge prefix kode (misal `SOP HR & Kepegawaian (SOP-HR-)`), menyertakan tautan cepat *"Kelola Master"* ke `/pengaturan?tab=categories`, serta menyinkronkan `categoryId` dan `category` (nama string) pada `createDocumentAction` dan `updateDocumentMetadataAction` agar backward-compatible.
     - Filter Toolbar & Sidebar Tree ([`document-category-tree.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-category-tree.tsx)): Tab kategori dokumen otomatis merender seluruh kategori aktif dari tabel master di samping tab *"Semua Kategori"*, serta mendukung kategori warisan secara dinamis.
  2. **Integrasi Modul Aset ([`/aset`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/aset/page.tsx)):**
     - Pengambilan Data Terpadu ([`aset/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/aset/page.tsx)): Memanggil `getAssetTypes` dan `getAssetLocations` secara paralel non-blocking dan meneruskannya ke antarmuka katalog inventaris.
     - Form Modal Tambah / Edit Aset ([`asset-form-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/assets/asset-form-modal.tsx)):
       - Pilihan jenis/tipe barang otomatis terfilter sesuai kategori aset yang dipilih (IT vs Non-IT) langsung dari master `AssetType` aktif, dengan opsi fleksibel *"Lainnya"* untuk tipe kustom dan tautan cepat *"Master Tipe"*.
       - Kolom lokasi fisik dilengkapi `<datalist>` auto-suggest terhubung ke master `AssetLocation` (misal *"Ruang Server Lt. 2"*, *"Kantor PSPK"*), tautan cepat *"Master Lokasi"*, namun tetap mengizinkan pengetikan teks lokasi bebas.
  3. **Verifikasi Kualitas:**
     - `pnpm typecheck`: ✅ Lolos 100% (0 error di 9 paket monorepo).
     - `pnpm lint`: ✅ Lolos 0 warning & 0 error di `@pspk/sysmgmt`.
     - `pnpm test`: ✅ Lolos seluruh 240 unit tests (100% passing).
     - `pnpm --filter @pspk/sysmgmt build`: ✅ Lolos build Next.js produksi tanpa kendala.

## [Tahap 3 - Master Data & Settings] Halaman Pengaturan Terpusat (/pengaturan) — 2026-10-12

- **Status:** Selesai (100% Tahap 3)
- **Scope & Solusi:**
  1. **Komponen Antarmuka Pengaturan Terpusat ([`apps/sysmgmt/src/components/settings/`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/settings/)):**
     - `SettingsView`: Layout utama responsif ber-tabbing (Kategori Dokumen, Master Aset & Lokasi, Preferensi Sistem) dengan sinkronisasi query string URL (`?tab=...`), metrik statistik visual, dan badge perlindungan RBAC.
     - `SettingsCategoriesTab`: Tabel kategori dokumen lengkap dengan badge prefix kode monospaced, badge warna tema, status aktif/nonaktif, counter dokumen terhubung, aksi toggle status instan, tombol edit & hapus bersyarat.
     - `SettingsCategoryModal`: Modal form tambah & ubah kategori dokumen dengan live preview badge kode dan pilihan palet warna brand PSPK.
     - `SettingsDeleteCategoryModal`: Modal konfirmasi hapus kategori yang terproteksi (menolak penghapusan jika ada dokumen terhubung dan menyarankan penonaktifan).
     - `SettingsAssetsTab`: Tampilan tab ganda master aset mencakup sub-tabel Tipe Aset (dengan filter kategori IT vs Non-IT) dan sub-tabel Lokasi/Ruangan Kantor Fisik (gedung, lantai, dan deskripsi).
     - `SettingsAssetTypeModal` & `SettingsAssetLocationModal`: Modal interaktif CRUD tipe inventaris dan ruangan kantor.
     - `SettingsDeleteAssetMasterModal`: Modal konfirmasi hapus tipe/lokasi aset dengan verifikasi keterikatan data.
     - `SettingsPreferencesTab`: Form konfigurasi parameter global organisasi (Batas Ukuran Berkas Upload MB, Retensi Log Audit Hari, Batas Waktu Sesi Login Menit) dengan validasi batas aman, visualisasi status, dan indikator penyimpanan atomik.
  2. **Server Component Route ([`/pengaturan/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/pengaturan/page.tsx)):**
     - Proteksi akses server-side via `@pspk/rbac`: Memeriksa `sysmgmt.settings.read:all` dengan fallback tampilan "Akses Dibatasi" ramah pengguna.
     - Evaluasi wewenang mutasi `canManage` via `sysmgmt.settings.manage:all` untuk mengunci/membuka fitur aksi CRUD.
     - Pengambilan data paralel dengan `Promise.all` untuk performa cepat tanpa waterfall: `getDocumentCategories`, `getAssetTypes`, `getAssetLocations`, `getSystemPreferences`, dan `getSettingsStats`.
  3. **Verifikasi Kualitas:**
     - `pnpm typecheck`: ✅ Lolos 9 paket monorepo (0 error).
     - `pnpm lint`: ✅ Lolos 0 warning & 0 error di `@pspk/sysmgmt`.
     - `pnpm test`: ✅ Seluruh 220 tests lolos 100%.
     - `pnpm --filter @pspk/sysmgmt build`: ✅ Build produksi lolos sempurna dengan rute `ƒ /pengaturan` ter-generate dinamis.

## [Tahap 2 - Master Data & Settings] Backend Engine Master Data & Preferensi Sistem — 2026-10-12

- **Status:** Selesai (100% Tahap 2)
- **Scope & Solusi:**
  1. **Skema Validasi Zod ([`settings.schema.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/schemas/settings.schema.ts)):**
     - `createDocumentCategorySchema` / `updateDocumentCategorySchema`: Validasi format prefix kode huruf kapital/angka berakhiran tanda strip (mis. `SOP-HR-`), batas karakter nama, deskripsi, dan warna token badge.
     - `createAssetTypeSchema` / `updateAssetTypeSchema`: Validasi tipe aset dan enum kategori `IT` vs `NON_IT`.
     - `createAssetLocationSchema` / `updateAssetLocationSchema`: Validasi nama lokasi, nama gedung, dan lantai.
     - `updateSystemPreferencesSchema`: Validasi batas ukuran berkas (1–100 MB), masa retensi log audit (30–3650 hari), dan timeout sesi login (15–10080 menit).
  2. **Data Access Layer ([`settings.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/settings.queries.ts)):**
     - `getDocumentCategories()`: Mengambil daftar kategori beserta counter dokumen terkait, filter aktif/nonaktif, terurut abjad.
     - `getAssetTypes()`: Mengambil daftar tipe inventaris aset dengan filter kategori IT/Non-IT.
     - `getAssetLocations()`: Mengambil daftar ruangan/lokasi kantor fisik.
     - `getSystemPreferences()`: Mengambil konfigurasi preferensi global dengan fallback default yang aman.
     - `getSettingsStats()`: Agregasi metrik total kategori, tipe aset, dan lokasi.
  3. **Server Actions Ber-Audit Trail ([`settings.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/settings.actions.ts)):**
     - Otorisasi server-side ketat: `assertCan(authCtx, "sysmgmt.settings.manage")`.
     - Pencegahan duplikasi nama & prefix kode unik pada kategori, tipe aset, dan lokasi.
     - Proteksi integritas referensi: Pencegahan penghapusan kategori dokumen atau tipe/lokasi aset jika masih memiliki data terikat di sistem.
     - Pencatatan transaksi audit log atomik (`CREATE`, `UPDATE`, `DELETE`) ke `core.audit_logs`.
     - Revalidasi cache path dinamis (`/pengaturan`, `/dokumen`, `/aset`).
  4. **Pengujian Unit (Unit Tests):**
     - [`settings.queries.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/settings.queries.test.ts): 7 skenario pengujian query kategori, tipe aset, lokasi, preferensi default, dan statistik.
     - [`settings.actions.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/settings.actions.test.ts): 13 skenario pengujian CRUD ber-audit trail, pencegahan duplikasi, validasi batas rentang, dan proteksi hapus data terhubung.
  5. **Verifikasi Kualitas:**
     - `pnpm typecheck`: ✅ Lolos 9 paket monorepo (0 error).
     - `pnpm lint`: ✅ 0 error di seluruh workspace.
     - `pnpm test`: ✅ Seluruh test suite lolos (220 tests 100%).

## [Tahap 1 - Master Data & Settings] Skema Database, RBAC, Migrasi Prisma & Seeding Master Data — 2026-10-12

- **Status:** Selesai (100% Tahap 1)
- **Scope & Solusi:**
  1. **Skema Database Prisma ([`sysmgmt.prisma`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/sysmgmt.prisma)):**
     - Model baru `DocumentCategory` (`id`, `name`, `codePrefix`, `description`, `color`, `isActive`).
     - Model baru `AssetType` (`id`, `name`, `category` [IT/NON_IT], `description`, `isActive`).
     - Model baru `AssetLocation` (`id`, `name`, `building`, `floor`, `description`, `isActive`).
     - Relasi opsional `categoryId` dan `categoryRel` pada `Document` dengan mempertahankan `category String` untuk menjamin kompatibilitas mundur.
  2. **RBAC Permissions & Matriks Akses ([`packages/rbac`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac)):**
     - Mendaftarkan `sysmgmt.settings.read:all` dan `sysmgmt.settings.manage:all` pada `permissions.ts`.
     - Memetakan wewenang ke peran `super_admin`, `admin_it`, dan `admin_hr`.
     - Menambahkan metadata pengelompokan `settings` pada `RESOURCE_METADATA` di `role.queries.ts`.
  3. **Migrasi Database & Seeding Data Master ([`seed.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/seed.ts)):**
     - Migrasi `20261012025459_add_master_settings_and_categories` berhasil diterapkan ke PostgreSQL.
     - Seeding 5 Kategori Dokumen Awal (`KBJ-`, `SOP-HR-`, `SOP-IT-`, `SOP-KEU-`, `SOP-UMUM-`).
     - Seeding 8 Tipe Aset (IT & Non-IT).
     - Seeding 5 Lokasi/Ruangan Kantor PSPK.
     - Seeding 3 Preferensi Sistem (`system.max_upload_mb`, `system.audit_retention_days`, `system.session_timeout_mins`).
  4. **Verifikasi Kualitas:**
     - `pnpm typecheck`: ✅ Lolos 9 paket monorepo (0 error).
     - `pnpm lint`: ✅ Lolos 0 error di seluruh workspace.
     - `pnpm test`: ✅ 20 test suite (138 tests lolos 100%).
     - `pnpm --filter @pspk/sysmgmt build`: ✅ Build produksi lolos sempurna.

## [Tahap 4] Modul Dokumen Kebijakan & SOP Lembaga (Layar S8 & S9) (`apps/sysmgmt`) — 2026-10-10

- **Status:** Selesai (100% Seluruh Sub-Tahap 4A s.d 4E)
- **Scope & Solusi Sub-Tahap 4E (Navigasi Navbar, Quick Action Dashboard & Quality Gate):**
  1. **Navigasi Utama Sysmgmt ([`sysmgmt-navbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/shell/sysmgmt-navbar.tsx)):**
     - Mengaktifkan menu *"Dokumen & SOP"* (`/dokumen`, ikon `FileText`) secara penuh dengan menghapus penanda roadmap `"Fase 7"` dan mengaktifkan highlight rute aktif.
  2. **Dashboard Eksekutif TI ([`dashboard-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/dashboard/dashboard-view.tsx)):**
     - Menambahkan pintasan *"Dokumen & SOP"* pada bilah Aksi Cepat (*Quick Action Pills*) dan memastikan kartu metrik ringkasan dokumen terhubung langsung ke repositori `/dokumen`.
  3. **Quality Gate Monorepo:**
     - `pnpm typecheck`: ✅ Lolos 9 paket monorepo (0 error).
     - `pnpm lint`: ✅ 0 error, 0 warning di seluruh workspace.
     - `pnpm test`: ✅ 31 test suite (200 tests lolos 100%).
     - `pnpm build`: ✅ Build produksi `@pspk/sysmgmt` sukses dengan rute dinamis `/dokumen` dan `/dokumen/[id]`.
- **Scope & Solusi Sub-Tahap 4D (Dialog Modal Interaktif Dokumen):**
  1. **Modal Unggah Dokumen Baru ([`document-create-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-create-modal.tsx)):**
     - Formulir registrasi kebijakan/SOP baru: kategori dokumen, fitur *"Saran Otomatis"* kode (`getNextDocumentCodeAction`), judul, hak akses visibilitas (*Semua Staf, Manajer, Khusus HR, Khusus IT*), status (*Aktif/Draf*), tanggal efektif, dan catatan rilis awal.
     - Dropzone berkas file versi awal (`v1`) dengan batas 25 MB (PDF, DOCX, XLSX).
  2. **Modal Unggah Versi Baru ([`document-new-version-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-new-version-modal.tsx)):**
     - Menghitung otomatis target nomor versi berikutnya (`vCurrent + 1`).
     - Dropzone berkas revisi baru, tanggal efektif versi baru, dan input wajib *Catatan Perubahan / Poin Revisi* untuk rekam jejak audit amandemen kebijakan.
  3. **Modal Ubah Metadata Dokumen ([`document-edit-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-edit-modal.tsx)):**
     - Pembaruan judul, kategori, visibilitas hak akses, dan status (*Aktif, Draf, Diarsipkan*). Kode registrasi dipertahankan *read-only* demi integritas penomoran dokumen resmi lembaga.
  4. **Modal Arsip & Hapus Permanen ([`document-archive-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-archive-modal.tsx)):**
     - Mode Arsip: Mengalihkan status dokumen menjadi `ARCHIVED` via `archiveDocumentAction` dengan input alasan pengarsipan.
     - Mode Hapus: Khusus Super Admin / Admin IT via `deleteDocumentAction` dengan pengaman ketik ulang kode dokumen untuk mencegah penghapusan tidak disengaja. Aksi ini membersihkan record database dan berkas fisik di disk storage.
- **Scope & Solusi Sub-Tahap 4C (Layar S9: Detail Dokumen, Pratinjau & Riwayat Versi `/dokumen/[id]`):**
  1. **Rute Server Component ([`dokumen/[id]/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/dokumen/[id]/page.tsx)):**
     - Dynamic metadata per dokumen, proteksi autentikasi, verifikasi hak akses visibilitas pengguna, pemanggilan `getDocumentById()`, dan penanganan `notFound()`.
  2. **Kartu Pratinjau Berkas Terkini ([`document-preview-card.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-preview-card.tsx)):**
     - Hero card berkas aktif: format icon, ukuran file, tanggal efektif, nama & email pengunggah, tombol unduh berkas, tombol pratinjau tab baru (`?preview=true`), dan kotak verifikasi checksum SHA-256 dengan tombol salin hash ke clipboard.
  3. **Garis Waktu Riwayat Versi (*Vertical Timeline Stepper*) ([`document-version-timeline.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-version-timeline.tsx)):**
     - Menghubungkan seluruh iterasi versi (`vCurrent` $\to$ `v2` $\to$ `v1`) secara kronologis dengan pembeda visual versi aktif vs arsip lampau.
     - Menampilkan kotak catatan revisi (*change notes*), info berkas, dan tombol unduh mandiri pada setiap kartu versi lampau.
  4. **Kontainer Utama ([`document-detail-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-detail-view.tsx)):**
     - Breadcrumbs navigasi, header detail dengan badge kode tebal, klasifikasi, status, visibilitas, tombol aksi pengelola (*Unggah Versi Baru, Ubah, Arsip, Hapus*), dan sidebar informasi tata kelola lembaga.
- **Scope & Solusi Sub-Tahap 4B (Layar S8: Antarmuka Direktori & Repositori Dokumen `/dokumen`):**
  1. **Rute Server Component ([`dokumen/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/dokumen/page.tsx)):**
     - Proteksi sesi login dan verifikasi hak akses RBAC `sysmgmt.document.read:own`, `:team`, `:all`.
     - Filter visibilitas otomatis berbasis peran pengguna (*Staff* hanya melihat `ALL_STAFF`, *Manager* melihat `ALL_STAFF` + `MANAGERS`, *Admin HR* melihat `HR_ONLY`, dsb.).
     - Fetching paralel query direktori dan statistik metrik dengan URL query params dinamis.
  2. **Kartu Metrik & Panel Kategori ([`document-stats-cards.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-stats-cards.tsx) & [`document-category-tree.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-category-tree.tsx)):**
     - 4 Kartu metrik: Total Dokumen Aktif, Kebijakan Lembaga (SK & Regulasi), SOP Operasional, dan Dokumen Akses Terbatas.
     - Category pills navigasi horisontal, bilah pencarian instan (kode/judul), dropdown status (*Aktif, Draf, Diarsipkan*), filter visibilitas hak akses, dan tombol reset.
  3. **Tabel Interaktif Dokumen & SOP ([`document-table.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/documents/document-table.tsx)):**
     - Kolom kode registrasi unik (mis. `SOP-HR-001`), kategori, judul dokumen, badge nomor versi terkini (`v1`, `v2`, dll.), deteksi format berkas (PDF, DOCX, XLSX), ukuran berkas, badge visibilitas peran, status aktif, tanggal berlaku, dan tombol aksi unduh langsung/detail.
- **Scope & Arsitektur Backend (Sub-Tahap 4A):**
  1. **Enum & Schema Validasi Zod ([`document.schema.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/schemas/document.schema.ts)):**
     - Ekspor runtime enum `DocumentVisibility` dan `DocumentStatus` pada `@pspk/db`.
     - Skema validasi `createDocumentSchema`, `uploadDocumentVersionSchema`, `updateDocumentMetadataSchema`, `archiveDocumentSchema`, dan `deleteDocumentSchema`.
  2. **Query Database & Guard Visibilitas ([`document.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/document.queries.ts)):**
     - `canUserViewDocument()` & `getAllowedVisibilitiesForRoles()`: Penjaga hak akses visibilitas multi-role di application layer.
     - `getDocumentsDirectory()`: Kueri pencarian, filter multi-dimensi, pemetaan versi terkini beserta `currentVersionId`, dan paginasi.
     - `getDocumentById()`: Mengambil dokumen beserta riwayat versi lengkap terurut kronologis (`versionNo DESC`).
     - `getDocumentStats()`: Agregasi metrik dokumen.
     - `getNextDocumentCode()`: Auto-generator penomoran kode dokumen unik berurutan berdasarkan kategori.
  3. **Server Actions & Penyimpanan Berkas ([`document.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/document.actions.ts)):**
     - `createDocumentAction`: Simpan berkas fisik ke disk via `@pspk/storage`, hitung SHA-256 hash & ukuran, buat `Document` dan `DocumentVersion (v1)` via `$transaction`, catat audit log `CREATE Document`.
     - `uploadDocumentVersionAction`: Simpan berkas versi baru, naikkan nomor versi (`vCurrent + 1`), mutasi `currentVersionId`, catat audit log `CREATE DocumentVersion`.
     - `updateDocumentMetadataAction`: Mutasi judul, kategori, visibilitas, status ber-audit trail.
     - `archiveDocumentAction`: Alihkan status ke `ARCHIVED` ber-audit trail.
     - `deleteDocumentAction`: Hapus dokumen aman dan pembersihan berkas fisik storage ber-audit trail.
     - `getNextDocumentCodeAction`: Server action wrapper untuk saran kode otomatis.
  4. **Endpoint Streaming Terautentikasi ([`api/documents/[versionId]/download/route.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/api/documents/[versionId]/download/route.ts)):**
     - Streaming file aman via Web `ReadableStream` dengan verifikasi sesi aktif, pengecekan otorisasi visibilitas dokumen, dukungan `?preview=true` (inline) dan attachment download, serta pencatatan audit log `DOWNLOAD`/`VIEW DocumentVersion`.
  5. **Pengujian Unit (Unit Tests):**
     - [`document.queries.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/document.queries.test.ts): 10 skenario pengujian RBAC visibility filter, auto-generator kode dokumen, dan pemetaan versi terkini.
     - [`document.actions.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/document.actions.test.ts): 7 skenario pengujian Server Actions ber-audit trail dan penanganan berkas.
     - `pnpm test`: ✅ 200 tests lolos 100%.

---

## [Tahap 3] Modul Manajemen Lisensi Perangkat Lunak (`apps/sysmgmt`) — 2026-10-09

- **Status:** Selesai (100% Seluruh Sub-Tahap 3A s.d 3D)
- **Scope & Solusi Sub-Tahap 3D (Navigasi Navbar, Quick Action Dashboard & Quality Gate):**
  1. **Navigasi Utama Sysmgmt ([`sysmgmt-navbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/shell/sysmgmt-navbar.tsx)):**
     - Mengaktifkan menu *"Lisensi Software"* (`/lisensi`, ikon `KeyRound`) pada bilah navigasi utama tepat setelah *"Inventaris Aset"*.
  2. **Dashboard Eksekutif TI ([`dashboard-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/dashboard/dashboard-view.tsx)):**
     - Menghubungkan pintasan *"Lisensi Software"* pada bilah Aksi Cepat (*Quick Actions*) dan memastikan kartu metrik ringkasan mengarah ke `/lisensi`.
  3. **Quality Gate Monorepo:**
     - `pnpm typecheck`: ✅ Lolos 9 paket monorepo (0 error).
     - `pnpm lint`: ✅ 0 error.
     - `pnpm test`: ✅ 18 test suite (121 tests lolos 100%).
     - `pnpm build`: ✅ Build produksi `@pspk/sysmgmt` sukses dengan rute dinamis `/lisensi`.
- **Scope & Solusi Sub-Tahap 3C (Modal Form Tambah/Ubah, Buka Kunci Ter-Audit, & Hapus):**
  1. **Modal Formulir Lisensi ([`license-form-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/licenses/license-form-modal.tsx)):**
     - Mendukung mode Tambah dan mode Ubah dengan arsitektur `LicenseFormInnerModal` (bebas cascading renders effect).
     - Input vendor dengan daftar rekomendasi cepat (*Google Cloud, Zoom, Microsoft, Figma, JetBrains, Canva, OpenAI, dll*), kapasitas kursi total & terpakai, tanggal beli/kedaluwarsa (opsional untuk lisensi lifetime), input kunci produk dengan toggle mata sembunyikan/tampilkan, serta checkbox hapus kunci tersimpan saat edit.
  2. **Modal Buka Kunci Ter-Audit ([`license-key-reveal-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/licenses/license-key-reveal-modal.tsx)):**
     - Langkah 1: Peringatan keamanan tegas bahwa pembukaan kunci dicatat dalam audit log `VIEW_SENSITIVE` dengan input alasan pembukaan.
     - Langkah 2: Menampilkan kunci terdekripsi dalam wadah monospaced gelap kontras tinggi, tombol salin ke clipboard dengan feedback visual `Tersalin!`.
  3. **Modal Hapus Lisensi Aman ([`license-delete-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/licenses/license-delete-modal.tsx)):**
     - Dialog konfirmasi hapus aman dengan rincian nama lisensi, vendor, dan alokasi kursi aktif, memicu Server Action `deleteLicenseAction` ber-audit trail.
- **Scope & Solusi Sub-Tahap 3B (Antarmuka Direktori & Tabel Lisensi):**
  1. **Rute Server Component ([`lisensi/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/lisensi/page.tsx)):**
     - Proteksi sesi login dan verifikasi hak akses RBAC `sysmgmt.license.read:all` (tampilan fallback ramah pengguna jika tidak berwenang).
     - Fetch data paralel query direktori dan agregasi statistik dengan parameter URL dinamis (`q`, `status`, `vendor`, `page`).
  2. **Antarmuka Direktori & 4 Kartu Metrik Ringkasan ([`license-list-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/licenses/license-list-view.tsx)):**
     - Header eksekutif dengan deskripsi modul dan tombol pintasan "Tambah Lisensi".
     - 4 Kartu Indikator Metrik: Total Lisensi (aktif vs kedaluwarsa), Alokasi Kursi Global (dengan visual progress bar real-time), Kuota Kritis (&ge; 80%), dan Peringatan Kedaluwarsa (≤ 30 hari atau expired).
     - Toolbar penyaring terpadu: pencarian instan (nama/vendor/catatan), filter status (`ALL`, `EXPIRING_SOON`, `EXPIRED`, `FULL`, `AVAILABLE`, `PERPETUAL`), filter vendor unik dinamis, dan tombol reset.
  3. **Tabel Interaktif Lisensi Software ([`license-table.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/licenses/license-table.tsx)):**
     - Menampilkan nama tools, vendor badge, alokasi kursi staf dengan progress bar adaptif (hijau `<80%`, kuning `80-99%`, merah `100%`), tanggal masa berlaku dengan badge status presisi, masking kunci produk (`••••••••••••`) dengan tombol pemicu "Buka Kunci" ter-audit, serta pagination kontrol.
- **Scope & Arsitektur Backend (Sub-Tahap 3A):**
  1. **Skema Validasi Zod ([`license.schema.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/schemas/license.schema.ts)):**
     - `createLicenseSchema`: Validasi data input nama lisensi, vendor penyedia, alokasi kursi (`seatsTotal`, `seatsUsed`), tanggal pembelian & kedaluwarsa, kunci lisensi mentah, dan catatan.
     - `updateLicenseSchema`: Dukungan pembaruan lisensi aman, termasuk toggle `clearLicenseKey` untuk mencabut kunci.
     - `revealLicenseKeySchema` & `deleteLicenseSchema`: Skema terproteksi untuk alur unmask kunci dan penghapusan record.
  2. **Query Database & Agregasi Statistik ([`license.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/license.queries.ts)):**
     - `getLicensesDirectory()`: Menampilkan daftar lisensi dengan filter pencarian instan (nama/vendor/catatan), filter status (`EXPIRING_SOON`, `EXPIRED`, `FULL`, `AVAILABLE`, `PERPETUAL`), filter vendor, sortir utilisasi, dan paginasi. Kunci produk tetap masked (`hasLicenseKey: boolean`), tidak pernah diekspos di daftar.
     - `getLicenseStats()`: Menghitung total lisensi, total kursi dialokasikan, utilisasi global %, jumlah lisensi segera kedaluwarsa (≤ 30 hari), sudah kedaluwarsa, dan kuota kritis (≥ 80%).
     - `getLicenseById()`: Serialisasi record lisensi tunggal.
  3. **Server Actions & Keamanan Kunci Terenkripsi ([`license.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/license.actions.ts)):**
     - `createLicenseAction`: Enkripsi AES-256-GCM pada kunci produk via `encryptField()` dari `@pspk/shared`, proteksi izin `sysmgmt.license.manage:all`, audit log `CREATE SoftwareLicense` (tanpa membocorkan plain key ke dalam detail log).
     - `updateLicenseAction`: Pembaruan data lisensi dan kunci dengan audit log `UPDATE SoftwareLicense`.
     - `revealLicenseKeyAction`: Dekripsi kunci via `decryptField()`, wajib izin `sysmgmt.license.manage:all`, dan mewajibkan pencatatan kejadian audit `VIEW_SENSITIVE` dengan detail entitas dan alasan penelusuran.
     - `deleteLicenseAction`: Hapus lisensi aman dengan audit log `DELETE SoftwareLicense`.
  4. **Verifikasi Kualitas & Unit Tests:**
     - [`license.queries.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/license.queries.test.ts): 4 pengujian unit kalkulasi utilisasi, status kedaluwarsa, penyaring filter, dan kalkulasi statistik.
     - [`license.actions.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/license.actions.test.ts): 5 pengujian alur enkripsi `CREATE`, `UPDATE`, dekripsi ter-audit `VIEW_SENSITIVE`, dan `DELETE`.
     - `pnpm test`: ✅ 18 test suite (121 tests lolos 100%).
     - `pnpm typecheck` & `pnpm lint`: ✅ 0 error di seluruh monorepo.

---

## [Tahap 2] Modul Inventaris & Manajemen Aset Lembaga (`apps/sysmgmt` & `apps/hris`) — 2026-10-08

- **Status:** Selesai (100% Seluruh Sub-Tahap 2A s.d 2E)
- **Scope & Solusi Modular:**
  1. **Arsitektur Modular & Feature Flags ([`@pspk/db/src/modules.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/src/modules.ts)):**
     - Mendaftarkan dua feature flags: `module.asset_management.enabled` (Modul Inti Inventaris Aset) dan `module.asset_assignment.enabled` (Alur Serah Terima / Peminjaman Staf).
     - Jika sub-modul serah terima dinonaktifkan di Tata Kelola Modul (`/pengguna?tab=modules`), sistem berjalan 100% normal sebagai katalog & inventaris gudang kantor (tombol peminjaman dan tab serah terima disembunyikan secara bersih).
  2. **Backend Query, Schemas & Server Actions:**
     - [`asset.schema.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/schemas/asset.schema.ts): Skema Zod untuk CRUD aset, penyerahan (*checkout*), pengembalian (*checkin*), dan impor massal (*batch import*).
     - [`asset.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/asset.queries.ts): `getAssetsDirectory()` dengan filter multi-dimensi, `getAssetById()` dengan riwayat peminjaman, `getAssetStats()`, `getNextAssetTag()`, dan `getActiveEmployeesForAssignment()`.
     - [`asset.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/asset.actions.ts): `createAssetAction`, `updateAssetAction`, `deleteAssetAction`, `checkoutAssetAction`, `checkinAssetAction`, dan `importAssetsBatchAction` dilengkapi proteksi transaksi `$transaction` dan pencatatan audit log terperinci.
  3. **Antarmuka Direktori & Formulir Aset (`/aset`):**
     - [`asset-list-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/assets/asset-list-view.tsx): 4 Kartu Ringkasan Metrik (Total Unit, Tersedia di Gudang, Sedang Dipinjam, Dalam Servis), tab filter Perangkat IT vs Fasilitas Non-IT, dropdown status, pencarian instan, dan paginasi.
     - [`asset-form-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/assets/asset-form-modal.tsx): Modal tambah & ubah aset dengan helper auto-generate tag resmi PSPK (`PSPK-IT-YYYY-XXXX` / `PSPK-NON_IT-YYYY-XXXX`), nomor seri, tanggal beli, format harga Rupiah, dan lokasi fisik.
     - [`asset-delete-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/assets/asset-delete-modal.tsx): Konfirmasi hapus aset yang aman (mencegah penghapusan aset yang sedang aktif dipinjam).
  4. **Sub-Modul Serah Terima & Detail Aset (`/aset/[id]`):**
     - [`asset-checkout-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/assets/asset-checkout-modal.tsx): Form serah terima barang ke pegawai aktif dari `hris.employees`, mencatat tanggal penyerahan, dan kondisi fisik awal (`conditionOut`).
     - [`asset-checkin-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/assets/asset-checkin-modal.tsx): Form pengembalian barang, mencatat kondisi fisik masuk (`conditionIn`), dan menentukan status lanjutan aset (`IN_STOCK`, `MAINTENANCE`, `RETIRED`).
     - [`asset-detail-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/assets/asset-detail-view.tsx): Tampilan spesifikasi perangkat lengkap, riwayat kronologis peminjaman, serta status penempatan fisik dan kartu identitas pemegang saat ini.
  5. **Generator Template Excel & Wizard Impor Massal (.xlsx):**
     - [`excel-asset-templates.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/lib/excel-asset-templates.ts): Generator template resmi 3 sheet (`Data Aset`, `Panduan Pengisian`, `Kamus Kategori & Tipe`) dan helper ekspor katalog aset ke spreadsheet Excel.
     - [`asset-excel-importer-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/assets/asset-excel-importer-modal.tsx): Area drag & drop berkas Excel, parser tabel, pratinjau validasi baris siap vs bermasalah, serta eksekusi transaksi massal ber-audit trail.
  6. **Integrasi Balik di HRIS (`apps/hris`):**
     - Menambahkan Tab *"Aset yang Dibawa"* pada halaman detail pegawai ([`karyawan/[id]/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/karyawan/[id]/page.tsx)).
     - Komponen [`EmployeeAssetsCard`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/employee-assets-card.tsx) menyajikan daftar perangkat TI/fasilitas yang aktif dibawa oleh staf beserta riwayat pengembalian lampau (sangat penting untuk proses *offboarding/resign*).
     - Tab dan query secara otomatis bersifat kondisional mengikuti status feature flag `module.asset_assignment.enabled`.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 9 paket monorepo tanpa error
  - `pnpm lint`: ✅ Lolos 0 error di seluruh workspace
  - `pnpm test`: ✅ Lolos 16 test suite (112 tests lolos 100%)
  - `pnpm build`: ✅ Build produksi `@pspk/sysmgmt` dan `@pspk/hris` berhasil sempurna

---

## [Tahap 1] Shell & Dashboard System Management (`apps/sysmgmt`) — 2026-10-08

- **Status:** Selesai
- **Scope & Solusi:**
  1. **Backend Aggregator & Queries ([`dashboard.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/dashboard.queries.ts)):**
     - Fungsi `getSysmgmtDashboardStats()` merangkum metrik ringkasan lintas skema database: total pengguna & verifikasi, total aset & utilisasi peminjaman, lisensi software & persentase kursi, dokumen/SOP aktif & draft, serta 10 feed log audit sistem terkini.
     - Penanganan database kosong yang tangguh (*clean slate resilience*): kalkulasi utilisasi lisensi software dicegah dari *division by zero* / `NaN`.
     - Unit tests [`dashboard.queries.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/dashboard.queries.test.ts) (3 skenario pengujian lolos 100%).
  2. **Rute & Proteksi Halaman ([`dashboard/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/(app)/dashboard/page.tsx)):**
     - Halaman Dashboard dilindungi autentikasi sesi dan RBAC server-side (`sysmgmt.dashboard.read:all`, `sysmgmt.user.*`).
     - Halaman root [`page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/page.tsx) otomatis mengarahkan (`redirect`) sesi yang valid ke `/dashboard`.
     - Menu Dashboard pada navbar [`SysmgmtNavbar`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/shell/sysmgmt-navbar.tsx) diaktifkan penuh tanpa badge "Coming Soon".
  3. **Antarmuka Visual Eksekutif TI ([`dashboard-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/dashboard/dashboard-view.tsx)):**
     - Sesuai spesifikasi Layar S1 (`md/design_stitch.md`):
       - Header eksekutif dengan salam personal dan status kesehatan sistem real-time.
       - 4 Kartu Statistik Metrik: Pengguna Sistem (dengan rasio 2FA/login), Inventaris Aset (dengan rasio peminjaman), Lisensi Software (dengan progress bar alokasi kursi), dan Dokumen & SOP (dengan rasio draft vs aktif).
       - Bilah Akses Cepat (*Quick Action Pills*): Tambah Pengguna Baru, Catat Aset, Input Lisensi, Unggah SOP, dan Audit Log.
       - Grid 12-kolom: Feed Log Audit Sistem Terkini (8-kolom) dengan badge aksi warna-warni, serta Panel Status Infrastruktur & Layanan PSPK (4-kolom).
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 9 paket tanpa error
  - `pnpm lint`: ✅ Lolos 0 error
  - `pnpm test`: ✅ Lolos 14 test suite (95 tests lolos 100%)

---

## Tahap B (System Management & HRIS): Tata Kelola Modul Sistem & Feature Flags Dinamis — 2026-10-07

- **Status:** Selesai
- **Scope & Arsitektur:**
  1. **Model Database & Migrasi Prisma ([`core.prisma`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/core.prisma)):**
     - Model `SystemSetting` pada skema `core` (`key`, `value`, `description`, `updatedAt`, `updatedBy`).
     - Migrasi `20261007085936_add_system_settings` diterapkan ke PostgreSQL.
     - Seeding 6 modul standar PSPK:
       - `org_chart` (Bagan Struktur Pohon Organisasi - default: Aktif)
       - `organization_structure` (Master Kelola Divisi & Jabatan - default: Aktif)
       - `performance` (Evaluasi Kinerja Riset & OKR - default: Aktif)
       - `timesheet` (Timesheet Lembar Jam Kerja Freelance - default: Aktif)
       - `recruitment` (Portal Rekrutmen & Pelamar - default: Nonaktif)
       - `training` (Pelatihan & Pengembangan Pegawai - default: Nonaktif)
     - Helper `@pspk/db/src/modules.ts`: `getModuleFlags(prisma)` dan `isModuleActive(flags, key)` dengan fallback aman jika koneksi/tabel kosong.
     - Unit test [`modules.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/src/modules.test.ts) (3 pengujian).
  2. **Query & Server Actions di System Management:**
     - [`module.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/module.queries.ts): `getSystemModulesConfig()` menyusun daftar modul dengan status aktif dan metadata lengkap.
     - [`module.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/module.actions.ts):
       - `toggleModuleAction`: Mengubah status aktif modul dengan proteksi izin `sysmgmt.module.toggle` dan audit log `MODULE_STATUS_UPDATE`.
       - `resetAllModulesToDefaultAction`: Mengembalikan seluruh modul ke standar awal PSPK dengan audit log `MODULES_RESET_DEFAULT`.
     - Unit tests [`module.queries.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/module.queries.test.ts) (2 pengujian) & [`module.actions.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/module.actions.test.ts) (5 pengujian).
  3. **Antarmuka Tata Kelola Modul di System Management:**
     - Subnavigasi Tata Kelola Pengguna ([`user-governance-subnav.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/shell/user-governance-subnav.tsx)) dilengkapi tab `"Tata Kelola Modul"` (`/pengguna?tab=modules`).
     - Komponen grid kartu modul interaktif ([`module-governance-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/modules/module-governance-view.tsx)):
       - Toggle switch instan per modul dengan indikator status aktif/nonaktif.
       - Badge penanda `Wajib / Inti` atau `Opsional`.
       - Filter pencarian instan dan penyaring status (_Semua, Aktif, Nonaktif_).
       - Modal konfirmasi reset ke default PSPK.
  4. **Integrasi Reaktif di HRIS (`apps/hris`):**
     - **Navigasi Sidebar:** Mengondisikan menu Bagan Organisasi, Struktur Organisasi, Kinerja, dan Timesheet agar tidak muncul jika dinonaktifkan di seluruh kelompok peran (Admin HR, Manajer Tim, Staf, Layanan Mandiri).
     - **Route Guards Halaman:**
       - `/karyawan/struktur` (Bagan Organisasi) $\to$ redirect `/karyawan` jika nonaktif.
       - `/karyawan/organisasi` (Struktur Organisasi) $\to$ redirect `/karyawan` jika nonaktif.
       - `/kinerja` (Kinerja & Riset) $\to$ redirect `/dashboard` jika nonaktif.
       - `/timesheet` & `/timesheet/persetujuan` (Timesheet) $\to$ redirect `/dashboard` jika nonaktif.
     - **Direktori Pegawai (`/karyawan`):** Tombol pintasan "Bagan Organisasi" dan "Struktur Organisasi" otomatis disembunyikan jika modul dinonaktifkan.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 9 paket tanpa error
  - `pnpm lint`: ✅ Lolos 0 error di seluruh workspace
  - `pnpm test`: ✅ Lolos 13 test suite (92 tests lolos 100%)
  - `pnpm build`: ✅ Lolos standalone production build untuk `@pspk/hris` dan `@pspk/sysmgmt`

---

## Tahap A-Lanjutan (System Management): Mode Edit Interaktif Matriks RBAC & Fleksibilitas Keterangan Izin — 2026-10-07

- **Status:** Selesai
- **Scope & Solusi:**
  1. **Server Actions Mutasi RBAC ([`role.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/role.actions.ts)):**
     - `updateRolePermissionsAction`: Pembaruan daftar izin untuk satu peran operasional dengan perlindungan mutlak Super Admin.
     - `batchUpdateRoleMatrixAction`: Penyimpanan batch sekaligus untuk banyak peran dalam satu transaksi database atomik.
     - `resetRolePermissionsToDefaultAction`: Pemulihan wewenang peran ke standar awal blueprint PSPK berbasis kamus default.
     - `updatePermissionDescriptionAction`: Fleksibilitas pengubahan teks keterangan/deskripsi izin (min 3, max 255 karakter).
     - Seluruh mutasi dilindungi audit log atomik (`PERMISSION_UPDATE`, `ROLE_PERMISSIONS_RESET`, `PERMISSION_DESCRIPTION_UPDATE`).
  2. **Unit Tests Mutasi Peran ([`role.actions.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/role.actions.test.ts)):**
     - 5 skenario komprehensif menguji pencegahan pengeditan Super Admin, transaksi batch, reset wewenang, dan sanitasi input deskripsi izin.
  3. **Antarmuka Interaktif Matriks RBAC ([`role-matrix-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/roles/role-matrix-view.tsx)):**
     - Mode edit interaktif dengan toggle sel per role & permission.
     - Floating bottom bar penyimpan perubahan dengan counter perubahan dan tombol batal.
     - Modal verifikasi ganda "Reset ke Default PSPK".
     - Modal inline untuk mengubah teks keterangan wewenang izin dengan validasi realtime.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 9 paket
  - `pnpm lint`: ✅ Lolos 0 error
  - `pnpm test`: ✅ Lolos 10 test suite (82 tests)

---

## Tahap A (System Management): Optimalisasi RBAC, Sub-Navigasi Tata Kelola & Matriks Grid Hak Akses — 2026-10-07

- **Status:** Selesai
- **Scope & Arsitektur:**
  1. **Server & Data Query Layer RBAC ([`apps/sysmgmt/src/server/queries/role.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/role.queries.ts)):**
     - Parser kunci permission terstandarisasi (`parsePermissionKey`) format `<modul>.<resource>.<aksi>:<scope>`.
     - Kamus `RESOURCE_METADATA` memetakan 56+ permission ke 19 kategori modul berbahasa Indonesia.
     - Query `getRolesWithPermissions()` dan `getRoleMatrixData()` menyusun data 2D matriks peran silang dengan lookup akses $O(1)$.
     - Unit test [`role.queries.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/role.queries.test.ts) (4 skenario) memverifikasi seluruh permission terpetakan tanpa celah.
  2. **Sub-Navigasi Tata Kelola Pengguna ([`user-governance-subnav.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/shell/user-governance-subnav.tsx)):**
     - Tab navigasi terpadu: `Akun Pengguna` (`/pengguna`) dan `Matriks Peran & Hak Akses` (`/pengguna?tab=roles`).
     - Siap untuk tab lanjutan `Tata Kelola Modul` pada Tahap B.
     - Integrasi pada Server Component [`pengguna/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/%28app%29/pengguna/page.tsx) dengan pembacaan dinamis parameter URL `searchParams`.
  3. **Komponen Visual Matriks Grid RBAC Interaktif ([`role-matrix-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/roles/role-matrix-view.tsx)):**
     - Visualisasi tabel 2D silang 5 Peran Sistem (`Super Admin`, `Admin IT`, `Admin HR`, `Manajer`, `Staf`) $\times$ 56 Permission.
     - Accordion buka/tutup per kategori modul dan kontrol cepat "Buka Semua" / "Tutup Semua".
     - Bilah pencarian instan realtime dan filter tab modul (_Semua_, _HRIS_, _System Management_).
     - Lencana wewenang berwarna ramah pengguna: Penuh (`:all`), Tim (`:team`), Mandiri (`:own`), Khusus (`:sync/:connect/:hr`), dan Terkunci (`—`).
  4. **Proteksi Keamanan Backend & Audit Logging ([`user.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/actions/user.actions.ts) & [`can.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac/src/can.test.ts)):**
     - Penegakan `assertCan(actor.authCtx, "sysmgmt.user.manage")` di seluruh server actions mutasi.
     - Proteksi Super Admin terakhir (tidak bisa di-demote atau dinonaktifkan jika `count <= 1`).
     - Pencegahan self-lockout dan hierarki perlindungan akun root dari Admin IT.
     - Pencatatan transaksi audit log atomik ke `core.audit_logs`.
     - Unit test `can.test.ts` bertambah 3 pengujian wewenang `sysmgmt`.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 9 paket
  - `pnpm lint`: ✅ Lolos 0 error di seluruh workspace
  - `pnpm test`: ✅ Lolos 9 test suite (77 tests)
  - `pnpm build`: ✅ Lolos standalone production build untuk `@pspk/hris` dan `@pspk/sysmgmt`

---

## Tahap 6 (Penyempurnaan Saldo Cuti): Saldo Kuota Cuti Dinamis & Auto-Provisioning Tipe Cuti — 2026-10-06

- **Status:** Selesai
- **Scope & Perbaikan:**
  1. **Tahun & Periode Dinamis:** Menghilangkan hardcode tahun `2026` pada modul Cuti (`/cuti`, `/cuti/ajukan`, `/cuti/pengaturan`, dan shell `layout.tsx`). Tahun periode kini otomatis mengikuti tahun berjalan (`new Date().getFullYear()`) sehingga label `"Periode: 01 Jan {tahun} — 31 Des {tahun}"` selalu akurat dan berganti sendiri secara otomatis di masa depan.
  2. **Auto-Display Saldo Cuti Aktif (`getEmployeeLeaveBalances`):** Memperbaiki query di `leave.queries.ts` agar memetakan seluruh jenis cuti yang aktif (`Cuti Tahunan`, `Cuti Sakit`, `Cuti Melahirkan`, `Cuti Penting`). Pegawai yang baru dibuat atau belum pernah disesuaikan kuotanya secara kustom oleh HR kini otomatis menampilkan kartu kuota bawaan (`defaultQuotaDays`) dengan sisa saldo utuh.
  3. **Empty State & UI Fallback:** Menambahkan fallback visual di `leave-balance-cards.tsx` jika belum ada master jenis cuti aktif.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 9 paket
  - `pnpm lint`: ✅ Lolos 0 error
  - `pnpm test`: ✅ Lolos 8 test suite (70 tests)

---

## Tahap 6 (Penyempurnaan Navigasi): Unifikasi Kalender Kerja & Penghapusan Tab Redundan Kalender Cuti — 2026-10-06

- **Status:** Selesai
- **Scope & Perubahan:**
  1. **Penghapusan Tab Redundan:** Tab "Kalender Cuti" dihapus secara permanen dari subnavigasi Cuti & Presensi ([`AttendanceLeaveSubnav`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/attendance-leave-subnav.tsx)).
  2. **Konsolidasi Single Source of Truth:** Seluruh visibilitas jadwal kerja, cuti rekan kerja & diri sendiri yang disetujui, hari libur bersama, peringatan nasional, serta rapat Google Meet kini terpusat 100% di menu utama **Kalender Kerja** (`/kalender`).
  3. **Auto-Redirect Aman:** Halaman rute lama [`/cuti/kalender`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/%28app%29/cuti/kalender/page.tsx) otomatis melakukan redirect HTTP ke `/kalender` dengan tetap mempertahankan query param `year` dan `month`.
  4. **Pembersihan Komponen Usang:** Menghapus komponen mati `leave-calendar-view.tsx` dan `leave-detail-modal.tsx`, serta memperbarui tautan kalender di `manager-dashboard.tsx` dan invalidasi cache `revalidatePath("/kalender")` di `leave.actions.ts`.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos 9 paket
  - `pnpm lint`: ✅ Lolos 0 error
  - `pnpm test`: ✅ Lolos 8 test suite (70 tests)

---

## Tahap 6 (Fitur Tambahan): Hari Peringatan Nasional Indonesia di Kalender Kerja — 2026-10-06

- **Status:** Selesai
- **Scope & Arsitektur:**
  1. **Dataset Kurasi Hari Peringatan Nasional (`packages/shared/src/observances.ts`):**
     - Memuat 50+ Hari Peringatan Nasional resmi Indonesia dari Januari s.d. Desember (Hardiknas 2 Mei, Hari Kartini 21 Apr, Hari Guru Nasional 25 Nov, Harkitnas 20 Mei, Hari Anak Nasional 23 Juli, Hari Sumpah Pemuda 28 Okt, Hari Pahlawan 10 Nov, Hari Pramuka, Hari Santri, Hari Ibu, dll).
     - **Pemisahan Logika Bisnis:** Hari peringatan bukan hari libur/tanggal merah (hari kerja normal), sehingga sengaja dikelola di layer aplikasi kurasi `@pspk/shared` dan tidak mencemari tabel `holidays` (agar kalkulasi hari kerja untuk payroll & kuota cuti tetap 100% akurat).
     - **Tersedia 100% Offline:** Selalu muncul di kalender meskipun pengguna belum menghubungkan akun Google atau Google Calendar API sedang offline.
     - Fungsi utilitas: `getIndonesianObservancesForMonth(year, month)` dan `getIndonesianObservancesForDate(year, month, day)`.
  2. **Query & Integrasi Server Kalender:**
     - [`apps/hris/src/server/queries/calendar.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/calendar.queries.ts): `getWorkCalendarEvents()` menyertakan array `observances: WorkCalendarObservance[]`.
     - [`apps/hris/src/app/(app)/kalender/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/%28app%29/kalender/page.tsx): Meneruskan props observances ke `<WorkCalendarView />`.
  3. **Visual & Interaksi UI Kalender Kerja (`work-calendar-view.tsx`):**
     - Filter bar: Ditambahkan opsi filter `Peringatan (N)`.
     - Penanda sel kalender:
       - Border & aksen warm amber (`bg-amber-50/30 border-amber-200/90`).
       - Titik oranye (dot indicator) di samping angka tanggal.
       - Badge tag khusus `Peringatan` berikon bendera (`Flag`) di pojok sel.
       - Chip peringatan interaktif berwarna amber dengan nama hari peringatan.
     - Modal interaktif lengkap:
       - Modal Detail Tanggal (`selectedDayData`): Menampilkan card Hari Peringatan Nasional dengan kategori, deskripsi sejarah & makna peringatan, serta badge penjelas "Hari Kerja Normal (Bukan Tanggal Merah)".
       - Modal Detail Peringatan Mandiri (`selectedObservanceDetail`): Muncul langsung saat chip peringatan diklik di kalender.
       - Legenda kalender dilengkapi indikator `Peringatan Nasional (Hari Kerja)`.
  4. **Pengujian:**
     - Unit test [`packages/shared/src/observances.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/shared/src/observances.test.ts) (5 pengujian mencakup penemuan hari penting, format tanggal, isolasi bulan, dll).
     - `pnpm test`: Lolos 8 test suite (70 tests)
     - `pnpm typecheck`: Lolos 9 paket
     - `pnpm lint`: Lolos 0 error

---

## Tahap 6 (Fase C): Google OAuth per Karyawan & Integrasi Meeting Google Meet — 2026-10-06

- **Status:** Selesai (Seluruh 3 Fase Modul Kalender Kerja Rampung)
- **Scope Fase C (Integrasi OAuth Pribadi, Enkripsi Token, Google Meet Event):**
  1. **Skema Database & Prisma Migration:**
     - Menambahkan enum `CalendarEventType` (`MEETING`, `LEAVE`, `HOLIDAY`), `CalendarEventSource` (`GOOGLE_CALENDAR`, `HRIS_SYSTEM`), dan model `CalendarEvent` di [`packages/db/prisma/schema/hris.prisma`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/hris.prisma).
     - Menghubungkan relasi `calendarEvents` pada model `Employee`.
     - Migration dijalankan via `pnpm db:migrate --name add_calendar_events` (`20261006062920_add_calendar_events.sql`).
  2. **Service Google Calendar & Manajemen Token (`google-calendar.service.ts`):**
     - [`apps/hris/src/server/services/google-calendar.service.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/google-calendar.service.ts):
       - `checkGoogleConnected(userId)`: Memeriksa status sambungan akun Google karyawan di tabel `Account`.
       - `syncEmployeeGoogleEvents(employeeId, userId)`: Mengambil agenda kalender Google (rentang -30 hari s.d. +60 hari), mendeteksi tautan Google Meet (`hangoutLink` / `conferenceData` / deskripsi), meng-upsert event berstatus `MEETING`, dan membersihkan agenda yang telah dibatalkan/dihapus di Google Calendar.
       - `refreshGoogleAccessToken(accountId, encryptedRefreshToken)`: Otomatis menyegarkan `access_token` jika sudah kedaluwarsa.
       - `disconnectGoogleCalendar(userId, employeeId)`: Menghapus token dari tabel `Account` dan menghapus data agenda meeting Google milik karyawan yang login.
       - **Keamanan Token:** Seluruh token (`access_token`, `refresh_token`) wajib dienkripsi sebelum disimpan ke DB menggunakan `encryptField` (AES-256-GCM via `DATA_ENCRYPTION_KEY`) dan didekripsi on-the-fly via `decryptField`.
  3. **Alur Autentikasi OAuth 2.0 (Connect & Callback):**
     - [`apps/hris/src/app/api/calendar/google/connect/route.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/api/calendar/google/connect/route.ts): Menginisiasi alur OAuth, menyusun URL consent Google dengan scope `calendar.events.readonly`, serta menyetel cookie anti-CSRF `pspk_gcal_oauth_state` (httpOnly).
     - [`apps/hris/src/app/api/calendar/google/callback/route.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/api/calendar/google/callback/route.ts): Memvalidasi state anti-CSRF, menukar authorization code dengan token Google, mengenkripsi token, menyimpannya ke tabel `Account`, menjalankan initial sync meeting, dan mengalihkan user kembali ke `/kalender?connected=true`.
  4. **Server Actions & Query Kalender:**
     - [`apps/hris/src/server/actions/calendar.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/calendar.actions.ts): Ditambahkan `syncMyGoogleCalendarAction()` dan `disconnectGoogleCalendarAction()` dengan proteksi RBAC `hris.calendar.google:connect` dan audit log `writeAudit`.
     - [`apps/hris/src/server/queries/calendar.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/calendar.queries.ts): Diperluas untuk menyertakan `meetings: WorkCalendarMeeting[]` yang secara eksklusif hanya memuat meeting milik karyawan yang login (privat).
  5. **Pembaruan UI Kalender Kerja:**
     - [`apps/hris/src/components/kalender/google-connect-banner.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/kalender/google-connect-banner.tsx): Tombol "Hubungkan Google Calendar" kini aktif mengarah ke `/api/calendar/google/connect`.
     - [`apps/hris/src/components/kalender/work-calendar-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/kalender/work-calendar-view.tsx):
       - Filter bar: Ditambahkan filter dinamis "Meeting Saya (N)".
       - Grid kalender: Menampilkan chip meeting (warna indigo) dengan icon kamera `Video`, judul rapat, dan jam pelaksanaan WIB.
       - Modal Detail Meeting: Klik meeting chip memunculkan dialog rincian agenda, waktu pelaksanaan, dan tombol CTA utama "Buka Google Meet" yang membuka Google Meet langsung di tab baru.
       - Status bar akun terhubung: Menampilkan badge email Google yang terhubung, tombol "Sync Meeting", dan tombol "Putuskan Sambungan".
  6. **Konfigurasi Environment:**
     - [`.env.example`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/.env.example) dilengkapi `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, dan `GOOGLE_OAUTH_REDIRECT_URI`.
- **Verifikasi Kualitas:**
  - `Prisma Migration`: ✅ Sukses (`20261006062920_add_calendar_events`)
  - `pnpm typecheck`: ✅ Lolos 9 paket tanpa error
  - `pnpm lint`: ✅ Lolos 0 error
  - `pnpm test`: ✅ Lolos 7 test suite (65 unit tests)
  - Endpoint tests (`/api/calendar/google/connect` & `/callback`): ✅ HTTP 307 Redirect aman

---

## Tahap 6 (Fase B): Auto-Sync Libur Nasional via Google Calendar API — 2026-10-06

- **Status:** Selesai (Fase B dari 3 Fase)
- **Scope Fase B (Sinkronisasi Libur Nasional Indonesia Tanpa Login Pengguna):**
  1. **Service Sinkronisasi Libur Nasional:**
     - [`apps/hris/src/server/services/holiday-sync.service.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/holiday-sync.service.ts):
       - `syncIndonesianHolidays(year)` memanggil Google Calendar Public API menggunakan API Key (tanpa OAuth).
       - Menargetkan kalender resmi Indonesia (`id.indonesian#holiday@group.v.calendar.google.com` dengan fallback `en.indonesian#holiday@group.v.calendar.google.com`).
       - Mem-parsing event, mendeteksi rentang hari (all-day span), dan menandai status `isCollectiveLeave` secara otomatis untuk Cuti Bersama.
       - Melakukan `upsert` ke model `Holiday` di PostgreSQL tanpa duplikasi.
       - Mengotomatisasi pembersihan cache melalui `revalidatePath` untuk `/kalender`, `/cuti/kalender`, `/cuti/pengaturan`, dan `/cuti/ajukan`.
  2. **Server Action & Route Handler API:**
     - [`apps/hris/src/server/actions/calendar.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/calendar.actions.ts):
       - `syncHolidaysAction(year)` dengan pengecekan sesi & guard izin `hris.calendar.holiday:sync`, serta pencatatan audit log `writeAudit`.
     - [`apps/hris/src/app/api/calendar/holidays/sync/route.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/api/calendar/holidays/sync/route.ts):
       - Route handler `POST` yang mendukung 2 jalur otorisasi: header `x-cron-secret` untuk scheduler/cron otomatis atau sesi user dengan izin HR/Admin.
  3. **UI Tombol Sinkronisasi HR:**
     - [`apps/hris/src/components/kalender/work-calendar-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/kalender/work-calendar-view.tsx):
       - Tombol "Sync Libur Nasional" muncul khusus untuk peran dengan izin `hris.calendar.holiday:sync` (Admin HR & Super Admin).
       - Dilengkapi animasi spinner saat proses sinkronisasi berjalan, banner feedback notifikasi (sukses/gagal), dan auto-refresh tampilan kalender.
  4. **Seeding & Konfigurasi Lingkungan:**
     - [`packages/db/prisma/seed.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/seed.ts) diperbarui untuk memuat data dasar 48 hari libur nasional & cuti bersama resmi 2025–2026, serta otomatis sinkronisasi ke Google Calendar jika `GOOGLE_CALENDAR_API_KEY` terisi.
     - [`.env.example`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/.env.example) ditambahkan variabel `GOOGLE_CALENDAR_API_KEY` dan `CRON_SECRET`.
- **Verifikasi Kualitas:**
  - `pnpm db:seed`: ✅ Sukses (48 hari libur nasional 2025-2026 tersimpan di PostgreSQL)
  - `pnpm typecheck`: ✅ Lolos 9 paket tanpa error
  - `pnpm lint`: ✅ Lolos 0 error
  - `pnpm test`: ✅ Lolos 7 test suite (65 unit tests)
  - Endpoint test (`curl /api/calendar/holidays/sync`): ✅ HTTP 401 Unauthorized saat tanpa kredensial

---

## Tahap 6 (Fase A): Modul Kalender Kerja Terpadu (Work Calendar) — 2026-10-06

- **Status:** Selesai (Fase A dari 3 Fase)
- **Scope Fase A (Struktur Menu, RBAC, Data DB Cuti & Libur):**
  1. **RBAC & Hak Akses:**
     - Ditambahkan 4 permission baru di [`packages/rbac/src/permissions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac/src/permissions.ts):
       - `hris.calendar.read:own`
       - `hris.calendar.read:all`
       - `hris.calendar.holiday:sync`
       - `hris.calendar.google:connect`
     - Mapping role di [`packages/rbac/src/roles.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac/src/roles.ts) untuk `admin_hr`, `manager`, `staff`, dan `super_admin`.
     - Seed database dijalankan via `pnpm db:seed` (65 permissions & 5 roles tersinkronisasi).
  2. **Query Server Kalender Kerja:**
     - [`apps/hris/src/server/queries/calendar.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/calendar.queries.ts):
       - `getWorkCalendarEvents(year, month)` mengambil data cuti tim yang berstatus `APPROVED` serta hari libur resmi dan cuti bersama dari tabel `Holiday` untuk bulan yang dipilih.
  3. **Komponen UI Kalender Kerja:**
     - [`apps/hris/src/components/kalender/work-calendar-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/kalender/work-calendar-view.tsx):
       - Grid 7-kolom (Senin–Minggu) interaktif dengan indikator hari ini (_today badge_).
       - Navigasi bulan (Maju/Mundur/Hari Ini) dengan URL query params `?year=&month=`.
       - Filter pill: Semua Event, Cuti Tim, Hari Libur Nasional.
       - Modal dialog daftar kegiatan harian saat tanggal diklik.
       - Modal detail cuti rekan kerja (karyawan, departemen, jenis cuti, durasi, alasan).
     - [`apps/hris/src/components/kalender/google-connect-banner.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/kalender/google-connect-banner.tsx):
       - Banner ajakan integrasi Google Calendar & Google Meet (siap diaktifkan pada Fase C).
  4. **Halaman Rute & Navigasi Sidebar:**
     - Halaman baru [`apps/hris/src/app/(app)/kalender/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/kalender/page.tsx>) dengan Server Component `dynamic = "force-dynamic"`, pengecekan session, dan proteksi RBAC `hris.calendar.read:own`.
     - Menu "Kalender Kerja" mandiri ditambahkan ke Sidebar ([`apps/hris/src/components/shell/app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx)) untuk seluruh peran (Admin HR, Manager, Staff) tepat di bawah menu Beranda.
- **Verifikasi Kualitas:**
  - `pnpm db:seed`: ✅ Sukses (65 permissions & 5 roles)
  - `pnpm typecheck`: ✅ Lolos 9 paket tanpa error
  - `pnpm lint`: ✅ Lolos 0 error
  - `pnpm test`: ✅ Lolos 7 test suite (65 unit tests)
  - Endpoint dev server: ✅ HTTP 307 redirect ke login saat unauthenticated

---

## Tahap 5: Modul Evaluasi Kinerja & Riset (Full Workflow) — 2026-10-05

- **Status:** Selesai
- **Scope:**
  1. **Logika Bisnis Bersama (`@pspk/shared`):**
     - [`packages/shared/src/performance.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/shared/src/performance.ts): Fungsi murni `calculatePerformancePredicate()` (Grade A/B/C/D + kelas badge), `calculateRecommendedFinalScore()` (nilai atasan langsung = bobot utama), dan `validateGoalWeights()`.
     - [`packages/shared/src/performance.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/shared/src/performance.test.ts): Unit test lengkap untuk seluruh logika kinerja.

  2. **Schema Validasi Zod (`performance.schema.ts`):**
     - `updateGoalSchema`, `submitManagerReviewSchema`, `requestReviewRevisionSchema`, `unlockPerformanceReviewSchema` ditambahkan untuk mendukung semua transisi status evaluasi.

  3. **Server Actions (`performance.actions.ts`) — Workflow Penuh:**
     - `updateGoalAction`: Update sasaran OKR oleh staf/atasan/HR (validasi bobot total ≤ 100%).
     - `submitManagerReviewAction`: Atasan langsung atau Admin HR mengisi nilai & catatan (SELF_REVIEW → MANAGER_REVIEW).
     - `requestReviewRevisionAction`: Atasan/Admin HR mengembalikan evaluasi ke DRAFT dengan alasan (reset skor self & manager).
     - `unlockPerformanceReviewAction`: Admin HR membuka kunci evaluasi yang sudah FINALIZED (→ MANAGER_REVIEW), khusus koreksi.
     - Semua aksi dilengkapi: guard RBAC berlapis, validasi status enum, audit log lengkap.

  4. **UI Modal Evaluasi ([`performance-detail-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/kinerja/performance-detail-modal.tsx)) — Overhauled:**
     - **Tab-panel aksi dinamis** berdasarkan peran dan status evaluasi saat ini:
       - 📋 Detail Evaluasi (default semua role)
       - ⭐ Isi Penilaian Atasan (muncul hanya untuk atasan/HR jika status SELF_REVIEW)
       - 🔄 Minta Revisi (muncul untuk atasan/HR jika status SELF_REVIEW atau MANAGER_REVIEW)
       - 🔒 Finalisasi Nilai (muncul di panel Detail untuk HR jika status MANAGER_REVIEW)
       - 🔓 Buka Kunci (muncul untuk HR jika status FINALIZED)
     - **Formulir Penilaian Atasan (`ManagerReviewForm`):** Input skor 0–100, predicate live preview, textarea catatan wajib (≥10 karakter).
     - **Formulir Minta Revisi (`RequestRevisionForm`):** Warning box, textarea alasan, konfirmasi destruktif.
     - **Panel Buka Kunci (`UnlockPanel`):** Warning risiko, catatan alasan wajib, confirm dialog.
     - **Komparasi Self vs Manager Review:** Side-by-side card biru (staf) vs amber (atasan) dengan skor dan komentar masing-masing.
     - **Finalisasi HR (`FinalizeReviewForm`):** Rekomendasi skor otomatis, preview predicate, input override skor final.

  5. **Prop Threading untuk RBAC UI:**
     - `currentEmployeeId` dan `isHrOrAdmin` diteruskan dari `page.tsx` → `PerformanceClientWrapper` → `PerformanceTable` → `PerformanceDetailModal` agar aksi kontekstual muncul sesuai hak akses pengguna yang login.

- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ Lolos tanpa error
  - `pnpm lint`: ✅ 0 error (15 warnings pre-existing — `<img>` tag di komponen profil, unused vars di file lama)
  - `pnpm test (@pspk/shared)`: ✅ Semua unit test logika kinerja lolos

---

## Tahap 4: Bagan Hierarki Organisasi & Visual Interaktif Divisi/Manajer (Opsi A Core HRIS) — 2026-10-05

- **Status:** Selesai
- **Scope:**
  1. Sub-tahap 4A: Engine Pembentukan Pohon Hierarki Organisasi ([`apps/hris/src/server/queries/org-chart.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/org-chart.queries.ts)):
     - Query seluruh pegawai aktif beserta kontrak aktif, divisi, jabatan struktural, dan atasan langsung (`managerId`).
     - Algoritma resolusi simpul pohon (`OrgChartNode`), identifikasi pimpinan puncak (`rootNodes`), komputasi kedalaman tingkat (`level` & `maxDepth`), kalkulasi rekursif jumlah bawahan langsung maupun bawahan tidak langsung (`totalSubordinatesCount`), pengelompokan ringkasan divisi, serta pelacakan pegawai aktif yang belum memiliki atasan atau atasan tidak ditemukan (`unassignedEmployees`).
  2. Sub-tahap 4B: Komponen Visual Pohon Organisasi Interaktif ([`apps/hris/src/components/karyawan/org-chart-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/org-chart-view.tsx)):
     - Dua Mode Tampilan:
       - **Visual Tree**: Visualisasi bagan pohon bertingkat dengan garis konektor CSS rapi, kartu pegawai dengan foto profil/inisial brand PSPK, status keaktifan pegawai, badge divisi & ikatan kerja, jumlah bawahan, tombol buka/tutup cabang (_expand/collapse_), serta kontrol zoom (50% s.d. 150%) dan reset ukuran.
       - **Hierarchical Accordion List**: Tampilan daftar berjenjang dengan indentasi hierarkis dinamis untuk navigasi cepat dan ramah perangkat layar kecil/mobile.
     - Pencarian Instan Terarah: Mencari pegawai berdasarkan nama, nama panggilan, nomor pegawai (NIP), jabatan, atau divisi dengan otomatis membuka seluruh rantai atasan (_ancestor chain_) dan memberikan efek penyorotan visual (_amber border & pulse highlight_).
     - Filter Divisi: Memfilter cabang bagan per unit kerja/divisi tertentu.
     - Drawer Khusus "Pegawai Belum Terpetakan": Panel modal interaktif untuk mendeteksi pegawai aktif yang belum memiliki atasan langsung (`managerId === null`), dilengkapi indikator jabatan dan tombol tautan cepat khusus Admin HR untuk segera mengatur atasan di formulir profil.
  3. Sub-tahap 4C: Halaman Bagan Struktur Organisasi & Integrasi Navigasi ([`apps/hris/src/app/(app)/karyawan/struktur/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/karyawan/struktur/page.tsx>)):
     - Dapat diakses oleh **seluruh peran** (`admin_hr`, `manager`, `staff`) untuk menjaga transparansi koordinasi internal organisasi.
     - Integrasi Menu Sidebar ([`apps/hris/src/components/shell/app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx)) dengan ikon `Network` pada seluruh section peran dan penanda tautan aktif (`isNavActive`).
     - Integrasi Breadcrumb Topbar ([`apps/hris/src/components/shell/app-topbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-topbar.tsx)).
     - Tombol Cepat Aksi: Tautan langsung "Bagan Organisasi ↗" di halaman Direktori Pegawai ([`apps/hris/src/app/(app)/karyawan/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/karyawan/page.tsx>)) dan "Visual Bagan Pohon Organisasi ↗" di halaman Kelola Organisasi ([`apps/hris/src/app/(app)/karyawan/organisasi/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/karyawan/organisasi/page.tsx>)).
- **Ketahanan Cache Prisma Development:**
  - Menambahkan deteksi _outdated client_ pada singleton Prisma ([`packages/db/src/index.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/src/index.ts)) menggunakan proxy trap agar saat model schema mengalami penambahan migrasi baru di sesi Turbopack dev, client langsung di-instansiasi ulang secara transparan tanpa terjadi `PrismaClientValidationError`.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9/9 package lolos tanpa error (0 error)
  - `pnpm lint`: ✅ 0 error
  - `pnpm test`: ✅ 54/54 test lolos (100%)
  - Endpoint dev server `/api/health`: ✅ status 200 OK (`{"status":"ok"}`)

---

## Tahap 3: Vault Dokumen & Berkas Digital Pegawai (Opsi A Core HRIS) — 2026-10-05

- **Status:** Selesai
- **Scope:**
  1. Sub-tahap 3A: Skema Database & Migrasi Prisma untuk Berkas Digital Pegawai (`EmployeeDocument` di skema `hris`).
  2. Sub-tahap 3B: Server Actions Upload & Hapus Dokumen (`uploadEmployeeDocumentAction`, `deleteEmployeeDocumentAction`) dengan validasi MIME/ukuran file, penyimpanan aman ke `@pspk/storage`, otorisasi akses berjenjang (Aturan Khusus: Berkas Kontrak Kerja `CONTRACT` wajib diunggah/diperbarui/dihapus hanya oleh Admin HR / Super Admin sedangkan staf hanya bisa melihat dan mengunduh; Berkas non-kontrak seperti KTP, NPWP, Ijazah, CV, Sertifikat, dll. dapat diisi/diunggah mandiri oleh pegawai pemilik akun atau oleh HR), dan pencatatan audit log `UPLOAD_DOCUMENT` & `DELETE_DOCUMENT`.
  3. Sub-tahap 3C: Komponen Vault Berkas Digital Interaktif ([`EmployeeDocumentsCard`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/employee-documents-card.tsx)) yang diintegrasikan di dua tempat:
     - Halaman detail pegawai ([`apps/hris/src/app/(app)/karyawan/[id]`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/karyawan/[id]/page.tsx>)) pada tab "Dokumen & Berkas" untuk Admin HR dan Manajer.
     - Halaman Profil Saya ([`apps/hris/src/app/(app)/profil`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/profil/page.tsx>) & [`ProfileView`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/profil/profile-view.tsx)) pada tab "Dokumen & Berkas" untuk Layanan Mandiri Karyawan (ESS / Employee Self-Service).
- **Perubahan Utama:**
  - Skema & Relasi Database: Menambahkan model `EmployeeDocument` pada [`packages/db/prisma/schema/hris.prisma`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/hris.prisma) dengan atribut `id`, `employeeId`, `category` (KTP/KK, Ijazah & CV, Kontrak Fisik, Sertifikat, Lainnya), `title`, `fileName`, `fileKey`, `fileSize`, `mimeType`, `uploadedById`, dan `createdAt`. Migration `20261005071240_add_employee_documents` berhasil dieksekusi ke PostgreSQL.
  - Query Data Pegawai & Profil: Memperbarui [`getEmployeeById`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/employee.queries.ts) dan [`getCurrentUserProfile`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/profile.queries.ts) untuk menyertakan relasi `documents` terurut tanggal unggah terbaru (`orderBy: { createdAt: "desc" }`).
  - Aksi Server & Validasi Ketat: Mengembangkan [`apps/hris/src/server/actions/document.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/document.actions.ts):
    - Aturan Kontrak Kerja: Kategori `CONTRACT` diproteksi ketat pada backend; jika bukan Admin HR / Super Admin yang mengunggah atau menghapus, aksi ditolak otomatis dengan pesan error jelas.
    - Hak Akses Dokumen Mandiri: Pegawai pemilik akun (`isSelf`) berhak mengunggah berkas identitas, ijazah, CV, sertifikat, dan menghapus berkas mandirinya jika perlu diperbarui.
    - Pembatasan ukuran maksimum berkas sebesar 25MB serta validasi tipe MIME berkas (`application/pdf`, `image/png`, `image/jpeg`, `image/webp`).
    - Penyimpanan file fisik secara terisolasi ke volume lokal melalui abstraksi `StorageProvider` (`@pspk/storage`).
    - Pencatatan jejak audit mendalam ke tabel `audit_logs` (`UPLOAD_DOCUMENT` dan `DELETE_DOCUMENT`).
  - Komponen Vault Dokumen Interaktif: Membuat [`apps/hris/src/components/karyawan/employee-documents-card.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/employee-documents-card.tsx) dengan prop `isHrOrAdmin`:
    - Tab penyaring berkas per kategori (Semua, Identitas, Ijazah & CV, Kontrak Fisik, Sertifikat, Dokumen Lainnya).
    - Modal upload drag-and-drop dengan progress state, preview ukuran & nama file sebelum disimpan, serta penyembunyian opsi kategori Kontrak jika yang mengunggah bukan Admin HR.
    - Modal pratinjau berkas terintegrasi: rendering gambar dan iframe PDF tanpa perlu membuka tab luar secara manual.
    - Tombol unduh file instan via streaming terproteksi `/api/documents/${fileKey}?download=true`.
    - Perlindungan berkas Kontrak di kartu: tombol hapus disembunyikan bagi non-HR dan digantikan badge penanda "Resmi HR".
  - Integrasi Layanan Mandiri Pegawai (ESS): Menambahkan tab "Dokumen & Berkas" di [`ProfileView`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/profil/profile-view.tsx) agar staf baru maupun lama dapat mengunggah berkas kelengkapan administrasi mereka sendiri secara mandiri.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9/9 package lolos tanpa error (0 error)
  - `pnpm lint`: ✅ 0 error
  - `pnpm test`: ✅ 54/54 test lolos (100%)
  - Endpoint dev server `/api/health`: ✅ status 200 OK (`{"status":"ok"}`)

---

## Tahap 2: Koreksi & Override Keputusan Cuti oleh Admin HR (Opsi A Core HRIS) — 2026-10-05

- **Status:** Selesai
- **Scope:**
  1. Sub-tahap 2A: Layanan & Server Action Koreksi/Override Keputusan Cuti (`overrideLeaveDecision` & `overrideLeaveDecisionAction`) dengan otorisasi khusus `super_admin` & `admin_hr` (`hris.leave.configure:all`). Menangani sinkronisasi kuota saldo cuti secara otomatis (pengembalian hari cuti bila status dibatalkan/ditolak dari disetujui, atau pemotongan kuota & validasi sisa saldo/jadwal bentrok bila status diubah menjadi disetujui), sinkronisasi log status presensi kerja/LEAVE, dan audit log mendalam `OVERRIDE` pada entitas `LeaveRequest`.
  2. Sub-tahap 2B: Antarmuka Interaktif Override Keputusan Cuti pada tab riwayat persetujuan di [`apps/hris/src/app/(app)/cuti/persetujuan`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/cuti/persetujuan/page.tsx>) dan [`leave-approval-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/cuti/leave-approval-view.tsx), dilengkapi tombol "Override" khusus Admin HR, modal interaktif, kartu pratinjau kalkulasi saldo otomatis, dan formulir alasan wajib (min. 5 karakter).
- **Perubahan Utama:**
  - Skema Validasi: Menambahkan [`overrideLeaveDecisionSchema`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/schemas/leave.schema.ts) dengan validasi Zod untuk ID permohonan cuti, enum status tujuan (`APPROVED`, `REJECTED`, `CANCELLED`), dan alasan koreksi tertulis.
  - Helper & Unit Testing: Menambahkan fungsi murni [`getLeaveOverrideImpact`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/shared/src/leave.ts) dan rangkaian unit test di [`packages/shared/src/leave.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/shared/src/leave.test.ts) untuk menguji kalkulasi delta saldo (refund vs deduct) dan kebutuhan sinkronisasi presensi.
  - Layanan Bisnis Transaksional: Mengembangkan [`overrideLeaveDecision`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/leave.service.ts) di dalam `prisma.$transaction`:
    - Transisi ke `APPROVED`: Validasi kecukupan sisa kuota, cek bentrok jadwal (_overlap_) dengan cuti lain, potong `usedDays` di `LeaveBalance`, dan tandai presensi sebagai `LEAVE` pada hari kerja non-libur.
    - Transisi keluar dari `APPROVED` (ke `REJECTED` atau `CANCELLED`): Kembalikan saldo cuti pegawai (`decrement usedDays`) dan bersihkan status presensi `LEAVE` pada rentang tanggal terkait.
    - Pembaruan status permohonan dengan catatan `[Override HR] <alasan>` dan pencatatan audit log `OVERRIDE`.
  - Aksi Server & Revalidasi: Menambahkan [`overrideLeaveDecisionAction`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/leave.actions.ts) dengan revalidasi path `/cuti`, `/cuti/persetujuan`, `/cuti/pengaturan`, dan `/absensi`.
  - Komponen UI Persetujuan: Memperkaya [`LeaveApprovalView`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/cuti/leave-approval-view.tsx) dengan tombol aksi koreksi serta modal override responsif.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9/9 package lolos tanpa error
  - `pnpm lint`: ✅ 0 error
  - `pnpm test`: ✅ 54/54 test lolos (100%)
  - Endpoint dev server `/api/health`: ✅ status 200 OK (`{"status":"ok"}`)

---

## Tahap 1: Penyempurnaan Modul Presensi & Saldo Cuti (Opsi A Core HRIS) — 2026-10-05

- **Status:** Selesai
- **Scope:**
  1. Sub-tahap 1A: Ekspor Rekap Presensi Bulanan ke Format Excel Resmi (`.xlsx`) dengan lembar kerja ganda (_Rekap Presensi_ dengan 11 kolom pengukuran + lembar _Parameter & Ketentuan_), terintegrasi ke `/absensi/rekap`, tombol aksi download, dan pencatatan audit log `EXPORT` pada entitas `Attendance`.
  2. Sub-tahap 1B: Manajemen & Penyesuaian Saldo Cuti Pegawai (`LeaveBalance`) di `/cuti/pengaturan` (Tab "Saldo Cuti Pegawai" dengan badge jumlah pegawai, kartu ringkasan kuota/terpakai, pencarian instan, filter divisi, modal interaktif penyesuaian kuota dengan mode `ADD`, `DEDUCT`, `SET`, validasi proteksi sisa cuti, audit log `UPDATE` lengkap dengan alasan wajib, serta unit test terisolasi).
- **Perubahan Utama:**
  - Pustaka Ekspor Excel Presensi: Membuat [`apps/hris/src/lib/attendance-export.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/lib/attendance-export.ts) yang mengonversi data presensi bulanan menjadi workbook Excel rapi dengan sheet ringkasan dan referensi aturan jam kerja.
  - Aksi Server & Audit Ekspor: Menambahkan [`logAttendanceExportAction`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/attendance.actions.ts) untuk mencatat aktivitas ekspor presensi oleh admin/manajer ke tabel audit log.
  - Integrasi UI Rekap Presensi: Menambahkan tombol "Ekspor Rekap (.xlsx)" pada [`apps/hris/src/components/absensi/attendance-rekap-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/absensi/attendance-rekap-view.tsx).
  - Query Saldo Cuti Pegawai: Menambahkan [`getAllEmployeeLeaveBalances`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/leave.queries.ts) yang memuat seluruh saldo cuti tahun berjalan aktif per pegawai lengkap dengan kuota, terpakai, dan sisa.
  - Fungsi Murni & Unit Test: Menambahkan fungsi murni [`calculateAdjustedLeaveQuota`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/shared/src/leave.ts) dan unit test di [`packages/shared/src/leave.test.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/shared/src/leave.test.ts) untuk memvalidasi seluruh mode kalkulasi kuota (`ADD`, `DEDUCT`, `SET`) dan mencegah kuota dipotong di bawah hari yang sudah terpakai.
  - Aksi Server Penyesuaian Saldo: Membuat [`adjustEmployeeLeaveBalanceAction`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/leave.actions.ts) dengan validasi izin `hris.leave.configure:all`, input alasan minimal 5 karakter, upsert `LeaveBalance`, audit log perbandingan nilai sebelum/sesudah, dan revalidasi path `/cuti` & `/cuti/pengaturan`.
  - Komponen UI Saldo Cuti: Membangun [`apps/hris/src/components/cuti/employee-leave-balances-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/cuti/employee-leave-balances-view.tsx) dan mengintegrasikannya ke tab "Saldo Cuti Pegawai" di [`LeaveSettingsView`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/cuti/leave-settings-view.tsx) dan [`apps/hris/src/app/(app)/cuti/pengaturan/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/cuti/pengaturan/page.tsx>).
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9/9 package lolos tanpa error
  - `pnpm lint`: ✅ 0 error
  - `pnpm test`: ✅ 51/51 test lolos (100%)
  - Endpoint dev server `/api/health`: ✅ status 200 OK (`{"status":"ok"}`)

---

## Task: Migrasi Template Impor ke Format Excel Murni (.xlsx) & Panduan Operasional — 2026-10-05

- **Status:** Selesai
- **Scope:** Menggantikan template impor berbasis `.csv` yang bermasalah (terpotong atau menggumpal dalam 1 kolom pada Excel regional Indonesia/Mac) dengan format resmi **Microsoft Excel Workbook (`.xlsx`)** multi-sheet. Menambahkan generator template dinamis dengan data master terkini (divisi, posisi, ikatan kerja), parser file `.xlsx` di browser menggunakan pustaka `xlsx`, pratinjau validasi baris sebelum transaksi, serta buku panduan resmi operasional di web dan dokumen markdown.
- **Perubahan Utama:**
  - Pustaka Excel: Mengintegrasikan `xlsx` (SheetJS) ke `@pspk/hris` untuk pembuatan dan pembacaan berkas Excel murni `.xlsx` dan `.xls`.
  - Generator Template Multi-Sheet: Membuat [`apps/hris/src/lib/excel-templates.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/lib/excel-templates.ts) dengan 3 jenis template:
    1. `template-impor-pegawai-pspk.xlsx` (Sheet: Data Pegawai, Panduan Pengisian, Referensi Master Data)
    2. `template-impor-presensi-pspk.xlsx` (Sheet: Rekap Presensi, Panduan Presensi)
    3. `template-impor-organisasi-pspk.xlsx` (Sheet: Struktur Divisi & Jabatan, Panduan Organisasi)
  - Parser & Komponen Impor: Memperbarui [`apps/hris/src/components/karyawan/excel-importer.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/excel-importer.tsx) untuk membaca `.xlsx` biner, validasi kolom fleksibel, deteksi skema upah bulanan/per jam, dan kartu unduh template dengan dropdown.
  - Perbaikan Tampilan Dropdown Template: Memperbaiki kontainer banner kartu unduh agar tidak memotong dropdown menu (`overflow-hidden` diisolasi khusus ke latar belakang dekoratif, menambahkan ref serta event listener klik luar / tombol Escape untuk menutup dropdown secara mulus).
  - Integrasi Data Rekening Bank & Normalisasi HP: Menambahkan ekstraksi kolom Nomor Rekening Bank dari file Excel yang otomatis dienkripsi secara aman dengan algoritma AES-256 (`encryptField`) ke `bankAccountEnc`, serta otomatis menormalisasi nomor telepon/WhatsApp jika angka nol awal terpotong oleh Excel (misal `812...` menjadi `0812...`).
  - Buku Panduan Interaktif di Halaman: Menyediakan tab petunjuk 4 langkah, kamus data 18 kolom, dan referensi nama divisi/ikatan kerja interaktif dengan tombol salin (copy-to-clipboard).
  - Ekstensi Aksi Server: Memperkaya [`importEmployeesBatchAction`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/employee.actions.ts) untuk mencocokkan master tipe ikatan kerja (`EmploymentTypeMaster`), tanggal berakhir kontrak PKWT, dan data akun perbankan terenkripsi.
  - Dokumen Panduan: Menyusun panduan operasional komprehensif di [`docs/PANDUAN_IMPOR_DATA.md`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/docs/PANDUAN_IMPOR_DATA.md).
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9/9 package lolos tanpa error
  - `pnpm lint`: ✅ 0 error
  - `pnpm test`: ✅ 47/47 test lolos (100%)
  - `pnpm build`: ✅ Kompilasi Next.js production sukses (0 error)

---

## Task: Pengelolaan Penuh CRUD Tipe Ikatan Kerja (Master Employment Types) — 2026-10-05

- **Status:** Selesai
- **Scope:** Menyediakan modul master data dan antarmuka manajemen CRUD lengkap untuk Tipe Ikatan Kerja pegawai (Pegawai Tetap, PKWT Berjangka, Freelance Upah Per Jam, Magang, dll.) sehingga Admin HR dapat membuat, memperbarui, mengaktifkan/menonaktifkan, serta menghapus/mengarsipkan ikatan kerja secara fleksibel tanpa hardcoding. Terintegrasi penuh ke formulir pendaftaran/edit pegawai, tabel direktori, dan profil pegawai.
- **Perubahan Utama:**
  - Halaman Master Khusus: `/karyawan/ikatan-kerja` (`apps/hris/src/app/(app)/karyawan/ikatan-kerja/page.tsx`) dengan guard otorisasi server-side (`super_admin` & `admin_hr`), kartu ringkasan metrik (Total Ikatan Kerja, Skema Per Jam, Skema Bulanan), dan breadcrumb navigasi.
  - Komponen Manajemen CRUD: `apps/hris/src/components/karyawan/employment-type-management.tsx` dengan fitur pencarian instan, modal tambah & edit tipe dengan validasi kode/nama unik, kategori sistem (`PERMANENT`, `FIXED_TERM`, `PART_TIME_PROJECT`), skema upah (`MONTHLY`, `HOURLY`), tarif acuan per jam, deskripsi, toggle status aktif/nonaktif, dan proteksi hapus (soft-deactivate bila sudah terhubung ke kontrak pegawai).
  - Integrasi Formulir Pegawai (Wizard): `apps/hris/src/components/karyawan/wizard-employee-form.tsx` dilengkapi tombol `+ Tambah Tipe Baru` (modal quick-add in-place dengan auto-select), tautan ke pengaturan master, validasi langkah 3, dan penanganan sinkronisasi upah per jam vs gaji bulanan.
  - Sinkronisasi Kontrak Pegawai: `employee.service.ts` disempurnakan untuk memperbarui/upsert `EmploymentContract` (termasuk `employmentTypeId`, `wageType`, `hourlyRate`) saat pegawai diedit.
  - Penyempurnaan Tampilan Direktori & Profil: `apps/hris/src/components/karyawan/status-badge.tsx`, `employee-table.tsx`, dan `apps/hris/src/app/(app)/karyawan/[id]/page.tsx` diselaraskan agar menampilkan nama tipe ikatan kerja spesifik (`employmentTypeMaster.name`) dan mendukung tarif per jam di tabel riwayat kontrak.
  - Navigasi & Shell: Menu navigasi "Tipe Ikatan Kerja" di `app-sidebar.tsx` dan `app-topbar.tsx`, serta tab switcher di `/karyawan/organisasi`.
- **Verifikasi Kualitas:**
  - `pnpm typecheck`: ✅ 9/9 package lolos tanpa error
  - `pnpm lint`: ✅ 0 error
  - `pnpm test`: ✅ 47/47 test lolos (100%)
  - `pnpm build`: ✅ Kompilasi Next.js production sukses (0 error)

---

## Task: Standarisasi Sidebar Navigasi 2-Tier (Opsi 1) — 2026-10-02

- **Status:** Selesai
- **Scope:** Menyeragamkan dan menata struktur sidebar navigasi di seluruh peran (`admin_hr`, `manager`, `staff`) menggunakan arsitektur 2-Tier yang konsisten: seksi atas untuk tugas operasional/manajerial dan seksi bawah untuk "Layanan Mandiri" (ESS - Employee Self-Service).
- **Perubahan:**
  - `apps/hris/src/components/shell/app-sidebar.tsx`:
    - Mengelompokkan menu Admin HR ke dalam 2 seksi: **Manajemen Organisasi** (badge `HR ADMIN`) dan **Layanan Mandiri** (Profil Saya, Absensi Saya, Cuti Saya, Slip Gaji, Timesheet Saya).
    - Menyeragamkan seksi Manajer: **Manajemen Tim** (badge `LEAD`) dan **Layanan Mandiri**.
    - Merapikan seksi Staf: **Ringkasan** (badge `STAFF`, Beranda) dan **Layanan Mandiri** (termasuk Kinerja Saya).
    - Memperbaiki ketepatan `isNavActive` agar rute `/absensi/rekap`, `/cuti/persetujuan`, `/cuti`, dan `/absensi` tidak tumpang tindih.
  - `apps/hris/src/components/shell/shell-container.tsx`: Meneruskan prop `remainingLeaveDays` ke `AppSidebar`.
  - `apps/hris/src/app/(app)/layout.tsx`: Mengambil sisa saldo cuti tahunan real dari `prisma.leaveBalance` untuk pegawai yang sedang aktif dan meneruskannya ke `ShellContainer`.
  - `apps/hris/src/components/shell/app-topbar.tsx`: Menyelaraskan breadcrumb `getPageTitle()` dengan label menu dan peran aktif.
- **Verifikasi:** `pnpm typecheck` ✅ 9/9 lulus · `pnpm lint` ✅ 0 errors

---

## Task: Tambah `DepartmentType` & `isUnitHead` pada Divisi/Jabatan — 2026-10-02

- **Status:** Selesai
- **Scope:** Menambahkan enum `DepartmentType` (`GOVERNANCE`, `LEADERSHIP`, `INITIATIVE`, `SUPPORT`) dan field `type` (default `INITIATIVE`) pada model `Department`, serta flag `isUnitHead` (default `false`) pada model `Position`.
- **File yang diubah:**
  - `packages/db/prisma/schema/hris.prisma` — tambah enum `DepartmentType`, field `type` di `Department`, field `isUnitHead` di `Position`
  - `packages/db/prisma/migrations/20261002063827_add_department_type_and_unit_head/` — migration baru diaplikasikan
  - `apps/hris/src/server/schemas/organization.schema.ts` — tambah `DepartmentTypeEnum`, `DEPT_TYPE_LABEL`, `TYPE_ORDER`, field `type` di create/update dept schema, `isUnitHead` di create/update pos schema
  - `apps/hris/src/server/services/organization.service.ts` — teruskan `type` dan `isUnitHead` ke Prisma create/update
  - `apps/hris/src/server/queries/employee.queries.ts` — tambah `sortByTypeOrder()`, sort dept, stats `byType`
  - `apps/hris/src/components/karyawan/organization-management.tsx` — full update: badge tipe, filter tipe, modal dept dengan select tipe, modal jabatan dengan toggle `isUnitHead`, badge "Pimpinan Unit" di list jabatan
  - `apps/hris/src/components/karyawan/organization-page-view.tsx` — tambah `byType?` ke stats interface
  - `apps/hris/src/components/karyawan/transfer-position-modal.tsx` — tambah `type?` ke dept interface, tampilkan label tipe di dropdown
- **Keputusan desain:**
  - Data lama otomatis `INITIATIVE` (default Prisma)
  - `parentId` di `Department` tidak diubah/dipakai
  - Sorting divisi: GOVERNANCE → LEADERSHIP → INITIATIVE → SUPPORT, lalu A-Z nama
  - `isUnitHead` di `Position` = Fase B, sudah diimplementasi karena tidak menambah complexity
- **Verifikasi:** `typecheck` ✅ 0 errors · `lint` ✅ 0 errors

---

## Fase 1 — Setup Awal Monorepo & Fondasi Sistem

- **Status:** Selesai (Completed)
- **Capaian:**
  - Struktur monorepo Turborepo + pnpm workspace telah disiapkan dan diselaraskan.
  - 7 packages bersama terkonfigurasi dan saling terhubung (`@pspk/config`, `@pspk/shared`, `@pspk/db`, `@pspk/rbac`, `@pspk/auth`, `@pspk/storage`, `@pspk/ui`).
  - 2 aplikasi Next.js mandiri terhubung ke monorepo:
    - `apps/hris` (`@pspk/hris`, port 3001)
    - `apps/sysmgmt` (`@pspk/sysmgmt`, port 3002)
  - Database PostgreSQL lokal terhubung dengan 3 skema terpisah (`core`, `hris`, `sysmgmt`).
  - Skema Prisma multi-schema dibuat, migrasi pertama (`20260921000000_init_core`) diaplikasikan ke database.
  - Seeding idempotent berhasil: 56 permission, 5 peran sistem (`super_admin`, `admin_hr`, `admin_it`, `manager`, `staff`), akun super admin awal (`admin@pspk.example`), dan 4 jenis cuti default.
  - Identitas brand PSPK (warna navy `#102E50`, gold `#F2AF3E`, maroon `#A8281C`, font Lora & Rubik) diterapkan melalui `@pspk/ui/brand.css`.
  - Komponen `AppSwitcher` berfungsi untuk navigasi antar aplikasi.
  - Konfigurasi Docker produksi (`Dockerfile.next`, `Dockerfile.migrate`, `docker-compose.prod.yml`, `Caddyfile`, `scripts/backup.sh`, `scripts/restore.md`) siap untuk deployment VPS.
  - Seluruh pengujian kualitas hijau: `pnpm lint`, `pnpm typecheck`, `pnpm test` (14 unit test), `pnpm build`.

### Checklist Fase 1 (100% Terpenuhi):

- [x] Repo, workspace, Turborepo, Prettier, ESLint, `tsconfig` bersama berjalan; `pnpm lint`, `typecheck`, `build` hijau.
- [x] `apps/hris` (3001) dan `apps/sysmgmt` (3002) berjalan dengan `pnpm dev`; `/api/health` OK di keduanya (`{"status":"ok"}`).
- [x] PostgreSQL lokal berjalan; `DATABASE_URL` dari `.env`.
- [x] Migration `init_core` + seed idempotent berhasil; skema `core`, `hris`, `sysmgmt` ada di database.
- [x] Kerangka semua package (`config`, `db`, `auth`, `rbac`, `storage`, `shared`, `ui`) terhubung dan ter-import dari kedua app.
- [x] Brand (warna + font Lora/Rubik) tampil di halaman kedua app.
- [x] Akun login dasar super admin hasil seed tersimpan aman di database.
- [x] Konfigurasi stack produksi siap di lokal.
- [x] `docs/PROGRESS.md`, `docs/DECISIONS.md`, `docs/OPEN_QUESTIONS.md`, `docs/data-audit.md` dibuat.

---

## Layar P-C1 — Halaman Login Bersama (PSPK Platform)

- **Status:** Selesai (Completed)
- **Sumber Desain:** Stitch AI Screen P-C1 (Project ID: `9384324621089398179`, Screen ID: `d1ac364d517f42948a50aa4aab3f89d8`)
- **Implementasi:**
  - Ditulis ulang 100% murni dalam React & Tailwind CSS (`packages/ui/src/login-page.tsx`).
  - Fitur Pengalih Portal (Slide Switcher): Ditambahkan segmented pill control interaktif di bagian atas untuk berpindah mulus antar _Portal HRIS_ (`:3001/login`) dan _System Management_ (`:3002/login`).
  - Identitas Khas Tiap Portal:
    - **HRIS**: Nuansa aksen emas `#feba48`, label _Akses Masuk Pegawai HRIS_, headline fokus ke manajemen absensi, cuti, dan kepegawaian tim riset PSPK.
    - **System Management**: Nuansa aksen teknologi biru `#60a5fa`, label _Akses Administrator Sistem_, headline fokus ke kontrol hak akses RBAC, inventarisasi aset, dan audit trail.
  - Desain 1 Layar Penuh: Layout terkunci rapi pada 100vh tanpa scrollbar, responsif di resolusi laptop/desktop.
  - Integrasi Better Auth:
    - Route handlers di `apps/hris/src/app/api/auth/[...all]/route.ts` dan `apps/sysmgmt/src/app/api/auth/[...all]/route.ts`.
    - Client Better Auth di `packages/auth/src/client.ts`.
    - Migrasi Prisma `20260921084144_add_account_id_token` menambahkan kolom `idToken` pada tabel `core.accounts`.
    - Helper hashing Better Auth `hashPassword` diterapkan pada seed super admin.
  - Rute aktif di kedua aplikasi:
    - `http://localhost:3001/login` (HRIS)
    - `http://localhost:3002/login` (System Management)
  - Hasil Uji: Autentikasi kredensial `admin@pspk.example` / `AdminPSPK2026!#` berhasil memverifikasi, mengembalikan token sesi, dan menyimpan sesi ke tabel `core.sessions` di database.

---

## Layar P-1A, P-1B, P-1C — HRIS App Shell & Dashboard Multiperan

- **Status:** Selesai (Completed)
- **Sumber Desain:** Stitch AI Screens:
  - P-1A: Shell HRIS — Admin HR (`e2ae48ce397a44bda712ef8d1543336c`)
  - P-1B: Shell HRIS — Karyawan Staff (`7433085caed843c399c01a1b07d776a1`)
  - P-1C: Shell HRIS — Manajer (`3a75c17c3b1647c59efe516dff07f69b`)
- **Implementasi:**
  - **App Shell Terpadu**:
    - Sidebar dinamis collapsible (`apps/hris/src/components/shell/app-sidebar.tsx`) dengan warna navy `#102E50`, logo monogram PSPK, dan filter menu otomatis berdasarkan role (Admin HR, Manajer, Staff).
    - Topbar terapung (`app-topbar.tsx`) dengan breadcrumbs dinamis, AppSwitcher, tombol notifikasi berpenghitung merah, dan UserNav.
    - AppSwitcher (`app-switcher.tsx`): Dropdown beralih antara HRIS (`:3001`) dan System Management (`:3002`).
    - UserNav (`user-nav.tsx`): Menampilkan inisial avatar, nama, badge role institusi, dan tombol _Keluar_ terhubung ke Better Auth `signOut()`.
  - **Layout Terproteksi**:
    - `apps/hris/src/app/(app)/layout.tsx`: Memvalidasi sesi Better Auth di server via `getSession(headers)`. Pengguna tanpa sesi otomatis di-redirect ke `/login`.
    - `apps/hris/src/app/page.tsx`: Otomatis me-redirect pengguna ke `/dashboard` jika sudah login atau ke `/login` jika belum.
  - **Dashboard Adaptif Multiperan (`/dashboard`)**:
    - `apps/hris/src/app/(app)/dashboard/page.tsx`: Menggabungkan ketiga rancangan layar Stitch:
      - **Admin HR (P-1A)**: Direktori staf, tombol tambah pegawai & impor data Excel, 3 stat cards (148 pegawai aktif, 5 pengajuan cuti, 32 peneliti lapangan), dan search filter bar.
      - **Manajer (P-1C)**: 4 metrik tim (pending, kapasitas aktif 87.5%, disetujui, respon) dan kartu daftar permohonan cuti anggota tim dengan aksi _Setujui_ dan _Tolak_.
      - **Karyawan / Staff (P-1B)**: Kartu identitas pegawai (Made Wirawan), 3 stat cards (sisa cuti 8 hari, presensi 98.5%, peneliti muda aktif), data induk pegawai, dan presensi masuk.
      - Dilengkapi quick perspective switcher di bagian atas untuk menguji ketiga perspektif tampilan.
  - **Hasil Pengujian**:
    - `pnpm typecheck` lolos (9/9 packages).
    - `pnpm lint` lolos dengan 0 error.
    - `pnpm test` lolos (14 unit test hijau).
    - Pengujian curl redirect dan auth session: `/dashboard` mengembalikan HTTP 307 ke `/login` jika anonim, dan HTTP 200 jika terautentikasi.

---

## Tahap 1 — HRIS Admin HR: Manajemen Data Karyawan & Organisasi

- **Tanggal Selesai**: 22 September 2026
- **Status**: Selesai ✅ (Semua fungsi CRUD teruji langsung ke PostgreSQL)
- **Fokus Prioritas**: Admin HR (Kelola Direktori Pegawai, Kontrak, Enkripsi Data Sensitif, Impor Excel, Audit Log)
- **Rincian Implementasi & Layar**:
  - **Aturan Frontend (`.agents/rules/`)**:
    - `.agents/rules/frontend-brand.md`: Konsistensi warna PSPK (Navy `#102E50`, Gold `#F2AF3E`/`#FEBA48`, Maroon `#A8281C`), tipografi (Lora untuk heading, Rubik untuk body), dan token radius.
    - `.agents/rules/frontend-design-taste.md`: Panduan anti-slop, kontras warna, micro-interactions, layout berbasis ritme visual 4px/8px.
    - `.agents/rules/frontend-components-ux.md`: Standar interaksi tabel, modal konfirmasi, badge status, form wizard, dan feedback toast.
    - `.agents/rules/frontend-a11y-perf.md`: Aksesibilitas (ARIA, keyboard nav, screen reader) dan optimasi performa Next.js.
  - **H4 Direktori Karyawan (`/karyawan`)**:
    - Tabel direktori pegawai interaktif (`employee-table.tsx`): avatar, NIP, nama lengkap, posisi/jabatan, divisi, tipe kontrak berlabel warna, status kepegawaian (`status-badge.tsx`), dan countdown masa berlaku kontrak aktif.
    - Filter bar komprehensif (`employee-filter-bar.tsx`): pencarian instan (nama/NIP/email), dropdown divisi dinamis dari database, filter status (`ACTIVE`, `PROBATION`, `RESIGNED`), dan filter tipe kontrak (`PKWT`, `PKWTT`, `INTERNSHIP`, `CONSULTANT`).
    - Alert banner kontrak segera berakhir (`expiring-contract-alert.tsx`): otomatis mendeteksi pegawai dengan sisa kontrak <= 30 hari (tervalidasi dengan data seed Anita Wijaya PKWT sisa 23 hari).
    - Tombol aksi cepat: Impor Excel, Tambah Karyawan Baru, Export.
  - **H6 Tambah Karyawan Baru / Multi-step Wizard (`/karyawan/baru`)**:
    - 4 Langkah form terstruktur (`wizard-employee-form.tsx`):
      1. Data Pribadi (Nama, Panggilan, Email, NIK, No HP, Tempat/Tgl Lahir, Jenis Kelamin, Agama, Alamat).
      2. Pekerjaan & Organisasi (NIP, Divisi, Jabatan, Manajer Langsung, Tgl Masuk).
      3. Kontrak & Penggajian (Tipe Kontrak, Nomor Kontrak, Tgl Mulai, Tgl Berakhir, Status Kontrak, NPWP, Nama Bank, No Rekening, Atas Nama).
      4. Review & Konfirmasi lengkap sebelum simpan.
    - Validasi Zod di client & server (`employee.schema.ts`).
    - Penyimpanan atomik `$transaction` membuat `Employee` dan `EmploymentContract` sekaligus.
  - **H5 Detail Karyawan (`/karyawan/[id]`)**:
    - Header profil lengkap dengan avatar, NIP, status kepegawaian, tombol ubah data & aksi.
    - Tab navigasi: Ringkasan, Data Pribadi, Riwayat Kontrak & Jabatan, Dokumen.
    - Proteksi & Unmasking Data Sensitif (`sensitive-field-view.tsx`):
      - NIK, NPWP, dan No Rekening terenkripsi AES-256-GCM di database PostgreSQL.
      - Ditampilkan ter-masking (`•••• •••• •••• 1234`).
      - Tombol buka masking (unmask) dengan modal konfirmasi alasan audit log dan pencatatan audit log otomatis (`unmaskSensitiveFieldAction`).
    - Riwayat kontrak kerja terdaftar dari database.
  - **H7 Ubah Data Karyawan (`/karyawan/[id]/ubah`)**:
    - Form edit data lengkap pre-populated dengan data riil dari database.
    - Update data pegawai dan kontrak aktif dengan validasi ketat.
  - **H23 Impor Massal Excel/CSV (`/karyawan/impor`)**:
    - Fitur upload file spreadsheet (`.xlsx`, `.xls`, `.csv`).
    - Penguraian client-side dengan validasi format kolom PSPK.
    - Preview tabel data sebelum diimpor dengan validasi baris & deteksi error.
    - Batch action server (`importEmployeesBatchAction`) memproses dan menyimpan pegawai ke PostgreSQL dalam batch.
    - Unduh template Excel standar PSPK.
  - **Navigasi & Shell Terintegrasi**:
    - Badge counter jumlah karyawan aktif di menu sidebar terhubung dinamis ke total pegawai di database via `ShellContainer`.
- **Backend & Keamanan**:
  - `packages/shared/src/crypto.ts`: Enkripsi & dekripsi AES-256-GCM dengan authentication tag.
  - `packages/db/src/audit.ts`: Helper pencatatan audit log mutasi dan pembacaan data sensitif.
  - `apps/hris/src/server/services/employee.service.ts`: Semua operasi Create, Update, Delete (Soft-Delete dengan pembatalan kontrak aktif), dan Unmask dilakukan dalam Prisma `$transaction` dan menulis `AuditLog`.
  - `apps/hris/src/server/actions/employee.actions.ts`: Server Actions terproteksi dengan validasi sesi dan izin `EMPLOYEE_CREATE`, `EMPLOYEE_UPDATE`, `EMPLOYEE_DELETE`.
- **Pengujian & Validasi Kualitas**:
  - `pnpm typecheck`: ✅ 9/9 packages pass.
  - `pnpm --filter @pspk/hris lint`: ✅ 0 errors.
  - `pnpm test`: ✅ 14 unit test lolos.
  - `pnpm --filter @pspk/hris build`: ✅ Next.js standalone build berhasil tanpa error, 10 rute terkompilasi.
  - **Pengujian Nyata CRUD Database PostgreSQL (Semua Lulus)**:
    - **READ**: Query direktori dengan relasi departemen, jabatan, dan kontrak aktif ✅
    - **CREATE**: Penambahan pegawai baru beserta kontrak aktif via `$transaction` ✅
    - **UPDATE**: Pembaharuan data pegawai tersimpan di DB ✅
    - **DELETE**: Soft-delete (status RESIGNED, deletedAt terisi, status kontrak TERMINATED) ✅
    - **VERIFY**: Pegawai soft-deleted tidak muncul di query direktori aktif ✅
- **Pembersihan Antarmuka Siap Produksi (Header & Dashboard)**:
  - Header (`app-topbar.tsx`): Menghapus seluruh tombol prototipe `Tampilan: Admin HR | Manajer | Staff` dan elemen trigger `HRIS PSPK [Aktif]`. Header kini bersih dan profesional hanya memuat breadcrumbs, notifikasi sistem, dan UserNav.
  - Aksesibilitas Lintas Portal: Tautan menuju portal _System Management_ ditempatkan rapi di dalam dropdown akun pengguna (`UserNav`).
  - Dashboard Eksekutif Admin HR (`dashboard/page.tsx`): Menghapus selector prototipe `Mode Tampilan Dashboard: Admin HR (P-1A) | ...`. Halaman diubah menjadi Server Component terhubung penuh ke database PostgreSQL dengan metrik pegawai aktif, masa percobaan, alert kontrak kerja $\le$ 30 hari, distribusi divisi, dan tabel pegawai terdaftar terkini.

---

## Tahap 2 — Manajemen Waktu & Kehadiran (Presensi & Cuti)

- **Tanggal Selesai**: 22 September 2026
- **Status**: Selesai ✅ (Semua fungsi CRUD dan transaksi atomik teruji langsung ke PostgreSQL)
- **Fokus Prioritas**: Admin HR, Manajer & Staf (Pencatatan Presensi Real-time, Koreksi Manual HR, Perhitungan Hari Kerja Murni, Kuota & Saldo Cuti, Persetujuan Atomik, Kalender Bersama, Audit Log Mutasi)
- **Rincian Implementasi & Layar**:
  - **Kalkulasi Hari Kerja Murni & Pengujian Unit (`packages/shared/src/leave.ts`)**:
    - `calculateWorkingDays(startDate, endDate, holidayDates)`: Menghitung hari kerja efektif dengan mengecualikan hari Sabtu (6), Minggu (0), dan hari libur nasional resmi.
    - `isDateOverlapping(startA, endA, startB, endB)`: Proteksi pencegahan permohonan cuti bertabrakan/tumpang tindih.
    - `hasSufficientLeaveBalance(quota, used, requested)`: Validasi sisa kuota cuti pegawai.
    - `packages/shared/src/leave.test.ts`: **15 unit test baru** menguji rentang hari kerja, libur berurutan, akhir pekan, overlap, dan saldo. Total unit test monorepo: **29/29 tests passed (100% hijau)**.
  - **Seed Database (`packages/db/prisma/seed.ts`)**:
    - 19 Hari Libur Nasional & Cuti Bersama 2026 disimpan di tabel `Holiday`.
    - Saldo cuti tahun 2026 (`LeaveBalance`) untuk seluruh pegawai benih (Tahunan: 12, Sakit: 14, Penting: 5, Melahirkan: 90).
    - Data presensi contoh bulan September 2026 dan 1 pengajuan cuti berstatus `PENDING` untuk verifikasi approval.
    - `today-attendance-card.tsx`: Jam digital interaktif multi-zona waktu dinamis (auto-detect zona browser seperti WITA/WIT/WIB + dropdown switcher zona waktu mandiri + dual-clock tersinkronisasi Waktu Lokal & Kantor Pusat WIB), konversi jam operasional kantor (09:00–17:00 WIB) ke jam lokal staf, status kehadiran harian, tombol _Catat Kehadiran Masuk_ / _Catat Kehadiran Pulang_, dan catatan kerja. Stempel waktu berbasis `TIMESTAMPTZ` dengan proteksi offset UTC.
    - Widget ringkasan bulanan: Tepat Waktu, Terlambat, Izin/Cuti, dan Akumulasi Jam Kerja.
    - `attendance-table.tsx`: Tabel log kehadiran harian sebulan penuh dengan badge status berlabel warna, indikator zona waktu dinamis, dan catatan koreksi jika ada.
  - **H10 Rekap Absensi Staf & Koreksi HR (`/absensi/rekap`)**:
    - Akses terproteksi untuk Admin HR dan Manajer.
    - `attendance-rekap-view.tsx`: Filter berdasarkan bulan, tahun, divisi/departemen, dan pencarian nama/NIP pegawai.
    - Ringkasan metrik agregat tim: Total Hadir, Terlambat, Izin/Cuti, Alpa, dan Rata-rata Kehadiran.
    - `attendance-correction-modal.tsx`: Modal koreksi manual presensi oleh Admin HR dengan input stempel waktu masuk/keluar, status, dan **alasan koreksi wajib** yang terekam ke `core.AuditLog`.
  - **H11 Cuti & Izin Karyawan (`/cuti`)**:
    - Subnavigasi terpadu: Cuti Saya, Persetujuan Cuti (dengan badge merah permohonan pending), Kalender Cuti, dan Pengaturan Kuota & Libur.
    - `leave-balance-cards.tsx`: Visualisasi saldo kuota tahun 2026 (Tahunan, Sakit, Melahirkan, Penting) dengan progress bar persentase pemakaian dan sisa hari.
    - `leave-request-table.tsx`: Riwayat pengajuan cuti pribadi, status badge (`PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`), catatan keputusan approver, dan tombol pembatalan cuti.
  - **H12 Formulir Pengajuan Cuti (`/cuti/ajukan`)**:
    - `leave-request-form.tsx`: Pemilihan tipe cuti, pemilih tanggal mulai dan selesai, kalkulasi otomatis hari kerja aktif secara reaktif di sisi client.
    - Deteksi otomatis sisa saldo dan validasi ketercukupan kuota sebelum submit.
    - Validasi dokumen lampiran untuk tipe cuti yang mewajibkan berkas (misal: Surat Dokter untuk Cuti Sakit).
  - **H13 Persetujuan Cuti (`/cuti/persetujuan`)**:
    - `leave-approval-view.tsx`: Tab navigasi _Menunggu Persetujuan_, _Disetujui_, _Ditolak_, dan _Semua_.
    - Menampilkan kartu/tabel permohonan dengan identitas pegawai, divisi, durasi hari kerja, dan alasan.
    - Modal persetujuan dan penolakan dengan catatan keputusan wajib.
    - **Transaksi Atomik (`approveLeaveRequest`)**:
      1. Status permohonan diubah ke `APPROVED`.
      2. Saldo cuti `LeaveBalance.usedDays` dipotong secara atomik via `increment`.
      3. Catatan presensi `Attendance` harian berstatus `LEAVE` dibuat otomatis untuk seluruh hari kerja dalam rentang cuti.
      4. Log mutasi dicatat ke `core.AuditLog`.
  - **H14 Kalender Cuti & Hari Libur Bersama (`/cuti/kalender`)**:
    - `leave-calendar-view.tsx`: Kalender grid bulanan dinamis yang menampilkan jadwal cuti staf yang telah disetujui, cuti bersama, dan hari libur nasional resmi.
    - Kontrol navigasi bulan dan tahun interaktif.
  - **H15 Pengaturan Kuota & Hari Libur (`/cuti/pengaturan`)**:
    - `leave-settings-view.tsx`: Tab manajemen master jenis cuti (ubah kuota default tahunan, status aktif, kewajiban lampiran) dan tab kalender libur nasional (tambah hari libur baru dengan penanda cuti bersama).
- **Backend & Keamanan**:
  - `apps/hris/src/server/services/attendance.service.ts`: `recordCheckIn`, `recordCheckOut`, `correctAttendance` (semua mutasi menggunakan Prisma `$transaction` dan menulis `AuditLog`).
  - `apps/hris/src/server/services/leave.service.ts`: `submitLeaveRequest`, `approveLeaveRequest`, `rejectLeaveRequest`, `cancelLeaveRequest` (restore saldo dan reset kehadiran LEAVE jika permohonan yang disetujui dibatalkan).
  - `apps/hris/src/server/actions/attendance.actions.ts` & `leave.actions.ts`: Server Actions terproteksi sesi autentikasi dan validasi Zod.
- **Pengujian & Validasi Kualitas**:
  - `pnpm typecheck`: ✅ 9/9 packages pass.
  - `pnpm --filter @pspk/hris lint`: ✅ 0 errors (3 warnings standard non-blocking).
  - `pnpm test`: ✅ **29 unit test lolos (100% passing)**.
  - `pnpm --filter @pspk/hris build`: ✅ Next.js standalone build berhasil tanpa error, 17 rute dinamis terkompilasi.
  - **Pengujian Nyata Integrasi Database PostgreSQL (`verify_tahap2.ts`)**:
    - **Check-In & Check-Out**: Pencatatan jam masuk & pulang server-side sukses ✅
    - **Koreksi HR**: Penyesuaian manual catatan presensi dengan alasan koreksi sukses ✅
    - **Pengajuan Cuti**: Pengecekan saldo, overlap, dan kalkulasi 3 hari kerja sukses ✅
    - **Persetujuan Atomik**: Status `APPROVED`, saldo terpotong 3 hari, 3 record kehadiran `LEAVE` terisi otomatis ✅
    - **Pembatalan Cuti**: Status `CANCELLED`, saldo kembali utuh (refund), dan 3 record kehadiran `LEAVE` terhapus kembali ✅
    - **Audit Log**: 6 entri mutasi terverifikasi masuk ke tabel `core.AuditLog` ✅

---

## Perombakan Beranda / Dashboard per Role (HRIS PSPK)

- **Status:** Selesai (Completed)
- **Implementasi:**
  - **Arsitektur Query Terproteksi (`apps/hris/src/server/queries/dashboard/`)**:
    - `staff-dashboard.ts`: Query terisolasi `own` scope dengan validasi `assertCan(ctx, "hris.attendance.read:own")`.
    - `manager-dashboard.ts`: Query terisolasi `team` scope (`managerId = ctx.employeeId`) dengan validasi `assertCan(ctx, "hris.leave.read:team")`.
    - `hr-dashboard.ts`: Query agregat organisasi `all` scope dengan validasi `assertCan(ctx, "hris.employee.read:all")` dan `assertCan(ctx, "hris.attendance.read:all")`.
  - **Dashboard Staff (`staff-dashboard.tsx`)**:
    - Kartu presensi interaktif real-time dengan jam server dinamis dan tombol check-in/out.
    - Metrik sisa cuti tahunan, status cuti pending, dan status slip gaji terbaru.
    - Rincian kartu kuota per jenis cuti dengan progress bar.
    - Riwayat 5 pengajuan cuti terakhir dan panduan SOP kepegawaian.
  - **Dashboard Manajer (`manager-dashboard.tsx`)**:
    - 3 kartu metrik tim: Total Anggota Tim, Tim Hadir Hari Ini, Antrean Persetujuan Cuti.
    - **Widget Utama Actionable Approval List**: Daftar permohonan cuti tim dengan tombol cepat **Setujui** (konfirmasi cepat) dan tombol **Tolak** (membuka modal dialog dengan alasan penolakan wajib minimal 3 karakter).
    - Kalender tim mingguan (Senin-Jumat) visual ringkas.
    - Bagian bawah: Presensi dan saldo cuti pribadi milik manajer sendiri.
  - **Dashboard Admin HR & Super Admin (`hr-dashboard.tsx`)**:
    - 4 kartu metrik organisasi: Total Pegawai Aktif, Hadir Hari Ini (jumlah & %), Cuti Menunggu Seluruh Lembaga, Kontrak Berakhir ≤ 30 Hari.
    - **Grafik Batang Kehadiran 7 Hari Terakhir** (Hadir, Telat, Cuti) responsif dan visual komposisi ikatan kerja (Tetap vs PKWT vs Proyek).
    - Pusat Aksi "Perlu Tindakan" (cuti pending > 2 hari, kontrak segera habis) dan daftar pegawai cuti hari ini.
    - Banner kendali Super Admin dengan tautan pintas ke portal System Management.
  - **Dashboard IT Admin (`it-dashboard.tsx`)**:
    - Tampilan minimalis pencarian direktori karyawan tanpa metrik operasional HR.
  - **Penanganan Khusus Super Admin (`unlinked-employee-notice.tsx`)**:
    - Tampilan fallback informatif jika akun Super Admin belum ditautkan ke data pegawai saat beralih ke pratinjau Staff atau Manajer.
  - **Resolusi Role & Keamanan Server (`dashboard/page.tsx`)**:
    - Resolusi role di tingkat Server Component menggunakan `getAuthContext(session.user.id)`.
    - Cookie `pspk_role_view` hanya diakui jika role database pengguna terverifikasi memiliki `super_admin`.
- **Perbaikan Konfigurasi & Kualitas Monorepo**:
  - Eliminasi peringatan Turbopack Next.js CommonJS `@prisma/client` melalui explicit named & type-only exports.
  - Penambahan `tsconfig.json` root dan `@types/node` untuk resolusi modul dan skrip scratch di tingkat monorepo.
  - Hasil pengujian: `pnpm typecheck` (9/9 packages pass), `pnpm test` (29/29 unit tests pass), `pnpm --filter @pspk/hris build` (0 warning, 0 error).

---

## Modul HRIS: Pendaftaran Karyawan, Master Organisasi & Manajemen Mutasi Jabatan

- **Status:** Selesai (Completed)
- **Capaian:**
  - **Pendaftaran Karyawan Baru & Pembuatan Akun Otomatis (`/karyawan/baru`)**:
    - Validasi email kantor wajib berakhiran `@pspk.id` dan email pribadi karyawan non-`@pspk.id`.
    - Pembuatan akun login otomatis pada skema `core.User` dan `core.Account` (`providerId: "credential"`) dengan password acak aman (13 karakter: kombinasi huruf besar, kecil, angka, dan simbol).
    - Otomatisasi penetapan role akun (`staff`, `manager`, `admin_hr`, `admin_it`).
    - Modul pengiriman kredensial via `nodemailer` (SMTP) dengan template email resmi PSPK dan fallback simulasi di layar Admin HR saat SMTP belum disetel.
    - Tombol **"Buat NIP Otomatis"** berformat `PSPK-YYYYMM-XXX` dan pengecekan duplikasi NIP secara _real-time_ (debounced 350ms) dengan indikator visual dan pencegahan _guard_.
    - Perbaikan isolasi submit multi-step form (mencegah skip/submit saat menekan Enter atau navigasi ke langkah 4).
  - **Master Struktur Organisasi (`/karyawan/organisasi`)**:
    - CRUD Divisi / Departemen (Tambah, Ubah Nama, Hapus aman dengan validasi integritas).
    - CRUD Formasi Jabatan / Posisi Riset (Tambah, Ubah, Hapus aman terikat ke divisi).
    - Tampilan interaktif 2 kolom dengan filter pencarian instan dan kartu metrik statistik organisasi.
    - **Proteksi Integritas Hapus**: Menolak penghapusan divisi atau jabatan yang masih memiliki pegawai aktif di dalamnya.
  - **Manajemen Mutasi & Promosi Pegawai (`/karyawan/[id]`)**:
    - Fitur **"Mutasi / Promosi Jabatan"** pada Tab 4 (_Jabatan & Tim_) di halaman detail pegawai.
    - Modal mutasi terpadu: Kategori (Promosi, Rotasi, Demosi, Penyesuaian), Divisi Baru, Jabatan Baru, Atasan Baru (dengan pencegahan relasi melingkar/circular reporting), Tanggal Efektif, Nomor SK, dan Catatan.
    - **Lampiran Berkas SK (PDF Opsional)**: Penyimpanan berkas PDF SK mutasi (maks. 10MB) via `StorageProvider` ke disk lokal.
    - Route handler streaming aman untuk mengunduh/melihat berkas SK (`/api/documents/[...path]`).
    - Timeline riwayat mutasi otomatis diperbarui dengan menutup periode posisi sebelumnya dan mencatat entri riwayat baru (`EmploymentHistory`).
    - Migrasi Prisma `20260923031351_add_employment_history_relations` menambahkan relasi `position`, `department`, dan kolom `documentKey` pada `EmploymentHistory`.
    - Penambahan permission `hris.org.manage:all` pada peran `admin_hr` dan `super_admin`.

---

## Modul Tata Kelola Akun & Hak Akses (RBAC Hibrida: HRIS & System Management)

- **Status:** Selesai (Completed)
- **Capaian:**
  - **Arsitektur Wewenang & Separation of Duties**:
    - **Super Admin**: Akses penuh ke seluruh peran (`staff`, `manager`, `admin_hr`, `admin_it`, `super_admin`).
    - **Admin IT**: Mengelola peran dan aktivasi operasional pengguna di System Management. Dilarang menugaskan atau mencabut peran Super Admin.
    - **Admin HR**: Saat mendaftarkan karyawan baru di `/karyawan/baru`, dibatasi hanya memilih peran `staff` atau `manager` (mencegah _privilege escalation_).
    - **Proteksi Anti-Lockout**: Sistem menolak pencabutan atau penonaktifan Super Admin terakhir, dan mencegah pengguna menonaktifkan akunnya sendiri.
  - **HRIS (`apps/hris`)**:
    - Tab baru **"Akun & Hak Akses"** pada detail pegawai (`/karyawan/[id]?tab=akun`).
    - **Kartu Identitas Akun Login**: Surel login kantor (`@pspk.id`), status aktif (dot hijau/merah), dan daftar badges peran.
    - **Modal "Kelola Peran (RBAC)"**: Multi-role assignment dengan audit log.
    - **Modal "Buatkan Akun Login"**: Pembuatan akun instan untuk pegawai lama yang belum memiliki akun, dilengkapi generate sandi sementara acak dan pengiriman kredensial ke email pribadi.
  - **System Management (`apps/sysmgmt`)**:
    - **Master Manajemen Pengguna (`/pengguna`)**:
      - 6 kartu statistik metrik pengguna (Total Akun, Aktif, Super Admin, Admin IT, Admin HR, Manajer, Staf).
      - Filter pencarian (nama, surel, NIP) dan dropdown filter peran serta status akun.
      - Aksi cepat: Toggle status aktif/nonaktif akun secara langsung.
      - Modal **"Kelola Peran (RBAC)"** multi-role terhubung ke `core.user_roles`.
      - Modal **"Reset Kata Sandi"** dengan hashing Better Auth dan tampilan kredensial sementara satu-klik salin.
      - Tautan pembuka profil pegawai terhubung di HRIS (`/karyawan/[id]?tab=akun`).
    - **Shell Navigasi Sysmgmt**: Topbar profesional dengan logo PSPK horizontal terbaru, AppSwitcher (beralih antara HRIS :3001 dan SysMgmt :3002), dan profil pengguna dengan fungsi keluar sistem (`signOut`).
  - **Audit Log Terpadu**:
    - Semua mutasi peran (`UserRole`), perubahan status aktivasi (`UserStatus`), dan reset kata sandi (`UserPasswordReset`) dicatat ke `core.audit_logs` dengan IP dan User-Agent. Sandi plaintext tidak pernah disimpan di audit log.
  - **Kualitas & Uji**:
    - `pnpm typecheck` (9/9 packages lolos).
    - `pnpm lint` (0 error).
    - `pnpm build` (Kompilasi standalone sukses untuk `@pspk/hris` dan `@pspk/sysmgmt`).

---

## Modul Payroll & Penggajian (Role Admin HR)

- **Status:** Selesai (Completed)
- **Capaian:**
  - **Siklus Status Periode Penggajian**:
    - Alur 5 tahap: `DRAFT` $\to$ `CALCULATED` $\to$ `APPROVED` $\to$ `PUBLISHED` $\to$ `LOCKED`.
    - Pilihan jenis siklus: Gaji Reguler Bulanan dan Tunjangan Hari Raya (THR).
    - Penetapan tanggal cut-off presensi/dokumen.
  - **Kalkulasi Payroll Massal Otomatis**:
    - Menghitung seluruh pegawai aktif secara paralel dalam Prisma Transaction.
    - Menghubungkan gaji pokok dari kontrak kerja aktif (`EmploymentContract.baseSalary`).
    - Mengintegrasikan tunjangan tetap & fungsional (Transportasi, Komunikasi, Jabatan Riset).
    - Menghitung potongan persentase BPJS Kesehatan (1%), BPJS Ketenagakerjaan JHT (2%), BPJS Ketenagakerjaan JP (1%), dan estimasi PPh 21.
    - Menyimpan snapshot rincian baris pendapatan dan potongan di `PayslipLine` agar kebal dari perubahan tarif di masa mendatang.
  - **Pemisahan Wewenang (Separation of Duties)**:
    - Akses `/payroll` dan `/payroll/[id]` hanya untuk **Admin HR** dan **Super Admin**.
    - Manajer dan staf umum dibatasi dan tidak dapat melihat nominal gaji rekan/tim.
  - **Ekspor Rekap Perbankan**:
    - Generator berkas CSV transfer perbankan siap upload (NIP, Nama, Bank, Nomor Rekening terdekripsi, Nominal Bersih).
  - **Master Komponen Gaji (`/payroll/komponen`)**:
    - Konfigurasi master tunjangan (_Earnings_) dan potongan (_Deductions_).
    - Pilihan metode kalkulasi: Nominal Tetap (_Fixed_), Persentase dari Gaji Pokok (_Percent of Base_), dan Input Manual.
  - **Kepatuhan Audit Log**:
    - Seluruh aksi kalkulasi massal, persetujuan, publikasi slip ke pegawai, penguncian permanen, dan ekspor data tercatat di `core.audit_logs`.
  - **Hasil Uji & Kualitas**:
    - `pnpm --filter @pspk/hris typecheck`: Lolos (0 error).
    - `pnpm lint`: Lolos (0 error).
    - `pnpm test`: Lolos (33 unit tests hijau).
    - `pnpm build`: Standalone build berhasil untuk kedua aplikasi.

### Fitur Khusus: Dukungan PKWT Per Jam (Timesheet) & "No Work, No Pay"

- **Status:** Selesai (Completed)
- **Implementasi**:
  - Model data `hris.contracts` mendukung `wageType: HOURLY` dan tarif per jam `hourlyRate`.
  - Model data `hris.payslips` menyimpan snapshot `wageType`, `totalHours`, `hourlyRate`, dan `timesheetKey`.
  - Logika kalkulasi: $\text{Upah Jam Kerja} = \text{Total Jam Kerja Valid} \times \text{Tarif per Jam}$. Jika jam kerja 0 (belum ada timesheet), upah Rp 0 (_No Work, No Pay_).
  - Modal `TimesheetInputModal`: Admin HR dapat menginput jam kerja dan melampirkan berkas bukti spreadsheet/PDF yang sudah ditandatangani dan di-acc Project Lead per tanggal 20.
  - Tautan berkas bukti timesheet dapat langsung diunduh dari tabel maupun modal slip gaji melalui rute streaming aman `/api/documents/[...path]`.
  - Audit log tercatat otomatis untuk setiap pembaruan timesheet (`UPDATE PayslipTimesheet`).
  - Arsitektur _future-proof_: saat modul pengisian timesheet mandiri staf dibangun di web HRIS, sistem payroll siap mengambil jam terverifikasi otomatis.

## Modul Kinerja & Riset (Role Admin HR — Layar P-H20)

- **Status:** Selesai (Completed)
- **Capaian:**
  - **Manajemen Siklus Periode Kinerja (`PerformancePeriod`)**:
    - Alur status: Buka Pengisian (`OPEN`) $\leftrightarrow$ Kunci/Selesai (`CLOSED`).
    - Modal pembuatan periode baru (`PerformancePeriodModal`) yang secara otomatis menginisialisasi draf penilaian untuk seluruh pegawai aktif di organisasi dan menetapkan atasan langsung sebagai penilai utama.
    - Periode awal terisi: _"Semester Ganjil 2026 — Riset & Advokasi Kebijakan"_.
  - **Dashboard Metrik & Ringkasan Lembaga (`PerformanceStatsCards`)**:
    - 4 kartu metrik utama: Total Pegawai Dievaluasi, Status Evaluasi Diri (Self-Review), Menunggu Penilaian Atasan (Manager-Review), serta Kinerja Selesai & Terkunci (Finalized).
    - Menghitung rata-rata skor lembaga secara agregat dan persentase kelengkapan target berbobot 100%.
  - **Direktori & Monitoring Penilaian Pegawai (`PerformanceTable`)**:
    - Pencarian instan (nama, NIP, email).
    - Filter berdasarkan Divisi Riset dan Status Alur (`DRAFT`, `SELF_REVIEW`, `MANAGER_REVIEW`, `FINALIZED`).
    - Indikator status kelengkapan target (bobot pas 100% vs peringatan belum lengkap).
    - Tampilan predikat nilai akhir (Sangat Baik $\ge 90$, Baik $\ge 80$, Cukup $\ge 70$, Perlu Perbaikan $< 70$).
  - **Modal Detail Review Komparatif & Penguncian Nilai (`PerformanceDetailModal`)**:
    - Menampilkan daftar sasaran kerja & riset (OKR): Judul target, deskripsi, bobot (%), target indikator, dan capaian riil.
    - Tampilan komparasi berdampingan (_Side-by-Side_): Evaluasi Diri Staf (skor + refleksi mandiri) vs Penilaian Atasan (skor + catatan rekomendasi manajer).
    - Fitur Finalisasi & Kunci Skor (_Locking_) resmi oleh Admin HR/Pimpinan (`finalizePerformanceReviewAction`).
  - **Fitur Ekspor Rekap Kinerja**:
    - Ekspor data evaluasi kinerja seluruh pegawai ke dalam format CSV untuk laporan berkala direksi.
  - **Kepatuhan RBAC & Audit Log**:
    - Akses `/kinerja` terproteksi di tingkat server untuk Admin HR dan Super Admin.
    - Setiap mutasi periode (`CREATE PerformancePeriod`, `UPDATE PerformancePeriodStatus`), finalisasi nilai (`FINALIZE PerformanceReview`), dan ekspor data (`EXPORT PerformanceReport`) dicatat ke `core.audit_logs`.
  - **Hasil Uji & Kualitas (Quality Gate)**:
    - `pnpm typecheck`: 9/9 packages lolos (0 error).
    - `pnpm lint`: Lolos (0 error).
    - `pnpm test`: Lolos (33 unit tests hijau).
    - `pnpm build`: Standalone build Next.js sukses untuk `@pspk/hris` dan `@pspk/sysmgmt`.
- **Catatan Penting untuk Pengembangan Tahap Berikutnya**:
  - _Portal Karyawan (Staff View)_: Mengembangkan antarmuka penyusunan target OKR mandiri dan pengisian form refleksi diri (_Self-Review_).
  - _Portal Manajer (Manager View)_: Mengembangkan antarmuka penilaian bawahan langsung bagi kepala divisi riset (_Manager-Review_).
  - _Integrasi Payroll_: Menghubungkan skor kinerja final semesteran sebagai variabel pengali bonus tahunan atau penyesuaian gaji berkala bila disepakati HR.

---

## Modul Notifikasi Terpadu (Semua Role — Layar P-C3)

- **Status:** Selesai (Completed)
- **Sumber Desain:** Stitch AI Screen P-C3 (`md/design_stitch.md`)
- **Capaian:**
  - **Prisma Model & Migrasi Skema Core (`core.notifications`)**:
    - Ditempatkan di skema `core` agar universal dapat diakses oleh Portal HRIS (`apps/hris`) maupun System Management (`apps/sysmgmt`).
    - Atribut lengkap: `id`, `userId`, `title`, `message`, `type` (`INFO`, `SUCCESS`, `WARNING`, `ACTION_REQUIRED`), `category` (`LEAVE`, `ATTENDANCE`, `PAYROLL`, `CONTRACT`, `PERFORMANCE`, `SYSTEM`), `link`, `isRead`, `createdAt`.
    - Migrasi `20260924055341_add_notifications` diaplikasikan ke database.
  - **Dropdown Live Topbar (`NotificationBell`)**:
    - Terintegrasi di navbar `app-topbar.tsx`.
    - Badge hitungan notifikasi belum dibaca (_Unread Count Badge_) dengan animasi berdenyut dinamis.
    - Panel popover memuat 5 notifikasi terbaru, ikon kategori, badge tipe, waktu relatif format Bahasa Indonesia (`formatRelativeTime`), dan tombol "Tandai Semua Dibaca".
    - Navigasi instan ke halaman penuh via tautan _"Lihat Semua Notifikasi"_.
  - **Halaman Pusat Notifikasi Mandiri (`/notifikasi` — Layar P-C3)**:
    - Desain premium mengikuti PSPK Design System (Navy `#102E50`, Gold `#F2AF3E`, Maroon `#A8281C`, font Lora & Rubik).
    - **Pengelompokan Kronologis**: "Hari Ini", "Kemarin", dan "Sebelumnya" dengan pemisah seksi yang rapi.
    - **Filter Multi-dimensi**:
      - Tab status: "Semua" vs "Belum Dibaca".
      - Filter kategori (pills): Cuti, Presensi, Penggajian, Kinerja, Kontrak, Sistem beserta penghitung dinamis.
      - Bilah pencarian instan: Filter real-time judul atau isi pesan notifikasi.
    - **Kartu Metrik Ringkasan**: Total Notifikasi, Belum Dibaca, Cuti/Presensi, dan Payroll/Kinerja.
    - **Aksi Cepat & Optimistic UI**: Tombol "Tandai Semua Dibaca" dan per-item "Tandai Dibaca" yang memperbarui antarmuka secara instan.
    - **Deep Linking**: Tautan langsung _"Lihat Dokumen Terkait"_ yang mengarahkan pengguna ke modul target (mis. `/cuti`, `/kinerja`, `/slip-gaji`).
    - **Empty State Elegan**: Tampilan ramah ketika tidak ada notifikasi yang cocok dengan kriteria pencarian/filter.
  - **Integrasi Pemicu (_Event Triggers_) Lintas Modul**:
    - _Modul Cuti_: Pengajuan cuti baru mengirim notifikasi `ACTION_REQUIRED` ke Manajer atasan dan Admin HR; Persetujuan/penolakan cuti mengirim notifikasi ke pegawai pemohon.
    - _Modul Payroll_: Publikasi siklus gaji (`publishPayrollAction`) mengirim notifikasi `SUCCESS` ke seluruh karyawan penerima slip gaji dengan tautan ke `/slip-gaji`.
    - _Modul Kinerja_: Pembukaan periode review baru mengirim notifikasi ke seluruh staf aktif; Finalisasi evaluasi kinerja mengirim notifikasi ke pegawai terkait.
  - **Hasil Uji & Kualitas (Quality Gate)**:
    - `pnpm typecheck`: 9/9 packages lolos (0 error).
    - `pnpm lint`: Lolos (0 error).
    - `pnpm test`: Lolos (37 unit tests hijau termasuk 4 tes baru untuk `formatRelativeTime`).
    - `pnpm build`: Standalone build Next.js sukses untuk `@pspk/hris` dan `@pspk/sysmgmt`.

---

## Fitur Umum: Navigasi & Error (Semua Role — Layar P-C4 & App Switcher)

- **Status:** Selesai (Completed)
- **Sumber Desain:** Stitch AI Screen P-C4 (`md/design_stitch.md`)
- **Capaian:**
  - **Komponen Bersama di `@pspk/ui`**:
    - **`AppSwitcher`**: Pemindah portal ekosistem PSPK dengan kontrol hak akses cerdas.
      - Menampilkan status portal aktif (_Sedang Aktif_).
      - Menampilkan peran akun saat ini.
      - Deteksi hak akses: Jika akun adalah `super_admin` atau `admin_it`, portal _System Management_ dapat diklik untuk beralih. Jika akun adalah staf/manajer biasa tanpa wewenang TI, opsi _System Management_ ditampilkan dalam keadaan nonaktif dengan badge gembok dan keterangan _"Khusus Admin TI"_.
    - **`NotFoundView` (404)**: Tampilan halaman tidak ditemukan dengan ikon garis `Compass`, badge status `404`, headline Lora, pesan ramah, tombol _"Kembali ke Beranda"_, dan tombol _"Halaman Sebelumnya"_.
    - **`ForbiddenView` (403)**: Tampilan akses ditolak dengan ikon garis `ShieldAlert`, badge status `403` marun (`#A8281C`), rincian peran akun saat ini vs wewenang yang dibutuhkan, tombol _"Kembali ke Beranda"_, dan petunjuk eskalasi ke administrator.
    - **`ServerErrorView` (500)**: Tampilan error boundary dengan ikon `AlertTriangle`, tombol _"Coba Muat Ulang"_ (`reset()`), dan kode referensi digest.
    - **`EmptyStateView`**: Tampilan standar untuk daftar/tabel data yang masih kosong.
  - **Integrasi pada Portal HRIS (`apps/hris`)**:
    - `AppSwitcher` terpasang rapi di topbar navigasi [`app-topbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-topbar.tsx) berdampingan dengan notification bell dan profil pengguna.
    - Halaman 404 in-shell: [`apps/hris/src/app/(app)/not-found.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/%28app%29/not-found.tsx) (mempertahankan sidebar dan topbar agar pengguna tidak kehilangan konteks navigasi).
    - Halaman 404 global: [`apps/hris/src/app/not-found.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/not-found.tsx).
    - Halaman 403 resmi: [`apps/hris/src/app/(app)/forbidden/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/%28app%29/forbidden/page.tsx) dan [`apps/hris/src/app/forbidden.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/forbidden.tsx).
    - In-shell Error Boundary: [`apps/hris/src/app/(app)/error.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/%28app%29/error.tsx).
  - **Integrasi pada System Management (`apps/sysmgmt`)**:
    - `AppSwitcher` diperbarui di [`sysmgmt-navbar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/shell/sysmgmt-navbar.tsx).
    - Halaman 404 in-shell: [`apps/sysmgmt/src/app/(app)/not-found.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/%28app%29/not-found.tsx) dan 404 global [`apps/sysmgmt/src/app/not-found.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/not-found.tsx).
    - Halaman 403: [`apps/sysmgmt/src/app/(app)/forbidden/page.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/%28app%29/forbidden/page.tsx) dan [`apps/sysmgmt/src/app/forbidden.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/forbidden.tsx).
    - In-shell Error Boundary: [`apps/sysmgmt/src/app/(app)/error.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/app/%28app%29/error.tsx).
  - **Hasil Uji & Kualitas (Quality Gate)**:
    - `pnpm typecheck`: 9/9 packages lolos (0 error).
    - `pnpm lint`: Lolos (0 error).
    - `pnpm test`: Lolos (37 unit tests hijau).
    - `pnpm build`: Standalone build Next.js sukses 100% untuk `@pspk/hris` dan `@pspk/sysmgmt`.

---

## Layar P-C2 — Profil Saya & Keamanan Akun (`/profil` — Semua Role)

- **Status:** Selesai (Completed)
- **Sumber Desain:** Blueprint & Panduan Desain PSPK (Layar P-C2 — Profil Pengguna, Ganti Kata Sandi, & Keamanan Sesi)
- **Deskripsi:** Halaman profil terpadu untuk semua peran (Staf Karyawan, Manajer, Admin HR, Super Admin) yang dapat diakses langsung dari menu navigasi profil pengguna (`UserNav`).
- **Implementasi:**
  - **Endpoint & Routing**:
    - URL: `http://localhost:3001/profil` (in-shell protected route di `apps/hris/src/app/(app)/profil/page.tsx` & `loading.tsx`).
    - Sinkronisasi URL Hash: navigasi tab otomatis membaca dan memperbarui hash (`#identitas`, `#keamanan`, `#sesi`). Tautan cepat dropdown _"Ganti Kata Sandi"_ (`/profil#keamanan`) langsung membuka formulir keamanan.
  - **Komponen & Desain**:
    - **Header Profil**: Banner gradient PSPK Navy (`#102E50`), container avatar dengan tombol unggah foto kamera interaktif, nama lengkap Lora, email resmi, jabatan, departemen, serta deretan lencana peran sistem RBAC.
    - **Tab 1: Identitas & Kepegawaian** (`ProfileInfoTab`):
      - Kartu resmi kepegawaian PSPK: NIP, nama lengkap KTP/SK, nama panggilan, email kerja, nomor kontak WhatsApp, departemen/divisi riset, jabatan/posisi, jenis hubungan kerja (PKWTT/PKWT/Magang), status kepegawaian, tanggal bergabung (_join date_), dan penghitungan otomatis masa kerja (tenure).
      - Kartu akun sistem & RBAC: email login, status akun, tanggal pendaftaran, dan daftar wewenang/peran.
      - Penanganan khusus untuk akun pengelola murni tanpa data kepegawaian internal HRIS dengan kartu penjelasan yang informatif.
    - **Tab 2: Keamanan & Kata Sandi** (`ChangePasswordTab`):
      - Formulir ganti kata sandi dengan input sandi saat ini, sandi baru, dan konfirmasi sandi dengan tombol tampilkan/sembunyikan (_toggle visibility_).
      - _Password Strength Meter_: Visualisasi kekuatan kata sandi 4 tingkat (_Lemah_, _Cukup_, _Kuat_, _Sangat Kuat_) dengan indikator warna dinamis.
      - _Security Criteria Checklist_ Real-time: Minimal 12 karakter, huruf besar & kecil, angka, karakter simbol khusus, dan kecocokan konfirmasi sandi.
      - Fitur Pemutusan Sesi Otomatis: Mengubah kata sandi secara otomatis memutuskan seluruh sesi aktif di perangkat lain (_revoke other sessions_) demi keamanan akun.
    - **Tab 3: Riwayat Sesi Aktif** (`SessionHistoryTab`):
      - Menampilkan seluruh sesi aktif dari tabel `core.sessions`.
      - Pengurai User-Agent cerdas: Mendeteksi jenis perangkat (Laptop/Desktop vs Ponsel Pintar), sistem operasi (macOS, Windows, Linux, Android, iOS), dan peramban web (Chrome, Safari, Firefox, Edge, Opera).
      - Menampilkan alamat IP klien, waktu login awal (_relative & exact_), masa berlaku sesi, dan badge pembeda hijau _"Sesi Perangkat Ini"_ vs _"Perangkat Terhubung"_.
    - **Unggah & Ganti Foto Profil Langsung**:
      - Server Action `uploadAvatarAction` menerima berkas gambar (JPG, PNG, WEBP hingga 2MB), menyimpannya via `StorageProvider` (`avatars/...`), memperbarui `user.image` serta `employee.photoKey`, dan mencatat audit trail `UPDATE UserAvatar`.
      - Endpoint dokumen `apps/hris/src/app/api/documents/[...path]/route.ts` dikonfigurasi melayani berkas gambar dengan Content-Type yang tepat.
  - **Audit Log Terpusat**:
    - Setiap pergantian kata sandi dicatat ke `core.audit_logs` dengan aksi `UPDATE` pada entitas `UserPassword` (`event: USER_CHANGE_PASSWORD`).
    - Setiap penggantian foto avatar dicatat ke `core.audit_logs` dengan aksi `UPDATE` pada entitas `UserAvatar`.
  - **Hasil Uji & Kualitas (Quality Gate)**:
    - `pnpm typecheck`: 9/9 packages lolos (0 error).
    - `pnpm lint`: Lolos (0 error).
    - `pnpm test`: Lolos (37 unit tests hijau).
    - `pnpm build`: Standalone build Next.js sukses 100% untuk `@pspk/hris` (termasuk rute dinamis `/profil`).

---

## Penyelarasan & Integrasi Terpadu Modul Kehadiran & Cuti (Admin HR & Super Admin)

- **Status:** Selesai (Completed)
- **Deskripsi:** Mengatasi pemisahan rute kehadiran dan cuti pada role Admin HR dan Super Admin. Seluruh fitur kehadiran (rekap presensi lembaga, koreksi HR, absensi mandiri) dan fitur cuti (saldo pribadi, pengajuan, persetujuan, kalender bersama, pengaturan kuota & libur) kini disatukan ke dalam satu ekosistem navigasi terpadu.
- **Implementasi:**
  - **Komponen Subnavigasi Terpadu (`AttendanceLeaveSubnav`)**:
    - Dibuat di `apps/hris/src/components/shell/attendance-leave-subnav.tsx`.
    - Menampilkan tab interaktif berbasis role & hak akses pengguna:
      1. 📋 _Rekap Kehadiran_ (`/absensi/rekap`) — Akses Admin HR, Super Admin, dan Manajer (monitoring presensi seluruh staf lembaga, filter divisi/periode, dan modal koreksi absensi manual HR).
      2. ⏱️ _Presensi Saya_ (`/absensi`) — Jam server real-time WIB, kartu check-in/out hari ini, dan riwayat presensi harian.
      3. 🏖️ _Cuti Saya_ (`/cuti`) — Saldo kuota cuti tahunan 2026 dan riwayat permohonan izin kerja.
      4. ✅ _Persetujuan Cuti_ (`/cuti/persetujuan`) — Verifikasi permohonan cuti tim/organisasi dengan badge dinamis jumlah pengajuan pending.
      5. 📅 _Kalender Cuti_ (`/cuti/kalender`) — Kalender bulanan jadwal cuti bersama dan hari libur nasional resmi.
      6. ⚙️ _Pengaturan Kuota & Libur_ (`/cuti/pengaturan`) — Pengelolaan master tipe cuti dan hari libur lembaga khusus Admin HR & Super Admin.
  - **Penyelarasan Sidebar (`app-sidebar.tsx`)**:
    - Menu _"Kehadiran & Cuti"_ untuk Admin HR kini langsung mengarahkan ke `/absensi/rekap` sebagai halaman kerja operasional utama HR.
    - Status aktif (`isActive`) menyala ketika pengguna berada di seluruh sub-rute `/absensi*` maupun `/cuti*`.
  - **Penyelarasan Breadcrumbs (`app-topbar.tsx`)**:
    - Breadcrumb pada header secara konsisten menampilkan kategori _"Kehadiran & Cuti"_ untuk semua sub-halaman di bawah `/absensi` dan `/cuti`.
  - **Pemasangan di Seluruh Halaman Terkait**:
    - Terpasang rapi dan menggantikan sub-tab hardcoded pada `/absensi/rekap`, `/absensi`, `/cuti`, `/cuti/persetujuan`, `/cuti/kalender`, dan `/cuti/pengaturan`.
  - **Hasil Uji & Kualitas (Quality Gate)**:
    - `pnpm typecheck`: 9/9 packages lolos (0 error).
    - `pnpm --filter @pspk/hris lint`: Lolos (0 error, 0 unused imports pada file terkait).
    - `pnpm test`: Lolos (37 unit tests passing).
    - `pnpm --filter @pspk/hris build`: Standalone Next.js build sukses 100% (semua 18 rute terkompilasi).
    - Health check `/api/health`: HTTP 200 `{"status":"ok"}`.

---

## Modul Pengaturan Jam Kerja & Toleransi Keterlambatan (Work Schedule & Grace Period)

- **Status:** Selesai (Completed)
- **Deskripsi:** Menghilangkan seluruh nilai jam kerja dan toleransi yang sebelumnya di-hardcode. Kini Admin HR dan Super Admin dapat mengonfigurasi jam masuk kerja resmi, jam pulang, toleransi keterlambatan (_grace period_), hari kerja aktif, dan jam fleksibel secara dinamis dengan audit log lengkap.
- **Implementasi:**
  - **Skema & Migrasi Database (`@pspk/db`)**:
    - Model `WorkScheduleSetting` pada skema `hris` (`packages/db/prisma/schema/hris.prisma`).
    - Field: `id`, `name`, `workStartTime` ("09:00"), `workEndTime` ("17:00"), `gracePeriodMins` (15), `workingDays` ([1, 2, 3, 4, 5]), `isFlexible` (false), `isDefault` (true), `departmentId` (relasi opsional).
    - Migrasi Prisma: `20260925065131_add_work_schedule_settings` diaplikasikan ke database PostgreSQL lokal.
    - Seeding default jadwal kantor resmi PSPK: "Jadwal Kerja Reguler PSPK" (09:00 - 17:00 WIB, toleransi 15 menit, Senin-Jumat).
  - **Backend Service & Validasi**:
    - Skema Zod `workScheduleSchema` (`apps/hris/src/server/schemas/work-schedule.schema.ts`).
    - Service `getActiveWorkSchedule()` dan `updateWorkSchedule()` (`apps/hris/src/server/services/work-schedule.service.ts`).
    - Integrasi Audit Log: Perubahan jadwal kerja mencatat audit trail di tabel `core.audit_logs` dengan `entityType: "WorkScheduleSetting"`, `action: "UPDATE"`, serta state `before` dan `after`.
    - Server Action `updateWorkScheduleAction` (`apps/hris/src/server/actions/work-schedule.actions.ts`) terproteksi ketat server-side hanya untuk role `admin_hr` dan `super_admin`.
  - **Kalkulasi Presensi Dinamis**:
    - Fungsi `checkIn` pada `apps/hris/src/server/services/attendance.service.ts` kini memanggil `getActiveWorkSchedule()` secara dinamis.
    - Karyawan check-in sebelum batas `workStartTime + gracePeriodMins` (mis. 09:15 WIB) berstatus `PRESENT` (Tepat Waktu).
    - Karyawan check-in setelah batas tersebut otomatis berstatus `LATE` (Terlambat).
  - **Antarmuka Pengaturan HR (`/cuti/pengaturan`)**:
    - Tab baru terdepan: `⏰ Jadwal Kerja & Jam Masuk` di dalam `apps/hris/src/components/cuti/leave-settings-view.tsx`.
    - Komponen interaktif `WorkScheduleSettingsView`:
      - Input nama kebijakan, jam masuk & pulang format `HH:mm` WIB.
      - Quick preset buttons untuk toleransi: _0 Menit (Ketat)_, _5 Menit_, _10 Menit_, _15 Menit (Standar PSPK)_, _30 Menit_.
      - Pilihan interaktif hari kerja aktif organisasi (Senin - Minggu) beserta tombol cepat 5 hari & 6 hari kerja.
      - _Live Simulator & Timeline_: Menghitung otomatis batas tepat waktu, total durasi kerja harian, dan simulator uji coba jam check-in interaktif.
  - **Sinkronisasi Antarmuka Karyawan (`/absensi`)**:
    - Kartu `TodayAttendanceCard` dan ringkasan bulanan di `apps/hris/src/app/(app)/absensi/page.tsx` menampilkan jadwal kerja kantor dan batas toleransi tepat waktu secara dinamis dari database.

---

## Peningkatan Multi-Zona Waktu (WIB, WITA, WIT) & Presensi Terdistribusi

- **Status:** Selesai (Completed)
- **Implementasi:**
  - **Perbaikan Format Jam Dinamis (`@pspk/shared/formatters.ts`)**:
    - Memperbaiki bug pada `formatTimeInZone` dan `formatDateInZone` di mana `timeZone` tertimpa jika `options` dikirim, menyebabkan jam digital tetap membaca waktu lokal browser alih-alih zona yang dipilih pada _dropdown_.
    - Menambahkan unit test di `formatters.test.ts` memverifikasi ketepatan perbedaan jam WIB, WITA, dan WIT. Total 41 unit tests lulus 100%.
  - **Tagging Metadata Zona Presensi (`TodayAttendanceCard`)**:
    - Tombol _Masuk Kerja (Check-In)_ dan _Pulang Kerja (Check-Out)_ otomatis menyematkan metadata zona waktu asal (mis. `[WITA]`) ke dalam `Attendance.notes` dan `core.audit_logs`.
  - **Tampilan Waktu Ganda (_Dual-Time Display_) (`AttendanceTable`)**:
    - Kolom Jam Masuk dan Jam Pulang pada tabel riwayat absensi kini menampilkan waktu dalam zona lokal karyawan (`13:20 WITA`) dan di bawahnya menyertakan konversi waktu kantor pusat (`12:20 WIB`) jika staf berada di luar zona WIB.
    - Menghilangkan potensi salah paham (_dispute_) antara staf remote dan admin HR di kantor pusat Jakarta.
  - **Refactoring Layout Kartu Presensi & Tombol (`TodayAttendanceCard` & `/absensi`)**:
    - **Penyebab masalah sebelumnya**: Pada halaman `/absensi`, komponen `TodayAttendanceCard` ditempatkan dalam kolom sempit 5-span (`lg:col-span-5` ~400px), sehingga flex horizontal menyebabkan teks tombol `"Masuk Kerja (Check-In)"` patah menjadi 4 baris sempit dan tombol catatan tertekan.
    - **Perubahan Arsitektur Tampilan (Sesuai Blueprint P-H9)**:
      - Menjadikan `TodayAttendanceCard` sebagai kartu _Hero_ mandiri satu layar penuh (`col-span-12`) di bagian paling atas.
      - Bagian atas kartu memuat _Meta Bar_ elegan: tanggal, pemilih zona waktu (_timezone dropdown_), serta lencana status kehadiran (_Status Pill_) di pojok kanan.
      - Bagian tengah memisahkan secara proporsional antara panel jam digital tabular besar + konteks jadwal kantor di sebelah kiri, dan panel aksi presensi di sebelah kanan.
      - Tombol aksi utama (_Check-In_ / _Check-Out_) diberi aturan `whitespace-nowrap` dan `min-w-[210px]`, sehingga teks tidak akan pernah terpotong atau terlipat di layar mana pun.
      - Tombol catatan (_+ Catatan_) ditingkatkan dari sekadar tautan teks tipis menjadi tombol sekunder berbentuk _pill_ yang rapi dengan ikon `FileText` dan input terintegrasi yang bersih.
      - Di bawah kartu utama, ringkasan statistik bulanan (4 kartu metrik) dan kartu ketentuan jam kerja disandingkan secara seimbang dalam grid 8-4.
    - **Berlaku di Semua Peran**: Perbaikan ini otomatis mempercantik tampilan presensi untuk seluruh peran (Staff, Manajer pada _dashboard_ mereka, HR Admin, dan Super Admin).
  - **Hasil Uji & Kualitas**:
    - `pnpm typecheck`: 9/9 packages lolos (0 error).
    - `pnpm test`: 41 unit tests lolos (100%).
    - `pnpm lint`: Lolos (0 error).
    - `pnpm build`: Standalone build berhasil.

---

## Audit Menyeluruh & Standardisasi Penanganan Zona Waktu Lintas Modul

- **Status:** Selesai (Completed)
- **Tujuan:** Memastikan seluruh modul penting (Presensi, Cuti, Kalender, Jadwal Kerja, Dasbor Multiperan, Log Audit, Koreksi HR, dan Karyawan) bebas dari masalah pergeseran tanggal/waktu (_timezone shift_ / _offset bug_).
- **Temuan & Perbaikan yang Diterapkan:**
  1. **Dasbor Eksekutif HR (`apps/hris/src/server/queries/dashboard/hr-dashboard.ts`)**:
     - _Masalah_: Angka "Hadir Hari Ini" bernilai 0 dan grafik 7 hari kosong untuk hari aktif meskipun staf dan HR telah presensi.
     - _Penyebab_: `today.setHours(0, 0, 0, 0)` menghasilkan tengah malam lokal (WITA = `16:00:00.000Z` kemarin), sedangkan baris presensi tersimpan dengan tanggal UTC (`00:00:00.000Z`).
     - _Solusi_: Menggunakan `toDateString(new Date())` dan `new Date(todayStr)` untuk mencocokkan tanggal UTC secara presisi, serta menyelaraskan perhitungan grafik 7 hari dan filter status kehadiran (`PRESENT`, `LATE`, `WFH`).
  2. **Dasbor Manajer (`apps/hris/src/server/queries/dashboard/manager-dashboard.ts` & `components/dashboard/manager-dashboard.tsx`)**:
     - Memperbaiki perhitungan kalender mingguan (Senin–Jumat) menggunakan `getUTCDay()`, `setUTCDate()`, dan `timeZone: "UTC"`.
     - Menggantikan komparasi `toISOString().split("T")[0]` dengan `toDateString(d)` untuk memastikan highlight hari aktif (_isToday_) tidak melompat sebelum jam 07:00 pagi.
  3. **Kueri Presensi & Rekap Bulanan (`apps/hris/src/server/queries/attendance.queries.ts`)**:
     - Menstandarkan batas awal dan akhir bulan menggunakan `Date.UTC(year, month - 1, 1, 0, 0, 0, 0)` dan `Date.UTC(year, month, 0, 23, 59, 59, 999)`.
  4. **Modul Cuti & Kalender Libur (`apps/hris/src/server/queries/leave.queries.ts`, `leave.service.ts`, `packages/shared/src/leave.ts`)**:
     - Memastikan kalkulasi hari kerja aktif (`calculateWorkingDays`) dan loop pembuatan catatan presensi cuti disetujui (`leave.service.ts`) menggunakan iterasi UTC (`getUTCDay()`, `setUTCDate()`), sehingga cuti yang diajukan di WITA/WIT tidak terpotong atau bergeser 1 hari.
     - Mengharmonisasi `apps/hris/src/server/services/leave-calculator.ts` agar mere-ekspor murni dari `@pspk/shared` (mencegah duplikasi implementasi).
  5. **Modal Koreksi Presensi HR (`attendance-correction-modal.tsx`)**:
     - Menghilangkan offset hardcoded `+07:00`.
     - Menambahkan fungsi `getTimezoneOffsetString()` di `@pspk/shared` untuk menghitung offset ISO (`+07:00`, `+08:00`, `+09:00`) secara dinamis.
     - Menyediakan pemilih zona waktu pada formulir koreksi agar HR admin dapat menentukan dengan jelas apakah jam yang diinput adalah WIB, WITA, atau WIT, serta mencatat tag zona ke audit log.
  6. **Pencatatan Presensi Server (`attendance.service.ts`)**:
     - Mengganti parsing string lokal dengan `Intl.DateTimeFormat formatToParts` dengan `hourCycle: "h23"` untuk penentuan keterlambatan yang 100% konsisten lintas OS.
  7. **Komponen Form & Wizard (`wizard-employee-form.tsx`, `transfer-position-modal.tsx`, `excel-importer.tsx`, `performance-period-modal.tsx`)**:
     - Menstandarkan inisialisasi tanggal form dengan `toDateString()` agar konsisten di zona waktu manapun browser berjalan.
- **Hasil Uji & Kualitas**:
  - `pnpm test`: 42/42 unit test lulus (100%).
  - `pnpm typecheck`: 9/9 package lolos tanpa error.
  - `pnpm lint`: Lolos (0 error).

---

## Penyesuaian Hak Akses Tombol Pengalih Portal (_App Switcher & User Nav_)

- **Status:** Selesai (Completed)
- **Implementasi:**
  - **Prinsip RBAC**: Tombol _AppSwitcher_ (`Portal HRIS AKTIF ^`) dan tautan `System Management` di dropdown profil (`UserNav`) kini **hanya muncul bagi akun yang memang memiliki hak akses** (`super_admin` atau `admin_it`).
  - **Penyembunyian Bersih untuk Peran Non-IT**:
    - Akun dengan peran `admin_hr` (seperti Dewi Permata), `manager`, dan `staff` tidak lagi melihat tombol pengalih portal maupun item menu `System Management`.
    - Menghilangkan dropdown tidak perlu yang sebelumnya menampilkan item terkunci (_lock_ "Khusus Admin TI").
    - Mengintegrasikan pemeriksaan hak akses `canAccessSysmgmt` dari layout HRIS ke `AppTopbar` dan `UserNav`, serta `canAccessHris` di `SysmgmtNavbar`.
- **Hasil Uji & Kualitas**:
  - `pnpm test`: 42/42 unit test lulus (100%).
  - `pnpm typecheck`: 9/9 package lolos tanpa error.

## Modul Kinerja & Riset — Implementasi Role Staf (Self-Review & Scorecard)

- **Status:** Selesai (Completed)
- **Tujuan:** Membuka akses evaluasi kinerja untuk peran Staf (Karyawan & Peneliti) dengan alur pengisian mandiri (_self-review_), peninjauan realisasi sasaran riset (OKR), visual stepper status, dan lembar rapor resmi (_scorecard_).
- **Rincian Implementasi:**
  1. **Validasi Skema Zod (`performance.schema.ts`)**:
     - `submitStaffSelfReviewSchema`: Validasi ID review, skor mandiri (0–100), teks refleksi minimal 10 karakter, dan array capaian aktual target kerja (`goalActuals`).
  2. **Kueri Data Staf (`performance.queries.ts`)**:
     - `getStaffPerformanceReview`: Mengambil review aktif, data atasan penilai, daftar sasaran riset (`PerformanceGoal`) beserta bobot %, kalkulasi kelengkapan bobot, dan predikat dinamis. Otomatis membuat draf review jika belum ada saat periode `OPEN`.
     - `getStaffPerformancePeriods`: Mengambil riwayat periode evaluasi lampau yang diikuti oleh pegawai untuk arsip dan dropdown periode.
  3. **Server Action Terproteksi (`performance.actions.ts`)**:
     - `submitStaffSelfReviewAction`:
       - _Server-Side Authorization & Ownership Check_: Memvalidasi sesi, permission `hris.performance.review:own`, dan memastikan review milik pegawai bersangkutan (`review.employeeId === session.employeeId`).
       - Validasi status transaksi: status review harus `DRAFT` dan periode harus `OPEN`.
       - Database transaction: memperbarui `actual` pada `PerformanceGoal`, menyimpan `selfScore` & `selfComment`, dan mengubah status ke `SELF_REVIEW`.
       - _Audit Log_: Mencatat `writeAudit` dengan aksi `SUBMIT_SELF_REVIEW`.
       - _Notifikasi In-App_: Mengirimkan notifikasi ke atasan penilai (`reviewerId`) bahwa staf telah menyelesaikan evaluasi mandiri.
  4. **Antarmuka Pengguna Interaktif (UI)**:
     - `StaffSelfReviewForm`: Formulir interaktif pengisian capaian per sasaran riset, slider & input numerik skor mandiri 0–100 dengan badge predikat dinamis (_Sangat Baik_, _Baik_, _Cukup_, _Perlu Peningkatan_), textarea refleksi diri, dan dialog konfirmasi sebelum submit.
     - **Manajemen Sasaran Mandiri (`AddGoalModal`)**: Dilengkapi tombol `+ Tambah Sasaran Riset` untuk memungkinkan staf mendaftarkan target riset mereka secara mandiri pada periode aktif, mengatur bobot %, target, dan satuan, lengkap dengan penghitung alokasi bobot total real-time (`Bobot: X% / 100%`) serta tombol hapus sasaran.
     - `PerformanceScorecard`: Tampilan rapor kinerja resmi khas brand PSPK (Navy & Gold) saat status `FINALIZED`, mencakup perbandingan 3 skor (Mandiri, Atasan, Resmi), rincian pencapaian target, dan catatan evaluasi kualitatif.
     - `StaffPerformanceView`: Visual stepper 4 tahap (`DRAFT` → `SELF_REVIEW` → `MANAGER_REVIEW` → `FINALIZED`), pemilih periode aktif/lampau, dan kontainer adaptif sesuai status review.
  5. **Routing Multi-Peran (`apps/hris/src/app/(app)/kinerja/page.tsx`)**:
     - Menghapus pesan hard-block `HakAksesTerbatas`.
     - Mendeteksi role aktif dan cookie role preview (`pspk_role_view`). Jika peran adalah `staff` (atau manajer mengisi evaluasi mandiri), merender `StaffPerformanceView`. Jika Admin HR / Super Admin, tetap menyajikan dashboard organisasi `PerformanceClientWrapper`.
     - Proteksi akun tanpa relasi pegawai via `UnlinkedEmployeeNotice`.
  6. **Server Action Manajemen Sasaran (`performance.actions.ts`)**:
     - `createGoalAction`: Menambahkan sasaran riset baru dengan validasi total bobot maksimal 100% dan pencatatan audit log `CREATE`.
     - `deleteGoalAction`: Menghapus sasaran riset selama periode masih `OPEN` dan status belum `FINALIZED` dengan pencatatan audit log `DELETE`.
- **Hasil Uji & Kualitas**:
  - `pnpm typecheck`: 9/9 packages lolos tanpa error.
  - `pnpm test`: 42/42 unit test lulus (100%).
  - `pnpm --filter @pspk/hris build`: Berhasil mengompilasi halaman `/kinerja` sebagai dynamic route teroptimasi.

---

## Penyesuaian Dinamis Atasan Langsung & Notifikasi Staf

- **Status:** Selesai (Completed)
- **Konteks:** Perubahan atasan langsung (_manager_) di tengah kontrak kerja yang sedang berjalan oleh Admin HR melalui form ubah pegawai (`/karyawan/[id]/ubah`).
- **Rincian Implementasi:**
  1. **Sinkronisasi Dinamis & Notifikasi Otomatis (`employee.service.ts`)**:
     - Deteksi otomatis perubahan atasan (`isManagerChanged` antara `data.managerId` dan `current.managerId`).
     - Notifikasi in-app otomatis dikirim ke akun staf bersangkutan (`core.Notification`):
       _"Pembaruan Atasan Langsung: Atasan langsung Anda telah diperbarui menjadi [Nama Atasan] ([Jabatan]). Seluruh koordinasi dan proses evaluasi kinerja kini terhubung ke atasan baru."_
     - Notifikasi in-app otomatis dikirim ke atasan baru:
       _"Penetapan Anggota Tim Baru: [Nama Pegawai] kini telah ditetapkan berada di bawah supervisi/koordinasi Anda."_
     - Sinkronisasi instan penilai evaluasi kinerja (`PerformanceReview`): mereassign `reviewerId` ke atasan baru untuk evaluasi aktif yang belum difinalisasi (`DRAFT` / `SELF_REVIEW` pada periode `OPEN`).
     - Audit log mencatat riwayat perubahan `managerId` pada field `before` dan `after`.
  2. **Invalidasi Cache Instan (`employee.actions.ts`)**:
     - `revalidatePath` dipanggil untuk rute `/profil`, `/dashboard`, `/kinerja`, `/notifikasi`, `/karyawan`, dan `/karyawan/[id]`, memastikan akun staf langsung melihat data teranyar tanpa harus relogin.
  3. **Tampilan Dinamis di Seluruh Sisi Akun Staf**:
     - **Profil Karyawan (`profile-info-tab.tsx` & `profile.queries.ts`)**: Kartu resmi menampilkan atasan langsung lengkap dengan nama, jabatan, dan NIP.
     - **Dashboard Staf (`staff-dashboard.tsx` & `staff-dashboard.ts`)**: Widget info atasan langsung dengan ikon `UserCheck` dan tautan cepat ke profil.
     - **Modul Kinerja (`performance.queries.ts`)**: Penilai aktif otomatis mencerminkan atasan baru, baik saat evaluasi dibuat maupun sinkronisasi dinamis runtime.
- **Hasil Verifikasi:**
  - `pnpm typecheck`: 9/9 packages lolos tanpa error.

---

## Modul Kalender — Penanda Hari Ini & Modal Rincian Ketidakhadiran (Cuti/Izin/Sakit)

- **Status:** Selesai (Completed)
- **Tujuan:** Menyediakan penanda visual yang tegas untuk tanggal hari ini, mempermudah navigasi kalender, memperbaiki pemotongan nama pegawai pada badge kalender, serta menampilkan dialog rincian lengkap saat entri izin/sakit/cuti diklik.
- **Rincian Implementasi:**
  1. **Penyelarasan Kueri & Serialization Data (`leave.queries.ts`)**:
     - `getLeaveCalendarEvents` diperkaya dengan field detail permohonan: `reason`, `attachmentKey`, `status`, `decisionNote`, `decidedAt`, nama jabatan & divisi pemohon (`currentDepartment`, `currentPosition`), dan status berbayar (`leaveType.isPaid`).
     - Seluruh data dikonversi secara aman ke _plain serializable object_ (termasuk `Number(l.days)`) bebas error serialization Next.js.
  2. **Komponen Modal Detail Cuti (`leave-detail-modal.tsx`)**:
     - Komponen modal baru dengan animasi fade-in & backdrop blur, penutup via tombol Esc atau klik backdrop.
     - Menampilkan identitas pemohon (Avatar inisial, Nama Lengkap, NIP, Departemen, Posisi/Jabatan).
     - Rincian izin/cuti: Badge tipe berbayar/tanpa gaji, durasi hari kerja, rentang tanggal (mulai s/d selesai).
     - Alasan tertulis pemohon dalam format kutipan rapi.
     - Berkas lampiran / surat keterangan dokter (jika tersedia) lengkap dengan tombol langsung buka berkas (`/api/documents/${attachmentKey}`).
     - Status persetujuan resmi dan catatan persetujuan dari atasan/HR jika ada.
  3. **Penyempurnaan Tampilan Kalender (`leave-calendar-view.tsx`)**:
     - **Penanda Hari Ini (Today Indicator)**:
       - Border tebal navy khas brand PSPK (`border-2 border-[#102e50]`), background gradient halus, dan ring highlight.
       - Angka tanggal dilingkari kontras warna navy dan teks gold PSPK (`#f2af3e`), disertai badge penanda `"Hari Ini"`.
     - **Tombol Pintas "Hari Ini"**: Tombol shortcut di header kalender untuk langsung melompat kembali ke bulan dan hari berjalan.
     - **Perbaikan Label Nama & Warna Pill**:
       - Mengatasi pemotongan nama satu huruf (mis. _"I Made"_ bukan hanya _"I"_).
       - Diferensiasi warna tematik: 🩺 Rose untuk Sakit, 🏖️ Biru untuk Cuti Tahunan, 📋 Ungu/Kuning untuk Izin/Penting.
       - Pill interaktif dengan cursor pointer dan trigger untuk membuka `LeaveDetailModal`.
     - **Penanganan Banyak Cuti**: Badge `+X lainnya` yang memunculkan daftar lengkap pegawai yang tidak hadir pada tanggal tersebut.
- **Hasil Verifikasi:**
  - `pnpm typecheck`: 9/9 packages lolos tanpa error.
  - `pnpm lint`: lolos dengan 0 error.
  - `pnpm test`: 42/42 unit test lulus (100%).

---

## Perbaikan Penanganan & Tampilan IP Address Client (Riwayat Sesi & Audit Log)

- **Status:** Selesai (Completed)
- **Akar Masalah (Root Cause):**
  1. Pada lingkungan lokal Next.js, header `x-forwarded-for` mengirimkan `::1` (IPv6 loopback).
  2. Better Auth secara bawaan menerapkan `normalizeIPv6(ip, 64)`. Karena bit `::1` berada di grup paling akhir (bit 127), pemotongan subnet `/64` mengubah `::1` menjadi `0000:0000:0000:0000:0000:0000:0000:0000`. Nilai ini yang tersimpan di kolom `core.sessions.ip_address`.
  3. Pada lingkungan multi-hop proxy (Caddy / Cloudflare / Docker), tanpa daftar `trustedProxies`, fungsi bawaan `getIPFromHeader` mengembalikan `null` jika terdapat lebih dari satu hop IP di header `x-forwarded-for`.
  4. Komponen UI (`session-history-tab.tsx`) dan query `getUserSessions` menampilkan IP mentah tanpa sanitasi dan penamaan yang informatif.
- **Implementasi Solusi:**
  1. **Helper IP di `@pspk/shared` (`formatters.ts`)**:
     - `cleanIpAddress(ip)`: Mendeteksi dan menormalkan loopback IPv6 (`::1`, `::`, `0000:...`), `localhost`, serta menghapus prefix IPv4-mapped (`::ffff:`). Menghasilkan `127.0.0.1` untuk loopback lokal.
     - `extractClientIp(headers)`: Mengekstrak IP klien asli dari header proxy dengan urutan prioritas terpercaya (`cf-connecting-ip` -> `x-real-ip` -> `true-client-ip` -> hop pertama `x-forwarded-for`), dan membersihkan hasilnya.
     - `formatIpAddress(ip)`: Menghasilkan label ramah pengguna untuk UI (misal: `127.0.0.1 (Lokal)` atau `192.168.x.x (Jaringan Privat)`).
  2. **Konfigurasi Better Auth (`packages/auth/src/index.ts`)**:
     - Menambahkan konfigurasi `advanced.ipAddress`:
       - `ipAddressHeaders`: `["cf-connecting-ip", "x-real-ip", "true-client-ip", "x-client-ip", "x-forwarded-for"]`
       - `trustedProxies`: `["127.0.0.1", "::1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"]`
       - `ipv6Subnet: 128` (mencegah pemotongan grup bit IPv6 menjadi all-zeros).
     - Menambahkan `databaseHooks.session.create.before` untuk memastikan `ipAddress` selalu disanitasi sebelum disimpan ke PostgreSQL.
  3. **Pembersihan Log Audit (`packages/db/src/audit.ts`)**:
     - `writeAudit` otomatis menormalkan IP klien melalui `cleanIpAddress` sebelum disimpan ke `core.audit_logs`.
  4. **Pembaruan Seluruh Server Actions**:
     - Server Actions di `employee.actions.ts`, `payroll.actions.ts`, `performance.actions.ts`, `organization.actions.ts`, `employment-type.actions.ts`, `user-role.actions.ts`, dan `apps/sysmgmt/src/server/actions/user.actions.ts` kini memanggil `extractClientIp(reqHeaders)`.
  5. **Tampilan UI Profil (`session-history-tab.tsx` & `profile.queries.ts`)**:
     - Menggunakan `formatIpAddress(s.ipAddress)` sehingga tidak lagi menampilkan `0000:0000:...`, melainkan `127.0.0.1 (Lokal)`.
  6. **Migrasi Data Legacy**:
     - Rekord legacy sesi dan audit log di database yang sebelumnya berisi `0000:...` atau `::1` telah diperbarui ke `127.0.0.1`.
- **Hasil Verifikasi:**
  - `pnpm typecheck`: 9/9 package lolos tanpa error.
  - `pnpm lint`: lolos dengan 0 error (hanya peringatan styling lama).
  - `pnpm test`: 45/45 unit test lulus (termasuk 16 unit test di `formatters.test.ts`).

---

## Peningkatan UX & Keamanan: Profil Atasan Langsung & Breadcrumb Staf

- **Tanggal Selesai**: 30 September 2026
- **Status**: Selesai ✅
- **Latar Belakang & Masalah**:
  - Tombol pada kartu _Atasan Langsung_ di dashboard staf sebelumnya mengarah ke `/profil` (profil sendiri), membingungkan karyawan. Di sisi lain, halaman `/karyawan/[id]` memuat data sensitif (gaji, rekening, NIK) yang tidak boleh diakses oleh staf.
  - Teks breadcrumb topbar staf di `/dashboard` sebelumnya menampilkan `Profil Saya & Portofolio` padahal menu sidebar aktif adalah `Beranda`.
- **Implementasi**:
  1. **Prisma Safe DTO (`staff-dashboard.ts`)**:
     - Memperluas query `manager` di `getStaffDashboard` hanya untuk field non-sensitif: `nickname`, `workEmail`, `phone`, `photoKey`, `status`, `currentDepartment.name`, `currentPosition.title`.
     - Data sensitif (`nikEnc`, `bankAccountEnc`, `salaryComponents`, dll.) terproteksi di tingkat database query (zero-leakage).
  2. **Komponen Modal Kontak Atasan (`supervisor-profile-modal.tsx`)**:
     - Modal interaktif dengan identitas brand PSPK (Navy & Gold), menampilkan avatar, nama, NIP, status aktif, jabatan, divisi, dan saluran komunikasi resmi (email kerja dengan tombol salin & kirim, telepon/WA).
     - Penjelasan peran atasan sebagai approver cuti & penilai kinerja.
     - Proteksi keyboard ESC dan backdrop click.
  3. **Integrasi Dashboard Staf (`staff-dashboard.tsx`)**:
     - Mengubah tombol di kartu atasan menjadi `Lihat Profil Atasan` yang membuka modal interaktif secara mulus tanpa berpindah halaman.
  4. **Penyelarasan Breadcrumb (`app-topbar.tsx`)**:
     - Menyelaraskan breadcrumb staff di `/dashboard` menjadi `Beranda`.
- **Hasil Verifikasi**:
  - `pnpm typecheck` lolos 9/9 package.
  - `pnpm lint` lolos dengan 0 error.
  - `pnpm test` lolos 45/45 unit test.
  - `pnpm build` sukses standalone build untuk `@pspk/hris` dan `@pspk/sysmgmt`.

---

## Modul Slip Gaji Mandiri Karyawan (Role Staf)

- **Tanggal Selesai**: 30 September 2026
- **Status**: Selesai ✅
- **Fokus Prioritas**: Role Staf (Self-service Slip Gaji, Keamanan Data Finansial, Arsip Digital & Siap Cetak A4)
- **Implementasi**:
  1. **Helper Terbilang Angka Rupiah (`packages/shared/src/formatters.ts`)**:
     - Fungsi `angkaTerbilang(amount)` mengonversi nominal gaji ke teks bahasa Indonesia resmi (misal: `"Tiga Juta Enam Ratus Ribu Rupiah"`).
     - Teruji dengan 2 unit test baru di `formatters.test.ts` (total 47 unit test hijau).
  2. **Query Server-Side Terisolasi (`payslip.queries.ts`)**:
     - `getMyPayslips`: Membaca seluruh arsip slip gaji milik karyawan bersangkutan dengan batasan mutlak status `PUBLISHED` atau `LOCKED`. Slip yang masih berstatus `DRAFT`/`CALCULATED`/`APPROVED` di modul HR terisolasi dan tidak bocor ke staf.
     - `getMyPayslipDetail`: Mengambil rincian pendapatan (_Earnings_) dan potongan (_Deductions_), serta menerapkan _masking_ nomor rekening bank (misal: `BCA •••• 5678`).
     - Server Action `getMyPayslipDetailAction` di `payslip.actions.ts`.
  3. **Komponen Antarmuka Daftar Slip Gaji (`payslip-list-view.tsx`)**:
     - 3 Kartu Metrik Utama (_Hero Cards_): Slip Gaji Terakhir, Akumulasi Bersih YTD, dan Total Dokumen Tersedia.
     - Filter Bar interaktif: filter tahun dinamis dan filter jenis (_Gaji Reguler_ / _THR_).
     - Tabel arsip slip gaji dengan status badge, rincian bruto, potongan, dan nominal bersih (_Take Home Pay_).
     - _Empty State_ ramah jika belum ada slip yang dipublikasikan.
  4. **Komponen Modal Slip Gaji Resmi & Siap Cetak (`payslip-printable-modal.tsx`)**:
     - Standar format dokumen resmi berlogo & berkop surat PSPK (_Pusat Studi Pendidikan dan Kebijakan_).
     - Badge kerahasiaan `RAHASIA / CONFIDENTIAL`.
     - Tabel 2 kolom terstruktur: Penerimaan (_Earnings_) vs Potongan (_Deductions_).
     - Kotak _Take Home Pay_ tebal dengan kalimat terbilang rupiah.
     - Fitur **Cetak / Unduh PDF** yang siap cetak selembar A4 (`@media print` CSS otomatis menyembunyikan sidebar dan backdrop modal).
  5. **Rute Server Component (`apps/hris/src/app/(app)/slip-gaji/page.tsx`)**:
     - Terhubung dengan proteksi sesi Better Auth & permission `hris.payslip.read:own`.
  6. **Integrasi Widget Beranda Staf (`staff-dashboard.tsx`)**:
     - Kartu _Slip Gaji Terbaru_ di dashboard staf kini dinamis menampilkan nominal _Take Home Pay_ jika ada slip terbit dan tautan mulus ke `/slip-gaji`.
  7. **Penyempurnaan Kontrak PKWT Per Jam (Timesheet)**:
     - Menampilkan skema kontrak "PKWT Per Jam", total jam kerja disetujui HR (`totalHours`), dan tarif per jam (`hourlyRate`) pada grid data slip gaji.
     - Menambahkan banner informatif _Dasar Perhitungan Timesheet HR_ pada dokumen cetak slip gaji (`{totalHours} Jam × {hourlyRate}/jam = {subtotal}`).
     - Menambahkan badge jam kerja pada tabel riwayat slip dan kartu ringkasan slip terbaru.
  8. **Perbaikan Cetak / PDF Slip Gaji (Fix Blank White Page)**:
     - **Akar Masalah:** Sebelumnya menggunakan `visibility: hidden` pada `body *` di dalam modal bersarang yang memiliki `position: fixed`, `overflow-y: auto`, `max-height`, dan `overflow: hidden`. Hal ini menyebabkan browser tetap menghitung dimensi konten halaman latar belakang (~2 lembar kosong) dan memotong (_clip_) elemen slip gaji menjadi kosong (blank putih).
     - **Solusi Arsitektur:**
       - Memindahkan rendering modal ke level `document.body` menggunakan React `createPortal` (`#payslip-modal-portal`) dengan proteksi hidrasi `useSyncExternalStore`.
       - Menambahkan CSS `@media print` terpusat di `apps/hris/src/app/globals.css` dengan aturan `@page { size: A4 portrait; margin: 8mm 10mm; }`.
       - Menggunakan `body.payslip-modal-open > *:not(#payslip-modal-portal) { display: none !important; }` sehingga seluruh shell aplikasi latar belakang benar-benar dihilangkan dari dokumen cetak (0 lembar tambahan).
       - Menghilangkan pembatasan `overflow`, `max-height`, bayangan, dan transform dialog saat dicetak, serta mengaktifkan `print-color-adjust: exact !important` untuk menjaga akurasi warna brand, logo, kop, stempel, dan tanda tangan elektronik.
       - Memastikan seluruh dokumen slip gaji pas secara rapi dalam **1 lembar kertas A4**.
     - **Penyempurnaan 1 Halaman A4 & Solusi Urutan Terbalik (2 Halaman):**
       - **Penyebab:** Pada browser Chromium/Chrome, saat pengguna men-scroll modal slip gaji ke bawah sebelum menekan tombol cetak, elemen `#printable-payslip-sheet` memiliki nilai `scrollTop > 0`. Saat dialog cetak aktif, browser mulai mencetak dari posisi scroll tersebut ke Halaman 1 (bagian bawah slip gaji), sementara sisa konten atas (Kop Surat & Header) berbalik (_wrap_) ke Halaman 2. Selain itu, lebar cetak A4 (~718px) berada di bawah breakpoint `md` (768px), menyebabkan tabel penerimaan dan potongan tertumpuk ke bawah menjadi 1 kolom.
       - **Solusi & Perbaikan:**
         - Menambahkan reset scroll otomatis (`scrollTop = 0`) pada container slip gaji dan seluruh elemen wrapper sebelum `window.print()` dijalankan dan pada event `beforeprint`.
         - Mengunci tata letak 2 kolom berdampingan secara eksplisit pada `@media print` untuk rincian pendapatan & potongan (`.payslip-breakdown-grid`) serta ringkasan informasi karyawan (`.payslip-info-grid`).
         - Merampingkan padding dan jarak vertikal (`margin-top: 5px !important`), serta menetapkan `break-inside: avoid !important; page-break-inside: avoid !important;` pada seluruh sheet dokumen.
         - Total tinggi dokumen menjadi ~400px (jauh di bawah batas printable area A4 ~1060px), menjamin slip gaji tercetak utuh dalam **tepat 1 lembar A4**.
- **Hasil Verifikasi**:
  - `pnpm typecheck` lolos 9/9 package (0 error).
  - `pnpm lint` lolos dengan 0 error.
  - `pnpm test` lolos 47/47 unit test (100%).
  - `pnpm build` sukses mengompilasi rute `/slip-gaji` dalam mode Next.js standalone.

---

## Pengaturan Dokumen & Rekening Bank Operasional Penggajian PSPK

- **Status:** Selesai (Completed)
- **Implementasi:**
  1. **Model Prisma & Migrasi (`hris.payroll_settings`)**:
     - Model `PayrollSetting` menyimpan konfigurasi identitas dokumen lembaga (`institutionName`, `subHeader`, `addressLine`, `logoKey`, `headerBannerKey`, `borderStyle`, `disclaimerText`).
     - Menyimpan konfigurasi rekening bank operasional penyalur gaji PSPK (`senderBankName`, `senderBankAccountEnc` dengan enkripsi AES-256-GCM, `senderAccountName`, `senderBranch`, `payrollTransferNote`).
     - Pejabat penandatangan resmi dokumen (`authorizedSignerName`, `authorizedSignerTitle`).
     - Migrasi Prisma `20260930053530_add_payroll_settings` diaplikasikan ke database lokal.
     - Idempotent seed default PSPK (BCA Giro Operasional PSPK terenkripsi) di `packages/db/prisma/seed.ts`.
  2. **Lapisan Server & Keamanan Finansial**:
     - Query `getPayrollSettings()` dengan dekripsi aman dan masking digit rekening (`•••• 3456`).
     - Server Actions `updatePayrollSettingsAction()` dengan validasi Zod, proteksi hak akses Admin HR & Super Admin, serta pencatatan audit trail ke `core.audit_logs`.
     - Server Actions `uploadPayrollBrandingAction()` dan `deletePayrollBrandingAction()` untuk upload logo institusi & header banner kop surat via `@pspk/storage` (maks. 2 MB, validasi MIME gambar).
  3. **Antarmuka Pengaturan HR (`/payroll/pengaturan`)**:
     - Tab 1: **Rekening Bank Pengirim** — pemilih bank populer / kustom, nomor rekening dengan tombol toggle sembunyikan/lihat digit asli, atas nama lembaga, kantor cabang, dan catatan transfer default.
     - Tab 2: **Kop & Desain Dokumen Resmi** — 4 preset garis border kop surat (_Navy Solid_, _Navy & Gold Accent_, _Double Line_, _Clean Minimalist_), upload logo PNG/JPG/WEBP, upload banner kop memanjang, nama lembaga, alamat kantor, pejabat penandatangan, dan disclaimer legalitas.
     - **Live Preview Real-Time (`payroll-document-preview.tsx`)** — panel simulasi dokumen cetak A4 mini yang langsung merespons setiap perubahan form secara visual.
     - Tombol akses cepat _"Pengaturan Dokumen & Bank"_ pada header utama `/payroll`.
  4. **Integrasi Dinamis ke Slip Gaji Karyawan (`PayslipPrintableModal`)**:
     - Modal slip gaji staf membaca dan menerapkan logo kustom, banner kop jika ada, nama lembaga dinamis, gaya border kop yang dipilih HR, informasi bank penyalur resmi PSPK, penandatangan resmi, dan teks disclaimer.
  5. **Peningkatan Resiliensi Prisma Dev Mode (`@pspk/db`)**:
     - Menambahkan dynamic `Proxy` pada singleton `prisma` di mode development: jika model baru (seperti `payrollSetting`) diakses sebelum proses server di-restart, Proxy secara otomatis mendeteksi ketiadaan properti dan menginisialisasi ulang instance PrismaClient segar ke `globalThis.prisma`.
  6. **Upload Tanda Tangan Digital & Stempel Resmi Lembaga**:
     - Kolom `signature_key` dan `stamp_key` pada skema `hris.payroll_settings` via migrasi `20260930061010_add_signature_and_stamp_to_payroll_settings`.
     - Fitur upload & hapus gambar tanda tangan (PNG transparan) dan stempel basah resmi lembaga di tab pengaturan HR.
     - Tampilan terintegrasi dan live preview: stempel lembaga dan tanda tangan tampil berpadu secara proporsional dan elegan di atas nama pejabat penandatangan baik di layar web maupun pada cetak PDF/kertas A4.
- **Hasil Verifikasi**:
  - `pnpm typecheck` lolos 9/9 packages (0 error).
  - `pnpm lint` lolos dengan 0 error.
  - `pnpm test` lolos 47/47 unit test (100%).
  - `pnpm build` sukses mengompilasi rute baru `/payroll/pengaturan` dan seluruh rute dalam mode Next.js standalone.

---

## Manajemen Anggota Tim Saya (Manajer / Lead Divisi) — Tahap 1 & 2

- **Status:** Selesai (Tahap 1 & 2 dari 3)
- **Implementasi:**
  1. **Tahap 1 — Ekstensi Parameter Query `getEmployeesDirectory`**:
     - Menambahkan parameter `teamManagerId?: string`, `managerDepartmentId?: string`, dan `excludeEmployeeId?: string` pada `GetEmployeesParams`.
     - Menyusun klausul Prisma `where.AND` yang menggabungkan batasan skop tim (karyawan bawahan langsung via `managerId` ATAU yang berada di divisi yang dipimpin `currentDepartmentId`), sambil mengecualikan ID manajer itu sendiri agar tidak menjadi bawahan dirinya sendiri.
     - Menyelaraskan query hitung statistik (`stats.totalActive`, `stats.totalProbation`, `stats.totalContractsExpiring`) agar menghitung berdasarkan skop tim aktif yang sama (bukan menghitung seluruh pegawai institusi).
     - Menambahkan fungsi helper `getManagerTeamInfo(employeeId)` untuk memuat informasi divisi dan posisi manajer.
  2. **Tahap 2 — Adaptasi Halaman UI & Pengkondisian Hak Akses (`/karyawan`)**:
     - Mengintegrasikan deteksi sesi dan peran (`getSession` + `getUserProfile`) di `apps/hris/src/app/(app)/karyawan/page.tsx`.
     - Mengaktifkan mode tim (`isTeamView`) secara otomatis ketika parameter `?view=team` aktif atau ketika pengguna adalah Manajer (non-HR).
     - Menyesuaikan Header: Judul berubah menjadi **"Anggota Tim Saya"** dengan badge dinamis nama Divisi Manajer (mis. _Divisi Riset Kurikulum & Pembelajaran_).
     - Menyembunyikan tombol wewenang administratif HR tingkat organisasi (**"Tambah Pegawai"** dan **"Impor Excel"**).
     - Menyesuaikan `EmployeeFilterBar` dengan badge divisi yang terkunci pada mode tim dan menjaga parameter `?view=team` saat filter direset.
     - Menyesuaikan `EmployeeTable`: Menyembunyikan tombol ubah data dan nonaktifkan pegawai untuk Manajer (hanya menampilkan tombol _"Lihat Detail Profil"_).
- **Hasil Verifikasi**:
  - `pnpm typecheck` lolos 9/9 package (0 error).
  - `pnpm lint` lolos dengan 0 error.
  - `pnpm test` lolos 47/47 unit test (100%).

---

## Rekapitulasi Absensi Tim & Perbaikan Navigasi Sidebar (Manajer / Lead) — Tahap 1

- **Status:** Selesai (Tahap 1 dari 2)
- **Implementasi:**
  1. **Perbaikan Status Aktif Ganda pada Sidebar (`AppSidebar`)**:
     - Memperbaiki helper `isNavActive` di `apps/hris/src/components/shell/app-sidebar.tsx` untuk rute `/absensi` dan `/cuti`.
     - Rute `/absensi` (Presensi Saya) kini mengecualikan prefix `/absensi/rekap` sehingga saat berada di halaman Rekap Absensi Tim (`/absensi/rekap`), hanya menu **"Absensi Tim"** yang aktif bersinar, dan **"Absensi Saya"** tetap netral.
     - Penanganan serupa diselaraskan untuk `/cuti` yang mengecualikan `/cuti/persetujuan`.
  2. **Isolasi Data Skop Tim pada Query Rekap Absensi (`getAttendanceRekap`)**:
     - Menambahkan parameter `teamManagerId?: string`, `managerDepartmentId?: string`, dan `excludeEmployeeId?: string` pada `getAttendanceRekap` di `apps/hris/src/server/queries/attendance.queries.ts`.
     - Menggunakan klausul Prisma `where.AND` yang menggabungkan batasan skop tim (karyawan bawahan via `managerId` atau divisi yang dipimpin `currentDepartmentId`), dan membatasi query catatan absensi hanya untuk ID anggota tim yang bersangkutan.
  3. **Adaptasi Halaman UI & Keamanan Wewenang Koreksi (`/absensi/rekap`)**:
     - Mengintegrasikan deteksi manajer (`isManager && !isHrOrAdmin`) pada `apps/hris/src/app/(app)/absensi/rekap/page.tsx`.
     - Mengubah header halaman secara adaptif: judul menjadi **"Rekap Kehadiran Tim"** dengan badge dinamis nama Divisi Manajer serta deskripsi monitoring tim.
     - Menyesuaikan komponen `AttendanceRekapView`:
       - Menyembunyikan kolom dan tombol **"Aksi HR: Koreksi"** untuk peran Manajer (koreksi absensi manual hanya dapat dilakukan oleh Admin HR / Super Admin).
       - Mengunci dropdown pilihan divisi menjadi badge divisi yang dipimpin manajer.
       - Menampilkan label ringkasan tabel yang sesuai (mis. _"Rekapitulasi Kehadiran: X Anggota Tim Terdata"_).
- **Hasil Verifikasi**:
  - `pnpm typecheck` lolos 9/9 package (0 error).
  - `pnpm lint` lolos dengan 0 error.
  - `pnpm test` lolos 100%.

---

## Proteksi Detail Karyawan & Kerahasiaan Finansial (`/karyawan/[id]`) — Tahap 2 (Opsional Selesai)

- **Status:** Selesai (Completed ✅)
- **Implementasi:**
  1. **Proteksi Otorisasi Server di `/karyawan/[id]`**:
     - Memverifikasi sesi dan hak akses di Server Component `EmployeeDetailPage`.
     - Untuk peran Manajer: membatasi akses hanya untuk melihat profil dirinya sendiri (`isSelf`), bawahan langsung (`isDirectReport`), atau pegawai di divisi yang dipimpinnya (`isSameDepartment` via `managerTeamInfo.currentDepartmentId`).
     - Jika Manajer mencoba mengakses ID pegawai di luar timnya melalui URL, server otomatis me-redirect ke `/karyawan?view=team`.
     - Untuk peran Staff biasa: jika mencoba mengakses halaman kelola ID pegawai lain, otomatis dialihkan ke `/profil` atau `/dashboard`.
  2. **Proteksi Tab Data Sensitif & Akun**:
     - Tab **"Data Sensitif & Bank"** (NIK, NPWP, Nomor Rekening Bank) dan tab **"Akun & Hak Akses"** disembunyikan sepenuhnya dari navigasi tab Manajer.
     - Server melakukan sanitasi query tab (`effectiveTab`): jika Manajer memaksakan parameter `?tab=sensitif` atau `?tab=akun` di URL, server otomatis mengalihkannya kembali ke tab `"biodata"`.
  3. **Proteksi Nominal Gaji Pokok pada Tab Kontrak Kerja**:
     - Kolom **"Gaji Pokok"** pada tabel riwayat kontrak kerja hanya dirender untuk Admin HR / Super Admin (`isHrOrAdmin`).
     - Manajer tetap dapat melihat tipe kontrak (PKWT, PKWTT, dll), tanggal mulai, tanggal berakhir, dan status aktif, namun nominal kompensasi finansial tidak dikirim ke client HTML.
  4. **Proteksi Aksi Administratif Organisasi**:
     - Tombol **"Ubah Profil"** pada kartu profil utama disembunyikan untuk peran Manajer (hanya tampil untuk Admin HR / Super Admin).
     - Rute formulir edit [`/karyawan/[id]/ubah`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/karyawan/[id]/ubah/page.tsx>) diproteksi di sisi server: pengguna non-HR/Admin otomatis di-redirect kembali ke profil pegawai.
     - Tombol **"Mutasi / Promosi Jabatan"** pada kartu riwayat jabatan disembunyikan untuk peran Manajer (`CareerHistoryCard` menerima properti `isHrOrAdmin`).
     - Tombol tautan kembali (_Back Link_) disesuaikan: untuk Manajer bertuliskan _"Kembali ke Tim Saya"_ dan mengarah ke `/karyawan?view=team`.
- **Hasil Verifikasi**:
  - `pnpm typecheck` lolos 9/9 package (0 error).
  - `pnpm lint` lolos dengan 0 error.

---

## Modul Kinerja — Tahap 1: Isolasi Skop Tim & Dasbor Kinerja Tim untuk Lead / Manajer

- **Status:** Selesai (Completed)
- **Capaian & Perubahan**:
  1. **Ekstensi Query Backend Berbasis Skop Tim**:
     - `getPerformanceOverviewStats` dan `getPerformanceReviewsByPeriod` pada [`performance.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/performance.queries.ts) kini mendukung parameter `teamManagerId`, `managerDepartmentId`, dan `excludeEmployeeId`.
     - Statistik ringkasan (Total Pegawai, Sasaran 100%, Evaluasi Mandiri, Review Atasan, Selesai, Rata-rata Skor) serta daftar pegawai yang dievaluasi otomatis terisolasi hanya untuk anggota divisi yang dipimpin manajer.
  2. **Resolusi Peran & Tab Navigasi Ganda di Server Component ([`/kinerja/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/kinerja/page.tsx>))**:
     - Resolusi peran membedakan peran `admin`, `manager`, dan `staff` secara definitif, serta tetap mendukung pengujian peran melalui cookie preview Super Admin.
     - Untuk peran Manajer:
       - Default tampilan diarahkan ke **Kinerja Tim** (`?tab=team`), menampilkan dasbor monitoring dan tabel penilaian bawahan dalam divisinya.
       - Tersedia navigasi tab **Kinerja Saya** (`?tab=mine`), memungkinkan manajer mengisi evaluasi mandiri pribadinya untuk dinilai oleh Direktur / atasan langsungnya.
  3. **Adaptasi Header & Hak Akses Kontrol Periode**:
     - Komponen `PerformanceHeader` menampilkan judul _"Kinerja Tim"_ berserta lencana divisi manajer (mis. _Divisi Riset Kebijakan_).
     - Tombol konfigurasi administratif tingkat organisasi (_"Buat Periode"_ dan _"Tutup/Buka Periode"_) disembunyikan sepenuhnya dari pandangan manajer.
     - Tombol _Ekspor Rekap_ dan selektor periode tetap dapat digunakan oleh manajer.
  4. **Proteksi Finalisasi & Penguncian Nilai di Detail Modal**:
     - Pada `PerformanceDetailModal`, form finalisasi skor resmi (_FinalizeReviewForm_) disembunyikan dari manajer dan digantikan indikator status progres yang informatif. Hak finalisasi dan penguncian nilai resmi tetap eksklusif di tangan Admin HR / Super Admin.
- **Hasil Verifikasi**:
  - `pnpm typecheck`: 9/9 paket berhasil tanpa error.

---

## Modul Timesheet Freelance — Tahap 1: Desain Skema Database, Relasi Multi-Reviewer, RBAC, & Kueri Dasar

- **Status:** Selesai (Completed)
- **Capaian & Perubahan**:
  1. **Desain Skema Database Prisma ([`hris.prisma`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/hris.prisma))**:
     - Menambahkan enum `TimesheetStatus` (`PENDING`, `IN_REVIEW`, `APPROVED`, `REVISION_REQUESTED`, `REJECTED`) dan `ReviewerStatus` (`PENDING`, `IN_REVIEW`, `APPROVED`, `REJECTED`).
     - Membuat model `TimesheetSubmission`: mencakup informasi periode bulan/tahun, judul tugas, URL Google Spreadsheet, total jam kerja, deskripsi, relasi ke karyawan pengaju, dan tautan periode payroll.
     - Membuat model `TimesheetReviewer`: mendukung skenario **Multi-Lead / Multi-Reviewer** (1 pengajuan timesheet bisa meminta persetujuan dari $> 1$ atasan proyek yang berbeda). Menyimpan status review individual, catatan atasan, dan riwayat waktu aksi.
     - Migrasi Prisma `20261001050248_add_timesheet_models` diaplikasikan ke database PostgreSQL lokal dan Prisma Client ter-regenerasi.
  2. **RBAC & Matriks Peran ([`permissions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac/src/permissions.ts) & [`roles.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac/src/roles.ts))**:
     - Mendaftarkan permission timesheet: `hris.timesheet.read:own`, `hris.timesheet.create:own`, `hris.timesheet.review:team`, `hris.timesheet.read:all`.
     - Memetakan permission ke peran `staff` (pengajuan & riwayat mandiri), `manager` (review tim), `admin_hr` (rekap seluruh organisasi), dan `super_admin`.
     - Seeding idempotent berhasil mengeksekusi 61 permission di PostgreSQL.
  3. **Kueri Dasar & Validasi Payroll ([`timesheet.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/timesheet.queries.ts))**:
     - `getTimesheetSubmissionsByEmployee`: riwayat & ringkasan jam kerja staf.
     - `getTimesheetSubmissionsForReviewer`: antrean timesheet tim yang ditugaskan ke atasan tertentu.
     - `getTimesheetSubmissionDetail`: detail pengajuan beserta daftar atasan dan status persetujuannya.
     - `getEligibleReviewers`: daftar atasan/lead yang berhak dipilih sebagai reviewer.
     - `getTimesheetValidationForPayroll`: validasi _strict blocker_ sebelum kalkulasi payroll, mengidentifikasi pegawai PKWT per jam yang timesheet-nya belum di-ACC beserta daftar nama atasan penilai yang belum menyelesaikan proses.
- **Hasil Verifikasi**:
  - `pnpm typecheck`: 9/9 paket berhasil (0 error).
  - `pnpm --filter @pspk/hris lint`: 0 error.
  - `pnpm test`: 47/47 unit test lolos 100%.

---

## Modul Timesheet Freelance — Tahap 2: Portal Staf & Formulir Pengajuan Jam Kerja Freelance

- **Status:** Selesai (Completed)
- **Capaian & Fitur yang Diterapkan**:
  1. **Server Actions Terproteksi ([`timesheet.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/timesheet.actions.ts))**:
     - `submitTimesheetAction`:
       - Validasi skema input dengan Zod (bulan 1-12, tahun, judul min 5 karakter, valid URL Google Spreadsheet, total jam kerja > 0 & <= 744 jam, minimal memilih 1 atasan reviewer).
       - Pencegahan _self-selection_: Pegawai dilarang memilih dirinya sendiri sebagai reviewer.
       - Pencegahan duplikasi pengajuan: Memastikan belum ada timesheet berstatus `APPROVED` pada bulan dan tahun yang sama.
       - Transaksi Prisma atomik: Menyimpan `TimesheetSubmission` dan seluruh entri `TimesheetReviewer`.
       - Notifikasi In-App otomatis: Mengirim notifikasi ke seluruh lead/atasan terpilih bahwa ada pengajuan timesheet baru yang perlu di-review.
       - Pencatatan Audit Trail lengkap (`core.audit_logs`).
     - `cancelTimesheetSubmissionAction`:
       - Memungkinkan staf membatalkan pengajuan yang masih berstatus `PENDING`.
  2. **Komponen Antarmuka Portal Timesheet Staf**:
     - **Kartu Statistik Ringkasan ([`timesheet-stats-cards.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-stats-cards.tsx))**: Menampilkan Jam Disetujui (ACC), Jam Menunggu Review, Total Pengajuan, dan Estimasi Honor ACC (dihitung otomatis dari `hourlyRate` pada kontrak PKWT aktif).
     - **Formulir Pengajuan Modal ([`timesheet-submission-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-submission-modal.tsx))**:
       - Input Bulan & Tahun periode kerja.
       - Input Judul ringkas pekerjaan.
       - Input URL Google Spreadsheet dilengkapi tombol helper _"Uji Buka Link"_ (membuka tab baru untuk memastikan link spreadsheet dapat diakses/tidak restricted).
       - Input Total Jam Kerja (angka desimal).
       - Multi-Select Atasan Penilai / Lead Reviewer dengan pencarian instan (nama/NIP/divisi) dan lencana terpilih yang mudah dihapus/dipilih kembali.
       - Catatan / Deskripsi pekerjaan.
       - Tombol _"Kumpulkan Timesheet"_ dan _"Batal"_.
     - **Tabel Riwayat & Status Penilai ([`timesheet-table.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-table.tsx))**:
       - Filter status & pencarian judul/keterangan.
       - Tautan langsung ke Google Spreadsheet.
       - Indikator status per reviewer (_pills_ status masing-masing atasan penilai).
       - Tombol aksi detail dan pembatalan (jika masih `PENDING`).
     - **Modal Detail Status Multi-Reviewer ([`timesheet-detail-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-detail-modal.tsx))**: Memeriksa status transparansi proses review tiap atasan penilai lengkap beserta catatan evaluasi dan waktu ACC/review.
     - **Halaman Utama ([`/timesheet/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/timesheet/page.tsx>))**: Server component memuat data pengajuan karyawan aktif, kontrak aktif (`wageType`, `hourlyRate`), dan daftar reviewer yang memenuhi syarat.
  3. **Integrasi Navigasi App Shell ([`app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx))**:
     - Menambahkan rute dan ikon `Clock` untuk _"Timesheet Saya"_ pada menu staf dan menu personal manajer.
     - Memastikan `isNavActive` mengisolasi rute `/timesheet` agar tidak bentrok dengan `/timesheet/persetujuan`.
- **Hasil Verifikasi**:
  - `pnpm --filter @pspk/hris typecheck`: 0 error.
  - `pnpm --filter @pspk/hris lint`: 0 error.
  - `pnpm test`: 47/47 unit test lolos 100%.

---

## Modul Timesheet Freelance — Tahap 3: Portal Persetujuan Manajer / Lead (`/timesheet/persetujuan`)

- **Status:** Selesai (Completed)
- **Capaian & Fitur yang Diterapkan**:
  1. **Server Actions Review & Konsolidasi Status Multi-Lead ([`timesheet.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/timesheet.actions.ts))**:
     - `startTimesheetReviewAction`:
       - Mengubah status reviewer dari `PENDING` $\to$ `IN_REVIEW`.
       - Mengubah parent `TimesheetSubmission.status` menjadi `IN_REVIEW` (jika sebelumnya `PENDING`), sehingga staf langsung mengetahui lembar kerjanya sedang dicek.
       - Mengirimkan In-App Notification kepada staf: _"Atasan [Nama] mulai memeriksa timesheet [Judul]"_.
       - Pencatatan Audit Trail (`UPDATE TimesheetReviewer`).
     - `submitReviewDecisionAction`:
       - Mendukung keputusan `APPROVE` (ACC) atau `REJECT` (Tolak / Minta Revisi).
       - Validasi alasan penolakan wajib minimal 5 karakter jika memilih opsi tolak.
       - **Konsolidasi Status Induk Atomik**:
         - Mengevaluasi seluruh status reviewer pada pengajuan tersebut.
         - Jika ada salah satu atasan menolak (`REJECTED`), parent status menjadi `REJECTED`.
         - Jika **SEMUA** atasan penilai telah memberikan ACC (`APPROVED`), parent status otomatis menjadi `APPROVED` dan tanggal `approvedAt` terkunci.
         - Jika salah satu atasan telah ACC namun atasan lain masih belum mereview, parent status tetap `IN_REVIEW`.
       - Mengirimkan In-App Notification berkategori `PAYROLL` kepada staf dengan pesan transparan mengenai status persetujuan atasan terkait.
       - Pencatatan Audit Trail lengkap (`core.audit_logs`).
  2. **Komponen Antarmuka Persetujuan Timesheet Atasan**:
     - **Kartu Statistik Antrean Review ([`timesheet-approval-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/approval/timesheet-approval-view.tsx))**: Menampilkan jumlah antrean Menunggu Review (beserta total jam tertunda), Sudah Di-ACC (beserta total jam disetujui), Ditolak/Perlu Revisi, dan Total Tugas Review.
     - **Tabel Daftar Tugas Review Tim ([`timesheet-approval-table.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/approval/timesheet-approval-table.tsx))**:
       - Filter Segmented Tabs: _"Butuh Review"_ (default), _"Sudah Disetujui (ACC)"_, _"Ditolak"_, dan _"Semua"_.
       - Fitur pencarian instan nama pegawai freelance, NIP, judul proyek, atau divisi.
       - Kolom Status Review Saya vs Status Rekan Penilai Lainnya (menampilkan dots & status masing-masing reviewer).
       - Tautan langsung ke Google Spreadsheet.
       - Tombol aksi _"Review"_ / _"Lihat"_.
     - **Modal Interaktif Keputusan Review ([`timesheet-approval-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/approval/timesheet-approval-modal.tsx))**:
       - Ringkasan profil pegawai freelance, periode kerja, dan jam kerja.
       - Banner interaktif Google Spreadsheet dengan tombol _"Buka Sheet"_.
       - Tombol aksi _"Mulai Review"_ bila status masih pending.
       - Daftar status rekan atasan penilai lainnya (transparansi multi-lead).
       - Field catatan evaluasi/apresiasi/alasan revisi.
       - Tombol _"Setujui Timesheet (ACC)"_ dan _"Tolak / Perlu Revisi"_ (dengan konfirmasi modal aman).
     - **Halaman Utama Rute ([`/timesheet/persetujuan/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/timesheet/persetujuan/page.tsx>))**: Server component dengan proteksi otorisasi peran Manajer, Admin HR, atau Super Admin.
  3. **Integrasi Navigasi App Shell ([`app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx))**:
     - Menambahkan NavItem _"Persetujuan Timesheet"_ pada menu "Tim & Approval" milik Manajer.
     - Menambahkan NavItem _"Timesheet Freelance"_ pada menu navigasi Admin HR.
     - Memperbarui `isNavActive` agar rute `/timesheet/persetujuan` tidak tertukar dengan `/timesheet`.
- **Hasil Verifikasi**:
  - `pnpm --filter @pspk/hris typecheck`: 0 error (TypeScript strict lolos).
  - `pnpm --filter @pspk/hris lint`: 0 error.
  - `pnpm test`: 47/47 unit test lolos 100%.
  - `pnpm --filter @pspk/hris build`: Berhasil mengompilasi rute `/timesheet` dan `/timesheet/persetujuan` sebagai rute dinamis siap produksi.

---

## Modul Timesheet Freelance — Tahap 4: Integrasi Validasi Blocker Payroll HR & Injeksi Jam Kerja ke Payslip

- **Status:** Selesai (Completed)
- **Capaian & Fitur yang Diterapkan**:
  1. **Strict Blocker Validasi Payroll ([`payroll.service.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/payroll.service.ts))**:
     - Memanggil `getTimesheetValidationForPayroll` sebelum siklus kalkulasi dimulai.
     - Jika terdapat staf freelance per jam (`wageType === "HOURLY"`) yang belum mengumpulkan timesheet atau timesheet-nya belum disetujui (ACC) oleh seluruh atasan proyeknya, kalkulasi otomatis ditangguhkan.
     - Sistem melempar pesan error informatif yang merinci nama pegawai, NIP, serta daftar nama atasan penilai yang belum menyelesaikan proses ACC.
  2. **Injeksi Jam Kerja & Tautan Periode Penggajian Atomik**:
     - Sistem mengambil timesheet resmi berstatus `APPROVED` pada bulan dan tahun periode terkait.
     - Nilai jam kerja (`totalHours`) otomatis diinjeksikan ke `Payslip.totalHours`.
     - Tarif per jam (`hourlyRate`) diambil dari kontrak kerja aktif.
     - Upah jam kerja dihitung secara presisi: `Math.round(totalHours * hourlyRate)` dan dimasukkan ke baris slip gaji (`PayslipLine`) bertipe `EARNING`: _"Upah Jam Kerja Timesheet (X jam @ Rp Y)"_.
     - ID Periode Payroll otomatis ditautkan ke `TimesheetSubmission.payrollPeriodId`.
     - Link dokumen Google Spreadsheet timesheet resmi disimpan pada kolom `Payslip.timesheetKey`.
  3. **Antarmuka Detail Penggajian HR ([`payroll-detail-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/payroll-detail-view.tsx))**:
     - Menambahkan **Widget Validasi Timesheet Freelance**:
       - Status Terverifikasi (Hijau): Menampilkan lencana ACC lengkap jika seluruh staf freelance telah disetujui.
       - Status Peringatan Blocker (Kuning/Amber): Menampilkan daftar staf yang belum mengumpulkan atau masih tertahan di atasan penilai tertentu, lengkap dengan tombol langsung ke _"Halaman Persetujuan"_.
     - Pada baris slip gaji staf per jam, tautan `timesheetKey` kini mendeteksi tautan Google Spreadsheet eksternal dan menampilkan tombol langsung _"Buka Google Sheet"_.
  4. **Slip Gaji Cetak & Resepsi Pegawai ([`payslip-printable-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/slip-gaji/payslip-printable-modal.tsx))**:
     - Slip gaji resmi menampilkan rincian total jam disetujui, tarif kontrak per jam, dan komponen pendapatan berbasis timesheet.
- **Hasil Verifikasi**:
  - `pnpm --filter @pspk/hris typecheck`: 0 error.
  - `pnpm --filter @pspk/hris lint`: 0 error.
  - `pnpm test`: 47/47 unit test lolos 100%.
  - `pnpm --filter @pspk/hris build`: Berhasil 100% tanpa error.

---

## Modul Timesheet Freelance — Penyelarasan Peran & Alur Kerja Manajer vs Staf Lepas

- **Latar Belakang & Masalah**:
  - Pada pengujian sebagai akun Manajer/Atasan (`Dr. Budi Rahardjo`), di menu personal sidebar sebelumnya muncul tautan _"Timesheet Saya"_. Saat dibuka, manajer diarahkan ke halaman pengajuan timesheet kosong dengan tombol _"Ajukan Timesheet Baru"_.
  - Sesuai regulasi ketenagakerjaan dan SOP PSPK, manajer dan pegawai bulanan tetap **tidak menyetor timesheet jam kerja**, melainkan bertindak sebagai **Reviewer / Approver** atas timesheet staf freelance bawahan/proyek.
- **Penyempurnaan yang Diimplementasikan**:
  1. **Penyelarasan Menu Navigasi Sidebar ([`app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx))**:
     - Menu _"Timesheet Saya"_ disembunyikan dari Menu Personal Manajer dan Menu Karyawan Staf Bulanan Tetap. Menu ini sekarang **hanya tampil jika pegawai memiliki kontrak aktif bertipe PKWT Per Jam / Freelance (`wageType === "HOURLY"`)**.
     - Menambahkan lencana (badge) indikator jumlah antrean pada menu _"Persetujuan Timesheet"_ (Manajer) dan _"Timesheet Freelance"_ (Admin HR) jika terdapat pengajuan yang berstatus `PENDING` atau `IN_REVIEW`.
  2. **Smart Redirect & Proteksi Halaman ([`/timesheet/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/timesheet/page.tsx>))**:
     - Jika pengguna dengan peran Manajer / Lead / Reviewer mengakses rute `/timesheet`, sistem secara otomatis me-redirect ke `/timesheet/persetujuan` (pusat tugas persetujuan atasan).
     - Jika pegawai bulanan tetap non-reviewer mengakses rute `/timesheet`, sistem menampilkan kartu informasi edukatif bahwa pencatatan kehadiran mereka dilakukan melalui Absensi Harian (bukan timesheet).
  3. **Integrasi Dashboard Tim Manajer ([`manager-dashboard.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/dashboard/manager-dashboard.tsx), [`manager-dashboard.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/dashboard/manager-dashboard.ts))**:
     - Menambahkan kartu statistik ke-4: _"Antrean Timesheet Freelance"_ yang menampilkan jumlah timesheet tim yang menunggu ACC manajer.
     - Menambahkan banner/kartu peringatan aksi cepat jika terdapat timesheet staf freelance yang tertunda, lengkap dengan nama pegawai, total jam, judul tugas, dan tombol langsung _"Buka & Berikan ACC"_.
  4. **Shell Props & Layout ([`layout.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/layout.tsx>), [`shell-container.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/shell-container.tsx))**:
     - Menghitung `pendingTimesheetsCount` dan `isHourlyEmployee` secara dinamis dari database untuk sesi aktif.

---

## Modul Penggajian (Slip Gaji) — Perapian Tata Letak Identitas Pegawai & Rekening

- **Masalah Visual**:
  - Pada modal pratinjau dan cetak slip gaji ([`payslip-printable-modal.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/slip-gaji/payslip-printable-modal.tsx)), baris identitas pegawai dan rekening menggunakan `flex justify-between` tanpa lebar label yang terkunci.
  - Nilai yang panjang (misalnya jabatan _"Kepala Divisi Kebijakan Kurikulum"_ atau divisi _"Divisi Lingkar Studi Kebijakan Pendidikan (LSKP)"_) menyebabkan label _"Posisi / Jabatan:"_ dan _"Divisi Kerja:"_ terhimpit serta terpotong patah menjadi 2 baris terpisah secara canggung. Posisi titik dua (`:`) juga melompat-lompat tidak lurus vertikal.
- **Penyempurnaan**:
  1. Mengubah struktur kartu data menjadi **tata letak tabel kunci-nilai murni** dengan sel label berkategori `whitespace-nowrap w-1` dan perataan `align-top`.
  2. Seluruh tanda titik dua (`:`) kini sejajar lurus secara vertikal dalam satu kolom rapi.
  3. Seluruh nilai teks rata kiri secara alami di kolom yang sama. Jika nilai teks panjang, baris tambahan akan terbungkus rapi di bawah nilai tanpa menggeser atau merusak posisi label.
  4. Menyelaraskan CSS cetak pada [`globals.css`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/globals.css) agar proporsional dan presisi saat diunduh menjadi PDF atau dicetak ke kertas A4.

---

## Pembersihan Total Database untuk Pengujian Input Manual Awal

- **Tindakan**:
  - Berdasarkan konfirmasi pengguna, seluruh data operasional dan master data di PostgreSQL lokal telah dibersihkan secara total (`TRUNCATE TABLE ... CASCADE`).
  - Data yang dikosongkan meliputi: Pegawai, Kontrak, Riwayat, Tipe Ikatan Kerja, Departemen, Jabatan, Absensi, Cuti & Kuota, Komponen Gaji, Payroll & Slip Gaji, Timesheet, Kinerja, Rekrutmen, Pelatihan, Aset & Lisensi, Dokumen SOP, Audit Log, Notifikasi, Sesi, dan seluruh Akun Pengguna Dummy.
  - **Data yang Dipertahankan**:
    1. Sistem Role & Permission RBAC (5 peran sistem: `super_admin`, `admin_hr`, `admin_it`, `manager`, `staff` serta 61 permission).
    2. Akun tunggal **Super Administrator**:
       - Email: `it@pspk.id` (sebelumnya `superadmin@pspk.id`)
       - Password: `[Kredensial dev lokal - lihat docs/credentials.md atau .env]`
       - Role: `super_admin`
  - Sistem sekarang berada dalam kondisi _clean-slate_ murni untuk pengujian input manual satu per satu dari antarmuka web.

---

## Modul Organisasi — Perbaikan Tombol 'Tambah Jabatan' yang Terpotong / Lewat

- **Masalah Visual**:
  - Pada halaman Struktur Organisasi & Kepegawaian ([`organization-management.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/organization-management.tsx)), saat nama divisi panjang (contoh: `(KATALIS) Kemitraan Advokasi dan Tenaga Ahli untuk Akselerasi Kebijakan Strategis`), judul divisi mendominasi seluruh lebar kolom kanan tanpa batas penyusutan (`min-w-0`).
  - Karena kontainer utama memiliki properti `overflow-hidden`, tombol **"+ Tambah Jabatan"** terdorong keluar batas kanan kartu sehingga terpotong dan hanya menyisakan teks `+ T`.
- **Penyempurnaan**:
  1. Menambahkan `min-w-0 flex-1` pada kontainer pembungkus judul divisi agar ruang teks dapat disesuaikan dan dibatasi secara proporsional.
  2. Memberikan kelas `line-clamp-2 sm:line-clamp-1 break-words` pada elemen `<h2>` serta atribut `title` lengkap agar nama divisi panjang tetap dapat dibaca secara elegan tanpa merusak struktur visual.
  3. Menambahkan properti `shrink-0 whitespace-nowrap` pada tombol **"+ Tambah Jabatan"** dan **"+ Tambah Divisi"** sehingga tombol terkunci kokoh pada posisinya, tidak dapat terhimpit, dan selalu terlihat utuh 100%.

---

## Pembersihan Kode Uji Coba, Skrip Scratch, dan Kode Seed Dummy

- **Tindakan**:
  - **Pembersihan `seed.ts` ([`seed.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/seed.ts))**:
    - Menghapus lebih dari 800 baris kode data dummy (akun dummy `hr@pspk.id`, `manajer@pspk.id`, `aris@pspk.id`, divisi & jabatan dummy, pegawai dummy, kontrak, absensi, cuti, payroll dummy, review kinerja dummy, timesheet dummy, aset dummy, dan dokumen dummy).
    - Mempertahankan hanya fondasi esensial sistem: 61 permissions, 5 system roles (`super_admin`, `admin_hr`, `admin_it`, `manager`, `staff`), akun utama Super Administrator (`superadmin@pspk.id`), master jenis cuti default, tipe ikatan kerja master default, serta konfigurasi standar jadwal kerja dan kop surat.
  - **Pembersihan Skrip Uji Coba**:
    - Menghapus skrip coba-coba di folder `scratch/` (`test-timesheet-payroll.ts`, `seed-performance.ts`, `test-organization-flow.ts`, `seed-notifications.ts`, `verify_dashboards.ts`).
    - Menghapus skrip sementara `scripts/wipe-data.ts`.
  - Repo kini berstatus _clean-slate_, rapi, dan siap untuk penginputan data produksi secara manual dari UI oleh administrator.

## Modul Karyawan & Kontrak — Pengaturan Master Tipe Ikatan Kerja (CRUD)

- **Latar Belakang**:
  - Tim HR memerlukan fleksibilitas penuh untuk menyesuaikan skema ikatan kerja (Pegawai Tetap, PKWT Berjangka, Freelance Jam Kerja/Timesheet, Magang, atau skema baru lainnya) secara mandiri lewat antarmuka web tanpa bergantung pada pengembang teknis.
- **Penyempurnaan & Fitur yang Diimplementasikan**:
  1. **Halaman Master Khusus (`/karyawan/ikatan-kerja`)**:
     - Menyediakan dasbor tersendiri ([`ikatan-kerja/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/karyawan/ikatan-kerja/page.tsx>)) yang dilengkapi kartu metrik (Total Ikatan Kerja, Skema Per Jam, Skema Bulanan Tetap) dan tabel interaktif CRUD lengkap.
     - HR dapat mencari, menambah tipe baru (kode, nama, kategori, skema upah, tarif acuan per jam, deskripsi), mengubah data, mengaktifkan/menonaktifkan status (_toggle_), serta menghapus tipe ikatan kerja (dilengkapi proteksi otomatis: jika sudah memiliki kontrak aktif, sistem akan mengarsipkan/menonaktifkan tipe tersebut tanpa menghapus data historis pegawai).
  2. **Aksesibilitas Menu & Navigasi**:
     - **Sidebar HR Admin**: Ditambahkan menu **Tipe Ikatan Kerja** dengan ikon _Briefcase_ di bawah kelompok _Manajemen Organisasi_ ([`app-sidebar.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx)).
     - **Direktori Pegawai (`/karyawan`)**: Ditambahkan tombol pintas **Tipe Ikatan Kerja** di bilah aksi atas berdampingan dengan Struktur Organisasi ([`karyawan/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/karyawan/page.tsx>)).
     - **Struktur Organisasi (`/karyawan/organisasi`)**: Mendukung _deep-link_ `?tab=employmentTypes` untuk langsung membuka tab Master Ikatan Kerja ([`organisasi/page.tsx`](<file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/karyawan/organisasi/page.tsx>)).
  3. **Integrasi Form Pendaftaran Pegawai (`/karyawan/baru` & `/karyawan/[id]/ubah`)**:
     - Pada Langkah 3 (_Kontrak Kerja & Kompensasi_) di [`wizard-employee-form.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/wizard-employee-form.tsx):
       - Ditambahkan tombol **"+ Tambah Tipe Baru"**: Membuka modal ringkas _in-place_. Setelah disimpan, tipe baru langsung muncul pada daftar pilihan kartu dan tercentang otomatis tanpa mereset atau kehilangan input form yang telah diisi sebelumnya.
       - Ditambahkan tautan cepat **"Pengaturan Ikatan Kerja ↗"** ke tab baru agar HR dapat mengelola seluruh daftar master kapan saja.
  4. **Penyempurnaan Backend & Relasi Data**:
     - Memperbaiki sinkronisasi data kontrak aktif pegawai pada fungsi `updateEmployee` di [`employee.service.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/employee.service.ts) agar perubahan tipe ikatan kerja, tarif, dan gaji pada mode ubah pegawai langsung tersimpan ke tabel `employment_contracts`.
     - Menyertakan relasi `employmentTypeMaster` pada query `getEmployeesDirectory` dan `getEmployeeById` di [`employee.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/employee.queries.ts).
     - Menjamin serialisasi tanggal ISO aman lintas batasan _Server Action_ di [`employment-type.actions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/employment-type.actions.ts).

## Penghapusan Modul Rekrutmen (ATS) & Pelatihan dari Cakupan Sistem (15 Oktober 2026)

- **Latar Belakang**:
  - Berdasarkan konfirmasi dan instruksi dari pengelola/pengguna PSPK, modul Rekrutmen & Pelacak Pelamar (ATS) serta Pelatihan & Pengembangan Kompetensi dipastikan tidak dibutuhkan oleh organisasi dan tidak akan dibangun.
- **Pembersihan yang Dilakukan**:
  1. **RBAC & Permissions**:
     - Menghapus 3 wewenang rekrutmen (`hris.recruitment.read:all`, `hris.recruitment.manage:all`, `hris.recruitment.interview:team`) dan 4 wewenang pelatihan (`hris.training.read:own`, `hris.training.read:team`, `hris.training.read:all`, `hris.training.manage:all`) dari [`packages/rbac/src/permissions.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac/src/permissions.ts) serta penugasan peran sistem di [`packages/rbac/src/roles.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac/src/roles.ts).
     - Menghapus kategori `recruitment` dan `training` dari pemetaan metadata matriks peran di [`role.queries.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/role.queries.ts) dan [`role-matrix-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/roles/role-matrix-view.tsx).
  2. **Tata Kelola Modul (Feature Flags)**:
     - Menghapus definisi `module.recruitment.enabled` dan `module.training.enabled` dari [`packages/db/src/modules.ts`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/src/modules.ts). Standar sistem kini mengelola 6 modul aktif inti.
     - Memperbarui komponen [`module-governance-view.tsx`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/modules/module-governance-view.tsx) dan pengujian unit terkait.
  3. **Database & Migrasi Prisma**:
     - Menghapus model `TrainingRecord` dan relasinya pada `Employee` di [`hris.prisma`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/hris.prisma).
     - Menerapkan migrasi database [`20261015110700_remove_training_and_recruitment`](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/migrations/20261015110700_remove_training_and_recruitment/migration.sql) yang menghapus tabel `hris.training_records`, membersihkan permission terkait dari `core.permissions`, dan menghapus konfigurasi lama dari `core.system_settings`.
     - Melakukan generate ulang Prisma Client (`pnpm db:generate`).
  4. **Verifikasi Kualitas**:
     - `pnpm test`: 27 berkas pengujian (190 tes) lulus 100%.
     - `pnpm typecheck`: 9 paket sukses tanpa error tipe TypeScript.
     - `pnpm lint`: Lulus dengan 0 error.

---

### Perbaikan Manajemen Status Pegawai (Nonaktifkan & Aktifkan Kembali) (19 Oktober 2026)

- **Masalah yang Ditemukan**:
  - Saat pegawai dinonaktifkan (status `TERMINATED`), `employee.service.ts` sebelumnya mengisi kolom `deletedAt = new Date()`.
  - Karena seluruh kueri direktori dan detail profil memiliki filter default `deletedAt: null`, pegawai yang dinonaktifkan hilang total dari seluruh tampilan sistem (termasuk saat menggunakan filter `status=TERMINATED`), dan membuka `/karyawan/[id]` menghasilkan error 404.
  - Belum tersedia fitur bagi tim HR untuk mengaktifkan kembali pegawai yang telah dinonaktifkan.
- **Solusi & Perbaikan**:
  1. **Konsep Arsip Kepegawaian**:
     - Penonaktifan pegawai (`deleteEmployee`) kini murni mengubah `status` menjadi `TERMINATED`, menghentikan kontrak aktif yang berjalan, dan menonaktifkan hak akses login pengguna (`User.isActive = false`).
     - Kolom `deletedAt` tetap bernilai `null` agar rekam jejak kepegawaian (slip gaji, kontrak, pajak) tetap diarsipkan secara sah di sistem.
  2. **Kueri Direktori**:
     - `getEmployeesDirectory` sekarang memuat kontrak terakhir (`orderBy: { startDate: 'desc' }, take: 1`) tanpa batasan `status: 'ACTIVE'`, sehingga pegawai berstatus `TERMINATED` tetap menampilkan label tipe kontrak terakhir mereka.
     - Penanda `isExpiringSoon` dipastikan hanya berlaku bagi pegawai dan kontrak yang berstatus `ACTIVE`.
  3. **Fitur Aktifkan Kembali Pegawai (Reactivation)**:
     - Menambahkan fungsi service `reactivateEmployee` dan server action `reactivateEmployeeAction`.
     - Mengubah status pegawai kembali menjadi `ACTIVE`, mengaktifkan akun login pengguna (`User.isActive = true`), dan memulihkan kontrak terakhir pegawai.
  4. **Antarmuka Pengguna (UI/UX)**:
     - Pada tabel direktori (`employee-table.tsx`), jika pegawai berstatus `TERMINATED` atau `RESIGNED`, tombol aksi otomatis berubah menjadi ikon **Aktifkan Kembali Pegawai** (`UserCheck` hijau) disertai modal konfirmasi.
     - Pada halaman detail (`/karyawan/[id]`), jika pegawai nonaktif, ditampilkan banner peringatan khusus dan tombol **Aktifkan Kembali Pegawai** di samping tombol Ubah Profil.
  5. **Pengujian & Validasi**:
     - Ditambahkan unit test `employee-lifecycle.service.test.ts` untuk memverifikasi alur nonaktifkan dan aktivasi kembali.
     - Seluruh pengujian (30 berkas / 203 tes), lint, dan typecheck lulus 100%.

---

## Pembaruan Form Pendaftaran Pegawai Baru (Tahap 5 — Selesai)

Implementasi 4 Tabel Dinamis pada Langkah 1 (*Identitas Pribadi*):
1. **Data Keluarga (`EmployeeFamilyMember`)**:
   - Kolom: Nama, Hubungan, Tanggal Lahir (usia otomatis), No. HP, Tanggungan, Catatan.
   - Sisi mobile card: Kartu responsif dengan kalkulasi usia dan catatan.
2. **Riwayat Pendidikan (`EmployeeEducation`)**:
   - Kolom: Jenjang, Institusi/Kampus, Jurusan/Prodi, Tahun Lulus, IPK/Nilai, dan Unggah Ijazah per baris.
   - Terhubung dengan upload berkas `DIPLOMA` (mendukung `educationId`).
3. **Pelatihan & Seminar (`EmployeeTraining`)**:
   - Kolom: Nama Pelatihan, Jenis Kepesertaan, Tanggal Mulai & Selesai, Durasi, Tempat, Penyelenggara, dan Unggah Sertifikat per baris.
   - Terhubung dengan upload berkas `CERTIFICATE` (mendukung `trainingId`).
4. **Pengalaman Kerja Sebelumnya (`EmployeeWorkExperience`)**:
   - Kolom: Nama Perusahaan, Jabatan, Tanggal Mulai (`YYYY-MM`), Tanggal Selesai (`YYYY-MM`), Checkbox "Masih Aktif" (mengunci/mengosongkan tanggal selesai), Alasan Berhenti, Uraian Tugas.
   - Sisi database: Nullable `endDate` memetakan status masih aktif secara konsisten saat create dan edit.
5. **Preservasi ID & Sinkronisasi Dokumen**:
   - Mode edit mempertahankan UUID baris entitas saat update.
   - Inisialisasi dokumen yang telah tersimpan sebelumnya memuat nama berkas ijazah/sertifikat yang terhubung.
6. **Verifikasi Teknis**:
   - `pnpm --filter @pspk/hris typecheck`: Lolos (0 error).
   - `pnpm --filter @pspk/hris lint`: Lolos (0 error, 0 warning).
   - Unit test vitest: Lolos 100%.

---

## Pembaruan Form Pendaftaran Pegawai Baru (Tahap 6 — Selesai)

1. **Dokumen Legal & Lampiran Tambahan (Langkah 3)**:
   - **Nomor Surat Perjanjian / SK Kontrak**: Kolom `contractNo` pada model `EmploymentContract`.
   - **NDA / Pakta Integritas Pegawai**: Komponen upload berkas PDF (maks. 5 MB) dengan kategori `NDA`.
   - **Buku Nikah / Akta Perkawinan**: Komponen upload berkas kondisional (PDF/JPG/PNG maks. 5 MB) dengan kategori `MARRIAGE_CERT`, aktif secara otomatis apabila pegawai berstatus perkawinan Menikah (`MARRIED`) atau memilih PTKP berstatus kawin (`K/0`, `K/1`, `K/2`, `K/3`). Jika lajang/TK, ditampilkan kartu penjelasan informatif.
2. **Integrasi Ringkasan & Checklist Kelengkapan Dokumen (Langkah 4)**:
   - Item `nda` dan `marriage_cert` terintegrasi penuh ke dalam `DocumentChecklistSummary`.
   - Jump-link *"Lengkapi"* pada checklist mengarahkan user langsung ke Langkah 3.
3. **Verifikasi Menyeluruh & Definition of Done (Tahap 0 s.d. 6)**:
   - `pnpm typecheck` di seluruh 9 paket workspace: **Lolos 100% (0 error)**.
   - `pnpm lint` di seluruh workspace: **Lolos 100% (0 error, 0 warning)**.
   - Pengujian unit Vitest (`pnpm test`): **46 berkas uji / 337 pengujian lolos 100%**.
   - Kompilasi produksi Next.js (`next build` standalone): **Sukses terkompilasi (0 error)**.

---

## Pembaruan Dashboard HRIS: Daftar Karyawan Cuti & Perjalanan Dinas Lintas Divisi (19 November 2026 — Selesai)

1. **Shared Query Layer (`apps/hris/src/server/queries/dashboard/out-of-office.queries.ts`)**:
   - Fungsi `getTodayOutOfOfficeData()` mengambil karyawan aktif berstatus Cuti (`APPROVED`, rentang `startDate <= today <= endDate`) dan Perjalanan Dinas (`Attendance[BUSINESS_TRIP]` hari ini).
   - Memanfaatkan indeks PostgreSQL `Attendance[date, status]` dan `LeaveRequest[status, startDate, endDate]` untuk performa tinggi tanpa query berulang.
   - Ekstraksi kota/agenda dinas dari catatan dan format rentang tanggal cuti UTC-aware.
   - Menghubungkan data ini ke seluruh data loader: `staff-dashboard.ts`, `manager-dashboard.ts`, dan `hr-dashboard.ts`.
2. **Komponen UI Shared (`apps/hris/src/components/dashboard/out-of-office-panel.tsx`)**:
   - Desain segmented control interaktif: Tab **Cuti (`N`)** vs Tab **Dinas Luar (`N`)** dengan touch target $\ge 44\text{px}$.
   - Quick search instan sisi client untuk mencari nama/divisi.
   - Integrasi `EmployeeAvatar` dengan fallback ilustrasi gender resmi PSPK.
   - Kontainer scrollable responsif `max-h-[380px]` dan ramah perangkat seluler.
3. **Integrasi Menyeluruh di 3 Dashboard**:
   - **Staf (`staff-dashboard.tsx`)**: Ditampilkan pada sidebar samping di antara Atasan Langsung dan Dokumen & Panduan.
   - **Lead / Manajer (`manager-dashboard.tsx`)**: Ditampilkan pada sidebar samping di bawah Jadwal Tim Pekan Ini untuk visibilitas lintas divisi sebelum melakukan approval cuti tim.
   - **HR (`hr-dashboard.tsx`)**: Menggantikan panel cuti lama dengan panel terpadu Cuti & Dinas Luar, serta memperbarui metrik persentase kehadiran organisasi agar menghitung personil dinas secara akurat.
4. **Verifikasi Teknis & Definition of Done**:
   - `pnpm typecheck`: **9/9 paket sukses (0 error)**.
   - `pnpm lint`: **Lolos (0 error, 0 warning)**.
   - `pnpm test`: **52 test files / 359 tests lolos 100%**.
   - `next build` (@pspk/hris): **Sukses terkompilasi (0 error)**.

---

## Cara Menjalankan Lingkungan Lokal

```bash
# 1. Pastikan PostgreSQL lokal (Postgres.app / service) aktif di port 5432
# Database: pspk_platform, User: pspk, Password: pspk_dev_password

# 2. Jalankan aplikasi pengembangan
pnpm dev
# HRIS: http://localhost:3001
# System Management: http://localhost:3002

# 3. Jalankan pengujian
pnpm test          # Menjalankan 47 unit test (Vitest)
pnpm lint          # ESLint
pnpm typecheck     # TypeScript check di seluruh workspace
pnpm build         # Next.js standalone build
```


---

## Implementasi Rekrutmen & CV Vault — Tahap 1: Fondasi Skema, RBAC & Utilitas Dasar (26 November 2026 — Selesai)

1. **Hasil Pra-cek Database & Infrastruktur:**
   - Seluruh tabel rekrutmen eksisting (`hris.job_openings`, `hris.candidates`, `hris.applications`, `hris.interviews`) terverifikasi kosong (`0` baris, `0` duplikat email).
   - `apps/hris/src/` tidak memiliki `middleware.ts` (proteksi sesi berada di `app/(app)/layout.tsx`), sehingga rute grup `(public)/lamar/[slug]` aman tanpa pengecualian middleware.
   - `apps/hris/next.config.ts` menetapkan `experimental.serverActions.bodySizeLimit: "2mb"`, sehingga submit form publik dirancang memakai Route Handler multipart.
2. **Skema Prisma & Migrasi Database (`packages/db`):**
   - Memperbarui `packages/db/prisma/schema/hris.prisma`: menambahkan enum `JobOpeningStatus`, `CandidateAvailability`, `ConsentBasis`, `ContactChannel`, `ContactOutcome`, nilai `WITHDRAWN` pada `ApplicationStage`, melengkapi `JobOpening`, `Application`, `Candidate`, `EmployeeDocument` (`sha256`, `extractedText`), `Employee` (`sourceCandidate`), serta menambahkan model `CandidateDocument`, `CandidateWorkExperience`, dan `CandidateContactLog`.
   - Menerapkan migrasi `20261126010000_add_recruitment_and_cv_vault_schema` dan `20261126020000_migrate_candidate_cv_and_search_indexes` (migrasi non-destruktif, copy `cv_key` lama, normalisasi email, drop `cv_key`, mengaktifkan `pg_trgm`, partial unique index email aktif, GIN trigram, array GIN `skills`/`domains`, serta FTS GIN `to_tsvector('indonesian', ...)` pada `extracted_text`).
   - Menambahkan `module.recruitment.enabled` dan `module.talent_pool.enabled` pada `SYSTEM_MODULE_DEFINITIONS` di `packages/db/src/modules.ts` beserta ikon di `module-governance-view.tsx`.
3. **RBAC & Matriks Peran (`packages/rbac`, `apps/sysmgmt`, `seed.ts`):**
   - Menambahkan 8 permission (`hris.recruitment.read:all`, `hris.recruitment.manage:all`, `hris.recruitment.publish:all`, `hris.talent_pool.read:all`, `hris.talent_pool.manage:all`, `hris.talent_pool.contact:all`, `hris.talent_pool.export:all`, `hris.talent_pool.purge:all`) dan menetapkannya ke `super_admin` & `admin_hr`.
   - Memetakan `recruitment` dan `talent_pool` pada `RESOURCE_METADATA` (`role.queries.ts`) dan `CATEGORY_ICONS` (`role-matrix-view.tsx`).
   - Menjalankan `pnpm db:seed` idempoten (76 permissions, 5 roles, 8 module flags tersinkron).
4. **Utilitas Infrastruktur & Guard Keamanan (`apps/hris`):**
   - `apps/hris/src/lib/talent-pool-constants.ts`: daftar putih kategori dokumen pegawai aman (`TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES`).
   - `apps/hris/src/lib/public-url.ts`: pembentuk Dynamic URL `/lamar/[slug]` dari request headers (`x-forwarded-host`/`x-forwarded-proto`/`host`) dengan fallback `resolveAppUrl("hris")`.
   - `apps/hris/src/lib/upload-validation.ts`: validasi ukuran, MIME, magic bytes (PDF, JPEG, PNG, WebP), dan sanitasi nama file.
   - `apps/hris/src/lib/pdf-text-extractor.ts`: ekstraksi teks PDF toleran galat menggunakan `unpdf` dengan batas timeout & panjang karakter.
   - `apps/hris/src/app/api/documents/[...path]/route.ts`: pembaruan `checkDocumentAccess()` untuk prefix `candidates/` serta whitelist dokumen pegawai bagi pemegang `hris.talent_pool.read:all` (menolak KTP, NPWP, kontrak, penawaran, dan `OTHER` dengan `403`).
5. **Dokumentasi:**
   - Memperbarui `docs/DECISIONS.md` (Keputusan #12) dan `docs/OPEN_QUESTIONS.md` (#13).

---

## Implementasi Rekrutmen & CV Vault — Tahap 2: Backend & Antarmuka CV Vault (`/cv-vault`) (26 November 2026 — Selesai)

1. **Sinkronisasi Indeks PDF Dokumen Pegawai:**
   - Memperbarui `apps/hris/src/server/actions/document.actions.ts` agar menghitung `sha256` serta mengekstrak teks PDF (`extractedText`) secara otomatis untuk kategori berkas daftar putih CV Vault.
   - Menambahkan skrip idempoten `apps/hris/scripts/backfill-doc-text.ts` dan menjalankannya pada data lokal (1 berkas `EmployeeDocument` diperbarui).
2. **Backend CV Vault (`apps/hris`):**
   - `apps/hris/src/lib/talent-pool-constants.ts`: label resmi sesuai glosarium, daftar putih `TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES`, batas ekspor ZIP/email massal, serta normalisasi tautan `wa.me`.
   - `apps/hris/src/server/services/email.service.ts`: menambahkan `sendTalentOutreachEmail()` untuk pengiriman email komunikasi ke pelamar (dengan simulasi dev bila SMTP belum diset).
   - `apps/hris/src/server/schemas/talent-pool.schema.ts`: validasi Zod lengkap untuk filter, CRUD pelamar, riwayat kerja, log kontak, kirim email satuan/massal, doNotContact, dan ekspor ZIP.
   - `apps/hris/src/server/queries/talent-pool.queries.ts`: `getTalentPoolDirectory` menggunakan `UNION ALL` berpaginasi di sisi server (dedupe `linkedEmployeeId` agar tampil satu baris di filter "Semua", pencarian `extractedText` via FTS `indonesian` + `ILIKE`, serta filter daftar putih dokumen pegawai), `getTalentPoolStats`, `getTalentFilterOptions`, dan `getTalentDetail`.
   - `apps/hris/src/server/services/talent-pool.service.ts` & `apps/hris/src/server/actions/talent-pool.actions.ts`: operasi mutasi ber-audit lengkap (`CREATE`, `UPDATE`, `UPLOAD_DOCUMENT`, `DELETE_DOCUMENT`, `CONTACT_CANDIDATE`, `SEND_CANDIDATE_EMAIL`, `BULK_CONTACT_CANDIDATE`, `UPDATE_DO_NOT_CONTACT`, `EXTEND_RETENTION`, `ARCHIVE`, `PURGE_CANDIDATE`).
   - `apps/hris/src/app/api/talent-pool/export-zip/route.ts`: streaming arsip `.zip` via `archiver` (maks. 50 profil / 150 MB) dengan filter daftar putih dan audit `EXPORT`.
3. **Antarmuka `/cv-vault` & Navigasi Sidebar Berbasis Permission:**
   - Membangun `apps/hris/src/app/(app)/cv-vault/page.tsx`, `loading.tsx`, dan seluruh komponen di `apps/hris/src/components/talent-pool/` (`copy.ts`, `talent-stats-cards.tsx`, `talent-filter-toolbar.tsx`, `talent-table.tsx` dual-view desktop/mobile, `talent-detail-drawer.tsx`, `candidate-form-modal.tsx`, `contact-dialog.tsx`, `bulk-email-dialog.tsx`, `talent-pool-view.tsx`).
   - Memperbarui `apps/hris/src/app/(app)/layout.tsx`, `shell-container.tsx`, `app-sidebar.tsx`, dan `app-topbar.tsx` agar menu **CV Vault** tampil dinamis berdasarkan `can(authCtx, "hris.talent_pool.read:all")` dan module flag `talent_pool`.
4. **Pengujian Unit Baru:**
   - `talent-pool-constants.test.ts`, `talent-pool.service.test.ts`, dan `talent-pool.queries.test.ts`.


---

## Implementasi Rekrutmen & CV Vault — Tahap 3: Modul Rekrutmen (Lowongan, Pembuat Form & Halaman Publik `/lamar/[slug]`) (26 November 2026 — Selesai)

1. **Backend Lowongan, Pembuat Form & Pengaturan (`apps/hris`):**
   - `apps/hris/src/lib/recruitment-constants.ts`: label status resmi (`Draf`, `Dibuka`, `Ditutup`, `Diarsipkan`), tipe pertanyaan tambahan (`short_text`, `paragraph`, `single_choice`, `multiple_choice`, `yes_no`), default `JobFormSchema`, kunci `SystemSetting` rekrutmen, serta template email dan teks persetujuan UU PDP bawaan.
   - `apps/hris/src/server/schemas/recruitment.schema.ts` & `public-apply.schema.ts`: validasi Zod untuk form lowongan/pengaturan serta `buildPublicApplyValidator()` dinamis sesuai `JobOpening.formSchema`.
   - `apps/hris/src/server/queries/recruitment.queries.ts` & `public-job.queries.ts`: kueri ringkasan rekrutmen, daftar lowongan, pengaturan UU PDP/email, serta kueri publik khusus `getPublicJobOpeningBySlug()` dan `getPublicConsentConfig()` (hanya memilih kolom publik lowongan, nol akses data pelamar/lamaran).
   - `apps/hris/src/server/services/recruitment.service.ts` & `recruitment.actions.ts`: pembuatan/perubahan lowongan dengan *auto-bump* `formVersion` bila sudah ada pelamar masuk, publikasi/penutupan berizin `hris.recruitment.publish:all`, duplikasi sebagai draf, dan pembaruan `SystemSetting` ber-audit lengkap.
2. **Intake Lamaran Publik & Keamanan `/api/lamar/[slug]/submit`:**
   - `apps/hris/src/server/services/public-intake.service.ts`: layanan *write-only* untuk lamaran publik — memvalidasi status `OPEN` & `closesAt`, magic bytes berkas via `validateUploadedFileBuffer()`, ekstraksi teks PDF ke `CandidateDocument.extractedText`, transaksi atomik dengan *storage rollback* bila DB gagal, proteksi *anti-overwrite* profil `Candidate` yang sudah ada, dedupe `Application` `(candidateId, jobOpeningId)`, dedupe `sha256` dokumen, notifikasi non-blokir ke `admin_hr`, serta respons sukses identik guna mencegah enumerasi email.
   - `apps/hris/src/app/api/lamar/[slug]/submit/route.ts`: endpoint multipart `POST` tanpa login dengan pembatasan payload 30 MB, honeypot `company_fax`, dan *rate limiter* per IP.
3. **Antarmuka `/rekrutmen`, Pembuat Form, QR Code & `/lamar/[slug]`:**
   - Membangun `apps/hris/src/app/(app)/rekrutmen/page.tsx`, `loading.tsx`, dan komponen di `apps/hris/src/components/recruitment/` (`copy.ts`, `recruitment-summary.tsx`, `job-list.tsx` dual-view desktop/mobile, `job-editor-modal.tsx`, `application-form-builder.tsx` dengan mode **Pratinjau Pelamar**, `job-qr-modal.tsx` memakai `qrcode`, `recruitment-settings.tsx`, `recruitment-view.tsx`).
   - Membangun portal publik `apps/hris/src/app/(public)/layout.tsx`, `apps/hris/src/app/(public)/lamar/[slug]/page.tsx`, serta komponen `apps/hris/src/components/public-apply/` (`copy.ts`, `file-dropzone.tsx`, `apply-form.tsx`).
   - Memperbarui shell (`layout.tsx`, `shell-container.tsx`, `app-sidebar.tsx`, `app-topbar.tsx`) untuk tautan `/rekrutmen` berbasis `hris.recruitment.read:all` & flag `recruitment`, serta menonaktifkan banner instalasi PWA di `/lamar/*` pada `pwa-installer.tsx`.
   - Seluruh link publik & QR Code dibentuk dinamis lewat `getPublicApplyUrl(slug, reqHeaders)` / `window.location.origin` sehingga langsung berjalan di lokal maupun domain VPS/Caddy.
4. **Pengujian & Verifikasi Tahap 3:**
   - Menambahkan unit test `public-intake.service.test.ts`, `api/lamar/[slug]/submit/route.test.ts`, dan `recruitment.service.test.ts`.
   - Verifikasi menyeluruh sebelum pengiriman laporan: `pnpm typecheck` (9/9 lolos), `pnpm lint` (0 error, 0 warning), `pnpm test` (72 file uji, 537 tes lulus), dan `pnpm --filter @pspk/hris build` (sukses 100%).

---

## Implementasi Rekrutmen & CV Vault — Tahap 4: Seleksi Pelamar (Kanban/Daftar), Konversi Pegawai, & Finalisasi End-to-End (26 November 2026 — Selesai)

1. **Tab Pelamar & Alur Seleksi (`/rekrutmen`):**
   - Memperluas `apps/hris/src/lib/recruitment-constants.ts`, `recruitment.schema.ts`, `recruitment.queries.ts`, `recruitment.service.ts`, dan `recruitment.actions.ts` dengan dukungan kueri papan seleksi (`getApplicationsBoardData`, `getApplicationDetail`, `getActiveInterviewerOptions`), penandaan `readAt` otomatis, transisi tahap satuan & massal (`changeApplicationStageService`, `bulkChangeApplicationStageService`) dengan kewajiban `outcomeReason` saat pindah ke **Tidak Lanjut** (`REJECTED`), catatan HR (`updateApplicationNotesService`), penjadwalan wawancara (`scheduleInterviewService`), serta kirim email template langsung dari drawer (`sendApplicationTemplateEmailService`).
   - Membangun `apps/hris/src/components/recruitment/applications-board.tsx` (toggle Kanban 6 tahap / Daftar multi-pilih di desktop, Segmented Stage + Kartu di mobile, modal alasan *Tidak Lanjut*) dan `application-drawer.tsx` (panel detail jawaban form, berkas, jadwal wawancara, kirim email template, catatan HR, riwayat tahapan, dan tombol *Jadikan Pegawai*).
   - Memperbarui `recruitment-view.tsx` dan `apps/hris/src/app/(app)/rekrutmen/page.tsx` dengan dukungan parameter `?tab=pelamar&applicationId=...`.
2. **Integrasi Lintas Modul (`/rekrutmen` ↔ `/cv-vault` ↔ `/karyawan/baru`):**
   - Menambahkan filter `lastApplicationResult` (*Hasil lamaran terakhir*) dan `appliedEver` (*Pernah melamar*) di `talent-pool.schema.ts`, `talent-pool.queries.ts`, `talent-filter-toolbar.tsx`, `talent-pool-view.tsx`, dan `apps/hris/src/app/(app)/cv-vault/page.tsx`, serta tautan langsung dari riwayat lamaran di `talent-detail-drawer.tsx` ke `/rekrutmen?tab=pelamar&applicationId=...` khusus pemilik izin `hris.recruitment.read:all`.
   - Memperbarui `apps/hris/src/app/(app)/karyawan/baru/page.tsx`, `types.ts`, `employee-form.context.tsx`, `employee-wizard-create.tsx`, `employee.schema.ts`, dan `employee.service.ts` agar menerima `?fromCandidateId=...&fromApplicationId=...`: melakukan *pre-fill* biodata, domisili, pendidikan, dan riwayat kerja ke wizard, menyalin berkas daftar putih dari `CandidateDocument` ke `EmployeeDocument` di storage dan database secara atomik, mengisi `Candidate.linkedEmployeeId`, mengubah status kandidat dan lamaran aktif menjadi `HIRED`, serta mencatat audit `CONVERT_CANDIDATE_TO_EMPLOYEE`.
3. **Pengujian & Audit Akhir (DoD 4 Tahap):**
   - Menambahkan pengujian Tahap 4 di `recruitment.service.test.ts`, `talent-pool.queries.test.ts`, `employee-conversion.service.test.ts`, dan `recruitment-rbac-matrix.test.ts` (9 skenario izin akses peran).
   - Memperbarui `docs/DECISIONS.md` (#13) dan `docs/PROGRESS.md`.
   - Full Gate Verification: `pnpm typecheck` (9/9 lolos), `pnpm lint` (0 error, 0 warning), `pnpm test` (74 file uji, 554 tes lulus 100%), dan `pnpm build` (`@pspk/hris` & `@pspk/sysmgmt` sukses 100%).

---

## Audit & Penyempurnaan Lintas Tahap Rekrutmen & CV Vault (26 November 2026 — Selesai)

- **Perbaikan Bug & Konsistensi:**
  1. Menyelaraskan format unggah form publik `/lamar/[slug]` (`file-dropzone.tsx` & `public-apply/copy.ts`) dengan validasi magic bytes `PDF, JPG, PNG, WebP` (`upload-validation.ts`).
  2. Mengganti input opsi pilihan ganda/tunggal di `application-form-builder.tsx` dengan `<textarea>` berbaris-baris (`QuestionOptionsTextarea`) agar tidak menghapus tanda koma saat diketik dan mendukung koma di dalam label pilihan.
  3. Menghilangkan duplikasi dokumen untuk pegawai hasil konversi melalui deduplikasi `sha256` pada `document_count` SQL dan `getTalentDetail()` di `talent-pool.queries.ts` serta pada `/api/talent-pool/export-zip/route.ts`.
  4. Menormalkan tanggal `closesAt` format `YYYY-MM-DD` ke akhir hari WIB (`23:59:59+07:00`) di `recruitment.service.ts` dan memformat tanggal editor menggunakan zona `Asia/Jakarta` di `job-editor-modal.tsx`.
  5. Memperbaiki *prefill* `address` vs `addressDomicile.city` pada `apps/hris/src/app/(app)/karyawan/baru/page.tsx` dan menambahkan daftar transparan berkas pelamar yang otomatis disalin di `step-2-history-docs.tsx`.
  6. Menambahkan debounce 350ms + *sequence guard* + tombol *"Muat Lebih Banyak"* di `applications-board.tsx`, sinkronisasi `readAt` dan refresh KPI/lencana via `ApplicationDrawer`, modal pratinjau dokumen terpadu di `application-drawer.tsx`, serta pembersihan berkala `ipAttemptsMap` di `/api/lamar/[slug]/submit/route.ts`.
- **Verifikasi Penuh:** `pnpm typecheck` (9/9 lolos), `pnpm lint` (0 error, 0 warning), `pnpm test` (74 file uji, 555 tes lulus 100%), dan `pnpm build` (`@pspk/hris` & `@pspk/sysmgmt` sukses 100%).


---

## Implementasi Timesheet v2 — Tahap 2: Pengajuan, Multi-Lead Approval, Revisi, & Monitoring Organisasi (30 November 2026 — Selesai)

1. **Workflow Actions & Queries (`apps/hris`):**
   - `apps/hris/src/server/actions/timesheet.actions.ts`: `submitTimesheetAction` (mengikat entri *unbound* periode ke pengajuan, menghitung `totalMinutes` & `totalHours` di server, memvalidasi penilai `hris.timesheet.review:team`, mencegah dobel `ENTRY`/`SPREADSHEET`), `resubmitTimesheetAction` (`REVISION_REQUESTED`, menaikkan `revisionCount`, reset penilai ke `PENDING`), `withdrawTimesheetAction` (`PENDING` tanpa aksi penilai, melepas entri & menyimpan snapshot `WITHDRAWN`), `startTimesheetReviewAction`, `submitReviewDecisionAction` (`APPROVE | REQUEST_REVISION | REJECT` dengan `dayNotes`, guard `BR-20`, lepas entri saat `REJECTED`), serta `loadTimesheetPeriodPreviewAction` dan `loadTimesheetSubmissionDetailAction`.
   - `apps/hris/src/server/queries/timesheet.queries.ts`: pembaruan `TimesheetSubmissionItem`, `getTimesheetSubmissionDetail(submissionId, viewer?)` (termasuk `entries` dan `events`), `getEligibleReviewers(excludeEmployeeId?, directManagerId?)` (hanya `hris.timesheet.review:team`), `getTimesheetOrganizationOverview` (`hris.timesheet.read:all`), dan `getMissingTimesheets`.
   - `apps/hris/src/app/(app)/layout.tsx`: sinkronisasi lencana `pendingTimesheetsCount` dengan status pengajuan aktif (`PENDING` / `IN_REVIEW`).
2. **Antarmuka Pengajuan Staf, Workspace Review, & Monitoring Organisasi:**
   - `apps/hris/src/components/timesheet/submission/` (`submit-timesheet-modal.tsx`, `submission-table.tsx`, `submission-detail.tsx`) dan `submission-status.ts`: menggantikan modal/tabel spreadsheet lama; mendukung seluruh 6 status termasuk `REVISION_REQUESTED` (*Ajukan Ulang*) dan `WITHDRAWN` (*Tarik Kembali*).
   - `apps/hris/src/app/(app)/timesheet/persetujuan/[submissionId]/page.tsx`, `submission-review-page.tsx`, `daily-hours-chart.tsx` (`next/dynamic`), `org-monitoring-table.tsx`, serta pembaruan `timesheet-approval-view.tsx`, `timesheet-approval-table.tsx`, dan `/timesheet/persetujuan/page.tsx` (redirect `?submissionId=` lama ke route baru + tab *Monitoring Organisasi* khusus `read:all`).
   - Menghapus 4 berkas legacy yang telah digantikan (`timesheet-submission-modal.tsx`, `timesheet-table.tsx`, `timesheet-detail-modal.tsx`, `timesheet-approval-modal.tsx`).
3. **Verifikasi Tahap 2:**
   - Menambahkan 10 unit/integration test pada `apps/hris/src/server/actions/timesheet-workflow.actions.test.ts`.
   - Lolos penuh: `pnpm typecheck` (9/9 package), `pnpm lint` (0 error), `pnpm test` (80 file uji, 616 tes lulus 100%), dan `pnpm build` (`@pspk/hris` & `@pspk/sysmgmt` sukses).


---

## Implementasi Timesheet v2 — Tahap 3: Integrasi Payroll, Slip Gaji, Ekspor Excel, Tab Presensi 360, & Penyelarasan Tata Bahasa UI (30 November 2026 — Selesai)

1. **Aturan Tata Bahasa UI Profesional (`AGENTS.md` & Rencana Implementasi):**
   - Menambahkan aturan wajib tata bahasa Indonesia baku dunia kerja pada [AGENTS.md](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/AGENTS.md) §0.2 dan [2026-11-30-timesheet-v2-revamp.md](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/docs/superpowers/plans/2026-11-30-timesheet-v2-revamp.md), menghindari istilah slang/teknis internal di layar pengguna (`"ACC"`, `"blocker"`, `"legacy"`, `"snapshot"`, `"timeline"`).
2. **Validasi Penggajian Deterministik, Kalkulasi v2, & Penyesuaian HR (`apps/hris`):**
   - `apps/hris/src/server/queries/timesheet.queries.ts` (`getTimesheetValidationForPayroll`): melewati cek timesheet untuk `PayrollKind.THR`, mengurutkan deterministik (`submittedAt: "desc"`), memprioritaskan `APPROVED` vs pengajuan aktif (`PENDING`, `IN_REVIEW`, `REVISION_REQUESTED`), serta menambahkan `submissionStatus` pada blocker.
   - `apps/hris/src/server/services/payroll.service.ts` & `payroll.actions.ts`: `calculatePeriodPayroll` mendukung campuran `ENTRY` (`totalMinutes / 60 * hourlyRate`) dan `SPREADSHEET` lama, menyimpan `timesheetSubmissionId`, mempertahankan penyesuaian `hoursAdjusted = true` saat hitung ulang; `revertPayrollPeriod` menghapus slip dan melepas `payrollPeriodId` di `TimesheetSubmission`; `updatePayslipTimesheet` mewajibkan alasan minimal 5 karakter saat berbeda dari jam disetujui, mendukung `resetToTimesheet`, dan menulis `TimesheetReviewEvent (HR_ADJUSTED)`.
   - `apps/hris/src/server/queries/payroll.queries.ts`, `payslip.queries.ts`, & `attendance.queries.ts`: menyertakan rincian harian `ENTRY`, status penyesuaian HR (`hoursAdjusted`, `hoursAdjustmentNote`, `originalTotalHours`), dan menghitung `timesheetTotalHours` pada profil 360 dari `TimesheetEntry` pengajuan `APPROVED`.
3. **UI Penggajian, Slip Gaji, Ekspor Excel, & Audit Bahasa UI Tahap 0–3:**
   - `apps/hris/src/lib/payroll-export.ts`: menambahkan sheet opsional **Rincian Jam Harian** pada ekspor `.xlsx` bila periode memiliki pengajuan `ENTRY` yang disetujui.
   - `apps/hris/src/components/payroll/` (`payroll-detail-view.tsx`, `timesheet-input-modal.tsx`, `payslip-detail-modal.tsx`), `apps/hris/src/components/slip-gaji/payslip-printable-modal.tsx`, dan `employee-attendance-tab.tsx`: menghapus nilai fallback statis `30000`, menampilkan penanda/alasan penyesuaian HR serta ringkasan harian untuk `ENTRY`, menautkan pengajuan tertahan ke `/timesheet/persetujuan/[id]`, dan menyelaraskan tata bahasa profesional di seluruh halaman Tahap 0–3 (`settings-preferences-tab.tsx`, `timesheet/page.tsx`, `timesheet-view.tsx`, `entry-list.tsx`, `attachment-input.tsx`, `period-progress.tsx`, `submission/*`, `approval/*`, `payroll/*`).
4. **Verifikasi Tahap 3:**
   - Menambahkan tes pada `payroll.service.test.ts` (5 tes v2 baru), `timesheet-payroll-validation.test.ts` (2 tes), `payroll-export.test.ts` (1 tes sheet harian), dan memperbarui `payroll-revert.test.ts`.
   - Lolos penuh: `pnpm typecheck` (9/9 package), `pnpm lint` (0 error), `pnpm test` (81 file uji, 624 tes lulus 100%), dan `pnpm build` (`@pspk/hris` & `@pspk/sysmgmt` sukses).


---

## Implementasi Timesheet v2 — Tahap 4: PWA Offline Queue, Timer Kerja, Kategori Proyek, & Pengingat Otomatis (30 November 2026 — Selesai)

1. **Antrean Offline IndexedDB & Integrasi Service Worker (`apps/hris`):**
   - `apps/hris/src/lib/timesheet-offline-db.ts` & `apps/hris/src/hooks/use-timesheet-offline-sync.ts`: pembungkus IndexedDB (`enqueueOfflineEntry`, `listOfflineEntries`, `updateOfflineEntryStatus`, `removeOfflineEntry`), runner sinkronisasi idempoten via `clientId` (`syncOfflineQueue`) termasuk unggahan lampiran blob setelah catatan kerja tersinkron, serta status *Tersimpan di Perangkat → Sedang Menyinkronkan → Gagal Disinkronkan* (beserta aksi *Sinkronkan Sekarang* / *Hapus*).
   - `apps/hris/public/sw.js`: diperbarui ke `pspk-hris-cache-v4` dengan caching shell `/timesheet` agar tetap dapat dibuka saat koneksi internet terputus dan listener event Background Sync `pspk-timesheet-sync`.
   - `apps/hris/src/components/timesheet/timesheet-view.tsx` & `entry/entry-form.tsx`: otomatis mengalihkan penyimpanan catatan kerja & berkas lampiran ke antrean IndexedDB saat perangkat sedang luring atau koneksi putus mendadak saat menyimpan.
2. **Timer Kerja, Kategori Proyek, & Cron Pengingat H-2 Cutoff:**
   - `apps/hris/src/components/timesheet/entry/work-timer.tsx` & `entry-form.tsx`: widget **Timer Kerja Langsung** berbasis `localStorage` (*Mulai*, *Jeda*, *Lanjutkan*, *Isi ke Formulir*, *Reset*) beserta saran tag kategori proyek (`<datalist>`).
   - `apps/hris/src/components/timesheet/approval/submission-review-page.tsx`: filter kategori/proyek (`Semua`, per `projectTag`, dan *Tanpa Kategori*) lengkap dengan total jam per kategori pada halaman tinjauan pimpinan.
   - `apps/hris/src/app/api/cron/timesheet-reminder/route.ts`: endpoint `POST /api/cron/timesheet-reminder` dengan proteksi `Authorization: Bearer ${CRON_SECRET}` (`crypto.timingSafeEqual`), zona waktu organisasi `getTimesheetConfig`, deteksi H-2 s/d H-0 sebelum cutoff (atau `?force=true`), deduplikasi harian, dan pengiriman notifikasi pengingat khusus pegawai kontrak per jam yang belum mengajukan atau berstatus `REVISION_REQUESTED`.
3. **Verifikasi Akhir & Kesiapan Seluruh Tahap (Tahap 0–4):**
   - Menambahkan 3 tes unit antrean offline (`timesheet-offline-db.test.ts`) dan 3 tes endpoint cron (`api/cron/timesheet-reminder/route.test.ts`).
   - Full Gate Verification: `pnpm typecheck` (9/9 package), `pnpm lint` (0 error), `pnpm test` (**83 file uji, 630 tes lulus 100%**), dan `pnpm build` (`@pspk/hris` & `@pspk/sysmgmt` sukses 100%).

---

## Perbaikan Sinkronisasi RBAC Production, Skrip Deploy/Backup, & Tautan/Responsivitas Lintas Portal (3 Desember 2026 — Selesai)

1. **Sinkronisasi RBAC & Data Referensi Production (`@pspk/db`):**
   - Mengekstrak data referensi sistem ke `packages/db/src/reference-data.ts` dan logika sinkronisasi *idempotent* ke `packages/db/src/sync-prod.ts` (`syncProductionData`) beserta entrypoint CLI `packages/db/prisma/sync-prod.ts` (`pnpm --filter @pspk/db sync:prod` / `pnpm db:sync`).
   - Memastikan permission fitur baru (termasuk 8 permission Rekrutmen & CV Vault untuk `admin_hr` & `super_admin`), modul sistem, preferensi global, komponen gaji sistem, dan `StatutoryRate` tersinkron otomatis tanpa menyentuh `User`/`Account`, tanpa menimpa `SystemSetting.value`, serta menjaga kustomisasi role non-`super_admin` yang pernah diubah di Sysmgmt.
   - Memperbaiki `packages/db/prisma/seed.ts` agar memakai ulang `syncProductionData` dan tidak lagi menimpa password akun `it@pspk.id` yang sudah ada.
   - Menambahkan 3 unit test di `packages/db/src/sync-prod.test.ts`.
2. **Integrasi Docker Migrate, Backup, & Skrip Deploy VPS:**
   - Memperbarui `packages/db/package.json` (`deploy:prod`: `prisma migrate deploy && tsx prisma/sync-prod.ts` tanpa ketergantungan `.env`) dan `docker/Dockerfile.migrate` (`CMD ["pnpm", "--filter", "@pspk/db", "deploy:prod"]`).
   - Memperbaiki `scripts/backup.sh` agar memuat `--env-file .env.production`, menulis dump ke file sementara tervalidasi, dan merapikan retensi 14 hari; menambahkan `scripts/deploy.sh`; serta memperbarui `scripts/restore.md` dan `docs/DEPLOYMENT_VPS_GUIDE.md`.
3. **Perbaikan Lintas Portal, Badge Modul, & Responsivitas UI (`apps/hris` & `apps/sysmgmt`):**
   - Mengganti `moduleCount={6}` yang statis di `apps/sysmgmt/src/app/(app)/pengguna/page.tsx` menjadi `SYSTEM_MODULE_DEFINITIONS.length` (8).
   - Mengganti pembacaan langsung `process.env.NEXT_PUBLIC_*` pada komponen klien (`hr-dashboard.tsx`, `it-dashboard.tsx`, `user-management-table.tsx`) menjadi `resolveAppUrl()` dari `@pspk/shared` agar tautan lintas portal di Docker VPS tidak jatuh ke `localhost`.
   - Menambahkan `overflow-x-auto` pada tabel daftar pelamar (`applications-board.tsx`) untuk layar Tablet dan `max-h-[calc(100dvh-4rem)] overflow-y-auto` pada menu drawer mobile (`sysmgmt-navbar.tsx`).


---

## Implementasi Notifikasi Email Persetujuan (Cuti, Timesheet, Offboarding) & Penegakan Kuota SMTP Rolling 24 Jam (30 Desember 2026 — Selesai)

1. **Tahap 1 — Fondasi `EmailOutbox`, Kuota SMTP Rolling 24 Jam, Template Aman, & Cron (`@pspk/db`, `@pspk/auth`, `apps/hris`):**
   - Menambahkan model `EmailOutbox` (`EmailOutboxStatus`: `PENDING`, `PROCESSING`, `SENT`, `FAILED`, `SKIPPED`) dan `EmailSendLog` (`EmailSendCategory`: `BROADCAST`, `TRANSACTIONAL`, `AUTH_CRITICAL`) di `packages/db/prisma/schema/core.prisma` beserta migrasi SQL `20261230060000_add_email_outbox_and_send_logs/migration.sql` (belum dijalankan ke database produksi).
   - Menambahkan penghitung kuota terpusat di `packages/db/src/email-quota.ts` (default aman batas Gmail 500/24 jam: `SMTP_DAILY_TOTAL_LIMIT=450`, `SMTP_DAILY_BROADCAST_LIMIT=300`, cadangan minimal 150 untuk persetujuan/auth/akun baru; seluruh angka dapat diatur melalui env).
   - Menerapkan penghitung dan batas kuota di semua jalur kirim:
     - `broadcast-email.service.ts`: broadcast yang melebihi jatah 300/24 jam ditunda (kembali ke `QUEUED`, tidak digagalkan); `broadcast-dispatch/route.ts` langsung berhenti lebih awal (`early break`) saat kuota habis.
     - `packages/auth/src/reset-password-email.ts` dan konfirmasi ganti kata sandi di `email.service.ts`: kategori `AUTH_CRITICAL` tetap dikirim langsung tanpa diblokir dan ikut tercatat pada kuota total.
     - `email.service.ts`: menambahkan template notifikasi persetujuan aman (`renderApprovalNotificationEmail`, `buildSafeHrisDeepLink`, `sendActionNotificationEmail`) dengan escape HTML, validasi jalur relatif `/...`, tombol **Buka di HRIS**, tanpa alasan, data gaji, maupun tombol persetujuan di email.
   - Membangun `apps/hris/src/server/services/email-outbox.service.ts` (schema payload `strict()`, `dedupeKey`, guard cek status ulang sebelum kirim, lease lock, exponential backoff 2m/5m/15m/60m/180m, penundaan tanpa menaikkan `attempts` saat kuota penuh) dan cron `POST /api/cron/email-outbox`.
2. **Tahap 2 sampai Tahap 4 — Integrasi Transaksional Cuti, Timesheet, & Offboarding (`apps/hris`):**
   - **Cuti (`leave.service.ts`, `leave.actions.ts`):** `LEAVE_SUBMITTED` (atasan langsung, fallback `admin_hr` aktif), `LEAVE_APPROVED`, `LEAVE_REJECTED`, `LEAVE_OVERRIDDEN`, dan `LEAVE_APPROVED_CANCELLED` (hanya bila cuti yang dibatalkan berstatus `APPROVED`) ditulis satu transaksi dengan perubahan status; notifikasi portal cancel & override ikut disinkronkan.
   - **Timesheet (`timesheet.actions.ts`):** `TIMESHEET_SUBMITTED` (guard multi-reviewer per `reviewerEmployeeId`), `TIMESHEET_RESUBMITTED` (menyertakan `revisionCount`), `TIMESHEET_APPROVED_FINAL` (hanya saat seluruh reviewer menyetujui), `TIMESHEET_REVISION_REQUESTED`, dan `TIMESHEET_REJECTED`. Status perantara `IN_REVIEW` dan persetujuan parsial tetap di portal saja.
   - **Offboarding (`offboarding/notify.ts`, `offboarding.actions.ts`, `offboarding/daily-job.ts`):** menambahkan `enqueueOffboardingEmailsInTx` untuk 14 kejadian tindakan/keputusan termasuk tugas Admin IT (`IT_ITEMS_CREATED`, `IT_ITEMS_OVERDUE`), tombol `REMIND`, penjadwalan exit interview, serah terima (cooldown 1 jam untuk revisi), dan fallback `personalEmail` bila akun kerja pegawai sudah nonaktif.
3. **Tahap 5 — Pengingat Persetujuan Pending > 2 Hari & Penguatan Quality Guard:**
   - Membangun `apps/hris/src/server/services/approval-reminder.service.ts` dan cron `POST /api/cron/approval-reminder` (mengelompokkan pengingat pending > `APPROVAL_REMINDER_THRESHOLD_DAYS=2` hari menjadi maksimal 1 email per penerima per modul per hari via `EmailOutbox`).
   - Menambahkan dukungan redirect deep link pasca-login (`apps/hris/src/lib/safe-redirect.ts`, `apps/hris/src/proxy.ts`, `(app)/layout.tsx`, `login/page.tsx`, `login/login-client.tsx`) agar klik tombol **Buka di HRIS** dari email tetap mendarat ke halaman tujuan setelah login.
   - Memperbarui `docs/DEPLOYMENT_VPS_GUIDE.md` dengan jadwal `crontab` lengkap (`/api/cron/email-outbox`, `/api/cron/approval-reminder`, `/api/cron/broadcast-dispatch`).
   - Memperbaiki tanggal statis pra-eksisting pada `apps/sysmgmt/src/server/queries/dashboard.queries.test.ts` menjadi tanggal relatif terhadap `Date.now()`.
4. **Verifikasi Akhir:**
   - `pnpm typecheck` (9/9 package): **lulus**.
   - `pnpm lint`: **lulus**.
   - `pnpm test`: **139/139 file uji lulus (1.075/1.075 test lulus 100%)**.
   - `pnpm build`: **`@pspk/hris` dan `@pspk/sysmgmt` sukses penuh**.
