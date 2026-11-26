import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthContext, ForbiddenError } from "@pspk/rbac";
import { DEFAULT_JOB_FORM_SCHEMA } from "../../lib/recruitment-constants";

const { mockJobFindFirst, mockJobFindUnique, mockJobUpdate } = vi.hoisted(() => ({
  mockJobFindFirst: vi.fn(),
  mockJobFindUnique: vi.fn(),
  mockJobUpdate: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    jobOpening: {
      findFirst: mockJobFindFirst,
      findUnique: mockJobFindUnique,
      update: mockJobUpdate,
    },
  },
  writeAudit: vi.fn(async () => {}),
  Prisma: { DbNull: null, InputJsonValue: {} },
}));

import {
  updateJobOpeningService,
  changeJobOpeningStatusService,
} from "./recruitment.service";

const manageOnlyCtx: AuthContext = {
  userId: "user-ops",
  employeeId: "emp-ops",
  roles: ["tim_ops"],
  permissions: new Set(["hris.recruitment.read:all", "hris.recruitment.manage:all"]),
  scopes: { departmentIds: [], employeeIds: [] },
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
  scopes: { departmentIds: [], employeeIds: [] },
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
});
