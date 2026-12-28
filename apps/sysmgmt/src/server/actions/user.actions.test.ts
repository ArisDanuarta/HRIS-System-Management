import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  inviteUserAction,
  resetUserPasswordAction,
  toggleUserStatusAction,
  updateUserRolesSysAction,
} from "./user.actions";
import { prisma, writeAudit } from "@pspk/db";

const mockTx = {
  user: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  role: {
    findMany: vi.fn(),
  },
  userRole: {
    count: vi.fn(),
    deleteMany: vi.fn(),
    createMany: vi.fn(),
  },
  session: {
    deleteMany: vi.fn(),
  },
  verification: {
    deleteMany: vi.fn(),
  },
  account: {
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
};

const mockActorCtx = {
  userId: "actor-it-1",
  employeeId: null,
  roles: ["admin_it"],
  permissions: new Set(["sysmgmt.user.manage:all"]),
};

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "user-agent": "Vitest" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@pspk/auth", () => ({
  auth: { api: { changePassword: vi.fn() } },
  getSession: vi.fn(async () => ({
    user: { id: "actor-it-1", email: "it@pspk.id", name: "Admin IT" },
  })),
  getAuthContext: vi.fn(async () => mockActorCtx),
  hashPassword: vi.fn(async () => "hashed-pwd"),
  isOffboardedEmployeeStatus: (status: string | null | undefined) =>
    status === "RESIGNED" || status === "TERMINATED",
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
    role: {
      findMany: vi.fn(),
    },
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
  },
  writeAudit: vi.fn(async () => {}),
}));

