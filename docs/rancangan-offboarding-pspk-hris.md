# Rancangan Fitur Offboarding Karyawan, PSPK HRIS

Versi 1.3, 18 Desember 2026. Menggantikan versi 1.2 (perubahan v1.3: pencabutan akses dipisah dari penutupan kasus, tombol Lewati dengan alasan, Admin IT mengonfirmasi akun dan kredensial, ganti Tolak menjadi Catat keberatan, watermark pratinjau).

Dokumen ini adalah **spesifikasi**. Langkah pengerjaan per task ada di
[docs/superpowers/plans/2026-12-18-offboarding-karyawan.md](superpowers/plans/2026-12-18-offboarding-karyawan.md).

Tanda **[ASUMSI]** berarti belum dikonfirmasi PSPK. Daftar ada di bagian 15.

---

## 1. Tujuan dan prinsip

PSPK adalah yayasan nirlaba berskala kecil sampai menengah. Jumlah staf mengikuti proyek, dan ada karyawan serta konsultan. Karena itu fitur ini dibuat **lengkap tetapi sederhana**:

- Mengganti formulir kertas HR (pengajuan, serah terima, Exit Clearance, umpan balik, exit interview).
- Mencegah risiko nyata: aset tidak kembali, akun tidak dicabut, pekerjaan tidak diserahterimakan, HR lupa menonaktifkan.
- Tidak membangun hal yang belum diminta (konfigurator template, resign massal, laporan analitik, watermark pada file).

## 2. Ruang lingkup

**Termasuk:** pengajuan resign, persetujuan atasan dan HR, serah terima, checklist fasilitas, umpan balik, exit interview, pengesahan, penonaktifan otomatis, cetak PDF, pengingat kontrak, entri data historis.

**Tidak termasuk (fase lanjutan, dicatat di `docs/OPEN_QUESTIONS.md`):** hak akhir (gaji prorata, sisa cuti, kompensasi PKWT, PPh 21 masa terakhir), surat keterangan kerja (paklaring), resign massal, laporan alasan keluar, watermark pada file unggahan, pengingat H-7/H-1 offboarding, template tugas yang bisa diatur HR.

Modul payroll tidak diubah. Dampaknya hanya ditampilkan sebagai peringatan ke HR.

## 3. Aktor dan hak akses

Sistem punya 5 role: `super_admin`, `admin_hr`, `admin_it`, `manager`, `staff`. **Tidak ada role baru.** Hak akses offboarding ditentukan oleh **relasi data** per kasus, ditambah 4 permission.

| Aktor | Cara ditentukan | Bisa melakukan |
|---|---|---|
| Karyawan | `Employee.userId` = pengguna login (role apa pun yang punya `hris.offboarding.request:own`) | Ajukan, batalkan, isi serah terima, umpan balik, exit interview |
| Atasan | `Employee.managerId` = karyawan login. **Bukan** dari role `manager`; atasan yang ber-role `staff` tetap sah | Konfirmasi atau catat keberatan, verifikasi serah terima, lihat checklist |
| HR | Permission `hris.offboarding.manage:all` (`admin_hr`, `super_admin`) | Semua, kecuali kasus miliknya sendiri |
| Pengesah | `OffboardingCase.finalApproverId`, hanya untuk kasus itu | Setujui atau kembalikan di status Menunggu Pengesahan |
| Admin IT | Permission `hris.offboarding.clearance_it:all` | Mengonfirmasi item kredensial dan akun kantor lewat halaman "Tugas IT". Hanya melihat item IT, bukan isi kasus |

### Permission baru (`packages/rbac/src/permissions.ts`)

| Permission | Diberikan ke | Fungsi |
|---|---|---|
| `hris.offboarding.request:own` | `staff`, `manager`, `admin_hr`, `admin_it` | Mengajukan dan mengelola kasus milik sendiri |
| `hris.offboarding.manage:all` | `admin_hr` (`super_admin` otomatis) | Mengelola semua kasus |
| `sysmgmt.asset.return:all` | `admin_hr` (`super_admin` otomatis) | Mengonfirmasi pengembalian aset (Opsi B). Tidak bisa mengubah atau menghapus aset |
| `hris.offboarding.clearance_it:all` | `admin_it` (`super_admin` otomatis) | Mengonfirmasi item kredensial dan akun kantor. Tidak memberi akses ke data kasus lain |

Semua pemeriksaan hak akses **wajib di server**. Menyembunyikan menu atau tombol bukan kontrol akses.

