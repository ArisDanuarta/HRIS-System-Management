import { describe, it, expect, afterEach } from "vitest";
import {
  getPublicApplyUrl,
  resolveClientPublicApplyUrl,
  resolveHrisBaseUrl,
  slugifyJobTitle,
} from "./public-url";

describe("public-url helper (Dynamic URL /lamar/[slug])", () => {
  const originalHrisUrl = process.env.HRIS_URL;

  afterEach(() => {
    if (originalHrisUrl === undefined) {
      delete process.env.HRIS_URL;
    } else {
      process.env.HRIS_URL = originalHrisUrl;
    }
  });

  it("membentuk URL lokal dari host localhost:3001 dengan http", () => {
    const headers = new Headers({ host: "localhost:3001" });
    expect(resolveHrisBaseUrl(headers)).toBe("http://localhost:3001");
    expect(getPublicApplyUrl("peneliti-kebijakan-2026", headers)).toBe(
      "http://localhost:3001/lamar/peneliti-kebijakan-2026",
    );
  });

  it("membentuk URL produksi dari x-forwarded-host & x-forwarded-proto (Caddy VPS)", () => {
    const headers = new Headers({
      host: "127.0.0.1:3001",
      "x-forwarded-host": "hris.pspk.id",
      "x-forwarded-proto": "https",
    });
    expect(getPublicApplyUrl("analis-data", headers)).toBe(
      "https://hris.pspk.id/lamar/analis-data",
    );
  });

  it("default ke https untuk domain non-loopback jika x-forwarded-proto tidak tersedia", () => {
    const headers = new Headers({ host: "hris.moonrayz.my.id" });
    expect(resolveHrisBaseUrl(headers)).toBe("https://hris.moonrayz.my.id");
  });

  it("menggunakan fallback env HRIS_URL saat dipanggil di luar konteks request (email/background)", () => {
    process.env.HRIS_URL = "https://hris.pspk.or.id/";
    expect(getPublicApplyUrl("staf-operasional")).toBe(
      "https://hris.pspk.or.id/lamar/staf-operasional",
    );
  });

  it("mengabaikan host bind container 0.0.0.0 dan fallback ke HRIS_URL", () => {
    process.env.HRIS_URL = "https://hris.pspk.id";
    const headers = new Headers({ host: "0.0.0.0:3001" });
    expect(resolveHrisBaseUrl(headers)).toBe("https://hris.pspk.id");
  });

  it("slugifyJobTitle menormalisasi judul menjadi slug URL yang aman", () => {
    expect(slugifyJobTitle("Peneliti Kebijakan Kurikulum (PKWT 2026)!")).toBe(
      "peneliti-kebijakan-kurikulum-pkwt-2026",
    );
  });

  it("resolveClientPublicApplyUrl memakai fallbackBaseOrigin dan men-encode slug", () => {
    expect(
      resolveClientPublicApplyUrl("/analis kebijakan/", "https://hris.pspk.id/"),
    ).toBe("https://hris.pspk.id/lamar/analis%20kebijakan");
  });
});
