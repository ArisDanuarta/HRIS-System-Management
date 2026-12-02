# Spesifikasi Rombakan Slip Gaji HRIS PSPK

> Untuk: agent Antigravity (repo `hris_system_management`, app `apps/hris`)
> Disusun: 2 Desember 2026
> Simpan di repo sebagai: `docs/PAYSLIP_REDESIGN_SPEC.md`

Dokumen ini adalah spesifikasi kerja. Ia **bukan** izin untuk langsung menulis kode.
Kerjakan **Fase 0 (analisis ulang repository)** lebih dulu dan laporkan hasilnya sebelum mengubah apa pun.

---

## 0. Tujuan

1. Merombak tampilan slip gaji, baik yang tampil di web (portal pegawai, admin payroll, pratinjau settings) maupun hasil cetak / PDF, mengikuti format dari PMO PSPK (referensi: `Acuan_Payslip.pdf`).
2. Membuat **semua komponen gaji dinamis**: dapat dibuat, diubah, dan diisi nominalnya lewat UI. Tidak ada nama tunjangan yang di-hardcode di template.
3. Perhitungan payroll yang otomatis hanya untuk hal yang memang bersifat aturan: iuran BPJS, PPh 21, dan upah per jam. Semua komponen lain bernilai nominal yang diinput.
4. Grade dibuat sebagai master data yang fleksibel (belum ada daftar grade resmi).
5. Satu komponen dokumen slip dipakai di semua tempat, supaya tampilan konsisten.

### Keputusan yang sudah ditetapkan pemilik produk

- Komponen gaji harus bisa di-create dan nominalnya di-input. Definisi "tunjangan tetap" dan "tunjangan harian" belum final, jadi dibuat **konfigurabel lewat metadata komponen**, bukan hardcode.
- Grade belum diketahui daftarnya, jadi dibuat dinamis (master data + CRUD).
- Bahasa, UI/UX, dan aset: **analisis dulu repository dan gunakan skills di folder `.agents`** (lihat Fase 0).

---

## 1. FASE 0 — Analisis ulang repository (WAJIB, sebelum coding)

Jangan mengandalkan daftar file di dokumen ini. Verifikasi sendiri di repo. Keluarkan hasilnya ke `docs/PAYSLIP_REDESIGN_ANALYSIS.md`, lalu berhenti dan laporkan bila ada temuan yang bertentangan dengan spesifikasi ini.

### 1.1 Skills di `.agents`

- Telusuri folder `.agents` (termasuk `skills/` di dalamnya) dan baca setiap `SKILL.md` yang relevan.
- Untuk pekerjaan ini, cari skill yang terkait: desain UI/UX, frontend design, Next.js/React, Tailwind, Prisma/database, penulisan teks/bahasa Indonesia, aksesibilitas, testing, dokumen cetak/PDF.
- Di dokumen analisis tuliskan: skill apa yang ditemukan, mana yang dipakai, dan untuk bagian pekerjaan yang mana. Jika tidak ada skill yang relevan, tulis itu secara eksplisit.
- Ikuti panduan skill tersebut untuk keputusan visual dan teks. Jika bertentangan dengan spesifikasi ini, laporkan, jangan memilih diam-diam.

### 1.2 Aset dan fondasi desain yang sudah ada

Periksa dan catat:

- Logo PSPK, favicon, stempel, tanda tangan: lokasi file dan cara `logoUrl/stampUrl/signatureUrl` di-resolve dari `logoKey/stampKey/signatureKey` (lihat `payroll-settings.queries.ts` dan storage yang dipakai).
- Font yang benar-benar dimuat di `layout.tsx` (diduga Rubik untuk isi dan Lora untuk judul) dan variabel CSS-nya.
- Token brand di `@pspk/ui/brand.css` serta `@theme` di `globals.css` (navy `#102e50`, gold `#f2af3e`, maroon `#a8281c`).
- Komponen yang sudah ada di `packages/ui` dan `apps/hris/src/components` yang bisa dipakai ulang (tabel, badge, modal, tombol, skeleton, toast).
- Fungsi di `@pspk/shared`: `formatRupiah`, `formatDate`, `angkaTerbilang`. Periksa penanganan `null`, pembulatan, dan nol.
- Pola RBAC (`@pspk/rbac`, `assertCan`, permission `hris.payslip.read:own`) dan audit (`writeAudit`).
- Apakah Puppeteer / Chromium / `@react-pdf/renderer` sudah ada di `package.json`, dan bagaimana `Dockerfile` serta rencana VPS (relevan untuk PDF server, Fase 6).
- Aturan lint/format, struktur test (unit/integration), dan cara menjalankannya.

### 1.3 File backend dan data yang harus dibaca sebelum menyentuhnya

Verifikasi lokasi sebenarnya. Dari analisis sebelumnya lokasinya kira-kira:

