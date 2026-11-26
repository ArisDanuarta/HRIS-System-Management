import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthContext, ForbiddenError } from "@pspk/rbac";

vi.mock("@pspk/db", () => ({
  prisma: {
    candidate: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    candidateDocument: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
    candidateContactLog: {
      create: vi.fn(),
    },
    systemSetting: {
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(async (arg: unknown) => {
      if (Array.isArray(arg)) return Promise.all(arg);
      if (typeof arg === "function") return (arg as (tx: unknown) => unknown)(undefined);
      return arg;
    }),
  },
  writeAudit: vi.fn(async () => {}),
}));

const mockPut = vi.fn(async () => ({ key: "k", size: 10, sha256: "abc" }));
const mockDelete = vi.fn(async () => {});
vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    put: mockPut,
    delete: mockDelete,
  }),
}));

const mockExtractPdf = vi.fn(async () => "teks hasil ekstraksi");
vi.mock("../../lib/pdf-text-extractor", () => ({
  extractPdfTextSafe: (...args: unknown[]) => mockExtractPdf(...(args as [])),
}));

const mockSendOutreach = vi.fn(async () => ({
  success: true,
  simulated: true,
  message: "ok",
}));
vi.mock("./email.service", () => ({
  sendTalentOutreachEmail: (...args: unknown[]) => mockSendOutreach(...(args as [])),
}));

import { prisma, writeAudit } from "@pspk/db";
import {
  createCandidateProfile,
  uploadCandidateDocumentService,
  sendSingleCandidateEmailService,
  sendBulkCandidateEmailService,
  purgeCandidatePermanentService,
} from "./talent-pool.service";

const hrCtx: AuthContext = {
  userId: "user-hr",
  employeeId: "emp-hr",
  roles: ["admin_hr"],
  permissions: new Set([
    "hris.talent_pool.read:all",
    "hris.talent_pool.manage:all",
    "hris.talent_pool.contact:all",
    "hris.talent_pool.export:all",
    "hris.talent_pool.purge:all",
  ]),
};

const readOnlyOpsCtx: AuthContext = {
  userId: "user-ops",
  employeeId: "emp-ops",
  roles: ["staff"],
  permissions: new Set(["hris.talent_pool.read:all"]),
};

const actor = {
  userId: "user-hr",
  userEmail: "hr@pspk.id",
  userName: "Admin HR",
  ip: "127.0.0.1",
  userAgent: "vitest",
};

