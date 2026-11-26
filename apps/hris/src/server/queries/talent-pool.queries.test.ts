import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthContext, ForbiddenError } from "@pspk/rbac";
import { TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES } from "../../lib/talent-pool-constants";

vi.mock("@pspk/db", () => ({
  prisma: {
    candidate: {
      findFirst: vi.fn(),
    },
    employee: {
      findFirst: vi.fn(),
    },
    user: {
      findMany: vi.fn(async () => []),
    },
  },
  Prisma: {
    sql: vi.fn(),
    join: vi.fn(),
  },
}));

import { prisma } from "@pspk/db";
import { getTalentDetail } from "./talent-pool.queries";
import { talentPoolFilterSchema } from "../schemas/talent-pool.schema";

const opsCtxWithoutRecruitment: AuthContext = {
  userId: "user-ops",
  employeeId: "emp-ops",
  roles: ["staff"],
  permissions: new Set(["hris.talent_pool.read:all"]),
};

const hrCtxWithRecruitment: AuthContext = {
  userId: "user-hr",
  employeeId: "emp-hr",
  roles: ["admin_hr"],
  permissions: new Set([
    "hris.talent_pool.read:all",
    "hris.talent_pool.manage:all",
    "hris.recruitment.read:all",
  ]),
};

const staffNoAccessCtx: AuthContext = {
  userId: "user-staff",
  employeeId: "emp-staff",
  roles: ["staff"],
  permissions: new Set(["hris.employee.read:own"]),
};

describe("talent-pool.queries.ts (Isolasi Data & Keamanan)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("menolak akses getTalentDetail jika tidak memiliki hris.talent_pool.read:all", async () => {
    await expect(
      getTalentDetail("EMPLOYEE", "emp-1", staffNoAccessCtx),
    ).rejects.toThrow(ForbiddenError);
  });

  it("query EMPLOYEE memfilter dokumen dengan daftar putih aman dan tidak menyertakan extractedText mentah", async () => {
    vi.mocked(prisma.employee.findFirst).mockResolvedValueOnce({
      id: "emp-1",
      fullName: "Dewi Lestari",
      workEmail: "dewi@pspk.id",
      phone: "08123456789",
      status: "ACTIVE",
      joinDate: new Date("2022-01-01"),
      endDate: null,
      updatedAt: new Date(),
      currentPosition: { title: "Peneliti" },
      currentDepartment: { name: "Riset" },
      addresses: [],
      educations: [],
      workExperiences: [],
      documents: [
        {
          id: "doc-cv",
          category: "CV",
          title: "CV Dewi",
          fileName: "cv_dewi.pdf",
          fileKey: "documents/emp-1/cv.pdf",
          fileSize: 1024,
          mimeType: "application/pdf",
          sha256: "hash-cv-1",
          extractedText: "Teks rahasia CV yang tidak boleh dikirim ke client",
          createdAt: new Date(),
        },
      ],
      sourceCandidate: {
        id: "cand-linked-1",
        skills: [],
        domains: [],
        linkedinUrl: null,
        portfolioUrl: null,
        consentBasis: "FORM",
        consentGivenAt: null,
        doNotContact: false,
        doNotContactAt: null,
        lastContactedAt: null,
        notes: null,
        documents: [
          {
            id: "cd-dup",
            category: "CV",
            title: "CV Dewi Salinan",
            fileName: "cv_dewi.pdf",
            fileKey: "candidates/cand-linked-1/cv.pdf",
            fileSize: 1024,
            mimeType: "application/pdf",
            sha256: "hash-cv-1",
            extractedText: "teks",
            application: null,
            createdAt: new Date(),
          },
          {
            id: "cd-unique",
            category: "PORTFOLIO",
            title: "Portofolio Riset",
            fileName: "portofolio.pdf",
            fileKey: "candidates/cand-linked-1/portofolio.pdf",
            fileSize: 2048,
            mimeType: "application/pdf",
            sha256: "hash-portfolio-2",
            extractedText: "teks",
            application: null,
            createdAt: new Date(),
          },
        ],
        applications: [],
        contactLogs: [],
      },
    } as never);

    const detail = await getTalentDetail("EMPLOYEE", "emp-1", opsCtxWithoutRecruitment);

    expect(prisma.employee.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          documents: expect.objectContaining({
            where: {
              category: { in: [...TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES] },
            },
          }),
        }),
      }),
    );

    expect(detail).not.toBeNull();
    expect(detail!.documents).toHaveLength(2);
    expect(detail!.documents.map((d) => d.id)).toEqual(["doc-cv", "cd-unique"]);
    expect(detail!.documents[0]).not.toHaveProperty("extractedText");
    expect(detail!.documents[0]?.hasReadableText).toBe(true);
  });

  it("menyembunyikan catatan internal seleksi di detail pelamar bila user tidak punya hris.recruitment.read:all", async () => {
    const candidateMock = {
      id: "cand-1",
      fullName: "Raka",
      email: "raka@example.com",
      phone: null,
      headline: null,
      currentTitle: null,
      currentCompany: null,
      domicileCity: null,
      highestEducation: null,
      institution: null,
      major: null,
      graduationYear: null,
      yearsOfExperience: 3,
      skills: ["Riset"],
      domains: [],
      source: "Form",
      linkedinUrl: null,
      portfolioUrl: null,
      availabilityStatus: "AVAILABLE",
      notes: "Catatan internal HR",
      consentBasis: "FORM",
      consentGivenAt: new Date(),
      doNotContact: false,
      doNotContactAt: null,
      lastContactedAt: null,
      retentionUntil: new Date(),
      linkedEmployeeId: null,
      updatedAt: new Date(),
      documents: [],
      workExperiences: [],
      contactLogs: [],
      applications: [
        {
          id: "app-1",
          jobOpeningId: "job-1",
          jobOpening: { id: "job-1", title: "Peneliti Muda" },
          stage: "REJECTED",
          submittedAt: new Date(),
          internalNotes: "Catatan wawancara rahasia",
          notes: null,
          outcomeReason: "Belum sesuai kualifikasi",
        },
      ],
    };

    vi.mocked(prisma.candidate.findFirst).mockResolvedValueOnce(candidateMock as never);
    const opsView = await getTalentDetail("CANDIDATE", "cand-1", opsCtxWithoutRecruitment);
    expect(opsView?.applications[0]?.internalNotes).toBeNull();
    expect(opsView?.applications[0]?.outcomeReason).toBeNull();
    expect(opsView?.notes).toBeNull();

    vi.mocked(prisma.candidate.findFirst).mockResolvedValueOnce(candidateMock as never);
    const hrView = await getTalentDetail("CANDIDATE", "cand-1", hrCtxWithRecruitment);
    expect(hrView?.applications[0]?.internalNotes).toBe("Catatan wawancara rahasia");
    expect(hrView?.applications[0]?.outcomeReason).toBe("Belum sesuai kualifikasi");
    expect(hrView?.notes).toBe("Catatan internal HR");
  });

  it("talentPoolFilterSchema mendukung filter hasil lamaran terakhir dan status pernah melamar", () => {
    const parsed = talentPoolFilterSchema.parse({
      lastApplicationResult: "REJECTED",
      appliedEver: "YES",
    });

    expect(parsed.lastApplicationResult).toBe("REJECTED");
    expect(parsed.appliedEver).toBe("YES");

    const defaults = talentPoolFilterSchema.parse({});
    expect(defaults.lastApplicationResult).toBe("ALL");
    expect(defaults.appliedEver).toBe("ALL");
  });
});