### Aturan konflik kepentingan
- Tidak ada yang boleh memproses kasus miliknya sendiri (karyawan = pelaku aksi).
- Jika pemohon adalah HR, kasus harus diproses HR lain, dan mode pengesahan wajib `DELEGATED` dengan pengesah selain dirinya.
- Pengesah tidak boleh pemohon.
- Jika pemohon tidak punya atasan (`managerId` kosong), langkah atasan dilewati dan kasus langsung `PENDING_HR`, dengan penanda untuk HR.

### Kerahasiaan

| Data | Karyawan | Atasan | HR | Pengesah |
|---|---|---|---|---|
| Status, tanggal, alasan singkat, surat resign | Ya | Ya | Ya | Ya |
| Serah terima | Ya | Ya | Ya | Ya |
| Checklist fasilitas | Ya | Lihat | Ya | Lihat |
| Umpan balik | Ya | **Tidak** | Ya | Ya |
| Exit interview (jawaban karyawan) | Ya | **Tidak** | Ya | **Tidak** |
| Catatan pewawancara | **Tidak** | **Tidak** | Ya | **Tidak** |

Aturan ditegakkan di **query**: query untuk atasan tidak pernah memuat umpan balik dan exit interview, sehingga tidak bisa bocor lewat API. PDF Exit Clearance yang diunduh atasan tidak memuat umpan balik. Notifikasi tidak memuat alasan resign atau jawaban wawancara.

## 4. Alur dan status

```
Karyawan ajukan -> PENDING_MANAGER
  -> PENDING_HR
  -> IN_PROGRESS        (serah terima, fasilitas, umpan balik, exit interview)
  -> PENDING_APPROVAL   (hanya jika mode pengesahan DELEGATED)
  -> APPROVED           (disahkan; menunggu tanggal terakhir bekerja)
  -> COMPLETED          (akses sudah dicabut DAN semua syarat selesai atau dilewati)
Cabang: REJECTED (tidak dipakai untuk resign, lihat bagian 4.1), CANCELLED
```

Dua hal berjalan terpisah:
- **Pencabutan akses dan status karyawan** terjadi otomatis setelah tanggal terakhir bekerja, tidak menunggu kelengkapan (`exitAppliedAt`).
- **Penutupan kasus** (`COMPLETED`) menunggu pengesahan dan kelengkapan, atau HR melewatinya dengan alasan.

| Dari | Aksi | Oleh | Ke | Syarat |
|---|---|---|---|---|
| (baru) | Ajukan | Karyawan atau HR | PENDING_MANAGER (atau PENDING_HR jika tanpa atasan) | Tidak ada kasus aktif lain |
| PENDING_MANAGER | Konfirmasi | Atasan | PENDING_HR | |
| PENDING_MANAGER | Catat keberatan | Atasan | PENDING_HR | Catatan wajib. Kasus tetap lanjut, keberatan tampil ke HR dan tidak menahan karyawan |
| PENDING_HR | Setujui | HR | IN_PROGRESS | Checklist dibuat otomatis, HR memilih versi formulir |
| PENDING_HR | Ubah tanggal terakhir | HR | PENDING_HR | Alasan wajib. Karyawan dan atasan diberi tahu. Tetap tunduk aturan 30 hari kecuali dikecualikan |
| IN_PROGRESS | Ajukan pengesahan, mode `DELEGATED` | HR | PENDING_APPROVAL | Semua syarat siap, pengesah dipilih |
| IN_PROGRESS | Sahkan langsung, mode `HR_DIRECT` | HR | APPROVED | Semua syarat siap. Catatan **opsional** |
| PENDING_APPROVAL | Setujui | Pengesah | APPROVED | |
| PENDING_APPROVAL | Kembalikan | Pengesah | IN_PROGRESS | Catatan wajib |
| PENDING_APPROVAL | Tarik kembali | HR | IN_PROGRESS | Untuk mengganti pengesah |
| IN_PROGRESS, PENDING_APPROVAL, APPROVED | Cabut akses otomatis | Sistem (cron) | status tidak berubah, `exitAppliedAt` terisi | Hari ini lewat tanggal terakhir bekerja. Tidak menunggu kelengkapan |
| APPROVED | Tutup kasus otomatis | Sistem (cron) atau HR | COMPLETED | `exitAppliedAt` terisi dan syarat siap |
| IN_PROGRESS, PENDING_APPROVAL, APPROVED | Nonaktifkan sekarang | HR | status tidak berubah, `exitAppliedAt` terisi | Tombol manual sebelum tanggal terakhir, alasan opsional |
| PENDING_MANAGER, PENDING_HR, IN_PROGRESS | Batalkan | Karyawan atau HR | CANCELLED | Alasan wajib |
| PENDING_APPROVAL, APPROVED | Batalkan | HR | CANCELLED | Alasan wajib |

