"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  prisma,
  writeAudit,
  getTimesheetConfig,
  getTimesheetPeriod,
  type Prisma,
  type ReviewerStatus,
  type TimesheetStatus,
} from "@pspk/db";
import { getStorageProvider } from "@pspk/storage";
import { createNotification } from "../services/notification.service";
import {
  enqueueEmailOutbox,
  enqueueEmailOutboxMany,
  resolveOutboxRecipientEmail,
} from "../services/email-outbox.service";
import { requireTimesheetContext } from "../services/timesheet-guard";
import {
  TimesheetEntryInputSchema,
  type TimesheetEntryInput,
  isoDateToUtcDate,
  utcDateToIsoString,
  parseEntryTimeInputs,
  evaluateWorkDateRules,
  validateTimeRangeAndDailyLimits,
  resolveEntryPeriodSubmissionState,
} from "../services/timesheet-entry.service";
import {
  getTimesheetEntriesByDate,
  getTimesheetPeriodPreview,
  getTimesheetSubmissionDetail,
} from "../queries/timesheet.queries";

const SubmitTimesheetV2Schema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Judul pengajuan minimal 3 karakter.")
    .max(150, "Judul pengajuan maksimal 150 karakter."),
  payrollYear: z.number().int().min(2020).max(2035),
  payrollMonth: z.number().int().min(1).max(12),
  reviewerIds: z
    .array(z.string().min(1, "ID atasan penilai tidak valid."))
    .min(1, "Pilih minimal 1 atasan penilai."),
  description: z.string().trim().max(1000, "Deskripsi maksimal 1000 karakter.").optional(),
});

export type SubmitTimesheetInput = z.infer<typeof SubmitTimesheetV2Schema>;

const ResubmitTimesheetSchema = z.object({
  submissionId: z.string().min(1, "ID pengajuan tidak valid."),
  title: z
    .string()
    .trim()
    .min(3, "Judul pengajuan minimal 3 karakter.")
    .max(150, "Judul pengajuan maksimal 150 karakter.")
    .optional(),
  reviewerIds: z
    .array(z.string().min(1, "ID atasan penilai tidak valid."))
    .min(1, "Pilih minimal 1 atasan penilai.")
    .optional(),
  description: z.string().trim().max(1000, "Deskripsi maksimal 1000 karakter.").optional(),
});

export type ResubmitTimesheetInput = z.infer<typeof ResubmitTimesheetSchema>;

const DayNoteSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().min(1).max(500),
});

const SubmitReviewDecisionSchema = z.object({
  submissionId: z.string().min(1, "ID pengajuan tidak valid."),
  decision: z.enum(["APPROVE", "REQUEST_REVISION", "REJECT"]),
  notes: z.string().trim().max(1000, "Catatan maksimal 1000 karakter.").optional(),
  dayNotes: z.array(DayNoteSchema).optional(),
});

export type SubmitReviewDecisionInput = z.infer<typeof SubmitReviewDecisionSchema>;

function isRawQueryable(
  tx: Prisma.TransactionClient,
): tx is Prisma.TransactionClient & {
  $queryRaw: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
} {
  return "$queryRaw" in tx && typeof tx.$queryRaw === "function";
}

async function lockEmployeeRow(tx: Prisma.TransactionClient, employeeId: string) {
  if (isRawQueryable(tx)) {
    await tx.$queryRaw`SELECT id FROM hris.employees WHERE id = ${employeeId} FOR UPDATE`;
  }
}

async function lockSubmissionRow(tx: Prisma.TransactionClient, submissionId: string) {
  if (isRawQueryable(tx)) {
    await tx.$queryRaw`SELECT id FROM hris.timesheet_submissions WHERE id = ${submissionId} FOR UPDATE`;
  }
}

function buildEntriesSnapshot(
  entries: Array<{
    id: string;
    workDate: Date;
    startMinute: number | null;
    endMinute: number | null;
    durationMinutes: number;
    description: string;
    projectTag: string | null;
    isLate: boolean;
  }>,
) {
  return entries.map((e) => ({
    id: e.id,
    workDate: utcDateToIsoString(e.workDate),
    startMinute: e.startMinute,
    endMinute: e.endMinute,
    durationMinutes: e.durationMinutes,
    description: e.description,
    projectTag: e.projectTag,
    isLate: e.isLate,
  }));
}

