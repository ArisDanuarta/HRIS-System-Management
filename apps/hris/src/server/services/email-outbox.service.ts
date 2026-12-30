import { z } from "zod";
import {
  prisma,
  checkSmtpQuotaForCategory,
  getNextQuotaAvailableAt,
  recordEmailSendLog,
  type Prisma,
  type PrismaClient,
} from "@pspk/db";
import { normalizeOptionalEmail } from "@pspk/shared";
import {
  createSmtpTransporter,
  sendActionNotificationEmail,
} from "./email.service";

export type EmailOutboxModule = "LEAVE" | "TIMESHEET" | "OFFBOARDING";
export type EmailOutboxEntityType =
  | "LeaveRequest"
  | "TimesheetSubmission"
  | "OffboardingCase";

export const DEFAULT_OUTBOX_BATCH_SIZE = 15;
export const DEFAULT_OUTBOX_BATCH_DELAY_MS = 200;
export const OUTBOX_LOCK_TIMEOUT_MS = 5 * 60 * 1000;
export const DEFAULT_OUTBOX_MAX_ATTEMPTS = 5;
export const RETRY_BACKOFF_MINUTES = [2, 5, 15, 60, 180] as const;

export const outboxPayloadSchema = z
  .object({
    summaryText: z.string().trim().min(1).max(500),
    actionPath: z
      .string()
      .trim()
      .refine((v) => v.startsWith("/") && !v.startsWith("//") && !/[\r\n]/.test(v), {
        message: "actionPath harus berupa jalur relatif portal yang diawali '/'.",
      }),
    actionLabel: z.string().trim().min(1).max(60).optional(),
    moduleLabel: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export type EmailOutboxPayload = z.infer<typeof outboxPayloadSchema>;

export interface EmailOutboxGuardMeta {
  reviewerEmployeeId?: string;
  expectedReviewerStatus?: string;
  requirePendingHandoverSubmitted?: boolean;
  requirePendingHandoverRevision?: boolean;
  requirePendingItClearance?: boolean;
}

export interface EnqueueEmailOutboxInput {
  dedupeKey: string;
  module: EmailOutboxModule;
  eventType: string;
  entityType: EmailOutboxEntityType;
  entityId: string;
  expectedStatus?: string | null;
  guardMeta?: EmailOutboxGuardMeta | null;
  recipientUserId?: string | null;
  recipientEmail: string;
  recipientName: string;
  subject: string;
  templateKey?: string;
  payload: EmailOutboxPayload;
  maxAttempts?: number;
}

export interface RelevanceCheckResult {
  relevant: boolean;
  reason?: string;
}

export interface ProcessEmailOutboxResult {
  claimedCount: number;
  sentCount: number;
  skippedCount: number;
  retriedCount: number;
  failedCount: number;
  deferredByQuotaCount: number;
  simulated: boolean;
}

type OutboxTxClient = Pick<Prisma.TransactionClient, "emailOutbox"> | Pick<PrismaClient, "emailOutbox">;

const SIMPLE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Resolves the target recipient email address with safe fallback order.
 * For offboarding communications when the work account is inactive/revoked,
 * set `preferPersonal: true` to prioritize personalEmail.
 */
export function resolveOutboxRecipientEmail(input: {
  userEmail?: string | null;
  workEmail?: string | null;
  personalEmail?: string | null;
  preferPersonal?: boolean;
}): string | null {
  const candidates = input.preferPersonal
    ? [input.personalEmail, input.userEmail, input.workEmail]
    : [input.userEmail, input.workEmail, input.personalEmail];

  for (const raw of candidates) {
    const normalized = normalizeOptionalEmail(raw);
    if (normalized && SIMPLE_EMAIL_REGEX.test(normalized)) {
      return normalized;
    }
  }
  return null;
}

/**
 * Computes exponential backoff timestamp for failed SMTP attempts.
 */
export function computeNextRetryAt(attemptsAfterFailure: number, now: Date = new Date()): Date {
  const idx = Math.max(0, Math.min(attemptsAfterFailure - 1, RETRY_BACKOFF_MINUTES.length - 1));
  const minutes = RETRY_BACKOFF_MINUTES[idx] ?? RETRY_BACKOFF_MINUTES[RETRY_BACKOFF_MINUTES.length - 1]!;
  return new Date(now.getTime() + minutes * 60 * 1000);
}

/**
 * Enqueues one or more outbox rows atomically inside the caller's Prisma transaction.
 * Duplicate `dedupeKey` entries are silently ignored via `skipDuplicates: true`.
 */
export async function enqueueEmailOutboxMany(
  tx: OutboxTxClient,
  inputs: EnqueueEmailOutboxInput[],
): Promise<number> {
  if (inputs.length === 0) return 0;

  const seenKeys = new Set<string>();
  const rows: Prisma.EmailOutboxCreateManyInput[] = [];

  for (const item of inputs) {
    const dedupeKey = item.dedupeKey.trim();
    const recipientEmail = normalizeOptionalEmail(item.recipientEmail);
    if (!dedupeKey || !recipientEmail || !SIMPLE_EMAIL_REGEX.test(recipientEmail)) {
      continue;
    }
    if (seenKeys.has(dedupeKey)) {
      continue;
    }
    seenKeys.add(dedupeKey);

    const validatedPayload = outboxPayloadSchema.parse(item.payload);
    const subject = item.subject.trim();
    if (!subject) continue;

    rows.push({
      dedupeKey,
      module: item.module,
      eventType: item.eventType,
      entityType: item.entityType,
      entityId: item.entityId,
      expectedStatus: item.expectedStatus ?? null,
      guardMeta: (item.guardMeta ?? undefined) as Prisma.InputJsonValue | undefined,
      recipientUserId: item.recipientUserId ?? null,
      recipientEmail,
      recipientName: item.recipientName.trim() || "Rekan PSPK",
      subject,
      templateKey: item.templateKey || "APPROVAL_ACTION_V1",
      payload: validatedPayload as Prisma.InputJsonValue,
      status: "PENDING",
      attempts: 0,
      maxAttempts: item.maxAttempts ?? DEFAULT_OUTBOX_MAX_ATTEMPTS,
      nextRetryAt: new Date(),
    });
  }

  if (rows.length === 0) return 0;

  const result = await tx.emailOutbox.createMany({
    data: rows,
    skipDuplicates: true,
  });

  return result.count;
}

/**
 * Convenience wrapper for enqueuing a single outbox row inside a transaction.
 */
export async function enqueueEmailOutbox(
  tx: OutboxTxClient,
  input: EnqueueEmailOutboxInput,
): Promise<number> {
  return enqueueEmailOutboxMany(tx, [input]);
}

function parseExpectedStatuses(expectedStatus: string): string[] {
  return expectedStatus
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Re-checks live entity status before sending approval/action-request emails
 * so stale notifications (e.g., already approved or cancelled) are marked SKIPPED.
 */
export async function isEmailOutboxStillRelevant(
  item: {
    entityType: string;
    entityId: string;
    expectedStatus: string | null;
    guardMeta: unknown;
  },
  db: Pick<
    PrismaClient,
    "leaveRequest" | "timesheetSubmission" | "offboardingCase" | "handoverItem" | "clearanceItem"
  > = prisma,
): Promise<RelevanceCheckResult> {
  if (!item.expectedStatus) {
    return { relevant: true };
  }

  const allowedStatuses = parseExpectedStatuses(item.expectedStatus);
  const meta =
    item.guardMeta && typeof item.guardMeta === "object"
      ? (item.guardMeta as EmailOutboxGuardMeta)
      : {};

  if (item.entityType === "LeaveRequest") {
    const req = await db.leaveRequest.findUnique({
      where: { id: item.entityId },
      select: { status: true },
    });
    if (!req) {
      return { relevant: false, reason: "ENTITY_NOT_FOUND" };
    }
    if (!allowedStatuses.includes(req.status)) {
      return { relevant: false, reason: `STATUS_CHANGED:${req.status}` };
    }
    return { relevant: true };
  }

  if (item.entityType === "TimesheetSubmission") {
    const submission = await db.timesheetSubmission.findUnique({
      where: { id: item.entityId },
      select: {
        status: true,
        reviewers: {
          select: { reviewerId: true, status: true },
        },
      },
    });
    if (!submission) {
      return { relevant: false, reason: "ENTITY_NOT_FOUND" };
    }
    if (!allowedStatuses.includes(submission.status)) {
      return { relevant: false, reason: `STATUS_CHANGED:${submission.status}` };
    }
    if (meta.reviewerEmployeeId) {
      const reviewerRow = submission.reviewers.find(
        (r) => r.reviewerId === meta.reviewerEmployeeId,
      );
      if (!reviewerRow) {
        return { relevant: false, reason: "REVIEWER_NOT_ASSIGNED" };
      }
      const expectedReviewerStatuses = parseExpectedStatuses(
        meta.expectedReviewerStatus || "PENDING",
      );
      if (!expectedReviewerStatuses.includes(reviewerRow.status)) {
        return { relevant: false, reason: `REVIEWER_STATUS_CHANGED:${reviewerRow.status}` };
      }
    }
    return { relevant: true };
  }

  if (item.entityType === "OffboardingCase") {
    const offb = await db.offboardingCase.findUnique({
      where: { id: item.entityId },
      select: { status: true },
    });
    if (!offb) {
      return { relevant: false, reason: "ENTITY_NOT_FOUND" };
    }
    if (!allowedStatuses.includes(offb.status)) {
      return { relevant: false, reason: `STATUS_CHANGED:${offb.status}` };
    }

    if (meta.requirePendingHandoverSubmitted) {
      const count = await db.handoverItem.count({
        where: { caseId: item.entityId, status: "SUBMITTED" },
      });
      if (count === 0) {
        return { relevant: false, reason: "NO_SUBMITTED_HANDOVER" };
      }
    }

    if (meta.requirePendingHandoverRevision) {
      const count = await db.handoverItem.count({
        where: { caseId: item.entityId, status: "REVISION" },
      });
      if (count === 0) {
        return { relevant: false, reason: "NO_REVISION_HANDOVER" };
      }
    }

    if (meta.requirePendingItClearance) {
      const count = await db.clearanceItem.count({
        where: { caseId: item.entityId, responsible: "IT", status: "PENDING" },
      });
      if (count === 0) {
        return { relevant: false, reason: "NO_PENDING_IT_CLEARANCE" };
      }
    }

    return { relevant: true };
  }

  return { relevant: true };
}

function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNonNegativeIntEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Processes due `EmailOutbox` rows in a safe, lease-locked batch.
 * Enforces the shared rolling 24-hour SMTP quota (450 total limit), skips stale
 * pending requests, retries transient failures with exponential backoff, and
 * defers without incrementing attempts when the daily SMTP quota is exhausted.
 */
export async function processEmailOutboxBatch(options?: {
  batchSize?: number;
  batchDelayMs?: number;
  now?: Date;
}): Promise<ProcessEmailOutboxResult> {
  const now = options?.now ?? new Date();
  const batchSize =
    options?.batchSize ??
    parsePositiveIntEnv(process.env.EMAIL_OUTBOX_BATCH_SIZE, DEFAULT_OUTBOX_BATCH_SIZE);
  const batchDelayMs =
    options?.batchDelayMs ??
    parseNonNegativeIntEnv(process.env.EMAIL_OUTBOX_BATCH_DELAY_MS, DEFAULT_OUTBOX_BATCH_DELAY_MS);

  const staleLockBefore = new Date(now.getTime() - OUTBOX_LOCK_TIMEOUT_MS);

  const candidates = await prisma.emailOutbox.findMany({
    where: {
      OR: [
        {
          status: "PENDING",
          nextRetryAt: { lte: now },
        },
        {
          status: "PROCESSING",
          OR: [{ lockedAt: null }, { lockedAt: { lt: staleLockBefore } }],
        },
      ],
    },
    orderBy: [{ createdAt: "asc" }],
    take: batchSize,
  });

  const transporter = createSmtpTransporter({ pool: true });
  const isProduction = process.env.NODE_ENV === "production";
  const isSimulated = !transporter && !isProduction;

  const summary: ProcessEmailOutboxResult = {
    claimedCount: 0,
    sentCount: 0,
    skippedCount: 0,
    retriedCount: 0,
    failedCount: 0,
    deferredByQuotaCount: 0,
    simulated: isSimulated,
  };

  if (candidates.length === 0) {
    transporter?.close?.();
    return summary;
  }

  let quotaExhausted = false;
  let deferredNextRetryAt: Date | null = null;

  try {
    for (const candidate of candidates) {
      // Klaim baris secara atomik agar worker cron paralel tidak mengirim ganda
      const claimed = await prisma.emailOutbox.updateMany({
        where: {
          id: candidate.id,
          OR: [
            { status: "PENDING", nextRetryAt: { lte: now } },
            {
              status: "PROCESSING",
              OR: [{ lockedAt: null }, { lockedAt: { lt: staleLockBefore } }],
            },
          ],
        },
        data: {
          status: "PROCESSING",
          lockedAt: now,
        },
      });

      if (claimed.count !== 1) {
        continue;
      }

      summary.claimedCount += 1;

      // 1. Cek apakah status entitas masih relevan (mis. belum disetujui/dibatalkan)
      const relevance = await isEmailOutboxStillRelevant(candidate);
      if (!relevance.relevant) {
        await prisma.emailOutbox.update({
          where: { id: candidate.id },
          data: {
            status: "SKIPPED",
            skipReason: relevance.reason ?? "STALE_STATUS",
            lockedAt: null,
          },
        });
        summary.skippedCount += 1;
        continue;
      }

      // 2. Validasi payload aman sebelum kirim
      const parsedPayload = outboxPayloadSchema.safeParse(candidate.payload);
      if (!parsedPayload.success) {
        await prisma.emailOutbox.update({
          where: { id: candidate.id },
          data: {
            status: "FAILED",
            lastError: "INVALID_OUTBOX_PAYLOAD",
            lockedAt: null,
          },
        });
        summary.failedCount += 1;
        continue;
      }

      // 3. Cek kuota SMTP rolling 24 jam (mode SMTP nyata)
      if (!isSimulated) {
        if (!quotaExhausted) {
          const quotaCheck = await checkSmtpQuotaForCategory("TRANSACTIONAL", 1, prisma, now);
          if (!quotaCheck.allowed) {
            quotaExhausted = true;
            deferredNextRetryAt = await getNextQuotaAvailableAt("TRANSACTIONAL", prisma, now);
          }
        }

        if (quotaExhausted) {
          // Tunda tanpa menaikkan jumlah attempts agar tidak pernah berakhir FAILED karena kuota
          await prisma.emailOutbox.update({
            where: { id: candidate.id },
            data: {
              status: "PENDING",
              nextRetryAt: deferredNextRetryAt ?? new Date(now.getTime() + 15 * 60 * 1000),
              lockedAt: null,
              lastError: "SMTP_QUOTA_DEFERRED",
            },
          });
          summary.deferredByQuotaCount += 1;
          continue;
        }
      }

      // 4. Kirim email notifikasi aman melalui email.service.ts
      const sendRes = await sendActionNotificationEmail(
        {
          to: candidate.recipientEmail,
          recipientName: candidate.recipientName,
          subject: candidate.subject,
          summaryText: parsedPayload.data.summaryText,
          actionPath: parsedPayload.data.actionPath,
          actionLabel: parsedPayload.data.actionLabel,
          moduleLabel: parsedPayload.data.moduleLabel,
        },
        { transporter },
      );

      if (sendRes.success) {
        const sentAt = new Date();
        if (!sendRes.simulated) {
          await recordEmailSendLog({
            category: "TRANSACTIONAL",
            source: "outbox",
            recipientEmail: candidate.recipientEmail,
            referenceId: candidate.id,
            simulated: false,
            sentAt,
          });
        }

        await prisma.emailOutbox.update({
          where: { id: candidate.id },
          data: {
            status: "SENT",
            sentAt,
            lockedAt: null,
            lastError: null,
          },
        });
        summary.sentCount += 1;
      } else {
        const nextAttempts = candidate.attempts + 1;
        const maxAttempts = candidate.maxAttempts || DEFAULT_OUTBOX_MAX_ATTEMPTS;
        const errorMsg = (sendRes.error || sendRes.message || "SMTP_SEND_ERROR").slice(0, 500);

        if (nextAttempts >= maxAttempts) {
          await prisma.emailOutbox.update({
            where: { id: candidate.id },
            data: {
              status: "FAILED",
              attempts: nextAttempts,
              lockedAt: null,
              lastError: errorMsg,
            },
          });
          summary.failedCount += 1;
        } else {
          await prisma.emailOutbox.update({
            where: { id: candidate.id },
            data: {
              status: "PENDING",
              attempts: nextAttempts,
              nextRetryAt: computeNextRetryAt(nextAttempts, now),
              lockedAt: null,
              lastError: errorMsg,
            },
          });
          summary.retriedCount += 1;
        }
      }

      if (!isSimulated && batchDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, batchDelayMs));
      }
    }
  } finally {
    transporter?.close?.();
  }

  return summary;
}
