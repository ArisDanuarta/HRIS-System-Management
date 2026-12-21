import { describe, it, expect } from "vitest";
import { computeMinLastDate, validateNoticeRule, NOTICE_MIN_DAYS } from "./notice-rule";

describe("notice-rule.ts - Aturan Pemberitahuan 30 Hari", () => {
  it("menghitung tanggal minimal 30 hari kalender secara akurat (termasuk lintas bulan dan tahun)", () => {
    expect(NOTICE_MIN_DAYS).toBe(30);
    expect(computeMinLastDate("2026-12-01")).toBe("2026-12-31");
    expect(computeMinLastDate("2026-12-18")).toBe("2027-01-17");
    expect(computeMinLastDate("2028-02-01")).toBe("2028-03-02"); // tahun kabisat (Feb 29 hari)
  });

  it("menolak resign 29 hari tanpa pengecualian dan menyertakan saran tanggal paling cepat", () => {
    const res = validateNoticeRule({
      type: "RESIGNATION",
      submittedOn: "2026-12-01",
      requestedLastDate: "2026-12-30",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.message).toContain("2026-12-31");
    }
  });

  it("menerima resign tepat 30 hari atau lebih", () => {
    expect(
      validateNoticeRule({
        type: "RESIGNATION",
        submittedOn: "2026-12-01",
        requestedLastDate: "2026-12-31",
      }),
    ).toEqual({ ok: true });

    expect(
      validateNoticeRule({
        type: "RESIGNATION",
        submittedOn: "2026-12-01",
        requestedLastDate: "2027-01-15",
      }),
    ).toEqual({ ok: true });
  });

  it("tidak menerapkan aturan 30 hari pada CONTRACT_END dan RETIREMENT", () => {
    expect(
      validateNoticeRule({
        type: "CONTRACT_END",
        submittedOn: "2026-12-01",
        requestedLastDate: "2026-12-05",
      }),
    ).toEqual({ ok: true });

    expect(
      validateNoticeRule({
        type: "RETIREMENT",
        submittedOn: "2026-12-01",
        requestedLastDate: "2026-12-10",
      }),
    ).toEqual({ ok: true });
  });

  it("mewajibkan alasan non-kosong pada pengecualian (waiver) HR", () => {
    const emptyWaiver = validateNoticeRule({
      type: "RESIGNATION",
      submittedOn: "2026-12-01",
      requestedLastDate: "2026-12-10",
      waiver: { reason: "   " },
    });
    expect(emptyWaiver.ok).toBe(false);

    const validWaiver = validateNoticeRule({
      type: "RESIGNATION",
      submittedOn: "2026-12-01",
      requestedLastDate: "2026-12-10",
      waiver: { reason: "Kesepakatan tertulis dengan pimpinan untuk serah terima dipercepat." },
    });
    expect(validWaiver).toEqual({ ok: true });
  });

  it("menolak format tanggal tidak valid", () => {
    const res = validateNoticeRule({
      type: "RESIGNATION",
      submittedOn: "2026-12-01",
      requestedLastDate: "2026-02-31",
    });
    expect(res.ok).toBe(false);
  });
});
