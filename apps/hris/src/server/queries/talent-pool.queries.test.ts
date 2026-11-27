import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthContext, ForbiddenError } from "@pspk/rbac";
import { TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES } from "../../lib/talent-pool-constants";

const { mockQueryRaw } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
}));

function flattenSqlNode(node: unknown): { text: string; values: unknown[] } {
  if (node && typeof node === "object" && "text" in node && "values" in node) {
    return node as { text: string; values: unknown[] };
  }
  return { text: "?", values: [node] };
}

vi.mock("@pspk/db", () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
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
    sql: vi.fn((strings: TemplateStringsArray, ...args: unknown[]) => {
      let text = "";
      const values: unknown[] = [];
      for (let i = 0; i < strings.length; i++) {
        text += strings[i] ?? "";
        if (i < args.length) {
          const arg = args[i];
          if (arg && typeof arg === "object" && "text" in arg && "values" in arg) {
            const nested = flattenSqlNode(arg);
            text += nested.text;
            values.push(...nested.values);
          } else {
            text += "?";
            values.push(arg);
          }
        }
      }
      return { text, values };
    }),
    join: vi.fn((items: unknown[], separator = ",") => {
      const parts = items.map(flattenSqlNode);
      return {
        text: parts.map((p) => p.text).join(separator),
        values: parts.flatMap((p) => p.values),
      };
    }),
  },
}));

import { prisma } from "@pspk/db";
import { getTalentDetail, getTalentPoolDirectory } from "./talent-pool.queries";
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
    expect(defaults.domains).toEqual([]);
    expect(defaults.sortBy).toBe("RECENT");
  });

  it("talentPoolFilterSchema mendukung filter domains dan sortBy pengalaman/relevansi", () => {
    const parsed = talentPoolFilterSchema.parse({
      domains: ["Pendidikan Dasar", "Riset Kuantitatif"],
      sortBy: "EXPERIENCE_DESC",
    });

    expect(parsed.domains).toEqual(["Pendidikan Dasar", "Riset Kuantitatif"]);
    expect(parsed.sortBy).toBe("EXPERIENCE_DESC");
  });

  it("getTalentPoolDirectory menyertakan jejak karir, sumber kecocokan pencarian, dan mendukung filter domains & sortBy", async () => {
    mockQueryRaw.mockResolvedValueOnce([
      {
        id: "cand-karir-1",
        source_type: "CANDIDATE",
        sub_source: "CANDIDATE",
        full_name: "Nadia Putri",
        email: "nadia@example.com",
        phone: "08123",
        headline: "Peneliti Kebijakan • SMERU",
        current_role: "Peneliti Kebijakan",
        current_company: "SMERU Research Institute",
        recent_experiences: [
          {
            companyName: "SMERU Research Institute",
            jobTitle: "Peneliti Kebijakan",
            startDate: "2022-03-01",
            endDate: null,
            isCurrent: true,
          },
          {
            companyName: "Pusat Studi Pendidikan",
            jobTitle: "Asisten Peneliti",
            startDate: "2019-06-01",
            endDate: "2022-02-01",
            isCurrent: false,
          },
        ],
        matched_profile: false,
        matched_experience: true,
        matched_skills: false,
        matched_cv: true,
        match_snippet: "Berpengalaman meneliti evaluasi kebijakan PAUD di Kemendikbudristek selama 3 tahun",
        status_badge: "AVAILABLE",
        highest_education: "S2",
        institution: "Universitas Indonesia",
        major: "Ekonomi",
        years_of_experience: 5,
        skills: ["Stata", "Riset Kebijakan"],
        domains: ["Pendidikan Dasar"],
        applied_or_last_position: "Analis Kebijakan",
        last_application_result: "INTERVIEW",
        last_application_at: new Date("2026-09-01"),
        contact_status: "NEVER",
        do_not_contact: false,
        consent_basis: "FORM",
        document_count: 2,
        has_cv: true,
        has_experience_letter: true,
        has_diploma: false,
        has_certificate: false,
        text_unreadable_count: 0,
        retention_until: null,
        linked_employee_id: null,
        updated_at: new Date("2026-10-01"),
        total_count: 1,
      },
    ]);

    const res = await getTalentPoolDirectory(
      {
        q: "Kemendikbudristek",
        domains: ["Pendidikan Dasar"],
        sortBy: "RELEVANCE",
      },
      opsCtxWithoutRecruitment,
    );

    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
    const sqlArg = mockQueryRaw.mock.calls[0]?.[0] as { text: string; values: unknown[] };
    expect(sqlArg.text).toContain("domains @>");
    expect(sqlArg.text).toContain("ORDER BY relevance_score DESC");
    expect(sqlArg.values).toContain("%Kemendikbudristek%");

    expect(res.totalCount).toBe(1);
    expect(res.items[0]).toMatchObject({
      fullName: "Nadia Putri",
      currentRole: "Peneliti Kebijakan",
      currentCompany: "SMERU Research Institute",
      matchedIn: ["WORK_EXPERIENCE", "CV_DOCUMENT"],
      matchSnippet:
        "Berpengalaman meneliti evaluasi kebijakan PAUD di Kemendikbudristek selama 3 tahun",
    });
    expect(res.items[0]?.recentExperiences).toHaveLength(2);
  });
});
