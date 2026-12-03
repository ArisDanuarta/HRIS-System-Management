import { describe, expect, it } from "vitest";
import {
  isPspkWorkEmail,
  normalizeOptionalEmail,
  resolveEmployeeContactEmail,
  resolveEmployeeDeliveryEmail,
  resolveEmployeeLoginEmail,
} from "./employee-email";

describe("employee-email helpers", () => {
  describe("normalizeOptionalEmail", () => {
    it("mengembalikan null untuk nilai null, undefined, kosong, atau hanya spasi", () => {
      expect(normalizeOptionalEmail(undefined)).toBeNull();
      expect(normalizeOptionalEmail(null)).toBeNull();
      expect(normalizeOptionalEmail("")).toBeNull();
      expect(normalizeOptionalEmail("   \t\n ")).toBeNull();
    });

    it("melakukan trim dan lowercase pada alamat email yang terisi", () => {
      expect(normalizeOptionalEmail("  Jody@PSPK.id ")).toBe("jody@pspk.id");
      expect(normalizeOptionalEmail("Kontrak.Riset@Gmail.COM")).toBe("kontrak.riset@gmail.com");
    });
  });

  describe("isPspkWorkEmail", () => {
    it("mengembalikan true hanya untuk email valid berakhiran @pspk.id", () => {
      expect(isPspkWorkEmail("Jody@PSPK.id")).toBe(true);
      expect(isPspkWorkEmail("  it@pspk.id ")).toBe(true);
      expect(isPspkWorkEmail("@pspk.id")).toBe(false);
      expect(isPspkWorkEmail("aris@notpspk.id")).toBe(false);
      expect(isPspkWorkEmail("kontrak@gmail.com")).toBe(false);
      expect(isPspkWorkEmail("")).toBe(false);
      expect(isPspkWorkEmail(null)).toBe(false);
    });
  });

  describe("resolveEmployeeDeliveryEmail", () => {
    it("memprioritaskan workEmail jika tersedia bersama personalEmail", () => {
      expect(
        resolveEmployeeDeliveryEmail({
          workEmail: " Jody@PSPK.id ",
          personalEmail: "jody@gmail.com",
        }),
      ).toEqual({
        email: "jody@pspk.id",
        source: "WORK",
      });
    });

    it("melakukan fallback ke personalEmail saat workEmail null atau kosong", () => {
      expect(
        resolveEmployeeDeliveryEmail({
          workEmail: null,
          personalEmail: " Kontrak@Gmail.com ",
        }),
      ).toEqual({
        email: "kontrak@gmail.com",
        source: "PERSONAL",
      });

      expect(
        resolveEmployeeDeliveryEmail({
          workEmail: "   ",
          personalEmail: "kontrak2@gmail.com",
        }),
      ).toEqual({
        email: "kontrak2@gmail.com",
        source: "PERSONAL",
      });
    });

    it("mengembalikan email dan source null jika keduanya tidak terisi", () => {
      expect(
        resolveEmployeeDeliveryEmail({
          workEmail: null,
          personalEmail: "  ",
        }),
      ).toEqual({
        email: null,
        source: null,
      });
    });
  });

  describe("resolveEmployeeLoginEmail & resolveEmployeeContactEmail", () => {
    it("memilih workEmail lebih dulu lalu fallback ke personalEmail atau null", () => {
      expect(
        resolveEmployeeLoginEmail({
          workEmail: "Pemantik@pspk.id ",
          personalEmail: "aris@gmail.com",
        }),
      ).toBe("pemantik@pspk.id");

      expect(
        resolveEmployeeLoginEmail({
          workEmail: null,
          personalEmail: " Kontrak@gmail.com",
        }),
      ).toBe("kontrak@gmail.com");

      expect(resolveEmployeeLoginEmail({ workEmail: "", personalEmail: null })).toBeNull();

      expect(
        resolveEmployeeContactEmail({
          workEmail: "It@PSPK.id",
          personalEmail: "it.personal@gmail.com",
        }),
      ).toBe("it@pspk.id");

      expect(
        resolveEmployeeContactEmail({
          workEmail: null,
          personalEmail: "kontrak@gmail.com",
        }),
      ).toBe("kontrak@gmail.com");

      expect(resolveEmployeeContactEmail({ workEmail: null, personalEmail: null })).toBeNull();
    });
  });
});
