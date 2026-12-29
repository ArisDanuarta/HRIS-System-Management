import { Prisma, writeAudit } from "@pspk/db";
import { ACTIVE_OFFBOARDING_STATUSES } from "./exit.service";

export const SUBORDINATE_ACTIVE_STATUSES = ["ACTIVE", "PROBATION", "ON_LEAVE"] as const;
export const NEW_MANAGER_ELIGIBLE_STATUSES = ["ACTIVE", "PROBATION"] as const;

const CLOSED_OFFBOARDING_STATUSES = new Set(["COMPLETED", "CANCELLED", "REJECTED"]);

export interface HierarchyEdge {
  id: string;
  managerId: string | null;
}

export interface ReassignSubordinatesActor {
  userId: string;
  userEmail: string;
  userName: string;
  ip?: string | null;
  userAgent?: string | null;
}

export interface ReassignSubordinatesTxParams {
  caseId: string;
  subordinateIds: string[];
  newManagerId: string;
  actor: ReassignSubordinatesActor;
}

export interface ReassignSubordinatesTxResult {
  oldManagerName: string;
  newManagerName: string;
  reassignedCount: number;
  reassignedNames: string[];
  performanceReviewsMoved: number;
  performanceReviewsKeptManagerReview: number;
  timesheetReviewsMoved: number;
  timesheetReviewsDeduplicated: number;
  timesheetReviewsSkippedNoPermission: number;
  offboardingCasesMoved: number;
  newManagerNeedsManagerRole: boolean;
  itNotifiedForRoleActivation: boolean;
}

/**
 * Menghitung himpunan ID pegawai yang tidak boleh dipilih sebagai atasan baru:
 * - Atasan lama (`oldManagerId`)
 * - Setiap bawahan yang sedang dipilih untuk dialihkan (`selectedSubordinateIds`)
 * - Seluruh keturunan (bawahan tingkat 2, 3, dst.) di bawah bawahan terpilih
 *
 * Bawahan langsung atasan lama yang TIDAK dicentang tidak diblokir (selama bukan keturunan
 * dari bawahan terpilih), sehingga HR dapat mengangkat salah satu bawahan senior menjadi
 * atasan pengganti bagi rekan-rekannya tanpa membentuk siklus pelaporan.
 */
export function computeBlockedManagerIds(params: {
  oldManagerId: string;
  selectedSubordinateIds: readonly string[];
  hierarchy: readonly HierarchyEdge[];
}): Set<string> {
  const blocked = new Set<string>([params.oldManagerId]);
  const childrenByManager = new Map<string, string[]>();

  for (const edge of params.hierarchy) {
    if (!edge.managerId) continue;
    const list = childrenByManager.get(edge.managerId);
    if (list) {
      list.push(edge.id);
    } else {
      childrenByManager.set(edge.managerId, [edge.id]);
    }
  }

  const queue: string[] = [];
  for (const subId of params.selectedSubordinateIds) {
    if (!blocked.has(subId)) {
      blocked.add(subId);
      queue.push(subId);
    }
  }

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const children = childrenByManager.get(currentId);
    if (!children) continue;
    for (const childId of children) {
      if (!blocked.has(childId)) {
        blocked.add(childId);
        queue.push(childId);
      }
    }
  }

  return blocked;
}

/**
 * Memeriksa apakah menetapkan `newManagerId` sebagai atasan dari seluruh `selectedSubordinateIds`
 * akan membentuk siklus pelaporan (langsung maupun multi-level), atau mengarah kembali ke atasan lama.
 * Menelusuri rantai atasan ke atas dari `newManagerId` dengan penjaga `visited` agar aman pada data korup.
 */
export function wouldCreateReportingCycle(params: {
  newManagerId: string;
  oldManagerId: string;
  selectedSubordinateIds: readonly string[];
  hierarchy: readonly HierarchyEdge[];
}): boolean {
  if (params.newManagerId === params.oldManagerId) {
    return true;
  }

  const selectedSet = new Set(params.selectedSubordinateIds);
  if (selectedSet.has(params.newManagerId)) {
    return true;
  }

  const parentByEmployee = new Map<string, string | null>();
  for (const edge of params.hierarchy) {
    parentByEmployee.set(edge.id, edge.managerId);
  }

  const visited = new Set<string>([params.newManagerId]);
  let cursor = parentByEmployee.get(params.newManagerId) ?? null;

  while (cursor) {
    if (selectedSet.has(cursor)) {
      return true;
    }
    if (visited.has(cursor)) {
      // Data hierarki lama sudah mengandung siklus di cabang lain; hentikan traversal agar tidak hang
      return false;
    }
    visited.add(cursor);
    cursor = parentByEmployee.get(cursor) ?? null;
  }

  return false;
}

