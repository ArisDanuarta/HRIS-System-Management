import type { PrismaClient } from "@prisma/client";

export interface TimesheetPeriod {
  payrollYear: number;
  payrollMonth: number;
  start: string;
  end: string;
}

export interface TimesheetConfig {
  cutoffDay: number;
  backdateDays: number;
  maxAttachmentsPerEntry: number;
  maxAttachmentMb: number;
  timezone: string;
}

export const TIMESHEET_SETTING_KEYS = {
  CUTOFF_DAY: "timesheet.cutoff_day",
  BACKDATE_DAYS: "timesheet.backdate_days",
  MAX_ATTACHMENTS_PER_ENTRY: "timesheet.max_attachments_per_entry",
  MAX_ATTACHMENT_MB: "timesheet.max_attachment_mb",
  TIMEZONE: "timesheet.timezone",
} as const;

export const DEFAULT_TIMESHEET_CONFIG: TimesheetConfig = {
  cutoffDay: 20,
  backdateDays: 2,
  maxAttachmentsPerEntry: 5,
  maxAttachmentMb: 10,
  timezone: "Asia/Jakarta",
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInUtcMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseIsoDateParts(dateStr: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    throw new Error(`Format tanggal tidak valid (harus YYYY-MM-DD): ${dateStr}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Tanggal kalender tidak valid: ${dateStr}`);
  }
  return { year, month, day };
}

function formatUtcDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/**
 * Menghitung rentang tanggal periode timesheet (tanggal murni YYYY-MM-DD)
 * berdasarkan bulan/tahun payroll dan tanggal cutoff (1-28).
 */
export function getTimesheetPeriod(
  payrollYear: number,
  payrollMonth: number,
  cutoffDay: number,
): TimesheetPeriod {
  if (!Number.isInteger(payrollYear) || payrollYear < 2000 || payrollYear > 2100) {
    throw new Error(`Tahun payroll tidak valid: ${payrollYear}`);
  }
  if (!Number.isInteger(payrollMonth) || payrollMonth < 1 || payrollMonth > 12) {
    throw new Error(`Bulan payroll tidak valid (harus 1-12): ${payrollMonth}`);
  }
  if (!Number.isInteger(cutoffDay) || cutoffDay < 1 || cutoffDay > 28) {
    throw new Error(`Tanggal cutoff tidak valid (harus 1-28): ${cutoffDay}`);
  }

  const prevMonth = payrollMonth === 1 ? 12 : payrollMonth - 1;
  const prevYear = payrollMonth === 1 ? payrollYear - 1 : payrollYear;

  // Clamp cutoff bulan lalu ke akhir bulan (aman untuk Februari 28/29), lalu tambah 1 hari.
  const prevCutoffDay = Math.min(cutoffDay, daysInUtcMonth(prevYear, prevMonth));
  const startDate = new Date(Date.UTC(prevYear, prevMonth - 1, prevCutoffDay + 1));

  const endDay = Math.min(cutoffDay, daysInUtcMonth(payrollYear, payrollMonth));
  const endDate = new Date(Date.UTC(payrollYear, payrollMonth - 1, endDay));

  return {
    payrollYear,
    payrollMonth,
    start: formatUtcDate(startDate),
    end: formatUtcDate(endDate),
  };
}

/**
 * Mengembalikan daftar periode timesheet valid secara berurutan dari periode terbaru.
 */
export function getAvailableTimesheetPeriods(
  referenceDateStr: string,
  cutoffDay: number,
  countBack = 6,
): TimesheetPeriod[] {
  const { year, month, day } = parseIsoDateParts(referenceDateStr);
  const clampedCutoff = Math.min(cutoffDay, daysInUtcMonth(year, month));

  let cursorYear = year;
  let cursorMonth = month;
  if (day > clampedCutoff) {
    cursorMonth = month === 12 ? 1 : month + 1;
    cursorYear = month === 12 ? year + 1 : year;
  }

  const periods: TimesheetPeriod[] = [];
  for (let i = 0; i < countBack; i++) {
    periods.push(getTimesheetPeriod(cursorYear, cursorMonth, cutoffDay));
    cursorMonth = cursorMonth === 1 ? 12 : cursorMonth - 1;
    if (cursorMonth === 12) {
      cursorYear -= 1;
    }
  }

  return periods;
}

