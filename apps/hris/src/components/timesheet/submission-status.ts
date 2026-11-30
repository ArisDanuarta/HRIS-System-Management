import type {
  TimesheetStatus,
  ReviewerStatus,
  TimesheetSource,
  TimesheetEventAction,
} from "@pspk/db";

export const MONTH_NAMES_ID = [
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

export const TIMESHEET_STATUS_META: Record<
  TimesheetStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  PENDING: {
    label: "Menunggu",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  IN_REVIEW: {
    label: "Sedang Ditinjau",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    dotClass: "bg-sky-500",
  },
  APPROVED: {
    label: "Disetujui",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  REVISION_REQUESTED: {
    label: "Perlu Revisi",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
    dotClass: "bg-orange-500",
  },
  REJECTED: {
    label: "Ditolak",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
    dotClass: "bg-rose-500",
  },
  WITHDRAWN: {
    label: "Ditarik Kembali",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-300",
    dotClass: "bg-slate-400",
  },
};

export const REVIEWER_STATUS_META: Record<
  ReviewerStatus,
  { label: string; badgeClass: string }
> = {
  PENDING: {
    label: "Menunggu",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  IN_REVIEW: {
    label: "Sedang Ditinjau",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
  },
  APPROVED: {
    label: "Disetujui",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  REVISION_REQUESTED: {
    label: "Minta Revisi",
    badgeClass: "bg-orange-50 text-orange-800 border-orange-200",
  },
  REJECTED: {
    label: "Ditolak",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
  },
};

export const SOURCE_META: Record<TimesheetSource, { label: string; badgeClass: string }> = {
  ENTRY: {
    label: "Catatan Harian",
    badgeClass: "bg-[#102E50]/10 text-[#102E50] border-[#102E50]/20",
  },
  SPREADSHEET: {
    label: "Arsip Spreadsheet",
    badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

export const EVENT_ACTION_LABELS: Record<TimesheetEventAction, string> = {
  SUBMITTED: "Mengajukan Timesheet",
  RESUBMITTED: "Mengajukan Ulang Setelah Revisi",
  WITHDRAWN: "Menarik Kembali Pengajuan",
  REVIEW_STARTED: "Memulai Review",
  APPROVED: "Menyetujui Timesheet",
  REVISION_REQUESTED: "Meminta Revisi Timesheet",
  REJECTED: "Menolak Timesheet",
  HOURS_ADJUSTED: "Menyesuaikan Jam Payroll",
  PAYROLL_LINKED: "Terhubung ke Periode Payroll",
  PAYROLL_REVERTED: "Payroll Dikembalikan ke Draft",
};

export function formatMinutesToHoursText(totalMinutes: number | null | undefined, fallbackHours?: number): string {
  const mins = totalMinutes ?? Math.round((fallbackHours ?? 0) * 60);
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) return `${hours} jam`;
  return `${hours}j ${rem}m`;
}

export function formatIsoDateId(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("id-ID", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatDateTimeId(isoDateTime: string): string {
  return new Date(isoDateTime).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
