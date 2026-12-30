import {
  prisma,
  writeAudit,
  getTodayDateStringInTimeZone,
  diffCalendarDays,
  type OffboardingType,
} from "@pspk/db";
import { ACTIVE_OFFBOARDING_STATUSES, applyEmployeeExit } from "./exit.service";
import { HRIS_ACCOUNT_REF_ID } from "./checklist";
import { getOffboardingReadiness } from "./readiness";
import { enqueueOffboardingEmailsInTx, notifyOffboarding } from "./notify";
import { createNotification } from "../notification.service";

const DEFAULT_TIMEZONE = "Asia/Jakarta";
const CONTRACT_REMINDER_DAYS = new Set([60, 30, 7]);

export interface OffboardingDailyJobResult {
  todayStr: string;
  accessRevoked: string[];
  closed: string[];
  flagged: string[];
  contractReminders: number;
  itOverdueNotified: string[];
  pendingApprovalOverdueNotified: string[];
  errors: Array<{ caseId?: string; message: string }>;
}

function resolveExitMapping(type: OffboardingType): {
  status: "RESIGNED" | "TERMINATED";
  contractOutcome: "TERMINATED" | "EXPIRED";
  reasonLabel: string;
} {
  if (type === "CONTRACT_END") {
    return { status: "TERMINATED", contractOutcome: "EXPIRED", reasonLabel: "Kontrak Berakhir" };
  }
  if (type === "RETIREMENT") {
    return { status: "TERMINATED", contractOutcome: "TERMINATED", reasonLabel: "Pensiun" };
  }
  return { status: "RESIGNED", contractOutcome: "TERMINATED", reasonLabel: "Mengundurkan Diri" };
}

function isSameJakartaDay(date: Date | null | undefined, todayStr: string, tz: string): boolean {
  if (!date) return false;
  return getTodayDateStringInTimeZone(tz, date) === todayStr;
}

async function getActiveHrUserIds(excludeUserId?: string | null): Promise<string[]> {
  const rows = await prisma.userRole.findMany({
    where: {
      role: { key: "admin_hr" },
      user: { isActive: true },
    },
    select: { userId: true },
  });
  const set = new Set<string>();
  for (const r of rows) {
    if (!excludeUserId || r.userId !== excludeUserId) {
      set.add(r.userId);
    }
  }
  return Array.from(set);
}

/**
 * Menjalankan cron harian offboarding & pengingat kontrak:
 * 1. Pencabutan akses otomatis untuk kasus IN_PROGRESS / PENDING_APPROVAL / APPROVED
 *    yang tanggal terakhir bekerjanya sudah lewat (`requestedLastDate < hari ini`), terpisah
 *    dari penutupan kasus dan idempoten via `exitAppliedAt`.
 * 2. Penutupan otomatis kasus APPROVED yang sudah dicabut aksesnya & seluruh syarat siap,
 *    atau penandaan perlu tindakan (notifikasi maksimal sekali/hari) bila belum lengkap.
 * 3. Peringatan mendesak HR untuk kasus PENDING_MANAGER / PENDING_HR yang tanggalnya lewat (tanpa mencabut akses).
 * 4. Peringatan Admin IT & HR untuk item IT yang masih PENDING pada/setelah tanggal terakhir.
 * 5. Pengingat kontrak berakhir H-60, H-30, dan H-7 ke HR (dihentikan bila sudah ada kasus CONTRACT_END aktif).
 */
