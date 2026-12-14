import { describe, expect, it } from "vitest";
import { canUseTimesheet } from "./timesheet-access";

describe("canUseTimesheet", () => {
  it("mengizinkan pegawai HOURLY meskipun timesheetEnabled bernilai false", () => {
    expect(canUseTimesheet({ wageType: "HOURLY", timesheetEnabled: false })).toBe(true);
    expect(canUseTimesheet({ wageType: "HOURLY", timesheetEnabled: null })).toBe(true);
  });

  it("menolak pegawai MONTHLY jika timesheetEnabled tidak aktif", () => {
    expect(canUseTimesheet({ wageType: "MONTHLY", timesheetEnabled: false })).toBe(false);
    expect(canUseTimesheet({ wageType: "MONTHLY", timesheetEnabled: null })).toBe(false);
    expect(canUseTimesheet({ wageType: undefined, timesheetEnabled: undefined })).toBe(false);
  });

  it("mengizinkan pegawai MONTHLY jika timesheetEnabled aktif secara eksplisit", () => {
    expect(canUseTimesheet({ wageType: "MONTHLY", timesheetEnabled: true })).toBe(true);
  });
});
