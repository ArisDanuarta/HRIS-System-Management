/**
 * Kamus teks terpusat untuk dokumen Slip Gaji PSPK.
 * Memudahkan peninjauan konsistensi istilah Bahasa Indonesia oleh PMO/HR.
 */
export const PAYSLIP_LABELS = {
  confidentialBadge: "Rahasia",
  documentTitle: "Slip Gaji Pegawai",
  periodPrefix: "Periode",
  kindRegular: "Gaji Bulanan Reguler",
  kindThr: "Tunjangan Hari Raya (THR)",
  refPrefix: "Ref",

  // Identitas
  employeeName: "Nama",
  employeeNo: "NIP",
  position: "Jabatan",
  grade: "Grade",
  department: "Divisi",
  employmentStatus: "Status Kepegawaian",
  ptkpStatus: "Status PTKP",
  joinDate: "Tanggal Bergabung",
  tenure: "Lama Kerja",
  publishedAt: "Tanggal Terbit",
  bankAccount: "Rekening Pembayaran",

  // Tabel Pendapatan & Potongan
  earningsTitle: "Pendapatan",
  deductionsTitle: "Potongan",
  amountColumn: "Jumlah",
  totalGross: "Total (Gross)",
  totalDeduction: "Total",

  // Take Home Pay
  takeHomePayTitle: "Total Gaji yang Diterima (Take Home Pay)",
  takeHomePayAmount: "Jumlah",
  takeHomePayWords: "Terbilang",

  // Catatan Kaki & Pengesahan
  defaultNettTaxFootnote: "Pajak PPh 21 ditanggung oleh Yayasan.",
  defaultBpjsFootnote:
    "Premi BPJS porsi Yayasan dicatat pada pendapatan dan potongan dengan nilai sama sehingga tidak mengubah gaji bersih yang diterima.",
  legacyNoticeFootnote:
    "Dokumen ini merupakan arsip periode sebelum pembaruan format (rincian premi porsi Yayasan belum dipisahkan sebagai baris tersendiri).",
  electronicApproval: "Disahkan Secara Elektronik:",
  digitalValidated: "Tervalidasi Digital",
  defaultDisclaimer:
    "Dokumen ini diterbitkan secara elektronik oleh Divisi SDM & Keuangan Pusat Studi Pendidikan dan Kebijakan (PSPK). Sah tanpa tanda tangan basah maupun stempel.",
  confidentialNotice:
    "Informasi slip gaji ini bersifat rahasia dan hanya ditujukan untuk pegawai yang bersangkutan.",

  // Lampiran
  attachmentTitle: "Lampiran Slip Gaji",
  attachmentTimesheetTitle: "Rincian Catatan Jam Kerja Harian",
  attachmentOverflowTitle: "Rincian Komponen Tambahan",
} as const;

export const MONTH_NAMES_ID = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;
