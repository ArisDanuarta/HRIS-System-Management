# Panduan Diskusi & Tinjauan Sistem Penggajian (Payroll) dan Slip Gaji PSPK

> **Tujuan Dokumen:** Bahan paparan dan daftar konfirmasi aturan bisnis untuk didiskusikan bersama **Tim HR, Tim Keuangan/Payroll, dan Pimpinan PSPK** atas seluruh pembaruan sistem penggajian, komponen upah, BPJS, PPh 21, serta format slip gaji yang baru dibangun.  
> **Tanggal Penyusunan:** 2 Desember 2026

---

## Ringkasan Alur Besar Sistem Penggajian Baru (*End-to-End Flow*)

Secara garis besar, seluruh pengaturan gaji kini terhubung dalam **satu alur berurutan** agar tidak ada perhitungan ganda atau perbedaan angka antara data pegawai, kalkulasi bulanan, dan slip gaji:

1. **Pengaturan Dasar Lembaga (`Tata Kelola HR`)**
   - Mengatur **Master Grade & Jabatan** (rentang gaji acuan), **Ikatan Kerja** (apakah ikut BPJS otomatis atau tidak), **Master Komponen Gaji** (tunjangan/potongan beserta perlakuan pajak & dasar BPJS), **Tarif BPJS Berversi & Kelas Risiko JKK**, **Rekening Bank Pengirim**, serta **Kop & Format Slip Gaji**.
2. **Pengaturan Kompensasi per Pegawai (`Direktori Pegawai`)**
   - Menentukan **Ikatan Kerja**, **Grade** (mengikuti jabatan atau disesuaikan khusus), **Skema Upah** (Bulanan / Per Jam), **Status PTKP & Metode PPh 21**, **Gaji Pokok / Tarif Per Jam**, serta **Komponen Tunjangan & Potongan** (baik rutin maupun sekali bayar pada bulan tertentu).
   - Dilengkapi **Simulasi Real-Time Slip & Take Home Pay** langsung di formulir sehingga HR bisa melihat estimasi gaji bersih dan premi sebelum menyimpan.
3. **Proses Penggajian Bulanan (`Penggajian`)**
   - Membuat periode payroll, mengambil komponen aktif pada periode berjalan, jam kerja (*timesheet*) yang telah disetujui (untuk pegawai per jam), tarif BPJS sesuai tanggal periode, dan kalkulasi PPh 21 otomatis.
   - Setelah periode berstatus **Terbit (`PUBLISHED`)** atau **Terkunci (`LOCKED`)**, seluruh angka dan metadata profil dibekukan menjadi arsip (*snapshot*), sehingga perubahan tarif atau jabatan di bulan mendatang tidak mengubah slip gaji lama.
4. **Penerbitan, Pratinjau, & Cetak PDF A4 (`Slip Gaji`)**
   - Pegawai dan HR dapat melihat rincian slip serta mencetak/mengunduh PDF A4 langsung dengan kop resmi lembaga dan pengesahan elektronik (tanpa tanda tangan/stempel gambar).

---

## Bagian 1 — Penjabaran Tiap Fitur Baru & Alur Kerjanya

### 1.1 Master Grade & Rentang Gaji Jabatan
- **Lokasi:** `Tata Kelola HR` → `Master Grade` & `Struktur Organisasi`
- **Fungsi & Alur:**
  1. HR membuat daftar tingkatan **Grade** lengkap dengan acuan `Gaji Minimum`, `Gaji Tengah`, dan `Gaji Maksimum`.
  2. Setiap **Jabatan** pada Struktur Organisasi dapat ditautkan ke Grade standar.
  3. Saat mendaftarkan atau mengubah data pegawai, Grade otomatis mengikuti jabatan (tetap dapat disesuaikan secara individu bila ada pengecualian).
  4. Rentang Grade berfungsi sebagai **acuan/panduan HR** saat mengisi gaji pokok di formulir kompensasi pegawai.
- **Poin Penjelasan saat Diskusi:** Grade saat ini bersifat **referensi visual/peringatan lembut**, bukan pemblokir input (HR tetap dapat mengisi nominal di luar rentang Grade bila disetujui manajemen).

---

