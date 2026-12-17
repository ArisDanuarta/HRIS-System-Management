import { describe, it, expect } from "vitest";
import { isSensitiveKey, maskSensitiveData } from "./audit-masking";

describe("audit-masking.ts - Masking Data Sensitif", () => {
  it("harus mendeteksi kunci sensitif dengan benar", () => {
    expect(isSensitiveKey("password")).toBe(true);
    expect(isSensitiveKey("user_token")).toBe(true);
    expect(isSensitiveKey("apiKey")).toBe(true);
    expect(isSensitiveKey("nik")).toBe(true);
    expect(isSensitiveKey("nomor_rekening")).toBe(true);
    expect(isSensitiveKey("gajiPokok")).toBe(true);
    expect(isSensitiveKey("pin")).toBe(true);
    expect(isSensitiveKey("user_pin")).toBe(true);
    expect(isSensitiveKey("bpjsKesNo")).toBe(true);
    expect(isSensitiveKey("passportKitas")).toBe(true);
    expect(isSensitiveKey("licenseKey")).toBe(true);
    expect(isSensitiveKey("grossAmount")).toBe(true);
    expect(isSensitiveKey("net_amount")).toBe(true);
    expect(isSensitiveKey("pph21")).toBe(true);
    expect(isSensitiveKey("hourlyRate")).toBe(true);
    expect(isSensitiveKey("isPinned")).toBe(false);
    expect(isSensitiveKey("pinned")).toBe(false);
    expect(isSensitiveKey("title")).toBe(false);
    expect(isSensitiveKey("name")).toBe(false);
  });

  it("harus menyamarkan nilai sensitif dalam payload bersarang", () => {
    const rawPayload = {
      username: "aris",
      isPinned: true,
      pin: "123456",
      password: "SuperSecretPassword123!",
      employee: {
        nik: "1234567890123456",
        name: "Aris Danuarta",
        bankAccount: "987654321",
        salary: 15000000,
        bpjsKesNo: "000123456789",
        grossAmount: 20000000,
        hourlyRate: 250000,
      },
      metadata: {
        ip: "192.168.1.1",
        auth_secret: "jwt-secret-xyz",
        licenseKey: "XXXX-YYYY-ZZZZ",
      },
    };

    const masked = maskSensitiveData(rawPayload) as typeof rawPayload;

    expect(masked.username).toBe("aris");
    expect(masked.isPinned).toBe(true);
    expect(masked.pin).toBe("[disembunyikan]");
    expect(masked.password).toBe("[disembunyikan]");
    expect(masked.employee.name).toBe("Aris Danuarta");
    expect(masked.employee.nik).toBe("[disembunyikan]");
    expect(masked.employee.bankAccount).toBe("[disembunyikan]");
    expect(masked.employee.salary).toBe("[disembunyikan]");
    expect(masked.employee.bpjsKesNo).toBe("[disembunyikan]");
    expect(masked.employee.grossAmount).toBe("[disembunyikan]");
    expect(masked.employee.hourlyRate).toBe("[disembunyikan]");
    expect(masked.metadata.ip).toBe("192.168.1.1");
    expect((masked.metadata as Record<string, unknown>).auth_secret).toBe("[disembunyikan]");
    expect((masked.metadata as Record<string, unknown>).licenseKey).toBe("[disembunyikan]");
  });
});