- `packages/db/prisma/schema/hris.prisma`: model `Payslip`, `PayslipLine`, `SalaryComponent`, `EmployeeSalaryComponent`, `PayrollSetting`, `PayrollPeriod`, `Employee`, `Position`, `EmploymentContract`, `EmploymentTypeMaster`.
- `apps/hris/src/server/services/payroll.service.ts` dan `tax/pph21-calculator.ts`, `tax/ter-tables.ts`.
- `apps/hris/src/server/queries/payslip.queries.ts`, `payroll-settings.queries.ts`, action terkait.
- Seed / migrasi: komponen gaji apa saja yang sudah ada di master (kode `BASE_SALARY`, BPJS, dll.).
- Halaman pengelolaan komponen gaji, komponen gaji per pegawai, master jenis kepegawaian, form pegawai, dan form jabatan (cari yang sudah ada; jangan membuat duplikat).
- Komponen tampilan: `components/slip-gaji/payslip-list-view.tsx`, `payslip-printable-modal.tsx`, `components/payroll/payslip-detail-modal.tsx`, `payroll-document-preview.tsx`, halaman `app/(app)/slip-gaji/page.tsx`, dan blok `@media print` di `app/globals.css`.

### 1.4 Pertanyaan yang harus dijawab di dokumen analisis

1. Apakah di database sudah ada slip berstatus `PUBLISHED`/`LOCKED` dengan data asli? (menentukan strategi migrasi, lihat 4.6)
2. Kode komponen apa yang ada di master saat ini, dan bagaimana BPJS karyawan dimodelkan sekarang?
3. Apakah sudah ada UI untuk membuat komponen gaji dan mengisi nominal per pegawai? Apa yang masih kurang?
4. Apakah ada penyesuaian satu kali per periode (bonus, kasbon, koreksi) atau hanya `EmployeeSalaryComponent` dengan `effectiveFrom/To`?
5. Di mana saja `PayslipLine.label` dicocokkan dengan teks ("pph 21", "jht", "jp", "pensiun")? Semua tempat harus diganti ke pencocokan berdasarkan kode (lihat 5.5).
6. Apakah ada tempat lain yang membaca `grossAmount` (laporan, ekspor, dashboard) dan akan terpengaruh perubahan arti (lihat 4.4)?

---

## 2. Ketentuan yang berlaku (diverifikasi 2 Desember 2026)

Dokumen ini ditulis berdasarkan riset sumber sekunder. **Agent wajib memverifikasi ulang tarif dan batas di sumber resmi sebelum menjadikannya seed, dan menaruh semuanya sebagai data yang bisa diubah (bukan konstanta kode).** Hasil akhir tetap perlu ditinjau PMO / konsultan pajak PSPK.

### 2.1 Perlakuan pajak premi yang dibayar pemberi kerja (PMK 168/2023)

| Komponen (porsi Yayasan) | Objek PPh 21? | Masuk DPP |
| --- | --- | --- |
| Premi JKK | Ya | Ya |
| Premi JKM | Ya | Ya |
| Iuran BPJS Kesehatan | Ya | Ya |
| Iuran JHT | Tidak | Tidak |
| Iuran JP | Tidak | Tidak |

- Iuran JHT dan JP yang dipotong dari pegawai bukan penambah penghasilan. Keduanya menjadi **pengurang** pada perhitungan Pasal 17 (masa Desember / masa pajak terakhir).
- Iuran BPJS Kesehatan porsi pegawai (1%) **tidak** menjadi pengurang PPh 21.
- Konsekuensi: **"Total Gross" di slip versi PMO (tunai + 5 premi Yayasan) tidak sama dengan DPP pajak.** Simpan dan hitung keduanya sebagai dua angka terpisah.

### 2.2 Tarif iuran (verifikasi ulang)

| Program | Porsi Yayasan | Porsi Karyawan | Batas upah |
| --- | --- | --- | --- |
| BPJS Kesehatan | 4% | 1% | Rp12.000.000 |
| JHT | 3,7% | 2% | tidak ada |
| JP | 2% | 1% | ada, berubah tiap Maret |
| JKK | 0,24% – 1,74% sesuai kelas risiko | tidak ada | tidak ada |
| JKM | 0,3% | tidak ada | tidak ada |

- Batas upah JP: Rp10.547.400 (berlaku sejak Maret 2025) dan **Rp11.086.300 (berlaku sejak Maret 2026**, merujuk surat BPJS Ketenagakerjaan B/1226/022026). Angka ini dari sumber sekunder, verifikasi ke BPJS Ketenagakerjaan.
- JKK kelas "sangat rendah" (pekerjaan kantor) = 0,24%. Kelas risiko PSPK **belum dikonfirmasi**, jadi jadikan setting.
- JKP dibiayai pemerintah dan rekomposisi iuran JKK (PP 6/2025). Tidak ada baris JKP terpisah di slip.
- Dasar upah iuran BPJS umumnya upah pokok ditambah tunjangan tetap. Komponen mana yang dianggap tetap ditentukan metadata komponen (`inBpjsBase`), lihat 4.1.

### 2.3 PPh 21 2026

- TER (PP 58/2023, PMK 168/2023) dipakai untuk masa Januari–November. Masa Desember (atau masa pajak terakhir) dihitung setahun dengan tarif Pasal 17 lalu dikurangi potongan Januari–November.
- Tarif TER dan PTKP tidak berubah untuk 2026. Engine yang sudah ada (`pph21-calculator.ts`) dipertahankan. **Jangan mengubah rumus pajak** kecuali yang disebut di 5.4–5.5.
- Insentif PPh 21 DTP (PMK 105/2025) hanya untuk sektor tertentu dan kemungkinan tidak berlaku untuk PSPK. Di luar cakupan pekerjaan ini.
- Bukti potong masa terakhir untuk pegawai tetap adalah BPA1 (tahunan). Di luar cakupan, tetapi data pada slip harus tetap konsisten dengan angka yang nanti dilaporkan.

