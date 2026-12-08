# Analisis & Rancangan Penyederhanaan Template Komponen Gaji Berbasis Grade

> **Status:** Dokumen Analisis & Rancangan (Diskusi — belum ada perubahan kode).  
> **Tanggal:** 8 Desember 2026  
> **Konteks:** Grade `P1 (Staff)`, `P2 (Sr Staff)`, `P3 (Lead)`, `P4 (Head)`, `P5 (Direktur)`.

---

## 1. Kondisi Saat Ini & Akar Masalah ("Kurang Rapi")

Secara teknis, database dan mesin hitung slip gaji (`payslip-calculator-core.ts`) sudah mendukung alur **Grade sebagai template** dan **Penyesuaian per Pegawai**. Namun dari sisi struktur pengelolaan UI dan alur kerja HR, saat ini masih terasa rumit dan berisiko membingungkan karena hal-hal berikut:

### 1.1 Pengaturan Tersebar di 4 Tempat Berbeda
| Lokasi UI | Apa yang Diatur | Masalah yang Muncul |
| --- | --- | --- |
| `/tata-kelola?tab=grade` (`GradeManagement`) | Daftar Grade + modal *"Tunjangan Bawaan Grade"* (`GradeAllowanceDefault`) | Untuk mengisi nominal P1–P5, HR harus membuka modal satu per satu per Grade dan menambah baris komponen berulang kali. Sulit membandingkan nominal P1 vs P2 vs P3 vs P4 vs P5 secara sekilas. |
| `/tata-kelola/payroll?tab=komponen` (`PayrollHubView`) | Katalog `SalaryComponent` (termasuk `defaultValue` global) + **Matriks Pegawai** (`SalaryMatrixPanel`) | Tidak ada **Matriks Template per Grade** di halaman ini. HR harus bolak-balik antara `/tata-kelola` dan `/tata-kelola/payroll`. |
| Form Tambah/Ubah Pegawai (`Step4Compensation`) | Gaji pokok, Grade, komponen *pinned*, dan komponen tambahan | Nilai bawaan Grade hanya tampil sebagai `placeholder` abu-abu saat input kosong, sehingga sekilas tampak seperti belum terisi, bukan terlihat jelas sebagai nominal aktif dari Grade. |
| Detail Pegawai (`/karyawan/[id]` → `EmployeeCompensationPanel`) | Ubah `gradeOverrideId` & `EmployeeSalaryComponent` | Menambah satu lagi titik edit di luar form utama, dengan tampilan berbeda dari `Step4Compensation`. |

### 1.2 Dua Sumber Template (`defaultValue` Global vs `GradeAllowanceDefault`)
Saat ini komponen memiliki `SalaryComponent.defaultValue` (global) **dan** `GradeAllowanceDefault` (per Grade):
- Jika HR mengisi `defaultValue = Rp 200.000` di Katalog Komponen, lalu hanya mengatur `P3` dan `P4` di `GradeAllowanceDefault`, maka `P1`, `P2`, `P5` diam-diam jatuh mengikuti `Rp 200.000` global.
- Jika suatu saat HR mengubah `defaultValue` global, Grade yang tidak punya baris eksplisit ikut berubah tanpa terlihat di layar Grade.

### 1.3 Variabel Sama, Nominal Berbeda per Grade
Kebutuhan PSPK sebenarnya sederhana: **seluruh Grade (`P1`–`P5`) menggunakan daftar variabel komponen gaji yang sama** (mis. Tunjangan Jabatan, Tunjangan Komunikasi, Tunjangan Harian, dst.), **hanya nominalnya yang berbeda per Grade**, dan **di level pegawai nominal tiap variabel bisa disesuaikan kembali bila ada kasus khusus**.

---

## 2. Rancangan Target: Model 3 Lapisan yang Rapi & Satu Sumber Kebenaran

Agar tidak ada tabrakan dan semuanya sinkron, pengelolaan disederhanakan menjadi **3 langkah berurutan yang jelas**:

