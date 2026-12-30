import type { EmailSendCategory, PrismaClient } from "@prisma/client";
import { prisma } from "./index";

export const DEFAULT_SMTP_DAILY_TOTAL_LIMIT = 450;
export const DEFAULT_SMTP_DAILY_BROADCAST_LIMIT = 300;
export const SMTP_QUOTA_WINDOW_MS = 24 * 60 * 60 * 1000;
const FALLBACK_DEFER_MINUTES = 15;

export interface SmtpQuotaLimits {
  totalLimit: number;
  broadcastLimit: number;
  reservedNonBroadcastMin: number;
  windowHours: number;
}

export interface SmtpQuotaUsage {
  limits: SmtpQuotaLimits;
  windowStart: Date;
  totalUsed: number;
  broadcastUsed: number;
  transactionalUsed: number;
  authCriticalUsed: number;
  totalRemaining: number;
  broadcastRemaining: number;
  transactionalRemaining: number;
}

export interface SmtpQuotaCheckResult {
  allowed: boolean;
  availableCount: number;
  usage: SmtpQuotaUsage;
}

export interface RecordEmailSendLogInput {
  category: EmailSendCategory;
  source: string;
  recipientEmail: string;
  referenceId?: string | null;
  simulated?: boolean;
  sentAt?: Date;
}

type QuotaDbClient = Pick<PrismaClient, "emailSendLog">;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Resolves rolling 24-hour SMTP quota limits from environment variables.
 * Safe defaults assume a 500/24h Gmail limit: 450 total (50 safety buffer)
 * and max 300 for broadcast so at least 150 remain for approvals/auth/credentials.
 */
export function getSmtpQuotaLimits(
  env: Record<string, string | undefined> = process.env,
): SmtpQuotaLimits {
  const totalLimit = parsePositiveInt(
    env.SMTP_DAILY_TOTAL_LIMIT,
    DEFAULT_SMTP_DAILY_TOTAL_LIMIT,
  );
  const rawBroadcastLimit = parsePositiveInt(
    env.SMTP_DAILY_BROADCAST_LIMIT || env.BROADCAST_DAILY_LIMIT,
    DEFAULT_SMTP_DAILY_BROADCAST_LIMIT,
  );
  const broadcastLimit = Math.min(rawBroadcastLimit, totalLimit);

  return {
    totalLimit,
    broadcastLimit,
    reservedNonBroadcastMin: Math.max(0, totalLimit - broadcastLimit),
    windowHours: 24,
  };
}

/**
 * Computes rolling 24-hour SMTP usage across all email sending channels.
 * Counts only non-simulated deliveries (one row per recipient).
 */
export async function getSmtpQuotaUsage(
  db: Partial<QuotaDbClient> = prisma,
  now: Date = new Date(),
  env: Record<string, string | undefined> = process.env,
): Promise<SmtpQuotaUsage> {
  const limits = getSmtpQuotaLimits(env);
  const windowStart = new Date(now.getTime() - SMTP_QUOTA_WINDOW_MS);

  let broadcastUsed = 0;
  let transactionalUsed = 0;
  let authCriticalUsed = 0;

  if (db.emailSendLog && typeof db.emailSendLog.groupBy === "function") {
    const groups = await db.emailSendLog.groupBy({
      by: ["category"],
      where: {
        simulated: false,
        sentAt: { gte: windowStart },
      },
      _count: { id: true },
    });

    for (const g of groups) {
      const count = g._count.id;
      if (g.category === "BROADCAST") broadcastUsed = count;
      else if (g.category === "TRANSACTIONAL") transactionalUsed = count;
      else if (g.category === "AUTH_CRITICAL") authCriticalUsed = count;
    }
  }

  const totalUsed = broadcastUsed + transactionalUsed + authCriticalUsed;
  const totalRemaining = Math.max(0, limits.totalLimit - totalUsed);
  const broadcastRemaining = Math.max(
    0,
    Math.min(limits.broadcastLimit - broadcastUsed, totalRemaining),
  );
  const transactionalRemaining = totalRemaining;

  return {
    limits,
    windowStart,
    totalUsed,
    broadcastUsed,
    transactionalUsed,
    authCriticalUsed,
    totalRemaining,
    broadcastRemaining,
    transactionalRemaining,
  };
}

/**
 * Checks whether sending `requestedCount` recipient emails is permitted under the rolling 24h quota.
 * `AUTH_CRITICAL` (e.g. password reset) is never blocked, only counted in total usage.
 */
export async function checkSmtpQuotaForCategory(
  category: EmailSendCategory,
  requestedCount = 1,
  db: Partial<QuotaDbClient> = prisma,
  now: Date = new Date(),
  env: Record<string, string | undefined> = process.env,
): Promise<SmtpQuotaCheckResult> {
  const normalizedRequest = Math.max(1, Math.floor(requestedCount));
  const usage = await getSmtpQuotaUsage(db, now, env);

  if (category === "AUTH_CRITICAL") {
    return {
      allowed: true,
      availableCount: normalizedRequest,
      usage,
    };
  }

  const availableCount =
    category === "BROADCAST" ? usage.broadcastRemaining : usage.transactionalRemaining;

  return {
    allowed: availableCount >= normalizedRequest,
    availableCount,
    usage,
  };
}

/**
 * Estimates the next timestamp when a rolling 24-hour quota slot will open.
 */
export async function getNextQuotaAvailableAt(
  category: "BROADCAST" | "TRANSACTIONAL",
  db: Partial<QuotaDbClient> = prisma,
  now: Date = new Date(),
): Promise<Date> {
  const fallback = new Date(now.getTime() + FALLBACK_DEFER_MINUTES * 60 * 1000);
  const windowStart = new Date(now.getTime() - SMTP_QUOTA_WINDOW_MS);

  if (!db.emailSendLog || typeof db.emailSendLog.findFirst !== "function") {
    return fallback;
  }

  try {
    const oldest = await db.emailSendLog.findFirst({
      where: {
        simulated: false,
        sentAt: { gte: windowStart },
        ...(category === "BROADCAST" ? { category: "BROADCAST" } : {}),
      },
      orderBy: { sentAt: "asc" },
      select: { sentAt: true },
    });

    if (!oldest?.sentAt) {
      return fallback;
    }

    const candidate = new Date(oldest.sentAt.getTime() + SMTP_QUOTA_WINDOW_MS + 60 * 1000);
    return candidate > now ? candidate : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Records a single recipient email delivery into the shared rolling 24h counter.
 * Best-effort: logging errors never break an already-completed SMTP delivery.
 */
export async function recordEmailSendLog(
  input: RecordEmailSendLogInput,
  db: Partial<QuotaDbClient> = prisma,
): Promise<void> {
  if (!db.emailSendLog || typeof db.emailSendLog.create !== "function") {
    return;
  }

  const normalizedEmail = input.recipientEmail.trim().toLowerCase();
  if (!normalizedEmail) return;

  try {
    await db.emailSendLog.create({
      data: {
        category: input.category,
        source: input.source,
        recipientEmail: normalizedEmail,
        referenceId: input.referenceId ?? null,
        simulated: input.simulated ?? false,
        sentAt: input.sentAt ?? new Date(),
      },
    });
  } catch (err) {
    console.error(
      "[EMAIL QUOTA] Gagal mencatat log pengiriman email:",
      err instanceof Error ? err.message : "unknown",
    );
  }
}
