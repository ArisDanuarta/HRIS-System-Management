# Catatan Keputusan Teknis & Arsitektur (DECISIONS)

Dokumen ini mencatat keputusan penting, arsitektur, dan versi dependensi proyek.

---

## 1. Lingkungan Database Lokal (September 2026)

- **Keputusan:** Menggunakan `Postgres.app` yang sudah berjalan di port 5432 mesin pengembang, dengan database `pspk_platform`, user `pspk`, dan password `pspk_dev_password`.
- **Alasan:** Memudahkan development lokal tanpa ketergantungan Docker Desktop di mesin pengembang, sambil tetap menyediakan `docker-compose.dev.yml` dan `docker-compose.prod.yml` untuk lingkungan container/VPS.

## 2. Struktur Schema Prisma

- **Keputusan:** Menggunakan multi-file schema Prisma di `packages/db/prisma/schema/` (`base.prisma`, `core.prisma`, `hris.prisma`, `sysmgmt.prisma`).
- **Alasan:** Memisahkan concern domain secara bersih antara modul identitas & akses (`core`), kepegawaian (`hris`), dan manajemen sistem/aset (`sysmgmt`).

## 3. Autentikasi & RBAC

- **Keputusan:** Better Auth untuk identitas & sesi, sedangkan otorisasi hak akses (RBAC) murni diatur oleh `@pspk/rbac` pada application layer menggunakan pola `<modul>.<resource>.<aksi>:<scope>`.
- **Alasan:** Memberikan fleksibilitas penuh, mendukung scope (`own`, `team`, `all`), dan mencegah vendor lock-in.

## 4. UI Brand & Styling

- **Keputusan:** Tailwind CSS + custom CSS theme tokens di `packages/ui/src/brand.css`, font Google `Lora` (heading) & `Rubik` (body). Komponen antarmuka visual spesifik akan dibuat setelah hasil prompt Google Stitch AI (`md/design_stitch.md`) diserahkan oleh pengguna.

## 5. Konfigurasi Jadwal Kerja & Toleransi Keterlambatan Presensi

- **Keputusan:** Menghilangkan hardcoded jam operasional ("08:30 - 17:30" / "09:00"). Menyimpan konfigurasi jam kerja masuk, jam pulang, toleransi keterlambatan (_grace period_), dan hari kerja aktif ke dalam model `hris.work_schedule_settings` dengan relasi opsional per departemen dan flag `isDefault: true`. Perhitungan status kehadiran (`PRESENT` vs `LATE`) dikalkulasi secara dinamis di server saat `checkIn` berdasarkan waktu stempel WIB. Setiap perubahan konfigurasi oleh Admin HR atau Super Admin wajib mencatat rekam jejak audit (_audit trail_) di tabel `core.audit_logs`.
- **Alasan:** Mematuhi aturan `AGENTS.md` (Aturan 12: dilarang melakukan hardcoding aturan bisnis) dan standar industri HR digital, di mana kebijakan waktu kerja lembaga bersifat dinamis dan dapat berubah sewaktu-waktu sesuai keputusan manajemen organisasi tanpa harus mengubah kode sumber atau _re-deploy_ aplikasi.

## 6. Penanganan Zona Waktu Dinamis untuk Tim Tersebar (WIB, WITA, WIT)

