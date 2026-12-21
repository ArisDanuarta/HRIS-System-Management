import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildClearanceItems, HRIS_ACCOUNT_REF_ID } from "./checklist";

function createTx() {
  return {
    clearanceItem: {
      count: vi.fn().mockResolvedValue(0),
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    assetAssignment: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    credential: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  };
}

describe("checklist.ts - buildClearanceItems", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("membuat item aset (HR), kredensial judul saja tanpa passwordEnc (IT), dan 3 akun tetap", async () => {
    const tx = createTx();
    tx.assetAssignment.findMany.mockResolvedValueOnce([
      { id: "asg-1", asset: { assetTag: "LPT-001", name: "MacBook Air", serialNumber: "C02XYZ" } },
    ]);
    tx.credential.findMany.mockResolvedValueOnce([
      { id: "cred-1", title: "Cloudflare PSPK" },
    ]);

    const res = await buildClearanceItems(tx as never, "case-1", "emp-1");

    // Pastikan passwordEnc tidak pernah dipilih pada query kredensial
    expect(tx.credential.findMany).toHaveBeenCalledWith({
      where: { picEmployeeId: "emp-1", isActive: true },
      select: { id: true, title: true },
    });

    expect(res.totalCreated).toBe(5);
    expect(res.itItemTitles).toEqual([
      "Cloudflare PSPK",
      "Akun login komputer",
      "Email kantor",
    ]);

    const rows = tx.clearanceItem.createMany.mock.calls[0]?.[0]?.data;
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          caseId: "case-1",
          source: "ASSET",
          responsible: "HR",
          refId: "asg-1",
          title: "MacBook Air (LPT-001)",
        }),
        expect.objectContaining({
          caseId: "case-1",
          source: "CREDENTIAL",
          responsible: "IT",
          refId: "cred-1",
          title: "Cloudflare PSPK",
        }),
        expect.objectContaining({
          caseId: "case-1",
          source: "ACCOUNT",
          responsible: "HR",
          refId: HRIS_ACCOUNT_REF_ID,
        }),
      ]),
    );
  });

  it("bersifat idempoten jika item checklist kasus sudah pernah dibuat", async () => {
    const tx = createTx();
    tx.clearanceItem.count.mockResolvedValueOnce(3);

    const res = await buildClearanceItems(tx as never, "case-1", "emp-1");

    expect(res).toEqual({ totalCreated: 0, itItemTitles: [] });
    expect(tx.clearanceItem.createMany).not.toHaveBeenCalled();
  });
});