async function validateSelectedReviewers(reviewerIds: string[], actorEmployeeId: string) {
  const uniqueIds = Array.from(new Set(reviewerIds));
  if (uniqueIds.includes(actorEmployeeId)) {
    throw new Error("Anda tidak dapat memilih diri Anda sendiri sebagai atasan penilai.");
  }

  const reviewers = await prisma.employee.findMany({
    where: {
      id: { in: uniqueIds },
      status: "ACTIVE",
    },
    select: {
      id: true,
      userId: true,
      fullName: true,
      workEmail: true,
      personalEmail: true,
      user: {
        select: {
          email: true,
          roles: {
            select: {
              role: {
                select: {
                  key: true,
                  permissions: {
                    select: { permission: { select: { key: true } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (reviewers.length !== uniqueIds.length) {
    throw new Error("Satu atau lebih atasan penilai yang dipilih tidak aktif atau tidak ditemukan.");
  }

  const unauthorized = reviewers.filter((r) => {
    const permKeys =
      r.user?.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.key)) ?? [];
    const roleKeys = r.user?.roles.map((ur) => ur.role.key) ?? [];
    return (
      !permKeys.includes("hris.timesheet.review:team") &&
      !roleKeys.includes("super_admin")
    );
  });

  if (unauthorized.length > 0) {
    throw new Error(
      `Penilai terpilih (${unauthorized.map((u) => u.fullName).join(", ")}) tidak memiliki wewenang persetujuan timesheet.`,
    );
  }

  return reviewers.map((r) => ({
    id: r.id,
    userId: r.userId,
    fullName: r.fullName,
    email: resolveOutboxRecipientEmail({
      userEmail: r.user?.email,
      workEmail: r.workEmail,
      personalEmail: r.personalEmail,
    }),
  }));
}

/**
 * Server Action: Mengajukan timesheet periode dari entri harian yang tercatat di sistem (Timesheet v2).
 */
export async function submitTimesheetAction(rawInput: SubmitTimesheetInput) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
      requireTimesheetAccess: true,
    });
    const validated = SubmitTimesheetV2Schema.parse(rawInput);

    // Fast-fail sebelum memvalidasi reviewer (tetap dicek ulang di dalam transaksi setelah FOR UPDATE)
    const preExistingActive = await prisma.timesheetSubmission.findFirst({
      where: {
        employeeId: actor.employeeId,
        periodYear: validated.payrollYear,
        periodMonth: validated.payrollMonth,
        status: { in: ["PENDING", "IN_REVIEW", "REVISION_REQUESTED", "APPROVED"] },
      },
      select: { id: true, source: true, status: true },
    });

    if (preExistingActive) {
      return {
        ok: false as const,
        error: `Sudah ada pengajuan timesheet aktif untuk periode ${validated.payrollMonth}/${validated.payrollYear} (status: ${preExistingActive.status}).`,
      };
    }

    const reviewersWithUser = await validateSelectedReviewers(
      validated.reviewerIds,
      actor.employeeId,
    );

    const period = getTimesheetPeriod(
      validated.payrollYear,
      validated.payrollMonth,
      actor.config.cutoffDay,
    );
    const periodStartUtc = isoDateToUtcDate(period.start);
    const periodEndUtc = isoDateToUtcDate(period.end);

    const txResult = await prisma.$transaction(async (tx) => {
      await lockEmployeeRow(tx, actor.employeeId);

      // BR-11 & masa transisi SPREADSHEET: hanya 1 pengajuan aktif per periode
      const existingActive = await tx.timesheetSubmission.findFirst({
        where: {
          employeeId: actor.employeeId,
          periodYear: validated.payrollYear,
          periodMonth: validated.payrollMonth,
          status: { in: ["PENDING", "IN_REVIEW", "REVISION_REQUESTED", "APPROVED"] },
        },
        select: { id: true, source: true, status: true },
      });

      if (existingActive) {
        return {
          ok: false as const,
          error: `Sudah ada pengajuan timesheet aktif untuk periode ${validated.payrollMonth}/${validated.payrollYear} (status: ${existingActive.status}).`,
        };
      }

      const unboundEntries = await tx.timesheetEntry.findMany({
      where: {
        employeeId: actor.employeeId,
        submissionId: null,
        workDate: { gte: periodStartUtc, lte: periodEndUtc },
      },
      orderBy: [{ workDate: "asc" }, { startMinute: "asc" }],
    });

    if (unboundEntries.length === 0) {
      return {
        ok: false as const,
        error: `Belum ada catatan jam kerja pada rentang ${period.start} s/d ${period.end}. Catat minimal 1 entri sebelum mengajukan.`,
      };
    }

    const totalMinutes = unboundEntries.reduce((sum, e) => sum + e.durationMinutes, 0);
    const totalHours = Math.round((totalMinutes / 60) * 100) / 100;
    const entriesSnapshot = buildEntriesSnapshot(unboundEntries);

      const created = await tx.timesheetSubmission.create({
        data: {
          employeeId: actor.employeeId,
          source: "ENTRY",
          periodMonth: validated.payrollMonth,
          periodYear: validated.payrollYear,
          periodStart: periodStartUtc,
          periodEnd: periodEndUtc,
          title: validated.title,
          totalMinutes,
          totalHours,
          description: validated.description || null,
          status: "PENDING",
          revisionCount: 0,
          reviewers: {
            create: reviewersWithUser.map((r) => ({
              reviewerId: r.id,
              status: "PENDING",
            })),
          },
        },
        include: {
          employee: { select: { fullName: true, employeeNo: true } },
        },
      });

      await tx.timesheetEntry.updateMany({
        where: { id: { in: unboundEntries.map((e) => e.id) }, submissionId: null },
        data: { submissionId: created.id },
      });

      await tx.timesheetReviewEvent.create({
        data: {
          submissionId: created.id,
          actorId: actor.employeeId,
          action: "SUBMITTED",
          notes: validated.description || null,
          meta: {
            totalMinutes,
            totalHours,
            entriesCount: unboundEntries.length,
            entriesSnapshot,
          },
        },
      });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "CREATE",
        entityType: "TimesheetSubmission",
        entityId: created.id,
        after: {
          source: "ENTRY",
          title: created.title,
          totalMinutes,
          totalHours,
          period: `${created.periodMonth}/${created.periodYear}`,
          reviewersCount: reviewersWithUser.length,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });

      const reviewerOutboxItems = reviewersWithUser
        .filter((r): r is typeof r & { email: string } => Boolean(r.email))
        .map((r) => ({
          dedupeKey: `ts:${created.id}:rev0:submitted:${r.userId ?? r.id}`,
          module: "TIMESHEET" as const,
          eventType: "TIMESHEET_SUBMITTED",
          entityType: "TimesheetSubmission" as const,
          entityId: created.id,
          expectedStatus: "PENDING,IN_REVIEW",
          guardMeta: {
            reviewerEmployeeId: r.id,
            expectedReviewerStatus: "PENDING",
          },
          recipientUserId: r.userId,
          recipientEmail: r.email,
          recipientName: r.fullName,
          subject: "Pengajuan timesheet menunggu peninjauan Anda",
          payload: {
            summaryText: `${created.employee.fullName} mengajukan timesheet "${created.title}" yang menunggu peninjauan Anda.`,
            actionPath: `/timesheet/persetujuan/${created.id}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Persetujuan Timesheet",
          },
        }));

      if (reviewerOutboxItems.length > 0) {
        await enqueueEmailOutboxMany(tx, reviewerOutboxItems);
      }

      return {
        ok: true as const,
        submission: created,
        totalHours,
      };
    });

    if (!txResult.ok) {
      return {
        ok: false as const,
        error: txResult.error,
      };
    }

    const { submission, totalHours } = txResult;

    for (const r of reviewersWithUser) {
      if (r.userId) {
        await createNotification({
          userId: r.userId,
          title: "Pengajuan Timesheet Baru Menunggu Peninjauan",
          message: `${submission.employee.fullName} mengajukan "${submission.title}" (${totalHours} jam kerja) dan meminta review Anda.`,
          type: "ACTION_REQUIRED",
          category: "ATTENDANCE",
          link: `/timesheet/persetujuan/${submission.id}`,
        });
      }
    }

    revalidatePath("/timesheet");
    revalidatePath("/timesheet/persetujuan");

    return { ok: true as const, data: { id: submission.id } };
  } catch (err: unknown) {
    console.error("Gagal mengajukan timesheet:", err);
    if (err instanceof z.ZodError) {
      return { ok: false as const, error: err.issues[0]?.message || "Data formulir tidak valid." };
    }
    return {
      ok: false as const,
      error:
        err instanceof Error ? err.message : "Terjadi kesalahan sistem saat menyimpan pengajuan.",
    };
  }
}

/**
 * Server Action: Mengajukan ulang (resubmit) timesheet yang berstatus REVISION_REQUESTED (BR-18).
 */
export async function resubmitTimesheetAction(rawInput: ResubmitTimesheetInput) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
    });
    const validated = ResubmitTimesheetSchema.parse(rawInput);

    const existing = await prisma.timesheetSubmission.findUnique({
      where: { id: validated.submissionId },
      include: {
        employee: { select: { fullName: true } },
        reviewers: {
          include: {
            reviewer: {
              select: {
                userId: true,
                fullName: true,
                workEmail: true,
                personalEmail: true,
                user: { select: { email: true } },
              },
            },
          },
        },
      },
    });

    if (!existing || existing.employeeId !== actor.employeeId) {
      return { ok: false as const, error: "Pengajuan timesheet tidak ditemukan." };
    }

    if (existing.source !== "ENTRY") {
      return {
        ok: false as const,
        error: "Hanya pengajuan berbasis entri sistem yang mendukung pengajuan ulang.",
      };
    }

    if (existing.status !== "REVISION_REQUESTED") {
      return {
        ok: false as const,
        error: "Hanya pengajuan dengan status Perlu Revisi yang dapat diajukan ulang.",
      };
    }

    const period =
      existing.periodStart && existing.periodEnd
        ? {
            start: utcDateToIsoString(existing.periodStart),
            end: utcDateToIsoString(existing.periodEnd),
          }
        : getTimesheetPeriod(
            existing.periodYear,
            existing.periodMonth,
            actor.config.cutoffDay,
          );

    const periodStartUtc = isoDateToUtcDate(period.start);
    const periodEndUtc = isoDateToUtcDate(period.end);

    const entries = await prisma.timesheetEntry.findMany({
      where: {
        employeeId: actor.employeeId,
        workDate: { gte: periodStartUtc, lte: periodEndUtc },
        OR: [{ submissionId: existing.id }, { submissionId: null }],
      },
      orderBy: [{ workDate: "asc" }, { startMinute: "asc" }],
    });

    if (entries.length === 0) {
      return {
        ok: false as const,
        error: "Tidak dapat mengajukan ulang karena tidak ada catatan jam kerja pada periode ini.",
      };
    }

    const validatedReviewers = validated.reviewerIds
      ? await validateSelectedReviewers(validated.reviewerIds, actor.employeeId)
      : null;

    const totalMinutes = entries.reduce((sum, e) => sum + e.durationMinutes, 0);
    const totalHours = Math.round((totalMinutes / 60) * 100) / 100;
    const entriesSnapshot = buildEntriesSnapshot(entries);
    const nextRevision = existing.revisionCount + 1;

    const notifyTargets = validatedReviewers
      ? validatedReviewers
      : existing.reviewers.map((r) => ({
          id: r.reviewerId,
          userId: r.reviewer.userId,
          fullName: r.reviewer.fullName,
          email: resolveOutboxRecipientEmail({
            userEmail: r.reviewer.user?.email,
            workEmail: r.reviewer.workEmail,
            personalEmail: r.reviewer.personalEmail,
          }),
        }));

    await prisma.$transaction(async (tx) => {
      await lockSubmissionRow(tx, existing.id);

      const fresh = await tx.timesheetSubmission.findUnique({
        where: { id: existing.id },
        select: { status: true },
      });
      if (fresh && fresh.status !== "REVISION_REQUESTED") {
        throw new Error("Status pengajuan sudah berubah. Silakan muat ulang halaman.");
      }

      await tx.timesheetEntry.updateMany({
        where: { id: { in: entries.map((e) => e.id) } },
        data: { submissionId: existing.id },
      });

      if (validatedReviewers) {
        await tx.timesheetReviewer.deleteMany({
          where: { submissionId: existing.id },
        });
        await tx.timesheetReviewer.createMany({
          data: validatedReviewers.map((r) => ({
            submissionId: existing.id,
            reviewerId: r.id,
            status: "PENDING",
          })),
        });
      } else {
        await tx.timesheetReviewer.updateMany({
          where: { submissionId: existing.id },
          data: { status: "PENDING", notes: null, actionAt: null },
        });
      }

      await tx.timesheetSubmission.update({
        where: { id: existing.id },
        data: {
          title: validated.title ?? existing.title,
          description:
            validated.description !== undefined ? validated.description || null : existing.description,
          status: "PENDING",
          revisionCount: { increment: 1 },
          totalMinutes,
          totalHours,
          submittedAt: new Date(),
          approvedAt: null,
        },
      });

      await tx.timesheetReviewEvent.create({
        data: {
          submissionId: existing.id,
          actorId: actor.employeeId,
          action: "RESUBMITTED",
          notes: validated.description || null,
          meta: {
            revisionCount: nextRevision,
            totalMinutes,
            totalHours,
            entriesCount: entries.length,
            entriesSnapshot,
          },
        },
      });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "TimesheetSubmission",
        entityId: existing.id,
        before: { status: existing.status, revisionCount: existing.revisionCount },
        after: { status: "PENDING", revisionCount: nextRevision, totalMinutes, totalHours },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });

      const resubmitTitle = validated.title ?? existing.title;
      const resubmitOutboxItems = notifyTargets
        .filter((r): r is typeof r & { email: string } => Boolean(r.email))
        .map((r) => ({
          dedupeKey: `ts:${existing.id}:rev${nextRevision}:resubmitted:${r.userId ?? r.id}`,
          module: "TIMESHEET" as const,
          eventType: "TIMESHEET_RESUBMITTED",
          entityType: "TimesheetSubmission" as const,
          entityId: existing.id,
          expectedStatus: "PENDING,IN_REVIEW",
          guardMeta: {
            reviewerEmployeeId: r.id,
            expectedReviewerStatus: "PENDING",
          },
          recipientUserId: r.userId,
          recipientEmail: r.email,
          recipientName: r.fullName,
          subject: "Pengajuan ulang timesheet menunggu peninjauan Anda",
          payload: {
            summaryText: `${existing.employee.fullName} telah memperbarui dan mengajukan ulang timesheet "${resubmitTitle}" untuk ditinjau kembali.`,
            actionPath: `/timesheet/persetujuan/${existing.id}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Persetujuan Timesheet",
          },
        }));

      if (resubmitOutboxItems.length > 0) {
        await enqueueEmailOutboxMany(tx, resubmitOutboxItems);
      }
    });

    for (const r of notifyTargets) {
      if (r.userId) {
        await createNotification({
          userId: r.userId,
          title: "Revisi Timesheet Diajukan Ulang",
          message: `${existing.employee.fullName} telah memperbarui "${validated.title ?? existing.title}" (${totalHours} jam kerja) untuk ditinjau kembali.`,
          type: "ACTION_REQUIRED",
          category: "ATTENDANCE",
          link: `/timesheet/persetujuan/${existing.id}`,
        });
      }
    }

    revalidatePath("/timesheet");
    revalidatePath("/timesheet/persetujuan");
    revalidatePath(`/timesheet/persetujuan/${existing.id}`);

    return { ok: true as const, data: { id: existing.id } };
  } catch (err: unknown) {
    if (err instanceof z.ZodError) {
      return { ok: false as const, error: err.issues[0]?.message || "Input revisi tidak valid." };
    }
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal mengajukan ulang timesheet.",
    };
  }
}

/**
 * Server Action: Menarik kembali pengajuan timesheet yang masih PENDING & belum direview (BR-19).
 */
export async function withdrawTimesheetAction(submissionId: string) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
    });

    const submission = await prisma.timesheetSubmission.findUnique({
      where: { id: submissionId },
      include: {
        reviewers: { select: { status: true } },
        entries: true,
      },
    });

    if (!submission || submission.employeeId !== actor.employeeId) {
      return { ok: false as const, error: "Pengajuan timesheet tidak ditemukan." };
    }

    const hasStartedReview = submission.reviewers.some((r) => r.status !== "PENDING");
    if (submission.status !== "PENDING" || hasStartedReview) {
      return {
        ok: false as const,
        error:
          "Pengajuan tidak dapat ditarik kembali karena sudah mulai diperiksa atau diputuskan oleh atasan.",
      };
    }

    const entriesSnapshot = buildEntriesSnapshot(submission.entries);

    await prisma.$transaction(async (tx) => {
      await lockSubmissionRow(tx, submissionId);

      const fresh = await tx.timesheetSubmission.findUnique({
        where: { id: submissionId },
        select: { status: true },
      });
      if (fresh && fresh.status !== "PENDING") {
        throw new Error(
          "Pengajuan tidak dapat ditarik kembali karena statusnya sudah berubah.",
        );
      }

      await tx.timesheetEntry.updateMany({
        where: { submissionId },
        data: { submissionId: null },
      });

      await tx.timesheetSubmission.update({
        where: { id: submissionId },
        data: { status: "WITHDRAWN" },
      });

      await tx.timesheetReviewEvent.create({
        data: {
          submissionId,
          actorId: actor.employeeId,
          action: "WITHDRAWN",
          meta: {
            totalMinutes: submission.totalMinutes,
            totalHours: Number(submission.totalHours),
            entriesSnapshot,
          },
        },
      });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "TimesheetSubmission",
        entityId: submissionId,
        before: { status: submission.status },
        after: { status: "WITHDRAWN" },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });
    });

    revalidatePath("/timesheet");
    revalidatePath("/timesheet/persetujuan");

    return { ok: true as const };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menarik kembali pengajuan timesheet.",
    };
  }
}

