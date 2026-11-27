import { describe, it, expect, vi, beforeEach } from "vitest";
import { AuthContext, ForbiddenError } from "@pspk/rbac";

const {
  mockJobCount,
  mockJobFindMany,
  mockAppCount,
  mockAppFindMany,
  mockAppGroupBy,
} = vi.hoisted(() => ({
  mockJobCount: vi.fn(),
  mockJobFindMany: vi.fn(),
  mockAppCount: vi.fn(),
  mockAppFindMany: vi.fn(),
  mockAppGroupBy: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  Prisma: { DbNull: null },
  prisma: {
    jobOpening: {
      count: mockJobCount,
      findMany: mockJobFindMany,
    },
    application: {
      count: mockAppCount,
      findMany: mockAppFindMany,
      groupBy: mockAppGroupBy,
    },
  },
}));

import {
  getApplicationsBoardData,
  getJobOpenings,
  getRecruitmentSummary,
} from "./recruitment.queries";

const HR_ADMIN_CTX: AuthContext = {
  userId: "user-hr-1",
  employeeId: "emp-hr-1",
  departmentId: null,
  roles: ["admin_hr"],
  permissions: ["hris.recruitment.read:all", "hris.recruitment.manage:all"],
};

const PEGAWAI_CTX: AuthContext = {
  userId: "user-emp-1",
  employeeId: "emp-1",
  departmentId: null,
  roles: ["pegawai"],
  permissions: [],
};

describe("recruitment.queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAppFindMany.mockResolvedValue([]);
    mockAppCount.mockResolvedValue(0);
    mockAppGroupBy.mockResolvedValue([]);
    mockJobFindMany.mockResolvedValue([]);
    mockJobCount.mockResolvedValue(0);
  });

  it("menolak akses board tanpa permission hris.recruitment.read:all", async () => {
    await expect(getApplicationsBoardData(PEGAWAI_CTX, {})).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("menyembunyikan lamaran dari lowongan ARCHIVED secara default saat filter Semua Lowongan aktif", async () => {
    await getApplicationsBoardData(HR_ADMIN_CTX, {});

    expect(mockAppFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { jobOpening: { status: { not: "ARCHIVED" } } },
      }),
    );
    expect(mockAppCount).toHaveBeenCalledWith({
      where: { jobOpening: { status: { not: "ARCHIVED" } } },
    });
    expect(mockAppGroupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { jobOpening: { status: { not: "ARCHIVED" } } },
      }),
    );
    expect(mockJobFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: { not: "ARCHIVED" } },
      }),
    );
  });

  it("menyertakan lamaran dari lowongan ARCHIVED ketika includeArchived=true", async () => {
    await getApplicationsBoardData(HR_ADMIN_CTX, { includeArchived: true });

    expect(mockAppFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
      }),
    );
    expect(mockAppGroupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
      }),
    );
    expect(mockJobFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
      }),
    );
  });

  it("memfilter jobOpeningId tertentu langsung tanpa mengecualikan status lowongan", async () => {
    await getApplicationsBoardData(HR_ADMIN_CTX, {
      jobOpeningId: "job-archived-1",
    });

    expect(mockAppFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { jobOpeningId: "job-archived-1" },
      }),
    );
    expect(mockAppGroupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { jobOpeningId: "job-archived-1" },
      }),
    );
  });

  it("mengecualikan lamaran dari lowongan ARCHIVED pada statistik ringkasan unread & inProcess", async () => {
    await getRecruitmentSummary(HR_ADMIN_CTX);

    expect(mockAppCount).toHaveBeenCalledWith({
      where: { readAt: null, jobOpening: { status: { not: "ARCHIVED" } } },
    });
    expect(mockAppCount).toHaveBeenCalledWith({
      where: {
        stage: { in: ["APPLIED", "SCREENING", "INTERVIEW", "OFFER"] },
        jobOpening: { status: { not: "ARCHIVED" } },
      },
    });
  });

  it("mendukung filter WITH_ARCHIVED pada getJobOpenings agar tab Diarsipkan dapat menampilkan lowongan arsip", async () => {
    await getJobOpenings(HR_ADMIN_CTX, "WITH_ARCHIVED");

    expect(mockJobFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
      }),
    );
  });
});
