import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockEmployeeFindUnique, mockCaseFindFirst } = vi.hoisted(() => ({
  mockEmployeeFindUnique: vi.fn(),
  mockCaseFindFirst: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: { findUnique: mockEmployeeFindUnique },
    offboardingCase: { findFirst: mockCaseFindFirst },
  },
}));

import {
  resolveEmployeeExitLabel,
  getEmployeeExitLabel,
  getActiveOffboardingCaseId,
} from "./employee-exit-label";

describe("employee-exit-label.ts - Label Status Keluar & Deteksi Kasus Aktif", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("memetakan label sesuai spesifikasi bagian 7 (tipe kasus mengalahkan enum status)", () => {
    expect(resolveEmployeeExitLabel("TERMINATED", "CONTRACT_END")).toBe("Kontrak Berakhir");
    expect(resolveEmployeeExitLabel("TERMINATED", "RETIREMENT")).toBe("Pensiun");
    expect(resolveEmployeeExitLabel("RESIGNED", "RESIGNATION")).toBe("Mengundurkan Diri");
    expect(resolveEmployeeExitLabel("RESIGNED", null)).toBe("Mengundurkan Diri");
    expect(resolveEmployeeExitLabel("TERMINATED", null)).toBe("Diberhentikan");
    expect(resolveEmployeeExitLabel("ACTIVE", null)).toBeNull();
  });

  it("getEmployeeExitLabel membaca kasus terakhir dan getActiveOffboardingCaseId mengembalikan ID kasus aktif", async () => {
    mockEmployeeFindUnique.mockResolvedValueOnce({
      status: "TERMINATED",
      offboardingCases: [{ type: "CONTRACT_END" }],
    });
    expect(await getEmployeeExitLabel("emp-1")).toBe("Kontrak Berakhir");

    mockCaseFindFirst.mockResolvedValueOnce({ id: "case-active-1" });
    expect(await getActiveOffboardingCaseId("emp-1")).toBe("case-active-1");

    mockCaseFindFirst.mockResolvedValueOnce(null);
    expect(await getActiveOffboardingCaseId("emp-2")).toBeNull();
  });
});
