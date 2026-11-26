"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getSession, getAuthContext } from "@pspk/auth";
import { assertCan, AuthContext } from "@pspk/rbac";
import { CandidateAvailability } from "@pspk/db";
import { extractClientIp } from "@pspk/shared";
import {
  CANDIDATE_DOC_CATEGORIES,
  CandidateDocCategory,
} from "../../lib/talent-pool-constants";
import {
  createCandidateSchema,
  updateCandidateSchema,
  talentPoolFilterSchema,
  TalentPoolFilterInput,
} from "../schemas/talent-pool.schema";
import {
  getTalentPoolDirectory,
  getTalentDetail,
  TalentSourceType,
} from "../queries/talent-pool.queries";
import {
  createCandidateProfile,
  updateCandidateProfile,
  uploadCandidateDocumentService,
  deleteCandidateDocumentService,
  addCandidateWorkExperienceService,
  deleteCandidateWorkExperienceService,
  logCandidateContactService,
  toggleCandidateDoNotContactService,
  sendSingleCandidateEmailService,
  sendBulkCandidateEmailService,
  updateCandidateAvailabilityService,
  extendCandidateRetentionService,
  archiveCandidateService,
  purgeCandidatePermanentService,
  TalentActorInfo,
} from "../services/talent-pool.service";

async function requireTalentActor(): Promise<{
  authCtx: AuthContext;
  actor: TalentActorInfo;
}> {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    throw new Error("Sesi Anda berakhir. Silakan masuk lagi untuk melanjutkan.");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx) {
    throw new Error("Anda belum punya akses ke halaman ini.");
  }

  return {
    authCtx,
    actor: {
      userId: session.user.id,
      userEmail: session.user.email || "system@pspk.id",
      userName: session.user.name || "Tim PSPK",
      ip: extractClientIp(reqHeaders),
      userAgent: reqHeaders.get("user-agent") || "unknown",
    },
  };
}

export async function fetchTalentPoolListAction(params: Partial<TalentPoolFilterInput>) {
  try {
    const { authCtx } = await requireTalentActor();
    const parsed = talentPoolFilterSchema.parse(params);
    const data = await getTalentPoolDirectory(parsed, authCtx);
    return { ok: true as const, data };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Daftar belum bisa dimuat. Coba lagi sebentar lagi.",
    };
  }
}

export async function fetchTalentDetailAction(sourceType: TalentSourceType, id: string) {
  try {
    const { authCtx } = await requireTalentActor();
    const data = await getTalentDetail(sourceType, id, authCtx);
    if (!data) {
      return { ok: false as const, error: "Profil tidak ditemukan." };
    }
    return { ok: true as const, data };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Profil belum bisa dimuat.",
    };
  }
}

export async function createCandidateWithFilesAction(formData: FormData) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    assertCan(authCtx, "hris.talent_pool.manage:all");

    const rawPayload = formData.get("payload");
    if (typeof rawPayload !== "string") {
      return { ok: false as const, error: "Data pelamar tidak lengkap." };
    }

    const parsedInput = createCandidateSchema.parse(JSON.parse(rawPayload));
    const candidate = await createCandidateProfile(authCtx, actor, parsedInput);

    // Unggah multi-berkas (kegagalan satu berkas tidak membatalkan yang lain)
    const files = formData.getAll("files") as File[];
    const categories = formData.getAll("fileCategories") as string[];
    const titles = formData.getAll("fileTitles") as string[];

    let uploadedCount = 0;
    const failedFiles: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file || !(file instanceof File) || file.size === 0) continue;

      const rawCat = categories[i] || "CV";
      const category = (CANDIDATE_DOC_CATEGORIES as readonly string[]).includes(rawCat)
        ? (rawCat as CandidateDocCategory)
        : "OTHER";
      const title = (titles[i] || "").trim() || file.name.replace(/\.[^/.]+$/, "") || "Berkas";

      try {
        const buffer = Buffer.from(await file.arrayBuffer());
        await uploadCandidateDocumentService(authCtx, actor, {
          candidateId: candidate.id,
          category,
          title,
          fileName: file.name,
          declaredMimeType: file.type,
          buffer,
        });
        uploadedCount++;
      } catch (fileErr: unknown) {
        const reason = fileErr instanceof Error ? fileErr.message : "Gagal diunggah";
        failedFiles.push(`${file.name}: ${reason}`);
      }
    }

    revalidatePath("/cv-vault");

    return {
      ok: true as const,
      data: {
        candidateId: candidate.id,
        uploadedCount,
        failedFiles,
      },
    };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Data belum bisa disimpan.",
    };
  }
}

