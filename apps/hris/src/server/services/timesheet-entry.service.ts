import { z } from "zod";
import {
  prisma,
  resolveClientTimeZone,
  getTodayDateStringInTimeZone,
  diffCalendarDays,
  type TimesheetStatus,
} from "@pspk/db";

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const TimesheetLinkSchema = z.object({
  url: z
    .string()
    .trim()
    .url("Tautan bukti harus berupa URL yang valid (diawali https:// atau http://).")
    .refine(
      (url) => url.startsWith("https://") || url.startsWith("http://"),
      "Tautan bukti harus diawali http:// atau https://.",
    ),
  label: z.string().trim().max(120, "Nama tautan maksimal 120 karakter.").optional(),
});

export const TimesheetEntryInputSchema = z.object({
  workDate: z
    .string()
    .trim()
    .regex(ISO_DATE_REGEX, "Format tanggal kerja harus YYYY-MM-DD."),
  mode: z.enum(["RANGE", "DURATION"]),
  startMinute: z.number().int().min(0).max(1439).nullable().optional(),
  endMinute: z.number().int().min(1).max(1440).nullable().optional(),
  durationMinutes: z.number().int().min(1).max(1440).optional(),
  description: z
    .string()
    .trim()
    .min(5, "Deskripsi pekerjaan minimal 5 karakter.")
    .max(2000, "Deskripsi pekerjaan maksimal 2000 karakter."),
  projectTag: z.string().trim().max(80, "Tag proyek maksimal 80 karakter.").optional().nullable(),
  lateReason: z.string().trim().max(500, "Alasan keterlambatan maksimal 500 karakter.").optional().nullable(),
  clientId: z.string().trim().max(100).optional().nullable(),
  clientTimeZone: z.string().trim().max(100).optional().nullable(),
  links: z.array(TimesheetLinkSchema).max(5, "Maksimal 5 tautan per entri.").optional(),
});

export type TimesheetEntryInput = z.infer<typeof TimesheetEntryInputSchema>;

/**
 * Mengonversi tanggal murni YYYY-MM-DD ke Date UTC 00:00:00 untuk kolom @db.Date Prisma.
 */