### 4.1 Tolak diganti Catat keberatan (perlu konfirmasi HR)
Pengunduran diri adalah hak pekerja dengan pemberitahuan tertulis 30 hari, sehingga sistem **tidak menyediakan tombol Tolak untuk resign**. Atasan memilih Konfirmasi atau Catat keberatan (kasus tetap lanjut). HR dapat mengubah tanggal terakhir dengan alasan, atau membatalkan atas permintaan karyawan. Status `REJECTED` tetap ada di data tetapi tidak dipakai untuk `RESIGNATION`. Jika HR atau penasihat hukum PSPK memastikan penolakan memang boleh, tombol Tolak dapat diaktifkan tanpa perubahan skema (bagian 15, nomor 7).

### Syarat siap (`getOffboardingReadiness`)
Syarat siap dipakai untuk **mengajukan pengesahan** dan **menutup kasus**. Syarat ini **tidak** menunda pencabutan akses. Setiap syarat terpenuhi jika selesai **atau dilewati HR dengan alasan**:
1. Serah terima: minimal 1 baris dan semua `VERIFIED`, atau HR memilih "Tidak ada serah terima".
2. Fasilitas: semua item `DONE` atau `NOT_APPLICABLE` (HR boleh menandai `NOT_APPLICABLE` dengan catatan).
3. Umpan balik terisi, atau dilewati HR.
4. Exit interview: dikirim karyawan dan diselesaikan HR, atau dilewati HR.

**Lewati dengan alasan:** hanya HR, alasan wajib, tersimpan (siapa, kapan, alasan), tampil di riwayat dan PDF ("Dilewati oleh HR: {alasan}"). Dipakai misalnya jika karyawan menolak mengisi, tidak bisa dihubungi, atau memang tidak punya serah terima. Dengan begitu kasus tidak pernah macet.

**Peringatan** (HR harus mengonfirmasi, tidak memblokir), lihat bagian 11.

### Pengesahan
HR memilih salah satu mode **saat mengajukan pengesahan**:
- `DELEGATED` (default): HR memilih satu karyawan berakun sebagai pengesah. Daftar kandidat disaring dan diurutkan: departemen bertipe `LEADERSHIP` atau `GOVERNANCE`, lalu karyawan tanpa atasan yang punya bawahan, lalu `isUnitHead`, lalu pencarian bebas. Pilihan terakhir HR menjadi default berikutnya.
- `HR_DIRECT`: HR mengesahkan sendiri, mis. karena pimpinan sudah setuju di luar sistem. Catatan opsional. Riwayat mencatat "Disahkan langsung oleh HR (nama)".

Tidak ada role Direktur. Pengesah hanya berhak atas kasus yang ditugaskan.

### Pencabutan akses otomatis dan penutupan kasus
Cron harian (dini hari, supaya karyawan tetap bisa bekerja di hari terakhir; zona waktu **[ASUMSI]** Asia/Jakarta) menjalankan dua langkah:

1. **Pencabutan akses.** Untuk kasus `IN_PROGRESS`, `PENDING_APPROVAL`, atau `APPROVED` yang tanggal terakhir bekerjanya **sudah lewat** dan `exitAppliedAt` masih kosong: jalankan mesin penonaktifan (status karyawan, `endDate`, kontrak, riwayat jabatan, login nonaktif, sesi dihapus), isi `exitAppliedAt`, audit pelaku "Sistem". **Tidak menunggu pengesahan atau kelengkapan.** Karyawan yang menolak mengisi atau menghilang tidak membuat akunnya tetap aktif.
2. **Penutupan kasus.** Kasus `APPROVED` dengan `exitAppliedAt` terisi dan syarat siap (termasuk yang dilewati) menjadi `COMPLETED`. Jika belum lengkap, kasus ditandai "Akses dicabut, menunggu kelengkapan", HR dan atasan diberi notifikasi yang menyebut apa yang kurang (maksimal sekali per hari). HR dapat melengkapi, melewati dengan alasan, atau mengesahkan sesuai mode.

Kasus yang tanggalnya sudah lewat tetapi masih `PENDING_MANAGER` atau `PENDING_HR` **tidak** dicabut otomatis (HR belum menerima kasusnya). HR mendapat notifikasi mendesak setiap hari sampai ditangani.

Idempoten: langkah 1 memakai `where: { id, exitAppliedAt: null }`, langkah 2 memakai `where: { id, status: "APPROVED" }`. Jika cron tidak berjalan, dashboard HR menampilkan kasus yang tanggalnya sudah lewat tetapi belum selesai. Tombol "Nonaktifkan sekarang" tetap ada sebagai jalur manual sebelum tanggal terakhir.

