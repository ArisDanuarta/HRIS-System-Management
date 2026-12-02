# Analisis Pra-Implementasi Rombakan Slip Gaji HRIS PSPK (Fase 0)

> **Tanggal:** 2 Desember 2026  
> **Acuan:** [`docs/PAYSLIP_REDESIGN_SPEC.md`](PAYSLIP_REDESIGN_SPEC.md) & [`docs/Acuan Payslip.pdf`](Acuan%20Payslip.pdf)  
> **Status:** Selesai — **menunggu konfirmasi konflik/keputusan** sebelum memulai Fase 1. Tidak ada kode atau skema database yang diubah pada fase ini.

---

## 1. Inventaris Skills di `.agents/skills`

Dari penelusuran folder `.agents/skills/`, skill berikut relevan dan digunakan sebagai acuan:

| Skill | Status Pakai | Ruang Lingkup Penggunaan |
| --- | --- | --- |
| `bahasa-skills` (`bahasa-inti` + `bahasa-website`) | **Dipakai** | Standar Bahasa Indonesia profesional & anti-slop untuk seluruh label slip, microcopy, pesan validasi, dan catatan kaki (ragam resmi/konsultatif, sapaan konsisten, tanpa istilah teknis/campuran). |
| `ui-ux-pro-max` | **Dipakai** | Arah tata letak dokumen formal, keterbacaan tabel keuangan (`tabular-nums`), kontras cetak hitam-putih, dan responsivitas desktop vs mobile. |
| `ui-styling` & `design-system` | **Dipakai** | Konsistensi token brand PSPK (`#102e50`, `#f2af3e`, `#a8281c`), komponen berbasis Tailwind + Radix/shadcn, dan hierarki spasi. |
| `test-driven-development` & `verification-before-completion` | **Dipakai** | Acuan penulisan unit test (Fase 2), snapshot test (Fase 3), dan verifikasi `lint`, `typecheck`, `test`, `build` sebelum menutup tiap fase. |
| `ponytail` / `ponytail-review` | **Dipakai** | Menjaga perubahan tetap minimal, satu sumber kebenaran, tanpa duplikasi logika kalkulasi atau komponen dokumen. |

---

## 2. Aset, Fondasi Desain, & Utilitas yang Sudah Ada