```
┌─────────────────────────────────────────────────────────────────────────┐
│ 1. KATALOG VARIABEL GAJI (SalaryComponent)                              │
│    Mendefinisikan NAMA & ATURAN komponen (Pendapatan/Potongan,          │
│    Kena Pajak/Tidak, Masuk Dasar BPJS/Tidak, Cara Hitung).              │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 2. MATRIKS TEMPLATE GRADE (Komponen × P1..P5) — 1 Tabel Utama           │
│    HR mengisi nominal bawaan tiap variabel untuk P1, P2, P3, P4, P5     │
│    dalam 1 layar matriks (termasuk rentang Gaji Pokok per Grade).       │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ 3. PENYESUAIAN PER PEGAWAI (Form Pegawai & Matriks Pegawai)             │
│    Saat memilih Jabatan/Grade di Form Pegawai, semua variabel otomatis  │
│    terisi dari Template Grade-nya. HR cukup ubah angka jika ada         │
│    pengecualian untuk orang tersebut (termasuk Rp 0).                   │
└─────────────────────────────────────────────────────────────────────────┘
```

### Detail Rancangan Tiap Lapisan

#### Lapisan 1 — Katalog Variabel Gaji (Cukup Fokus pada Struktur & Aturan Pajak/BPJS)
- Di modal Tambah/Ubah Komponen (`SalaryComponentModal`), fokus utama HR adalah:
  - **Nama & Kode Variabel** (mis. *Tunjangan Jabatan*, *Tunjangan Komunikasi*, *Tunjangan Harian*)
  - **Tipe** (`Pendapatan` / `Potongan`)
  - **Cara Hitung** (`Nominal Tetap (Rp)`, `% dari Gaji Pokok`, `Harian × Hadir`, atau `Input Manual per Periode`)
  - **Aturan Pajak (PPh 21)** & **Dasar BPJS**
- `defaultValue` global tetap dipertahankan di database untuk kompatibilitas mundur, tetapi di UI diarahkan menjadi **"Nilai Bawaan Cadangan (jika Grade tidak diisi)"** atau langsung dikelola lewat Matriks Template Grade.

#### Lapisan 2 — Matriks Template Paket Gaji per Grade (`Komponen × P1..P5`)
Di `/tata-kelola/payroll?tab=komponen` (dan dapat diakses langsung lewat tautan/tombol dari `/tata-kelola?tab=grade`), sediakan **1 tabel Matriks Template Grade** dengan bentuk:

| Variabel Komponen | `P1 (Staff)` | `P2 (Sr Staff)` | `P3 (Lead)` | `P4 (Head)` | `P5 (Direktur)` |
| --- | :---: | :---: | :---: | :---: | :---: |
| **Acuan Gaji Pokok (Min–Max)** | 6–10 jt | 9–14,5 jt | 13–19,5 jt | 18–28 jt | *isi* |
| **Tunjangan Jabatan** *(Rp)* | `[ 0 ]` | `[ 500.000 ]` | `[ 1.500.000 ]` | `[ 3.000.000 ]` | `[ ... ]` |
| **Tunjangan Komunikasi** *(Rp)* | `[ 200.000 ]` | `[ 300.000 ]` | `[ 400.000 ]` | `[ 500.000 ]` | `[ ... ]` |
| **Tunjangan Harian** *(Rp/hari)* | `[ 50.000 ]` | `[ 50.000 ]` | `[ 75.000 ]` | `[ 75.000 ]` | `[ ... ]` |

**Keunggulan desain matriks ini:**
- **Sekali lihat langsung paham** perbandingan paket gaji `P1` sampai `P5`.
- **Simpan sekali jalan** (1 tombol *Simpan Template Grade*) menggunakan tabel `GradeAllowanceDefault` yang sudah ada — **tidak perlu migrasi database baru**.
- **Info Dampak Sebelum Simpan:** Menampilkan keterangan jumlah pegawai aktif pada masing-masing Grade yang akan mengikuti angka baru (kecuali yang sudah punya penyesuaian khusus).
- Untuk komponen bertipe `% Gaji Pokok` atau `Rp/hari`, tiap sel punya pilihan satuan (`Rp` / `%`) dan label satuan yang jelas.