export function isoDateToUtcDate(dateStr: string): Date {
  if (!ISO_DATE_REGEX.test(dateStr)) {
    throw new Error(`Format tanggal tidak valid: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    throw new Error(`Tanggal kalender tidak valid: ${dateStr}`);
  }
  return dt;
}

/**
 * Memformat Date @db.Date Prisma menjadi string YYYY-MM-DD tanpa pergeseran timezone.
 */
export function utcDateToIsoString(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Memvalidasi dan menormalkan input waktu (mode RANGE vs DURATION) sesuai BR-03 & D6.
 */
export function parseEntryTimeInputs(input: {
  mode: "RANGE" | "DURATION";
  startMinute?: number | null;
  endMinute?: number | null;
  durationMinutes?: number;
}): { startMinute: number | null; endMinute: number | null; durationMinutes: number } {
  if (input.mode === "RANGE") {
    const start = input.startMinute;
    const end = input.endMinute;
    if (start === null || start === undefined || end === null || end === undefined) {
      throw new Error("Jam mulai dan jam selesai wajib diisi pada mode rentang waktu.");
    }
    if (start < 0 || start > 1439 || end < 1 || end > 1440) {
      throw new Error("Jam mulai/selesai harus berada pada rentang 00:00 sampai 24:00.");
    }
    if (end <= start) {
      throw new Error(
        "Jam selesai harus lebih besar dari jam mulai. Jika melewati tengah malam, pecah menjadi dua entri per tanggal.",
      );
    }
    return {
      startMinute: start,
      endMinute: end,
      durationMinutes: end - start,
    };
  }

  const duration = input.durationMinutes;
  if (!duration || duration <= 0 || duration > 1440) {
    throw new Error("Durasi kerja harus antara 1 menit hingga 24 jam (1440 menit).");
  }

  return {
    startMinute: null,
    endMinute: null,
    durationMinutes: duration,
  };
}

/**
 * Mengevaluasi BR-02 (tidak di masa depan) dan BR-07 (batas isi mundur tanpa alasan)
 * memakai timezone lokal pegawai tervalidasi dengan fallback ke standar kantor.
 */
export function evaluateWorkDateRules(params: {
  workDate: string;
  backdateDays: number;
  clientTimeZone?: string | null;
  orgTimeZone?: string;
  lateReason?: string | null;
  now?: Date;
}): { isLate: boolean; effectiveTimeZone: string; todayStr: string } {
  const effectiveTimeZone = resolveClientTimeZone(params.clientTimeZone, params.orgTimeZone);
  const todayStr = getTodayDateStringInTimeZone(effectiveTimeZone, params.now ?? new Date());

  // BR-02: Tidak boleh di masa depan
  if (diffCalendarDays(todayStr, params.workDate) > 0) {
    throw new Error("Tanggal kerja tidak boleh berada di masa depan.");
  }

  // BR-07: Lebih tua dari backdateDays wajib alasan & ditandai terlambat
  const daysAgo = diffCalendarDays(params.workDate, todayStr);
  const isLate = daysAgo > params.backdateDays;

  if (isLate && (!params.lateReason || params.lateReason.trim().length < 5)) {
    throw new Error(
      `Pengisian mundur lebih dari ${params.backdateDays} hari wajib menyertakan alasan keterlambatan minimal 5 karakter.`,
    );
  }

  return { isLate, effectiveTimeZone, todayStr };
}

export interface ExistingDayEntryWindow {
  id: string;
  startMinute: number | null;
  endMinute: number | null;
  durationMinutes: number;
}

/**
 * Validasi BR-04 (anti tumpang tindih) & BR-05 (maksimal 1440 menit/hari).
 */
export function validateTimeRangeAndDailyLimits(params: {
  existingEntries: ExistingDayEntryWindow[];
  startMinute: number | null;
  endMinute: number | null;
  durationMinutes: number;
}): void {
  const totalExistingMinutes = params.existingEntries.reduce(
    (sum, item) => sum + item.durationMinutes,
    0,
  );

  if (totalExistingMinutes + params.durationMinutes > 1440) {
    const remaining = Math.max(0, 1440 - totalExistingMinutes);
    throw new Error(
      `Total jam kerja pada tanggal ini melebihi batas 24 jam (1440 menit). Sisa kapasitas hari ini: ${remaining} menit.`,
    );
  }

  if (params.startMinute !== null && params.endMinute !== null) {
    for (const existing of params.existingEntries) {
      if (existing.startMinute === null || existing.endMinute === null) continue;
      if (params.startMinute < existing.endMinute && params.endMinute > existing.startMinute) {
        throw new Error("Rentang waktu tumpang tindih dengan catatan kerja lain pada tanggal yang sama.");
      }
    }
  }
}

/**
 * Memeriksa penguncian entri/periode untuk aksi buat, ubah, atau hapus (BR-08 & BR-09).
 * Mengembalikan `targetSubmissionId` apabila tanggal tersebut berada dalam pengajuan berstatus REVISION_REQUESTED.
 */
export async function resolveEntryPeriodSubmissionState(params: {
  employeeId: string;
  workDateUtc: Date;
  currentSubmissionStatus?: TimesheetStatus | null;
  currentSubmissionId?: string | null;
}): Promise<{ targetSubmissionId: string | null }> {
  // Jika entri sudah terikat pada pengajuan, hanya boleh diubah/dihapus saat REVISION_REQUESTED
  if (params.currentSubmissionId && params.currentSubmissionStatus !== "REVISION_REQUESTED") {
    throw new Error(
      "Entri ini sudah terkunci karena terikat pada pengajuan timesheet. Gunakan alur revisi atau tarik pengajuan jika masih memungkinkan.",
    );
  }

  // Cek apakah workDate jatuh di rentang pengajuan ENTRY aktif lain milik pegawai
  const coveringActive = await prisma.timesheetSubmission.findFirst({
    where: {
      employeeId: params.employeeId,
      source: "ENTRY",
      status: { in: ["PENDING", "IN_REVIEW", "REVISION_REQUESTED", "APPROVED"] },
      periodStart: { lte: params.workDateUtc },
      periodEnd: { gte: params.workDateUtc },
    },
    select: { id: true, status: true },
  });

  if (!coveringActive) {
    return { targetSubmissionId: null };
  }

  if (coveringActive.status !== "REVISION_REQUESTED") {
    throw new Error(
      "Tanggal tersebut sudah tercakup dalam pengajuan timesheet yang sedang diproses atau sudah disetujui.",
    );
  }

  return { targetSubmissionId: coveringActive.id };
}
