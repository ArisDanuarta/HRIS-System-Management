import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { runPendingApprovalReminderJob } from "@/server/services/approval-reminder.service";

export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(req: NextRequest, cronSecret: string): boolean {
  const authHeader = req.headers.get("authorization");
  if (!authHeader) return false;
  const expectedAuth = `Bearer ${cronSecret}`;
  const authBuf = Buffer.from(authHeader);
  const expBuf = Buffer.from(expectedAuth);
  if (authBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(authBuf, expBuf);
}

/**
 * Route handler cron pengingat harian untuk persetujuan Cuti, Timesheet, dan
 * Offboarding yang masih menunggu keputusan lebih dari 2 hari.
 *
 * Baris pengingat ditulis ke `core.email_outbox` dengan `dedupeKey` harian
 * untuk dikirimkan oleh worker `/api/cron/email-outbox` sesuai batas kuota SMTP.
 *
 * Dilindungi header: Authorization: Bearer ${CRON_SECRET}
 */
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET belum dikonfigurasi di server." },
      { status: 500 },
    );
  }

  if (!isAuthorizedCronRequest(req, cronSecret)) {
    return NextResponse.json(
      { error: "Akses ditolak: Secret cron tidak valid atau tidak disertakan." },
      { status: 401 },
    );
  }

  try {
    const summary = await runPendingApprovalReminderJob();

    return NextResponse.json({
      success: true,
      ...summary,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    console.error(
      "Gagal menjalankan cron approval-reminder:",
      err instanceof Error ? err.message : "unknown",
    );
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat memproses pengingat persetujuan." },
      { status: 500 },
    );
  }
}
