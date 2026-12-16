import { describe, expect, it, vi, afterEach } from "vitest";
import { generateSecureTemporaryPassword } from "./password.service";

describe("password.service.ts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("menghasilkan kata sandi sementara dengan prefiks Pspk& dan seluruh kelompok karakter", () => {
    const mathRandomSpy = vi.spyOn(Math, "random");
    const pwd = generateSecureTemporaryPassword();

    expect(pwd).toMatch(/^Pspk&/);
    expect(pwd.length).toBe(17); // 5 ("Pspk&") + 12 karakter acak
    const body = pwd.slice(5);
    expect(body).toMatch(/[A-Z]/);
    expect(body).toMatch(/[a-z]/);
    expect(body).toMatch(/[2-9]/);
    expect(body).toMatch(/[!@#$%^&*]/);
    expect(mathRandomSpy).not.toHaveBeenCalled();
  });
});
