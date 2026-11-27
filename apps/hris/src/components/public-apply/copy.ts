/**
 * Kamus teks antarmuka halaman form lamaran publik `/lamar/[slug]`.
 */
export const PUBLIC_APPLY_COPY = {
  brandTitle: "Pusat Studi Pendidikan dan Kebijakan (PSPK)",
  brandTagline: "Portal Karier & Rekrutmen Resmi",
  mobilePortalBadge: "Rekrutmen",
  moduleClosedTitle: "Form lamaran sedang tidak aktif",
  moduleClosedBody: "Portal lamaran publik PSPK sedang dinonaktifkan sementara waktu.",
  notFoundTitle: "Halaman ini tidak ditemukan",
  notFoundBody:
    "Link lowongan yang Anda buka tidak ditemukan atau sudah tidak berlaku. Periksa kembali link yang Anda terima.",
  closedTitle: "Lowongan ini sudah ditutup",
  closedBody:
    "Lowongan ini sudah ditutup. Terima kasih sudah berminat bergabung dengan PSPK.",
  draftTitle: "Lowongan belum dibuka",
  draftBody: "Lowongan ini masih disiapkan oleh tim HR PSPK dan belum menerima lamaran.",
  sections: {
    personal: "Data Diri",
    education: "Pendidikan & Pengalaman",
    additionalInfo: "Informasi Tambahan",
    questions: "Pertanyaan Khusus Posisi",
    documents: "Unggah Berkas",
    consent: "Persetujuan Pengelolaan Data Pribadi (UU PDP)",
  },
  sectionDescriptions: {
    personal: "Pastikan email dan nomor WhatsApp aktif untuk komunikasi proses seleksi.",
    education: "Ringkasan latar belakang pendidikan dan pengalaman kerja terakhir Anda.",
    additionalInfo: "Tautan profil profesional dan informasi ketersediaan bergabung.",
    questions: "Jawab pertanyaan berikut sesuai pengalaman dan kesiapan Anda.",
    documents: "Unggah dokumen pendukung sesuai kategori yang diminta.",
    consent: "Konfirmasi persetujuan pemrosesan data sesuai regulasi privasi yang berlaku.",
  },
  submitButton: "Kirim Lamaran",
  submittingButton: "Mengirim Lamaran...",
  successTitle: "Lamaran Berhasil Dikirim",
  successMessage:
    "Terima kasih sudah berminat bergabung dengan PSPK. Tim kami akan menghubungi Anda lewat email bila ada kelanjutan.",
  requiredLegend: "Kolom bertanda * wajib diisi.",
  uploadHint: "Unggah berkas dalam format PDF, JPG, PNG, atau WebP.",
} as const;
