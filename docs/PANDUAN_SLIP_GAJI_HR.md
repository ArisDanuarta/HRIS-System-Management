# Panduan Singkat Pengelolaan Slip Gaji & Komponen Payroll (Admin HR)

Dokumen ini merangkum cara mengelola komponen gaji, Grade jabatan, kepesertaan BPJS, tarif iuran, dan pencetakan slip gaji pada HRIS PSPK.

---

## 1. Struktur Penghasilan pada Slip Gaji

Slip gaji menyajikan dua tabel berdampingan: **Pendapatan** dan **Potongan**, ditutup dengan kotak **Total Gaji yang Diterima (Take Home Pay)**.

- **Penghasilan Tunai (`cashEarningsAmount`)**: seluruh gaji pokok/upah per jam dan tunjangan tunai yang benar-benar dibayarkan ke pegawai sebelum potongan.
- **Tunjangan & Premi BPJS Porsi Yayasan (`ER_*`)**: iuran BPJS yang ditanggung oleh PSPK (JKK, JKM, JHT Yayasan, JP Yayasan, BPJS Kesehatan Yayasan). Nominalnya tampil berpasangan di kolom **Pendapatan** dan **Potongan** sebagai informasi kepesertaan lembaga, sehingga **tidak mengurangi maupun menambah Take Home Pay**.
- **Total Bruto / Gross (`grossAmount`)**: penjumlahan penghasilan tunai ditambah seluruh premi Yayasan.
- **Take Home Pay (`netAmount`)**: `Penghasilan Tunai − Potongan Karyawan − PPh 21` (khusus metode `GROSS`; pada metode `NETT`, PPh 21 ditanggung lembaga dan tidak memotong Take Home Pay).

---

## 2. Mengatur Komponen Gaji & Tunjangan Dinamis

1. Buka menu **Tata Kelola** → tab **Komponen Gaji**.
2. Komponen bertanda **Sistem** (`isSystem`) merupakan komponen baku slip (gaji pokok, tunjangan pokok, iuran BPJS, PPh 21) sehingga tidak dapat dihapus, namun metadata tampilan dapat ditinjau.
3. Klik **Tambah Komponen** untuk menambah jenis pendapatan atau potongan baru (misalnya bonus, insentif riset, atau potongan koperasi):
   - **Kategori**: `Pendapatan` atau `Potongan` (termasuk pengurang pajak bila relevan).
   - **Perlakuan Pajak**: tentukan apakah komponen menjadi objek pajak tunai (`TAXABLE_CASH`) atau tidak kena pajak (`NON_TAXABLE`).
   - **Masuk Dasar BPJS**: centang jika tunjangan bersifat tetap dan ikut dihitung ke dalam upah dasar iuran BPJS.
   - **Urutan Baris**: menentukan urutan tampilan di slip gaji.

---

## 3. Mengisi Tunjangan & Potongan per Pegawai (Berulang maupun Sekali Bayar)

1. Buka profil pegawai pada menu **Direktori Pegawai** → pilih tab **Kompensasi**.
2. Anda dapat menyesuaikan **Grade** pegawai jika berbeda dari standar jabatannya.
3. Pada bagian komponen pegawai, klik **Tambah / Ubah Komponen**:
   - Pilih komponen dari master, lalu isi nominal atau persentase.
   - Gunakan tombol cepat **Sekali Bayar (Bulan Ini)** untuk tunjangan atau potongan insidental (misal bonus atau koreksi kasbon pada satu periode payroll saja). Rentang tanggal `Berlaku Mulai` dan `Berlaku Sampai` otomatis terkunci ke awal dan akhir bulan berjalan.

---

## 4. Mengelola Grade, Ikatan Kerja, & Tarif BPJS

- **Master Grade** (**Tata Kelola** → tab **Grade**): kelola daftar Grade pegawai beserta rentang gaji acuan dan hubungkan ke **Jabatan** pada struktur organisasi.
- **Kepesertaan BPJS per Ikatan Kerja** (**Ikatan Kerja**): aktifkan atau nonaktifkan `Berlaku BPJS Otomatis` per jenis ikatan kerja (misalnya Permanent dan Kontrak aktif; Freelance dan Tenaga Ahli nonaktif).
- **Pengaturan Payroll & Tarif BPJS** (**Penggajian** → **Pengaturan Payroll**):
  - Atur **Kelas Risiko JKK** PSPK (standar awal 0,24% Sangat Rendah), opsi **Tampilkan Info Bank**, dan **Catatan Kaki** untuk pajak `NETT` serta iuran Yayasan.
  - Perubahan tarif BPJS atau batas upah di masa mendatang cukup ditambahkan sebagai baris **Tarif Baru (`StatutoryRate`)** dengan tanggal `Berlaku Mulai` baru tanpa perlu mengubah kode aplikasi. Periode lama tetap memakai tarif yang berlaku pada bulannya.

---

## 5. Mencetak atau Menyimpan Slip Gaji ke PDF

- **Pegawai**: buka menu **Slip Gaji**, klik **Cetak** langsung pada baris periode atau klik **Buka Halaman Cetak** dari jendela pratinjau.
- **Admin HR**: pada detail periode penggajian, buka rincian slip pegawai lalu klik **Cetak / PDF**.
- Halaman cetak diatur otomatis untuk **A4 Portrait**:
  - Halaman 1 berisi ringkasan utama slip gaji dan tanda tangan elektronik.
  - Jika terdapat rincian **Timesheet Harian** (untuk pegawai per jam) atau komponen tambahan dalam jumlah banyak, lampiran dicetak mulai pada **Halaman 2** secara otomatis.
  - Gunakan fitur **Simpan sebagai PDF (*Save as PDF*)** pada dialog cetak browser.
