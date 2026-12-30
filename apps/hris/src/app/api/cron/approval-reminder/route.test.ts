import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { NextRequest } from "next/server";

const { mockRunJob } = vi.hoisted(() => ({
  mockRunJob: vi.fn(),
}));

vi.mock("@/server/services/approval-reminder.service", () => ({
  runPendingApprovalReminderJob: mockRunJob,
}));

import { POST } from "./route";

describe("POST /api/cron/approval-reminder", () => {
  const originalSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "cron-reminder-secret";
  });

  afterAll(() => {
    process.env.CRON_SECRET = originalSecret;
  });

  it("mengembalikan 500 jika CRON_SECRET belum dikonfigurasi", async () => {
    delete process.env.CRON_SECRET;
    const req = new NextRequest("http://localhost:3001/api/cron/approval-reminder", {
      method: "POST",
    });
    expect((await POST(req)).status).toBe(500);
  });

  it("mengembalikan 401 jika header Authorization tidak valid", async () => {
    const req = new NextRequest("http://localhost:3001/api/cron/approval-reminder", {
      method: "POST",
      headers: { authorization: "Bearer wrong" },
    });
    expect((await POST(req)).status).toBe(401);
  });

  it("menjalankan pengingat pending > 2 hari dan mengembalikan ringkasan antrean", async () => {
    mockRunJob.mockResolvedValueOnce({
      todayStr: "2026-12-30",
      thresholdDays: 2,
      leaveRemindersQueued: 2,
      timesheetRemindersQueued: 1,
      offboardingRemindersQueued: 1,
      totalQueued: 4,
    });

    const req = new NextRequest("http://localhost:3001/api/cron/approval-reminder", {
      method: "POST",
      headers: { authorization: "Bearer cron-reminder-secret" },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.totalQueued).toBe(4);
  });
});