- **Keputusan:**
  1. Kantor pusat PSPK berlokasi di Jakarta (`Asia/Jakarta`, WIB / UTC+7) sebagai acuan jadwal kerja operasional lembaga (`09:00 — 17:00 WIB`).
  2. Modul jam digital (`TodayAttendanceCard`) dan tabel presensi mendeteksi zona waktu browser pengguna secara dinamis (`Intl.DateTimeFormat().resolvedOptions().timeZone`), seperti `Asia/Makassar` (WITA, UTC+8) atau `Asia/Jayapura` (WIT, UTC+9).
  3. Modul menyediakan pemilih zona waktu interaktif (_dropdown switcher_) dengan opsi Otomatis (Lokal Browser), WIB (Jakarta), WITA (Tengah), dan WIT (Timur) yang tersimpan persisten di `localStorage`.
  4. Jam digital menampilkan waktu real-time sesuai zona aktif, disertai lencana penjelas (_Waktu Lokal_ atau _Kantor Pusat_) dan indikator sinkronisasi waktu ganda (_dual-clock_: misal staf di Bali menampilkan jam utama `12:50 WITA` dan jam pembanding `Kantor Pusat: 11:50 WIB`).
  5. Konversi jam kerja otomatis: jadwal kantor `09:00 — 17:00 WIB` dikonversi ke zona waktu lokal pengguna (misal `10:00 — 18:00 WITA`), sehingga karyawan remote tidak perlu menghitung manual batas jam kerja dan keterlambatan.
  6. Penyimpanan stempel waktu di database tetap menggunakan `TIMESTAMPTZ` (UTC absolute point in time), dan fungsi pembentukan string tanggal harian (`toDateStringInTimezone`) di `@pspk/shared` diselaraskan agar tidak terjadi pergeseran tanggal akibat UTC midnight pada server container Docker.
  7. Metadata zona waktu asal disematkan otomatis ke catatan absensi (misal `[WITA]`) saat tombol check-in/out ditekan. Pada tabel riwayat kehadiran, waktu ditampilkan secara dual-time (waktu lokal + padanan WIB di kantor pusat) agar admin/HR di Jakarta tidak salah paham mengenai ketepatan waktu staf remote.
- **Alasan:** Menyelesaikan masalah ambiguitas waktu di mana staf di luar pulau Jawa (seperti Bali, Makassar, Papua) melihat jam lokal mereka namun sebelumnya secara keliru diberi label 'WIB (Jakarta)' dan 'Waktu Server'. Dengan pendekatan ini, baik staf lokal maupun manajemen HR di kantor pusat Jakarta memiliki transparansi waktu 100% akurat tanpa kebingungan.

## 7. Penyesuaian Kebijakan Panjang Minimal Kata Sandi (Password Minimum Length)

- **Keputusan:** Mengubah batas minimal panjang kata sandi dari 12 karakter menjadi 6 karakter di seluruh sistem:
  1. Konfigurasi Better Auth (`@pspk/auth`): menetapkan `minPasswordLength: 6` pada modul `emailAndPassword`.
  2. Skema Validasi Server (`changePasswordSchema` di `profile.actions.ts`): menetapkan `.min(6, "Kata sandi baru minimal 6 karakter")`.
  3. Formulir Ganti Kata Sandi (`change-password-tab.tsx`): memperbarui checklist validasi dan placeholder ke minimal 6 karakter, dengan tombol simpan aktif saat panjang ≥ 6 dan konfirmasi cocok. Kriteria tambahan (huruf besar/kecil, angka, simbol) dijadikan panduan/rekomendasi visual pada pengukur kekuatan (_strength meter_).
  4. Dokumen Kebijakan (`AGENTS.md`): menyelaraskan batas minimal sandi menjadi 6 karakter.
- **Alasan:** Penyesuaian berdasarkan instruksi langsung dari pengguna/pengelola sistem karena batas 12 karakter dirasa terlalu panjang dan membebani pengguna sehari-hari, sementara batas 6 karakter tetap memberikan fleksibilitas dan keamanan yang memadai untuk operasional internal.

## 8. Unifikasi Kalender Kerja & Konsolidasi Rute Kalender Cuti (Oktober 2026)

