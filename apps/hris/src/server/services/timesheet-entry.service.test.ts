import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  evaluateWorkDateRules,
  validateTimeRangeAndDailyLimits,
  parseEntryTimeInputs,
} from "./timesheet-entry.service";
import { requireTimesheetContext } from "./timesheet-guard";

vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Headers({ "user-agent": "Vitest" })),
}));

const mockGetSession = vi.fn();
const mockGetAuthContext = vi.fn();

vi.mock("@pspk/auth", () => ({
  getSession: (...args: unknown[]) => mockGetSession(...args),
  getAuthContext: (...args: unknown[]) => mockGetAuthContext(...args),
}));

const mockGetModuleFlags = vi.fn();
const mockGetTimesheetConfig = vi.fn();
const mockFindFirstContract = vi.fn();
const mockFindUniqueEmployee = vi.fn();

vi.mock("@pspk/db", async () => {
  const actual = await vi.importActual<typeof import("@pspk/db")>("@pspk/db");
  return {
    ...actual,
    prisma: {
      employmentContract: {
        findFirst: (...args: unknown[]) => mockFindFirstContract(...args),
      },
      employee: {
        findUnique: (...args: unknown[]) => mockFindUniqueEmployee(...args),
      },
    },
    getModuleFlags: (...args: unknown[]) => mockGetModuleFlags(...args),
    getTimesheetConfig: (...args: unknown[]) => mockGetTimesheetConfig(...args),
  };
});

describe("requireTimesheetContext (Guard Bersama)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ user: { id: "user-1", email: "freelance@pspk.id" } });
    mockGetAuthContext.mockResolvedValue({
      userId: "user-1",
      employeeId: "emp-1",
      roles: ["staff"],
      permissions: new Set(["hris.timesheet.read:own", "hris.timesheet.create:own"]),
    });
    mockGetModuleFlags.mockResolvedValue({ timesheet: true });
    mockGetTimesheetConfig.mockResolvedValue({
      cutoffDay: 20,
      backdateDays: 2,
      maxAttachmentsPerEntry: 5,
      maxAttachmentMb: 10,
      timezone: "Asia/Jakarta",
    });
    mockFindFirstContract.mockResolvedValue({ wageType: "HOURLY" });
    mockFindUniqueEmployee.mockResolvedValue({ timesheetEnabled: false });
  });

  it("menolak akses jika modul timesheet sedang dinonaktifkan", async () => {
    mockGetModuleFlags.mockResolvedValue({ timesheet: false });
    await expect(
      requireTimesheetContext({
        permission: "hris.timesheet.create:own",
        requireTimesheetAccess: true,
      }),
    ).rejects.toThrow(/dinonaktifkan/);
  });

  it("menolak akses jika pengguna tidak memiliki permission yang diminta", async () => {
    await expect(
      requireTimesheetContext({ permission: "hris.timesheet.review:team" }),
    ).rejects.toThrow();
  });

  it("mengizinkan manajer/penilai dengan izin hris.timesheet.review:team mengakses alur peninjauan", async () => {
    mockGetAuthContext.mockResolvedValueOnce({
      userId: "user-mgr",
      employeeId: "emp-mgr",
      roles: ["manager"],
      permissions: new Set(["hris.timesheet.review:team"]),
    });

    const ctx = await requireTimesheetContext({
      permission: "hris.timesheet.review:team",
    });
    expect(ctx.employeeId).toBe("emp-mgr");
  });

  it("mengizinkan akses jika pengguna memenuhi salah satu permission dalam array izin", async () => {
    mockGetAuthContext.mockResolvedValueOnce({
      userId: "user-reviewer",
      employeeId: "emp-reviewer",
      roles: ["custom_reviewer"],
      permissions: new Set(["hris.timesheet.review:team"]),
    });

    const ctx = await requireTimesheetContext({
      permission: [
        "hris.timesheet.read:own",
        "hris.timesheet.review:team",
        "hris.timesheet.read:all",
      ],
    });
    expect(ctx.employeeId).toBe("emp-reviewer");
  });

  it("menolak akses jika requireTimesheetAccess=true untuk kontrak MONTHLY tanpa flag timesheetEnabled", async () => {
    mockFindFirstContract.mockResolvedValue({ wageType: "MONTHLY" });
    mockFindUniqueEmployee.mockResolvedValue({ timesheetEnabled: false });
    await expect(
      requireTimesheetContext({
        permission: "hris.timesheet.create:own",
        requireTimesheetAccess: true,
      }),
    ).rejects.toThrow(/belum diaktifkan/i);
  });

  it("mengizinkan akses jika requireTimesheetAccess=true untuk kontrak MONTHLY dengan flag timesheetEnabled=true", async () => {
    mockFindFirstContract.mockResolvedValue({ wageType: "MONTHLY" });
    mockFindUniqueEmployee.mockResolvedValue({ timesheetEnabled: true });
    const ctx = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
      requireTimesheetAccess: true,
    });
    expect(ctx.employeeId).toBe("emp-1");
  });

  it("mengembalikan context lengkap bila modul aktif, izin valid, dan kontrak HOURLY", async () => {
    const ctx = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
      requireTimesheetAccess: true,
    });
    expect(ctx.employeeId).toBe("emp-1");
    expect(ctx.config.cutoffDay).toBe(20);
  });
});