/**
 * Memvalidasi IANA timezone dari perangkat klien dengan fallback aman ke zona waktu standar kantor.
 */
export function resolveClientTimeZone(
  clientTimeZone?: string | null,
  orgTimeZone: string = DEFAULT_TIMESHEET_CONFIG.timezone,
): string {
  const safeOrgTz = isValidTimeZone(orgTimeZone) ? orgTimeZone : DEFAULT_TIMESHEET_CONFIG.timezone;
  if (!clientTimeZone || typeof clientTimeZone !== "string") {
    return safeOrgTz;
  }
  const trimmed = clientTimeZone.trim();
  return isValidTimeZone(trimmed) ? trimmed : safeOrgTz;
}

function isValidTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Mengambil tanggal kalender lokal (YYYY-MM-DD) pada timezone tertentu.
 */
export function getTodayDateStringInTimeZone(
  timeZone: string = DEFAULT_TIMESHEET_CONFIG.timezone,
  now: Date = new Date(),
): string {
  const safeTz = resolveClientTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;

  if (!year || !month || !day) {
    return formatUtcDate(now);
  }
  return `${year}-${month}-${day}`;
}

/**
 * Menghitung selisih hari kalender (toDateStr - fromDateStr) tanpa pergeseran DST/jam.
 */
export function diffCalendarDays(fromDateStr: string, toDateStr: string): number {
  const from = parseIsoDateParts(fromDateStr);
  const to = parseIsoDateParts(toDateStr);
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toMs - fromMs) / 86_400_000);
}

function parseIntBounded(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

/**
 * Membaca konfigurasi modul timesheet dari `core.system_settings` dengan fallback standar.
 */
export async function getTimesheetConfig(dbClient: PrismaClient): Promise<TimesheetConfig> {
  try {
    const settings = await dbClient.systemSetting.findMany({
      where: {
        key: { in: Object.values(TIMESHEET_SETTING_KEYS) },
      },
    });

    const map = new Map<string, string>();
    for (const s of settings) {
      map.set(s.key, s.value);
    }

    const rawTz = map.get(TIMESHEET_SETTING_KEYS.TIMEZONE);

    return {
      cutoffDay: parseIntBounded(
        map.get(TIMESHEET_SETTING_KEYS.CUTOFF_DAY),
        DEFAULT_TIMESHEET_CONFIG.cutoffDay,
        1,
        28,
      ),
      backdateDays: parseIntBounded(
        map.get(TIMESHEET_SETTING_KEYS.BACKDATE_DAYS),
        DEFAULT_TIMESHEET_CONFIG.backdateDays,
        0,
        30,
      ),
      maxAttachmentsPerEntry: parseIntBounded(
        map.get(TIMESHEET_SETTING_KEYS.MAX_ATTACHMENTS_PER_ENTRY),
        DEFAULT_TIMESHEET_CONFIG.maxAttachmentsPerEntry,
        1,
        20,
      ),
      maxAttachmentMb: parseIntBounded(
        map.get(TIMESHEET_SETTING_KEYS.MAX_ATTACHMENT_MB),
        DEFAULT_TIMESHEET_CONFIG.maxAttachmentMb,
        1,
        50,
      ),
      timezone: isValidTimeZone(rawTz ?? "")
        ? (rawTz as string)
        : DEFAULT_TIMESHEET_CONFIG.timezone,
    };
  } catch (error) {
    console.error("Gagal membaca konfigurasi timesheet, menggunakan nilai default:", error);
    return { ...DEFAULT_TIMESHEET_CONFIG };
  }
}
