import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthContext, ForbiddenError } from "@pspk/rbac";
import { DEFAULT_JOB_FORM_SCHEMA } from "../../lib/recruitment-constants";

const {
  mockJobFindFirst,
  mockJobFindUnique,
  mockJobCreate,
  mockJobUpdate,
  mockAppFindUnique,
  mockAppFindMany,
  mockAppUpdate,
  mockAppUpdateMany,
  mockCandidateUpdate,
  mockCandidateContactLogCreate,
  mockInterviewCreate,
  mockEmployeeFindFirst,
  mockTransaction,
  mockSendEmail,
} = vi.hoisted(() => ({
  mockJobFindFirst: vi.fn(),
  mockJobFindUnique: vi.fn(),
  mockJobCreate: vi.fn(),
  mockJobUpdate: vi.fn(),
  mockAppFindUnique: vi.fn(),
  mockAppFindMany: vi.fn(),
  mockAppUpdate: vi.fn(),
  mockAppUpdateMany: vi.fn(),
  mockCandidateUpdate: vi.fn(),
  mockCandidateContactLogCreate: vi.fn(),
  mockInterviewCreate: vi.fn(),
  mockEmployeeFindFirst: vi.fn(),
  mockTransaction: vi.fn(),
  mockSendEmail: vi.fn(async () => ({ success: true, simulated: true, message: "ok" })),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    jobOpening: {
      findFirst: mockJobFindFirst,
      findUnique: mockJobFindUnique,
      create: mockJobCreate,
      update: mockJobUpdate,
    },
    application: {
      findUnique: mockAppFindUnique,
      findMany: mockAppFindMany,
      update: mockAppUpdate,
    },
    employee: {
      findFirst: mockEmployeeFindFirst,
    },
    $transaction: mockTransaction,
  },
  writeAudit: vi.fn(async () => {}),
  Prisma: { DbNull: null, InputJsonValue: {} },
}));

vi.mock("./email.service", () => ({
  sendTalentOutreachEmail: mockSendEmail,
}));

import {
  createJobOpeningService,
  updateJobOpeningService,
  changeJobOpeningStatusService,
  changeApplicationStageService,
  bulkChangeApplicationStageService,
  scheduleInterviewService,
  sendApplicationTemplateEmailService,
  assignApplicationReviewerService,
} from "./recruitment.service";

const manageOnlyCtx: AuthContext = {
  userId: "user-ops",
  employeeId: "emp-ops",
  roles: ["tim_ops"],
  permissions: new Set(["hris.recruitment.read:all", "hris.recruitment.manage:all"]),
};

const publishCtx: AuthContext = {
  userId: "user-hr",
  employeeId: "emp-hr",
  roles: ["admin_hr"],
  permissions: new Set([
    "hris.recruitment.read:all",
    "hris.recruitment.manage:all",
    "hris.recruitment.publish:all",
  ]),
};

const ACTOR = { userId: "user-hr", userEmail: "hr@pspk.id" };
const JOB_UUID = "11111111-1111-4111-8111-111111111111";