### 2.1 Aset Logo, Gambar, Stempel, dan Tanda Tangan
- **Aset statis di `apps/hris/public/images/`:** `logo_pspk_horizontal.png`, `logo_pspk_horizontal.jpg`, `logo_pspk_vertikal.jpg`, `logo_pspk_circle.jpg`, `icon_pspk.jpg`, serta `favicon.png`.
- **Komponen vektor logo di `packages/ui/src/pspk-logo/`:** `pspk-logo.tsx`, `pspk-wordmark.tsx`, `pspk-lockup.tsx`.
- **Aset dinamis lembaga (`PayrollSetting`):** Disimpan sebagai storage key (`logoKey`, `headerBannerKey`, `signatureKey`, `stampKey`) dan di-resolve di [`payroll-settings.queries.ts`](../apps/hris/src/server/queries/payroll-settings.queries.ts#L121-L126) menjadi `/api/documents/${key}`.
- **Catatan pengguna:** Untuk desain baru slip gaji, aset logo yang sudah ada tetap digunakan (tidak perlu membuat aset logo baru).

### 2.2 Font & Token Brand
- **Font yang dimuat di [`layout.tsx`](../apps/hris/src/app/layout.tsx#L6-L17):**
  - `Lora` (`--font-lora`, bobot 400–700) diterapkan ke `h1–h6` di `globals.css`.
  - `Rubik` (`--font-rubik`) diterapkan ke `body` sebagai `font-sans`.
- **Token Brand di [`brand.css`](../packages/ui/src/brand.css) & [`globals.css`](../apps/hris/src/app/globals.css#L6-L47):**
  - Navy: `#102e50` (`--color-navy` / `--navy`)
  - Gold: `#f2af3e` (`--color-gold` / `--gold`)
  - Maroon: `#a8281c` (`--color-maroon` / `--maroon`)
  - Surface/Page: `#ffffff` / `#f5f7fa`, Text: `#1b2430` / `#5b6675`, Border: `#e1e6ed`.

### 2.3 Utilitas `@pspk/shared`, RBAC, dan Audit
- **[`formatters.ts`](../packages/shared/src/formatters.ts):**
  - `formatRupiah`: aman terhadap `null`/`undefined`/`""`/`NaN` (mengembalikan `"Rp 0"`), tanpa desimal (`maximumFractionDigits: 0`).
  - `formatDate`: aman terhadap `null`/`undefined`/invalid date (mengembalikan `"-"`), memakai `APP_TIMEZONE` (`Asia/Jakarta`).
  - `angkaTerbilang`: aman terhadap `null`/`undefined`/`0` (mengembalikan `"Nol Rupiah"`), membulatkan ke bawah dengan `Math.floor(Math.abs(Number(amount)))`.
- **RBAC & Audit:** Menggunakan `assertCan(ctx, "hris.payslip.read:own", ...)` di `payslip.queries.ts` / `payslip.actions.ts` dan `writeAudit(...)` dari `@pspk/db` untuk mutasi.

### 2.4 Kesiapan PDF Server (Relevan Fase 6 / Bagian 7.2)
- Di `package.json` root dan [`apps/hris/package.json`](../apps/hris/package.json), **tidak terpasang** `puppeteer`, `playwright`, maupun `@react-pdf/renderer`. (Tersedia `pdfkit` untuk kebutuhan lain, namun bukan HTML-to-PDF).
- **Kesimpulan:** Tahap 1 (**route cetak `/slip-gaji/[id]/cetak` dengan `window.print()` + `@page A4`**) adalah pendekatan paling realistis dan ringan untuk VPS/Docker saat ini. Evaluasi Chromium di server tidak diperlukan kecuali ada kebutuhan unduh PDF otomatis di background nanti.

---

## 3. Jawaban Atas 6 Pertanyaan Wajib Analisis (Bagian 1.4)

### 3.1 Apakah di database sudah ada slip berstatus `PUBLISHED`/`LOCKED` dengan data asli?
**Ya, sudah ada.** Hasil pemeriksaan database lokal per 2 Desember 2026:
- **Periode Payroll:**
  - `2026-11` (`REGULAR`): `DRAFT`
  - `2026-10` (`REGULAR`): `LOCKED`
  - `2026-09` (`REGULAR`): `PUBLISHED`
- **Jumlah `Payslip`:**
  - `LOCKED`: **10 slip**
  - `PUBLISHED`: **19 slip**
- **Implikasi:** Slip berstatus `PUBLISHED`/`LOCKED` **wajib tidak dihitung ulang atau diubah angkanya**. Renderer fallback (legacy) untuk slip lama tanpa `snapshot` dan tanpa baris premi Yayasan **wajib dibuat** di Fase 3.

### 3.2 Kode komponen apa yang ada di master saat ini, dan bagaimana BPJS karyawan dimodelkan?
Hasil pemeriksaan tabel `salary_components` di database saat ini:

| Kode di DB | Nama | `type` | `calcType` | `defaultValue` | `isActive` |
| --- | --- | --- | --- | --- | --- |
| `BASE_SALARY` | Gaji Pokok | `EARNING` | `FIXED` | `0` | `false` |
| `ALLOWANCE_POSITION` | Tunjangan Jabatan & Keahlian | `EARNING` | `FIXED` | `0` | `true` |
| `ALLOWANCE_COMMUNICATION` | Tunjangan Komunikasi & Internet | `EARNING` | `FIXED` | `0` | `true` |
| `ALLOWANCE_TRANSPORT` | Tunjangan Transportasi & Mobilitas | `EARNING` | `FIXED` | `0` | `true` |
| `ALLOWANCE_OTHER` | Tunjangan Fungsional & Khusus Lainnya | `EARNING` | `FIXED` | `0` | `true` |
| `DED_BPJS_KES` | Iuran BPJS Kesehatan (1% Pegawai) | `DEDUCTION` | `PERCENT_OF_BASE` | `1` | `true` |
| `DED_BPJS_TK` | Iuran BPJS Ketenagakerjaan / JHT (2% Pegawai) | `DEDUCTION` | `PERCENT_OF_BASE` | `2` | `true` |
| `DED_PPH21` | PPh Pasal 21 (Pajak Penghasilan) | `DEDUCTION` | `FIXED` | `0` | `false` |

**Cara pemodelan BPJS saat ini:**
- BPJS porsi karyawan (`DED_BPJS_KES` 1% dan `DED_BPJS_TK`/JHT 2%) dimodelkan sebagai `SalaryComponent` dengan `calcType = PERCENT_OF_BASE` tanpa `wageCap` (batas upah Rp 12 juta untuk Kesehatan tidak diterapkan di sana!) dan **belum ada** komponen `EE_JP` (JP 1% karyawan).
- BPJS porsi lembaga (`Kes 4%`, `JKK 0,24%`, `JKM 0,30%`) saat ini di-hardcode di `calculateCompanyTaxableBenefit()` di `pph21-calculator.ts`, dan **tidak** dibuatkan baris `PayslipLine`.

### 3.3 Apakah sudah ada UI untuk membuat komponen gaji & mengisi nominal per pegawai?
- **Master Komponen Gaji (Sudah ada sebagian):** [`SalaryComponentsTable`](../apps/hris/src/components/payroll/salary-components-table.tsx) dan [`SalaryComponentModal`](../apps/hris/src/components/payroll/salary-component-modal.tsx) sudah terpasang di [`TataKelolaView`](../apps/hris/src/components/tata-kelola/tata-kelola-view.tsx#L513). Saat ini baru mendukung `code`, `name`, `type`, `calcType`, `defaultValue`, `isActive` (dan menyembunyikan `BASE_SALARY` serta `POT_PPH21`). **Yang kurang:** metadata `category`, `taxTreatment`, `inBpjsBase`, `isPinned`, `slotCode`, `sortOrder`, `isSystem`.
- **Nominal per Pegawai (Masih hardcode 4 field):** Di [`employee-form.context.tsx#L303-L310`](../apps/hris/src/components/karyawan/form/employee-form.context.tsx#L303-L310) dan [`employee.service.ts#L468-L473`](../apps/hris/src/server/services/employee.service.ts#L468-L473), form pegawai hanya membaca & menyinkronkan 4 kode secara statis (`ALLOWANCE_POSITION`, `ALLOWANCE_TRANSPORT`, `ALLOWANCE_COMMUNICATION`, `ALLOWANCE_OTHER`). **Yang kurang:** input dinamis untuk komponen baru (termasuk `Tunjangan Harian`, potongan manual, rentang `effectiveFrom`/`effectiveTo`, dan jenis nilai nominal/persen).
- **Master Grade:** Belum ada sama sekali di skema maupun UI.
- **Master Jenis Kepegawaian:** Model `EmploymentTypeMaster` dan service CRUD-nya sudah ada; perlu tambahan kolom & toggle `appliesBpjs`.

### 3.4 Apakah ada penyesuaian satu kali per periode (bonus, kasbon, koreksi)?
**Belum ada.** Saat ini hanya ada `EmployeeSalaryComponent` dengan `effectiveFrom` dan `effectiveTo` (yang bahkan belum difilter oleh `calculatePeriodPayroll`).

### 3.5 Di mana saja `PayslipLine.label` atau nama komponen dicocokkan dengan teks?
Ditemukan **11 lokasi** di [`payroll.service.ts`](../apps/hris/src/server/services/payroll.service.ts) (baik di `calculatePeriodPayroll` maupun `updatePayslipTimesheet`):
- Baris `90`, `305`, `980`: `comp.name.toLowerCase().includes("gaji pokok")`
- Baris `314–315`, `988–989`: `comp.name.toLowerCase().includes("pph 21") || includes("pph21")`
- Baris `408–409`, `1059–1060`: `l.label.toLowerCase().includes("pph 21") || includes("pph21")`
- Baris `419–421`, `431–433`, `1069–1071`, `1081–1083`: `l.label.toLowerCase().includes("jht") || includes("jp") || includes("pensiun")`

Semua pencocokan di atas wajib diganti ke pencocokan berbasis `code` (`PayslipLine.code` / `SalaryComponent.code`), dengan fallback teks terisolasi khusus untuk slip legacy tanpa `code`.

### 3.6 Tempat lain yang membaca `grossAmount` dan terdampak perubahan definisi
Ditemukan di luar halaman slip gaji pegawai:
1. [`payroll.queries.ts`](../apps/hris/src/server/queries/payroll.queries.ts#L62) (`totalGross` di daftar periode, ringkasan detail periode, dan daftar slip periode admin).
2. [`payroll-export.ts`](../apps/hris/src/lib/payroll-export.ts#L629) (`grandGross` dan rekap per departemen di ekspor Excel payroll).
3. [`payroll.actions.ts#L814`](../apps/hris/src/server/actions/payroll.actions.ts#L814) (pesan toast saat update timesheet menyebut `grossAmount` sebagai "Total upah jam kerja terhitung").

---

## 4. Temuan Konflik / Hal yang Perlu Dikonfirmasi Sebelum Fase 1

Berikut **4 poin penting** yang bertentangan atau perlu diputuskan agar tidak salah arah di Fase 1–5:

1. **Konflik Penamaan Kode Komponen (`ALLOWANCE_*` vs `ALW_*`, `DED_BPJS_*` vs `EE_*`):**
   - Di database & `employee-form.context.tsx` sudah terlanjur dipakai kode `ALLOWANCE_POSITION`, `ALLOWANCE_COMMUNICATION`, `ALLOWANCE_TRANSPORT`, `ALLOWANCE_OTHER`, `DED_BPJS_KES`, `DED_BPJS_TK`, `DED_PPH21`.
   - **Rekomendasi:** Jangan membuat kode ganda (`ALW_POSITION` baru di samping `ALLOWANCE_POSITION`). Gunakan kolom `slotCode` pada `SalaryComponent` untuk memetakan kode existing ke slot tetap PMO (`ALLOWANCE_POSITION` → `slotCode: "ALW_POSITION"`, `ALLOWANCE_COMMUNICATION` → `"ALW_COMMUNICATION"`, `ALLOWANCE_OTHER` → `"ALW_OTHER"`, `DED_BPJS_TK` → `"EE_JHT"`, `DED_BPJS_KES` → `"EE_KES"`), dan hanya buat record baru untuk komponen yang memang belum ada (`ALW_DAILY`, `EE_JP`, `ER_JKK_EARN/DED`, dll.).

2. **Dampak `grossAmount` Baru di Rekap & Ekspor Excel (`payroll-export.ts`):**
   - Jika `grossAmount` kini mencakup 5 premi Yayasan, maka di daftar periode admin & file Excel ekspor, "Total Gross" akan lebih besar dari kas tunai yang dikeluarkan untuk pegawai.
   - **Keputusan yang dibutuhkan:** Apakah di rekap admin & Excel ekspor ingin menampilkan **`cashEarningsAmount` (Penghasilan Tunai)**, **`grossAmount` (Total Gross + Premi Yayasan)**, atau **keduanya**?

3. **Dua Jalur Kalkulasi di `payroll.service.ts`:**
   - Selain `calculatePeriodPayroll`, `updatePayslipTimesheet` juga menghitung ulang `Payslip` & `PayslipLine` untuk satu pegawai. Keduanya akan disatukan ke satu fungsi builder kalkulasi tunggal di Fase 2.

4. **Penyelarasan Gaya Visual `Acuan Payslip.pdf` vs `PAYSLIP_REDESIGN_SPEC.md`:**
   - `Acuan Payslip.pdf` memakai header tabel dan bar *Take Home Pay* berlatar blok gelap solid, sementara spesifikasi Bagian 6.5 menyarankan *tint navy muda + bingkai navy* agar hemat tinta.
   - **Rekomendasi desain:** Gunakan latar putih bersih dengan header tabel tint navy lembut (`#f0f4f8`) + teks navy `#102e50` + garis bawah navy 2px, serta bar *Take Home Pay* berbingkai navy dengan aksen garis emas `#f2af3e`—tetap mempertahankan struktur 2 tabel berdampingan + 2 baris `Jumlah`/`Terbilang` dari `Acuan Payslip.pdf`, namun lebih elegan dan optimal untuk cetak hitam-putih maupun berwarna. (Header memakai logo PSPK yang sudah ada dari `PayrollSetting` / `/images/`).

---

### Langkah Berikutnya
Mohon konfirmasi atas **poin 1, 2, dan 4** di atas. Jika disetujui, saya siap melanjutkan ke **Fase 1 (Perubahan Skema Prisma, Migrasi, & Seed)** sesuai [`PAYSLIP_REDESIGN_SPEC.md`](PAYSLIP_REDESIGN_SPEC.md).