export async function runOffboardingDailyJob(
  now: Date = new Date(),
): Promise<OffboardingDailyJobResult> {
  const tz = process.env.APP_TIMEZONE?.trim() || DEFAULT_TIMEZONE;
  const todayStr = getTodayDateStringInTimeZone(tz, now);
  const todayUtcMidnight = new Date(`${todayStr}T00:00:00.000Z`);
  // Batas awal hari ini dalam WIB (+07:00) untuk deduplikasi notifikasi harian
  const todayNotifStart = new Date(`${todayStr}T00:00:00+07:00`);

  const result: OffboardingDailyJobResult = {
    todayStr,
    accessRevoked: [],
    closed: [],
    flagged: [],
    contractReminders: 0,
    itOverdueNotified: [],
    pendingApprovalOverdueNotified: [],
    errors: [],
  };

  // ============================================================================
  // TAHAP 1: Pencabutan Akses Otomatis (terpisah dari penutupan kasus)
  // ============================================================================
  const toRevoke = await prisma.offboardingCase.findMany({
    where: {
      status: { in: ["IN_PROGRESS", "PENDING_APPROVAL", "APPROVED"] },
      exitAppliedAt: null,
      requestedLastDate: { lt: todayUtcMidnight },
    },
    select: {
      id: true,
      employeeId: true,
      type: true,
      status: true,
      requestedLastDate: true,
    },
  });

  for (const c of toRevoke) {
    try {
      const mapping = resolveExitMapping(c.type);
      const revoked = await prisma.$transaction(async (tx) => {
        const claimed = await tx.offboardingCase.updateMany({
          where: {
            id: c.id,
            exitAppliedAt: null,
            status: { in: ["IN_PROGRESS", "PENDING_APPROVAL", "APPROVED"] },
          },
          data: { exitAppliedAt: now },
        });
        if (claimed.count !== 1) {
          return false;
        }

        await applyEmployeeExit(tx, {
          employeeId: c.employeeId,
          status: mapping.status,
          lastWorkingDate: c.requestedLastDate,
          contractOutcome: mapping.contractOutcome,
          actor: "SYSTEM",
          caseId: c.id,
          reasonLabel: mapping.reasonLabel,
        });

        await tx.clearanceItem.updateMany({
          where: {
            caseId: c.id,
            refId: HRIS_ACCOUNT_REF_ID,
            status: "PENDING",
          },
          data: {
            status: "DONE",
            doneAt: now,
            note: "Akses login dicabut otomatis oleh sistem.",
          },
        });

        await tx.offboardingEvent.create({
          data: {
            caseId: c.id,
            actorId: "SYSTEM",
            action: "ACCESS_REVOKED",
            fromStatus: c.status,
            toStatus: c.status,
            note: "Akses login dan sesi dicabut otomatis oleh sistem setelah tanggal terakhir bekerja.",
          },
        });

        return true;
      });

      if (revoked) {
        result.accessRevoked.push(c.id);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Kesalahan tidak diketahui";
      console.error(`[offboarding-daily] Gagal mencabut akses kasus ${c.id}:`, msg);
      result.errors.push({ caseId: c.id, message: msg });
    }
  }

  // ============================================================================
  // TAHAP 2: Penutupan Kasus (APPROVED + exitAppliedAt) atau Flag Perlu Tindakan
  // ============================================================================
  const appliedCases = await prisma.offboardingCase.findMany({
    where: {
      status: { in: ["IN_PROGRESS", "PENDING_APPROVAL", "APPROVED"] },
      exitAppliedAt: { not: null },
    },
    select: {
      id: true,
      status: true,
      exitAppliedAt: true,
      attentionNotifiedAt: true,
    },
  });

  for (const c of appliedCases) {
    try {
      if (c.status === "APPROVED") {
        const readiness = await getOffboardingReadiness(c.id);

        if (readiness.ready) {
          const closedNow = await prisma.$transaction(async (tx) => {
            const updated = await tx.offboardingCase.updateMany({
              where: {
                id: c.id,
                status: "APPROVED",
                exitAppliedAt: { not: null },
              },
              data: {
                status: "COMPLETED",
                completedAt: now,
                completedById: null,
              },
            });
            if (updated.count !== 1) {
              return false;
            }

            await tx.offboardingEvent.create({
              data: {
                caseId: c.id,
                actorId: "SYSTEM",
                action: "CLOSED",
                fromStatus: "APPROVED",
                toStatus: "COMPLETED",
                note: "Kasus offboarding ditutup otomatis oleh sistem setelah seluruh kelengkapan terpenuhi.",
              },
            });

            await writeAudit(
              {
                actorUserId: null,
                actorEmail: "system@pspk.id",
                app: "hris",
                action: "UPDATE",
                entityType: "OffboardingCase",
                entityId: c.id,
                before: { status: "APPROVED" },
                after: { status: "COMPLETED", executedBy: "Sistem" },
              },
              tx,
            );

            return true;
          });

          if (closedNow) {
            result.closed.push(c.id);
            await notifyOffboarding("CLOSED", c.id);
          }
          continue;
        }

        // APPROVED tetapi belum siap -> notifikasi sekali per hari
        if (!isSameJakartaDay(c.attentionNotifiedAt, todayStr, tz)) {
          await prisma.offboardingCase.updateMany({
            where: { id: c.id },
            data: { attentionNotifiedAt: now },
          });
          const missingSummary = readiness.blocking.map((b) => b.label).join("; ");
          await notifyOffboarding("NEEDS_ATTENTION", c.id, { missingSummary });
          result.flagged.push(c.id);
        }
      } else {
        // IN_PROGRESS atau PENDING_APPROVAL yang aksesnya sudah dicabut -> perlu tindakan HR/atasan
        if (!isSameJakartaDay(c.attentionNotifiedAt, todayStr, tz)) {
          await prisma.offboardingCase.updateMany({
            where: { id: c.id },
            data: { attentionNotifiedAt: now },
          });
          await notifyOffboarding("NEEDS_ATTENTION", c.id, {
            missingSummary: "Akses karyawan telah dicabut, namun kasus belum selesai dan disahkan",
          });
          result.flagged.push(c.id);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Kesalahan tidak diketahui";
      console.error(`[offboarding-daily] Gagal memproses penutupan/tindak lanjut kasus ${c.id}:`, msg);
      result.errors.push({ caseId: c.id, message: msg });
    }
  }

  // ============================================================================
  // TAHAP 3: Kasus PENDING_MANAGER / PENDING_HR yang Tanggalnya Lewat (tanpa cabut akses)
  // ============================================================================
  const overduePending = await prisma.offboardingCase.findMany({
    where: {
      status: { in: ["PENDING_MANAGER", "PENDING_HR"] },
      requestedLastDate: { lt: todayUtcMidnight },
    },
    select: {
      id: true,
      status: true,
      requestedLastDate: true,
      attentionNotifiedAt: true,
      employee: {
        select: { id: true, fullName: true, userId: true },
      },
    },
  });

  for (const c of overduePending) {
    try {
      if (isSameJakartaDay(c.attentionNotifiedAt, todayStr, tz)) {
        continue;
      }

      const hrUserIds = await getActiveHrUserIds(c.employee.userId);
      const lastDateStr = c.requestedLastDate.toISOString().slice(0, 10);
      const stageLabel =
        c.status === "PENDING_MANAGER" ? "menunggu konfirmasi atasan" : "menunggu peninjauan HR";

      await Promise.all(
        hrUserIds.map((userId) =>
          createNotification({
            userId,
            title: "Mendesak: Pengajuan Offboarding Melewati Tanggal Terakhir",
            message: `Pengajuan offboarding ${c.employee.fullName} (tanggal terakhir ${lastDateStr}) masih ${stageLabel}. Akses belum dicabut otomatis; mohon segera ditindaklanjuti.`,
            type: "ACTION_REQUIRED",
            category: "OFFBOARDING",
            link: `/offboarding/${c.id}`,
          }),
        ),
      );

      await prisma.offboardingCase.updateMany({
        where: { id: c.id },
        data: { attentionNotifiedAt: now },
      });

      result.pendingApprovalOverdueNotified.push(c.id);
      result.flagged.push(c.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Kesalahan tidak diketahui";
      console.error(`[offboarding-daily] Gagal mengirim peringatan kasus tertunda ${c.id}:`, msg);
      result.errors.push({ caseId: c.id, message: msg });
    }
  }

  // ============================================================================
  // TAHAP 4: Item IT Belum Dikonfirmasi pada atau setelah Tanggal Terakhir
  // ============================================================================
  const casesWithPendingIt = await prisma.offboardingCase.findMany({
    where: {
      status: { in: ["IN_PROGRESS", "PENDING_APPROVAL", "APPROVED"] },
      requestedLastDate: { lte: todayUtcMidnight },
      clearanceItems: {
        some: {
          responsible: "IT",
          status: "PENDING",
        },
      },
    },
    select: {
      id: true,
      employeeId: true,
    },
  });

  for (const c of casesWithPendingIt) {
    try {
      const alreadySent = await prisma.notification.findFirst({
        where: {
          category: "OFFBOARDING",
          link: `/offboarding/${c.id}?tab=fasilitas`,
          title: "Item IT Offboarding Menunggu Konfirmasi",
          createdAt: { gte: todayNotifStart },
        },
        select: { id: true },
      });

      if (alreadySent) {
        continue;
      }

      await notifyOffboarding("IT_ITEMS_OVERDUE", c.id);
      await enqueueOffboardingEmailsInTx(prisma, "IT_ITEMS_OVERDUE", c.id, { todayStr });
      result.itOverdueNotified.push(c.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Kesalahan tidak diketahui";
      console.error(`[offboarding-daily] Gagal mengirim peringatan item IT kasus ${c.id}:`, msg);
      result.errors.push({ caseId: c.id, message: msg });
    }
  }

  // ============================================================================
  // TAHAP 5: Pengingat Kontrak Berakhir H-60, H-30, dan H-7
  // ============================================================================
  try {
    const activeContracts = await prisma.employmentContract.findMany({
      where: {
        status: "ACTIVE",
        endDate: { not: null },
        employee: {
          status: "ACTIVE",
          deletedAt: null,
        },
      },
      select: {
        id: true,
        employeeId: true,
        endDate: true,
        employee: {
          select: {
            id: true,
            fullName: true,
            employeeNo: true,
            userId: true,
          },
        },
      },
    });

    const matchingContracts = activeContracts.filter((ctr) => {
      if (!ctr.endDate) return false;
      const endStr = ctr.endDate.toISOString().slice(0, 10);
      const daysLeft = diffCalendarDays(todayStr, endStr);
      return CONTRACT_REMINDER_DAYS.has(daysLeft);
    });

    if (matchingContracts.length > 0) {
      const candidateEmpIds = Array.from(new Set(matchingContracts.map((c) => c.employeeId)));
      const activeContractEndCases = await prisma.offboardingCase.findMany({
        where: {
          employeeId: { in: candidateEmpIds },
          type: "CONTRACT_END",
          status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
        },
        select: { employeeId: true },
      });
      const empWithActiveContractEnd = new Set(activeContractEndCases.map((c) => c.employeeId));

      const hrIdsAll = await getActiveHrUserIds();
      const sentToday =
        hrIdsAll.length > 0
          ? await prisma.notification.findMany({
              where: {
                userId: { in: hrIdsAll },
                category: "OFFBOARDING",
                createdAt: { gte: todayNotifStart },
                title: { startsWith: "Pengingat Kontrak Berakhir" },
              },
              select: { userId: true, link: true, title: true },
            })
          : [];

      const sentKeys = new Set(sentToday.map((n) => `${n.userId}|${n.title}|${n.link ?? ""}`));

      for (const ctr of matchingContracts) {
        if (!ctr.endDate || empWithActiveContractEnd.has(ctr.employeeId)) {
          continue;
        }

        const endStr = ctr.endDate.toISOString().slice(0, 10);
        const daysLeft = diffCalendarDays(todayStr, endStr);
        const title = `Pengingat Kontrak Berakhir (H-${daysLeft})`;
        const link = `/employees/${ctr.employeeId}`;
        const recipients = hrIdsAll.filter((uid) => uid !== ctr.employee.userId);

        let sentForContract = false;
        for (const hrUserId of recipients) {
          const dedupeKey = `${hrUserId}|${title}|${link}`;
          if (sentKeys.has(dedupeKey)) {
            continue;
          }

          await createNotification({
            userId: hrUserId,
            title,
            message: `Kontrak ${ctr.employee.fullName} (${ctr.employee.employeeNo}) berakhir pada ${endStr} (${daysLeft} hari lagi). Silakan pilih Perpanjang kontrak pada profil pegawai atau Mulai Offboarding di menu Offboarding.`,
            type: daysLeft <= 7 ? "ACTION_REQUIRED" : "WARNING",
            category: "OFFBOARDING",
            link,
          });
          sentKeys.add(dedupeKey);
          sentForContract = true;
        }

        if (sentForContract) {
          result.contractReminders += 1;
        }
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Kesalahan tidak diketahui";
    console.error("[offboarding-daily] Gagal memproses pengingat kontrak:", msg);
    result.errors.push({ message: msg });
  }

  return result;
}
