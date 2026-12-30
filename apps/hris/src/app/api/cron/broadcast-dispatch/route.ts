import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@pspk/db";
import {
  processBroadcast,
  dispatchScheduledBroadcasts,
} from "@/server/services/broadcast-email.service";

export const dynamic = "force-dynamic";

/**
 * Route handler cron untuk memproses antrean email broadcast yang tertunda (QUEUED)
 * atau yang mengalami lease timeout saat worker sebelumnya crash (hung lease).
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

  const authHeader = req.headers.get("authorization");
  const expectedAuth = `Bearer ${cronSecret}`;
  const isAuthorized = (() => {
    if (!authHeader) return false;
    const authBuf = Buffer.from(authHeader);
    const expBuf = Buffer.from(expectedAuth);
    if (authBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(authBuf, expBuf);
  })();

  if (!isAuthorized) {
    return NextResponse.json(
      { error: "Akses ditolak: Secret cron tidak valid atau tidak disertakan." },
      { status: 401 },
    );
  }

  try {
    // 1. Dispatch pengumuman berstatus SCHEDULED yang telah jatuh tempo
    const scheduledDispatchResult = await dispatchScheduledBroadcasts();

    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

    // 2. Ambil daftar broadcast yang perlu diproses (QUEUED atau hung SENDING)
    const candidateBroadcasts = await prisma.emailBroadcast.findMany({
      where: {
        OR: [
          { status: "QUEUED" },
          {
            status: "SENDING",
            OR: [{ lockedAt: null }, { lockedAt: { lt: fiveMinutesAgo } }],
          },
        ],
      },
      select: { id: true, subject: true, status: true },
      take: 10,
      orderBy: { createdAt: "asc" },
    });

    const results = [];
    let quotaDeferred = false;
    for (const b of candidateBroadcasts) {
      try {
        const processResult = await processBroadcast(b.id);
        results.push({
          id: b.id,
          subject: b.subject,
          result: processResult,
        });
        if (processResult.deferred) {
          quotaDeferred = true;
          break;
        }
      } catch (err: unknown) {
        console.error(`Gagal memproses broadcast id ${b.id} pada cron:`, err);
        results.push({
          id: b.id,
          subject: b.subject,
          error: err instanceof Error ? err.message : "Kesalahan prosesor",
        });
      }
    }

    return NextResponse.json({
      success: true,
      scheduledDispatch: scheduledDispatchResult,
      processedCandidates: candidateBroadcasts.length,
      quotaDeferred,
      details: results,
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    console.error("Gagal menjalankan cron broadcast-dispatch:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan internal saat memproses antrean broadcast." },
      { status: 500 },
    );
  }
}