export function evaluateManagerPermissions(user: {
  isActive: boolean;
  roles: Array<{
    role: {
      key: string;
      permissions: Array<{ permission: { key: string } }>;
    };
  }>;
} | null): { hasManagerAccess: boolean; canReviewTimesheet: boolean } {
  if (!user || !user.isActive) {
    return { hasManagerAccess: false, canReviewTimesheet: false };
  }

  const roleKeys = new Set(user.roles.map((ur) => ur.role.key));
  const permKeys = new Set(
    user.roles.flatMap((ur) => ur.role.permissions.map((rp) => rp.permission.key)),
  );

  const isSuperAdmin = roleKeys.has("super_admin");
  const hasManagerAccess =
    isSuperAdmin ||
    roleKeys.has("manager") ||
    roleKeys.has("admin_hr") ||
    permKeys.has("hris.leave.approve:team") ||
    permKeys.has("hris.leave.approve:all");

  const canReviewTimesheet = isSuperAdmin || permKeys.has("hris.timesheet.review:team");

  return { hasManagerAccess, canReviewTimesheet };
}

/**
 * Mengalihkan seluruh atau sebagian bawahan aktif milik pegawai offboarding ke satu atasan pengganti
 * dalam satu transaksi Prisma yang atomik, termasuk sinkronisasi evaluasi kinerja terbuka,
 * peninjauan timesheet tertunda (dengan penanganan duplikasi & izin), kasus offboarding aktif bawahan,
 * riwayat kasus, audit log, dan notifikasi in-app.
 */
