export type OffboardingStatusValue =
  | "PENDING_MANAGER"
  | "PENDING_HR"
  | "IN_PROGRESS"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED";

export type OffboardingTypeValue = "RESIGNATION" | "CONTRACT_END" | "RETIREMENT";
export type OffboardingTemplateValue = "EMPLOYEE" | "CONSULTANT";
export type HandoverStatusValue = "DRAFT" | "SUBMITTED" | "VERIFIED" | "REVISION";
export type ClearanceStatusValue = "PENDING" | "DONE" | "NOT_APPLICABLE";
export type ClearanceSourceValue = "ASSET" | "CREDENTIAL" | "ACCOUNT" | "MANUAL";
export type ClearanceResponsibleValue = "HR" | "IT";
export type ExitReasonValue =
  | "A1_CAREER"
  | "A2_INCOME"
  | "B1_MANAGER"
  | "B2_JOB_TYPE"
  | "B3_POLICY"
  | "B4_LEADERSHIP"
  | "B5_ROTATION"
  | "B6_ENVIRONMENT"
  | "C1_EDUCATION"
  | "C2_FAMILY"
  | "C3_HEALTH"
  | "C4_HOMETOWN"
  | "C5_DISTANCE"
  | "D1_CONTRACT_END"
  | "D2_RETIREMENT";

export type OffboardingViewerRole = "EMPLOYEE" | "MANAGER" | "HR" | "FINAL_APPROVER" | "IT";

export interface ExitReasonOption {
  value: ExitReasonValue;
  code: string;
  group: string;
  label: string;
}

export const EXIT_REASON_OPTIONS: readonly ExitReasonOption[] = [
  { value: "A1_CAREER", code: "A.1", group: "Karir & Kompensasi", label: "Pengembangan atau peningkatan karir" },
  { value: "A2_INCOME", code: "A.2", group: "Karir & Kompensasi", label: "Penghasilan yang lebih tinggi" },
  { value: "B1_MANAGER", code: "B.1", group: "Lingkungan & Kepemimpinan", label: "Tidak puas terhadap atasan langsung" },
  { value: "B2_JOB_TYPE", code: "B.2", group: "Lingkungan & Kepemimpinan", label: "Tidak puas terhadap jenis pekerjaan" },
  { value: "B3_POLICY", code: "B.3", group: "Lingkungan & Kepemimpinan", label: "Tidak puas terhadap kebijakan yayasan" },
  { value: "B4_LEADERSHIP", code: "B.4", group: "Lingkungan & Kepemimpinan", label: "Tidak puas terhadap pola kepemimpinan" },
  { value: "B5_ROTATION", code: "B.5", group: "Lingkungan & Kepemimpinan", label: "Tidak puas dengan mutasi atau rotasi" },
  { value: "B6_ENVIRONMENT", code: "B.6", group: "Lingkungan & Kepemimpinan", label: "Tidak puas dengan lingkungan kerja" },
  { value: "C1_EDUCATION", code: "C.1", group: "Faktor Pribadi", label: "Meneruskan pendidikan" },
  { value: "C2_FAMILY", code: "C.2", group: "Faktor Pribadi", label: "Tanggung jawab terhadap keluarga (ikut suami/istri)" },
  { value: "C3_HEALTH", code: "C.3", group: "Faktor Pribadi", label: "Masalah kesehatan" },
  { value: "C4_HOMETOWN", code: "C.4", group: "Faktor Pribadi", label: "Kembali ke kampung halaman" },
  { value: "C5_DISTANCE", code: "C.5", group: "Faktor Pribadi", label: "Jarak dengan tempat kerja" },
  { value: "D1_CONTRACT_END", code: "D.1", group: "Kontrak & Purna Tugas", label: "Berakhirnya PKWT" },
  { value: "D2_RETIREMENT", code: "D.2", group: "Kontrak & Purna Tugas", label: "Pensiun" },
];