### 2.4 Grade (praktik HR)

- Grade adalah golongan jabatan hasil job grading. Ia melekat pada **jabatan**, bukan pada orang. Setiap grade lazimnya punya rentang gaji (min/mid/max).
- PP 36/2021 mewajibkan struktur dan skala upah, diberitahukan ke pekerja minimal pada golongan jabatannya. Menampilkan grade di slip sejalan dengan itu.

### 2.5 Sumber rujukan

PMK 168/2023; PP 58/2023; PP 36/2021 (Pasal 20–22); PP 44/2015 (JKK, JKM); PP 45/2015 (JP); PP 46/2015 (JHT); PP 6/2025 dan PP 7/2025; surat BPJS Ketenagakerjaan B/1226/022026; PER-11/PJ/2025 dan PER-12/PJ/2026 (bukti potong).

---

## 3. Spesifikasi format slip (sesuai PMO)

Referensi visual: datar, formal, dua tabel berdampingan, bar Total Gaji Diterima, catatan kaki. **Tidak ada kartu bertumpuk.** Muat **1 halaman A4** untuk isi utama.

### 3.1 Struktur halaman

1. **Kop surat**: logo/banner, nama lembaga, subjudul, alamat. Label "Rahasia" dan nomor referensi **tetap tampil** meskipun memakai banner (perbaiki bug saat ini).
2. **Judul**: "Slip Gaji Pegawai" + periode + jenis (Reguler / THR).
3. **Blok identitas** (dua kolom label–nilai):
   - Nama, ID Karyawan (NIP), Jabatan, **Grade** (baru), Divisi.
   - **Status Kepegawaian** (menggantikan "Lokasi Kerja", yang dihapus), **Status PTKP** (baru di blok ini, ditampilkan dengan format `TK/0`), Tanggal Bergabung, Lama Kerja.
   - Tanggal terbit. Rekening pembayaran (bank + nomor tersamar) hanya jika setting `showBankInfo` aktif (default aktif).
4. **Dua tabel berdampingan**: Pendapatan (kiri) dan Potongan (kanan). Di layar sempit, ditumpuk.
5. **Bar Total Gaji yang Diterima (Take Home Pay)**: jumlah dan terbilang.
6. **Catatan kaki** sesuai kondisi (lihat 3.4).
7. **Penandatangan elektronik / stempel** (jika ada di settings), lalu disclaimer.
8. **Lampiran (halaman 2 saat cetak, hanya jika ada)**: rincian catatan jam kerja harian untuk pegawai per jam.

### 3.2 Baris tetap (pinned) kolom Pendapatan

Baris selalu tampil dalam urutan ini. Nilai nol ditulis `-`. Setiap baris terikat ke **kode komponen**, bukan ke teks label.

| No | Label di slip | Kode sistem | Sifat |
| --- | --- | --- | --- |
| a | Gaji Pokok | `BASE_SALARY` | dari kontrak. Untuk per jam diganti "Upah Jam Kerja" (`WAGE_HOURLY`) |
| b | Tunjangan Jabatan | `ALW_POSITION` | komponen, nominal diinput |
| c | Tunjangan Komunikasi | `ALW_COMMUNICATION` | komponen, nominal diinput |
| d | Tunjangan Harian | `ALW_DAILY` | komponen, nominal diinput |
| e | Tunjangan Lainnya | `ALW_OTHER` | total semua komponen pendapatan non-pinned (lihat 3.3) |
| f | Tunjangan Premi JKK (Yayasan) | `ER_JKK_EARN` | otomatis |
| g | Tunjangan Premi JKM (Yayasan) | `ER_JKM_EARN` | otomatis |
| h | Tunjangan Premi JHT (Yayasan) | `ER_JHT_EARN` | otomatis |
| i | Tunjangan Premi JP (Yayasan) | `ER_JP_EARN` | otomatis |
| j | Tunjangan BPJS Kes (Yayasan) | `ER_KES_EARN` | otomatis |
| | **Total (Gross)** | | jumlah seluruh baris pendapatan |

### 3.3 Baris tetap kolom Potongan

| No | Label di slip | Kode sistem | Sifat |
| --- | --- | --- | --- |
| a | Premi JKK (Yayasan) | `ER_JKK_DED` | otomatis, cermin dari baris pendapatan |
| b | Premi JKM (Yayasan) | `ER_JKM_DED` | otomatis, cermin |
| c | Premi JHT (Yayasan) | `ER_JHT_DED` | otomatis, cermin |
| d | Premi JP (Yayasan) | `ER_JP_DED` | otomatis, cermin |
| e | Premi BPJS Kes (Yayasan) | `ER_KES_DED` | otomatis, cermin |
| f | Premi JHT (Karyawan) | `EE_JHT` | otomatis |
| g | Premi JP (Karyawan) | `EE_JP` | otomatis |
| h | Premi BPJS Kes (Karyawan) | `EE_KES` | otomatis |
| i | PPh 21 | `PPH21` | otomatis (lihat 5.4) |
| | **Total** | | jumlah seluruh baris potongan |