export async function reassignSubordinatesInTx(
  tx: Prisma.TransactionClient,
  params: ReassignSubordinatesTxParams,
): Promise<ReassignSubordinatesTxResult> {
  const uniqueSubordinateIds = Array.from(new Set(params.subordinateIds));
  if (uniqueSubordinateIds.length === 0) {
    throw new Error("Pilih minimal satu bawahan yang akan dialihkan.");
  }

  // 1. Validasi kasus offboarding masih ada dan belum ditutup
  const caseRow = await tx.offboardingCase.findUnique({
    where: { id: params.caseId },
    select: {
      id: true,
      employeeId: true,
      status: true,
      employee: {
        select: {
          id: true,
          fullName: true,
          employeeNo: true,
        },
      },
    },
  });

  if (!caseRow) {
    throw new Error("Kasus offboarding tidak ditemukan.");
  }

  if (CLOSED_OFFBOARDING_STATUSES.has(caseRow.status)) {
    throw new Error("Kasus offboarding sudah ditutup sehingga pengalihan tidak dapat diproses di sini.");
  }

  const oldManagerId = caseRow.employeeId;
  const oldManagerName = caseRow.employee.fullName;

  if (params.newManagerId === oldManagerId) {
    throw new Error("Atasan baru tidak boleh sama dengan pegawai yang sedang offboarding.");
  }

  // 2. Validasi kandidat atasan baru (harus ACTIVE/PROBATION dan tidak sedang offboarding aktif)
  const newManager = await tx.employee.findUnique({
    where: { id: params.newManagerId },
    select: {
      id: true,
      fullName: true,
      employeeNo: true,
      status: true,
      deletedAt: true,
      userId: true,
      currentPosition: { select: { title: true } },
      user: {
        select: {
          isActive: true,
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

  if (
    !newManager ||
    newManager.deletedAt ||
    !(NEW_MANAGER_ELIGIBLE_STATUSES as readonly string[]).includes(newManager.status)
  ) {
    throw new Error(
      "Atasan baru harus merupakan pegawai aktif yang sedang bekerja (bukan cuti panjang atau nonaktif).",
    );
  }

  const newManagerActiveOffboarding = await tx.offboardingCase.findFirst({
    where: {
      employeeId: newManager.id,
      status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
    },
    select: { id: true },
  });

  if (newManagerActiveOffboarding) {
    throw new Error(
      `${newManager.fullName} sedang menjalani proses offboarding sehingga tidak dapat dipilih sebagai atasan baru.`,
    );
  }

  // 3. Validasi seluruh bawahan terpilih benar-benar bawahan langsung aktif dari atasan lama
  const subordinates = await tx.employee.findMany({
    where: {
      id: { in: uniqueSubordinateIds },
      managerId: oldManagerId,
      deletedAt: null,
      status: { in: [...SUBORDINATE_ACTIVE_STATUSES] },
    },
    select: {
      id: true,
      fullName: true,
      employeeNo: true,
      userId: true,
      user: { select: { isActive: true } },
    },
  });

  if (subordinates.length !== uniqueSubordinateIds.length) {
    throw new Error(
      "Sebagian bawahan yang dipilih sudah berubah status atau telah dialihkan oleh pengguna lain. Silakan muat ulang halaman.",
    );
  }

  // 4. Validasi anti-siklus secara rekursif pada seluruh hierarki pegawai aktif
  const hierarchy = await tx.employee.findMany({
    where: {
      deletedAt: null,
      status: { in: [...SUBORDINATE_ACTIVE_STATUSES] },
    },
    select: {
      id: true,
      managerId: true,
    },
  });

  if (
    wouldCreateReportingCycle({
      newManagerId: newManager.id,
      oldManagerId,
      selectedSubordinateIds: uniqueSubordinateIds,
      hierarchy,
    })
  ) {
    throw new Error(
      "Pilihan atasan baru tidak valid karena akan membentuk rantai pelaporan melingkar (berputar).",
    );
  }

  // 5. Evaluasi hak akses peran atasan baru
  const { hasManagerAccess, canReviewTimesheet } = evaluateManagerPermissions(newManager.user);
  const newManagerNeedsManagerRole = !hasManagerAccess;

  // 6a. Pindahkan Employee.managerId secara atomik (dengan guard count)
  const employeeUpdate = await tx.employee.updateMany({
    where: {
      id: { in: uniqueSubordinateIds },
      managerId: oldManagerId,
    },
    data: {
      managerId: newManager.id,
    },
  });

  if (employeeUpdate.count !== uniqueSubordinateIds.length) {
    throw new Error(
      "Data atasan pegawai berubah saat penyimpanan berlangsung. Silakan muat ulang halaman dan coba lagi.",
    );
  }

  // 6b. Alihkan PerformanceReview terbuka (DRAFT & SELF_REVIEW pada periode OPEN)
  const [perfMovedResult, perfKeptManagerReview] = await Promise.all([
    tx.performanceReview.updateMany({
      where: {
        employeeId: { in: uniqueSubordinateIds },
        reviewerId: oldManagerId,
        status: { in: ["DRAFT", "SELF_REVIEW"] },
        period: { status: "OPEN" },
      },
      data: {
        reviewerId: newManager.id,
      },
    }),
    tx.performanceReview.count({
      where: {
        employeeId: { in: uniqueSubordinateIds },
        reviewerId: oldManagerId,
        status: "MANAGER_REVIEW",
        period: { status: "OPEN" },
      },
    }),
  ]);
  const performanceReviewsMoved = perfMovedResult.count;

  // 6c. Alihkan TimesheetReviewer tertunda milik bawahan terpilih (dengan cek izin & anti-duplikat)
  const pendingTimesheetRows = await tx.timesheetReviewer.findMany({
    where: {
      reviewerId: oldManagerId,
      status: { in: ["PENDING", "IN_REVIEW"] },
      submission: {
        employeeId: { in: uniqueSubordinateIds },
        status: { in: ["PENDING", "IN_REVIEW"] },
      },
    },
    select: {
      id: true,
      submissionId: true,
      reviewerId: true,
      status: true,
      submission: {
        select: {
          id: true,
          employeeId: true,
          status: true,
        },
      },
    },
  });

  let timesheetReviewsMoved = 0;
  let timesheetReviewsDeduplicated = 0;
  let timesheetReviewsSkippedNoPermission = 0;

  if (pendingTimesheetRows.length > 0) {
    if (!canReviewTimesheet) {
      timesheetReviewsSkippedNoPermission = pendingTimesheetRows.length;
    } else {
      const affectedSubmissionIds = Array.from(
        new Set(pendingTimesheetRows.map((row) => row.submissionId)),
      );
      const allReviewersOnAffected = await tx.timesheetReviewer.findMany({
        where: { submissionId: { in: affectedSubmissionIds } },
        select: {
          id: true,
          submissionId: true,
          reviewerId: true,
          status: true,
        },
      });

      const reviewersBySubmission = new Map<
        string,
        Array<{ id: string; submissionId: string; reviewerId: string; status: string }>
      >();
      for (const rev of allReviewersOnAffected) {
        const list = reviewersBySubmission.get(rev.submissionId);
        if (list) list.push(rev);
        else reviewersBySubmission.set(rev.submissionId, [rev]);
      }

      const now = new Date();
      for (const row of pendingTimesheetRows) {
        if (row.submission.employeeId === newManager.id) {
          continue;
        }
        const siblingReviewers = reviewersBySubmission.get(row.submissionId) ?? [];
        const alreadyHasNewManager = siblingReviewers.some(
          (r) => r.reviewerId === newManager.id && r.id !== row.id,
        );

        if (alreadyHasNewManager) {
          // Hindari pelanggaran unique constraint @@unique([submissionId, reviewerId])
          await tx.timesheetReviewer.delete({
            where: { id: row.id },
          });
          timesheetReviewsDeduplicated += 1;

          const remaining = siblingReviewers.filter((r) => r.id !== row.id);
          if (remaining.length > 0 && remaining.every((r) => r.status === "APPROVED")) {
            await tx.timesheetSubmission.update({
              where: { id: row.submissionId },
              data: {
                status: "APPROVED",
                approvedAt: now,
              },
            });
            await tx.timesheetReviewEvent.create({
              data: {
                submissionId: row.submissionId,
                actorId: params.actor.userId,
                action: "HR_ADJUSTED",
                notes: `Penilai ${oldManagerName} dilepas saat pengalihan bawahan; pengajuan otomatis disetujui karena seluruh penilai tersisa telah menyetujui.`,
              },
            });
          }
        } else {
          await tx.timesheetReviewer.update({
            where: { id: row.id },
            data: {
              reviewerId: newManager.id,
              status: "PENDING",
              actionAt: null,
            },
          });
          timesheetReviewsMoved += 1;
        }
      }
    }
  }

  // 6d. Alihkan OffboardingCase aktif milik bawahan yang approverManagerId-nya adalah atasan lama
  const activeSubordinateCases = await tx.offboardingCase.findMany({
    where: {
      employeeId: { in: uniqueSubordinateIds },
      approverManagerId: oldManagerId,
      status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
    },
    select: {
      id: true,
      employeeId: true,
      status: true,
    },
  });

  let offboardingCasesMoved = 0;
  if (activeSubordinateCases.length > 0) {
    const caseIdsToMove = activeSubordinateCases
      .filter((c) => c.employeeId !== newManager.id)
      .map((c) => c.id);

    if (caseIdsToMove.length > 0) {
      const movedCases = await tx.offboardingCase.updateMany({
        where: {
          id: { in: caseIdsToMove },
          approverManagerId: oldManagerId,
        },
        data: {
          approverManagerId: newManager.id,
        },
      });
      offboardingCasesMoved = movedCases.count;

      await tx.offboardingEvent.createMany({
        data: activeSubordinateCases
          .filter((c) => caseIdsToMove.includes(c.id))
          .map((c) => ({
            caseId: c.id,
            actorId: params.actor.userId,
            action: "REASSIGN_SUBORDINATES",
            fromStatus: c.status,
            toStatus: c.status,
            note: `Atasan peninjau dialihkan dari ${oldManagerName} ke ${newManager.fullName} oleh HR.`,
          })),
      });
    }
  }

  // 7. Catat event pada kasus offboarding utama & Audit Log
  const reassignedNames = subordinates.map((s) => s.fullName);
  const summaryParts = [
    `${subordinates.length} pegawai dialihkan dari ${oldManagerName} ke ${newManager.fullName}`,
  ];
  if (performanceReviewsMoved > 0) {
    summaryParts.push(`${performanceReviewsMoved} evaluasi kinerja terbuka ikut dialihkan`);
  }
  if (timesheetReviewsMoved + timesheetReviewsDeduplicated > 0) {
    summaryParts.push(
      `${timesheetReviewsMoved + timesheetReviewsDeduplicated} peninjauan timesheet diselaraskan`,
    );
  }
  if (offboardingCasesMoved > 0) {
    summaryParts.push(`${offboardingCasesMoved} kasus offboarding bawahan ikut dialihkan`);
  }
  if (newManagerNeedsManagerRole) {
    summaryParts.push("menunggu aktivasi peran Manajer oleh Admin IT");
  }

  await tx.offboardingEvent.create({
    data: {
      caseId: caseRow.id,
      actorId: params.actor.userId,
      action: "REASSIGN_SUBORDINATES",
      fromStatus: caseRow.status,
      toStatus: caseRow.status,
      note: `${summaryParts.join("; ")}.`,
    },
  });

  await writeAudit(
    {
      actorUserId: params.actor.userId,
      actorEmail: params.actor.userEmail,
      app: "hris",
      action: "REASSIGN_SUBORDINATES",
      entityType: "OffboardingCase",
      entityId: caseRow.id,
      before: {
        oldManagerId,
        oldManagerName,
        subordinateIds: uniqueSubordinateIds,
      },
      after: {
        newManagerId: newManager.id,
        newManagerName: newManager.fullName,
        reassignedCount: subordinates.length,
        reassignedEmployeeIds: uniqueSubordinateIds,
        performanceReviewsMoved,
        performanceReviewsKeptManagerReview: perfKeptManagerReview,
        timesheetReviewsMoved,
        timesheetReviewsDeduplicated,
        timesheetReviewsSkippedNoPermission,
        offboardingCasesMoved,
        newManagerNeedsManagerRole,
      },
      ip: params.actor.ip ?? null,
      userAgent: params.actor.userAgent ?? null,
    },
    tx,
  );

  // 8. Kirim notifikasi in-app (per bawahan, 1 ringkasan untuk atasan baru, & pengingat ke Admin IT bila perlu)
  const notificationsToCreate: Array<{
    userId: string;
    title: string;
    message: string;
    type: string;
    category: string;
    link: string;
    isRead: boolean;
  }> = [];

  const newManagerDisplay = newManager.currentPosition?.title
    ? `${newManager.fullName} (${newManager.currentPosition.title})`
    : newManager.fullName;

  for (const sub of subordinates) {
    if (sub.userId && sub.user?.isActive) {
      notificationsToCreate.push({
        userId: sub.userId,
        title: "Pembaruan Atasan Langsung",
        message: `Atasan langsung Anda dialihkan dari ${oldManagerName} ke ${newManagerDisplay}. Seluruh koordinasi tim, persetujuan cuti, dan evaluasi kinerja kini terhubung ke atasan baru.`,
        type: "INFO",
        category: "EMPLOYEE",
        link: "/profil",
        isRead: false,
      });
    }
  }

  if (newManager.userId && newManager.user?.isActive) {
    const previewNames =
      reassignedNames.length <= 3
        ? reassignedNames.join(", ")
        : `${reassignedNames.slice(0, 3).join(", ")} dan ${reassignedNames.length - 3} pegawai lainnya`;
    notificationsToCreate.push({
      userId: newManager.userId,
      title: "Penetapan Anggota Tim Baru",
      message: `${subordinates.length} pegawai (${previewNames}) dialihkan dari ${oldManagerName} ke bawah supervisi Anda.`,
      type: "INFO",
      category: "EMPLOYEE",
      link: "/karyawan",
      isRead: false,
    });
  }

  let itNotifiedForRoleActivation = false;
  if (newManagerNeedsManagerRole) {
    const adminItUsers = await tx.userRole.findMany({
      where: {
        role: { key: "admin_it" },
        user: { isActive: true },
      },
      select: { userId: true },
    });
    const adminItUserIds = Array.from(new Set(adminItUsers.map((r) => r.userId)));

    if (adminItUserIds.length > 0) {
      const accountDetail =
        newManager.userId && newManager.user?.isActive
          ? "belum memiliki peran Manajer"
          : "belum memiliki akun login aktif dengan peran Manajer";
      for (const itUserId of adminItUserIds) {
        notificationsToCreate.push({
          userId: itUserId,
          title: "Aktivasi Peran Manajer Diperlukan",
          message: `HR mengalihkan ${subordinates.length} bawahan dari ${oldManagerName} kepada ${newManager.fullName} (${newManager.employeeNo}), namun pegawai tersebut ${accountDetail}. Harap aktifkan peran Manajer agar persetujuan cuti, timesheet, dan kinerja tim dapat diproses.`,
          type: "ACTION_REQUIRED",
          category: "SYSTEM",
          link: `/karyawan/${newManager.id}`,
          isRead: false,
        });
      }
      itNotifiedForRoleActivation = true;
    }
  }

  if (notificationsToCreate.length > 0) {
    await tx.notification.createMany({
      data: notificationsToCreate,
    });
  }

  return {
    oldManagerName,
    newManagerName: newManager.fullName,
    reassignedCount: subordinates.length,
    reassignedNames,
    performanceReviewsMoved,
    performanceReviewsKeptManagerReview: perfKeptManagerReview,
    timesheetReviewsMoved,
    timesheetReviewsDeduplicated,
    timesheetReviewsSkippedNoPermission,
    offboardingCasesMoved,
    newManagerNeedsManagerRole,
    itNotifiedForRoleActivation,
  };
}