/**
 * Server Action kompatibilitas untuk membatalkan pengajuan SPREADSHEET lama atau menarik ENTRY.
 */
export async function cancelTimesheetSubmissionAction(submissionId: string) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
    });

    const submission = await prisma.timesheetSubmission.findUnique({
      where: { id: submissionId },
      select: { id: true, employeeId: true, source: true, status: true, title: true, totalHours: true },
    });

    if (!submission || submission.employeeId !== actor.employeeId) {
      return { ok: false as const, error: "Pengajuan timesheet tidak ditemukan." };
    }

    if (submission.source === "ENTRY") {
      return withdrawTimesheetAction(submissionId);
    }

    if (
      submission.status !== "PENDING" &&
      submission.status !== "REVISION_REQUESTED" &&
      submission.status !== "REJECTED"
    ) {
      return {
        ok: false as const,
        error:
          "Hanya timesheet dengan status Menunggu (Pending), Perlu Revisi, atau Ditolak yang dapat dibatalkan.",
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.timesheetSubmission.delete({ where: { id: submissionId } });
      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "DELETE",
        entityType: "TimesheetSubmission",
        entityId: submissionId,
        before: { title: submission.title, totalHours: Number(submission.totalHours) },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });
    });

    revalidatePath("/timesheet");
    return { ok: true as const };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal membatalkan pengajuan timesheet.",
    };
  }
}