**Komponen tambahan yang dibuat user** (misal kasbon, bonus proyek, tunjangan baru):
- Pendapatan non-pinned: tampil sebagai baris tambahan di bawah baris "Tunjangan Lainnya" (dengan indentasi, `ALW_OTHER` berisi totalnya). Pilihan implementasi: baris ringkas satu angka atau sub-baris rinci; pilih yang paling rapi di A4 dan jelaskan di analisis.
- Potongan non-pinned: tampil sebagai baris tambahan di bawah `PPH21`; tidak ada baris "Potongan Lainnya" bila tidak ada isinya.
- Batas jumlah baris tambahan agar tetap 1 halaman: bila melebihi batas yang aman, kelompokkan sisanya ke satu baris "Lainnya" dan tampilkan rincian di lampiran.

### 3.4 Catatan kaki dan aturan tampilan

- Metode pajak **NETT**: baris `PPh 21` tampil dengan `-` dan catatan kaki "PPh 21 ditanggung perusahaan" (seperti referensi), beserta nominalnya bila relevan.
- Metode **GROSS_UP**: ada baris pendapatan "Tunjangan PPh 21" (komponen tambahan, `ALW_TAX`) sebesar pajak, dan baris potongan `PPh 21`.
- Baris premi Yayasan boleh diberi catatan kaki singkat: premi porsi Yayasan dicatat sebagai pendapatan dan potongan sehingga tidak mengubah Take Home Pay. Tulis dalam bahasa yang mudah dipahami pegawai.
- Kotak "Manfaat Asuransi Lembaga" dan kotak pajak berkolom tiga **dihapus** dari lembar. Informasi pajak ringkas (PTKP, kategori TER, tarif) cukup sebagai satu baris keterangan kecil di bawah tabel, bila dianggap perlu oleh analisis UX.
- Pegawai per jam: slot Gaji Pokok diganti baris "Upah Jam Kerja (X jam × Rp Y)" dan baris BPJS tampil sesuai konfigurasi jenis kepegawaian (lihat 5.3).

---

## 4. Perubahan model data (Prisma)

Prinsip: field baru **nullable atau punya default**, migrasi aman, tidak merusak data lama. Verifikasi nama dan skema sebelum mengubah.

### 4.1 `SalaryComponent`: metadata untuk fleksibilitas

Tambahkan (nama final ditentukan agent setelah analisis, tetapi semantiknya harus ada):

- `category`: `BASE | ALLOWANCE_FIXED | ALLOWANCE_NONFIXED | EMPLOYER_BENEFIT | EMPLOYEE_CONTRIBUTION | TAX | OTHER`
- `taxTreatment`: `TAXABLE_CASH | TAXABLE_NATURA | NON_TAXABLE | PENSION_DEDUCTION`
- `inBpjsBase` (boolean): apakah ikut dasar upah iuran BPJS. Default `true` untuk `ALLOWANCE_FIXED`, `false` untuk lainnya.
- `isPinned` (boolean) dan `slotCode` (nullable): menghubungkan komponen ke baris tetap di 3.2/3.3 (misal `ALW_POSITION`).
- `sortOrder` (int).
- `isSystem` (boolean): komponen yang dikelola sistem (premi BPJS, PPh 21). UI tidak mengizinkan menghapusnya, hanya mengatur tampilan tertentu.
- Pertahankan `code`, `name`, `type`, `calcType` (`FIXED | PERCENT_OF_BASE | MANUAL`), `defaultValue`, `isActive`.

**Aturan UI**: admin dapat membuat komponen baru kapan saja dengan memilih kategori, perlakuan pajak, dan apakah masuk dasar BPJS. Komponen baru otomatis tampil di slip (di bawah "Tunjangan Lainnya" atau "potongan tambahan"), tanpa perubahan kode template.

**Seed awal** (komponen pinned yang diminta PMO): `ALW_POSITION`, `ALW_COMMUNICATION`, `ALW_DAILY`. Kategori default: Jabatan dan Komunikasi `ALLOWANCE_FIXED`; Harian `ALLOWANCE_NONFIXED` (asumsi, **dapat diubah admin**; definisi final menunggu PMO). Kode yang sudah ada di master dipetakan, bukan dibuat ganda.

### 4.2 `StatutoryRate`: tarif dan batas yang berversi (baru)

Kolom minimal: `program` (`BPJS_KES | JHT | JP | JKK | JKM`), `party` (`EMPLOYER | EMPLOYEE`), `rate` (desimal), `wageCap` (nullable), `effectiveFrom`, `effectiveTo` (nullable), `note`/`sourceRef`.

- Perhitungan memilih baris yang berlaku pada **tanggal periode payroll** (akhir bulan periode), bukan tanggal hari ini.
- Seed awal sesuai 2.2. JP: dua baris batas (Maret 2025 dan Maret 2026). JKK: tarif mengikuti `jkkRiskClass`.
- UI admin (di area pengaturan payroll): daftar tarif aktif, riwayat, dan tambah versi baru (untuk batas JP tiap Maret tanpa deploy). Aksi ini wajib masuk audit log.

### 4.3 `PayrollSetting` dan jenis kepegawaian