- **Keputusan:** Menghapus tab redundan "Kalender Cuti" dari navigasi sub-menu cuti (`AttendanceLeaveSubnav`) dan mengkonsolidasikan seluruh visibilitas jadwal kerja, libur, dan cuti ke dalam modul tunggal **Kalender Kerja** (`/kalender`). Rute `/cuti/kalender` dialihkan (_redirected_) secara otomatis ke `/kalender` dengan mempertahankan parameter tahun/bulan jika ada.
- **Alasan:** Kalender Kerja (`/kalender`) telah mencakup seluruh kebutuhan visibilitas cuti tim dan diri sendiri yang telah disetujui, dilengkapi fitur tambahan yang jauh lebih komprehensif (hari peringatan nasional, libur bersama, sinkronisasi Google Calendar/Meet, filter interaktif, dan aksi cepat ajukan cuti). Menghilangkan duplikasi antarmuka kalender meningkatkan kemudahan navigasi bagi staf dan mencegah pemborosan pemeliharaan kode ganda (_single source of truth_).

## 9. Penghapusan Modul Rekrutmen (ATS) & Pelatihan dari Cakupan Sistem (Oktober 2026)

- **Keputusan:** Menghapus modul **Rekrutmen & Pelacak Pelamar (ATS)** dan modul **Pelatihan & Pengembangan Kompetensi** secara permanen dari cakupan rancangan platform PSPK:
  1. **RBAC & Permissions:** Menghapus wewenang `hris.recruitment.read:all`, `hris.recruitment.manage:all`, `hris.recruitment.interview:team`, serta `hris.training.read:own`, `hris.training.read:team`, `hris.training.read:all`, `hris.training.manage:all` dari `@pspk/rbac/permissions.ts` dan pemetaan peran sistem `admin_hr`, `manager`, dan `staff` di `@pspk/rbac/roles.ts`.
  2. **Feature Flags & Tata Kelola Modul:** Menghapus `module.recruitment.enabled` dan `module.training.enabled` dari `SYSTEM_MODULE_DEFINITIONS` di `@pspk/db/src/modules.ts`, menyisakan 6 modul tata kelola aktif terstandarisasi.
  3. **Antarmuka System Management:** Menghapus kategori sumber daya `recruitment` dan `training` dari matriks peran (`role.queries.ts`, `role-matrix-view.tsx`, dan `module-governance-view.tsx`).
  4. **Database & Migrasi Prisma:** Menghapus model `TrainingRecord` dan relasinya pada `Employee` di `packages/db/prisma/schema/hris.prisma`, membuat dan menerapkan migrasi database `20261015110700_remove_training_and_recruitment` untuk melakukan drop tabel `hris.training_records`, menghapus data permission lama dari `core.permissions`, serta menghapus entri flag modul lama dari `core.system_settings`.
  5. **Dokumentasi Backlog & Roadmap:** Menutup pertanyaan terbuka #13 di `docs/OPEN_QUESTIONS.md` dengan status Selesai / Dihapus dari cakupan.
- **Alasan:** Berdasarkan arahan dan konfirmasi langsung dari pengguna/pengelola PSPK bahwa organisasi tidak membutuhkan modul rekrutmen/ATS maupun pelatihan mandiri, dan modul-modul tersebut tidak akan dibangun. Penghapusan ini memangkas kompleksitas kode, menyederhanakan antarmuka RBAC, menghemat beban database, dan memusatkan sistem pada modul inti yang benar-benar digunakan lembaga (Karyawan, Presensi, Cuti, Kalender Kerja, Timesheet, Kinerja, Penggajian, Aset, Dokumen, dan Tata Kelola Sistem).

## 10. Penerapan Komponen Animasi Logo PSPK & Pustaka `motion` (Oktober 2026)