/**
 * Server Action: Atasan mulai mereview timesheet (mengubah status reviewer & submission menjadi IN_REVIEW)
 */
export async function startTimesheetReviewAction(submissionId: string) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.review:team",
    });

    const reviewerRecord = await prisma.timesheetReviewer.findFirst({
      where: {
        submissionId,
        reviewerId: actor.employeeId,
      },
      include: {
        submission: {
          include: {
            payrollPeriod: { select: { status: true } },
            employee: {
              select: {
                id: true,
                fullName: true,
                userId: true,
              },
            },
          },
        },
        reviewer: {
          select: { fullName: true },
        },
      },
    });

    if (!reviewerRecord) {
      return {
        ok: false as const,
        error: "Anda tidak terdaftar sebagai atasan penilai untuk pengajuan timesheet ini.",
      };
    }

    if (reviewerRecord.submission.employeeId === actor.employeeId) {
      return {
        ok: false as const,
        error: "Anda tidak dapat meninjau atau menyetujui pengajuan timesheet milik Anda sendiri.",
      };
    }

    if (
      reviewerRecord.submission.status === "WITHDRAWN" ||
      reviewerRecord.submission.status === "REJECTED"
    ) {
      return {
        ok: false as const,
        error: "Pengajuan ini sudah ditarik atau berstatus final sehingga tidak dapat direview.",
      };
    }

    if (
      reviewerRecord.submission.status === "APPROVED" &&
      (reviewerRecord.submission.payrollPeriod?.status === "PUBLISHED" ||
        reviewerRecord.submission.payrollPeriod?.status === "LOCKED")
    ) {
      return {
        ok: false as const,
        error: "Timesheet sudah diproses pada periode payroll yang dipublikasikan atau dikunci.",
      };
    }

    if (reviewerRecord.status !== "PENDING") {
      return {
        ok: true as const,
        message: "Status review Anda sudah berjalan atau telah diselesaikan.",
      };
    }

    const now = new Date();

    await prisma.$transaction(async (tx) => {
      await lockSubmissionRow(tx, submissionId);

      await tx.timesheetReviewer.update({
        where: { id: reviewerRecord.id },
        data: {
          status: "IN_REVIEW",
          actionAt: now,
        },
      });

      const freshSub = await tx.timesheetSubmission.findUnique({
        where: { id: submissionId },
        select: { status: true },
      });
      if ((freshSub?.status ?? reviewerRecord.submission.status) === "PENDING") {
        await tx.timesheetSubmission.update({
          where: { id: submissionId },
          data: { status: "IN_REVIEW" },
        });
      }

      await tx.timesheetReviewEvent.create({
        data: {
          submissionId,
          actorId: actor.employeeId,
          action: "REVIEW_STARTED",
        },
      });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "TimesheetReviewer",
        entityId: reviewerRecord.id,
        before: { status: reviewerRecord.status },
        after: { status: "IN_REVIEW" },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });
    });

    if (reviewerRecord.submission.employee.userId) {
      await createNotification({
        userId: reviewerRecord.submission.employee.userId,
        title: "Timesheet Sedang Direview",
        message: `Atasan ${reviewerRecord.reviewer.fullName} mulai memeriksa timesheet "${reviewerRecord.submission.title}".`,
        type: "INFO",
        category: "PAYROLL",
        link: "/timesheet",
      });
    }

    revalidatePath("/timesheet/persetujuan");
    revalidatePath(`/timesheet/persetujuan/${submissionId}`);
    revalidatePath("/timesheet");

    return { ok: true as const };
  } catch (err: unknown) {
    console.error("Gagal memulai review timesheet:", err);
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memulai proses review timesheet.",
    };
  }
}

