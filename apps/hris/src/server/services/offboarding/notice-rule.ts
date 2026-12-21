import type { OffboardingType } from "@pspk/db";

export const NOTICE_MIN_DAYS = 30;

function parseIsoCalendarDate(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));

  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() + 1 !== month ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }

  return utcDate;
}

function formatUtcIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Menghitung tanggal terakhir bekerja paling cepat (+30 hari kalender) dalam format YYYY-MM-DD.
 */
export function computeMinLastDate(submittedOn: string): string {
  const parsed = parseIsoCalendarDate(submittedOn);
  if (!parsed) {
    throw new Error(`Format tanggal pengajuan tidak valid (harus YYYY-MM-DD): ${submittedOn}`);
  }
  parsed.setUTCDate(parsed.getUTCDate() + NOTICE_MIN_DAYS);
  return formatUtcIsoDate(parsed);
}

/**
 * Memvalidasi aturan pemberitahuan minimal 30 hari kalender untuk pengunduran diri.
 * - Tidak berlaku pada CONTRACT_END dan RETIREMENT.
 * - Pengecualian (waiver) hanya sah bila alasan tertulis tidak kosong.
 */
export function validateNoticeRule(p: {
  type: OffboardingType;
  submittedOn: string;
  requestedLastDate: string;
  waiver?: { reason: string };
}): { ok: true } | { ok: false; message: string } {
  const submittedDate = parseIsoCalendarDate(p.submittedOn);
  const lastDate = parseIsoCalendarDate(p.requestedLastDate);

  if (!submittedDate || !lastDate) {
    return {
      ok: false,
      message: "Format tanggal tidak valid. Gunakan format kalender YYYY-MM-DD.",
    };
  }

  if (p.type === "CONTRACT_END" || p.type === "RETIREMENT") {
    return { ok: true };
  }

  const diffDays = Math.round((lastDate.getTime() - submittedDate.getTime()) / 86_400_000);
  if (diffDays >= NOTICE_MIN_DAYS) {
    return { ok: true };
  }

  if (p.waiver !== undefined) {
    if (p.waiver.reason.trim().length > 0) {
      return { ok: true };
    }
    return {
      ok: false,
      message: "Alasan pengecualian aturan 30 hari wajib diisi.",
    };
  }

  const minLastDate = computeMinLastDate(p.submittedOn);
  return {
    ok: false,
    message: `Tanggal terakhir bekerja minimal ${NOTICE_MIN_DAYS} hari kalender sejak pengajuan (paling cepat ${minLastDate}).`,
  };
}
