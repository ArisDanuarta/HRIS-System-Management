import { prisma } from "@pspk/db";
import { createNotification } from "../notification.service";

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