- **Keputusan:**
  1. Menempatkan komponen animasi logo resmi lembaga (`PspkLogo`, `PspkLoader`, `PageReveal`) di dalam package shared UI `@pspk/ui` (`packages/ui/src/pspk-logo/`) dan mengeksposnya secara publik melalui `@pspk/ui`.
  2. Memasang dependensi resmi `motion` (Framer Motion v12 / `motion/react`) pada `@pspk/ui` untuk menggerakkan animasi stroke vector SVG logo PSPK (`variant="loop"`, `variant="draw"`, `variant="assemble"`).
  3. Memastikan bentuk dan warna identik 100% dengan panduan brand PSPK: stroke width 42, `viewBox="0 0 1000 1000"`, dan 4 warna resmi (`#133357` Deep Navy, `#B52B17` Crimson Red, `#F5A623` Amber Gold, `#959595` Slate Grey).
  4. Menerapkan `<PspkLoader />` (layar penuh) pada root loading (`app/loading.tsx`) dan `<PspkLoader fullScreen={false} />` pada layout internal (`app/(app)/loading.tsx`) di kedua aplikasi Next.js (`apps/hris` dan `apps/sysmgmt`).
  5. Menghormati preferensi aksesibilitas `prefers-reduced-motion` secara otomatis (beralih ke state static tanpa animasi ketika pengguna mengaktifkan preferensi kurangi gerak di sistem operasi).
- **Alasan:** Memberikan pengalaman loading terpadu yang profesional, konsisten dengan identitas brand resmi PSPK, menghilangkan inkonsistensi spinner generic browser, dan memastikan performa rendering tetap mulus serta aman terhadap aksesibilitas pengguna.

## 11. Kebijakan Penggantian Kata Sandi Wajib pada Login Pertama Kali & Reset Admin (Oktober 2026)

- **Keputusan:**
  1. Menambahkan kolom `mustChangePassword Boolean @default(false)` dan `passwordChangedAt DateTime?` pada model `core.users`.
  2. Mengaktifkan flag `mustChangePassword: true` secara otomatis ketika:
     - Karyawan baru didaftarkan dan akun login otomatis dibuat (`createEmployee` di `employee.service.ts`).
     - Akun login baru dibuatkan secara manual untuk pegawai eksisting (`createEmployeeLoginAccountAction` di `user-role.actions.ts`).
     - Kata sandi akun diatur ulang oleh Super Admin atau Administrator IT (`resetUserPasswordAction` di `user.actions.ts`).
  3. Memasang proteksi rute ketat (*strict route guarding*) di root dispatcher (`/`) dan shell layout `(app)/layout.tsx` pada kedua aplikasi (`hris` dan `sysmgmt`):
     - Jika `userProfile?.mustChangePassword === true`, server seketika membanting (*redirect*) pengguna ke `/ganti-password-wajib`.
     - Pengguna terkunci dan tidak dapat membuka halaman dashboard atau fitur internal lembaga apa pun sampai kata sandi baru berhasil disimpan.
  4. Halaman `/ganti-password-wajib` berdiri sendiri (*standalone*) di luar grup `(app)` tanpa merender sidebar atau navigasi dashboard untuk mencegah kebocoran data internal lembaga.
  5. Menerapkan aturan anti-reuse: kata sandi baru dilarang sama dengan kata sandi sementara (`newPassword !== currentPassword`), memiliki minimal 8 karakter, serta kombinasi huruf besar, huruf kecil, dan angka.
  6. Setiap keberhasilan penggantian kata sandi wajib langsung menonaktifkan status `mustChangePassword`, mengisi `passwordChangedAt = now()`, dan mencatat rekam jejak audit resmi bertipe `FIRST_LOGIN_PASSWORD_INITIALIZED` di tabel `core.audit_logs`.
- **Alasan:** Memenuhi standar kepatuhan tata kelola keamanan informasi (ISO 27001 & OWASP ASVS). Kata sandi sementara yang pernah dikirim melalui email pribadi atau dibuat oleh administrator berisiko tinggi disalahgunakan jika dibiarkan aktif permanen. Dengan kebijakan ini, integritas akun dijamin 100% karena pengguna pertama kali dipaksa mengamankan akun pribadi mereka sebelum dapat mengakses data organisasi.

## 12. Pembukaan Kembali Modul Rekrutmen & Pembangunan CV Vault (November 2026)