### 1.2 Kepesertaan BPJS Berdasarkan Ikatan Kerja (`appliesBpjs`)
- **Lokasi:** `Tata Kelola HR` → `Status Kepegawaian` (Ikatan Kerja)
- **Fungsi & Alur:**
  1. Setiap jenis ikatan kerja (mis. Pegawai Tetap, Kontrak, Paruh Waktu, Tenaga Ahli/Konsultan, Magang) memiliki saklar **Berlaku BPJS Otomatis**.
  2. Jika **Aktif**, pegawai dengan ikatan kerja tersebut otomatis dihitungkan seluruh iuran BPJS Kesehatan dan BPJS Ketenagakerjaan pada saat kalkulasi gaji.
  3. Jika **Nonaktif** (mis. Konsultan Lepas / Magang tertentu), sistem tidak menambahkan baris iuran maupun tunjangan premi BPJS apa pun ke slip gajinya.

---

### 1.3 Master Komponen Gaji & Unifikasi Kompensasi Pegawai
- **Lokasi:** `Tata Kelola HR` → `Komponen Gaji` dan `Direktori Pegawai` → `Kompensasi`
- **Fungsi & Alur:**
  1. **Komponen Sistem (Baku):** komponen utama slip seperti Gaji Pokok, Tunjangan Jabatan, Komunikasi, Transportasi, Tunjangan Harian, premi BPJS porsi Yayasan (`ER_*`), potongan BPJS karyawan (`EE_*`), dan PPh 21 sudah tersedia baku dan tidak dapat dihapus.
  2. **Komponen Tambahan Dinamis:** HR dapat menambah komponen baru (Pendapatan maupun Potongan), misalnya *Tunjangan Proyek*, *Insentif Riset*, *Bonus*, atau *Potongan Koperasi/Kasbon*, dengan mengatur:
     - **Kategori:** Gaji Pokok, Tunjangan Tetap, Tunjangan Tidak Tetap, Potongan Karyawan, atau Lainnya.
     - **Perlakuan Pajak:** Menambah Penghasilan Kena Pajak Tunai, Natura, Tidak Kena Pajak, atau Pengurang Pensiun.
     - **Masuk Dasar BPJS (`inBpjsBase`):** Menentukan apakah komponen tersebut ikut dihitung dalam upah dasar iuran BPJS (umumnya: Gaji Pokok + Tunjangan Tetap).
     - **Urutan Tampil (`sortOrder`):** Mengatur urutan baris di slip gaji.
  3. **Pengisian pada Pegawai:** Semua komponen yang dibuat di Master otomatis muncul di formulir pegawai dan mendukung:
     - **Tipe Nilai:** Nominal Rupiah tetap (`Rp`) atau Persentase dari Gaji Pokok (`%`).
     - **Rentang Berlaku (`Berlaku Mulai` – `Berlaku Sampai`):** Bisa dibuat rutin (tanpa tanggal akhir) atau **Sekali Bayar (Bulan Ini)** untuk bonus/koreksi insidental pada satu periode penggajian saja.

---

### 1.4 Tarif BPJS Berversi & Kelas Risiko JKK
- **Lokasi:** `Tata Kelola HR` → `Tarif BPJS & JKK`
- **Fungsi & Alur:**
  1. **Kelas Risiko JKK Lembaga:** Menetapkan tingkat risiko kecelakaan kerja PSPK sesuai kepesertaan BPJS Ketenagakerjaan (standar awal di sistem: **Sangat Rendah 0,24%** untuk perkantoran/riset).
  2. **Tabel Tarif & Batas Upah Berversi:** Menyimpan tarif tiap program beserta tanggal mulai dan berakhir berlakunya, lengkap dengan **tautan dasar hukum resmi** (JDIH BPK) yang dapat langsung diklik:
     - **BPJS Kesehatan (Perpres 64/2020):** Yayasan **4%**, Pegawai **1%**, batas atas upah **Rp 12.000.000**.
     - **JHT (PP 46/2015):** Yayasan **3,7%**, Pegawai **2%**, tanpa batas atas upah.
     - **JP (PP 45/2015 & penyesuaian tahunan):** Yayasan **2%**, Pegawai **1%**, dilengkapi riwayat batas upah:
       - Maret 2023 – Februari 2024: **Rp 9.559.600**
       - Maret 2024 – Februari 2025: **Rp 10.042.300**
       - Maret 2025 – Februari 2026: **Rp 10.547.400**
       - Mulai Maret 2026: **Rp 11.086.300**
     - **JKK (PP 44/2015):** Yayasan **0,24% – 1,74%** sesuai kelas risiko, tanpa batas upah.
     - **JKM (PP 44/2015):** Yayasan **0,30%**, tanpa batas upah.
  3. **Pembaruan Berkala:** Setiap tahun (misal penyesuaian batas upah JP di bulan Maret), HR cukup menambah baris versi baru dengan opsi **tutup otomatis versi sebelumnya (H-1)**. Periode payroll lama tetap aman memakai tarif masanya.
