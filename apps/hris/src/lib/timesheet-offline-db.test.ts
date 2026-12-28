import { describe, it, expect, vi } from "vitest";
import {
  filterQueueByOwner,
  syncOfflineQueue,
  type OfflineTimesheetQueueItem,
} from "./timesheet-offline-db";

function makeQueueItem(overrides?: Partial<OfflineTimesheetQueueItem>): OfflineTimesheetQueueItem {
  return {
    clientId: "client-uuid-1",
    workDate: "2026-11-18",
    mode: "RANGE",
    startMinute: 540,
    endMinute: 720,
    durationMinutes: 180,
    description: "Analisis data lapangan secara luring",
    projectTag: "Riset PAUD",
    lateReason: null,
    clientTimeZone: "Asia/Jakarta",
    attachments: [],
    syncStatus: "QUEUED",
    errorMessage: null,
    retryCount: 0,
    createdAt: "2026-11-18T05:00:00.000Z",
    ...overrides,
  };
}

describe("timesheet-offline-db syncOfflineQueue", () => {
  it("menyinkronkan item antrean beserta lampiran blob lalu menghapusnya dari antrean", async () => {
    const item = makeQueueItem({
      attachments: [
        {
          tempId: "att-1",
          fileName: "bukti.jpg",
          mimeType: "image/jpeg",
          sizeBytes: 120,
          blob: new Blob(["abc"], { type: "image/jpeg" }),
        },
      ],
    });

    const createEntry = vi.fn().mockResolvedValue({ ok: true as const, data: { id: "entry-1" } });
    const uploadAttachment = vi.fn().mockResolvedValue(undefined);
    const updateItem = vi.fn().mockResolvedValue(undefined);
    const removeItem = vi.fn().mockResolvedValue(undefined);

    const summary = await syncOfflineQueue([item], {
      createEntry,
      uploadAttachment,
      updateItem,
      removeItem,
    });

    expect(summary).toEqual({ syncedCount: 1, failedCount: 0 });
    expect(updateItem).toHaveBeenCalledWith("client-uuid-1", {
      syncStatus: "SYNCING",
      errorMessage: null,
    });
    expect(uploadAttachment).toHaveBeenCalledWith("entry-1", item.attachments[0]);
    expect(removeItem).toHaveBeenCalledWith("client-uuid-1");
  });

  it("menandai item sebagai FAILED bila server menolak (mis. periode sudah terkunci) dan tidak menghapus antrean", async () => {
    const item = makeQueueItem();

    const createEntry = vi.fn().mockResolvedValue({
      ok: false as const,
      error: "Periode timesheet ini sudah disetujui atau terkunci.",
    });
    const uploadAttachment = vi.fn();
    const updateItem = vi.fn().mockResolvedValue(undefined);
    const removeItem = vi.fn();

    const summary = await syncOfflineQueue([item], {
      createEntry,
      uploadAttachment,
      updateItem,
      removeItem,
    });

    expect(summary).toEqual({ syncedCount: 0, failedCount: 1 });
    expect(removeItem).not.toHaveBeenCalled();
    expect(updateItem).toHaveBeenLastCalledWith("client-uuid-1", {
      syncStatus: "FAILED",
      errorMessage: "Periode timesheet ini sudah disetujui atau terkunci.",
      retryCount: 1,
    });
  });

  it("menyimpan sisa lampiran gagal jika entri berhasil dibuat tetapi unggah foto gagal (tetap idempoten via clientId)", async () => {
    const item = makeQueueItem({
      attachments: [
        {
          tempId: "att-ok",
          fileName: "ok.jpg",
          mimeType: "image/jpeg",
          sizeBytes: 100,
          blob: new Blob(["ok"]),
        },
        {
          tempId: "att-fail",
          fileName: "gagal.jpg",
          mimeType: "image/jpeg",
          sizeBytes: 100,
          blob: new Blob(["fail"]),
        },
      ],
    });

    const createEntry = vi.fn().mockResolvedValue({ ok: true as const, data: { id: "entry-99" } });
    const uploadAttachment = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Ukuran berkas melebihi batas."));
    const updateItem = vi.fn().mockResolvedValue(undefined);
    const removeItem = vi.fn();

    const summary = await syncOfflineQueue([item], {
      createEntry,
      uploadAttachment,
      updateItem,
      removeItem,
    });

    expect(summary).toEqual({ syncedCount: 0, failedCount: 1 });
    expect(removeItem).not.toHaveBeenCalled();
    expect(updateItem).toHaveBeenLastCalledWith(
      "client-uuid-1",
      expect.objectContaining({
        syncStatus: "FAILED",
        attachments: [item.attachments[1]],
        retryCount: 1,
      }),
    );
  });
});

describe("timesheet-offline-db filterQueueByOwner", () => {
  it("hanya mengembalikan item milik ownerEmployeeId aktif dan mengabaikan item milik akun lain atau tanpa pemilik", () => {
    const items: OfflineTimesheetQueueItem[] = [
      makeQueueItem({ clientId: "c-emp-a", ownerEmployeeId: "emp-A" }),
      makeQueueItem({ clientId: "c-emp-b", ownerEmployeeId: "emp-B" }),
      makeQueueItem({ clientId: "c-legacy" }),
    ];

    const filtered = filterQueueByOwner(items, "emp-A");

    expect(filtered.map((i) => i.clientId)).toEqual(["c-emp-a"]);
  });

  it("mengembalikan array kosong jika ownerEmployeeId kosong", () => {
    const items: OfflineTimesheetQueueItem[] = [
      makeQueueItem({ clientId: "c-emp-a", ownerEmployeeId: "emp-A" }),
    ];

    expect(filterQueueByOwner(items, "")).toEqual([]);
  });
});
