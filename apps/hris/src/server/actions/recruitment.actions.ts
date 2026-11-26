"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getSession, getAuthContext } from "@pspk/auth";
import { AuthContext } from "@pspk/rbac";
import { extractClientIp } from "@pspk/shared";
import {
  createJobOpeningService,
  updateJobOpeningService,
  changeJobOpeningStatusService,
  duplicateJobOpeningService,
  updateRecruitmentSettingsService,
  RecruitmentActorInfo,
} from "../services/recruitment.service";
import {
  CreateJobOpeningInput,
  UpdateJobOpeningInput,
  UpdateRecruitmentSettingsInput,
} from "../schemas/recruitment.schema";

async function requireRecruitmentActor(): Promise<{
  authCtx: AuthContext;
  actor: RecruitmentActorInfo;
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
      ip: extractClientIp(reqHeaders),
      userAgent: reqHeaders.get("user-agent") || "unknown",
    },
  };
}

export async function createJobOpeningAction(input: CreateJobOpeningInput) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const job = await createJobOpeningService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    return { ok: true as const, data: job };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Lowongan belum bisa dibuat.",
    };
  }
}

export async function updateJobOpeningAction(input: UpdateJobOpeningInput) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const job = await updateJobOpeningService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    revalidatePath(`/lamar/${job.slug}`);
    return { ok: true as const, data: job };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Perubahan lowongan belum bisa disimpan.",
    };
  }
}

export async function changeJobOpeningStatusAction(
  id: string,
  status: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED",
) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const job = await changeJobOpeningStatusService(authCtx, actor, { id, status });
    revalidatePath("/rekrutmen");
    revalidatePath(`/lamar/${job.slug}`);
    return { ok: true as const, data: job };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Status lowongan belum bisa diubah.",
    };
  }
}

export async function duplicateJobOpeningAction(jobId: string) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const job = await duplicateJobOpeningService(authCtx, actor, jobId);
    revalidatePath("/rekrutmen");
    return { ok: true as const, data: job };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Lowongan belum bisa diduplikasi.",
    };
  }
}

export async function updateRecruitmentSettingsAction(input: UpdateRecruitmentSettingsInput) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const res = await updateRecruitmentSettingsService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Pengaturan belum bisa disimpan.",
    };
  }
}