- **Catatan Rumus Sistem Saat Ini:**
  - Dasar perhitungan BPJS adalah `Gaji Pokok + komponen lain yang dicentang Masuk Dasar BPJS`.
  - Baru diterapkan **batas atas** (`wageCap`); belum ada pembulatan ke atas ke **UMP/UMK** jika dasar upah pegawai berada di bawah UMP.

---

### 1.5 Perhitungan Gaji, Premi Yayasan, & Pajak PPh 21
- **Lokasi:** `Penggajian` → `Detail Periode`
- **Alur Kalkulasi di Mesin Payroll:**
  1. **Penghasilan Tunai (`cashEarningsAmount`):** Menjumlahkan gaji pokok (atau upah per jam dari *timesheet* yang sudah disetujui pada rentang cut-off) dan seluruh tunjangan tunai yang aktif pada periode tersebut.
  2. **Premi BPJS Porsi Yayasan (`ER_*`):** Iuran BPJS yang ditanggung PSPK (JKK, JKM, JHT Yayasan, JP Yayasan, BPJS Kes Yayasan) ditampilkan **berpasangan** pada kolom **Pendapatan** (*Tunjangan Premi ... Yayasan*) sekaligus pada kolom **Potongan** (*Premi ... Yayasan*). Tujuannya agar pegawai dan audit melihat nilai perlindungan penuh yang dibayar Yayasan, namun nominalnya **netral (tidak menambah dan tidak mengurangi Take Home Pay)**.
  3. **Total Bruto (`grossAmount`):** `Penghasilan Tunai + Total Premi Yayasan`.
  4. **Dasar Pengenaan Pajak (DPP PPh 21):** `Penghasilan Tunai Kena Pajak + JKK Yayasan + JKM Yayasan + BPJS Kes Yayasan` *(JHT dan JP porsi Yayasan tidak masuk objek pajak bulanan sesuai ketentuan perpajakan)*.
  5. **Perhitungan PPh 21:**
     - **Januari – November:** Menggunakan **Tarif Efektif Rata-Rata (TER)** PP 58/2023 & PMK 168/2023 berdasarkan kategori PTKP (`TER A`, `TER B`, `TER C`).
     - **Desember:** Menghitung ulang PPh 21 **Pasal 17 (tarif progresif tahunan)** atas akumulasi penghasilan kena pajak setahun dikurangi pengurang iuran pensiun karyawan (`EE_JHT + EE_JP`) dan PPh 21 yang sudah dibayarkan pada Januari–November.
  6. **Penerapan Metode Pajak (`taxMethod`):**
     - **`GROSS`:** PPh 21 dipotong langsung dari gaji karyawan (mengurangi *Take Home Pay*).
     - **`NETT`:** PPh 21 ditanggung Yayasan; tidak masuk baris potongan karyawan dan tidak memotong *Take Home Pay* (ditampilkan pada catatan kaki slip).
     - **`GROSS_UP`:** Karyawan diberikan baris pendapatan `Tunjangan PPh 21` senilai pajak terutang dan dipotong `PPh 21` dengan nominal yang sama *(catatan teknis: saat ini nilai tunjangan pajak diambil dari PPh 21 sebelum tunjangan ditambahkan, belum iterasi rekursif — perlu konfirmasi Keuangan)*.

---

### 1.6 Desain Slip Gaji Resmi, Kop Surat, & Cetak PDF A4
- **Lokasi:** `Tata Kelola HR` → `Kop & Format Dokumen` & `Rekening Bank Lembaga`, serta `Slip Gaji`
- **Fungsi & Alur:**
  1. **Tata Letak Slip Resmi:** Dua kolom sejajar penuh batas baris/kolom (**Pendapatan | Jumlah** dan **Potongan | Jumlah**) dengan header berwarna **navy PSPK (`#102E50`) teks putih**, diikuti kotak **Total Gaji yang Diterima (Take Home Pay)** beserta angka **Terbilang**.
  2. **Tanpa Tanda Tangan & Stempel Gambar:** Sesuai arahan, tanda tangan dan cap dihapus dan digantikan keterangan resmi penerbitan dokumen secara elektronik yang dapat disesuaikan teksnya di pengaturan kop.
  3. **Lampiran Otomatis Halaman 2:** Jika jumlah komponen tambahan melebihi 4 baris atau pegawai paruh waktu/per jam memiliki rincian *timesheet* harian, halaman ke-2 otomatis merinci detail komponen/timesheet agar halaman 1 tetap bersih pada ukuran **A4 Portrait**.
  4. **Pratinjau & Pengaturan Rekening Pengirim:** Admin HR dapat mengatur logo/banner kop, gaya border surat, visibilitas rekening penerima pada slip, serta catatan kaki khusus BPJS dan pajak `NETT` disertai pratinjau ukuran A4 penuh secara langsung.

