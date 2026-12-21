import { describe, it, expect, vi, beforeEach } from "vitest";
import { getOffboardingReadiness } from "./readiness";

vi.mock("./impact", () => ({
  getOffboardingImpact: vi.fn().mockResolvedValue([]),
}));

function createReadinessDb(caseRow: unknown) {
  return {
    offboardingCase: {
      findUnique: vi.fn().mockResolvedValue(caseRow),
    },
  };
}

describe("readiness.ts - Pemeriksaan Syarat Siap Offboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("memblokir semua 4 syarat jika belum lengkap dan belum dilewati HR", async () => {
    const db = createReadinessDb({
      id: "case-1",
      feedbackLearning: null,
      feedbackImprovement: null,
      feedbackSkippedReason: null,
      interviewSkippedReason: null,
      handoverSkippedReason: null,
      handoverItems: [],
      clearanceItems: [{ status: "PENDING", title: "Laptop" }],
      exitInterview: null,
    });

    const res = await getOffboardingReadiness("case-1", db as never);
    expect(res.ready).toBe(false);
    expect(res.blocking.map((b) => b.key)).toEqual([
      "handover",
      "clearance",
      "feedback",
      "interview",
    ]);
  });

  it("memblokir serah terima bila masih ada baris belum VERIFIED dan memblokir wawancara bila baru dikirim karyawan tetapi belum diselesaikan HR", async () => {
    const db = createReadinessDb({
      id: "case-2",
      feedbackLearning: "Banyak belajar kebijakan",
      feedbackImprovement: "Perlu dokumentasi riset lebih rapi",
      feedbackSkippedReason: null,
      interviewSkippedReason: null,
      handoverSkippedReason: null,
      handoverItems: [{ status: "VERIFIED" }, { status: "SUBMITTED" }],
      clearanceItems: [{ status: "DONE", title: "Laptop" }, { status: "NOT_APPLICABLE", title: "Lisensi" }],
      exitInterview: {
        submittedAt: new Date("2026-12-20T00:00:00.000Z"),
        completedAt: null,
      },
    });

    const res = await getOffboardingReadiness("case-2", db as never);
    expect(res.ready).toBe(false);
    expect(res.blocking.map((b) => b.key)).toEqual(["handover", "interview"]);
  });

  it("menyatakan siap (ready: true) bila semua 4 syarat terpenuhi secara normal", async () => {
    const db = createReadinessDb({
      id: "case-3",
      feedbackLearning: "Pembelajaran kuat",
      feedbackImprovement: "Tingkatkan koordinasi lintas proyek",
      feedbackSkippedReason: null,
      interviewSkippedReason: null,
      handoverSkippedReason: null,
      handoverItems: [{ status: "VERIFIED" }],
      clearanceItems: [{ status: "DONE", title: "Laptop" }, { status: "NOT_APPLICABLE", title: "Akses" }],
      exitInterview: {
        submittedAt: new Date("2026-12-19T00:00:00.000Z"),
        completedAt: new Date("2026-12-20T00:00:00.000Z"),
      },
    });

    const res = await getOffboardingReadiness("case-3", db as never);
    expect(res.ready).toBe(true);
    expect(res.blocking).toEqual([]);
  });

  it("menyatakan siap (ready: true) bila serah terima, umpan balik, dan wawancara dilewati HR dengan alasan non-kosong", async () => {
    const db = createReadinessDb({
      id: "case-4",
      feedbackLearning: null,
      feedbackImprovement: null,
      feedbackSkippedReason: "Pegawai tidak dapat dihubungi sejak H-5",
      interviewSkippedReason: "Pegawai menolak wawancara keluar",
      handoverSkippedReason: "Tidak ada tugas aktif yang perlu diserahterimakan",
      handoverItems: [],
      clearanceItems: [{ status: "NOT_APPLICABLE", title: "Email kantor" }],
      exitInterview: null,
    });

    const res = await getOffboardingReadiness("case-4", db as never);
    expect(res.ready).toBe(true);
    expect(res.blocking).toEqual([]);
  });

  it("tetap memblokir bila alasan lewati hanya spasi kosong", async () => {
    const db = createReadinessDb({
      id: "case-5",
      feedbackLearning: null,
      feedbackImprovement: null,
      feedbackSkippedReason: "   ",
      interviewSkippedReason: "",
      handoverSkippedReason: "  ",
      handoverItems: [],
      clearanceItems: [],
      exitInterview: null,
    });

    const res = await getOffboardingReadiness("case-5", db as never);
    expect(res.ready).toBe(false);
    expect(res.blocking.map((b) => b.key)).toEqual(["handover", "feedback", "interview"]);
  });

  it("melempar error bila kasus tidak ditemukan", async () => {
    const db = createReadinessDb(null);
    await expect(getOffboardingReadiness("case-missing", db as never)).rejects.toThrow(
      /tidak ditemukan/i,
    );
  });
});
