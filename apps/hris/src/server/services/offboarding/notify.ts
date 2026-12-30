import { prisma, getTodayDateStringInTimeZone, type Prisma, type PrismaClient } from "@pspk/db";
import { createNotification } from "../notification.service";
import {
  enqueueEmailOutboxMany,
  resolveOutboxRecipientEmail,
  type EnqueueEmailOutboxInput,
} from "../email-outbox.service";

export type OffboardingNotifyEvent =
  | "SUBMITTED"
  | "MANAGER_CONFIRMED"
  | "MANAGER_OBJECTED"
  | "HR_APPROVED"
  | "DATE_CHANGED"
  | "NOTICE_WAIVED"
  | "HANDOVER_SUBMITTED"
  | "HANDOVER_REVISION"
  | "INTERVIEW_SCHEDULED"
  | "IT_ITEMS_CREATED"
  | "IT_ITEMS_OVERDUE"
  | "SUBMITTED_FOR_APPROVAL"
  | "FINAL_APPROVED"
  | "HR_DIRECT_APPROVED"
  | "FINAL_RETURNED"
  | "CANCELLED"
  | "CLOSED"
  | "NEEDS_ATTENTION"
  | "REMIND";

export interface NotifyOffboardingExtra {
  itItemTitles?: string[];
  notifyEmployeeId?: string | null;
  interviewerUserId?: string | null;
  missingSummary?: string;
  eventKey?: string | null;
  scheduledAtIso?: string | null;
  todayStr?: string | null;
}

interface OffboardingEmailRecipient {
  userId: string;
  email: string;
  name: string;
}

type OffboardingDbClient = Prisma.TransactionClient | PrismaClient;