- `PayrollSetting`: tambah `jkkRiskClass` (default sangat rendah), `showBankInfo` (default true), serta teks catatan kaki yang bisa diubah (opsional). Pertahankan field yang ada.
- `EmploymentTypeMaster`: tambah `appliesBpjs` (boolean) agar Permanent / Kontrak / Freelance / Tenaga Ahli (dan lainnya yang dibuat admin) bisa diatur apakah kena iuran BPJS otomatis. Default berdasarkan `category` / `wageType`, dapat diubah admin.
- Status Kepegawaian pada slip diambil dari `EmploymentTypeMaster.name` pada kontrak aktif; fallback ke label enum `EmploymentType` bila master kosong.

### 4.4 Grade (master data dinamis)

- Model `Grade`: `id`, `code`, `name`, `level` (urutan), `salaryMin/Mid/Max` (opsional, nullable), `isActive`.
- `Position.gradeId` (nullable) = sumber utama grade pegawai.
- `Employee.gradeOverrideId` (nullable) untuk kasus khusus (mis. tenaga ahli). Grade efektif = override jika ada, jika tidak grade jabatan.
- Tidak ada daftar grade bawaan yang dipaksakan. Boleh seed contoh **nonaktif** atau tanpa seed. UI CRUD grade tersedia di master data; pemilihan grade di form jabatan; override di form pegawai.
- Slip menampilkan nama/kode grade snapshot; jika kosong tampil `-`.

### 4.5 `Payslip` dan `PayslipLine`

`PayslipLine`: tambah `code` (nullable string), `section` (`EARNING | DEDUCTION`), `sortOrder`, `isPinned`, dan `taxTreatment` snapshot. Template dan seluruh logika pajak memakai `code`.

`Payslip`:
- `cashEarningsAmount` (penghasilan tunai, tanpa premi Yayasan) untuk audit.
- `snapshot` (JSON): header pegawai (nama, NIP, jabatan, divisi, grade, status kepegawaian, PTKP, tanggal bergabung, rekening tersamar), identitas lembaga (simpan **key**, bukan URL bertanda tangan), serta tarif dan batas yang dipakai saat kalkulasi.
- Snapshot dibuat saat kalkulasi, diperbarui saat publish, dan **dibekukan** saat publish. Slip lama tidak boleh berubah ketika pegawai dipromosikan atau pindah divisi.
- `pdfKey` (sudah ada) dipakai Fase 6 bila PDF server diaktifkan.

Definisi angka (harus konsisten di seluruh sistem):
- `grossAmount` = jumlah seluruh baris `EARNING` (**termasuk** premi Yayasan). Ini "Total (Gross)" versi PMO.
- `taxableGross` (DPP) = penghasilan tunai + premi Kes + JKK + JKM Yayasan. Tidak termasuk JHT dan JP Yayasan.
- `totalDeduction` = jumlah seluruh baris `DEDUCTION`.
- `netAmount` = `max(0, grossAmount − totalDeduction)`.
- Karena baris premi Yayasan muncul di kedua sisi dengan nilai sama, **Take Home Pay tidak berubah** dibanding perhitungan lama.

### 4.6 Strategi migrasi

- Semua perubahan skema melalui migrasi Prisma berurutan. Jangan `db push` ke data yang sudah dipakai.
- Backfill: kode untuk komponen yang sudah ada; `snapshot` slip lama dibuat dari data terkini hanya jika slip belum `PUBLISHED`.
- Slip yang sudah `PUBLISHED`/`LOCKED` **tidak dihitung ulang dan tidak diubah angkanya**. Sediakan **renderer fallback** (legacy) yang menata baris berdasarkan label lama ke format baru sebaik mungkin, dengan tanda bahwa data lama tidak memiliki baris premi Yayasan. Jika analisis 1.4 menunjukkan belum ada slip asli di database, cukup hitung ulang dan fallback dijaga seminimal mungkin.
- Dokumentasikan langkah rollback.

---

## 5. Perubahan perhitungan payroll

Prinsip: **otomatis hanya untuk aturan (BPJS, PPh 21, upah per jam). Komponen lain = nominal yang diinput.**

### 5.1 Sumber nominal komponen

- Nominal berasal dari `EmployeeSalaryComponent` (berlaku per rentang `effectiveFrom/effectiveTo`) dan default master.
- **Perbaiki bug**: filter `effectiveFrom/effectiveTo` terhadap periode payroll saat ini tidak dipakai di query. Terapkan.
- Hilangkan heuristik `nilai > 100 dianggap nominal rupiah, selain itu persen`. Buat jenis nilai eksplisit (nominal atau persen) pada override, bukan menebak dari besarnya angka. Rencanakan migrasi data yang ada.
- Komponen satu kali per periode (bonus, kasbon, koreksi): gunakan mekanisme penyesuaian bila sudah ada; jika belum, izinkan `EmployeeSalaryComponent` dengan rentang satu periode dan beri kemudahan "sekali bayar" di UI.

### 5.2 Dasar upah BPJS (U)

`U = BASE_SALARY + jumlah nominal komponen aktif dengan inBpjsBase = true` pada periode tersebut.

### 5.3 Iuran BPJS (hanya jika jenis kepegawaian `appliesBpjs`)