describe("talent-pool.service.ts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.systemSetting.findUnique).mockResolvedValue(null);
  });

  it("createCandidateProfile menormalisasi email, mencatat HR_ATTESTED, dan menolak duplikat email aktif", async () => {
    vi.mocked(prisma.candidate.findFirst).mockResolvedValueOnce({
      id: "cand-existing",
      fullName: "Lama",
    } as never);

    await expect(
      createCandidateProfile(hrCtx, actor, {
        fullName: "Budi Santoso",
        email: "  Budi@Example.com ",
        skills: ["Stata"],
        domains: [],
        availabilityStatus: "AVAILABLE",
        consentAttested: true,
        workExperiences: [],
      }),
    ).rejects.toThrow("Pelamar dengan email ini sudah ada di CV Vault");

    vi.mocked(prisma.candidate.findFirst).mockResolvedValueOnce(null);
    vi.mocked(prisma.candidate.create).mockResolvedValueOnce({
      id: "cand-new",
      email: "budi@example.com",
      availabilityStatus: "AVAILABLE",
      consentBasis: "HR_ATTESTED",
    } as never);

    const created = await createCandidateProfile(hrCtx, actor, {
      fullName: "Budi Santoso",
      email: "  Budi@Example.com ",
      skills: ["Stata"],
      domains: [],
      availabilityStatus: "AVAILABLE",
      consentAttested: true,
      workExperiences: [],
    });

    expect(created.email).toBe("budi@example.com");
    expect(prisma.candidate.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: "budi@example.com",
          consentBasis: "HR_ATTESTED",
        }),
      }),
    );
    expect(writeAudit).toHaveBeenCalled();
  });

  it("uploadCandidateDocumentService menolak file palsu, mencegah duplikat sha256, dan mengekstrak teks PDF", async () => {
    vi.mocked(prisma.candidate.findFirst).mockResolvedValue({ id: "cand-1" } as never);

    await expect(
      uploadCandidateDocumentService(hrCtx, actor, {
        candidateId: "11111111-1111-4111-8111-111111111111",
        category: "CV",
        title: "CV Palsu",
        fileName: "cv.pdf",
        declaredMimeType: "application/pdf",
        buffer: Buffer.from("<html>bukan pdf</html>"),
      }),
    ).rejects.toThrow("belum bisa diunggah");

    const realPdf = Buffer.from("%PDF-1.4 valid content", "utf-8");
    vi.mocked(prisma.candidateDocument.findFirst).mockResolvedValueOnce({ id: "dup-1" } as never);

    await expect(
      uploadCandidateDocumentService(hrCtx, actor, {
        candidateId: "11111111-1111-4111-8111-111111111111",
        category: "CV",
        title: "CV Sama",
        fileName: "cv.pdf",
        declaredMimeType: "application/pdf",
        buffer: realPdf,
      }),
    ).rejects.toThrow("sudah pernah diunggah");

    vi.mocked(prisma.candidateDocument.findFirst).mockResolvedValueOnce(null);
    vi.mocked(prisma.candidateDocument.create).mockResolvedValueOnce({
      id: "doc-1",
      category: "CV",
      fileSize: realPdf.length,
    } as never);

    await uploadCandidateDocumentService(hrCtx, actor, {
      candidateId: "11111111-1111-4111-8111-111111111111",
      category: "CV",
      title: "CV Asli",
      fileName: "cv.pdf",
      declaredMimeType: "application/pdf",
      buffer: realPdf,
    });

    expect(mockPut).toHaveBeenCalled();
    expect(mockExtractPdf).toHaveBeenCalled();
    expect(prisma.candidateDocument.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          extractedText: "teks hasil ekstraksi",
        }),
      }),
    );
  });

  it("sendSingleCandidateEmailService memblokir pelamar dengan doNotContact = true", async () => {
    vi.mocked(prisma.candidate.findFirst).mockResolvedValueOnce({
      id: "cand-dnc",
      fullName: "Rina",
      email: "rina@example.com",
      doNotContact: true,
    } as never);

    await expect(
      sendSingleCandidateEmailService(hrCtx, actor, {
        candidateId: "11111111-1111-4111-8111-111111111111",
        subject: "Tanya minat",
        body: "Halo Rina, apakah berminat?",
      }),
    ).rejects.toThrow("tidak dihubungi lagi");

    expect(mockSendOutreach).not.toHaveBeenCalled();
  });

  it("sendBulkCandidateEmailService otomatis mengeluarkan pelamar doNotContact dan mencatat log", async () => {
    vi.mocked(prisma.candidate.findMany).mockResolvedValueOnce([
      {
        id: "11111111-1111-4111-8111-111111111111",
        fullName: "Andi",
        email: "andi@example.com",
        doNotContact: false,
      },
      {
        id: "22222222-2222-4222-8222-222222222222",
        fullName: "Sari",
        email: "sari@example.com",
        doNotContact: true,
      },
    ] as never);

    const res = await sendBulkCandidateEmailService(hrCtx, actor, {
      candidateIds: [
        "11111111-1111-4111-8111-111111111111",
        "22222222-2222-4222-8222-222222222222",
      ],
      subject: "Peluang di PSPK: {posisi}",
      body: "Halo {nama}, kami ada posisi {posisi}.",
      positionLabel: "Peneliti Pendidikan",
    });

    expect(res).toEqual({ sentCount: 1, failedCount: 0, excludedCount: 1 });
    expect(mockSendOutreach).toHaveBeenCalledTimes(1);
    expect(mockSendOutreach).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "andi@example.com",
        subject: "Peluang di PSPK: Peneliti Pendidikan",
      }),
    );
  });

  it("purgeCandidatePermanentService menolak jika tanpa izin purge:all dan menghapus file fisik saat diizinkan", async () => {
    await expect(
      purgeCandidatePermanentService(readOnlyOpsCtx, actor, "cand-1"),
    ).rejects.toThrow(ForbiddenError);

    vi.mocked(prisma.candidate.findUnique).mockResolvedValueOnce({
      id: "cand-purge",
      linkedEmployeeId: null,
      documents: [{ id: "d1", fileKey: "candidates/cand-purge/cv.pdf" }],
    } as never);

    await purgeCandidatePermanentService(hrCtx, actor, "cand-purge");

    expect(mockDelete).toHaveBeenCalledWith("candidates/cand-purge/cv.pdf");
    expect(prisma.candidate.delete).toHaveBeenCalledWith({ where: { id: "cand-purge" } });
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "PURGE_CANDIDATE",
        entityId: "cand-purge",
      }),
    );
  });
});
