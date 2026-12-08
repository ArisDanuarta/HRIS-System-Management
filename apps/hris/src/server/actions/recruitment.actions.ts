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
  markApplicationReadService,
  changeApplicationStageService,
  bulkChangeApplicationStageService,
  updateApplicationNotesService,
  scheduleInterviewService,
  sendApplicationTemplateEmailService,
  assignApplicationReviewerService,
  bulkAssignApplicationReviewerService,
  RecruitmentActorInfo,
} from "../services/recruitment.service";
import {
  getApplicationsBoardData,
  getApplicationDetail,
} from "../queries/recruitment.queries";
import {
  CreateJobOpeningInput,
  UpdateJobOpeningInput,
  UpdateRecruitmentSettingsInput,
  ApplicationListFilterInput,
  ChangeApplicationStageInput,
  BulkChangeApplicationStageInput,
  UpdateApplicationNotesInput,
  ScheduleInterviewInput,
  SendApplicationEmailInput,
  AssignApplicationReviewerInput,
  BulkAssignApplicationReviewerInput,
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
      userName: session.user.name || undefined,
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

export async function fetchApplicationsBoardAction(filter: Partial<ApplicationListFilterInput>) {
  try {
    const { authCtx } = await requireRecruitmentActor();
    const data = await getApplicationsBoardData(authCtx, filter);
    return { ok: true as const, data };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Daftar lamaran belum bisa dimuat.",
    };
  }
}

export async function fetchApplicationDetailAction(applicationId: string) {
  try {
    const { authCtx } = await requireRecruitmentActor();
    await markApplicationReadService(authCtx, applicationId);
    const detail = await getApplicationDetail(authCtx, applicationId);
    if (!detail) {
      return { ok: false as const, error: "Lamaran tidak ditemukan." };
    }
    return { ok: true as const, data: detail };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Detail lamaran belum bisa dimuat.",
    };
  }
}

export async function changeApplicationStageAction(input: ChangeApplicationStageInput) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const res = await changeApplicationStageService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    revalidatePath("/cv-vault");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Tahap seleksi belum bisa diubah.",
    };
  }
}

export async function bulkChangeApplicationStageAction(input: BulkChangeApplicationStageInput) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const res = await bulkChangeApplicationStageService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    revalidatePath("/cv-vault");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Perubahan tahap massal gagal.",
    };
  }
}

export async function updateApplicationNotesAction(input: UpdateApplicationNotesInput) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const res = await updateApplicationNotesService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Catatan HR belum bisa disimpan.",
    };
  }
}

export async function scheduleInterviewAction(input: ScheduleInterviewInput) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const res = await scheduleInterviewService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Jadwal wawancara belum bisa disimpan.",
    };
  }
}

export async function sendApplicationEmailAction(input: SendApplicationEmailInput) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const res = await sendApplicationTemplateEmailService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    revalidatePath("/cv-vault");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Email gagal diproses.",
    };
  }
}

export async function assignApplicationReviewerAction(input: AssignApplicationReviewerInput) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const res = await assignApplicationReviewerService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Penugasan atasan peninjau gagal disimpan.",
    };
  }
}

export async function bulkAssignApplicationReviewerAction(
  input: BulkAssignApplicationReviewerInput,
) {
  try {
    const { authCtx, actor } = await requireRecruitmentActor();
    const res = await bulkAssignApplicationReviewerService(authCtx, actor, input);
    revalidatePath("/rekrutmen");
    return { ok: true as const, data: res };
  } catch (err: unknown) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Penugasan massal atasan gagal disimpan.",
    };
  }
}