#### Lapisan 3 — Form Pegawai (`Step4Compensation`) & Matriks Pegawai (`SalaryMatrixPanel`)
1. **Di Form Tambah & Ubah Pegawai (`Step4Compensation`):**
   - Begitu HR memilih **Jabatan** (yang otomatis membawa Grade, mis. `P2 - Sr Staff`) atau memilih **Grade Khusus (`gradeOverrideId`)**:
     - Seluruh variabel komponen gaji yang aktif untuk Grade tersebut tampil sebagai **daftar paket kompensasi yang seragam** (tidak terpecah-pecah membingungkan antara `placeholder` dan blok tersembunyi).
     - Nilai bawaan dari Grade langsung ditampilkan jelas dengan lencana **`Mengikuti Grade P2`** (bukan sekadar placeholder samar).
     - Jika HR mengetik angka lain (mis. `750.000` atau `0`), lencana langsung berubah menjadi **`Penyesuaian Khusus`** dan muncul tombol **`Kembalikan ke Grade P2`** — **tanpa mengubah template Grade untuk pegawai lain**.
   - **Simulasi THP real-time** di bagian bawah selalu sinkron dengan angka efektif tersebut.
2. **Di Matriks Penyesuaian Pegawai (`/tata-kelola/payroll?tab=komponen`):**
   - Menampilkan pegawai aktif beserta lencana **`Mengikuti Grade [Kode]`** vs **`Penyesuaian Khusus`**.
   - Mengubah atau mereset di Matriks Pegawai menulis ke tabel `EmployeeSalaryComponent` yang sama dengan Form Pegawai dan Detail Pegawai.

---

## 3. Aturan Sinkronisasi & Keamanan Data (Wajib Dijaga)

1. **Satu Sumber Aturan Kalkulasi:** Seluruh pratinjau (Form Karyawan, Detail Pegawai, Matriks Pegawai, Simulasi Pusat Payroll) dan mesin hitung slip gaji (`calculateEmployeePayslipPure`) menggunakan fungsi prioritas yang sama:
   `Input Manual Periode` → `Penyesuaian Khusus Pegawai (EmployeeSalaryComponent)` → `Template Grade (GradeAllowanceDefault)` → `Cadangan Global (SalaryComponent.defaultValue)`.
2. **Slip Gaji Final Tidak Boleh Berubah:** Mengubah nominal di Matriks Template Grade hanya berlaku untuk slip baru / periode `DRAFT` atau `CALCULATED` saat dihitung ulang; slip yang sudah `APPROVED`, `PUBLISHED`, atau `LOCKED` tetap mengunci nilai historisnya.
3. **Kontrak Per Jam (`HOURLY`):** Pegawai dengan `wageType === "HOURLY"` tidak otomatis mendapat komponen `FIXED`/`PERCENT_OF_BASE` dari template Grade kecuali HR secara eksplisit menambahkan komponen khusus pada pegawai tersebut.
4. **Penyesuaian `Rp 0`:** Jika HR ingin mengecualikan seorang pegawai dari suatu tunjangan Grade, mengisi `0` harus disimpan sebagai `EmployeeSalaryComponent` (`amount = 0`), bukan menghapus barisnya (hapus baris = kembali mengikuti Grade).
5. **Audit Log:** Setiap perubahan pada Matriks Template Grade maupun Penyesuaian Pegawai tetap wajib mencatat `AuditLog` (`before`/`after`) melalui `assertCan(authCtx, "hris.payroll.manage:all")`.

---

## 4. Rencana Tahapan Implementasi (Opsional Jika Disetujui Nanti)

Karena model `Grade`, `GradeAllowanceDefault`, `SalaryComponent`, dan `EmployeeSalaryComponent` **sudah tersedia di skema Prisma**, penyederhanaan ini **tidak memerlukan perubahan skema database**, dan dapat dikerjakan dalam 3 tahap kecil:

1. **Tahap 1 — Backend Batch Matriks Template Grade (`GradeAllowanceDefault`):**
   - Menambahkan query matriks `Komponen × Grade` dan action batch simpan template Grade (beserta pratinjau jumlah pegawai terdampak dan `AuditLog`).
2. **Tahap 2 — UI Matriks Template Grade di `/tata-kelola/payroll?tab=komponen`:**
   - Menyatukan pengaturan nominal Grade ke dalam 1 tabel matriks `Komponen × P1..P5` di tab Komponen Gaji, serta menambahkan tautan pintas dari `/tata-kelola?tab=grade` agar tidak membingungkan HR.
3. **Tahap 3 — Penyempurnaan UX `Step4Compensation` & Detail Pegawai:**
   - Menampilkan nilai bawaan Grade secara eksplisit dengan lencana `Mengikuti Grade [Kode]`, tombol cepat `Kembalikan ke Grade [Kode]`, dan menyamakan tampilan rincian komponen di `/karyawan/[id]` agar memperlihatkan komponen bawaan Grade + penyesuaian khusus secara utuh.