- **Keputusan:**
  1. **Merevisi Keputusan #9 secara parsial:** Modul **Rekrutmen (`/rekrutmen`)** dan **CV Vault (`/cv-vault`)** dibuka kembali dan dibangun di `apps/hris`, lengkap dengan form lamaran publik mandiri (`/lamar/[slug]`). Modul **Pelatihan (`training`)** tetap dihapus dari cakupan sistem.
  2. **Penempatan di `apps/hris` (bukan `apps/sysmgmt`):** `apps/sysmgmt` dibatasi hanya untuk `super_admin` dan `admin_it`, serta berfokus pada SOP/Kebijakan, aset, dan tata kelola TI. Data pelamar dan berkas kualifikasi SDM tetap berada di domain `hris` dengan proteksi RBAC granular (`hris.recruitment.*` dan `hris.talent_pool.*`) agar Tim Operasional dapat diberi akses tanpa membuka data sensitif pegawai (KTP, NPWP, rekening, kontrak gaji, slip gaji, kategori `OTHER`).
  3. **Tabel Rekrutmen Eksisting Dipakai Ulang & Diperkaya:** `job_openings`, `candidates`, `applications`, `interviews`, dan enum `ApplicationStage` tidak di-drop; model dilengkapi dengan `CandidateDocument`, `CandidateWorkExperience`, `CandidateContactLog`, persetujuan UU PDP (`consentBasis`, `consentGivenAt`, `consentVersion`), status kontak (`doNotContact`), dan indeks pencarian PostgreSQL (`pg_trgm` + GIN FTS pada `extracted_text`).
  4. **Dynamic URL & Pengaturan Rekrutmen:** `JobOpening` hanya menyimpan `slug` unik; URL penuh `/lamar/[slug]` dibentuk dinamis dari request headers (`x-forwarded-host`/`x-forwarded-proto`) atau `resolveAppUrl("hris")` agar bekerja mulus di `localhost:3001` maupun di domain produksi/VPS. Pengaturan rekrutmen disimpan di `core.system_settings` (`category = "RECRUITMENT"`).
  5. **Feature Flags Modul:** Menambahkan `module.recruitment.enabled` dan `module.talent_pool.enabled` pada `SYSTEM_MODULE_DEFINITIONS` di `@pspk/db`.
- **Alasan:** Menindaklanjuti masukan Tim Operasional & HR PSPK agar seluruh pelamar terdahulu, pegawai, dan alumni dapat dicari berdasarkan kualifikasi dan isi CV di satu tempat, serta memastikan lamaran baru masuk langsung terstruktur ke database disertai persetujuan UU PDP yang sah.



## 13. Alur Seleksi Pelamar, Retensi CV Vault, & Konversi Pegawai Otomatis (November 2026)

- **Keputusan:**
  1. **Pelamar "Tidak Lanjut" tetap `AVAILABLE` di CV Vault:** Saat HR memindahkan lamaran ke tahap `REJECTED` (*Tidak Lanjut*), sistem mewajibkan `outcomeReason` (disimpan di `Application.outcomeReason`), namun tidak mengubah `Candidate.availabilityStatus` menjadi tidak tersedia atau mengarsipkannya—profil tetap `AVAILABLE` agar dapat dihubungi kembali untuk lowongan lain.
  2. **Integrasi Lintas Modul & Isolasi Catatan Seleksi:** Tautan riwayat lamaran pada `/cv-vault` menampilkan `internalNotes` dan `outcomeReason` serta tautan ke `/rekrutmen?tab=pelamar&applicationId=...` **hanya** apabila pengguna memiliki izin `hris.recruitment.read:all`.
  3. **Konversi ke Pegawai (`/karyawan/baru?fromCandidateId=...`):** Wizard pembuatan pegawai melakukan *pre-fill* biodata, domisili, pendidikan terakhir, dan riwayat kerja pelamar. Saat pegawai berhasil dibuat, `createEmployee()` menyalin berkas daftar putih (`TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES`) dari `CandidateDocument` ke `EmployeeDocument` di storage dan database secara atomik (dengan *rollback* berkas storage bila transaksi gagal), menautkan `Candidate.linkedEmployeeId`, mengubah `Candidate.availabilityStatus` dan `Application.stage` menjadi `HIRED`, serta mencatat audit `CONVERT_CANDIDATE_TO_EMPLOYEE`.