/**
 * Server Action: Atasan memberikan keputusan (APPROVE, REQUEST_REVISION, atau REJECT) atas timesheet staf (BR-16, BR-17, BR-20).
 */
export async function submitReviewDecisionAction(input: SubmitReviewDecisionInput) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.review:team",
    });
    const validated = SubmitReviewDecisionSchema.parse(input);

    if (
      (validated.decision === "REJECT" || validated.decision === "REQUEST_REVISION") &&
      (!validated.notes || validated.notes.trim().length < 5)
    ) {
      return {
        ok: false as const,
        error: "Mohon sertakan catatan alasan penolakan atau permintaan revisi minimal 5 karakter.",
      };
    }

    const reviewerRecord = await prisma.timesheetReviewer.findFirst({
      where: {
        submissionId: validated.submissionId,
        reviewerId: actor.employeeId,
      },
      include: {
        submission: {
          include: {
            payrollPeriod: { select: { status: true } },
            entries: true,
            employee: {
              select: {
                id: true,
                fullName: true,
                userId: true,
                workEmail: true,
                personalEmail: true,
                user: { select: { email: true } },
              },
            },
          },
        },
        reviewer: {
          select: { fullName: true },
        },
      },
    });

    if (!reviewerRecord) {
      return {
        ok: false as const,
        error: "Anda tidak terdaftar sebagai atasan penilai untuk pengajuan timesheet ini.",
      };
    }

    if (reviewerRecord.submission.employeeId === actor.employeeId) {
      return {
        ok: false as const,
        error: "Anda tidak dapat meninjau atau menyetujui pengajuan timesheet milik Anda sendiri.",
      };
    }

    if (
      reviewerRecord.submission.status === "WITHDRAWN" ||
      reviewerRecord.submission.status === "REJECTED"
    ) {
      return {
        ok: false as const,
        error: "Pengajuan ini sudah ditarik atau berstatus ditolak final.",
      };
    }

    // BR-20: Guard immutability saat sudah masuk payroll PUBLISHED / LOCKED
    if (
      reviewerRecord.submission.status === "APPROVED" &&
      (reviewerRecord.submission.payrollPeriod?.status === "PUBLISHED" ||
        reviewerRecord.submission.payrollPeriod?.status === "LOCKED")
    ) {
      return {
        ok: false as const,
        error:
          "Keputusan tidak dapat diubah karena timesheet sudah diproses pada periode payroll yang dipublikasikan atau dikunci.",
      };
    }

    const newReviewerStatus: ReviewerStatus =
      validated.decision === "APPROVE"
        ? "APPROVED"
        : validated.decision === "REQUEST_REVISION"
          ? "REVISION_REQUESTED"
          : "REJECTED";
    const now = new Date();

    let finalSubmissionStatus: TimesheetStatus = "IN_REVIEW";
    let isFullyApproved = false;

    await prisma.$transaction(async (tx) => {
      await lockSubmissionRow(tx, validated.submissionId);

      const freshSub = await tx.timesheetSubmission.findUnique({
        where: { id: validated.submissionId },
        select: { status: true },
      });
      if (freshSub?.status === "WITHDRAWN" || freshSub?.status === "REJECTED") {
        throw new Error("Pengajuan ini sudah ditarik atau berstatus ditolak final.");
      }

      await tx.timesheetReviewer.update({
        where: { id: reviewerRecord.id },
        data: {
          status: newReviewerStatus,
          notes: validated.notes?.trim() || null,
          actionAt: now,
        },
      });

      const allReviewers = await tx.timesheetReviewer.findMany({
        where: { submissionId: validated.submissionId },
      });

      const getEffectiveStatus = (r: { id: string; status: ReviewerStatus }): ReviewerStatus =>
        r.id === reviewerRecord.id ? newReviewerStatus : r.status;

      const hasRejection = allReviewers.some((r) => getEffectiveStatus(r) === "REJECTED");
      const hasRevision = allReviewers.some((r) => getEffectiveStatus(r) === "REVISION_REQUESTED");
      const allApproved = allReviewers.every((r) => getEffectiveStatus(r) === "APPROVED");

      // BR-17: Urutan prioritas
      if (hasRejection) {
        finalSubmissionStatus = "REJECTED";
      } else if (hasRevision) {
        finalSubmissionStatus = "REVISION_REQUESTED";
      } else if (allApproved) {
        finalSubmissionStatus = "APPROVED";
        isFullyApproved = true;
      } else {
        finalSubmissionStatus = "IN_REVIEW";
      }

      await tx.timesheetSubmission.update({
        where: { id: validated.submissionId },
        data: {
          status: finalSubmissionStatus,
          approvedAt: isFullyApproved ? now : null,
        },
      });

      let entriesSnapshot: ReturnType<typeof buildEntriesSnapshot> | undefined;
      if (finalSubmissionStatus === "REJECTED" && reviewerRecord.submission.source === "ENTRY") {
        entriesSnapshot = buildEntriesSnapshot(reviewerRecord.submission.entries);
        await tx.timesheetEntry.updateMany({
          where: { submissionId: validated.submissionId },
          data: { submissionId: null },
        });
      }

      const eventAction =
        validated.decision === "APPROVE"
          ? "APPROVED"
          : validated.decision === "REQUEST_REVISION"
            ? "REVISION_REQUESTED"
            : "REJECTED";

      const reviewEvent = await tx.timesheetReviewEvent.create({
        data: {
          submissionId: validated.submissionId,
          actorId: actor.employeeId,
          action: eventAction,
          notes: validated.notes?.trim() || null,
          dayNotes: validated.dayNotes && validated.dayNotes.length > 0 ? validated.dayNotes : undefined,
          meta: entriesSnapshot ? { entriesSnapshot } : undefined,
        },
      });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "TimesheetSubmission",
        entityId: validated.submissionId,
        before: {
          reviewerStatus: reviewerRecord.status,
          submissionStatus: reviewerRecord.submission.status,
        },
        after: {
          reviewerStatus: newReviewerStatus,
          submissionStatus: finalSubmissionStatus,
          notes: validated.notes,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });

      // Email hanya dikirim pada keputusan final (disetujui penuh), permintaan revisi, atau ditolak.
      // Persetujuan parsial saat masih menunggu penilai lain tetap di portal saja.
      const employeeEmail = resolveOutboxRecipientEmail({
        userEmail: reviewerRecord.submission.employee.user?.email,
        workEmail: reviewerRecord.submission.employee.workEmail,
        personalEmail: reviewerRecord.submission.employee.personalEmail,
      });

      if (employeeEmail) {
        const eventKey = reviewEvent?.id || now.toISOString();
        const revCount = reviewerRecord.submission.revisionCount ?? 0;
        const subTitle = reviewerRecord.submission.title;

        if (validated.decision === "APPROVE" && isFullyApproved) {
          await enqueueEmailOutbox(tx, {
            dedupeKey: `ts:${validated.submissionId}:rev${revCount}:approved`,
            module: "TIMESHEET",
            eventType: "TIMESHEET_APPROVED_FINAL",
            entityType: "TimesheetSubmission",
            entityId: validated.submissionId,
            expectedStatus: null,
            recipientUserId: reviewerRecord.submission.employee.userId,
            recipientEmail: employeeEmail,
            recipientName: reviewerRecord.submission.employee.fullName || "Rekan PSPK",
            subject: "Timesheet Anda telah disetujui",
            payload: {
              summaryText: `Pengajuan timesheet "${subTitle}" Anda telah disetujui oleh seluruh atasan penilai.`,
              actionPath: "/timesheet",
              actionLabel: "Buka di HRIS",
              moduleLabel: "Status Timesheet",
            },
          });
        } else if (validated.decision === "REQUEST_REVISION") {
          await enqueueEmailOutbox(tx, {
            dedupeKey: `ts:${validated.submissionId}:event:${eventKey}:revision`,
            module: "TIMESHEET",
            eventType: "TIMESHEET_REVISION_REQUESTED",
            entityType: "TimesheetSubmission",
            entityId: validated.submissionId,
            expectedStatus: "REVISION_REQUESTED",
            recipientUserId: reviewerRecord.submission.employee.userId,
            recipientEmail: employeeEmail,
            recipientName: reviewerRecord.submission.employee.fullName || "Rekan PSPK",
            subject: "Timesheet Anda memerlukan revisi",
            payload: {
              summaryText: `Pengajuan timesheet "${subTitle}" Anda memerlukan revisi. Silakan lihat catatan penilai di Portal HRIS dan ajukan ulang.`,
              actionPath: "/timesheet",
              actionLabel: "Buka di HRIS",
              moduleLabel: "Status Timesheet",
            },
          });
        } else if (validated.decision === "REJECT") {
          await enqueueEmailOutbox(tx, {
            dedupeKey: `ts:${validated.submissionId}:event:${eventKey}:rejected`,
            module: "TIMESHEET",
            eventType: "TIMESHEET_REJECTED",
            entityType: "TimesheetSubmission",
            entityId: validated.submissionId,
            expectedStatus: null,
            recipientUserId: reviewerRecord.submission.employee.userId,
            recipientEmail: employeeEmail,
            recipientName: reviewerRecord.submission.employee.fullName || "Rekan PSPK",
            subject: "Pengajuan timesheet Anda ditolak",
            payload: {
              summaryText: `Pengajuan timesheet "${subTitle}" Anda tidak dapat disetujui. Silakan periksa rinciannya di Portal HRIS.`,
              actionPath: "/timesheet",
              actionLabel: "Buka di HRIS",
              moduleLabel: "Status Timesheet",
            },
          });
        }
      }
    });

    if (reviewerRecord.submission.employee.userId) {
      if (validated.decision === "APPROVE") {
        await createNotification({
          userId: reviewerRecord.submission.employee.userId,
          title: isFullyApproved
            ? "Timesheet Disetujui Sepenuhnya (ACC)"
            : "Timesheet Disetujui (Menunggu Atasan Lain)",
          message: isFullyApproved
            ? `Timesheet "${reviewerRecord.submission.title}" telah disetujui oleh seluruh atasan penilai dan siap diproses ke payroll.`
            : `Atasan ${reviewerRecord.reviewer.fullName} menyetujui timesheet "${reviewerRecord.submission.title}". Masih menunggu atasan penilai lainnya.`,
          type: isFullyApproved ? "SUCCESS" : "INFO",
          category: "PAYROLL",
          link: "/timesheet",
        });
      } else if (validated.decision === "REQUEST_REVISION") {
        await createNotification({
          userId: reviewerRecord.submission.employee.userId,
          title: "Timesheet Memerlukan Revisi",
          message: `Atasan ${reviewerRecord.reviewer.fullName} meminta revisi untuk "${reviewerRecord.submission.title}". Catatan: ${validated.notes || "-"}`,
          type: "WARNING",
          category: "PAYROLL",
          link: "/timesheet",
        });
      } else {
        await createNotification({
          userId: reviewerRecord.submission.employee.userId,
          title: "Timesheet Ditolak",
          message: `Atasan ${reviewerRecord.reviewer.fullName} menolak timesheet "${reviewerRecord.submission.title}". Catatan: ${validated.notes || "-"}`,
          type: "WARNING",
          category: "PAYROLL",
          link: "/timesheet",
        });
      }
    }

    revalidatePath("/timesheet/persetujuan");
    revalidatePath(`/timesheet/persetujuan/${validated.submissionId}`);
    revalidatePath("/timesheet");
    revalidatePath("/payroll");

    return {
      ok: true as const,
      data: {
        reviewerStatus: newReviewerStatus,
        submissionStatus: finalSubmissionStatus,
        isFullyApproved,
      },
    };
  } catch (err: unknown) {
    console.error("Gagal memproses persetujuan timesheet:", err);
    if (err instanceof z.ZodError) {
      return { ok: false as const, error: err.issues[0]?.message || "Input tidak valid." };
    }
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memproses keputusan review.",
    };
  }
}