async function getActiveRecipientsForRoleInDb(
  db: OffboardingDbClient,
  roleKey: string,
  excludeUserId?: string | null,
): Promise<OffboardingEmailRecipient[]> {
  if (!db.userRole || typeof db.userRole.findMany !== "function") {
    return [];
  }

  const rows = await db.userRole.findMany({
    where: {
      role: { key: roleKey },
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

  const seenEmails = new Set<string>();
  const recipients: OffboardingEmailRecipient[] = [];

  for (const row of rows) {
    if (excludeUserId && row.userId === excludeUserId) continue;
    const email = resolveOutboxRecipientEmail({
      userEmail: row.user?.email,
      workEmail: row.user?.employee?.workEmail,
      personalEmail: row.user?.employee?.personalEmail,
    });
    if (!email || seenEmails.has(email)) continue;
    seenEmails.add(email);
    recipients.push({
      userId: row.userId,
      email,
      name: row.user?.employee?.fullName || row.user?.name || "Tim PSPK",
    });
  }

  return recipients;
}

async function resolveCaseLinkForRecipientInDb(
  db: OffboardingDbClient,
  userId: string,
  caseId: string,
  hrQuerySuffix = "",
): Promise<string> {
  if (!db.userRole || typeof db.userRole.findFirst !== "function") {
    return `/persetujuan-offboarding/${caseId}`;
  }
  const row = await db.userRole.findFirst({
    where: {
      userId,
      user: { isActive: true },
      role: {
        permissions: {
          some: {
            permission: { key: "hris.offboarding.manage:all" },
          },
        },
      },
    },
    select: { userId: true },
  });
  return row ? `/offboarding/${caseId}${hrQuerySuffix}` : `/persetujuan-offboarding/${caseId}`;
}

function getJakartaHourBucket(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}${get("month")}${get("day")}${get("hour")}`;
}

/**
 * Menulis antrean EmailOutbox untuk kejadian offboarding di dalam transaksi yang sama
 * dengan perubahan status. Hanya mengirim email untuk pihak yang gilirannya bertindak
 * atau menunggu keputusan, tanpa alasan resign, catatan keberatan, atau jawaban interview.
 */
export async function enqueueOffboardingEmailsInTx(
  tx: OffboardingDbClient,
  event: OffboardingNotifyEvent,
  caseId: string,
  extra?: NotifyOffboardingExtra,
): Promise<number> {
  if (!tx.emailOutbox || typeof tx.emailOutbox.createMany !== "function") {
    return 0;
  }

  const caseRow = await tx.offboardingCase.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      status: true,
      managerSkipped: true,
      requestedLastDate: true,
      employee: {
        select: {
          id: true,
          fullName: true,
          workEmail: true,
          personalEmail: true,
          userId: true,
          user: { select: { email: true, isActive: true } },
        },
      },
      approverManager: {
        select: {
          id: true,
          fullName: true,
          workEmail: true,
          personalEmail: true,
          userId: true,
          user: { select: { email: true, isActive: true } },
        },
      },
      finalApprover: {
        select: {
          id: true,
          fullName: true,
          workEmail: true,
          personalEmail: true,
          userId: true,
          user: { select: { email: true, isActive: true } },
        },
      },
    },
  });

  if (!caseRow) return 0;

  const empName = caseRow.employee?.fullName || "Pegawai";
  const lastDateStr = caseRow.requestedLastDate.toISOString().slice(0, 10);
  const ownerUserId = caseRow.employee?.userId ?? null;
  const ownerEmail = resolveOutboxRecipientEmail({
    userEmail: caseRow.employee?.user?.email,
    workEmail: caseRow.employee?.workEmail,
    personalEmail: caseRow.employee?.personalEmail,
    preferPersonal: caseRow.employee?.user?.isActive === false,
  });

  const managerUserId = caseRow.approverManager?.userId ?? null;
  const managerEmail =
    caseRow.approverManager?.user?.isActive !== false
      ? resolveOutboxRecipientEmail({
          userEmail: caseRow.approverManager?.user?.email,
          workEmail: caseRow.approverManager?.workEmail,
          personalEmail: caseRow.approverManager?.personalEmail,
        })
      : null;
  const managerName = caseRow.approverManager?.fullName || "Atasan Langsung";

  const approverUserId = caseRow.finalApprover?.userId ?? null;
  const approverEmail =
    caseRow.finalApprover?.user?.isActive !== false
      ? resolveOutboxRecipientEmail({
          userEmail: caseRow.finalApprover?.user?.email,
          workEmail: caseRow.finalApprover?.workEmail,
          personalEmail: caseRow.finalApprover?.personalEmail,
        })
      : null;
  const approverName = caseRow.finalApprover?.fullName || "Pengesah Akhir";

  const eventKey = extra?.eventKey?.trim() || new Date().toISOString();
  const todayStr = extra?.todayStr || getTodayDateStringInTimeZone("Asia/Jakarta");
  const items: EnqueueEmailOutboxInput[] = [];

  switch (event) {
    case "SUBMITTED": {
      if (!caseRow.managerSkipped && managerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:submitted:mgr:${managerUserId ?? managerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_SUBMITTED_MANAGER",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "PENDING_MANAGER",
          recipientUserId: managerUserId,
          recipientEmail: managerEmail,
          recipientName: managerName,
          subject: "Pengajuan offboarding menunggu konfirmasi Anda",
          payload: {
            summaryText: `${empName} mengajukan offboarding (tanggal terakhir bekerja ${lastDateStr}) yang menunggu konfirmasi Anda.`,
            actionPath: `/persetujuan-offboarding/${caseId}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Persetujuan Offboarding",
          },
        });
      } else if (caseRow.managerSkipped) {
        const hrRecipients = await getActiveRecipientsForRoleInDb(tx, "admin_hr", ownerUserId);
        for (const hr of hrRecipients) {
          items.push({
            dedupeKey: `offb:${caseId}:submitted:hr:${hr.userId}`,
            module: "OFFBOARDING",
            eventType: "OFFBOARDING_SUBMITTED_HR",
            entityType: "OffboardingCase",
            entityId: caseId,
            expectedStatus: "PENDING_HR",
            recipientUserId: hr.userId,
            recipientEmail: hr.email,
            recipientName: hr.name,
            subject: "Pengajuan offboarding menunggu peninjauan HR",
            payload: {
              summaryText: `${empName} mengajukan offboarding (tanggal terakhir bekerja ${lastDateStr}) dan langsung menunggu peninjauan HR.`,
              actionPath: `/offboarding/${caseId}`,
              actionLabel: "Buka di HRIS",
              moduleLabel: "Proses Offboarding",
            },
          });
        }
      }
      break;
    }

    case "MANAGER_CONFIRMED":
    case "MANAGER_OBJECTED": {
      const hrRecipients = await getActiveRecipientsForRoleInDb(tx, "admin_hr", ownerUserId);
      for (const hr of hrRecipients) {
        items.push({
          dedupeKey: `offb:${caseId}:waiting_hr:${eventKey}:${hr.userId}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_WAITING_HR",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "PENDING_HR",
          recipientUserId: hr.userId,
          recipientEmail: hr.email,
          recipientName: hr.name,
          subject: "Kasus offboarding menunggu peninjauan HR",
          payload: {
            summaryText: `Pengajuan offboarding ${empName} (tanggal terakhir bekerja ${lastDateStr}) telah diproses atasan dan kini menunggu peninjauan HR.`,
            actionPath: `/offboarding/${caseId}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Proses Offboarding",
          },
        });
      }
      break;
    }

    case "HR_APPROVED": {
      if (ownerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:started:${ownerUserId ?? ownerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_STARTED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "IN_PROGRESS",
          recipientUserId: ownerUserId,
          recipientEmail: ownerEmail,
          recipientName: empName,
          subject: "Proses offboarding Anda telah dimulai",
          payload: {
            summaryText: `HR telah memulai proses offboarding Anda (tanggal terakhir bekerja ${lastDateStr}). Silakan lengkapi serah terima pekerjaan, umpan balik, dan exit interview di Portal HRIS.`,
            actionPath: "/resign-saya",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Proses Offboarding",
          },
        });
      }
      break;
    }

    case "DATE_CHANGED": {
      if (ownerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:date_changed:${lastDateStr}:${ownerUserId ?? ownerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_DATE_CHANGED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: null,
          recipientUserId: ownerUserId,
          recipientEmail: ownerEmail,
          recipientName: empName,
          subject: "Perubahan tanggal terakhir bekerja pada proses offboarding",
          payload: {
            summaryText: `HR memperbarui tanggal terakhir bekerja pada proses offboarding Anda menjadi ${lastDateStr}.`,
            actionPath: "/resign-saya",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Proses Offboarding",
          },
        });
      }
      if (managerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:date_changed:${lastDateStr}:${managerUserId ?? managerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_DATE_CHANGED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: null,
          recipientUserId: managerUserId,
          recipientEmail: managerEmail,
          recipientName: managerName,
          subject: "Perubahan tanggal offboarding anggota tim",
          payload: {
            summaryText: `Tanggal terakhir bekerja ${empName} pada proses offboarding diperbarui oleh HR menjadi ${lastDateStr}.`,
            actionPath: `/persetujuan-offboarding/${caseId}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Persetujuan Offboarding",
          },
        });
      }
      break;
    }

    case "HANDOVER_SUBMITTED": {
      if (managerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:handover_sub:${eventKey}:${managerUserId ?? managerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_HANDOVER_SUBMITTED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "IN_PROGRESS",
          guardMeta: { requirePendingHandoverSubmitted: true },
          recipientUserId: managerUserId,
          recipientEmail: managerEmail,
          recipientName: managerName,
          subject: "Serah terima pekerjaan menunggu verifikasi Anda",
          payload: {
            summaryText: `${empName} telah mengirim daftar serah terima pekerjaan offboarding untuk Anda verifikasi.`,
            actionPath: `/persetujuan-offboarding/${caseId}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Persetujuan Offboarding",
          },
        });
      }
      break;
    }

    case "HANDOVER_REVISION": {
      if (ownerEmail) {
        const hourBucket = getJakartaHourBucket();
        items.push({
          dedupeKey: `offb:${caseId}:handover_rev:${hourBucket}:${ownerUserId ?? ownerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_HANDOVER_REVISION",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "IN_PROGRESS",
          guardMeta: { requirePendingHandoverRevision: true },
          recipientUserId: ownerUserId,
          recipientEmail: ownerEmail,
          recipientName: empName,
          subject: "Serah terima pekerjaan offboarding memerlukan revisi",
          payload: {
            summaryText:
              "Terdapat baris serah terima pekerjaan offboarding yang memerlukan perbaikan. Silakan periksa catatan dan perbarui di Portal HRIS.",
            actionPath: "/resign-saya",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Proses Offboarding",
          },
        });
      }
      break;
    }

    case "INTERVIEW_SCHEDULED": {
      const scheduleKey = extra?.scheduledAtIso?.trim() || eventKey;
      if (ownerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:interview:${scheduleKey}:${ownerUserId ?? ownerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_INTERVIEW_SCHEDULED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "IN_PROGRESS",
          recipientUserId: ownerUserId,
          recipientEmail: ownerEmail,
          recipientName: empName,
          subject: "Jadwal exit interview Anda telah ditetapkan",
          payload: {
            summaryText:
              "HR telah menetapkan jadwal sesi exit interview Anda. Silakan periksa rincian jadwal di Portal HRIS.",
            actionPath: "/resign-saya",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Proses Offboarding",
          },
        });
      }

      if (extra?.interviewerUserId && tx.employee && typeof tx.employee.findUnique === "function") {
        const interviewer = await tx.employee.findFirst?.({
          where: { userId: extra.interviewerUserId },
          select: {
            fullName: true,
            workEmail: true,
            personalEmail: true,
            user: { select: { email: true, isActive: true } },
          },
        });
        const interviewerEmail =
          interviewer?.user?.isActive !== false
            ? resolveOutboxRecipientEmail({
                userEmail: interviewer?.user?.email,
                workEmail: interviewer?.workEmail,
                personalEmail: interviewer?.personalEmail,
              })
            : null;
        if (interviewerEmail) {
          const link = await resolveCaseLinkForRecipientInDb(
            tx,
            extra.interviewerUserId,
            caseId,
            "?tab=exit-interview",
          );
          items.push({
            dedupeKey: `offb:${caseId}:interview:${scheduleKey}:${extra.interviewerUserId}`,
            module: "OFFBOARDING",
            eventType: "OFFBOARDING_INTERVIEW_SCHEDULED",
            entityType: "OffboardingCase",
            entityId: caseId,
            expectedStatus: "IN_PROGRESS",
            recipientUserId: extra.interviewerUserId,
            recipientEmail: interviewerEmail,
            recipientName: interviewer?.fullName || "Pewawancara",
            subject: "Penugasan jadwal exit interview",
            payload: {
              summaryText: `Anda dijadwalkan sebagai pewawancara exit interview untuk ${empName}. Silakan periksa rincian jadwal di Portal HRIS.`,
              actionPath: link,
              actionLabel: "Buka di HRIS",
              moduleLabel: "Proses Offboarding",
            },
          });
        }
      }
      break;
    }

    case "IT_ITEMS_CREATED": {
      const itRecipients = await getActiveRecipientsForRoleInDb(tx, "admin_it", ownerUserId);
      const count = extra?.itItemTitles?.length ?? 0;
      const countLabel = count > 0 ? `${count} item akun/fasilitas IT` : "item akun/fasilitas IT";
      for (const it of itRecipients) {
        items.push({
          dedupeKey: `offb:${caseId}:it_items:${eventKey}:${it.userId}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_IT_ACTION_REQUIRED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "IN_PROGRESS,PENDING_APPROVAL,APPROVED",
          guardMeta: { requirePendingItClearance: true },
          recipientUserId: it.userId,
          recipientEmail: it.email,
          recipientName: it.name,
          subject: "Tugas IT offboarding menunggu tindak lanjut",
          payload: {
            summaryText: `Terdapat ${countLabel} yang perlu dicabut atau dialihkan untuk proses offboarding ${empName} (tanggal terakhir bekerja ${lastDateStr}).`,
            actionPath: "/offboarding/tugas-it",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Tugas IT Offboarding",
          },
        });
      }
      break;
    }

    case "IT_ITEMS_OVERDUE": {
      const [itRecipients, hrRecipients] = await Promise.all([
        getActiveRecipientsForRoleInDb(tx, "admin_it", ownerUserId),
        getActiveRecipientsForRoleInDb(tx, "admin_hr", ownerUserId),
      ]);
      for (const it of itRecipients) {
        items.push({
          dedupeKey: `offb:${caseId}:it_overdue:${todayStr}:${it.userId}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_IT_OVERDUE",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "IN_PROGRESS,PENDING_APPROVAL,APPROVED",
          guardMeta: { requirePendingItClearance: true },
          recipientUserId: it.userId,
          recipientEmail: it.email,
          recipientName: it.name,
          subject: "Mendesak: item IT offboarding belum dikonfirmasi",
          payload: {
            summaryText: `Tanggal terakhir bekerja ${empName} (${lastDateStr}) telah tiba, namun masih ada item akun/fasilitas IT yang belum dikonfirmasi.`,
            actionPath: "/offboarding/tugas-it",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Tugas IT Offboarding",
          },
        });
      }
      for (const hr of hrRecipients) {
        items.push({
          dedupeKey: `offb:${caseId}:it_overdue_hr:${todayStr}:${hr.userId}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_IT_OVERDUE",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "IN_PROGRESS,PENDING_APPROVAL,APPROVED",
          guardMeta: { requirePendingItClearance: true },
          recipientUserId: hr.userId,
          recipientEmail: hr.email,
          recipientName: hr.name,
          subject: "Item IT offboarding menunggu konfirmasi",
          payload: {
            summaryText: `Masih terdapat item fasilitas tanggung jawab IT yang belum selesai untuk ${empName} (tanggal terakhir bekerja ${lastDateStr}).`,
            actionPath: `/offboarding/${caseId}?tab=fasilitas`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Proses Offboarding",
          },
        });
      }
      break;
    }

    case "SUBMITTED_FOR_APPROVAL": {
      if (approverEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:approval_req:${eventKey}:${approverUserId ?? approverEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_WAITING_FINAL_APPROVAL",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "PENDING_APPROVAL",
          recipientUserId: approverUserId,
          recipientEmail: approverEmail,
          recipientName: approverName,
          subject: "Pengesahan offboarding menunggu keputusan Anda",
          payload: {
            summaryText: `Proses offboarding ${empName} (tanggal terakhir bekerja ${lastDateStr}) telah siap dan menunggu pengesahan akhir Anda.`,
            actionPath: `/persetujuan-offboarding/${caseId}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Persetujuan Offboarding",
          },
        });
      }
      break;
    }

    case "FINAL_APPROVED": {
      if (ownerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:final_approved:${eventKey}:${ownerUserId ?? ownerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_FINAL_APPROVED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: null,
          recipientUserId: ownerUserId,
          recipientEmail: ownerEmail,
          recipientName: empName,
          subject: "Proses offboarding Anda telah disahkan",
          payload: {
            summaryText: `Proses offboarding Anda telah disahkan. Akses akun portal akan dinonaktifkan setelah tanggal terakhir bekerja (${lastDateStr}).`,
            actionPath: "/resign-saya",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Status Offboarding",
          },
        });
      }
      const hrRecipients = await getActiveRecipientsForRoleInDb(tx, "admin_hr", ownerUserId);
      for (const hr of hrRecipients) {
        items.push({
          dedupeKey: `offb:${caseId}:final_approved:${eventKey}:${hr.userId}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_FINAL_APPROVED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: null,
          recipientUserId: hr.userId,
          recipientEmail: hr.email,
          recipientName: hr.name,
          subject: "Pengesahan offboarding telah disetujui",
          payload: {
            summaryText: `Pengesah akhir telah menyetujui proses offboarding ${empName} (tanggal terakhir bekerja ${lastDateStr}).`,
            actionPath: `/offboarding/${caseId}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Status Offboarding",
          },
        });
      }
      break;
    }

    case "HR_DIRECT_APPROVED": {
      if (ownerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:hr_direct_approved:${eventKey}:${ownerUserId ?? ownerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_HR_DIRECT_APPROVED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: null,
          recipientUserId: ownerUserId,
          recipientEmail: ownerEmail,
          recipientName: empName,
          subject: "Proses offboarding Anda telah disahkan oleh HR",
          payload: {
            summaryText: `Proses offboarding Anda telah disahkan oleh tim HR dengan tanggal terakhir bekerja ${lastDateStr}.`,
            actionPath: "/resign-saya",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Status Offboarding",
          },
        });
      }
      break;
    }

    case "FINAL_RETURNED": {
      const hrRecipients = await getActiveRecipientsForRoleInDb(tx, "admin_hr", ownerUserId);
      for (const hr of hrRecipients) {
        items.push({
          dedupeKey: `offb:${caseId}:final_returned:${eventKey}:${hr.userId}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_FINAL_RETURNED",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "IN_PROGRESS",
          recipientUserId: hr.userId,
          recipientEmail: hr.email,
          recipientName: hr.name,
          subject: "Pengesahan offboarding dikembalikan untuk perbaikan",
          payload: {
            summaryText: `Pengesah akhir mengembalikan kasus offboarding ${empName} ke tahap Sedang Diproses. Silakan tinjau catatan di Portal HRIS.`,
            actionPath: `/offboarding/${caseId}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Proses Offboarding",
          },
        });
      }
      break;
    }

    case "REMIND": {
      if (caseRow.status === "PENDING_MANAGER" && managerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:remind:${todayStr}:${managerUserId ?? managerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_MANUAL_REMIND",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "PENDING_MANAGER",
          recipientUserId: managerUserId,
          recipientEmail: managerEmail,
          recipientName: managerName,
          subject: "Pengingat: konfirmasi offboarding menunggu Anda",
          payload: {
            summaryText: `Pengajuan offboarding ${empName} (tanggal terakhir bekerja ${lastDateStr}) masih menunggu konfirmasi Anda.`,
            actionPath: `/persetujuan-offboarding/${caseId}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Persetujuan Offboarding",
          },
        });
      } else if (caseRow.status === "PENDING_APPROVAL" && approverEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:remind:${todayStr}:${approverUserId ?? approverEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_MANUAL_REMIND",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "PENDING_APPROVAL",
          recipientUserId: approverUserId,
          recipientEmail: approverEmail,
          recipientName: approverName,
          subject: "Pengingat: pengesahan offboarding menunggu Anda",
          payload: {
            summaryText: `Kasus offboarding ${empName} (tanggal terakhir bekerja ${lastDateStr}) masih menunggu pengesahan akhir Anda.`,
            actionPath: `/persetujuan-offboarding/${caseId}`,
            actionLabel: "Buka di HRIS",
            moduleLabel: "Persetujuan Offboarding",
          },
        });
      } else if (caseRow.status === "IN_PROGRESS" && ownerEmail) {
        items.push({
          dedupeKey: `offb:${caseId}:remind:${todayStr}:${ownerUserId ?? ownerEmail}`,
          module: "OFFBOARDING",
          eventType: "OFFBOARDING_MANUAL_REMIND",
          entityType: "OffboardingCase",
          entityId: caseId,
          expectedStatus: "IN_PROGRESS",
          recipientUserId: ownerUserId,
          recipientEmail: ownerEmail,
          recipientName: empName,
          subject: "Pengingat: lengkapi proses offboarding Anda",
          payload: {
            summaryText: `Mohon segera lengkapi serah terima pekerjaan, umpan balik, dan exit interview sebelum tanggal terakhir bekerja (${lastDateStr}).`,
            actionPath: "/resign-saya",
            actionLabel: "Buka di HRIS",
            moduleLabel: "Proses Offboarding",
          },
        });
      }
      break;
    }

    default:
      break;
  }

  if (items.length === 0) return 0;
  return enqueueEmailOutboxMany(tx, items);
}

