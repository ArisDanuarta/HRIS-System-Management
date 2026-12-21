/**
 * PSPK Platform Permissions Definition
 * Format: <modul>.<resource>.<aksi>:<scope>
 * Scope: own | team | all
 */

export const PERMISSIONS = [
  // --- HRIS: Employee & Profile ---
  { key: "hris.employee.read:own", module: "hris", description: "Membaca profil karyawan sendiri" },
  { key: "hris.employee.read:team", module: "hris", description: "Membaca profil anggota tim" },
  { key: "hris.employee.read:all", module: "hris", description: "Membaca semua data karyawan" },
  {
    key: "hris.employee.write:own",
    module: "hris",
    description: "Memperbarui data pribadi terbatas sendiri",
  },
  {
    key: "hris.employee.write:all",
    module: "hris",
    description: "Mengelola seluruh data karyawan",
  },
  {
    key: "hris.employee.import:all",
    module: "hris",
    description: "Mengimpor data karyawan dari Excel",
  },
  {
    key: "hris.org.manage:all",
    module: "hris",
    description: "Mengelola struktur organisasi, divisi, dan jabatan",
  },

  // --- HRIS: Contracts & History ---
  { key: "hris.contract.read:own", module: "hris", description: "Membaca kontrak sendiri" },
  { key: "hris.contract.read:all", module: "hris", description: "Membaca seluruh kontrak kerja" },
  {
    key: "hris.contract.write:all",
    module: "hris",
    description: "Mengelola kontrak dan riwayat jabatan",
  },

  // --- HRIS: Attendance ---
  {
    key: "hris.attendance.read:own",
    module: "hris",
    description: "Membaca riwayat presensi sendiri",
  },
  { key: "hris.attendance.read:team", module: "hris", description: "Membaca riwayat presensi tim" },
  {
    key: "hris.attendance.read:all",
    module: "hris",
    description: "Membaca seluruh rekap presensi",
  },
  {
    key: "hris.attendance.checkin:own",
    module: "hris",
    description: "Melakukan check-in dan check-out",
  },
  {
    key: "hris.attendance.correct:all",
    module: "hris",
    description: "Melakukan koreksi presensi karyawan",
  },

  // --- HRIS: Leave ---
  {
    key: "hris.leave.read:own",
    module: "hris",
    description: "Membaca kuota dan riwayat cuti sendiri",
  },
  {
    key: "hris.leave.read:team",
    module: "hris",
    description: "Membaca kalender & pengajuan cuti tim",
  },
  { key: "hris.leave.read:all", module: "hris", description: "Membaca seluruh pengajuan cuti" },
  { key: "hris.leave.create:own", module: "hris", description: "Mengajukan cuti" },
  {
    key: "hris.leave.cancel:own",
    module: "hris",
    description: "Membatalkan pengajuan cuti sendiri",
  },
  {
    key: "hris.leave.approve:team",
    module: "hris",
    description: "Menyetujui atau menolak cuti tim",
  },
  {
    key: "hris.leave.approve:all",
    module: "hris",
    description: "Menyetujui atau menolak cuti (override HR)",
  },
  {
    key: "hris.leave.configure:all",
    module: "hris",
    description: "Mengonfigurasi jenis cuti, saldo & hari libur",
  },

  // --- HRIS: Calendar ---
  {
    key: "hris.calendar.read:own",
    module: "hris",
    description: "Membaca kalender kerja sendiri (cuti, libur, meeting)",
  },
  {
    key: "hris.calendar.read:all",
    module: "hris",
    description: "Membaca kalender kerja semua karyawan",
  },
  {
    key: "hris.calendar.holiday:sync",
    module: "hris",
    description: "Sinkronkan hari libur nasional dari Google (HR/Admin)",
  },
  {
    key: "hris.calendar.google:connect",
    module: "hris",
    description: "Menghubungkan akun Google Calendar pribadi",
  },

  // --- HRIS: Payroll & Payslips ---
  {
    key: "hris.payslip.read:own",
    module: "hris",
    description: "Melihat dan mengunduh slip gaji sendiri",
  },
  { key: "hris.payroll.read:all", module: "hris", description: "Melihat rekap payroll organisasi" },
  {
    key: "hris.payroll.manage:all",
    module: "hris",
    description: "Mengelola periode, perhitungan & publikasi payroll",
  },
  {
    key: "hris.payroll.regulation:manage",
    module: "hris",
    description: "Mengelola tarif regulasi BPJS dan aturan pajak penggajian",
  },

  // --- HRIS: Timesheet (Freelance / PKWT Per Jam) ---
  {
    key: "hris.timesheet.read:own",
    module: "hris",
    description: "Melihat riwayat pengajuan timesheet sendiri",
  },
  {
    key: "hris.timesheet.create:own",
    module: "hris",
    description: "Mengajukan timesheet jam kerja freelance",
  },
  {
    key: "hris.timesheet.review:team",
    module: "hris",
    description: "Memeriksa dan menyetujui timesheet tim",
  },
  {
    key: "hris.timesheet.read:all",
    module: "hris",
    description: "Melihat seluruh rekap pengajuan timesheet",
  },

  // --- HRIS: Performance ---
  {
    key: "hris.performance.read:own",
    module: "hris",
    description: "Melihat sasaran & hasil kinerja sendiri",
  },
  {
    key: "hris.performance.read:team",
    module: "hris",
    description: "Melihat sasaran & kinerja tim",
  },
  {
    key: "hris.performance.read:all",
    module: "hris",
    description: "Melihat seluruh data kinerja organisasi",
  },
  {
    key: "hris.performance.review:own",
    module: "hris",
    description: "Mengisi penilaian mandiri (self-review)",
  },
  {
    key: "hris.performance.review:team",
    module: "hris",
    description: "Menilai kinerja anggota tim",
  },
  {
    key: "hris.performance.manage:all",
    module: "hris",
    description: "Mengelola periode & finalisasi kinerja",
  },

  // --- HRIS: Broadcast & Communication ---
  {
    key: "hris.broadcast.send:all",
    module: "hris",
    description: "Mengirim email broadcast ke seluruh organisasi atau departemen (HR / Super Admin)",
  },
  {
    key: "hris.broadcast.send:team",
    module: "hris",
    description: "Mengirim email broadcast ke anggota tim bawahan (Manajer / Lead)",
  },
  {
    key: "hris.broadcast.read:all",
    module: "hris",
    description: "Melihat seluruh riwayat pengumuman broadcast organisasi",
  },
  {
    key: "hris.broadcast.read:team",
    module: "hris",
    description: "Melihat riwayat broadcast yang dikirim ke tim",
  },
  {
    key: "hris.broadcast.read:own",
    module: "hris",
    description: "Melihat pengumuman yang dikirim ke diri sendiri atau dibuat sendiri",
  },

  // --- HRIS: Rekrutmen & Seleksi ---
  {
    key: "hris.recruitment.read:all",
    module: "hris",
    description: "Melihat lowongan, lamaran masuk, jawaban form, dan catatan seleksi",
  },
  {
    key: "hris.recruitment.manage:all",
    module: "hris",
    description: "Membuat dan mengubah lowongan, pembuat form, tahap lamaran, serta template email",
  },
  {
    key: "hris.recruitment.publish:all",
    module: "hris",
    description: "Membuka dan menutup lowongan serta mengaktifkan link lamaran publik",
  },
  {
    key: "hris.recruitment.review:assigned",
    module: "hris",
    description:
      "Melihat dan memproses seleksi pelamar yang ditugaskan oleh HR kepada atasan terkait",
  },

  // --- HRIS: CV Vault (Gudang CV & Arsip Talenta) ---
  {
    key: "hris.talent_pool.read:all",
    module: "hris",
    description: "Melihat CV Vault, profil talenta, dan berkas kualifikasi pelamar serta pegawai",
  },
  {
    key: "hris.talent_pool.manage:all",
    module: "hris",
    description:
      "Menambah, mengubah, mengarsipkan pelamar, mengunggah berkas, dan menandai jangan dihubungi",
  },
  {
    key: "hris.talent_pool.contact:all",
    module: "hris",
    description: "Menghubungi pelamar melalui email (satuan/massal) dan mencatat log hubungan",
  },
  {
    key: "hris.talent_pool.export:all",
    module: "hris",
    description: "Mengunduh paket CV ZIP dan mengekspor daftar shortlist talenta",
  },
  {
    key: "hris.talent_pool.purge:all",
    module: "hris",
    description: "Menghapus data dan berkas pelamar secara permanen (kepatuhan UU PDP)",
  },

  // --- HRIS: Offboarding ---
  {
    key: "hris.offboarding.request:own",
    module: "hris",
    description: "Mengajukan dan mengelola proses offboarding milik sendiri",
  },
  {
    key: "hris.offboarding.manage:all",
    module: "hris",
    description: "Mengelola seluruh kasus offboarding karyawan",
  },
  {
    key: "hris.offboarding.clearance_it:all",
    module: "hris",
    description: "Mengonfirmasi item kredensial dan akun kantor pada proses offboarding",
  },

  // --- System Management: Core & Users ---
  {
    key: "sysmgmt.dashboard.read:all",
    module: "sysmgmt",
    description: "Melihat dashboard System Management",
  },
  { key: "sysmgmt.user.read:all", module: "sysmgmt", description: "Melihat daftar pengguna" },
  {
    key: "sysmgmt.user.manage:all",
    module: "sysmgmt",
    description: "Mengelola pengguna (undang, reset, aktifasi)",
  },
  {
    key: "sysmgmt.role.read:all",
    module: "sysmgmt",
    description: "Melihat peran dan matriks akses",
  },
  {
    key: "sysmgmt.role.manage:all",
    module: "sysmgmt",
    description: "Mengubah mapping permission peran",
  },

  // --- System Management: Assets & Licenses ---
  {
    key: "sysmgmt.asset.read:own",
    module: "sysmgmt",
    description: "Melihat aset yang dipegang sendiri",
  },
  {
    key: "sysmgmt.asset.read:all",
    module: "sysmgmt",
    description: "Melihat seluruh inventaris aset",
  },
  {
    key: "sysmgmt.asset.write:all",
    module: "sysmgmt",
    description: "Mengelola aset, serah terima & pengembalian",
  },
  {
    key: "sysmgmt.asset.return:all",
    module: "sysmgmt",
    description: "Mengonfirmasi pengembalian aset fisik karyawan pada proses offboarding",
  },
  {
    key: "sysmgmt.asset.import:all",
    module: "sysmgmt",
    description: "Mengimpor data aset dari Excel",
  },
  { key: "sysmgmt.license.read:all", module: "sysmgmt", description: "Melihat lisensi software" },
  {
    key: "sysmgmt.license.manage:all",
    module: "sysmgmt",
    description: "Mengelola lisensi software",
  },

  // --- System Management: Credentials & Account Vault ---
  {
    key: "sysmgmt.credential.read:all",
    module: "sysmgmt",
    description: "Melihat daftar akun dan kredensial lembaga",
  },
  {
    key: "sysmgmt.credential.manage:all",
    module: "sysmgmt",
    description: "Menambah, mengedit, dan menghapus akun kredensial",
  },
  {
    key: "sysmgmt.credential.reveal:all",
    module: "sysmgmt",
    description: "Membuka dan mendekripsi password akun kredensial",
  },

  // --- System Management: Documents & SOPs ---
  {
    key: "sysmgmt.document.read:own",
    module: "sysmgmt",
    description: "Membaca dokumen publik / staf umum",
  },
  {
    key: "sysmgmt.document.read:team",
    module: "sysmgmt",
    description: "Membaca dokumen level manajer",
  },
  {
    key: "sysmgmt.document.read:all",
    module: "sysmgmt",
    description: "Membaca seluruh dokumen & SOP",
  },
  {
    key: "sysmgmt.document.manage:hr",
    module: "sysmgmt",
    description: "Mengelola dokumen kategori HR",
  },
  {
    key: "sysmgmt.document.manage:all",
    module: "sysmgmt",
    description: "Mengelola seluruh repositori dokumen & SOP",
  },

  // --- System Management: Audit Log ---
  {
    key: "sysmgmt.audit.read:all",
    module: "sysmgmt",
    description: "Melihat viewer audit log sistem",
  },
  { key: "sysmgmt.audit.export:all", module: "sysmgmt", description: "Mengekspor data audit log" },

  // --- System Management: Master Data & System Settings ---
  {
    key: "sysmgmt.settings.read:all",
    module: "sysmgmt",
    description: "Melihat konfigurasi master data dan preferensi sistem",
  },
  {
    key: "sysmgmt.settings.manage:all",
    module: "sysmgmt",
    description: "Mengelola kategori dokumen, master aset, dan preferensi sistem",
  },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