---

## Bagian 2 — Daftar Pertanyaan & Keputusan Bisnis untuk Didiskusikan

Bawa daftar pertanyaan di bawah ini ke sesi diskusi bersama **HR, Keuangan, dan Pimpinan** agar seluruh angka, aturan pajak, dan prosedur operasional sah sebelum periode penggajian resmi dijalankan.

### Kelompok A — Aturan Komponen Gaji & Skema Upah

| No | Pertanyaan Diskusi | Kondisi Sistem Saat Ini | Opsi / Catatan Keputusan |
| :-: | :--- | :--- | :--- |
| **A1** | Komponen tunjangan mana saja yang **wajib masuk dasar perhitungan iuran BPJS**? | Gaji Pokok + komponen yang dicentang `Masuk Dasar BPJS`. | Pastikan daftar komponen tetap (Jabatan, Komunikasi, dll.) disepakati HR & Keuangan. |
| **A2** | Bagaimana aturan **prorata gaji** bagi pegawai yang baru masuk atau resign di tengah bulan? | Sistem saat ini **belum** memotong otomatis gaji pokok secara prorata per hari kalender/hari kerja; harus disesuaikan manual bila masuk tengah bulan. | Perlu prorata otomatis? Jika ya: pembagi pakai **jumlah hari kalender (30/31)** atau **hari kerja aktif (Senin–Jumat)**? |
| **A3** | Apakah ketidakhadiran tanpa izin (*alpa*) / **cuti tidak berbayar (*unpaid leave*)** memotong gaji secara otomatis saat payroll? | Saat ini belum memotong otomatis nominal gaji bulanan di kalkulasi payroll. | Tetap manual lewat komponen potongan sekali bayar, atau perlu otomatis dihitung dari data absensi/cuti? |
| **A4** | Bagaimana aturan **lembur / kompensasi hari libur** (jika ada untuk staf operasional)? | Belum ada formula lembur otomatis (Kepmenaker); untuk pegawai per jam memakai tarif per jam × durasi *timesheet*. | Ada lembur berbayar atau cukup sistem *timesheet* per jam / tunjangan insidental? |
| **A5** | Bagaimana aturan **THR Keagamaan** dan **Bonus Tahunan**? | Belum ada kalkulator THR otomatis berbasis masa kerja `< 12 bulan` (`masa kerja / 12 × gaji`); saat ini dapat dimasukkan sebagai komponen sekali bayar pada periode terkait. | Apakah THR dibuatkan periode khusus terpisah (`THR`) dengan rumus prorata masa kerja otomatis? |
| **A6** | Pegawai **Paruh Waktu / Per Jam (`HOURLY`)**: komponen apa saja yang menjadi pengali BPJS jika mereka berstatus `appliesBpjs = true`? | Saat ini dasar BPJS memakai `upah per jam terhitung + tunjangan yang masuk dasar BPJS`. | Apakah upah per jam berfluktuasi tiap bulan dipakai langsung sebagai dasar BPJS, atau ada dasar upah tetap per bulan untuk BPJS? |

---

### Kelompok B — BPJS Kesehatan & BPJS Ketenagakerjaan

