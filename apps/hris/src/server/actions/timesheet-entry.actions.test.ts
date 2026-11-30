import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createTimesheetEntryAction,
  updateTimesheetEntryAction,
  deleteTimesheetEntryAction,
} from "./timesheet.actions";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

const mockRequireTimesheetContext = vi.fn();
vi.mock("@/server/services/timesheet-guard", () => ({
  requireTimesheetContext: (...args: unknown[]) => mockRequireTimesheetContext(...args),
}));

vi.mock("@/server/services/notification.service", () => ({
  createNotification: vi.fn(),
}));

const mockEntryFindUnique = vi.fn();
const mockEntryFindMany = vi.fn();
const mockEntryCreate = vi.fn();
const mockEntryUpdate = vi.fn();
const mockEntryDelete = vi.fn();
const mockSubmissionFindFirst = vi.fn();
const mockWriteAudit = vi.fn();
const mockStorageDelete = vi.fn();

vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    delete: (...args: unknown[]) => mockStorageDelete(...args),
  }),
}));

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  const prismaObj = {
    timesheetEntry: {
      findUnique: (...args: unknown[]) => mockEntryFindUnique(...args),
      findMany: (...args: unknown[]) => mockEntryFindMany(...args),
      create: (...args: unknown[]) => mockEntryCreate(...args),
      update: (...args: unknown[]) => mockEntryUpdate(...args),
      delete: (...args: unknown[]) => mockEntryDelete(...args),
    },
    timesheetSubmission: {
      findFirst: (...args: unknown[]) => mockSubmissionFindFirst(...args),
    },
    $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prismaObj)),
  };
  return {
    ...actual,
    prisma: prismaObj,
    writeAudit: (...args: unknown[]) => mockWriteAudit(...args),
  };
});

describe("timesheet.actions.ts — Entri Harian v2", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T05:00:00.000Z")); // 12:00 WIB on 2026-11-30

    mockRequireTimesheetContext.mockResolvedValue({
      userId: "user-1",
      email: "staf@pspk.id",
      employeeId: "emp-1",
      config: {
        cutoffDay: 20,
        backdateDays: 2,
        maxAttachmentsPerEntry: 5,
        maxAttachmentMb: 10,
        timezone: "Asia/Jakarta",
      },
      ip: "127.0.0.1",
      userAgent: "Vitest",
    });
    mockEntryFindUnique.mockResolvedValue(null);
    mockEntryFindMany.mockResolvedValue([]);
    mockSubmissionFindFirst.mockResolvedValue(null);
    mockWriteAudit.mockResolvedValue({});
  });

  it("createTimesheetEntryAction mengembalikan entri yang sudah ada bila clientId duplikat (idempoten)", async () => {
    mockEntryFindUnique.mockResolvedValue({
      id: "entry-existing-1",
      employeeId: "emp-1",
      workDate: new Date("2026-11-30T00:00:00.000Z"),
      durationMinutes: 120,
    });

    const res = await createTimesheetEntryAction({
      workDate: "2026-11-30",
      mode: "DURATION",
      durationMinutes: 120,
      description: "Analisis data survei lapangan",
      clientId: "offline-uuid-123",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.id).toBe("entry-existing-1");
    }
    expect(mockEntryCreate).not.toHaveBeenCalled();
  });

  it("createTimesheetEntryAction menyimpan entri valid dan mencatat audit log", async () => {
    mockEntryCreate.mockResolvedValue({
      id: "entry-new-1",
      workDate: new Date("2026-11-30T00:00:00.000Z"),
      startMinute: 540,
      endMinute: 720,
      durationMinutes: 180,
      isLate: false,
    });

    const res = await createTimesheetEntryAction({
      workDate: "2026-11-30",
      mode: "RANGE",
      startMinute: 540,
      endMinute: 720,
      description: "Menyusun draf instrumen evaluasi",
      clientId: "uuid-new-1",
    });

    expect(res.ok).toBe(true);
    expect(mockEntryCreate).toHaveBeenCalledTimes(1);
    expect(mockWriteAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "CREATE",
        entityType: "TimesheetEntry",
      }),
    );
  });

  it("updateTimesheetEntryAction menolak perubahan entri yang sudah terkunci oleh pengajuan PENDING", async () => {
    mockEntryFindUnique.mockResolvedValue({
      id: "entry-1",
      employeeId: "emp-1",
      workDate: new Date("2026-11-18T00:00:00.000Z"),
      submissionId: "sub-1",
      submission: { id: "sub-1", status: "PENDING" },
    });

    const res = await updateTimesheetEntryAction("entry-1", {
      workDate: "2026-11-18",
      mode: "DURATION",
      durationMinutes: 60,
      description: "Mencoba ubah diam-diam",
    });

    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/terkunci/i);
    expect(mockEntryUpdate).not.toHaveBeenCalled();
  });

  it("deleteTimesheetEntryAction menghapus file storage terkait saat entri dihapus", async () => {
    mockEntryFindUnique.mockResolvedValue({
      id: "entry-2",
      employeeId: "emp-1",
      workDate: new Date("2026-11-30T00:00:00.000Z"),
      durationMinutes: 60,
      submissionId: null,
      submission: null,
      attachments: [
        { id: "att-1", storageKey: "timesheet-evidence/emp-1/entry-2/file.png" },
      ],
    });
    mockEntryDelete.mockResolvedValue({});

    const res = await deleteTimesheetEntryAction("entry-2");

    expect(res.ok).toBe(true);
    expect(mockEntryDelete).toHaveBeenCalledWith({ where: { id: "entry-2" } });
    expect(mockStorageDelete).toHaveBeenCalledWith("timesheet-evidence/emp-1/entry-2/file.png");
  });
});