describe("recruitment.service (Tahap 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockJobFindFirst.mockResolvedValue(null);
    mockJobUpdate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: JOB_UUID,
      ...data,
    }));
  });

  it("menaikkan formVersion saat formSchema diubah dan sudah ada pelamar", async () => {
    mockJobFindUnique.mockResolvedValue({
      id: JOB_UUID,
      slug: "analis-kebijakan",
      formSchema: DEFAULT_JOB_FORM_SCHEMA,
      formVersion: 1,
      _count: { applications: 3 },
    });

    const updatedSchema = {
      ...DEFAULT_JOB_FORM_SCHEMA,
      optionalFields: {
        ...DEFAULT_JOB_FORM_SCHEMA.optionalFields,
        salaryExpectation: true,
      },
    };

    const res = await updateJobOpeningService(manageOnlyCtx, ACTOR, {
      id: JOB_UUID,
      title: "Analis Kebijakan",
      slug: "analis-kebijakan",
      formSchema: updatedSchema,
    });

    expect(res.formVersion).toBe(2);
  });

  it("tidak menaikkan formVersion bila belum ada pelamar masuk", async () => {
    mockJobFindUnique.mockResolvedValue({
      id: JOB_UUID,
      slug: "analis-kebijakan",
      formSchema: DEFAULT_JOB_FORM_SCHEMA,
      formVersion: 1,
      _count: { applications: 0 },
    });

    const updatedSchema = {
      ...DEFAULT_JOB_FORM_SCHEMA,
      optionalFields: {
        ...DEFAULT_JOB_FORM_SCHEMA.optionalFields,
        salaryExpectation: true,
      },
    };

    const res = await updateJobOpeningService(manageOnlyCtx, ACTOR, {
      id: JOB_UUID,
      title: "Analis Kebijakan",
      slug: "analis-kebijakan",
      formSchema: updatedSchema,
    });

    expect(res.formVersion).toBe(1);
  });

  it("mewajibkan permission hris.recruitment.publish:all untuk membuka atau menutup lowongan", async () => {
    await expect(
      changeJobOpeningStatusService(manageOnlyCtx, ACTOR, { id: JOB_UUID, status: "OPEN" }),
    ).rejects.toThrow(ForbiddenError);

    mockJobFindUnique.mockResolvedValue({
      id: JOB_UUID,
      status: "DRAFT",
      publishedAt: null,
    });

    const published = await changeJobOpeningStatusService(publishCtx, ACTOR, {
      id: JOB_UUID,
      status: "OPEN",
    });
    expect(published.status).toBe("OPEN");
  });

  it("menormalkan closesAt format YYYY-MM-DD menjadi akhir hari WIB (23:59:59+07:00)", async () => {
    mockJobCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: JOB_UUID,
      ...data,
    }));

    const created = await createJobOpeningService(manageOnlyCtx, ACTOR, {
      title: "Peneliti Senior",
      closesAt: "2026-12-31",
    });

    expect(created.closesAt).toBeInstanceOf(Date);
    expect((created.closesAt as Date).toISOString()).toBe("2026-12-31T16:59:59.000Z");
  });
});

const APP_UUID = "22222222-2222-4222-8222-222222222222";
const INTERVIEWER_UUID = "33333333-3333-4333-8333-333333333333";

