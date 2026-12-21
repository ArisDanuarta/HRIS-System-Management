import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const { mockRunOffboardingDailyJob } = vi.hoisted(() => ({
  mockRunOffboardingDailyJob: vi.fn(),
}));

vi.mock("../../../../server/services/offboarding/daily-job", () => ({
  runOffboardingDailyJob: mockRunOffboardingDailyJob,
}));

import { POST } from "./route";

describe("POST /api/cron/offboarding-daily", () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "offboarding-cron-secret-999";
    mockRunOffboardingDailyJob.mockResolvedValue({
      todayStr: "2026-12-21",
      accessRevoked: ["case-1"],
      closed: ["case-1"],
      flagged: [],
      contractReminders: 2,
      itOverdueNotified: [],
      pendingApprovalOverdueNotified: [],
      errors: [],
    });
  });

  afterEach(() => {
    if (originalSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = originalSecret;
    }
  });

  it("mengembalikan 500 bila CRON_SECRET belum dikonfigurasi", async () => {
    delete process.env.CRON_SECRET;
    const req = new NextRequest("http://localhost:3001/api/cron/offboarding-daily", {
      method: "POST",
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
    expect(mockRunOffboardingDailyJob).not.toHaveBeenCalled();
  });

  it("mengembalikan 401 bila header Authorization kosong atau secret salah", async () => {
    const reqNoAuth = new NextRequest("http://localhost:3001/api/cron/offboarding-daily", {
      method: "POST",
    });
    expect((await POST(reqNoAuth)).status).toBe(401);

    const reqWrong = new NextRequest("http://localhost:3001/api/cron/offboarding-daily", {
      method: "POST",
      headers: { authorization: "Bearer salah-secret" },
    });
    expect((await POST(reqWrong)).status).toBe(401);
    expect(mockRunOffboardingDailyJob).not.toHaveBeenCalled();
  });

  it("mengembalikan 200 dengan ringkasan eksekusi bila Bearer CRON_SECRET valid", async () => {
    const req = new NextRequest("http://localhost:3001/api/cron/offboarding-daily", {
      method: "POST",
      headers: { authorization: "Bearer offboarding-cron-secret-999" },
    });
    const res = await POST(req);
    const body = (await res.json()) as {
      success: boolean;
      accessRevoked: string[];
      closed: string[];
      contractReminders: number;
    };

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.accessRevoked).toEqual(["case-1"]);
    expect(body.closed).toEqual(["case-1"]);
    expect(body.contractReminders).toBe(2);
    expect(mockRunOffboardingDailyJob).toHaveBeenCalledTimes(1);
  });
});