Pada langkah 1, item checklist "Akun HRIS" otomatis `DONE` (dilakukan sistem).

### Sinkronisasi
- Satu sumber data: `OffboardingCase`. Tidak ada salinan status di tempat lain.
- Setiap aksi, dalam satu transaksi: ubah status dengan pengecekan status asal, tulis `OffboardingEvent` dan audit log. Notifikasi dan `revalidatePath` dikirim setelahnya.
- Layar terbuka diperbarui lewat refetch saat tab fokus.

## 5. Aturan 30 hari

- Berlaku untuk `RESIGNATION`: `requestedLastDate >= tanggal pengajuan + 30 hari kalender`.
- Tidak berlaku untuk `CONTRACT_END` dan `RETIREMENT` **[ASUMSI]**.
- Date picker menonaktifkan tanggal yang tidak memenuhi dan menampilkan "Paling cepat {tanggal}". Server menolak tanggal yang tidak memenuhi.
- **Pengecualian:** hanya HR (`manage:all`). Alasan wajib. Disimpan: `noticeWaivedById`, `noticeWaivedAt`, `noticeWaiverReason`. Atasan mendapat notifikasi dan pengecualian tampil di riwayat.
- HR yang membuat kasus atas nama karyawan juga terkena aturan ini, kecuali memakai pengecualian.
- Peringatan ke HR (teks, bukan blokir): kolom **ikatan dinas** (`hasServiceBond`); resign dari karyawan berkontrak PKWT: "Periksa klausul kontrak dan kompensasi PKWT".

## 6. Formulir

### 6.1 Pengajuan
Otomatis (read-only): nama, NIP, unit kerja, atasan, tanggal bergabung, lama bekerja.
Diisi: tanggal terakhir bekerja, alasan singkat (wajib), surat resign (PDF, JPG, PNG, maksimal 5 MB).
Keterangan di bawah alasan: "Dibaca oleh atasan dan HR. Alasan rinci diisi di exit interview yang hanya dibaca HR."

### 6.2 Alasan berhenti (exit interview, pilih satu)
A.1 Pengembangan karir; A.2 Penghasilan lebih tinggi; B.1 Tidak puas terhadap atasan langsung; B.2 Jenis pekerjaan; B.3 Kebijaksanaan yayasan; B.4 Pola kepemimpinan; B.5 Mutasi/rotasi; B.6 Lingkungan kerja; C.1 Meneruskan pendidikan; C.2 Tanggung jawab keluarga; C.3 Masalah kesehatan; C.4 Kembali ke kampung halaman; C.5 Jarak tempat kerja; D.1 Berakhirnya PKWT; D.2 Pensiun.

### 6.3 Serah terima
Tabel yang barisnya bisa ditambah.

| Kolom | Versi Karyawan | Versi Konsultan |
|---|---|---|
| Subjek | User terkait | Nama project |
| Penanggung jawab | tidak ada | Project Leader |
| Pekerjaan | Job desc | Job desc pada project |
| Output, Lokasi, Tindak lanjut | sama | sama |
| Penerima | karyawan (opsional) | karyawan (opsional) |

Status baris: `DRAFT`, `SUBMITTED`, `VERIFIED`, `REVISION` (catatan atasan wajib). HR dapat memilih "Tidak ada serah terima" (alasan wajib) atau memverifikasi sendiri jika atasan tidak ada atau tidak merespons. Versi default Karyawan. HR dapat mengganti ke Konsultan saat menyetujui, tidak bergantung jenis kontrak.

### 6.4 Fasilitas
Dibuat otomatis saat HR menyetujui (`PENDING_HR` ke `IN_PROGRESS`):

| Sumber | Item | Selesai jika |
|---|---|---|
| `AssetAssignment` dengan `returnedAt = null` | Satu per aset (tag, nama, serial) | HR mengonfirmasi kembali dan mengisi kondisi |
| `Credential` dengan `picEmployeeId` = karyawan | Satu per kredensial, **hanya judul** | **Admin IT** mengonfirmasi bahwa PIC sudah dialihkan dan password sudah diganti (di luar sistem ini) |
| Template tetap | Akun login komputer, email kantor | **Admin IT** mengonfirmasi akun sudah dicabut |
| Template tetap | Akun HRIS | Otomatis `DONE` saat sistem mencabut akses |
| Manual | Item tambahan HR, termasuk lisensi perangkat lunak | HR mengonfirmasi. Item bertanda "Tugas IT" dikonfirmasi Admin IT |