export const ACTIVE_OFFBOARDING_STATUS_SET = new Set<string>([
  "PENDING_MANAGER",
  "PENDING_HR",
  "IN_PROGRESS",
  "PENDING_APPROVAL",
  "APPROVED",
]);

export function offboardingStatusLabel(status: string): string {
  switch (status) {
    case "PENDING_MANAGER":
      return "Menunggu Konfirmasi Atasan";
    case "PENDING_HR":
      return "Menunggu Tinjauan HR";
    case "IN_PROGRESS":
      return "Sedang Diproses";
    case "PENDING_APPROVAL":
      return "Menunggu Pengesahan";
    case "APPROVED":
      return "Disahkan";
    case "COMPLETED":
      return "Selesai";
    case "REJECTED":
      return "Ditolak";
    case "CANCELLED":
      return "Dibatalkan";
    default:
      return status;
  }
}

export function offboardingTypeLabel(type: string): string {
  switch (type) {
    case "RESIGNATION":
      return "Mengundurkan Diri";
    case "CONTRACT_END":
      return "Kontrak Berakhir";
    case "RETIREMENT":
      return "Pensiun";
    default:
      return type;
  }
}

export function handoverStatusLabel(status: string): string {
  switch (status) {
    case "DRAFT":
      return "Draf";
    case "SUBMITTED":
      return "Menunggu Verifikasi";
    case "VERIFIED":
      return "Terverifikasi";
    case "REVISION":
      return "Perlu Revisi";
    default:
      return status;
  }
}

export function clearanceStatusLabel(status: string): string {
  switch (status) {
    case "PENDING":
      return "Belum Selesai";
    case "DONE":
      return "Selesai";
    case "NOT_APPLICABLE":
      return "Tidak Berlaku";
    default:
      return status;
  }
}

export function clearanceSourceLabel(source: string): string {
  switch (source) {
    case "ASSET":
      return "Aset Kantor";
    case "CREDENTIAL":
      return "Kredensial Sistem";
    case "ACCOUNT":
      return "Akun Kerja";
    case "MANUAL":
      return "Item Tambahan";
    default:
      return source;
  }
}

export function documentCategoryLabel(category: string): string {
  switch (category) {
    case "RESIGN_LETTER":
      return "Surat Pengunduran Diri";
    case "HANDOVER":
      return "Dokumen Serah Terima";
    case "OTHER":
      return "Dokumen Pendukung";
    default:
      return category;
  }
}

export function eventActionLabel(action: string): string {
  switch (action) {
    case "SUBMITTED":
      return "Pengajuan dikirim";
    case "CREATED_BY_HR":
      return "Kasus dibuat oleh HR";
    case "NOTICE_WAIVED":
      return "Pengecualian aturan 30 hari dicatat HR";
    case "MANAGER_CONFIRMED":
      return "Atasan mengonfirmasi pengajuan";
    case "MANAGER_OBJECTED":
      return "Atasan mencatat keberatan";
    case "HR_APPROVED":
      return "HR menerima dan memulai proses offboarding";
    case "DATE_CHANGED":
      return "Tanggal terakhir bekerja diubah HR";
    case "HANDOVER_SUBMITTED":
      return "Serah terima dikirim untuk verifikasi";
    case "HANDOVER_VERIFIED":
      return "Baris serah terima diverifikasi";
    case "HANDOVER_REVISION":
      return "Atasan meminta revisi serah terima";
    case "FEEDBACK_SAVED":
      return "Umpan balik disimpan";
    case "INTERVIEW_SUBMITTED":
      return "Formulir exit interview dikirim";
    case "INTERVIEW_SCHEDULED":
      return "Jadwal exit interview ditetapkan";
    case "INTERVIEW_COMPLETED":
      return "Exit interview diselesaikan HR";
    case "CLEARANCE_UPDATED":
      return "Checklist fasilitas diperbarui";
    case "ASSET_RETURNED":
      return "Pengembalian aset dikonfirmasi HR";
    case "IT_CLEARANCE_CONFIRMED":
      return "Item akun atau kredensial dikonfirmasi Admin IT";
    case "REQUIREMENT_SKIPPED":
      return "Syarat dilewati HR dengan alasan tertulis";
    case "DOCUMENT_UPLOADED":
      return "Dokumen diunggah";
    case "SUBMITTED_FOR_APPROVAL":
      return "Diajukan untuk pengesahan akhir";
    case "FINAL_APPROVED":
      return "Disahkan oleh pengesah akhir";
    case "HR_DIRECT_APPROVED":
      return "Disahkan langsung oleh HR";
    case "FINAL_RETURNED":
      return "Dikembalikan oleh pengesah akhir";
    case "APPROVAL_WITHDRAWN":
      return "Pengajuan pengesahan ditarik kembali HR";
    case "ACCESS_REVOKED":
      return "Akses login dicabut otomatis";
    case "COMPLETED_NOW":
      return "Dinonaktifkan langsung oleh HR";
    case "REASSIGN_SUBORDINATES":
      return "Bawahan langsung dialihkan ke atasan baru";
    case "CLOSED":
      return "Kasus offboarding selesai";
    case "CANCELLED":
      return "Kasus dibatalkan";
    default:
      return action;
  }
}