Gunakan `StatutoryRate` yang berlaku pada periode. Bulatkan tiap baris ke rupiah penuh (`Math.round`; verifikasi praktik pembulatan dengan PMO).

| Baris | Rumus |
| --- | --- |
| Kes Yayasan / Karyawan | 4% / 1% × min(U, batas Kes) |
| JHT Yayasan / Karyawan | 3,7% / 2% × U |
| JP Yayasan / Karyawan | 2% / 1% × min(U, batas JP) |
| JKK Yayasan | tarif kelas risiko × U |
| JKM Yayasan | 0,3% × U |

- Premi Yayasan menghasilkan **dua baris** (pendapatan dan potongan) dengan nominal sama. Iuran Karyawan hanya satu baris potongan.
- Pegawai per jam atau jenis kepegawaian tanpa BPJS: baris premi tidak dibuat (slip menampilkan `-` pada baris tetap).

### 5.4 PPh 21

- DPP = penghasilan tunai + premi Kes + JKK + JKM Yayasan (JHT dan JP Yayasan **dikecualikan**). Ganti `calculateCompanyTaxableBenefit` agar membaca nilai dari baris yang sudah dihitung di 5.3, bukan konstanta terpisah, sehingga tidak ada dua sumber kebenaran.
- Rumus TER (Januari–November) dan Pasal 17 (Desember) tetap memakai `pph21-calculator.ts`.
- Penerapan metode pajak: `GROSS` = baris potongan `PPH21`; `GROSS_UP` = baris pendapatan `ALW_TAX` + baris potongan `PPH21`; `NETT` = tidak ada potongan, tampilkan catatan kaki (3.4). Nilai `pph21Amount` tetap tersimpan di `Payslip`.
- Catatan keterbatasan yang sudah ada dan **tidak diubah** di pekerjaan ini: gross-up tidak iteratif. Jangan mengubah tanpa keputusan terpisah.

### 5.5 Pasal 17 (Desember): pengurang pensiun berdasarkan kode

Ganti pencocokan label (`jht`, `jp`, `pensiun`) menjadi penjumlahan baris dengan kode `EE_JHT` dan `EE_JP` (bulan berjalan dan bulan-bulan sebelumnya). Premi `ER_*` **tidak boleh** ikut terhitung sebagai pengurang. Untuk slip lama tanpa kode, gunakan fallback label yang diisolasi pada satu fungsi bertanda `legacy`.

### 5.6 Pegawai per jam

- Upah = jam disetujui × tarif (logika yang sudah ada dipertahankan), dengan kode `WAGE_HOURLY`.
- Iuran BPJS mengikuti `appliesBpjs` jenis kepegawaian. Dasar `U` untuk per jam = upah per jam bulan itu bila BPJS diaktifkan.
- Rincian jam kerja harian masuk lampiran (3.1 butir 8), bukan di badan slip.

### 5.7 THR

Struktur slip yang sama dipakai. Pekerjaan ini **tidak** mengubah logika perhitungan THR. Catat di analisis bahwa saat ini periode THR masih memakai alur reguler, sebagai temuan untuk pekerjaan terpisah.

### 5.8 Pengujian wajib (unit test) untuk 5.2–5.5

Gunakan angka berikut sebagai fixture (setelah memastikan tarif seed sama):

**Kasus A**: `U = 5.000.000`, JKK 0,24%.
- Kes: Yayasan 200.000, Karyawan 50.000
- JHT: Yayasan 185.000, Karyawan 100.000
- JP: Yayasan 100.000, Karyawan 50.000
- JKK 12.000; JKM 15.000
- DPP = tunai + 200.000 + 12.000 + 15.000 (tanpa JHT/JP Yayasan)

**Kasus B** (di atas batas): `U = 15.000.000`.
- Kes (batas 12.000.000): Yayasan 480.000, Karyawan 120.000
- JHT: Yayasan 555.000, Karyawan 300.000
- JP (batas 11.086.300): Yayasan 221.726, Karyawan 110.863
- JKK 36.000; JKM 45.000

**Invarian** yang harus lulus untuk semua kasus:
1. Jumlah baris premi Yayasan di pendapatan = jumlah di potongan.
2. `netAmount` = penghasilan tunai − potongan karyawan − PPh 21 (bila `GROSS`).
3. Premi JHT/JP Yayasan tidak pernah masuk `taxableGross`.
4. Desember: pengurang pensiun tidak berubah ketika baris `ER_*` ditambahkan.
5. Perubahan tarif berversi: periode sebelum dan sesudah `effectiveFrom` memakai batas yang benar.
6. Pegawai tanpa BPJS tidak menerima baris premi apa pun.

Tambahkan juga test snapshot untuk renderer dokumen (pegawai bulanan, per jam, NETT, GROSS_UP, banyak komponen tambahan, tanpa banner, dengan banner).

---

## 6. Komponen tampilan dan UI/UX

### 6.1 Satu komponen dokumen

Buat `PayslipDocument` (komponen murni, tanpa modal, tanpa efek samping) di lokasi yang disepakati hasil analisis (kandidat: `apps/hris/src/components/payslip/` atau `packages/ui`). Dipakai oleh:

