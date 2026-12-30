import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";

const { mockProcessBatch, mockGetQuotaUsage } = vi.hoisted(() => ({
  mockProcessBatch: vi.fn(),
  mockGetQuotaUsage: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  getSmtpQuotaUsage: mockGetQuotaUsage,
}));

vi.mock("@/server/services/email-outbox.service", () => ({
  processEmailOutboxBatch: mockProcessBatch,
}));

import { POST } from "./route";

describe("POST /api/cron/email-outbox", () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "test-cron-secret";
    mockGetQuotaUsage.mockResolvedValue({
      limits: {
        totalLimit: 450,
        broadcastLimit: 300,
        reservedNonBroadcastMin: 150,
        windowHours: 24,
      },
      totalUsed: 25,
      totalRemaining: 425,
      broadcastUsed: 10,
      broadcastRemaining: 290,
      transactionalUsed: 12,
      authCriticalUsed: 3,
      transactionalRemaining: 425,
    });
  });

  afterAll(() => {
    process.env.CRON_SECRET = originalSecret;
  });

  it("mengembalikan 500 bila CRON_SECRET tidak dikonfigurasi", async () => {
    delete process.env.CRON_SECRET;
    const req = new NextRequest("http://localhost:3001/api/cron/email-outbox", {
      method: "POST",
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
  });

  it("mengembalikan 401 bila Authorization header tidak ada atau tidak cocok", async () => {
    const req1 = new NextRequest("http://localhost:3001/api/cron/email-outbox", {
      method: "POST",
    });
    expect((await POST(req1)).status).toBe(401);

    const req2 = new NextRequest("http://localhost:3001/api/cron/email-outbox", {
      method: "POST",
      headers: { authorization: "Bearer wrong-token" },
    });
    expect((await POST(req2)).status).toBe(401);
  });

  it("memproses batch outbox dan mengembalikan ringkasan beserta snapshot kuota SMTP", async () => {
    mockProcessBatch.mockResolvedValueOnce({
      claimedCount: 3,
      sentCount: 2,
      skippedCount: 1,
      retriedCount: 0,
      failedCount: 0,
      deferredByQuotaCount: 0,
      simulated: false,
    });

    const req = new NextRequest("http://localhost:3001/api/cron/email-outbox", {
      method: "POST",
      headers: { authorization: "Bearer test-cron-secret" },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.success).toBe(true);
    expect(body.sentCount).toBe(2);
    expect(body.skippedCount).toBe(1);
    expect(body.quota).toEqual({
      totalUsed: 25,
      totalLimit: 450,
      totalRemaining: 425,
      broadcastUsed: 10,
      broadcastLimit: 300,
      broadcastRemaining: 290,
    });
  });
});