| No | Pertanyaan Diskusi | Kondisi Sistem Saat Ini | Opsi / Catatan Keputusan |
| :-: | :--- | :--- | :--- |
| **B1** | **Kelas Risiko JKK** PSPK sesuai sertifikat kepesertaan (NPP) BPJS Ketenagakerjaan masuk kelas mana? | Default sistem: **Sangat Rendah (`0,24%`)**. | Cocokkan dengan surat penetapan resmi BPJS Ketenagakerjaan PSPK. |
| **B2** | Terkait **Program JKP (PP No. 49 Tahun 2023)**: apakah PSPK terdaftar dalam JKP, dan apakah rincian di slip perlu memecah rekomposisi `JKK 0,10% + JKM 0,20% + JKP 0,24%`? | Sistem mencatat **JKK `0,24%` + JKM `0,30%` = `0,54%`**. Secara **total beban Yayasan identik (`0,54%`)**, hanya label slip belum memecah pos JKP. | Tetap digabung seperti aturan dasar PP 44/2015, atau perlu dipecah agar persis sama dengan invoice SIPP BPJS TK? |
| **B3** | Bagaimana jika ada pegawai dengan dasar upah BPJS **di bawah UMP/UMK** setempat? | Sistem menghitung dari upah aktual (belum menaikkan dasar hitung ke UMP/UMK minimal). | Apakah ada staf di bawah UMP? Jika ya, selisih iuran ditanggung Yayasan seluruhnya atau dihitung dari UMP? |
| **B4** | Bagaimana penanganan pegawai yang sudah **mencapai usia pensiun (56–58 tahun ke atas)** untuk program **JP** dan pegawai WNA (jika ada)? | Kepesertaan BPJS baru diatur di level **Ikatan Kerja**, belum mengecualikan JP otomatis berdasarkan tanggal lahir/usia pegawai. | Perlu pengecualian JP otomatis berdasarkan usia pensiun di profil pegawai? |
| **B5** | Dari jenis ikatan kerja yang ada di PSPK, mana saja yang **wajib ikut BPJS** dan mana yang **tidak**? | Bisa diatur per jenis di menu `Status Kepegawaian` (`appliesBpjs`). | Minta daftar final per jenis kontrak (Tetap, Kontrak Proyek, Magang, Tenaga Ahli/Konsultan). |

---

### Kelompok C — Perpajakan (PPh 21)

| No | Pertanyaan Diskusi | Kondisi Sistem Saat Ini | Opsi / Catatan Keputusan |
| :-: | :--- | :--- | :--- |
| **C1** | Metode pajak apa yang berlaku resmi di PSPK untuk tiap kelompok pegawai (`GROSS`, `NETT`, atau `GROSS_UP`)? | Sistem mendukung ketiganya per pegawai (`GROSS` = potong pegawai, `NETT` = ditanggung Yayasan, `GROSS_UP` = tunjangan pajak). | Konfirmasi kebijakan SK/kontrak kerja PSPK: mayoritas pakai `GROSS` atau ada yang `NETT` / `GROSS_UP`? |
| **C2** | Jika menggunakan **`GROSS_UP`**, apakah perhitungannya harus menggunakan **iterasi rekursif** (*gross-up* murni sehingga pajak atas tunjangan pajak juga ikut dihitung)? | Saat ini `ALW_TAX` diberikan sebesar PPh 21 dari penghasilan awal sebelum tunjangan pajak (belum iterasi rekursif, sehingga bisa ada selisih kecil saat lapisan tarif TER naik). | Jika PSPK memakai `GROSS_UP`, Keuangan perlu menyepakati apakah wajib iterasi rekursif penuh hingga konvergen. |
| **C3** | Untuk pegawai **Konsultan / Tenaga Ahli / Bukan Pegawai**, apakah PPh 21-nya dihitung via Payroll HRIS atau dipotong terpisah sebagai **PPh 21 Bukan Pegawai (`50% × Bruto × Pasal 17`)** oleh Keuangan? | Mesin Payroll saat ini memakai skema **Pegawai Tetap (TER Bulanan + Pasal 17 Desember)** untuk seluruh pegawai di payroll. | Pastikan staf kontrak/freelance mana yang masuk skema Pegawai Tetap vs Bukan Pegawai (Pasal 21 Bukan Pegawai / PPh Final) agar tidak salah potong pajak. |
| **C4** | Untuk komponen **Pembaruan Desember (Pasal 17)** bagi pegawai yang **baru masuk di tengah tahun** (`joinDate` tahun berjalan) atau punya penghasilan sebelumnya: apakah perlu input histori pemotongan dari perusahaan lama (`1721-A1`)? | Sistem menghitung akumulasi dari slip yang diterbitkan di HRIS sepanjang tahun tersebut (`monthsWorked` berdasarkan jumlah slip sebelumnya + 1). | Konfirmasi ke Keuangan apakah bukti potong dari pemberi kerja sebelumnya perlu dicatat atau cukup sesuai periode kerja di PSPK. |
| **C5** | Bagaimana aturan komponen **Natura / Kenikmatan** (seperti makan, fasilitas tertentu, asuransi kesehatan swasta tambahan) terhadap DPP pajak? | Tersedia pilihan `TAXABLE_NATURA` pada Master Komponen Gaji, dan premi JKK/JKM/BPJS Kes Yayasan otomatis masuk DPP pajak. | Cek apakah ada tunjangan non-tunai/fasilitas lain di PSPK yang harus masuk objek PPh 21. |

