import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@pspk/auth", () => ({
  getSession: vi.fn(),
  getAuthContext: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { checkEmployeeNoAvailabilityAction } from "./employee.actions";
import { getSession, getAuthContext } from "@pspk/auth";
import { prisma } from "@pspk/db";

type MockSession = Awaited<ReturnType<typeof getSession>>;

describe("employee.actions.ts — checkEmployeeNoAvailabilityAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("menolak permintaan tanpa sesi login", async () => {
    vi.mocked(getSession).mockResolvedValue(null);

    const res = await checkEmployeeNoAvailabilityAction("PSPK-202601-001");

    expect(res.ok).toBe(false);
    expect(res.error).toContain("Sesi");
    expect(prisma.employee.findUnique).not.toHaveBeenCalled();
  });

  it("menolak pengguna tanpa izin hris.employee.write:all", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-staff", email: "staff@pspk.id" },
    } as unknown as MockSession);
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-staff",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: new Set(["hris.employee.read:own"]),
    });

    const res = await checkEmployeeNoAvailabilityAction("PSPK-202601-001");

    expect(res.ok).toBe(false);
    expect(prisma.employee.findUnique).not.toHaveBeenCalled();
  });

  it("mengembalikan status tidak tersedia tanpa membocorkan nama pegawai", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-hr", email: "hr@pspk.id" },
    } as unknown as MockSession);
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-hr",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: new Set(["hris.employee.write:all"]),
    });
    vi.mocked(prisma.employee.findUnique).mockResolvedValue({
      id: "emp-1",
    } as unknown as Awaited<ReturnType<typeof prisma.employee.findUnique>>);

    const res = await checkEmployeeNoAvailabilityAction("PSPK-202601-001");

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.available).toBe(false);
      expect(res.message).not.toContain("Budi");
      expect("existingName" in res).toBe(false);
    }
    expect(prisma.employee.findUnique).toHaveBeenCalledWith({
      where: { employeeNo: "PSPK-202601-001" },
      select: { id: true },
    });
  });

  it("mengembalikan tersedia jika NIP belum dipakai", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-hr", email: "hr@pspk.id" },
    } as unknown as MockSession);
    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-hr",
      employeeId: "emp-hr",
      roles: ["admin_hr"],
      permissions: new Set(["hris.employee.write:all"]),
    });
    vi.mocked(prisma.employee.findUnique).mockResolvedValue(null);

    const res = await checkEmployeeNoAvailabilityAction("PSPK-202601-999");

    expect(res).toEqual({
      ok: true,
      available: true,
      message: "NIP 'PSPK-202601-999' tersedia dan dapat digunakan.",
    });
  });
});