// ============================================================================
// TIMESHEET V2 — ENTRI HARIAN (INPUT LANGSUNG WEB / PWA)
// ============================================================================

/**
 * Server Action: Menambah entri jam kerja harian (idempoten via clientId).
 */
export async function createTimesheetEntryAction(rawInput: TimesheetEntryInput) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
      requireTimesheetAccess: true,
    });

    const validated = TimesheetEntryInputSchema.parse(rawInput);

    // Idempotensi untuk PWA / klik ganda
    if (validated.clientId) {
      const existingByClient = await prisma.timesheetEntry.findUnique({
        where: {
          employeeId_clientId: {
            employeeId: actor.employeeId,
            clientId: validated.clientId,
          },
        },
      });
      if (existingByClient) {
        return {
          ok: true as const,
          data: { id: existingByClient.id },
          idempotent: true,
        };
      }
    }

    const parsedTime = parseEntryTimeInputs(validated);
    const { isLate } = evaluateWorkDateRules({
      workDate: validated.workDate,
      backdateDays: actor.config.backdateDays,
      clientTimeZone: validated.clientTimeZone,
      orgTimeZone: actor.config.timezone,
      lateReason: validated.lateReason,
    });

    const workDateUtc = isoDateToUtcDate(validated.workDate);
    const links = validated.links ?? [];
    if (links.length > actor.config.maxAttachmentsPerEntry) {
      return {
        ok: false as const,
        error: `Maksimal ${actor.config.maxAttachmentsPerEntry} lampiran per entri.`,
      };
    }

    const created = await prisma.$transaction(async (tx) => {
      const existingEntries = await tx.timesheetEntry.findMany({
        where: { employeeId: actor.employeeId, workDate: workDateUtc },
        select: { id: true, startMinute: true, endMinute: true, durationMinutes: true },
      });

      validateTimeRangeAndDailyLimits({
        existingEntries,
        startMinute: parsedTime.startMinute,
        endMinute: parsedTime.endMinute,
        durationMinutes: parsedTime.durationMinutes,
      });

      const { targetSubmissionId } = await resolveEntryPeriodSubmissionState({
        employeeId: actor.employeeId,
        workDateUtc,
      });

      const entry = await tx.timesheetEntry.create({
        data: {
          employeeId: actor.employeeId,
          workDate: workDateUtc,
          startMinute: parsedTime.startMinute,
          endMinute: parsedTime.endMinute,
          durationMinutes: parsedTime.durationMinutes,
          description: validated.description,
          projectTag: validated.projectTag || null,
          isLate,
          lateReason: isLate ? validated.lateReason?.trim() || null : null,
          submissionId: targetSubmissionId,
          clientId: validated.clientId || null,
          attachments:
            links.length > 0
              ? {
                  create: links.map((l) => ({
                    type: "LINK" as const,
                    url: l.url,
                    fileName: l.label?.trim() || l.url,
                  })),
                }
              : undefined,
        },
      });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "CREATE",
        entityType: "TimesheetEntry",
        entityId: entry.id,
        after: {
          workDate: validated.workDate,
          durationMinutes: entry.durationMinutes,
          isLate,
          lateReason: entry.lateReason,
          submissionId: targetSubmissionId,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });

      return entry;
    });

    revalidatePath("/timesheet");
    return { ok: true as const, data: { id: created.id } };
  } catch (err: unknown) {
    if (err instanceof z.ZodError) {
      return { ok: false as const, error: err.issues[0]?.message || "Data entri tidak valid." };
    }
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menyimpan catatan jam kerja.",
    };
  }
}

