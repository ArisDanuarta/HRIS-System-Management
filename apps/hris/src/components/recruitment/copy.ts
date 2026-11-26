/**
 * Kamus teks antarmuka Modul Rekrutmen (mengikuti Panduan Bahasa UI/UX v3.0 Bagian 8).
 */
export const RECRUITMENT_COPY = {
  pageTitle: "Rekrutmen",
  pageSubtitle: "Kelola lowongan kerja, susun form lamaran, dan pantau lamaran yang masuk.",
  tabs: {
    summary: "Ringkasan",
    jobs: "Lowongan",
    applicants: "Pelamar",
    settings: "Pengaturan",
  },
  stats: {
    openJobs: "Lowongan Aktif",
    unreadApps: "Lamaran Baru",
    inProcess: "Sedang Diproses",
    hiredThisMonth: "Diterima Bulan Ini",
  },
  summary: {
    closingSoonTitle: "Lowongan Segera Ditutup (7 Hari ke Depan)",
    closingSoonEmpty: "Tidak ada lowongan yang akan tutup dalam 7 hari ke depan.",
    unreadTitle: "Lamaran Belum Dibaca",
    unreadEmpty: "Semua lamaran yang masuk sudah ditinjau.",
    byJobTitle: "Pelamar per Lowongan",
    bySourceTitle: "Sumber Pelamar",
    noChartData: "Belum ada data lamaran yang masuk.",
  },
  jobs: {
    createButton: "Buat Lowongan",
    searchPlaceholder: "Cari judul lowongan atau slug...",
    emptyTitle: "Belum ada lowongan",
    emptyBody: "Buat lowongan pertama untuk membuka link form lamaran dan mulai menerima pelamar.",
    copyLink: "Salin Link",
    copied: "Link tersalin",
    qrButton: "QR Code",
    previewButton: "Lihat Form",
    editButton: "Ubah & Form",
    duplicateButton: "Duplikasi",
    publishButton: "Publikasikan",
    closeButton: "Tutup Lowongan",
    reopenButton: "Buka Lagi",
    archiveButton: "Arsipkan",
    confirmCloseTitle: "Tutup lowongan ini?",
    confirmCloseBody:
      "Halaman form lamaran untuk lowongan ini tidak akan bisa diisi pelamar baru setelah ditutup. Anda tetap bisa membukanya kembali nanti.",
    confirmArchiveTitle: "Arsipkan lowongan ini?",
    confirmArchiveBody:
      "Lowongan yang diarsipkan akan berpindah ke filter Diarsipkan, namun data lamaran yang sudah masuk tetap aman di CV Vault.",
    noCloseDeadline: "Tanpa batas waktu",
  },
  editor: {
    createTitle: "Buat Lowongan Baru",
    editTitle: "Ubah Lowongan & Form Lamaran",
    sectionInfo: "Informasi Lowongan",
    sectionForm: "Form Lamaran",
    previewToggleEdit: "Atur Form",
    previewTogglePreview: "Pratinjau Pelamar",
    versionWarning:
      "Lowongan ini sudah memiliki {count} lamaran. Mengubah struktur form akan menaikkan versi form secara otomatis agar jawaban pelamar sebelumnya tetap terjaga.",
    saveDraft: "Simpan Draf",
    saveChanges: "Simpan Perubahan",
  },
  applicantsPreview: {
    bannerTitle: "Ringkasan Pelamar Masuk",
    bannerBody:
      "Papan seleksi penuh (papan kolom dan daftar tahapan Baru Masuk hingga Diterima serta tombol Jadikan Pegawai) akan hadir pada Tahap 4. Sementara ini, semua pelamar yang masuk sudah otomatis tersimpan dan dapat dicari lengkap di CV Vault.",
    openVaultButton: "Buka di CV Vault",
    recentUnreadTitle: "Lamaran Terbaru yang Belum Dibaca",
    emptyUnread: "Belum ada lamaran baru yang menunggu ditinjau.",
  },
  settings: {
    title: "Pengaturan Rekrutmen & UU PDP",
    subtitle: "Atur masa simpan berkas pelamar, teks persetujuan privasi, dan template email.",
    saveButton: "Simpan Pengaturan",
    savedToast: "Pengaturan rekrutmen berhasil disimpan.",
  },
  errors: {
    moduleDisabledTitle: "Rekrutmen sedang dinonaktifkan",
    moduleDisabledBody:
      "Modul Rekrutmen sedang dimatikan di pengaturan sistem. Hubungi Admin IT atau Super Admin bila perlu diaktifkan kembali.",
    forbiddenTitle: "Anda belum punya akses ke halaman ini",
    forbiddenBody: "Hubungi Admin IT bila Anda memerlukan akses ke Modul Rekrutmen.",
  },
} as const;