Kolom: detail, PIC, waktu selesai, catatan, status (`PENDING`, `DONE`, `NOT_APPLICABLE`), dan `responsible` (`HR` atau `IT`). Tombol konfirmasi menyimpan siapa dan kapan. Admin IT hanya bisa mengonfirmasi item `responsible = IT`, lewat halaman **Tugas IT** (daftar ringkas: nama karyawan, tanggal terakhir, judul item). HR bisa menandai item IT sebagai `NOT_APPLICABLE` dengan alasan jika IT tidak tersedia, dan tercatat di riwayat.

**Pengembalian aset (Opsi B):** HR memakai permission `sysmgmt.asset.return:all`. Dalam satu transaksi: isi `returnedAt` dan `conditionIn`, ubah `Asset.status` menjadi `IN_STOCK`, `MAINTENANCE`, atau `LOST`. Logika check-in di sysmgmt dipindah ke fungsi bersama di `@pspk/db` agar kedua app memakai kode yang sama.

**Keamanan:** password tidak pernah disimpan, ditampilkan, atau dikirim. `passwordEnc` tidak boleh ikut di query mana pun.

### 6.5 Umpan balik
1. Selama bekerja bersama PSPK, apa saja pembelajaran yang Anda dapatkan, yang membantu perjalanan karir selanjutnya?
2. Hal apa yang perlu ditingkatkan oleh PSPK sebagai organisasi profesional dengan misi advokasi kebijakan pendidikan?

### 6.6 Exit interview
Karyawan mengisi kode alasan, penjelasan terperinci (wajib), dan saran. HR mengisi jadwal, pewawancara, catatan, lalu menekan "Selesaikan wawancara", atau "Lewati dengan alasan" jika karyawan tidak mengisi. Setelah itu jawaban terkunci. Peringatan ke HR jika jadwal wawancara lebih dari H-3 sebelum tanggal terakhir bekerja.

## 7. Jenis kasus dan label

`OffboardingType`: `RESIGNATION`, `CONTRACT_END`, `RETIREMENT`.

| Tipe | Status karyawan setelah selesai | Label tampilan |
|---|---|---|
| RESIGNATION | `RESIGNED` | Mengundurkan Diri |
| CONTRACT_END | `TERMINATED` | Kontrak Berakhir |
| RETIREMENT | `TERMINATED` | Pensiun |
| (tanpa kasus, entri historis `RESIGNED`) | `RESIGNED` | Mengundurkan Diri |
| (tanpa kasus, `TERMINATED`) | `TERMINATED` | Diberhentikan |

Label diambil dari tipe kasus, bukan dari enum status. Kontrak habis **tidak** menonaktifkan karyawan otomatis. HR harus membuat kasus `CONTRACT_END` secara manual.

## 8. Hubungan dengan fitur Nonaktifkan yang sudah ada

Fungsi di `employee.service.ts` (`updateEmployee`, `deleteEmployee`, `reactivateEmployee`) tetap ada. Aturan agar tidak tabrakan:

1. **Satu mesin.** Logika penonaktifan diekstrak menjadi `applyEmployeeExit(tx, params)` yang menerima `status`, `lastWorkingDate`, `contractOutcome`, dan `caseId` opsional. Jalur lama dan jalur offboarding memanggil fungsi yang sama (nonaktif akun, hapus sesi, kontrak, riwayat jabatan, notifikasi Admin IT, audit). Mesin memakai tanggal terakhir bekerja, bukan `new Date()`.
2. **Dua jalur.** Offboarding untuk resign, pensiun, kontrak berakhir. Nonaktifkan langsung tetap untuk keadaan khusus (diberhentikan, meninggal, salah data), hanya status `TERMINATED`, alasan wajib.
3. **Penjaga.** Jika karyawan punya kasus aktif, Nonaktifkan langsung dan perubahan status ke RESIGNED/TERMINATED di form edit ditolak dengan pesan dan tautan ke kasus.
4. **Entri historis lewat form edit.** `RESIGNED` atau `TERMINATED` di form edit hanya boleh jika: pelaku HR, tanggal terakhir bekerja terisi dan **sudah lewat**, dan tidak ada kasus aktif. Dicatat di audit log sebagai "Entri historis". Tidak membuat checklist atau exit interview. Jika tanggal hari ini atau ke depan: wajib lewat menu Offboarding.
5. **Reaktivasi** (`reactivateEmployee`) tidak berubah.

## 9. Data (skema `hris`, migrasi aditif)

Enum baru: `OffboardingStatus` (PENDING_MANAGER, PENDING_HR, IN_PROGRESS, PENDING_APPROVAL, APPROVED, COMPLETED, REJECTED, CANCELLED), `OffboardingType`, `OffboardingTemplate` (EMPLOYEE, CONSULTANT), `ApprovalMode` (DELEGATED, HR_DIRECT), `ExitReason` (15 kode bagian 6.2), `HandoverStatus`, `ClearanceStatus`, `ClearanceSource` (ASSET, CREDENTIAL, ACCOUNT, MANUAL), `ClearanceResponsible` (HR, IT).