/**
 * Server Action: Memperbarui entri jam kerja harian yang belum terkunci (BR-08).
 */
export async function updateTimesheetEntryAction(entryId: string, rawInput: TimesheetEntryInput) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
      requireTimesheetAccess: true,
    });

    const existing = await prisma.timesheetEntry.findUnique({
      where: { id: entryId },
      include: {
        submission: { select: { id: true, status: true } },
      },
    });

    if (!existing || existing.employeeId !== actor.employeeId) {
      return { ok: false as const, error: "Entri timesheet tidak ditemukan." };
    }

    if (existing.submissionId && existing.submission?.status !== "REVISION_REQUESTED") {
      return {
        ok: false as const,
        error:
          "Entri ini sudah terkunci karena terikat pada pengajuan timesheet. Gunakan alur revisi jika diminta atasan.",
      };
    }

    const validated = TimesheetEntryInputSchema.parse(rawInput);
    const parsedTime = parseEntryTimeInputs(validated);
    const { isLate } = evaluateWorkDateRules({
      workDate: validated.workDate,
      backdateDays: actor.config.backdateDays,
      clientTimeZone: validated.clientTimeZone,
      orgTimeZone: actor.config.timezone,
      lateReason: validated.lateReason,
    });

    const workDateUtc = isoDateToUtcDate(validated.workDate);

    const updated = await prisma.$transaction(async (tx) => {
      const sameDayEntries = await tx.timesheetEntry.findMany({
        where: {
          employeeId: actor.employeeId,
          workDate: workDateUtc,
          id: { not: entryId },
        },
        select: { id: true, startMinute: true, endMinute: true, durationMinutes: true },
      });

      validateTimeRangeAndDailyLimits({
        existingEntries: sameDayEntries,
        startMinute: parsedTime.startMinute,
        endMinute: parsedTime.endMinute,
        durationMinutes: parsedTime.durationMinutes,
      });

      const { targetSubmissionId } = await resolveEntryPeriodSubmissionState({
        employeeId: actor.employeeId,
        workDateUtc,
        currentSubmissionId: existing.submissionId,
        currentSubmissionStatus: existing.submission?.status,
      });

      const saved = await tx.timesheetEntry.update({
        where: { id: entryId },
        data: {
          workDate: workDateUtc,
          startMinute: parsedTime.startMinute,
          endMinute: parsedTime.endMinute,
          durationMinutes: parsedTime.durationMinutes,
          description: validated.description,
          projectTag: validated.projectTag || null,
          isLate,
          lateReason: isLate ? validated.lateReason?.trim() || null : null,
          submissionId: targetSubmissionId ?? existing.submissionId,
        },
      });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "UPDATE",
        entityType: "TimesheetEntry",
        entityId: entryId,
        before: {
          workDate: utcDateToIsoString(existing.workDate),
          durationMinutes: existing.durationMinutes,
        },
        after: {
          workDate: validated.workDate,
          durationMinutes: saved.durationMinutes,
          isLate,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });

      return saved;
    });

    revalidatePath("/timesheet");
    return { ok: true as const, data: { id: updated.id } };
  } catch (err: unknown) {
    if (err instanceof z.ZodError) {
      return { ok: false as const, error: err.issues[0]?.message || "Data pembaruan tidak valid." };
    }
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memperbarui catatan jam kerja.",
    };
  }
}