1. Portal pegawai (pratinjau di layar dan cetak).
2. Admin payroll (menggantikan isi `PayslipDetailModal`; panel admin seperti penyesuaian jam dan persetujuan tetap terpisah dari dokumen).
3. Pratinjau pengaturan payroll (`PayrollDocumentPreview`): memakai builder **data contoh netral** ("Nama Pegawai Contoh", angka contoh), bukan data orang nyata, dengan data yang berasal dari form settings.
4. Route cetak (6.3).

Data masuk ke komponen sebagai tipe `PayslipDocumentData` yang sudah siap tampil (label, angka, snapshot). Komponen tidak melakukan query, dekripsi, atau perhitungan bisnis.

### 6.2 Keamanan data

- `decryptField` **tidak boleh** dipanggil di komponen `"use client"`. Dekripsi dan penyamaran nomor rekening hanya di server (query/service), seperti `bankAccountMasked` di `payslip.queries.ts`. Perbaiki di `PayslipDetailModal`.
- Akses slip tetap lewat `assertCan` dan filter kepemilikan. Route cetak harus menerapkan pemeriksaan yang sama.

### 6.3 Route cetak

- Halaman server: `/slip-gaji/[id]/cetak`. Memanggil `getMyPayslipDetail`, merender `PayslipDocument` apa adanya.
- Parameter opsional untuk membuka dialog cetak otomatis. Pemicu `window.print()` ada di komponen klien kecil terpisah.
- Menghapus kebutuhan trik `body.payslip-modal-open`, reset scroll modal, dan selector `body:has(#payslip-modal-portal)` di `globals.css`. Modal pratinjau di daftar boleh tetap ada, memakai komponen yang sama, dan tombol cetak membuka route cetak.
- Admin memiliki route atau aksi cetak serupa dengan otorisasi admin.

### 6.4 Halaman daftar `/slip-gaji`

- Ubah satuan kartu "Dokumen Tersedia" dari "Bulan" menjadi "Dokumen" (hitungan mencakup slip THR).
- Sinkronkan filter tahun/jenis dengan `searchParams` (nilai awal state dari URL dan update URL saat filter berubah), atau hilangkan pembacaan `searchParams` di server agar tidak ada dua sumber.
- Tambahkan aksi cetak langsung dari tabel/kartu mobile (mis. "Lihat" dan "Cetak").
- Perhatikan makna baru `grossAmount` (4.5). Label kolom/kartu dan teks bantu harus jelas. Jika ingin menampilkan penghasilan tunai, gunakan `cashEarningsAmount`.
- Pertahankan state loading, error, dan kosong yang sudah ada.

### 6.5 Gaya visual dokumen

(Analisis skill UI/UX di `.agents` lebih dulu. Panduan berikut adalah arah awal.)

- Latar putih, garis tipis, tanpa `rounded-2xl` bertumpuk. Warna brand sebagai aksen: header tabel berlatar tint navy sangat muda dengan teks navy dan garis bawah navy; kop dengan garis aksen navy–gold.
- Bar Total Gaji Diterima berupa kotak berbingkai navy (bukan blok navy penuh) agar hemat tinta dan tetap jelas di cetak hitam-putih.
- Tipografi: judul serif (verifikasi font yang benar-benar dimuat), isi sans, **angka `font-variant-numeric: tabular-nums` rata kanan**, ukuran cetak 9,5–10,5 px setara.
- Kontras memadai dan terbaca tanpa warna (jangan mengandalkan warna saja untuk membedakan pendapatan dan potongan).
- Tata letak responsif di layar: dua tabel berdampingan di lebar cukup, bertumpuk di mobile. Cetak selalu dua kolom.
- Gunakan ikon seperlunya (kunci untuk "Rahasia"), tidak berlebihan.

### 6.6 Bahasa dan teks

(Gunakan skill penulisan/bahasa di `.agents` bila ada.)

- Bahasa Indonesia profesional namun tidak kaku. Konsisten memakai "Yayasan" untuk porsi pemberi kerja sesuai catatan PMO.
- Hapus istilah campuran dan teknis: `(Earnings)`, `(Deductions)`, `(PUBLISHED)`, `Confidential`. Label menjadi "Pendapatan", "Potongan", "Rahasia".
- Pertahankan "Take Home Pay" dalam tanda kurung setelah "Total Gaji yang Diterima" karena ada di referensi PMO.
- Satukan istilah: Pegawai (bukan Karyawan di dokumen), NIP/ID Karyawan satu pilihan konsisten, "Status Kepegawaian", "Status PTKP", "Grade".
- Daftar semua string baru dikumpulkan di satu tempat (konstanta atau berkas teks) agar mudah ditinjau PMO.
- Format tanggal dan angka mengikuti `@pspk/shared` (`Rp 1.234.567`, tanggal Indonesia).

### 6.7 UI admin yang dibutuhkan

Periksa lebih dulu apa yang sudah ada (1.3), lalu lengkapi seperlunya:

1. Pengelolaan komponen gaji: buat/ubah/nonaktifkan komponen dengan metadata 4.1. Pratinjau posisi baris di slip.
2. Input nominal komponen per pegawai (rentang berlaku, jenis nominal/persen, catatan).
3. Master Grade (4.4) dan pemilihan grade di form jabatan serta override di form pegawai.
4. Master jenis kepegawaian dengan `appliesBpjs`.
5. Pengaturan payroll: kelas risiko JKK, tampilkan info bank, catatan kaki, plus manajemen tarif berversi (4.2).
6. Validasi form dengan pesan bahasa Indonesia yang jelas. Perubahan sensitif masuk audit log.