Model baru: `OffboardingCase`, `HandoverItem`, `ClearanceItem`, `ExitInterview`, `OffboardingDocument`, `OffboardingEvent`.

Kolom khusus `OffboardingCase` dibanding v1.1:
- `approvalMode ApprovalMode?`, `finalApproverId`, `finalApprovedById`, `finalApprovedAt`, `finalApprovalNote`
- `noticeWaivedById`, `noticeWaivedAt`, `noticeWaiverReason`
- `hasServiceBond Boolean @default(false)`
- `managerSkipped Boolean @default(false)`
- `attentionNotifiedAt DateTime?` (membatasi notifikasi "perlu tindakan" sekali per hari)
- `exitAppliedAt DateTime?` (akses sudah dicabut dan status karyawan sudah berubah)
- `managerObjectionNote String?`
- `feedbackSkippedReason`, `feedbackSkippedById`, `feedbackSkippedAt`; `interviewSkippedReason`, `interviewSkippedById`, `interviewSkippedAt`; `handoverSkippedReason`, `handoverSkippedById`, `handoverSkippedAt`
- `HR_DIRECT`: `finalApprovalNotifyEmployeeId` (opsional, karyawan yang diberi tahu)
- `approverManagerId`, `hrDecidedById/At`, `managerDecidedById/At`, `completedById/At`, `requestedLastDate`, `reasonNote`, `feedbackLearning`, `feedbackImprovement`

SQL manual di migrasi (satu kasus aktif per karyawan):

```sql
CREATE UNIQUE INDEX offboarding_one_active_case
ON hris.offboarding_cases (employee_id)
WHERE status NOT IN ('COMPLETED', 'REJECTED', 'CANCELLED');
```

`*ById` dan `actorId` berisi `User.id`, kecuali `approverManagerId`, `finalApproverId`, dan `receiverId` yang berisi `Employee.id`. Migrasi hanya menambah tabel, tidak mengubah kolom lama. Kategori notifikasi `OFFBOARDING` tidak perlu migrasi karena kolomnya string.

## 10. Halaman

| Halaman | Path | Pengguna | Isi |
|---|---|---|---|
| Resign Saya | `/resign-saya` | Semua pemilik akun berprofil karyawan | Ajukan, stepper, serah terima, umpan balik, exit interview, fasilitas (lihat), batalkan, riwayat |
| Persetujuan Offboarding | `/persetujuan-offboarding` | Atasan dan pengesah (menu tampil hanya jika ada tugas) | Pengajuan bawahan, verifikasi serah terima, tugas pengesahan |
| Offboarding | `/offboarding` | HR | Daftar kasus, filter, pencarian, sisa hari, penanda perlu tindakan, buat kasus |
| Detail Kasus | `/offboarding/[id]` | HR | Tab: Ringkasan, Serah Terima, Fasilitas, Exit Interview, Dokumen, Riwayat |
| Tugas IT | `/offboarding/tugas-it` | Admin IT (`clearance_it:all`) | Item kredensial dan akun yang menunggu konfirmasi |

Stepper: Diajukan, Atasan, HR, Proses, Pengesahan, Selesai. Label status: Menunggu Atasan, Menunggu HR, Sedang Diproses, Menunggu Pengesahan, Disetujui, Selesai, Ditolak, Dibatalkan.

Setiap halaman punya keadaan loading, kosong, dan error (dengan tombol coba lagi). Aksi setujui, tolak, batalkan, nonaktifkan memakai dialog konfirmasi. Form panjang menyimpan draft. Tombol dikunci saat proses berjalan. Di layar kecil tabel serah terima menjadi kartu. Target sentuh minimal 44px.

### Helper (pemandu proses)
- **Karyawan:** kartu "Langkah berikutnya" (satu hal yang harus dilakukan dan siapa yang ditunggu), saran tanggal "Paling cepat {tanggal}", indikator kelengkapan ("Serah terima 2 dari 3 baris selesai"), contoh isi pada kolom serah terima.
- **Atasan:** kartu ringkas (nama, tanggal terakhir, sisa hari), tombol Konfirmasi dan Catat keberatan, tombol cepat Verifikasi dan Minta Revisi.
- **HR:** panel "Siap atau belum" dengan centang atau silang dan tautan ke bagian yang kurang; penanda warna di daftar (terlambat, perlu tindakan, menunggu siapa dan berapa hari); tombol **Ingatkan** (sekali per hari per kasus); pemilih pengesah dengan rekomendasi; panel peringatan dampak; keterangan "akan dinonaktifkan otomatis pada {tanggal}".
- **Umum:** keterangan singkat di tiap langkah dalam Bahasa Indonesia baku.