/**
 * Server Action: Menghapus entri jam kerja harian beserta berkas lampiran di storage (BR-08).
 */
export async function deleteTimesheetEntryAction(entryId: string) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
      requireTimesheetAccess: true,
    });

    const existing = await prisma.timesheetEntry.findUnique({
      where: { id: entryId },
      include: {
        submission: { select: { id: true, status: true } },
        attachments: { select: { id: true, storageKey: true } },
      },
    });

    if (!existing || existing.employeeId !== actor.employeeId) {
      return { ok: false as const, error: "Entri timesheet tidak ditemukan." };
    }

    if (existing.submissionId && existing.submission?.status !== "REVISION_REQUESTED") {
      return {
        ok: false as const,
        error: "Entri tidak dapat dihapus karena sudah masuk pengajuan timesheet.",
      };
    }

    await prisma.$transaction(async (tx) => {
      await tx.timesheetEntry.delete({ where: { id: entryId } });

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "DELETE",
        entityType: "TimesheetEntry",
        entityId: entryId,
        before: {
          workDate: utcDateToIsoString(existing.workDate),
          durationMinutes: existing.durationMinutes,
        },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });
    });

    // Hapus file fisik dari storage setelah DB transaksi sukses
    const storage = getStorageProvider();
    for (const att of existing.attachments) {
      if (att.storageKey) {
        try {
          await storage.delete(att.storageKey);
        } catch (storageErr) {
          console.warn("Gagal menghapus berkas lampiran timesheet:", storageErr);
        }
      }
    }

    revalidatePath("/timesheet");
    return { ok: true as const };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menghapus catatan jam kerja.",
    };
  }
}

/**
 * Server Action: Menyalin entri kerja dari hari kemarin ke tanggal target (Tab Hari Ini).
 */
export async function copyYesterdayEntriesAction(targetWorkDate: string, clientTimeZone?: string) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
      requireTimesheetAccess: true,
    });

    const { isLate } = evaluateWorkDateRules({
      workDate: targetWorkDate,
      backdateDays: actor.config.backdateDays,
      clientTimeZone,
      orgTimeZone: actor.config.timezone,
      lateReason: null,
    });

    if (isLate) {
      return {
        ok: false as const,
        error: "Salin dari kemarin hanya tersedia untuk pengisian tanggal aktif (tidak terlambat).",
      };
    }

    const targetUtc = isoDateToUtcDate(targetWorkDate);
    const yesterdayUtc = new Date(targetUtc.getTime() - 86_400_000);

    const yesterdayEntries = await prisma.timesheetEntry.findMany({
      where: { employeeId: actor.employeeId, workDate: yesterdayUtc },
      orderBy: [{ startMinute: "asc" }, { createdAt: "asc" }],
    });

    if (yesterdayEntries.length === 0) {
      return { ok: false as const, error: "Tidak ada catatan kerja kemarin untuk disalin." };
    }

    const result = await prisma.$transaction(async (tx) => {
      const existingToday = await tx.timesheetEntry.findMany({
        where: { employeeId: actor.employeeId, workDate: targetUtc },
        select: { id: true, startMinute: true, endMinute: true, durationMinutes: true },
      });

      const { targetSubmissionId } = await resolveEntryPeriodSubmissionState({
        employeeId: actor.employeeId,
        workDateUtc: targetUtc,
      });

      const workingWindow = [...existingToday];
      let copiedCount = 0;

      for (const src of yesterdayEntries) {
        try {
          validateTimeRangeAndDailyLimits({
            existingEntries: workingWindow,
            startMinute: src.startMinute,
            endMinute: src.endMinute,
            durationMinutes: src.durationMinutes,
          });
        } catch {
          continue;
        }

        const created = await tx.timesheetEntry.create({
          data: {
            employeeId: actor.employeeId,
            workDate: targetUtc,
            startMinute: src.startMinute,
            endMinute: src.endMinute,
            durationMinutes: src.durationMinutes,
            description: src.description,
            projectTag: src.projectTag,
            isLate: false,
            submissionId: targetSubmissionId,
          },
        });

        workingWindow.push({
          id: created.id,
          startMinute: created.startMinute,
          endMinute: created.endMinute,
          durationMinutes: created.durationMinutes,
        });
        copiedCount++;
      }

      if (copiedCount === 0) {
        throw new Error(
          "Seluruh catatan kemarin bertabrakan waktu atau melebihi batas 24 jam pada tanggal ini.",
        );
      }

      await writeAudit({
        actorUserId: actor.userId,
        actorEmail: actor.email,
        app: "hris",
        action: "CREATE",
        entityType: "TimesheetEntry",
        entityId: `copy:${targetWorkDate}`,
        after: { targetWorkDate, copiedCount },
        ip: actor.ip,
        userAgent: actor.userAgent,
      });

      return copiedCount;
    });

    revalidatePath("/timesheet");
    return {
      ok: true as const,
      data: { copiedCount: result },
    };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal menyalin entri dari kemarin.",
    };
  }
}

/**
 * Server Action: Memuat rincian entri untuk satu tanggal (lazy-load accordion Riwayat).
 */
export async function loadTimesheetEntriesByDateAction(dateStr: string) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.read:own",
    });

    const entries = await getTimesheetEntriesByDate(actor.employeeId, dateStr);
    return { ok: true as const, data: entries };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memuat rincian catatan hari tersebut.",
    };
  }
}

/**
 * Server Action: Memuat pratinjau periode (jam terkumpul, hari kosong, entri terlambat) untuk modal pengajuan.
 */
export async function loadTimesheetPeriodPreviewAction(payrollYear: number, payrollMonth: number) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.read:own",
    });

    const config = await getTimesheetConfig(prisma);
    const period = getTimesheetPeriod(payrollYear, payrollMonth, config.cutoffDay);
    const preview = await getTimesheetPeriodPreview(actor.employeeId, period);
    return { ok: true as const, data: preview };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memuat ringkasan periode timesheet.",
    };
  }
}

/**
 * Server Action: Memuat detail lengkap pengajuan timesheet (entri, lampiran, dan timeline event) untuk drawer detail.
 */
export async function loadTimesheetSubmissionDetailAction(submissionId: string) {
  try {
    const actor = await requireTimesheetContext({
      permission: [
        "hris.timesheet.read:own",
        "hris.timesheet.review:team",
        "hris.timesheet.read:all",
      ],
    });

    const detail = await getTimesheetSubmissionDetail(submissionId, actor.authCtx);
    if (!detail) {
      return { ok: false as const, error: "Pengajuan timesheet tidak ditemukan." };
    }

    return { ok: true as const, data: detail };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Gagal memuat detail pengajuan timesheet.",
    };
  }
}