async function getActiveUserIdsForRole(roleKey: string, excludeUserId?: string | null): Promise<string[]> {
  const rows = await prisma.userRole.findMany({
    where: {
      role: { key: roleKey },
      user: { isActive: true },
    },
    select: { userId: true },
  });
  const set = new Set<string>();
  for (const row of rows) {
    if (!excludeUserId || row.userId !== excludeUserId) {
      set.add(row.userId);
    }
  }
  return Array.from(set);
}

async function hasHrOffboardingManageAccess(userId: string): Promise<boolean> {
  const row = await prisma.userRole.findFirst({
    where: {
      userId,
      user: { isActive: true },
      role: {
        permissions: {
          some: {
            permission: { key: "hris.offboarding.manage:all" },
          },
        },
      },
    },
    select: { userId: true },
  });
  return Boolean(row);
}

async function resolveCaseLinkForRecipient(
  userId: string,
  caseId: string,
  hrQuerySuffix = "",
): Promise<string> {
  const isHrUser = await hasHrOffboardingManageAccess(userId);
  return isHrUser
    ? `/offboarding/${caseId}${hrQuerySuffix}`
    : `/persetujuan-offboarding/${caseId}`;
}

async function sendMany(
  userIds: Array<string | null | undefined>,
  payload: {
    title: string;
    message: string;
    type: "INFO" | "SUCCESS" | "WARNING" | "ACTION_REQUIRED";
    link: string;
  },
): Promise<void> {
  const uniqueIds = Array.from(new Set(userIds.filter((id): id is string => Boolean(id))));
  await Promise.all(
    uniqueIds.map((userId) =>
      createNotification({
        userId,
        title: payload.title,
        message: payload.message,
        type: payload.type,
        category: "OFFBOARDING",
        link: payload.link,
      }),
    ),
  );
}