## 11. Peringatan dampak untuk HR

Ditampilkan sebagai panel peringatan (konfirmasi, bukan blokir) pada detail kasus dan sebelum Nonaktifkan:

| Area | Peringatan | Tindakan |
|---|---|---|
| Bawahan (`directReports`) aktif | Bawahan tanpa atasan | HR memilih atasan pengganti |
| `TimesheetReviewer` berstatus PENDING | Timesheet macet | Alihkan reviewer |
| Cuti PENDING miliknya atau yang harus ia setujui | Pengajuan macet | Alihkan atau tutup |
| Review kinerja dan reviewer lamaran | Penilaian macet | Alihkan |
| Payroll bulan terakhir | Hak akhir belum diproses | Tautan ke payroll. Payroll sudah menyertakan karyawan nonaktif yang `endDate`-nya di periode, jadi `endDate` wajib terisi |
| Ikatan dinas, PKWT yang resign | Periksa kontrak | Teks peringatan |
| Exit interview terlambat | Jadwal lewat H-3 | Atur ulang jadwal |
| Lisensi perangkat lunak | Tidak ada relasi karyawan | Item manual di checklist |

## 12. Notifikasi

Kategori baru `OFFBOARDING`. Tipe `ACTION_REQUIRED` untuk yang perlu tindakan. Isi tidak memuat alasan resign atau jawaban wawancara.

| Kejadian | Penerima |
|---|---|
| Pengajuan baru | Atasan dan HR |
| Atasan konfirmasi atau catat keberatan | Karyawan dan HR |
| HR menerima kasus atau mengubah tanggal | Karyawan dan atasan |
| Pengecualian 30 hari | Atasan |
| Serah terima dikirim atau perlu revisi | Atasan atau karyawan |
| Jadwal wawancara | Karyawan dan pewawancara |
| Siap disahkan | Pengesah |
| Disetujui dan selesai | Karyawan, atasan, HR |
| Kasus masuk tahap fasilitas (item IT dibuat) | Admin IT (nama karyawan, tanggal terakhir, judul item, tanpa password) |
| Item IT belum dikonfirmasi pada tanggal terakhir | Admin IT dan HR |
| HR mengesahkan langsung (`HR_DIRECT`) | Karyawan pilihan HR (opsional, mis. pimpinan), isi: nama karyawan dan tanggal |
| Atasan mencatat keberatan | HR |
| Karyawan dinonaktifkan | Admin IT (sudah ada) |
| Kasus perlu tindakan pada tanggal terakhir | HR dan atasan |
| Tombol Ingatkan | Orang yang sedang ditunggu |

### Pengingat kontrak (cron yang sama)
Pada H-60, H-30, dan H-7 sebelum `endDate` kontrak aktif, kirim ke HR: nama, tanggal berakhir, dan pilihan **Perpanjang** atau **Mulai Offboarding**. Berhenti jika sudah ada kasus `CONTRACT_END` aktif untuk karyawan itu (digantikan alur offboarding). Dashboard HR memuat widget "Kontrak akan berakhir" dan penanda "Perlu tindakan" untuk kontrak yang sudah lewat padahal karyawan masih aktif. Pengiriman idempoten dengan pengecekan notifikasi yang sama pada hari itu.

## 13. Dokumen dan PDF

- File disimpan lewat `@pspk/storage` dengan kunci `offboarding/{caseId}/...`. Akses hanya lewat endpoint `/api/documents/[...path]` yang diperluas dengan pemeriksaan hak akses: HR, pemilik kasus, atasan pemilik, pengesah.
- Format PDF, JPG, PNG, maksimal 5 MB. Periksa isi file (magic bytes), bukan hanya ekstensi. PDF terenkripsi atau rusak ditolak dengan pesan jelas.
- **Watermark hanya di pratinjau.** Pratinjau surat resign di halaman memakai lapisan teks miring semi-transparan (CSS, tanpa dependensi, `pointer-events: none`) sesuai status: MENUNGGU PERSETUJUAN, DISETUJUI {tanggal}, DIBATALKAN. File asli dan hasil unduhan **tidak bertanda**. Watermark pada file unduhan ditunda. Status juga tampil sebagai badge dan baris status di PDF cetak.
- PDF cetak dengan `pdfkit` (sudah terpasang): Exit Clearance (versi Karyawan atau Konsultan, tanpa umpan balik untuk atasan) dan Formulir Exit Interview. Kolom tanda tangan diisi nama, jabatan, dan waktu persetujuan. Tidak ada dependensi baru.

