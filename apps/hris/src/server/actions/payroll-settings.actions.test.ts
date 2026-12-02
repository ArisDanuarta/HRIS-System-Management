import { describe, it, expect, vi, beforeEach } from "vitest";
import { resolveStatutorySourceUrl } from "@pspk/shared";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/server/queries/payroll-settings.queries", () => ({
  getPayrollDb: vi.fn(),
}));

const mockGetSession = vi.fn();
const mockGetUserProfile = vi.fn();
vi.mock("@pspk/auth", () => ({
  getSession: (...args: unknown[]) => mockGetSession(...args),
  getUserProfile: (...args: unknown[]) => mockGetUserProfile(...args),
}));

const mockFindFirst = vi.fn();
const mockFindMany = vi.fn();
const mockFindUnique = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockWriteAudit = vi.fn();

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  const prismaObj = {
    statutoryRate: {
      findFirst: (...args: unknown[]) => mockFindFirst(...args),
      findMany: (...args: unknown[]) => mockFindMany(...args),
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
      create: (...args: unknown[]) => mockCreate(...args),
      update: (...args: unknown[]) => mockUpdate(...args),
      delete: (...args: unknown[]) => mockDelete(...args),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaObj)),
  };
  return {
    ...actual,
    prisma: prismaObj,
    writeAudit: (...args: unknown[]) => mockWriteAudit(...args),
  };
});

import {
  createStatutoryRateAction,
  updateStatutoryRateAction,
  deleteStatutoryRateAction,
} from "./payroll-settings.actions";

describe("payroll-settings.actions.ts — CRUD StatutoryRate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({
      user: { id: "user-hr-1", email: "hr@pspk.id" },
    });
    mockGetUserProfile.mockResolvedValue({
      roles: [{ role: { key: "admin_hr" } }],
    });
  });

  it("menolak create jika user bukan admin_hr / super_admin", async () => {
    mockGetUserProfile.mockResolvedValue({
      roles: [{ role: { key: "employee" } }],
    });

    const res = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-03-01",
    });

    expect(res.ok).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("menolak jika tanggal berakhir lebih awal dari tanggal mulai berlaku", async () => {
    const res = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-03-01",
      effectiveTo: "2026-02-28",
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("Tanggal berakhir berlaku");
    }
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("menutup otomatis versi terbuka sebelumnya (H-1) saat autoClosePrevious aktif", async () => {
    mockFindFirst.mockResolvedValue(null);
    mockFindMany.mockResolvedValue([{ id: "prev-jp-2025" }]);
    mockUpdate.mockResolvedValue({});
    mockCreate.mockResolvedValue({
      id: "new-jp-2026",
      program: "JP",
      party: "EMPLOYEE",
      riskClass: null,
      rate: 0.01,
      wageCap: 11086300,
      effectiveFrom: new Date("2026-03-01T00:00:00.000Z"),
      effectiveTo: null,
      note: "JP 2026",
      sourceRef: "Surat BPJS TK",
    });

    const res = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-03-01",
      note: "JP 2026",
      sourceRef: "Surat BPJS TK",
      autoClosePrevious: true,
    });

    expect(res.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith({
      where: { id: "prev-jp-2025" },
      data: { effectiveTo: new Date("2026-02-28T00:00:00.000Z") },
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "CREATE", entityType: "StatutoryRate" }),
    );
  });

  it("menjaga riskClass hanya untuk JKK dan menulis audit UPDATE", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const existingRow = {
      id,
      program: "JKK",
      party: "EMPLOYER",
      riskClass: "VERY_LOW",
      rate: 0.0024,
      wageCap: null,
      effectiveFrom: new Date("2015-07-01T00:00:00.000Z"),
      effectiveTo: null,
      note: "Lama",
      sourceRef: "PP 44/2015",
    };
    mockFindUnique.mockResolvedValue(existingRow);
    mockFindFirst.mockResolvedValue(null);
    mockUpdate.mockResolvedValue({
      ...existingRow,
      riskClass: "LOW",
      rate: 0.0054,
      effectiveTo: new Date("2026-12-31T00:00:00.000Z"),
    });

    const res = await updateStatutoryRateAction({
      id,
      program: "JKK",
      party: "EMPLOYER",
      riskClass: "LOW",
      ratePercent: 0.54,
      wageCap: null,
      effectiveFrom: "2015-07-01",
      effectiveTo: "2026-12-31",
      note: "Ditutup akhir tahun",
      sourceRef: "PP 44/2015",
    });

    expect(res.ok).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id },
        data: expect.objectContaining({
          riskClass: "LOW",
          rate: 0.0054,
          effectiveTo: new Date("2026-12-31T00:00:00.000Z"),
        }),
      }),
    );
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "UPDATE", entityType: "StatutoryRate", entityId: id }),
    );
  });

  it("menghapus baris tarif dan mencatat audit DELETE", async () => {
    const id = "22222222-2222-4222-8222-222222222222";
    mockFindUnique.mockResolvedValue({
      id,
      program: "JKM",
      party: "EMPLOYER",
      riskClass: null,
      rate: 0.003,
      wageCap: null,
      effectiveFrom: new Date("2015-07-01T00:00:00.000Z"),
      effectiveTo: null,
      note: null,
      sourceRef: "PP 44/2015",
    });
    mockDelete.mockResolvedValue({});

    const res = await deleteStatutoryRateAction(id);

    expect(res.ok).toBe(true);
    expect(mockDelete).toHaveBeenCalledWith({ where: { id } });
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "DELETE", entityType: "StatutoryRate", entityId: id }),
    );
  });

  it("menolak sourceUrl tidak aman (non-http/https) dan otomatis mengisi URL JDIH BPK bila sourceUrl kosong", async () => {
    const badRes = await createStatutoryRateAction({
      program: "JP",
      party: "EMPLOYEE",
      ratePercent: 1,
      wageCap: 11086300,
      effectiveFrom: "2026-03-01",
      sourceRef: "PP 45/2015",
      sourceUrl: "javascript:alert(1)",
    });

    expect(badRes.ok).toBe(false);
    expect(mockCreate).not.toHaveBeenCalled();

    expect(resolveStatutorySourceUrl(null, "PP 45/2015")).toBe(
      "https://peraturan.bpk.go.id/Details/5715/pp-no-45-tahun-2015",
    );
    expect(resolveStatutorySourceUrl("https://contoh.pspk.id/edaran.pdf", "PP 45/2015")).toBe(
      "https://contoh.pspk.id/edaran.pdf",
    );
  });
});
