import { prisma, type Prisma, type PrismaClient } from "@pspk/db";
import { getOffboardingImpact, type ReadinessItem } from "./impact";

export type { ReadinessItem };

export interface OffboardingReadiness {
  blocking: ReadinessItem[];
  warnings: ReadinessItem[];
  ready: boolean;
}

type DbClient = PrismaClient | Prisma.TransactionClient;

/**
 * Memeriksa 4 syarat siap offboarding (serah terima, fasilitas, umpan balik, exit interview)
 * beserta peringatan dampak lintas modul.
 * Setiap syarat dianggap terpenuhi bila selesai atau dilewati HR dengan alasan non-kosong.
 */
export async function getOffboardingReadiness(
  caseId: string,
  db: DbClient = prisma,
): Promise<OffboardingReadiness> {
  const caseRow = await db.offboardingCase.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      feedbackLearning: true,
      feedbackImprovement: true,
      feedbackSkippedReason: true,
      interviewSkippedReason: true,
      handoverSkippedReason: true,
      handoverItems: {
        select: { status: true },
      },
      clearanceItems: {
        select: { status: true, title: true },
      },
      exitInterview: {
        select: {
          submittedAt: true,
          completedAt: true,
        },
      },
    },
  });

  if (!caseRow) {
    throw new Error("Kasus offboarding tidak ditemukan.");
  }

  const blocking: ReadinessItem[] = [];

  // 1. Serah terima: minimal 1 baris & semua VERIFIED, atau dilewati HR dengan alasan
  const handoverSkipped = Boolean(caseRow.handoverSkippedReason?.trim());
  if (!handoverSkipped) {
    const totalHandover = caseRow.handoverItems.length;
    const unverifiedCount = caseRow.handoverItems.filter((i) => i.status !== "VERIFIED").length;
    if (totalHandover === 0) {
      blocking.push({
        key: "handover",
        label:
          "Serah terima pekerjaan belum memiliki baris (atau belum ditandai tidak ada serah terima oleh HR).",
        href: `/offboarding/${caseId}?tab=serah-terima`,
      });
    } else if (unverifiedCount > 0) {
      blocking.push({
        key: "handover",
        label: `Masih ada ${unverifiedCount} dari ${totalHandover} baris serah terima yang belum terverifikasi.`,
        href: `/offboarding/${caseId}?tab=serah-terima`,
      });
    }
  }

  // 2. Fasilitas: semua item DONE atau NOT_APPLICABLE
  const pendingClearanceCount = caseRow.clearanceItems.filter(
    (i) => i.status !== "DONE" && i.status !== "NOT_APPLICABLE",
  ).length;
  if (pendingClearanceCount > 0) {
    blocking.push({
      key: "clearance",
      label: `Masih ada ${pendingClearanceCount} item fasilitas yang belum diselesaikan.`,
      href: `/offboarding/${caseId}?tab=fasilitas`,
    });
  }

  // 3. Umpan balik: kedua jawaban terisi atau dilewati HR dengan alasan
  const feedbackSkipped = Boolean(caseRow.feedbackSkippedReason?.trim());
  const feedbackFilled =
    Boolean(caseRow.feedbackLearning?.trim()) && Boolean(caseRow.feedbackImprovement?.trim());
  if (!feedbackSkipped && !feedbackFilled) {
    blocking.push({
      key: "feedback",
      label: "Umpan balik karyawan belum diisi (atau belum dilewati dengan alasan oleh HR).",
      href: `/offboarding/${caseId}?tab=ringkasan`,
    });
  }

  // 4. Exit interview: dikirim karyawan DAN diselesaikan HR, atau dilewati HR dengan alasan
  const interviewSkipped = Boolean(caseRow.interviewSkippedReason?.trim());
  const interviewDone =
    Boolean(caseRow.exitInterview?.submittedAt) && Boolean(caseRow.exitInterview?.completedAt);
  if (!interviewSkipped && !interviewDone) {
    blocking.push({
      key: "interview",
      label:
        "Exit interview belum dikirim karyawan dan diselesaikan HR (atau belum dilewati dengan alasan oleh HR).",
      href: `/offboarding/${caseId}?tab=exit-interview`,
    });
  }

  const warnings = await getOffboardingImpact(caseId, db);

  return {
    blocking,
    warnings,
    ready: blocking.length === 0,
  };
}