describe("recruitment.service (Tahap 4 — Seleksi Pelamar)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        application: {
          update: mockAppUpdate,
          updateMany: mockAppUpdateMany,
        },
        candidate: {
          update: mockCandidateUpdate,
        },
        candidateContactLog: {
          create: mockCandidateContactLogCreate,
        },
        interview: {
          create: mockInterviewCreate,
        },
      }),
    );
  });

  it("mewajibkan outcomeReason saat memindahkan lamaran ke REJECTED dan menjaga pelamar tetap AVAILABLE", async () => {
    await expect(
      changeApplicationStageService(manageOnlyCtx, ACTOR, {
        applicationId: APP_UUID,
        stage: "REJECTED",
        outcomeReason: "",
      }),
    ).rejects.toThrow("Pilih atau tuliskan alasan");

    mockAppFindUnique.mockResolvedValue({
      id: APP_UUID,
      stage: "SCREENING",
      readAt: null,
      candidateId: "cand-1",
      candidate: { availabilityStatus: "AVAILABLE", linkedEmployeeId: null },
    });
    mockAppUpdate.mockResolvedValue({ id: APP_UUID, stage: "REJECTED" });

    const res = await changeApplicationStageService(manageOnlyCtx, ACTOR, {
      applicationId: APP_UUID,
      stage: "REJECTED",
      outcomeReason: "Kualifikasi belum sesuai posisi saat ini",
    });

    expect(res.stage).toBe("REJECTED");
    expect(mockCandidateUpdate).not.toHaveBeenCalled();
  });

  it("bulkChangeApplicationStageService memperbarui banyak lamaran dalam satu transaksi", async () => {
    mockAppFindMany.mockResolvedValue([
      { id: APP_UUID, stage: "APPLIED", readAt: null },
    ]);

    const res = await bulkChangeApplicationStageService(manageOnlyCtx, ACTOR, {
      applicationIds: [APP_UUID],
      stage: "SCREENING",
    });

    expect(res.updatedCount).toBe(1);
    expect(mockAppUpdateMany).toHaveBeenCalledTimes(1);
  });

  it("scheduleInterviewService otomatis memindahkan APPLIED/SCREENING ke tahap INTERVIEW", async () => {
    mockAppFindUnique.mockResolvedValue({
      id: APP_UUID,
      stage: "SCREENING",
      readAt: null,
    });
    mockInterviewCreate.mockResolvedValue({ id: "iv-1" });

    await scheduleInterviewService(manageOnlyCtx, ACTOR, {
      applicationId: APP_UUID,
      scheduledAt: "2026-12-10T10:00",
      interviewerId: INTERVIEWER_UUID,
      notes: "Wawancara panel riset",
      moveToInterviewStage: true,
    });

    expect(mockInterviewCreate).toHaveBeenCalledTimes(1);
    expect(mockAppUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: APP_UUID },
        data: expect.objectContaining({ stage: "INTERVIEW" }),
      }),
    );
  });

  it("sendApplicationTemplateEmailService menolak kandidat doNotContact dan mencatat log email", async () => {
    mockAppFindUnique.mockResolvedValueOnce({
      id: APP_UUID,
      jobOpening: { title: "Peneliti" },
      candidate: {
        id: "cand-1",
        fullName: "Nadia",
        email: "nadia@example.com",
        doNotContact: true,
      },
    });

    await expect(
      sendApplicationTemplateEmailService(manageOnlyCtx, ACTOR, {
        applicationId: APP_UUID,
        templateKey: "interview",
        subject: "Undangan",
        body: "Halo Nadia, mohon konfirmasi jadwal wawancara.",
      }),
    ).rejects.toThrow("Do Not Contact");

    mockAppFindUnique.mockResolvedValueOnce({
      id: APP_UUID,
      jobOpening: { title: "Peneliti" },
      candidate: {
        id: "cand-1",
        fullName: "Nadia",
        email: "nadia@example.com",
        doNotContact: false,
      },
    });

    const sent = await sendApplicationTemplateEmailService(manageOnlyCtx, ACTOR, {
      applicationId: APP_UUID,
      templateKey: "interview",
      subject: "Undangan Wawancara",
      body: "Halo Nadia, kami mengundang Anda wawancara pada hari Senin.",
    });

    expect(sent.success).toBe(true);
    expect(mockSendEmail).toHaveBeenCalledTimes(1);
    expect(mockCandidateContactLogCreate).toHaveBeenCalledTimes(1);
  });

  it("assignApplicationReviewerService menugaskan atasan & otomatis memindahkan APPLIED ke SCREENING", async () => {
    mockAppFindUnique.mockResolvedValue({
      id: APP_UUID,
      stage: "APPLIED",
      readAt: null,
      assignedReviewerId: null,
    });
    mockEmployeeFindFirst.mockResolvedValue({
      id: INTERVIEWER_UUID,
      fullName: "Budi Santoso",
    });

    const res = await assignApplicationReviewerService(manageOnlyCtx, ACTOR, {
      applicationId: APP_UUID,
      reviewerId: INTERVIEWER_UUID,
      moveToScreeningIfApplied: true,
    });

    expect(res.assignedReviewerName).toBe("Budi Santoso");
    expect(mockAppUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: APP_UUID },
        data: expect.objectContaining({
          assignedReviewerId: INTERVIEWER_UUID,
          stage: "SCREENING",
        }),
      }),
    );
  });

  it("atasan peninjau hanya dapat memproses lamaran yang ditugaskan kepadanya", async () => {
    const reviewerCtx: AuthContext = {
      userId: "user-mgr",
      employeeId: INTERVIEWER_UUID,
      roles: ["manager"],
      permissions: new Set(["hris.recruitment.review:assigned"]),
    };

    mockAppFindUnique.mockResolvedValueOnce({
      id: APP_UUID,
      stage: "SCREENING",
      readAt: new Date(),
      assignedReviewerId: "00000000-0000-4000-8000-000000000999",
      candidateId: "cand-1",
      candidate: { availabilityStatus: "AVAILABLE", linkedEmployeeId: null },
    });

    await expect(
      changeApplicationStageService(reviewerCtx, ACTOR, {
        applicationId: APP_UUID,
        stage: "INTERVIEW",
      }),
    ).rejects.toThrow(ForbiddenError);

    mockAppFindUnique.mockResolvedValueOnce({
      id: APP_UUID,
      stage: "SCREENING",
      readAt: new Date(),
      assignedReviewerId: INTERVIEWER_UUID,
      candidateId: "cand-1",
      candidate: { availabilityStatus: "AVAILABLE", linkedEmployeeId: null },
    });
    mockAppUpdate.mockResolvedValueOnce({
      id: APP_UUID,
      stage: "INTERVIEW",
    });

    const okRes = await changeApplicationStageService(reviewerCtx, ACTOR, {
      applicationId: APP_UUID,
      stage: "INTERVIEW",
    });
    expect(okRes.stage).toBe("INTERVIEW");
  });

  it("atasan peninjau dapat mengirim email undangan wawancara hanya untuk pelamar yang ditugaskan kepadanya", async () => {
    const reviewerCtx: AuthContext = {
      userId: "user-mgr",
      employeeId: INTERVIEWER_UUID,
      roles: ["manager"],
      permissions: new Set(["hris.recruitment.review:assigned"]),
    };

    // Ditolak jika bukan template interview
    await expect(
      sendApplicationTemplateEmailService(reviewerCtx, ACTOR, {
        applicationId: APP_UUID,
        templateKey: "rejected",
        subject: "Kabar lamaran",
        body: "Halo Nadia, mohon maaf belum dapat melanjutkan.",
      }),
    ).rejects.toThrow(ForbiddenError);

    // Ditolak jika lamaran ditugaskan ke atasan lain
    mockAppFindUnique.mockResolvedValueOnce({
      id: APP_UUID,
      assignedReviewerId: "00000000-0000-4000-8000-000000000999",
      jobOpening: { title: "Peneliti" },
      candidate: {
        id: "cand-1",
        fullName: "Nadia",
        email: "nadia@example.com",
        doNotContact: false,
      },
    });
    await expect(
      sendApplicationTemplateEmailService(reviewerCtx, ACTOR, {
        applicationId: APP_UUID,
        templateKey: "interview",
        subject: "Undangan Wawancara",
        body: "Halo Nadia, kami mengundang Anda wawancara pada hari Senin.",
      }),
    ).rejects.toThrow(ForbiddenError);

    // Berhasil jika template interview dan ditugaskan ke atasan ini
    mockAppFindUnique.mockResolvedValueOnce({
      id: APP_UUID,
      assignedReviewerId: INTERVIEWER_UUID,
      jobOpening: { title: "Peneliti" },
      candidate: {
        id: "cand-1",
        fullName: "Nadia",
        email: "nadia@example.com",
        doNotContact: false,
      },
    });
    const sent = await sendApplicationTemplateEmailService(reviewerCtx, ACTOR, {
      applicationId: APP_UUID,
      templateKey: "interview",
      subject: "Undangan Wawancara",
      body: "Halo Nadia, kami mengundang Anda wawancara pada hari Senin.",
    });
    expect(sent.success).toBe(true);
  });
});