- **Alasan:** Menjaga pengalaman operasional yang mulus dari publikasi lowongan hingga onboarding pegawai baru tanpa mengorbankan prinsip *least privilege* RBAC maupun keutuhan basis data bakat lembaga.

## 14. Rombakan Slip Gaji, Mesin BPJS/Pajak Berbasis DB, & Cetak A4 Route Khusus (Desember 2026)

- **Keputusan:**
  1. **Satu Komponen Dokumen (`PayslipDocument`):** Seluruh tampilan slip gaji (portal pegawai, modal rincian admin, pratinjau pengaturan payroll, dan halaman cetak) menggunakan komponen tunggal [payslip-document.tsx](../apps/hris/src/components/payslip/payslip-document.tsx) dan builder [payslip-document-builder.ts](../apps/hris/src/lib/payslip-document-builder.ts). Dekripsi nomor rekening hanya berjalan di server.
  2. **Tarif BPJS & Risiko JKK Berbasis Database (`StatutoryRate`):** Seluruh tarif dan batas upah BPJS (`KES`, `JKK`, `JKM`, `JHT`, `JP`) disimpan berversi tanggal (`effectiveFrom`, `effectiveTo`) di `hris.statutory_rates`. Fungsi hardcoded lama `calculateCompanyTaxableBenefit` dihapus.
  3. **Kesesuaian Slip Lama (`PUBLISHED`/`LOCKED`):** Slip lama tidak dihitung ulang. Slip tanpa `snapshot` atau tanpa baris `ER_*` tetap dapat dirender dengan penanda dokumen arsip lama.
  4. **Cetak Browser Tahap 1 vs PDF Server Tahap 2:** `package.json` tidak memasang Puppeteer/Chromium agar container produksi Docker tetap ringan. Cetak A4 dilakukan dari route khusus (`/slip-gaji/[id]/cetak` dan `/payroll/[id]/cetak/[payslipId]`) dengan `@page { size: A4 portrait; margin: 10mm 12mm; }`, penyembunyian shell via `print:hidden`, serta lampiran timesheet terpisah (`break-before: page`). Tahap 2 (PDF server) hanya dibuka jika nanti diperlukan pengarsipan PDF otomatis saat terbit.
- **Alasan:** Menjamin kesesuaian audit keuangan (slip terbit tetap utuh), menghapus ketergantungan aturan bisnis yang tertulis langsung di kode, dan menjaga gambar Docker tetap ramping di VPS.

## 15. Sinkronisasi RBAC & Data Referensi Otomatis di Container Migrate (`sync:prod`) serta Resolusi URL Lintas Portal (Desember 2026)

- **Keputusan:**
  1. Memisahkan sinkronisasi data referensi produksi yang *idempotent* ke modul `packages/db/src/sync-prod.ts` (`syncProductionData`) & skrip `packages/db/prisma/sync-prod.ts`, serta menjalankannya otomatis di `docker/Dockerfile.migrate` via `pnpm --filter @pspk/db deploy:prod` (`prisma migrate deploy && tsx prisma/sync-prod.ts`).
  2. `syncProductionData` menyinkronkan `PERMISSIONS`, `SYSTEM_ROLES`, `SYSTEM_MODULE_DEFINITIONS`, preferensi sistem/timesheet, master dasar bila kosong, komponen gaji sistem, dan `StatutoryRate` tanpa menyentuh tabel `users`/`accounts`, tanpa menimpa `SystemSetting.value` yang sudah dikustomisasi admin, serta menjaga kustomisasi role non-`super_admin` yang pernah diubah lewat Matriks Peran (memakai jejak `AuditLog` `PERMISSION_CHANGE`), sembari tetap menautkan permission fitur baru yang baru dibuat di DB.
  3. Memperbaiki `packages/db/prisma/seed.ts` agar tidak pernah menimpa password akun `it@pspk.id` yang sudah ada.
  4. Seluruh tautan lintas portal di komponen klien (`hr-dashboard.tsx`, `it-dashboard.tsx`, `user-management-table.tsx`) wajib memakai `resolveAppUrl()` dari `@pspk/shared` alih-alih membaca `process.env.NEXT_PUBLIC_*` secara langsung (karena tidak disuntikkan pada build-time `Dockerfile.next`).
