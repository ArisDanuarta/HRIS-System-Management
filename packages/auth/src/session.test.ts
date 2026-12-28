import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSession, getAuthContext, getUserProfile } from "./session";
import { auth } from "./index";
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
          status: { notIn: ["RESIGNED", "TERMINATED"] },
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

  it("getAuthContext returns null when linked employee is RESIGNED or TERMINATED even if user.isActive is true", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-resigned",
      email: "anisa@pspk.id",
      isActive: true,
      employee: { id: "emp-resigned", status: "RESIGNED", deletedAt: null },
      roles: [{ role: { key: "staff", permissions: [] } }],
    } as never);

    expect(await getAuthContext("user-resigned")).toBeNull();

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-terminated",
      email: "budi.out@pspk.id",
      isActive: true,
      employee: { id: "emp-term", status: "TERMINATED", deletedAt: null },
      roles: [{ role: { key: "staff", permissions: [] } }],
    } as never);

    expect(await getAuthContext("user-terminated")).toBeNull();
  });

  it("getUserProfile strips soft-deleted employee and queries auto-heal excluding offboarded statuses", async () => {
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
        status: "ACTIVE",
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
          status: { notIn: ["RESIGNED", "TERMINATED"] },
        }),
      }),
    );
    expect(profile?.employee).toBeNull();
  });

  describe("getSession fail-closed checks", () => {
    const mockRawSession = {
      session: { id: "sess-1", userId: "user-1", token: "tok" },
      user: { id: "user-1", email: "user@pspk.id", name: "User" },
    };

    it("returns null when Better Auth has no session", async () => {
      vi.mocked(auth.api.getSession).mockResolvedValueOnce(null as never);

      const res = await getSession(new Headers());
      expect(res).toBeNull();
      expect(prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it("returns null when user.isActive is false", async () => {
      vi.mocked(auth.api.getSession).mockResolvedValueOnce(mockRawSession as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        isActive: false,
        employee: null,
      } as never);

      const res = await getSession(new Headers());
      expect(res).toBeNull();
    });

    it("returns null when linked employee is RESIGNED or TERMINATED even if user.isActive is true", async () => {
      vi.mocked(auth.api.getSession).mockResolvedValueOnce(mockRawSession as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        isActive: true,
        employee: { status: "RESIGNED", deletedAt: null },
      } as never);

      expect(await getSession(new Headers())).toBeNull();

      vi.mocked(auth.api.getSession).mockResolvedValueOnce(mockRawSession as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        isActive: true,
        employee: { status: "TERMINATED", deletedAt: null },
      } as never);

      expect(await getSession(new Headers())).toBeNull();
    });

    it("returns session for active system admin without employee relation", async () => {
      vi.mocked(auth.api.getSession).mockResolvedValueOnce(mockRawSession as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        isActive: true,
        employee: null,
      } as never);

      const res = await getSession(new Headers());
      expect(res).toEqual(mockRawSession);
    });

    it("returns session for active employee in progress of offboarding (status ACTIVE)", async () => {
      vi.mocked(auth.api.getSession).mockResolvedValueOnce(mockRawSession as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        isActive: true,
        employee: { status: "ACTIVE", deletedAt: null },
      } as never);

      const res = await getSession(new Headers());
      expect(res).toEqual(mockRawSession);
    });
  });
});