describe("Validasi Aturan Bisnis Entri Timesheet (BR-02 s/d BR-07)", () => {
  describe("parseEntryTimeInputs", () => {
    it("menghitung durationMinutes otomatis dari startMinute dan endMinute", () => {
      const res = parseEntryTimeInputs({
        mode: "RANGE",
        startMinute: 540, // 09:00
        endMinute: 750, // 12:30
      });
      expect(res).toEqual({
        startMinute: 540,
        endMinute: 750,
        durationMinutes: 210,
      });
    });

    it("menolak rentang jam dengan endMinute <= startMinute (melewati tengah malam harus dipecah)", () => {
      expect(() =>
        parseEntryTimeInputs({
          mode: "RANGE",
          startMinute: 1380,
          endMinute: 120,
        }),
      ).toThrow(/melewati tengah malam|lebih besar/i);
    });

    it("mendukung mode DURATION dengan startMinute & endMinute null", () => {
      const res = parseEntryTimeInputs({
        mode: "DURATION",
        durationMinutes: 180,
      });
      expect(res).toEqual({
        startMinute: null,
        endMinute: null,
        durationMinutes: 180,
      });
    });
  });

  describe("evaluateWorkDateRules (Hybrid Timezone)", () => {
    // 2026-11-30T16:30:00Z => 23:30 WIB (30 Nov), 00:30 WITA / 01:30 WIT (1 Des)
    const nowInstant = new Date("2026-11-30T16:30:00.000Z");

    it("menolak tanggal masa depan di Jakarta (1 Des saat Jakarta masih 30 Nov)", () => {
      expect(() =>
        evaluateWorkDateRules({
          workDate: "2026-12-01",
          backdateDays: 2,
          clientTimeZone: "Asia/Jakarta",
          orgTimeZone: "Asia/Jakarta",
          now: nowInstant,
        }),
      ).toThrow(/masa depan/i);
    });

    it("mengizinkan tanggal 1 Des bagi staf WFH di Jayapura/Makassar saat di sana sudah lewat tengah malam", () => {
      const res = evaluateWorkDateRules({
        workDate: "2026-12-01",
        backdateDays: 2,
        clientTimeZone: "Asia/Jayapura",
        orgTimeZone: "Asia/Jakarta",
        now: nowInstant,
      });
      expect(res.isLate).toBe(false);
    });

    it("menandai isLate=true dan mewajibkan lateReason jika lebih tua dari H-2", () => {
      expect(() =>
        evaluateWorkDateRules({
          workDate: "2026-11-27", // H-3 dari 30 Nov Jakarta
          backdateDays: 2,
          clientTimeZone: "Asia/Jakarta",
          orgTimeZone: "Asia/Jakarta",
          lateReason: "",
          now: nowInstant,
        }),
      ).toThrow(/alasan keterlambatan/i);

      const okLate = evaluateWorkDateRules({
        workDate: "2026-11-27",
        backdateDays: 2,
        clientTimeZone: "Asia/Jakarta",
        orgTimeZone: "Asia/Jakarta",
        lateReason: "Baru mendapat sinyal di lokasi survei lapangan",
        now: nowInstant,
      });
      expect(okLate.isLate).toBe(true);
    });
  });

  describe("validateTimeRangeAndDailyLimits", () => {
    it("menolak rentang jam yang tumpang tindih dengan entri lain di tanggal yang sama", () => {
      expect(() =>
        validateTimeRangeAndDailyLimits({
          existingEntries: [
            { id: "e1", startMinute: 540, endMinute: 720, durationMinutes: 180 }, // 09:00-12:00
          ],
          startMinute: 660, // 11:00
          endMinute: 780, // 13:00
          durationMinutes: 120,
        }),
      ).toThrow(/tumpang tindih/i);
    });

    it("mengizinkan rentang jam yang persis bersambung (12:00 selesai, 12:00 mulai)", () => {
      expect(() =>
        validateTimeRangeAndDailyLimits({
          existingEntries: [
            { id: "e1", startMinute: 540, endMinute: 720, durationMinutes: 180 },
          ],
          startMinute: 720,
          endMinute: 900,
          durationMinutes: 180,
        }),
      ).not.toThrow();
    });

    it("menolak jika akumulasi durasi harian melebihi 1440 menit (24 jam)", () => {
      expect(() =>
        validateTimeRangeAndDailyLimits({
          existingEntries: [
            { id: "e1", startMinute: null, endMinute: null, durationMinutes: 1200 },
          ],
          startMinute: null,
          endMinute: null,
          durationMinutes: 300,
        }),
      ).toThrow(/24 jam|1440/);
    });
  });
});
