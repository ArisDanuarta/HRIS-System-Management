import { describe, it, expect, vi } from "vitest";
import {
  DEFAULT_TIMESHEET_CONFIG,
  TIMESHEET_SETTING_KEYS,
  getTimesheetPeriod,
  getAvailableTimesheetPeriods,
  getTodayDateStringInTimeZone,
  resolveClientTimeZone,
  diffCalendarDays,
  getTimesheetConfig,
} from "./timesheet-period";

describe("Timesheet Period & Timezone Helpers", () => {
  describe("getTimesheetPeriod", () => {
    it("menghitung periode cutoff standar tgl 21 bulan lalu s/d tgl 20 bulan berjalan", () => {
      expect(getTimesheetPeriod(2026, 11, 20)).toEqual({
        payrollYear: 2026,
        payrollMonth: 11,
        start: "2026-10-21",
        end: "2026-11-20",
      });
    });

    it("menangani transisi lintas tahun (Januari -> Desember tahun sebelumnya)", () => {
      expect(getTimesheetPeriod(2026, 1, 20)).toEqual({
        payrollYear: 2026,
        payrollMonth: 1,
        start: "2025-12-21",
        end: "2026-01-20",
      });
    });

    it("aman saat cutoffDay = 28 pada periode Maret (bulan sebelumnya Februari non-kabisat)", () => {
      expect(getTimesheetPeriod(2026, 3, 28)).toEqual({
        payrollYear: 2026,
        payrollMonth: 3,
        start: "2026-03-01",
        end: "2026-03-28",
      });
    });

    it("aman saat cutoffDay = 28 pada periode Maret tahun kabisat (2024)", () => {
      expect(getTimesheetPeriod(2024, 3, 28)).toEqual({
        payrollYear: 2024,
        payrollMonth: 3,
        start: "2024-02-29",
        end: "2024-03-28",
      });
    });

    it("aman saat cutoffDay = 28 pada periode Februari", () => {
      expect(getTimesheetPeriod(2026, 2, 28)).toEqual({
        payrollYear: 2026,
        payrollMonth: 2,
        start: "2026-01-29",
        end: "2026-02-28",
      });
    });

    it("menolak cutoffDay di luar rentang 1..28 atau bulan tidak valid", () => {
      expect(() => getTimesheetPeriod(2026, 11, 0)).toThrow();
      expect(() => getTimesheetPeriod(2026, 11, 29)).toThrow();
      expect(() => getTimesheetPeriod(2026, 13, 20)).toThrow();
    });
  });

  describe("getAvailableTimesheetPeriods", () => {
    it("menempatkan tanggal <= cutoffDay ke periode bulan berjalan", () => {
      const periods = getAvailableTimesheetPeriods("2026-11-20", 20, 3);
      expect(periods).toHaveLength(3);
      expect(periods[0]).toEqual({
        payrollYear: 2026,
        payrollMonth: 11,
        start: "2026-10-21",
        end: "2026-11-20",
      });
      expect(periods[1]?.payrollMonth).toBe(10);
      expect(periods[2]?.payrollMonth).toBe(9);
    });

    it("menempatkan tanggal > cutoffDay ke periode bulan berikutnya (termasuk Desember -> Januari)", () => {
      const periods = getAvailableTimesheetPeriods("2026-12-21", 20, 2);
      expect(periods[0]).toEqual({
        payrollYear: 2027,
        payrollMonth: 1,
        start: "2026-12-21",
        end: "2027-01-20",
      });
      expect(periods[1]).toEqual({
        payrollYear: 2026,
        payrollMonth: 12,
        start: "2026-11-21",
        end: "2026-12-20",
      });
    });
  });

  describe("Timezone & Date Math", () => {
    it("menggunakan IANA timezone klien bila valid dan fallback ke Asia/Jakarta bila tidak valid", () => {
      expect(resolveClientTimeZone("Asia/Makassar")).toBe("Asia/Makassar");
      expect(resolveClientTimeZone("Asia/Jayapura")).toBe("Asia/Jayapura");
      expect(resolveClientTimeZone("Invalid/Zone")).toBe("Asia/Jakarta");
      expect(resolveClientTimeZone(null)).toBe("Asia/Jakarta");
    });

    it("menghitung tanggal lokal berbeda antara WIB, WITA, dan WIT saat tengah malam", () => {
      // 2026-11-30 16:30:00Z = 23:30 WIB (30 Nov), 00:30 WITA (1 Des), 01:30 WIT (1 Des)
      const utcInstant = new Date("2026-11-30T16:30:00.000Z");
      expect(getTodayDateStringInTimeZone("Asia/Jakarta", utcInstant)).toBe("2026-11-30");
      expect(getTodayDateStringInTimeZone("Asia/Makassar", utcInstant)).toBe("2026-12-01");
      expect(getTodayDateStringInTimeZone("Asia/Jayapura", utcInstant)).toBe("2026-12-01");
    });

    it("menghitung selisih hari kalender murni secara akurat", () => {
      expect(diffCalendarDays("2026-11-28", "2026-11-30")).toBe(2);
      expect(diffCalendarDays("2026-11-30", "2026-12-01")).toBe(1);
      expect(diffCalendarDays("2026-12-01", "2026-11-30")).toBe(-1);
    });
  });

  describe("getTimesheetConfig", () => {
    it("mengembalikan konfigurasi default saat database kosong", async () => {
      const mockDb = {
        systemSetting: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      };

      const config = await getTimesheetConfig(mockDb as never);
      expect(config).toEqual(DEFAULT_TIMESHEET_CONFIG);
      expect(config).toEqual({
        cutoffDay: 20,
        backdateDays: 2,
        maxAttachmentsPerEntry: 5,
        maxAttachmentMb: 10,
        timezone: "Asia/Jakarta",
      });
    });

    it("membaca konfigurasi tersimpan dari system_settings dan memvalidasi nilai aman", async () => {
      const mockDb = {
        systemSetting: {
          findMany: vi.fn().mockResolvedValue([
            { key: TIMESHEET_SETTING_KEYS.CUTOFF_DAY, value: "25" },
            { key: TIMESHEET_SETTING_KEYS.BACKDATE_DAYS, value: "3" },
            { key: TIMESHEET_SETTING_KEYS.MAX_ATTACHMENTS_PER_ENTRY, value: "4" },
            { key: TIMESHEET_SETTING_KEYS.MAX_ATTACHMENT_MB, value: "15" },
            { key: TIMESHEET_SETTING_KEYS.TIMEZONE, value: "Asia/Jakarta" },
          ]),
        },
      };

      const config = await getTimesheetConfig(mockDb as never);
      expect(config).toEqual({
        cutoffDay: 25,
        backdateDays: 3,
        maxAttachmentsPerEntry: 4,
        maxAttachmentMb: 15,
        timezone: "Asia/Jakarta",
      });
    });
  });
});