---

## 7. Cetak dan PDF

### 7.1 Tahap 1: cetak browser dari route cetak

- `@page { size: A4 portrait; margin: 10–12mm }`. Isi utama harus muat **satu halaman** untuk kasus wajar (bulanan, hingga jumlah baris tambahan yang ditetapkan di 3.3).
- Lampiran timesheet pada halaman berikutnya (`break-before: page`), hanya jika ada data.
- `print-color-adjust: exact` hanya untuk elemen yang memang perlu (garis aksen, tint header), bukan blok warna besar.
- Hapus CSS cetak lama yang bergantung struktur modal. Sisakan hanya `@media print` untuk route cetak dan dokumen.
- Uji manual: Chrome, Edge, Safari bila memungkinkan, dengan dan tanpa "Background graphics", dengan banner dan tanpa banner, nama panjang, banyak komponen tambahan, per jam dengan 30+ catatan.

### 7.2 Tahap 2 (opsional, hanya jika disetujui): PDF di server

- Hanya dikerjakan jika hasil 1.2 menunjukkan Chromium/Puppeteer realistis di Docker/VPS. Pendekatan: Puppeteer membuka **route cetak yang sama**, hasil disimpan ke `pdfKey` saat publish dan disajikan lewat endpoint terproteksi.
- Jangan menulis ulang tata letak di pustaka PDF lain. Template harus tetap satu sumber.
- Jika tidak realistis, catat di analisis dan berhenti di tahap 1.

---

## 8. Urutan pekerjaan dan kriteria selesai

| Fase | Isi | Kriteria selesai |
| --- | --- | --- |
| 0 | Analisis repo + skills `.agents` (bagian 1) | `PAYSLIP_REDESIGN_ANALYSIS.md` selesai; perbedaan dengan spesifikasi dilaporkan; menunggu persetujuan bila ada konflik besar |
| 1 | Skema: 4.1–4.5 + migrasi + seed (komponen pinned, tarif, kelas risiko) | Migrasi berjalan di database kosong dan di salinan data; tidak ada perubahan angka slip lama |
| 2 | Engine: 5.1–5.6 + test 5.8 | Seluruh test hijau; invarian lulus; Take Home Pay kasus lama tidak berubah |
| 3 | `PayslipDocument` + builder data + renderer legacy | Snapshot test lulus untuk semua skenario di 5.8 |
| 4 | Portal pegawai, route cetak, perbaikan halaman daftar (6.3–6.4); admin dan pratinjau settings memakai komponen yang sama (6.1) | Tiga tempat tampil identik; tidak ada `decryptField` di klien |
| 5 | UI admin (6.7): komponen, grade, jenis kepegawaian, tarif | CRUD berfungsi; komponen baru langsung muncul di slip tanpa ubah kode |
| 6 | Cetak A4 (7.1) dan evaluasi PDF server (7.2) | Satu halaman A4 untuk kasus wajar; lampiran terpisah; uji manual terdokumentasi |
| 7 | Rapikan: hapus kode lama (modal cetak lama, CSS cetak lama, kotak natura), dokumentasi pendek untuk HR | Tidak ada referensi mati; lint, typecheck, dan test bersih |

Setiap fase selesai ditutup dengan ringkasan singkat perubahan dan hal yang perlu diputuskan manusia.

---

## 9. Hal yang tidak boleh dilakukan

- Mengubah rumus TER atau Pasal 17 di luar yang disebut di 5.4–5.5.
- Menghitung ulang atau mengubah angka slip yang sudah `PUBLISHED`/`LOCKED`.
- Menaruh tarif BPJS, batas upah, atau daftar nama tunjangan sebagai konstanta di kode.
- Mencocokkan logika bisnis dengan teks label.
- Memanggil dekripsi atau mengakses secret di komponen klien.
- Menebak definisi bisnis yang belum final. Jadikan konfigurasi dan tandai sebagai asumsi.
- Menambah ketergantungan besar (pustaka PDF/Chromium) tanpa persetujuan.

---

## 10. Asumsi terbuka (tandai di analisis, jangan dikunci)

Semuanya harus bisa diubah admin tanpa deploy:

1. Kelas risiko JKK PSPK: default "sangat rendah" (0,24%), perlu konfirmasi.
2. Komponen mana yang tergolong tunjangan tetap (masuk dasar BPJS): default Jabatan dan Komunikasi masuk; Harian tidak.
3. Definisi Tunjangan Harian (nominal tetap atau nominal per hari × jumlah hari): saat ini hanya nominal yang diinput, tanpa hitungan otomatis.
4. Daftar Grade dan apakah rentang gaji per grade dipakai untuk validasi (saat ini tidak ada validasi).
5. Pembulatan iuran BPJS per baris.
6. Jenis kepegawaian mana yang kena BPJS otomatis (default: Permanent dan Kontrak ya; Freelance dan Tenaga Ahli tidak).
7. Apakah rekening pembayaran tetap tampil di slip (default tampil).

Semua keputusan di atas dikonfirmasi PMO dan dapat diubah dari UI setelah sistem selesai.
