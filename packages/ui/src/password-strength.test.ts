import { describe, it, expect } from "vitest";
import { evaluatePasswordStrength } from "./password-strength";

describe("password-strength.ts", () => {
  it("mengembalikan skor 0 dan isValid false ketika kata sandi masih kosong", () => {
    const res = evaluatePasswordStrength({ newPassword: "", confirmPassword: "" });
    expect(res.strength.score).toBe(0);
    expect(res.strength.label).toBe("Belum diisi");
    expect(res.isValid).toBe(false);
  });

  it("menolak kata sandi kurang dari 8 karakter atau tanpa angka/huruf besar-kecil", () => {
    const short = evaluatePasswordStrength({ newPassword: "Ab1", confirmPassword: "Ab1" });
    expect(short.criteria.minLength).toBe(false);
    expect(short.isValid).toBe(false);

    const noNumber = evaluatePasswordStrength({
      newPassword: "PasswordTanpaAngka",
      confirmPassword: "PasswordTanpaAngka",
    });
    expect(noNumber.criteria.hasNumber).toBe(false);
    expect(noNumber.isValid).toBe(false);

    const mismatch = evaluatePasswordStrength({
      newPassword: "Password123",
      confirmPassword: "Password124",
    });
    expect(mismatch.criteria.matchConfirm).toBe(false);
    expect(mismatch.isValid).toBe(false);
  });

  it("mengembalikan isValid true dan skor Kuat / Sangat kuat saat seluruh kriteria terpenuhi", () => {
    const strong = evaluatePasswordStrength({
      newPassword: "Password123",
      confirmPassword: "Password123",
    });
    expect(strong.isValid).toBe(true);
    expect(strong.strength.score).toBe(3);
    expect(strong.strength.label).toBe("Kuat");

    const veryStrong = evaluatePasswordStrength({
      newPassword: "Password123!",
      confirmPassword: "Password123!",
    });
    expect(veryStrong.isValid).toBe(true);
    expect(veryStrong.strength.score).toBe(4);
    expect(veryStrong.strength.label).toBe("Sangat kuat");
  });
});
