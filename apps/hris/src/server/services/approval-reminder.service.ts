import { prisma, getTodayDateStringInTimeZone } from "@pspk/db";
import {
  enqueueEmailOutboxMany,
  resolveOutboxRecipientEmail,
  type EnqueueEmailOutboxInput,
} from "./email-outbox.service";

const DEFAULT_TIMEZONE = "Asia/Jakarta";
export const DEFAULT_APPROVAL_REMINDER_THRESHOLD_DAYS = 2;

export interface ApprovalReminderResult {
  todayStr: string;
  thresholdDays: number;
  leaveRemindersQueued: number;
  timesheetRemindersQueued: number;
  offboardingRemindersQueued: number;
  totalQueued: number;
}

interface ActiveHrRecipient {
  userId: string;
  email: string;
  name: string;
}

function parsePositiveDays(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : fallback;
}

async function getActiveHrRecipients(): Promise<ActiveHrRecipient[]> {
  const rows = await prisma.userRole.findMany({
    where: {
      role: { key: "admin_hr" },
      user: { isActive: true },
    },
    select: {
      userId: true,
      user: {
        select: {
          name: true,
          email: true,
          employee: {
            select: {
              fullName: true,
              workEmail: true,
              personalEmail: true,
            },
          },
        },
      },
    },
  });

  const seen = new Set<string>();
  const recipients: ActiveHrRecipient[] = [];

  for (const row of rows) {
    const email = resolveOutboxRecipientEmail({
      userEmail: row.user.email,
      workEmail: row.user.employee?.workEmail,
      personalEmail: row.user.employee?.personalEmail,
    });
    if (!email || seen.has(email)) continue;
    seen.add(email);
    recipients.push({
      userId: row.userId,
      email,
      name: row.user.employee?.fullName || row.user.name || "Tim HR PSPK",
    });
  }

  return recipients;
}

/**
 * Mengumpulkan pengajuan Cuti, Timesheet, dan Offboarding yang masih menunggu keputusan
 * lebih dari `thresholdDays` (default 2 hari) lalu memasukkannya ke `EmailOutbox`
 * sebagai maksimal 1 email ringkasan per penerima per modul per hari (anti-spam).
 */
