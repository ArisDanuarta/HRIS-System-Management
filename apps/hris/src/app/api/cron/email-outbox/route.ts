import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSmtpQuotaUsage } from "@pspk/db";
import { processEmailOutboxBatch } from "@/server/services/email-outbox.service";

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
 * Route handler cron pemrosesan antrean EmailOutbox (notifikasi persetujuan Cuti,
 * Timesheet, dan Offboarding) dengan penegakan kuota SMTP rolling 24 jam.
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
    const result = await processEmailOutboxBatch();
    const quota = await getSmtpQuotaUsage();

    return NextResponse.json({
      success: true,
      ...result,
      quota: {
        totalUsed: quota.totalUsed,
        totalLimit: quota.limits.totalLimit,
        totalRemaining: quota.totalRemaining,
        broadcastUsed: quota.broadcastUsed,
        broadcastLimit: quota.limits.broadcastLimit,
        broadcastRemaining: quota.broadcastRemaining,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    console.error(
      "Gagal menjalankan cron email-outbox:",
      err instanceof Error ? err.message : "unknown",
    );
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat memproses antrean email outbox." },
      { status: 500 },
    );
  }
}
