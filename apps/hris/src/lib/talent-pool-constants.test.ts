import { describe, it, expect } from "vitest";
import {
  TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES,
  normalizeWhatsappNumber,
  buildWhatsappUrl,
} from "./talent-pool-constants";

describe("talent-pool-constants & helpers", () => {
  it("daftar putih dokumen pegawai TIDAK memuat KTP, NPWP, rekening, kontrak, penawaran, atau OTHER", () => {
    const safeList = TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES as readonly string[];
    expect(safeList).toContain("CV");
    expect(safeList).toContain("DIPLOMA");
    expect(safeList).toContain("CERTIFICATE");
    expect(safeList).toContain("EXPERIENCE_LETTER");
    expect(safeList).toContain("PREVIOUS_EMPLOYER_LETTER");

    expect(safeList).not.toContain("KTP");
    expect(safeList).not.toContain("NPWP");
    expect(safeList).not.toContain("FAMILY_CARD");
    expect(safeList).not.toContain("BANK_BOOK");
    expect(safeList).not.toContain("CONTRACT");
    expect(safeList).not.toContain("OFFER_LETTER");
    expect(safeList).not.toContain("OTHER");
  });

  it("normalizeWhatsappNumber mengubah awalan 08 menjadi 628 dan membuang karakter non-angka", () => {
    expect(normalizeWhatsappNumber("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeWhatsappNumber("+62 811 2233 4455")).toBe("6281122334455");
    expect(normalizeWhatsappNumber("123")).toBeNull();
    expect(normalizeWhatsappNumber(null)).toBeNull();
  });

  it("buildWhatsappUrl membentuk tautan wa.me yang valid", () => {
    expect(buildWhatsappUrl("08123456789", "Halo Budi")).toBe(
      "https://wa.me/628123456789?text=Halo%20Budi",
    );
  });
});