- **Alasan:** Mencegah modul baru (seperti Rekrutmen & CV Vault) tersembunyi di akun operasional (`admin_hr`) saat deploy VPS tanpa harus menjalankan `seed.ts` secara manual, menjaga keamanan password produksi, dan mencegah tautan portal mengarah ke `localhost` di container Docker produksi.

## 16. Pemisahan 3 Profil Email Pegawai, Opsionalitas `@pspk.id`, Sinkronisasi `User.email`, & Broadcast Email Tambahan (Desember 2026)

- **Keputusan:**
  1. **Pemisahan 3 Profil Email PSPK:** Sistem membedakan `Employee.personalEmail` (email pribadi non-`@pspk.id`, wajib jika tidak memiliki email kantor), `Employee.workEmail` (email resmi `@pspk.id`, *nullable* dan unik saat terisi), serta `User.email` (identitas login portal aktif di skema `core`). Resolusi alamat aktif diseragamkan melalui helper di `@pspk/shared` (`resolveEmployeeDeliveryEmail`, `resolveEmployeeLoginEmail`, `resolveEmployeeContactEmail`) dengan prioritas `workEmail` lalu fallback ke `personalEmail`.
  2. **Perilaku Kotak Centang `hasWorkEmail`:** Pegawai baru maupun pegawai proyek yang belum memiliki mailbox `@pspk.id` dapat dibuat dan dikelola dengan mengosongkan centang email kantor (`workEmail = null`). Pengiriman kredensial login, notifikasi portal, ekspor kinerja, dan ringkasan aset otomatis menggunakan email aktif yang teresolusi (menghindari `mailto:null` atau error pengiriman kosong).
  3. **Mekanisme *Handover* & Sinkronisasi Otomatis `User.email`:** Pada pembaruan pegawai di `updateEmployee`, apabila `workEmail` dilepas dari akun yang aktif (misalnya dialihkan ke `personalEmail`), `personalEmail` wajib valid agar tidak terjadi penguncian akun (*lockout*); sebaliknya saat `workEmail` baru diberikan ke pegawai yang sudah memiliki akun login berbasis email pribadi, `User.email` disinkronkan secara atomik di dalam transaksi ke alamat `@pspk.id` baru tersebut (setelah validasi bentrok unik `core.users`) dan perubahan `before.loginEmail` → `after.loginEmail` dicatat pada `AuditLog`.
  4. **Email Tambahan di Pengumuman (`EmailBroadcast.additionalEmails`):** Admin HR dapat menambahkan hingga 50 alamat email eksternal/proyek langsung pada pengumuman tanpa membuat data `Employee` dummy; penerima eksternal disimpan dengan `employeeId: null` pada `EmailBroadcastRecipient`, ikut diproses antrean pengiriman terjadwal maupun pengiriman ulang gagal, serta dideduplikasi terhadap daftar penerima pegawai.
- **Alasan:** Mengakomodasi pegawai lepas/proyek dan masa transisi *onboarding* yang belum memperoleh akun Google Workspace `@pspk.id`, menjaga kontinuitas akses login saat *handover* email kantor, serta memudahkan korespondensi pengumuman lintas tim eksternal secara aman dan teraudit.

## 17. Arsitektur Modul Offboarding Karyawan v1.3 (Desember 2026)

