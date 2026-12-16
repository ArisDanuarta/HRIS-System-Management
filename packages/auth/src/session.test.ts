import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthContext, getUserProfile } from "./session";
import { prisma } from "@pspk/db";

vi.mock("./index", () => ({
  auth: {
    api: {
      getSession: vi.fn(),
    },
  },
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
    employee: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  },
}));

describe("@pspk/auth session helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("getAuthContext ignores soft-deleted linked employee and queries auto-heal with deletedAt: null", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-1",
      email: "budi@pspk.id",
      isActive: true,
      employee: { id: "emp-deleted", deletedAt: new Date("2026-01-01") },
      roles: [
        {
          role: {
            key: "staff",
            permissions: [{ permission: { key: "hris.leave.read:own" } }],
          },
        },
      ],
    } as never);

    vi.mocked(prisma.employee.findFirst).mockResolvedValueOnce(null);

    const ctx = await getAuthContext("user-1");

    expect(prisma.employee.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deletedAt: null,
        }),
      }),
    );
    expect(ctx?.employeeId).toBeNull();
  });

  it("getAuthContext returns null for inactive user", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-2",
      email: "nonaktif@pspk.id",
      isActive: false,
      employee: null,
      roles: [],
    } as never);

    const ctx = await getAuthContext("user-2");
    expect(ctx).toBeNull();
  });

  it("getUserProfile strips soft-deleted employee and queries auto-heal with deletedAt: null", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-1",
      name: "Budi",
      email: "budi@pspk.id",
      image: null,
      isActive: true,
      mustChangePassword: false,
      passwordChangedAt: null,
      roles: [{ role: { key: "staff", name: "Karyawan (Staff)" } }],
      employee: {
        id: "emp-deleted",
        employeeNo: "PSPK-001",
        fullName: "Budi Lama",
        nickname: null,
        workEmail: "budi@pspk.id",
        deletedAt: new Date("2026-01-01"),
        currentDepartmentId: null,
        currentPosition: null,
        currentDepartment: null,
      },
    } as never);

    vi.mocked(prisma.employee.findFirst).mockResolvedValueOnce(null);

    const profile = await getUserProfile("user-1");

    expect(prisma.employee.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          deletedAt: null,
        }),
      }),
    );
    expect(profile?.employee).toBeNull();
  });
});