export async function runPendingApprovalReminderJob(options?: {
  now?: Date;
  thresholdDays?: number;
}): Promise<ApprovalReminderResult> {
  const now = options?.now ?? new Date();
  const tz = process.env.APP_TIMEZONE?.trim() || DEFAULT_TIMEZONE;
  const todayStr = getTodayDateStringInTimeZone(tz, now);
  const thresholdDays =
    options?.thresholdDays ??
    parsePositiveDays(
      process.env.APPROVAL_REMINDER_THRESHOLD_DAYS,
      DEFAULT_APPROVAL_REMINDER_THRESHOLD_DAYS,
    );
  const cutoffDate = new Date(now.getTime() - thresholdDays * 24 * 60 * 60 * 1000);

  const [pendingLeaves, pendingTimesheetReviewers, pendingOffboardingCases, hrRecipients] =
    await Promise.all([
      prisma.leaveRequest.findMany({
        where: {
          status: "PENDING",
          createdAt: { lte: cutoffDate },
        },
        select: {
          id: true,
          employee: {
            select: {
              fullName: true,
              userId: true,
              manager: {
                select: {
                  fullName: true,
                  workEmail: true,
                  personalEmail: true,
                  userId: true,
                  user: { select: { email: true, isActive: true } },
                },
              },
            },
          },
        },
      }),
      prisma.timesheetReviewer.findMany({
        where: {
          status: "PENDING",
          submission: {
            status: { in: ["PENDING", "IN_REVIEW"] },
            submittedAt: { lte: cutoffDate },
          },
        },
        select: {
          submissionId: true,
          reviewerId: true,
          reviewer: {
            select: {
              id: true,
              fullName: true,
              workEmail: true,
              personalEmail: true,
              userId: true,
              user: { select: { email: true, isActive: true } },
            },
          },
          submission: {
            select: {
              id: true,
              title: true,
              employee: { select: { fullName: true } },
            },
          },
        },
      }),
      prisma.offboardingCase.findMany({
        where: {
          status: { in: ["PENDING_MANAGER", "PENDING_HR", "PENDING_APPROVAL"] },
        },
        select: {
          id: true,
          status: true,
          submittedAt: true,
          managerDecidedAt: true,
          updatedAt: true,
          employee: { select: { fullName: true, userId: true } },
          approverManager: {
            select: {
              fullName: true,
              workEmail: true,
              personalEmail: true,
              userId: true,
              user: { select: { email: true, isActive: true } },
            },
          },
          finalApprover: {
            select: {
              fullName: true,
              workEmail: true,
              personalEmail: true,
              userId: true,
              user: { select: { email: true, isActive: true } },
            },
          },
        },
      }),
      getActiveHrRecipients(),
    ]);

  // ---------------------------------------------------------------------------
  // 1. Cuti pending > thresholdDays (dikelompokkan per penerima)
  // ---------------------------------------------------------------------------
  const leaveByRecipient = new Map<
    string,
    {
      userId: string | null;
      email: string;
      name: string;
      items: Array<{ id: string; applicantName: string }>;
    }
  >();

  for (const req of pendingLeaves) {
    const mgr = req.employee.manager;
    const targets: Array<{ userId: string | null; email: string; name: string }> = [];

    if (mgr?.userId && mgr.user?.isActive) {
      const mgrEmail = resolveOutboxRecipientEmail({
        userEmail: mgr.user.email,
        workEmail: mgr.workEmail,
        personalEmail: mgr.personalEmail,
      });
      if (mgrEmail) {
        targets.push({
          userId: mgr.userId,
          email: mgrEmail,
          name: mgr.fullName || "Atasan Langsung",
        });
      }
    }

    if (targets.length === 0) {
      for (const hr of hrRecipients) {
        if (req.employee.userId && hr.userId === req.employee.userId) continue;
        targets.push(hr);
      }
    }

    for (const target of targets) {
      const key = target.userId ?? target.email;
      const bucket = leaveByRecipient.get(key) ?? { ...target, items: [] };
      bucket.items.push({ id: req.id, applicantName: req.employee.fullName || "Pegawai" });
      leaveByRecipient.set(key, bucket);
    }
  }

  const leaveOutboxItems: EnqueueEmailOutboxInput[] = [];
  for (const [key, bucket] of leaveByRecipient.entries()) {
    const count = bucket.items.length;
    const first = bucket.items[0]!;
    leaveOutboxItems.push({
      dedupeKey: `reminder:leave:${todayStr}:${key}`,
      module: "LEAVE",
      eventType: "LEAVE_PENDING_REMINDER",
      entityType: "LeaveRequest",
      entityId: first.id,
      expectedStatus: count === 1 ? "PENDING" : null,
      recipientUserId: bucket.userId,
      recipientEmail: bucket.email,
      recipientName: bucket.name,
      subject: "Pengingat: pengajuan cuti menunggu persetujuan Anda",
      payload: {
        summaryText:
          count === 1
            ? `Pengajuan cuti dari ${first.applicantName} telah menunggu persetujuan Anda lebih dari ${thresholdDays} hari.`
            : `Terdapat ${count} pengajuan cuti yang telah menunggu persetujuan Anda lebih dari ${thresholdDays} hari.`,
        actionPath: "/cuti/persetujuan",
        actionLabel: "Buka di HRIS",
        moduleLabel: "Pengingat Persetujuan Cuti",
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Timesheet pending > thresholdDays (dikelompokkan per reviewer)
  // ---------------------------------------------------------------------------
  const tsByReviewer = new Map<
    string,
    {
      userId: string | null;
      reviewerEmployeeId: string;
      email: string;
      name: string;
      items: Array<{ submissionId: string; title: string; applicantName: string }>;
    }
  >();

  for (const row of pendingTimesheetReviewers) {
    if (!row.reviewer.userId || row.reviewer.user?.isActive === false) continue;
    const email = resolveOutboxRecipientEmail({
      userEmail: row.reviewer.user?.email,
      workEmail: row.reviewer.workEmail,
      personalEmail: row.reviewer.personalEmail,
    });
    if (!email) continue;

    const key = row.reviewer.userId ?? email;
    const bucket = tsByReviewer.get(key) ?? {
      userId: row.reviewer.userId,
      reviewerEmployeeId: row.reviewer.id,
      email,
      name: row.reviewer.fullName || "Atasan Penilai",
      items: [],
    };
    bucket.items.push({
      submissionId: row.submissionId,
      title: row.submission.title,
      applicantName: row.submission.employee.fullName || "Pegawai",
    });
    tsByReviewer.set(key, bucket);
  }

  const timesheetOutboxItems: EnqueueEmailOutboxInput[] = [];
  for (const [key, bucket] of tsByReviewer.entries()) {
    const count = bucket.items.length;
    const first = bucket.items[0]!;
    timesheetOutboxItems.push({
      dedupeKey: `reminder:timesheet:${todayStr}:${key}`,
      module: "TIMESHEET",
      eventType: "TIMESHEET_PENDING_REMINDER",
      entityType: "TimesheetSubmission",
      entityId: first.submissionId,
      expectedStatus: count === 1 ? "PENDING,IN_REVIEW" : null,
      guardMeta:
        count === 1
          ? { reviewerEmployeeId: bucket.reviewerEmployeeId, expectedReviewerStatus: "PENDING" }
          : null,
      recipientUserId: bucket.userId,
      recipientEmail: bucket.email,
      recipientName: bucket.name,
      subject: "Pengingat: timesheet menunggu peninjauan Anda",
      payload: {
        summaryText:
          count === 1
            ? `Pengajuan timesheet "${first.title}" dari ${first.applicantName} telah menunggu peninjauan Anda lebih dari ${thresholdDays} hari.`
            : `Terdapat ${count} pengajuan timesheet yang telah menunggu peninjauan Anda lebih dari ${thresholdDays} hari.`,
        actionPath:
          count === 1 ? `/timesheet/persetujuan/${first.submissionId}` : "/timesheet/persetujuan",
        actionLabel: "Buka di HRIS",
        moduleLabel: "Pengingat Persetujuan Timesheet",
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Offboarding pending > thresholdDays (dikelompokkan per penerima)
  // ---------------------------------------------------------------------------
  const offbByRecipient = new Map<
    string,
    {
      userId: string | null;
      email: string;
      name: string;
      isHrRecipient: boolean;
      items: Array<{ id: string; status: string; employeeName: string }>;
    }
  >();

  for (const c of pendingOffboardingCases) {
    const waitingSince =
      c.status === "PENDING_MANAGER"
        ? c.submittedAt
        : c.status === "PENDING_HR"
          ? (c.managerDecidedAt ?? c.submittedAt)
          : c.updatedAt;

    if (waitingSince > cutoffDate) continue;

    if (c.status === "PENDING_MANAGER") {
      const mgr = c.approverManager;
      if (mgr?.userId && mgr.user?.isActive) {
        const email = resolveOutboxRecipientEmail({
          userEmail: mgr.user.email,
          workEmail: mgr.workEmail,
          personalEmail: mgr.personalEmail,
        });
        if (email) {
          const key = `nonhr:${mgr.userId}`;
          const bucket = offbByRecipient.get(key) ?? {
            userId: mgr.userId,
            email,
            name: mgr.fullName || "Atasan Langsung",
            isHrRecipient: false,
            items: [],
          };
          bucket.items.push({
            id: c.id,
            status: c.status,
            employeeName: c.employee.fullName || "Pegawai",
          });
          offbByRecipient.set(key, bucket);
        }
      }
    } else if (c.status === "PENDING_HR") {
      for (const hr of hrRecipients) {
        if (c.employee.userId && hr.userId === c.employee.userId) continue;
        const key = `hr:${hr.userId}`;
        const bucket = offbByRecipient.get(key) ?? {
          userId: hr.userId,
          email: hr.email,
          name: hr.name,
          isHrRecipient: true,
          items: [],
        };
        bucket.items.push({
          id: c.id,
          status: c.status,
          employeeName: c.employee.fullName || "Pegawai",
        });
        offbByRecipient.set(key, bucket);
      }
    } else if (c.status === "PENDING_APPROVAL") {
      const approver = c.finalApprover;
      if (approver?.userId && approver.user?.isActive) {
        const email = resolveOutboxRecipientEmail({
          userEmail: approver.user.email,
          workEmail: approver.workEmail,
          personalEmail: approver.personalEmail,
        });
        if (email) {
          const key = `nonhr:${approver.userId}`;
          const bucket = offbByRecipient.get(key) ?? {
            userId: approver.userId,
            email,
            name: approver.fullName || "Pengesah Akhir",
            isHrRecipient: false,
            items: [],
          };
          bucket.items.push({
            id: c.id,
            status: c.status,
            employeeName: c.employee.fullName || "Pegawai",
          });
          offbByRecipient.set(key, bucket);
        }
      }
    }
  }

  const offboardingOutboxItems: EnqueueEmailOutboxInput[] = [];
  for (const [key, bucket] of offbByRecipient.entries()) {
    const count = bucket.items.length;
    const first = bucket.items[0]!;
    const actionPath = bucket.isHrRecipient
      ? count === 1
        ? `/offboarding/${first.id}`
        : "/offboarding"
      : count === 1
        ? `/persetujuan-offboarding/${first.id}`
        : "/persetujuan-offboarding";

    offboardingOutboxItems.push({
      dedupeKey: `reminder:offboarding:${todayStr}:${key}`,
      module: "OFFBOARDING",
      eventType: "OFFBOARDING_PENDING_REMINDER",
      entityType: "OffboardingCase",
      entityId: first.id,
      expectedStatus: count === 1 ? first.status : null,
      recipientUserId: bucket.userId,
      recipientEmail: bucket.email,
      recipientName: bucket.name,
      subject: "Pengingat: proses offboarding menunggu tindak lanjut Anda",
      payload: {
        summaryText:
          count === 1
            ? `Kasus offboarding ${first.employeeName} telah menunggu tindak lanjut Anda lebih dari ${thresholdDays} hari.`
            : `Terdapat ${count} kasus offboarding yang telah menunggu tindak lanjut Anda lebih dari ${thresholdDays} hari.`,
        actionPath,
        actionLabel: "Buka di HRIS",
        moduleLabel: "Pengingat Offboarding",
      },
    });
  }

  const [leaveRemindersQueued, timesheetRemindersQueued, offboardingRemindersQueued] =
    await Promise.all([
      enqueueEmailOutboxMany(prisma, leaveOutboxItems),
      enqueueEmailOutboxMany(prisma, timesheetOutboxItems),
      enqueueEmailOutboxMany(prisma, offboardingOutboxItems),
    ]);

  return {
    todayStr,
    thresholdDays,
    leaveRemindersQueued,
    timesheetRemindersQueued,
    offboardingRemindersQueued,
    totalQueued: leaveRemindersQueued + timesheetRemindersQueued + offboardingRemindersQueued,
  };
}