---

### Kelompok D — Operasional Periode Payroll, Pembulatan, Bank, & Laporan Keuangan

| No | Pertanyaan Diskusi | Kondisi Sistem Saat Ini | Opsi / Catatan Keputusan |
| :-: | :--- | :--- | :--- |
| **D1** | Kapan tanggal **cut-off penggajian** (tunjangan, perubahan data pegawai, & *timesheet* per jam) dan tanggal **pembayaran gaji** setiap bulan? | Konfigurasi `cutoffDay` *timesheet* ada di pengaturan timesheet; perhitungan gaji memakai bulan kalender berjalan. | Tetapkan tanggal baku cut-off HR setiap bulan agar konsisten antara penutupan data pegawai, timesheet, dan hitungan gaji. |
| **D2** | Bagaimana aturan **pembulatan angka** (iuran BPJS, PPh 21, dan *Take Home Pay*) di Keuangan PSPK? | Saat ini `computeBpjsContribution` menggunakan pembulatan terdekat (`Math.round` per rupiah); belum ada pembulatan ke ratusan/ribuan terdekat. | Apakah Keuangan butuh tanpa desimal (`Math.round`), pembulatan ke bawah, atau pembulatan ke kelipatan Rp 100 / Rp 1.000? |
| **D3** | Pada **Ekspor Excel Payroll** dan **Rekap Periode Admin**, kolom apa saja yang dibutuhkan Keuangan untuk pencatatan akuntansi / transfer bank? | Ekspor mencantumkan `Penghasilan Tunai`, `Total Gross` (termasuk premi Yayasan), rincian komponen, `Total Potongan`, dan `Take Home Pay`. | Minta tim Keuangan meninjau contoh file ekspor Excel & CSV transfer bank (apakah format CSV sesuai dengan *Internet Banking / MCM* bank penyalur PSPK). |
| **D4** | Siapa saja **pihak pemberi persetujuan (`Approval`)** sebelum periode gaji diterbitkan (`PUBLISHED`) dan dikirim ke pegawai? | Alur saat ini: `DRAFT` → `APPROVED` → `PUBLISHED` → `LOCKED` (dilakukan oleh Admin HR / Super Admin). | Apakah persetujuan `APPROVED` harus dipisahkan hak aksesnya ke akun khusus **Keuangan / Direktur** sebelum HR dapat menekan **Terbitkan**? |
| **D5** | Bagaimana ketentuan pengisian **Grade** dan **Kenaikan/Penyesuaian Gaji Berkala**? | Master Grade & riwayat perubahan ada di sistem, bersifat acuan. | Apakah rentang Grade perlu diumumkan terbuka ke pegawai atau khusus internal HR & Pimpinan? |
| **D6** | Terkait **Desain & Keterangan Slip Gaji**: apakah susunan kolom, warna **navy PSPK**, penghapusan tanda tangan basah, serta teks **Disclaimer Penerbitan Elektronik** sudah disetujui secara hukum/internal? | Sudah disesuaikan sesuai arahan terakhir (header navy teks putih, tabel kotak rapi, tanpa TTD/cap, ada disclaimer elektronik). | Minta persetujuan final Pimpinan/Legal/HR terhadap contoh PDF hasil cetak A4. |

---

## Bagian 3 — Checklist Ringkas Hasil Rapat Diskusi

Gunakan tabel di bawah ini untuk mencatat keputusan akhir setiap poin setelah rapat:

| Topik | PIC Konfirmasi | Keputusan Final | Tindak Lanjut Sistem (Ya/Tidak) |
| :--- | :--- | :--- | :--- |
| Kelas Risiko JKK & keikutsertaan JKP | HR & Keuangan | `..........................` | `..........................` |
| Daftar komponen masuk dasar BPJS | HR & Keuangan | `..........................` | `..........................` |
| Aturan prorata masuk/resign & *unpaid leave* | HR & Keuangan | `..........................` | `..........................` |
| Metode PPh 21 (`GROSS` / `NETT` / `GROSS_UP`) & konsultan | Keuangan / Pajak | `..........................` | `..........................` |
| Tanggal cut-off payroll & alur approval Keuangan vs HR | HR, Keuangan, Pimpinan | `..........................` | `..........................` |
| Persetujuan format final PDF Slip Gaji & Ekspor Bank/Excel | HR, Keuangan, Pimpinan | `..........................` | `..........................` |
