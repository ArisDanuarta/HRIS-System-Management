/**
 * Kamus teks antarmuka CV Vault (mengikuti Panduan Bahasa UI/UX v3.0 Bagian 8).
 */
export const CV_VAULT_COPY = {
  pageTitle: "CV Vault",
  pageSubtitle: "Temukan orang yang tepat dari semua pelamar, pegawai, dan alumni PSPK.",
  actions: {
    sendEmailMenu: "Kirim Email",
    downloadZip: "Unduh Paket CV",
    addCandidate: "Tambah Pelamar",
    resetFilter: "Reset filter",
    viewCv: "Buka CV",
    viewProfile: "Lihat Profil",
    tryAgain: "Coba lagi",
    cancel: "Batal",
    save: "Simpan",
    close: "Tutup",
  },
  view: {
    careerCards: "Kartu Karir",
    table: "Tabel",
  },
  stats: {
    totalProfiles: "Total Profil",
    availableCandidates: "Pelamar Tersedia",
    totalDocuments: "Berkas Terarsip",
    completeProfiles: "Berkas Lengkap",
    completeHint: "CV + Paklaring + Ijazah",
  },
  filters: {
    searchPlaceholder: "Cari jabatan, instansi, keahlian, nama, atau isi CV...",
    sourceLabel: "Sumber",
    sources: {
      ALL: "Semua",
      CANDIDATE: "Pelamar",
      EMPLOYEE: "Pegawai",
      ALUMNI: "Alumni",
    },
    education: "Pendidikan",
    experience: "Pengalaman",
    domains: "Bidang",
    skills: "Keahlian",
    documents: "Berkas",
    onlyWithCv: "Wajib ada CV",
    status: "Status",
    contactStatus: "Dihubungi",
    retention: "Masa simpan",
    sortBy: "Urutkan",
    sortOptions: {
      RECENT: "Terbaru diperbarui",
      EXPERIENCE_DESC: "Pengalaman terlama",
      RELEVANCE: "Paling relevan",
    },
    showingRange: "Menampilkan {from}–{to} dari {total} profil",
  },
  empty: {
    totalTitle: "CV Vault masih kosong",
    totalBody:
      "Profil akan muncul otomatis saat ada lamaran masuk. Anda juga bisa menambahkan CV pelamar lama secara manual.",
    searchTitle: "Belum ada yang cocok",
    searchBody: "Coba kurangi filter atau pakai kata kunci yang lebih umum.",
  },
  errors: {
    loadFailed: "Daftar belum bisa dimuat. Coba lagi sebentar lagi.",
    forbiddenTitle: "Anda belum punya akses ke halaman ini",
    forbiddenBody: "Hubungi Admin IT bila Anda memerlukan akses ke CV Vault.",
    moduleDisabledTitle: "CV Vault sedang dinonaktifkan",
    moduleDisabledBody:
      "Modul CV Vault sedang dimatikan di pengaturan sistem. Hubungi Admin IT atau Super Admin bila perlu diaktifkan kembali.",
  },
  zip: {
    noneSelected: "Pilih minimal satu profil untuk diunduh.",
    overLimit:
      "Satu kali unduhan maksimal {max} profil. Kurangi pilihan atau bagi menjadi beberapa paket.",
    confirmTitle: "Unduh paket CV untuk {count} profil?",
    confirmBody:
      "Berkas disusun per orang dalam satu file ZIP, dan unduhan ini akan tercatat di log aktivitas.",
    preparing: "Paket sedang disiapkan. Unduhan akan dimulai sebentar lagi.",
  },
  bulkEmail: {
    noneSelected: "Pilih minimal satu pelamar untuk dikirimi email.",
    noCandidateSelected:
      "Kirim email massal hanya berlaku untuk pelamar eksternal. Pegawai aktif dapat dihubungi melalui Broadcast Email.",
    overLimit:
      "Satu kali pengiriman maksimal {max} penerima. Kurangi pilihan atau bagi menjadi beberapa kali kirim.",
    confirmTitle: "Kirim email ke {count} pelamar?",
    excludedNotice: "{excluded} orang dikeluarkan karena meminta tidak dihubungi lagi.",
    auditNotice: "Pengiriman ini akan tercatat di log aktivitas.",
    success: "Email sudah diproses untuk {sent} orang.",
    defaultSubject: "Peluang bergabung di PSPK: {posisi}",
    defaultBody: `Halo {nama},

Beberapa waktu lalu Anda pernah melamar ke PSPK. Saat ini kami membuka peluang baru untuk {posisi} dan profil Anda tampak sesuai.

Bila Anda berminat, balas email ini atau kirim kabar ke {kontak}. Bila Anda tidak ingin dihubungi lagi, cukup beri tahu kami dan kami akan menghormatinya.

Salam,
{nama pengirim}, PSPK`,
  },
  form: {
    createTitle: "Tambah Pelamar",
    editTitle: "Ubah Data Pelamar",
    uploadHint:
      "Tarik berkas ke sini atau pilih dari komputer. Anda bisa mengunggah CV, paklaring, ijazah, dan sertifikat sekaligus.",
    uploadLimits: "Format PDF, JPG, atau PNG, maksimal {maxMb} MB per berkas.",
    skillsLabel: "Keahlian dan bidang",
    skillsHelp: "Ketik lalu tekan Enter, misalnya Riset Kebijakan atau Stata/R.",
    consentCheckbox: "Pelamar sudah memberi izin datanya disimpan oleh PSPK.",
    saveSuccess: "Pelamar berhasil ditambahkan.",
    updateSuccess: "Perubahan sudah disimpan.",
    partialUpload:
      "{ok} dari {total} berkas berhasil diunggah. Sebagian berkas belum bisa diunggah: {errors}",
  },
  drawer: {
    sections: {
      summary: "Ringkasan",
      applications: "Riwayat Lamaran",
      workExperiences: "Riwayat Kerja",
      educations: "Pendidikan",
      documents: "Berkas",
      contactLogs: "Catatan Hubungan",
      notes: "Catatan HR",
    },
    applicationsEmpty: "Belum pernah melamar lewat form.",
    documentsEmpty: "Belum ada berkas.",
    unreadableBadge: "Isi berkas ini belum bisa dicari (kemungkinan berupa hasil pindaian).",
    retentionLabel: "Disimpan sampai {date}",
    expiringWarning:
      "Data ini akan melewati masa simpan dalam 30 hari. Perpanjang atau arsipkan?",
    legacyConsentWarning:
      "Izin penyimpanan belum terverifikasi. Pastikan pelamar sudah menyetujuinya.",
    extendButton: "Perpanjang",
    archiveButton: "Arsipkan",
    convertButton: "Jadikan Pegawai",
    convertHint:
      "Data dan berkas pelamar akan terisi otomatis di form pegawai baru. Anda tetap bisa memeriksa dan mengubahnya sebelum menyimpan.",
    alreadyLinked: "Sudah bergabung sebagai pegawai",
    viewEmployeeLink: "Lihat profil",
    doNotContactButton: "Tandai tidak untuk dihubungi",
    doNotContactBanner:
      "Pelamar ini meminta untuk tidak dihubungi lagi. Tombol Email dan WhatsApp dinonaktifkan.",
    allowContactButton: "Cabut penanda jangan dihubungi",
    archiveConfirmTitle: "Arsipkan pelamar ini?",
    archiveConfirmBody:
      "Profilnya tidak lagi tampil di daftar utama, tetapi bisa dipulihkan kapan saja.",
    archiveSuccess: "Pelamar sudah diarsipkan.",
    purgeButton: "Hapus Permanen",
    purgeConfirmTitle: "Hapus data pelamar secara permanen?",
    purgeConfirmBody:
      "Profil, lamaran, dan semua berkas akan dihapus dan tidak bisa dipulihkan. Tindakan ini tercatat di log aktivitas.",
    purgeConfirmAction: "Hapus Permanen",
    statusChanged: "Status diubah menjadi {status}.",
  },
  contact: {
    emailButton: "Email",
    whatsappButton: "WhatsApp",
    logButton: "Catat hubungan",
    dialogTitle: "Catat hubungan",
    channelLabel: "Lewat apa Anda menghubungi?",
    summaryLabel: "Ringkasan percakapan",
    outcomeLabel: "Hasilnya",
    logSaved: "Catatan hubungan sudah disimpan.",
    emailSent: "Email berhasil diproses untuk dikirim ke pelamar.",
  },
} as const;