- **Keputusan:**
  1. **Tanpa Role Baru (Otorisasi Berbasis Relasi & 4 Permission Granular):** Tetap memakai 5 role sistem yang ada. Menambahkan 4 permission baru: `hris.offboarding.request:own`, `hris.offboarding.manage:all`, `sysmgmt.asset.return:all` (Opsi B: HR mengonfirmasi pengembalian aset tanpa hak ubah/hapus aset), dan `hris.offboarding.clearance_it:all` (Admin IT mengonfirmasi item kredensial dan akun kantor melalui `/offboarding/tugas-it`). Penentuan atasan didasarkan pada `Employee.managerId` (bukan role `manager`), sedangkan pengesah akhir didasarkan pada penunjukan per kasus (`finalApproverId`).
  2. **Pemisahan Pencabutan Akses dari Penutupan Kasus:** Cron harian (`/api/cron/offboarding-daily`) mencabut akses login, menghapus sesi, memperbarui kontrak, dan menonaktifkan profil (`exitAppliedAt`) secara otomatis setelah tanggal terakhir bekerja untuk kasus `IN_PROGRESS`, `PENDING_APPROVAL`, atau `APPROVED`, tanpa tertahan kelengkapan umpan balik, exit interview, atau serah terima. Status akhir `COMPLETED` menunggu syarat lengkap atau dilewati HR dengan alasan tertulis.
  3. **Satu Mesin Penonaktifan Bersama (`applyEmployeeExit`) & Entri Historis:** Jalur offboarding dan jalur Nonaktifkan langsung (`deleteEmployee`) memakai satu mesin transaksi yang sama. Pengubahan status ke `RESIGNED`/`TERMINATED` lewat form ubah pegawai hanya diizinkan oleh HR untuk tanggal terakhir bekerja yang sudah lewat (entri historis, tanpa checklist/interview), dan diblokir bila ada kasus offboarding aktif.
  4. **Aturan 30 Hari & Pengesahan Opsional:** Karyawan wajib mengajukan minimal 30 hari kalender (tidak berlaku untuk `CONTRACT_END` dan `RETIREMENT` **[ASUMSI]**), dan hanya HR yang dapat mengecualikan dengan alasan tertulis. Pengesahan akhir mendukung mode `DELEGATED` (default, memilih karyawan berakun) dan `HR_DIRECT` (HR mengesahkan langsung dengan catatan opsional serta pemberitahuan opsional).
  5. **Keberatan Atasan (Tanpa Tombol Tolak untuk Resign) & Pratinjau Watermark CSS:** Untuk pengajuan resign, atasan memilih Konfirmasi atau Catat keberatan (kasus tetap lanjut ke HR). Pratinjau surat resign di halaman memakai lapisan watermark CSS sesuai status tanpa dependensi baru (`pdf-lib`/`sharp` tidak dipasang); cetak PDF memakai `pdfkit` yang sudah tersedia.
  6. **Pengingat Kontrak Terjadwal (H-60 / H-30 / H-7):** Kontrak berakhir tidak menonaktifkan karyawan secara otomatis; cron harian mengirim pengingat ke HR (berhenti otomatis jika sudah ada kasus `CONTRACT_END` aktif untuk karyawan terkait).
  7. **Detail Implementasi Teknis Final:** Unggahan surat resign (maks 5 MB) menggunakan Route Handler khusus (`POST /api/offboarding/documents`) agar tidak mengubah `serverActions.bodySizeLimit` (`2mb`) modul lain; pengecekan izin halaman mengikuti pola `redirect("/forbidden")` (konsisten dengan rute HRIS lain tanpa mengaktifkan `experimental.authInterrupts`); dan aksi otomatis cron mencatat `OffboardingEvent.actorId = "SYSTEM"` agar tetap non-nullable dan terbedakan jelas di linimasa riwayat.
- **Alasan:** Menyesuaikan fitur offboarding dengan skala yayasan nirlaba PSPK agar lengkap sekaligus ringan, menutup celah keamanan akun mantan karyawan yang menolak mengisi formulir atau menghilang, menjaga keselarasan dengan modul inventaris aset di System Management, serta menghindari pengadaan dependensi pemrosesan gambar/PDF tambahan yang tidak perlu.