describe("SysMgmt User Actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockActorCtx.roles = ["admin_it"];
  });

  it("toggleUserStatusAction menghapus semua sesi dan token reset saat menonaktifkan pengguna", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-staff-1",
      email: "staff@pspk.id",
      name: "Staff Satu",
      isActive: true,
      employee: null,
      roles: [{ role: { key: "staff" } }],
    } as never);

    const res = await toggleUserStatusAction({ userId: "user-staff-1", isActive: false });

    expect(res.ok).toBe(true);
    expect(mockTx.user.update).toHaveBeenCalledWith({
      where: { id: "user-staff-1" },
      data: { isActive: false },
    });
    expect(mockTx.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: "user-staff-1" },
    });
    expect(mockTx.verification.deleteMany).toHaveBeenCalledWith({
      where: {
        value: "user-staff-1",
        identifier: { startsWith: "reset-password:" },
      },
    });
  });

  it("toggleUserStatusAction menolak pengaktifan kembali akun milik pegawai RESIGNED atau TERMINATED", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-resigned-1",
      email: "anisa@pspk.id",
      name: "Anisa Rahmawati",
      isActive: false,
      employee: { id: "emp-1", status: "RESIGNED", fullName: "Anisa Rahmawati, S.E." },
      roles: [{ role: { key: "staff" } }],
    } as never);

    const resignedRes = await toggleUserStatusAction({
      userId: "user-resigned-1",
      isActive: true,
    });
    expect(resignedRes.ok).toBe(false);
    expect(resignedRes.error).toContain("HRIS");
    expect(mockTx.user.update).not.toHaveBeenCalled();

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-term-1",
      email: "budi.out@pspk.id",
      name: "Budi Keluar",
      isActive: false,
      employee: { id: "emp-2", status: "TERMINATED", fullName: "Budi Keluar" },
      roles: [{ role: { key: "staff" } }],
    } as never);

    const termRes = await toggleUserStatusAction({
      userId: "user-term-1",
      isActive: true,
    });
    expect(termRes.ok).toBe(false);
    expect(termRes.error).toContain("HRIS");
    expect(mockTx.user.update).not.toHaveBeenCalled();
  });

  it("resetUserPasswordAction menolak reset kata sandi untuk akun nonaktif atau pegawai RESIGNED/TERMINATED", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-inactive-1",
      email: "inactive@pspk.id",
      name: "Nonaktif",
      isActive: false,
      employee: null,
      roles: [{ role: { key: "staff" } }],
    } as never);

    const inactiveRes = await resetUserPasswordAction({ userId: "user-inactive-1" });
    expect(inactiveRes.ok).toBe(false);
    expect(inactiveRes.error).toContain("nonaktif");
    expect(mockTx.account.update).not.toHaveBeenCalled();

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-resigned-2",
      email: "resigned@pspk.id",
      name: "Mantan Pegawai",
      isActive: true,
      employee: { id: "emp-3", status: "RESIGNED", fullName: "Mantan Pegawai" },
      roles: [{ role: { key: "staff" } }],
    } as never);

    const resignedResetRes = await resetUserPasswordAction({ userId: "user-resigned-2" });
    expect(resignedResetRes.ok).toBe(false);
    expect(resignedResetRes.error).toContain("HRIS");
    expect(mockTx.account.update).not.toHaveBeenCalled();
  });

  it("admin_it dilarang menetapkan, mengubah status, atau mereset password akun admin_hr", async () => {
    const roleRes = await updateUserRolesSysAction({
      userId: "user-staff-1",
      roleKeys: ["admin_hr"],
    });
    expect(roleRes.ok).toBe(false);
    expect(roleRes.error).toContain("Admin HR");

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-hr-1",
      email: "hr@pspk.id",
      name: "Admin HR",
      isActive: true,
      roles: [{ role: { key: "admin_hr" } }],
    } as never);
    const statusRes = await toggleUserStatusAction({ userId: "user-hr-1", isActive: false });
    expect(statusRes.ok).toBe(false);
    expect(statusRes.error).toContain("Admin HR");

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-hr-1",
      email: "hr@pspk.id",
      name: "Admin HR",
      isActive: true,
      roles: [{ role: { key: "admin_hr" } }],
    } as never);
    const resetRes = await resetUserPasswordAction({ userId: "user-hr-1" });
    expect(resetRes.ok).toBe(false);
    expect(resetRes.error).toContain("Admin HR");
  });

  it("memblokir penonaktifan Super Admin terakhir di dalam transaksi dan menyembunyikan error internal DB", async () => {
    mockActorCtx.roles = ["super_admin"];
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: "user-sa-2",
      email: "sa2@pspk.id",
      name: "SA 2",
      isActive: true,
      roles: [{ role: { key: "super_admin" } }],
    } as never);
    mockTx.userRole.count.mockResolvedValueOnce(1);

    const lastSaRes = await toggleUserStatusAction({ userId: "user-sa-2", isActive: false });
    expect(lastSaRes.ok).toBe(false);
    expect(lastSaRes.error).toContain("Super Admin terakhir");

    vi.mocked(prisma.user.findUnique).mockRejectedValueOnce(
      new Error("prisma P2025 raw database error details"),
    );
    const dbErrRes = await toggleUserStatusAction({ userId: "user-staff-1", isActive: false });
    expect(dbErrRes.ok).toBe(false);
    expect(dbErrRes.error).toBe("Gagal mengubah status akun pengguna.");
  });

  it("inviteUserAction membuat user, akun credential, role, audit log, dan menolak duplikat/eskalasi non-super_admin", async () => {
    // 1. Admin IT dilarang menugaskan super_admin atau admin_hr
    const escRes = await inviteUserAction({
      name: "Calon HR",
      email: "calon.hr@pspk.id",
      roleKeys: ["admin_hr"],
    });
    expect(escRes.ok).toBe(false);
    expect(escRes.error).toContain("Admin HR");
    expect(mockTx.user.create).not.toHaveBeenCalled();

    // 2. Tolak email duplikat (case-insensitive)
    mockTx.user.findFirst.mockResolvedValueOnce({ id: "existing-1" });
    const dupRes = await inviteUserAction({
      name: "Staf Duplikat",
      email: "Staff@pspk.id",
      roleKeys: ["staff"],
    });
    expect(dupRes.ok).toBe(false);
    expect(dupRes.error).toContain("sudah terdaftar");

    // 3. Sukses membuat user baru dengan credential & mustChangePassword
    mockTx.user.findFirst.mockResolvedValueOnce(null);
    mockTx.role.findMany.mockResolvedValueOnce([{ id: "role-staff", key: "staff", name: "Staf" }]);
    mockTx.user.create.mockResolvedValueOnce({
      id: "user-new-1",
      name: "Nadia Larasati",
      email: "nadia@pspk.id",
      isActive: true,
      emailVerified: true,
      mustChangePassword: true,
    });

    const okRes = await inviteUserAction({
      name: "Nadia Larasati",
      email: "Nadia@pspk.id",
      roleKeys: ["staff"],
    });

    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.credentials.email).toBe("nadia@pspk.id");
      expect(okRes.credentials.temporaryPassword).toMatch(/^Pspk&/);
    }
    expect(mockTx.account.create).toHaveBeenCalledWith({
      data: {
        userId: "user-new-1",
        accountId: "user-new-1",
        providerId: "credential",
        password: "hashed-pwd",
      },
    });
    expect(mockTx.userRole.createMany).toHaveBeenCalledWith({
      data: [{ userId: "user-new-1", roleId: "role-staff", assignedById: "actor-it-1" }],
    });
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "CREATE",
        entityType: "User",
        entityId: "user-new-1",
      }),
      mockTx,
    );
  });
});