export interface NextStepGuidance {
  title: string;
  description: string;
  tone: "info" | "warning" | "success" | "muted";
  targetTab?: "ringkasan" | "serah-terima" | "umpan-balik" | "exit-interview" | "fasilitas";
  actionLabel?: string;
}

export interface NextStepCaseInput {
  status: string;
  exitAppliedAt?: Date | string | null;
  handoverRevisionCount?: number;
  handoverDraftCount?: number;
  handoverTotalCount?: number;
  handoverSkipped?: boolean;
  feedbackDone?: boolean;
  interviewSubmitted?: boolean;
  interviewCompleted?: boolean;
  interviewSkipped?: boolean;
}

export function nextStepFor(
  caseInfo: NextStepCaseInput,
  role: OffboardingViewerRole,
): NextStepGuidance {
  const accessRevoked = Boolean(caseInfo.exitAppliedAt);

  if (caseInfo.status === "COMPLETED") {
    return {
      title: "Proses offboarding selesai",
      description:
        "Seluruh tahapan administrasi telah tuntas dan arsip dokumen tersimpan di sistem.",
      tone: "success",
    };
  }

  if (caseInfo.status === "CANCELLED") {
    return {
      title: "Pengajuan dibatalkan",
      description:
        "Proses offboarding ini tidak dilanjutkan. Anda tetap tercatat aktif bekerja seperti biasa.",
      tone: "muted",
    };
  }

  if (caseInfo.status === "REJECTED") {
    return {
      title: "Pengajuan tidak dilanjutkan",
      description: "Periksa catatan pada riwayat untuk melihat keterangan dari peninjau.",
      tone: "muted",
    };
  }

  if (accessRevoked && role === "HR") {
    return {
      title: "Akses sudah dicabut, menunggu kelengkapan",
      description:
        "Akun login karyawan telah dinonaktifkan. Lengkapi item yang tersisa atau tandai dilewati dengan alasan agar kasus dapat ditutup.",
      tone: "warning",
      targetTab: "fasilitas",
      actionLabel: "Periksa kelengkapan",
    };
  }

  if (role === "EMPLOYEE") {
    switch (caseInfo.status) {
      case "PENDING_MANAGER":
        return {
          title: "Menunggu konfirmasi atasan langsung",
          description:
            "Pengajuan Anda sudah diteruskan ke atasan langsung dan tercatat di HR. Anda akan menerima notifikasi setelah atasan selesai meninjau.",
          tone: "info",
        };
      case "PENDING_HR":
        return {
          title: "Menunggu tinjauan HR",
          description:
            "HR sedang meninjau pengajuan dan menyiapkan daftar fasilitas yang perlu diselesaikan. Setelah disetujui, tab serah terima dan exit interview akan aktif.",
          tone: "info",
        };
      case "IN_PROGRESS": {
        if ((caseInfo.handoverRevisionCount ?? 0) > 0) {
          return {
            title: "Perbaiki baris serah terima pekerjaan",
            description:
              "Atasan meminta revisi pada daftar serah terima Anda. Periksa catatan revisi lalu kirim ulang agar dapat diverifikasi.",
            tone: "warning",
            targetTab: "serah-terima",
            actionLabel: "Buka Serah Terima",
          };
        }
        if (
          !caseInfo.handoverSkipped &&
          ((caseInfo.handoverTotalCount ?? 0) === 0 || (caseInfo.handoverDraftCount ?? 0) > 0)
        ) {
          return {
            title: "Lengkapi serah terima, umpan balik, dan exit interview",
            description:
              "Tambahkan rincian pekerjaan yang diserahterimakan lalu kirim ke atasan untuk diverifikasi. Sambil menunggu, isi umpan balik dan formulir exit interview.",
            tone: "warning",
            targetTab: "serah-terima",
            actionLabel: "Isi Serah Terima",
          };
        }
        if (caseInfo.feedbackDone === false) {
          return {
            title: "Lengkapi formulir umpan balik",
            description:
              "Bagikan pembelajaran dan masukan perbaikan untuk PSPK. Isian ini hanya dapat dibaca oleh HR dan pengesah akhir.",
            tone: "warning",
            targetTab: "umpan-balik",
            actionLabel: "Isi Umpan Balik",
          };
        }
        if (!caseInfo.interviewSkipped && caseInfo.interviewSubmitted === false) {
          return {
            title: "Kirim formulir exit interview",
            description:
              "Isi alasan berhenti dan saran Anda. Formulir ini bersifat rahasia dan hanya dapat dibaca oleh HR.",
            tone: "warning",
            targetTab: "exit-interview",
            actionLabel: "Isi Exit Interview",
          };
        }
        return {
          title: "Lengkapi serah terima dan pantau fasilitas",
          description:
            "Sebagian besar isian Anda sudah dikirim. Pantau verifikasi atasan, jadwal wawancara HR, dan pengembalian fasilitas hingga siap disahkan.",
          tone: "info",
          targetTab: "fasilitas",
          actionLabel: "Lihat Fasilitas",
        };
      }
      case "PENDING_APPROVAL":
        return {
          title: "Menunggu pengesahan akhir",
          description:
            "Seluruh kelengkapan utama telah diperiksa HR dan sedang menunggu pengesahan akhir.",
          tone: "info",
        };
      case "APPROVED":
        return {
          title: "Offboarding telah disahkan",
          description:
            "Proses offboarding Anda telah disahkan. Akses akun HRIS akan dinonaktifkan secara otomatis sehari setelah tanggal terakhir bekerja.",
          tone: "success",
        };
      default:
        return {
          title: "Pantau status pengajuan",
          description: "Periksa rincian kasus dan riwayat untuk melihat perkembangan terbaru.",
          tone: "info",
        };
    }
  }

  if (role === "MANAGER") {
    switch (caseInfo.status) {
      case "PENDING_MANAGER":
        return {
          title: "Tinjau pengajuan: konfirmasi atau catat keberatan",
          description:
            "Periksa tanggal terakhir bekerja dan surat pengunduran diri bawahan Anda, lalu konfirmasi atau catat keberatan untuk diteruskan ke HR.",
          tone: "warning",
        };
      case "IN_PROGRESS":
        return {
          title: "Verifikasi serah terima pekerjaan",
          description:
            "Periksa baris serah terima yang dikirim bawahan Anda. Verifikasi baris yang sudah sesuai atau minta revisi dengan catatan.",
          tone: "warning",
          targetTab: "serah-terima",
          actionLabel: "Periksa Serah Terima",
        };
      default:
        return {
          title: "Pantau perkembangan offboarding bawahan",
          description: "Proses sedang ditangani oleh HR atau menunggu pengesahan akhir.",
          tone: "info",
        };
    }
  }

  if (role === "FINAL_APPROVER") {
    if (caseInfo.status === "PENDING_APPROVAL") {
      return {
        title: "Berikan pengesahan akhir",
        description:
          "Tinjau ringkasan serah terima, kelengkapan fasilitas, dan umpan balik karyawan, lalu sahkan atau kembalikan ke HR bila masih ada yang kurang.",
        tone: "warning",
      };
    }
    return {
      title: "Tidak ada tindakan pengesahan saat ini",
      description: "Kasus tidak sedang berada pada tahap menunggu pengesahan akhir.",
      tone: "info",
    };
  }

  if (role === "IT") {
    return {
      title: "Konfirmasi pencabutan akun dan kredensial",
      description:
        "Pastikan akses perangkat, email kantor, dan kredensial PIC telah dialihkan sebelum mengonfirmasi setiap item.",
      tone: "warning",
    };
  }

  // HR
  switch (caseInfo.status) {
    case "PENDING_MANAGER":
      return {
        title: "Menunggu konfirmasi atasan langsung",
        description:
          "Anda dapat mengingatkan atasan bila diperlukan, atau mengubah tanggal terakhir bekerja jika ada kesepakatan khusus.",
        tone: "info",
      };
    case "PENDING_HR":
      return {
        title: "Tinjau pengajuan dan mulai proses offboarding",
        description:
          "Pilih versi formulir serah terima (Karyawan atau Konsultan), periksa ikatan dinas, lalu setujui agar checklist fasilitas otomatis terbentuk.",
        tone: "warning",
      };
    case "IN_PROGRESS":
      return {
        title: "Pantau kelengkapan hingga siap disahkan",
        description:
          "Pastikan serah terima terverifikasi, fasilitas dan item IT selesai, umpan balik terisi, serta exit interview selesai (atau dilewati dengan alasan).",
        tone: "warning",
      };
    case "PENDING_APPROVAL":
      return {
        title: "Menunggu pengesahan akhir",
        description:
          "Anda dapat mengirim pengingat kepada pengesah atau menarik kembali pengajuan bila ada data yang perlu diperbaiki.",
        tone: "info",
      };
    case "APPROVED":
      return {
        title: "Siap ditutup otomatis setelah tanggal terakhir",
        description:
          "Akses akan dicabut otomatis sehari setelah tanggal terakhir bekerja. Gunakan tombol Nonaktifkan Sekarang hanya bila diperlukan lebih awal.",
        tone: "success",
      };
    default:
      return {
        title: "Pantau kasus offboarding",
        description: "Periksa ringkasan dan riwayat perubahan kasus.",
        tone: "info",
      };
  }
}

export function formatOffboardingDate(date: Date | string | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

export function formatOffboardingDateTime(date: Date | string | null | undefined): string {
  if (!date) return "-";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "-";
  return `${new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(d)} WIB`;
}

export function formatTenureIndonesia(
  joinDate: Date | string,
  refDate: Date | string = new Date(),
): string {
  const start = typeof joinDate === "string" ? new Date(joinDate) : joinDate;
  const end = typeof refDate === "string" ? new Date(refDate) : refDate;
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return "-";

  let months =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    (end.getUTCMonth() - start.getUTCMonth());
  if (end.getUTCDate() < start.getUTCDate()) {
    months -= 1;
  }
  const safeMonths = Math.max(0, months);
  const years = Math.floor(safeMonths / 12);
  const remMonths = safeMonths % 12;
  if (years === 0) return `${remMonths} bulan`;
  if (remMonths === 0) return `${years} tahun`;
  return `${years} tahun ${remMonths} bulan`;
}