/**
 * Mengirim notifikasi offboarding sesuai tabel bagian 12 spesifikasi v1.3.
 * Dilarang memuat alasan pengunduran diri, jawaban wawancara, atau kata sandi.
 */
export async function notifyOffboarding(
  event: OffboardingNotifyEvent,
  caseId: string,
  extra?: NotifyOffboardingExtra,
): Promise<void> {
  const caseRow = await prisma.offboardingCase.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      status: true,
      managerSkipped: true,
      requestedLastDate: true,
      employee: {
        select: { id: true, fullName: true, employeeNo: true, userId: true },
      },
      approverManager: {
        select: { id: true, userId: true },
      },
      finalApprover: {
        select: { id: true, userId: true },
      },
    },
  });

  if (!caseRow) return;

  const empName = caseRow.employee.fullName;
  const lastDateStr = caseRow.requestedLastDate.toISOString().slice(0, 10);
  const ownerUserId = caseRow.employee.userId;
  const managerUserId = caseRow.approverManager?.userId ?? null;
  const approverUserId = caseRow.finalApprover?.userId ?? null;

  switch (event) {
    case "SUBMITTED": {
      const hrIds = await getActiveUserIdsForRole("admin_hr", ownerUserId);
      if (!caseRow.managerSkipped && managerUserId) {
        await sendMany([managerUserId], {
          title: "Pengajuan Offboarding Bawahan",
          message: `${empName} mengajukan offboarding (tanggal terakhir ${lastDateStr}). Mohon tinjau di halaman Persetujuan Offboarding.`,
          type: "ACTION_REQUIRED",
          link: `/persetujuan-offboarding/${caseId}`,
        });
      }
      await sendMany(hrIds, {
        title: caseRow.managerSkipped
          ? "Pengajuan Offboarding Baru (Tanpa Atasan)"
          : "Pengajuan Offboarding Masuk",
        message: caseRow.managerSkipped
          ? `${empName} mengajukan offboarding (tanggal terakhir ${lastDateStr}) dan langsung menunggu peninjauan HR.`
          : `${empName} mengajukan offboarding (tanggal terakhir ${lastDateStr}). Saat ini menunggu konfirmasi atasan.`,
        type: caseRow.managerSkipped ? "ACTION_REQUIRED" : "INFO",
        link: `/offboarding/${caseId}`,
      });
      break;
    }

    case "MANAGER_CONFIRMED": {
      const hrIds = await getActiveUserIdsForRole("admin_hr", ownerUserId);
      await sendMany([ownerUserId], {
        title: "Pengajuan Dikonfirmasi Atasan",
        message: "Atasan langsung Anda telah mengonfirmasi pengajuan offboarding. Proses kini dilanjutkan ke HR.",
        type: "INFO",
        link: "/resign-saya",
      });
      await sendMany(hrIds, {
        title: "Offboarding Menunggu Tinjauan HR",
        message: `Atasan telah mengonfirmasi pengajuan offboarding ${empName}. Silakan tinjau dan mulai proses offboarding.`,
        type: "ACTION_REQUIRED",
        link: `/offboarding/${caseId}`,
      });
      break;
    }

    case "MANAGER_OBJECTED": {
      const hrIds = await getActiveUserIdsForRole("admin_hr", ownerUserId);
      await sendMany([ownerUserId], {
        title: "Pengajuan Diteruskan ke HR dengan Catatan Atasan",
        message: "Pengajuan offboarding Anda diteruskan ke HR beserta catatan dari atasan langsung.",
        type: "WARNING",
        link: "/resign-saya",
      });
      await sendMany(hrIds, {
        title: "Catatan Keberatan Atasan pada Offboarding",
        message: `Atasan mencatat keberatan pada pengajuan offboarding ${empName}. Kasus tetap berlanjut ke HR untuk ditinjau.`,
        type: "ACTION_REQUIRED",
        link: `/offboarding/${caseId}`,
      });
      break;
    }

    case "HR_APPROVED": {
      await sendMany([ownerUserId], {
        title: "Proses Offboarding Dimulai",
        message: "HR telah menerima pengajuan Anda. Silakan lengkapi serah terima pekerjaan, umpan balik, dan exit interview.",
        type: "ACTION_REQUIRED",
        link: "/resign-saya",
      });
      await sendMany([managerUserId], {
        title: "Offboarding Bawahan Sedang Diproses",
        message: `Proses offboarding ${empName} telah dimulai oleh HR. Mohon pantau dan verifikasi serah terima pekerjaan.`,
        type: "INFO",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      break;
    }

    case "DATE_CHANGED": {
      await sendMany([ownerUserId], {
        title: "Perubahan Tanggal Terakhir Bekerja",
        message: `HR memperbarui tanggal terakhir bekerja pada proses offboarding Anda menjadi ${lastDateStr}.`,
        type: "WARNING",
        link: "/resign-saya",
      });
      await sendMany([managerUserId], {
        title: "Perubahan Tanggal Offboarding Bawahan",
        message: `Tanggal terakhir bekerja ${empName} diperbarui oleh HR menjadi ${lastDateStr}.`,
        type: "INFO",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      break;
    }

    case "NOTICE_WAIVED": {
      await sendMany([managerUserId], {
        title: "Pengecualian Aturan 30 Hari oleh HR",
        message: `HR menerapkan pengecualian aturan pemberitahuan 30 hari pada kasus offboarding ${empName} (tanggal terakhir ${lastDateStr}).`,
        type: "WARNING",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      break;
    }

    case "HANDOVER_SUBMITTED": {
      await sendMany([managerUserId], {
        title: "Serah Terima Pekerjaan Siap Diverifikasi",
        message: `${empName} telah mengirim daftar serah terima pekerjaan untuk diverifikasi.`,
        type: "ACTION_REQUIRED",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      break;
    }

    case "HANDOVER_REVISION": {
      await sendMany([ownerUserId], {
        title: "Serah Terima Memerlukan Revisi",
        message: "Atasan meminta revisi pada baris serah terima pekerjaan Anda. Silakan periksa catatan dan perbarui.",
        type: "ACTION_REQUIRED",
        link: "/resign-saya",
      });
      break;
    }

    case "INTERVIEW_SCHEDULED": {
      await sendMany([ownerUserId], {
        title: "Jadwal Exit Interview Ditetapkan",
        message: "HR telah menjadwalkan sesi exit interview Anda. Silakan cek detail jadwal di halaman Resign Saya.",
        type: "INFO",
        link: "/resign-saya",
      });
      if (extra?.interviewerUserId) {
        const link = await resolveCaseLinkForRecipient(
          extra.interviewerUserId,
          caseId,
          "?tab=exit-interview",
        );
        await sendMany([extra.interviewerUserId], {
          title: "Penugasan Pewawancara Exit Interview",
          message: `Anda dijadwalkan sebagai pewawancara exit interview untuk ${empName}.`,
          type: "ACTION_REQUIRED",
          link,
        });
      }
      break;
    }

    case "IT_ITEMS_CREATED": {
      const itIds = await getActiveUserIdsForRole("admin_it", ownerUserId);
      const titles = extra?.itItemTitles ?? [];
      const preview = titles.slice(0, 4).join(", ");
      const suffix = titles.length > 4 ? ` (+${titles.length - 4} lainnya)` : "";
      await sendMany(itIds, {
        title: "Tugas IT Offboarding Baru",
        message: `${empName} (tanggal terakhir ${lastDateStr}) memiliki item akun/kredensial yang perlu dicabut/dialihkan: ${preview}${suffix}.`,
        type: "ACTION_REQUIRED",
        link: "/offboarding/tugas-it",
      });
      break;
    }

    case "IT_ITEMS_OVERDUE": {
      const [itIds, hrIds] = await Promise.all([
        getActiveUserIdsForRole("admin_it", ownerUserId),
        getActiveUserIdsForRole("admin_hr", ownerUserId),
      ]);
      await sendMany(itIds, {
        title: "Item IT Offboarding Belum Dikonfirmasi",
        message: `Tanggal terakhir bekerja ${empName} (${lastDateStr}) telah tiba, namun masih ada item akun/kredensial yang belum dikonfirmasi Admin IT.`,
        type: "ACTION_REQUIRED",
        link: "/offboarding/tugas-it",
      });
      await sendMany(hrIds, {
        title: "Item IT Offboarding Menunggu Konfirmasi",
        message: `Masih terdapat item fasilitas tanggung jawab IT yang belum selesai untuk ${empName} (tanggal terakhir ${lastDateStr}).`,
        type: "WARNING",
        link: `/offboarding/${caseId}?tab=fasilitas`,
      });
      break;
    }

    case "SUBMITTED_FOR_APPROVAL": {
      await sendMany([approverUserId], {
        title: "Permintaan Pengesahan Offboarding",
        message: `Proses offboarding ${empName} (tanggal terakhir ${lastDateStr}) telah siap dan menunggu pengesahan Anda.`,
        type: "ACTION_REQUIRED",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      break;
    }

    case "FINAL_APPROVED": {
      const hrIds = await getActiveUserIdsForRole("admin_hr", ownerUserId);
      await sendMany([ownerUserId], {
        title: "Offboarding Telah Disahkan",
        message: `Proses offboarding Anda telah disahkan. Akses akun akan dinonaktifkan setelah tanggal terakhir bekerja (${lastDateStr}).`,
        type: "SUCCESS",
        link: "/resign-saya",
      });
      await sendMany([managerUserId], {
        title: "Offboarding Bawahan Disahkan",
        message: `Proses offboarding ${empName} telah disahkan (tanggal terakhir ${lastDateStr}).`,
        type: "INFO",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      await sendMany(hrIds, {
        title: "Pengesahan Offboarding Disetujui",
        message: `Pengesah akhir telah menyetujui offboarding ${empName} (tanggal terakhir ${lastDateStr}).`,
        type: "SUCCESS",
        link: `/offboarding/${caseId}`,
      });
      break;
    }

    case "HR_DIRECT_APPROVED": {
      await sendMany([ownerUserId], {
        title: "Offboarding Disahkan oleh HR",
        message: `Proses offboarding Anda telah disahkan oleh HR (tanggal terakhir ${lastDateStr}).`,
        type: "SUCCESS",
        link: "/resign-saya",
      });
      await sendMany([managerUserId], {
        title: "Offboarding Bawahan Disahkan oleh HR",
        message: `Proses offboarding ${empName} telah disahkan langsung oleh HR (tanggal terakhir ${lastDateStr}).`,
        type: "INFO",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      if (extra?.notifyEmployeeId) {
        const target = await prisma.employee.findUnique({
          where: { id: extra.notifyEmployeeId },
          select: { userId: true },
        });
        if (target?.userId) {
          const link = await resolveCaseLinkForRecipient(target.userId, caseId);
          await sendMany([target.userId], {
            title: "Pemberitahuan Pengesahan Offboarding oleh HR",
            message: `HR mengesahkan langsung proses offboarding ${empName} dengan tanggal terakhir bekerja ${lastDateStr}.`,
            type: "INFO",
            link,
          });
        }
      }
      break;
    }

    case "FINAL_RETURNED": {
      const hrIds = await getActiveUserIdsForRole("admin_hr", ownerUserId);
      await sendMany(hrIds, {
        title: "Pengesahan Offboarding Dikembalikan",
        message: `Pengesah mengembalikan kasus offboarding ${empName} ke tahap Sedang Diproses. Mohon tinjau catatan pada detail kasus.`,
        type: "ACTION_REQUIRED",
        link: `/offboarding/${caseId}`,
      });
      break;
    }

    case "CANCELLED": {
      const hrIds = await getActiveUserIdsForRole("admin_hr", ownerUserId);
      await sendMany([ownerUserId], {
        title: "Proses Offboarding Dibatalkan",
        message: "Pengajuan offboarding Anda telah dibatalkan.",
        type: "INFO",
        link: "/resign-saya",
      });
      await sendMany([managerUserId], {
        title: "Offboarding Bawahan Dibatalkan",
        message: `Proses offboarding ${empName} telah dibatalkan.`,
        type: "INFO",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      await sendMany(hrIds, {
        title: "Kasus Offboarding Dibatalkan",
        message: `Kasus offboarding ${empName} telah dibatalkan.`,
        type: "INFO",
        link: `/offboarding/${caseId}`,
      });
      break;
    }

    case "CLOSED": {
      const hrIds = await getActiveUserIdsForRole("admin_hr", ownerUserId);
      await sendMany([managerUserId], {
        title: "Proses Offboarding Selesai",
        message: `Seluruh rangkaian offboarding ${empName} telah selesai dan ditutup.`,
        type: "SUCCESS",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      await sendMany(hrIds, {
        title: "Kasus Offboarding Ditutup",
        message: `Kasus offboarding ${empName} telah berstatus Selesai.`,
        type: "SUCCESS",
        link: `/offboarding/${caseId}`,
      });
      break;
    }

    case "NEEDS_ATTENTION": {
      const hrIds = await getActiveUserIdsForRole("admin_hr", ownerUserId);
      const detail = extra?.missingSummary ? ` Kekurangan: ${extra.missingSummary}.` : "";
      await sendMany(hrIds, {
        title: "Kasus Offboarding Perlu Tindakan",
        message: `Kasus offboarding ${empName} (tanggal terakhir ${lastDateStr}) memerlukan tindakan HR.${detail}`,
        type: "ACTION_REQUIRED",
        link: `/offboarding/${caseId}`,
      });
      await sendMany([managerUserId], {
        title: "Tindak Lanjut Offboarding Bawahan",
        message: `Tanggal terakhir bekerja ${empName} (${lastDateStr}) telah lewat namun masih ada kelengkapan offboarding yang belum selesai.`,
        type: "WARNING",
        link: `/persetujuan-offboarding/${caseId}`,
      });
      break;
    }

    case "REMIND": {
      if (caseRow.status === "PENDING_MANAGER" && managerUserId) {
        await sendMany([managerUserId], {
          title: "Pengingat Konfirmasi Offboarding",
          message: `Pengajuan offboarding ${empName} (tanggal terakhir ${lastDateStr}) masih menunggu konfirmasi Anda.`,
          type: "ACTION_REQUIRED",
          link: `/persetujuan-offboarding/${caseId}`,
        });
      } else if (caseRow.status === "PENDING_APPROVAL" && approverUserId) {
        await sendMany([approverUserId], {
          title: "Pengingat Pengesahan Offboarding",
          message: `Kasus offboarding ${empName} (tanggal terakhir ${lastDateStr}) masih menunggu pengesahan Anda.`,
          type: "ACTION_REQUIRED",
          link: `/persetujuan-offboarding/${caseId}`,
        });
      } else if (caseRow.status === "IN_PROGRESS") {
        await sendMany([ownerUserId], {
          title: "Pengingat Kelengkapan Offboarding",
          message: `Mohon lengkapi serah terima, umpan balik, dan exit interview sebelum tanggal terakhir bekerja (${lastDateStr}).`,
          type: "ACTION_REQUIRED",
          link: "/resign-saya",
        });
      }
      break;
    }
  }
}