## 14. Validasi, keamanan, dan kriteria selesai

- Validasi dengan Zod di server. Karyawan hanya mengakses kasus miliknya, atasan hanya bawahannya, pengesah hanya kasus yang ditugaskan.
- Perubahan status memakai pengecekan status asal. Aksi penting dalam transaksi.
- Semua aksi tercatat di `OffboardingEvent` dan audit log.
- Data sensitif tidak masuk log dan tidak masuk URL.

**Kriteria selesai:**
- [x] Pengajuan kurang dari 30 hari ditolak server, kecuali pengecualian HR dengan alasan
- [x] Pengajuan langsung tampil di atasan dan HR dengan status yang sama
- [x] Dua kasus aktif untuk satu karyawan ditolak (indeks unik dan pengecekan aplikasi)
- [x] Atasan tidak bisa membaca umpan balik dan exit interview, termasuk lewat API
- [x] Pengesah hanya bisa membuka kasus yang ditugaskan
- [x] Tidak ada yang bisa memproses kasus sendiri
- [x] Aset yang dipinjam otomatis masuk checklist dan HR bisa mengembalikannya tanpa bisa mengedit aset
- [x] Password tidak muncul di respons mana pun
- [x] Mode HR_DIRECT dan DELEGATED berjalan dan tercatat di riwayat
- [x] Setelah tanggal terakhir bekerja, akses dicabut otomatis walau umpan balik, exit interview, atau serah terima belum lengkap
- [x] HR dapat melewati umpan balik, exit interview, dan serah terima dengan alasan tertulis, tercatat di riwayat
- [x] Admin IT dapat mengonfirmasi item kredensial dan akun, dan tidak bisa mengubah item lain
- [x] Atasan tidak memiliki tombol Tolak untuk resign
- [x] Pencabutan akses dan penutupan kasus idempoten (cron dua kali, satu efek)
- [x] Setelah dinonaktifkan karyawan tidak bisa login dan sesi terhapus
- [x] Entri historis hanya HR, hanya tanggal lampau, tercatat di audit
- [x] Nonaktifkan langsung dan form edit terkunci saat ada kasus aktif
- [x] Payroll, cuti, timesheet, dan aset yang sudah ada tetap normal
- [ ] Tampilan baik di mobile (360px), tablet, dan desktop *(kelas responsif sudah diterapkan; uji visual Chrome interaktif tertunda karena remote debugging Chrome lokal belum aktif — perlu pengecekan visual singkat manual)*
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` lolos

## 15. Keputusan dan asumsi

**Sudah diputuskan (termasuk v1.3):** akses dicabut otomatis terpisah dari penutupan kasus; HR dapat melewati syarat dengan alasan; Admin IT mengonfirmasi kredensial dan akun; watermark hanya pratinjau; Opsi B (HR mengembalikan aset); kontrak habis tidak otomatis nonaktif; entri historis lewat form edit hanya untuk tanggal lampau; HR boleh mengecualikan aturan 30 hari dengan alasan; kontrak berakhir dan pensiun berstatus `TERMINATED` dengan label dari tipe; pengingat kontrak H-60/H-30/H-7; penonaktifan otomatis; pengesahan opsional (`DELEGATED` default, `HR_DIRECT` dengan catatan opsional); `pdf-lib` dan `sharp` tidak dipasang dulu.

**Perlu dikonfirmasi PSPK (masuk `docs/OPEN_QUESTIONS.md`):**
1. Siapa pengesah dalam praktik (Direktur Eksekutif atau pimpinan lain).
2. Aturan 30 hari tidak berlaku untuk kontrak berakhir dan pensiun.
3. Zona waktu proses otomatis (Asia/Jakarta).
4. Cara mantan karyawan menerima slip gaji terakhir setelah akun nonaktif.
5. Aturan ikatan dinas dan kompensasi PKWT yang resign (sumber: ringkasan web, belum dikonfirmasi hukum PSPK).
6. (Terselesaikan di v1.3) Akses selalu dicabut setelah tanggal terakhir; hanya penutupan kasus yang menunggu kelengkapan.
7. **Apakah atasan atau HR boleh menolak pengunduran diri?** Rancangan memakai Catat keberatan. Konfirmasi ke HR atau penasihat hukum PSPK.
8. **Slip gaji terakhir**: putuskan sebelum fitur dipakai (lihat nomor 4). Mantan karyawan tidak dapat mengunduhnya setelah akun nonaktif.
9. Pastikan pimpinan memahami bahwa HR dapat mengesahkan langsung (`HR_DIRECT`) tanpa tanda tangan pimpinan. Sistem menyediakan pemberitahuan opsional.
