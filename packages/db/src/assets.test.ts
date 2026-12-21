import { describe, it, expect, vi, beforeEach } from "vitest";
import { returnAssetAssignment } from "./assets";

function createTx() {
  return {
    assetAssignment: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    asset: {
      update: vi.fn(),
    },
  };
}

describe("packages/db/src/assets.ts - returnAssetAssignment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mengisi returnedAt, conditionIn, dan memperbarui Asset.status pada pengembalian pertama", async () => {
    const tx = createTx();
    const returnedAt = new Date("2026-12-21T08:00:00.000Z");

    tx.assetAssignment.findUnique.mockResolvedValueOnce({
      id: "asg-1",
      assetId: "asset-1",
      returnedAt: null,
      notes: "Dipinjam untuk riset",
      asset: { id: "asset-1", name: "MacBook Pro", status: "ASSIGNED" },
      employee: { fullName: "Nadia Putri" },
    });
    tx.assetAssignment.updateMany.mockResolvedValueOnce({ count: 1 });

    const res = await returnAssetAssignment(tx as never, {
      assignmentId: "asg-1",
      conditionIn: "Baik, lengkap dengan charger",
      nextStatus: "IN_STOCK",
      notes: "Diverifikasi saat offboarding",
      returnedAt,
    });

    expect(res.alreadyReturned).toBe(false);
    expect(res.assetId).toBe("asset-1");
    expect(res.assetName).toBe("MacBook Pro");
    expect(res.employeeName).toBe("Nadia Putri");

    expect(tx.assetAssignment.updateMany).toHaveBeenCalledWith({
      where: { id: "asg-1", returnedAt: null },
      data: {
        returnedAt,
        conditionIn: "Baik, lengkap dengan charger",
        notes: "Dipinjam untuk riset | Diverifikasi saat offboarding",
      },
    });
    expect(tx.asset.update).toHaveBeenCalledWith({
      where: { id: "asset-1" },
      data: { status: "IN_STOCK" },
    });
  });

  it("bersifat idempoten: panggilan kedua atau aset yang sudah dikembalikan mengembalikan alreadyReturned=true tanpa menimpa data", async () => {
    const tx = createTx();
    const prevReturn = new Date("2026-12-10T05:00:00.000Z");

    tx.assetAssignment.findUnique.mockResolvedValueOnce({
      id: "asg-2",
      assetId: "asset-2",
      returnedAt: prevReturn,
      conditionIn: "Baik",
      notes: null,
      asset: { id: "asset-2", name: "Monitor Dell", status: "IN_STOCK" },
      employee: { fullName: "Raka Pratama" },
    });

    const res = await returnAssetAssignment(tx as never, {
      assignmentId: "asg-2",
      conditionIn: "Rusak",
      nextStatus: "MAINTENANCE",
    });

    expect(res.alreadyReturned).toBe(true);
    expect(tx.assetAssignment.updateMany).not.toHaveBeenCalled();
    expect(tx.asset.update).not.toHaveBeenCalled();
  });

  it("mengembalikan alreadyReturned=true bila updateMany bersyarat kalah race condition (count=0)", async () => {
    const tx = createTx();

    tx.assetAssignment.findUnique.mockResolvedValueOnce({
      id: "asg-3",
      assetId: "asset-3",
      returnedAt: null,
      conditionIn: null,
      notes: null,
      asset: { id: "asset-3", name: "iPad Air", status: "ASSIGNED" },
      employee: { fullName: "Dewi" },
    });
    tx.assetAssignment.updateMany.mockResolvedValueOnce({ count: 0 });

    const res = await returnAssetAssignment(tx as never, {
      assignmentId: "asg-3",
      conditionIn: "Baik",
      nextStatus: "IN_STOCK",
    });

    expect(res.alreadyReturned).toBe(true);
    expect(tx.asset.update).not.toHaveBeenCalled();
  });

  it("melempar error bila data serah terima aset tidak ditemukan", async () => {
    const tx = createTx();
    tx.assetAssignment.findUnique.mockResolvedValueOnce(null);

    await expect(
      returnAssetAssignment(tx as never, {
        assignmentId: "asg-missing",
        conditionIn: "Baik",
        nextStatus: "IN_STOCK",
      }),
    ).rejects.toThrow("Data serah terima tidak ditemukan.");
  });
});