export async function updateCandidateAction(rawInput: unknown) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    const parsed = updateCandidateSchema.parse(rawInput);
    const updated = await updateCandidateProfile(authCtx, actor, parsed);
    revalidatePath("/cv-vault");
    return { ok: true as const, data: updated };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Perubahan belum bisa disimpan.",
    };
  }
}

export async function uploadCandidateDocumentAction(formData: FormData) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    const candidateId = String(formData.get("candidateId") || "");
    const rawCat = String(formData.get("category") || "OTHER");
    const category = (CANDIDATE_DOC_CATEGORIES as readonly string[]).includes(rawCat)
      ? (rawCat as CandidateDocCategory)
      : "OTHER";
    const title = String(formData.get("title") || "").trim();
    const file = formData.get("file");

    if (!file || !(file instanceof File) || file.size === 0) {
      return { ok: false as const, error: "Pilih berkas terlebih dahulu." };
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const doc = await uploadCandidateDocumentService(authCtx, actor, {
      candidateId,
      category,
      title: title || file.name.replace(/\.[^/.]+$/, ""),
      fileName: file.name,
      declaredMimeType: file.type,
      buffer,
    });

    revalidatePath("/cv-vault");
    return { ok: true as const, data: doc };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Berkas belum bisa diunggah.",
    };
  }
}

export async function deleteCandidateDocumentAction(documentId: string) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    await deleteCandidateDocumentService(authCtx, actor, documentId);
    revalidatePath("/cv-vault");
    return { ok: true as const };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Berkas belum bisa dihapus.",
    };
  }
}

export async function addCandidateWorkExperienceAction(rawInput: unknown) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    const created = await addCandidateWorkExperienceService(authCtx, actor, rawInput);
    revalidatePath("/cv-vault");
    return { ok: true as const, data: created };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Riwayat kerja belum bisa disimpan.",
    };
  }
}

export async function deleteCandidateWorkExperienceAction(workExperienceId: string) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    await deleteCandidateWorkExperienceService(authCtx, actor, workExperienceId);
    revalidatePath("/cv-vault");
    return { ok: true as const };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Riwayat kerja belum bisa dihapus.",
    };
  }
}

export async function logCandidateContactAction(rawInput: unknown) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    const log = await logCandidateContactService(authCtx, actor, rawInput);
    revalidatePath("/cv-vault");
    return { ok: true as const, data: log };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Catatan hubungan belum bisa disimpan.",
    };
  }
}

export async function toggleDoNotContactAction(rawInput: unknown) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    await toggleCandidateDoNotContactService(authCtx, actor, rawInput);
    revalidatePath("/cv-vault");
    return { ok: true as const };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Penanda belum bisa diubah.",
    };
  }
}

export async function sendCandidateEmailAction(rawInput: unknown) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    const res = await sendSingleCandidateEmailService(authCtx, actor, rawInput);
    revalidatePath("/cv-vault");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Email belum bisa dikirim.",
    };
  }
}

export async function bulkEmailCandidatesAction(rawInput: unknown) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    const res = await sendBulkCandidateEmailService(authCtx, actor, rawInput);
    revalidatePath("/cv-vault");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Email massal belum bisa dikirim.",
    };
  }
}

export async function updateCandidateAvailabilityAction(
  candidateId: string,
  availabilityStatus: CandidateAvailability,
) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    await updateCandidateAvailabilityService(authCtx, actor, candidateId, availabilityStatus);
    revalidatePath("/cv-vault");
    return { ok: true as const };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Status belum bisa diperbarui.",
    };
  }
}

export async function extendCandidateRetentionAction(candidateId: string) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    const nextRetention = await extendCandidateRetentionService(authCtx, actor, candidateId);
    revalidatePath("/cv-vault");
    return { ok: true as const, data: { retentionUntil: nextRetention } };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Masa simpan belum bisa diperpanjang.",
    };
  }
}

export async function archiveCandidateAction(candidateId: string) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    await archiveCandidateService(authCtx, actor, candidateId);
    revalidatePath("/cv-vault");
    return { ok: true as const };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Pelamar belum bisa diarsipkan.",
    };
  }
}

export async function purgeCandidatePermanentAction(candidateId: string) {
  try {
    const { authCtx, actor } = await requireTalentActor();
    await purgeCandidatePermanentService(authCtx, actor, candidateId);
    revalidatePath("/cv-vault");
    return { ok: true as const };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Data pelamar belum bisa dihapus permanen.",
    };
  }
}
