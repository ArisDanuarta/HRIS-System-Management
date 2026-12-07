import { describe, it, expect } from "vitest";
import { PTKP_EXPLANATION_MAP } from "./tax-explanation";
import {
  PTKP_ANNUAL_AMOUNT,
  PTKP_TO_TER_CATEGORY,
  TER_A_TABLE,
  TER_B_TABLE,
  TER_C_TABLE,
  type TerCategory,
} from "../server/services/tax/ter-tables";
import type { PtkpStatus } from "@pspk/db";

const FIRST_ZERO_MAX: Record<TerCategory, number> = {
  TER_A: TER_A_TABLE[0]?.maxBruto ?? 0,
  TER_B: TER_B_TABLE[0]?.maxBruto ?? 0,
  TER_C: TER_C_TABLE[0]?.maxBruto ?? 0,
};

function formatIdInt(val: number): string {
  return val.toLocaleString("id-ID");
}

describe("tax-explanation.ts — Single Source of Truth dari ter-tables.ts", () => {
  it("menurunkan nilai PTKP tahunan, bulanan, kategori TER, dan batas 0% langsung dari ter-tables.ts", () => {
    const statuses: PtkpStatus[] = ["TK_0", "TK_1", "TK_2", "TK_3", "K_0", "K_1", "K_2", "K_3"];

    for (const status of statuses) {
      const info = PTKP_EXPLANATION_MAP[status];
      const annual = PTKP_ANNUAL_AMOUNT[status];
      const monthly = annual / 12;
      const terCat = PTKP_TO_TER_CATEGORY[status];
      const expectedTerLabel = terCat.replace("_", " ");
      const zeroMax = FIRST_ZERO_MAX[terCat];

      expect(info.terCategory).toBe(expectedTerLabel);
      expect(info.annualPtkpValue).toBe(annual);
      expect(info.zeroTaxLimitValue).toBe(zeroMax);
      expect(info.annualPtkp).toContain(formatIdInt(annual));
      expect(info.monthlyPtkp).toContain(formatIdInt(monthly));
      expect(info.zeroTaxLimit).toContain(formatIdInt(zeroMax));
    }
  });
});
