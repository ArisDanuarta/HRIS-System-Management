import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { mockSubmitPublicApplication, mockHeaders } = vi.hoisted(() => ({
  mockSubmitPublicApplication: vi.fn(),
  mockHeaders: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: mockHeaders,
}));

vi.mock("../../../../../server/services/public-intake.service", () => ({
  submitPublicApplication: mockSubmitPublicApplication,
}));

import { POST, resetPublicSubmitRateLimitForTest } from "./route";

function createRequestWithFormData(fields: Record<string, unknown>, honeypot = "") {
  const fd = new FormData();
  fd.append("payload", JSON.stringify(fields));
  fd.append("company_fax", honeypot);
  fd.append(
    "files",
    new File([Buffer.from("%PDF-1.4\n%%EOF")], "cv.pdf", { type: "application/pdf" }),
  );
  fd.append("fileCategories", "CV");
  fd.append("fileTitles", "CV Pelamar");

  return new NextRequest("http://localhost:3001/api/lamar/analis-riset/submit", {
    method: "POST",
    body: fd,
  });
}

describe("POST /api/lamar/[slug]/submit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetPublicSubmitRateLimitForTest();
    mockHeaders.mockResolvedValue(
      new Headers({
        "x-forwarded-for": "203.0.113.10",
        "user-agent": "Vitest",
      }),
    );
  });

  it("menerima kiriman publik tanpa sesi login dan meneruskan ke service", async () => {
    mockSubmitPublicApplication.mockResolvedValue({
      ok: true,
      message:
        "Terima kasih sudah berminat bergabung dengan PSPK. Tim kami akan menghubungi Anda lewat email bila ada kelanjutan.",
    });

    const req = createRequestWithFormData({
      fullName: "Siti Aminah",
      email: "siti@example.com",
      consent: true,
    });

    const res = await POST(req, { params: Promise.resolve({ slug: "analis-riset" }) });
    const body = (await res.json()) as { ok: boolean };

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(mockSubmitPublicApplication).toHaveBeenCalledTimes(1);
    expect(mockSubmitPublicApplication.mock.calls[0]?.[0]?.slug).toBe("analis-riset");
    expect(mockSubmitPublicApplication.mock.calls[0]?.[0]?.files).toHaveLength(1);
  });

  it("honeypot terisi mengembalikan sukses palsu tanpa memanggil service", async () => {
    const req = createRequestWithFormData(
      {
        fullName: "Bot Spam",
        email: "bot@spam.test",
        consent: true,
      },
      "021-555-BOT",
    );

    const res = await POST(req, { params: Promise.resolve({ slug: "analis-riset" }) });
    const body = (await res.json()) as { ok: boolean };

    expect(res.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(mockSubmitPublicApplication).not.toHaveBeenCalled();
  });

  it("membatasi percobaan berulang dari IP yang sama (HTTP 429)", async () => {
    mockSubmitPublicApplication.mockResolvedValue({
      ok: true,
      message: "ok",
    });

    for (let i = 0; i < 10; i++) {
      const req = createRequestWithFormData({ fullName: "Uji", email: "uji@example.com" }, "bot");
      const res = await POST(req, { params: Promise.resolve({ slug: "analis-riset" }) });
      expect(res.status).toBe(200);
    }

    const req11 = createRequestWithFormData({ fullName: "Uji", email: "uji@example.com" }, "bot");
    const res11 = await POST(req11, { params: Promise.resolve({ slug: "analis-riset" }) });
    expect(res11.status).toBe(429);
  });
});
