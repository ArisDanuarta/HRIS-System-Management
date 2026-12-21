import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockCaseFindUnique, mockUserFindMany } = vi.hoisted(() => ({
  mockCaseFindUnique: vi.fn(),
  mockUserFindMany: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    offboardingCase: { findUnique: mockCaseFindUnique },
    user: { findMany: mockUserFindMany },
  },
}));

import { generateExitClearancePdf, generateExitInterviewPdf } from "./offboarding-pdf";

const BASE_CASE = {
  id: "case-pdf-1",
  type: "RESIGNATION",
  template: "CONSULTANT",
  status: "APPROVED",
  approvalMode: "HR_DIRECT",
  submittedAt: new Date("2026-12-01T02:00:00.000Z"),
  requestedLastDate: new Date("2027-01-15T00:00:00.000Z"),
  reasonNote: "Melanjutkan studi pascasarjana.",
  feedbackLearning: "Belajar banyak mengenai riset kebijakan pendidikan.",
  feedbackImprovement: "Dokumentasi proyek dapat diseragamkan lebih awal.",
  feedbackSkippedReason: null,
  handoverSkippedReason: "Tidak ada tugas aktif karena proyek telah selesai.",
  interviewSkippedReason: null,
  managerDecidedById: "u-mgr",
  managerDecidedAt: new Date("2026-12-02T03:00:00.000Z"),
  hrDecidedById: "u-hr",
  hrDecidedAt: new Date("2026-12-03T03:00:00.000Z"),
  finalApprovedById: "u-hr",
  finalApprovedAt: new Date("2026-12-10T04:00:00.000Z"),
  finalApprovalNote: "Disetujui sesuai rapat koordinasi.",
  employee: {
    id: "emp-1",
    employeeNo: "PSPK-2024-010",
    fullName: "Nadia Putri",
    joinDate: new Date("2024-01-10T00:00:00.000Z"),
    currentDepartment: { name: "Riset Kebijakan" },
    currentPosition: { title: "Peneliti Madya" },
  },
  approverManager: {
    id: "emp-mgr",
    fullName: "Rama Wijaya",
    currentPosition: { title: "Lead Riset" },
  },
  finalApprover: null,
  handoverItems: [
    {
      id: "ho-1",
      subject: "Proyek Pemantik",
      projectLeader: "Dr. Maya",
      jobDesc: "Analisis data asesmen nasional",
      outputDetail: "Laporan akhir PDF",
      outputLocation: "Google Drive / Pemantik",
      followUp: "Review akhir tim editorial",
      status: "VERIFIED",
      receiver: { fullName: "Bagas Pratama" },
    },
  ],
  clearanceItems: [
    {
      id: "clr-1",
      source: "ASSET",
      responsible: "HR",
      title: "MacBook Pro (LPT-001)",
      detail: "Nomor seri: SN-99",
      status: "DONE",
      doneById: "u-hr",
      doneAt: new Date("2026-12-08T04:00:00.000Z"),
      note: "Kondisi baik",
    },
  ],
  exitInterview: {
    id: "int-1",
    reason: "C1_EDUCATION",
    explanation: "Meneruskan studi S2 Kebijakan Pendidikan.",
    suggestions: "Pertahankan budaya riset kolaboratif.",
    submittedAt: new Date("2026-12-07T03:00:00.000Z"),
    scheduledAt: new Date("2026-12-08T03:00:00.000Z"),
    interviewerNote: "Kandidat alumni sangat baik dan kooperatif.",
    completedAt: new Date("2026-12-08T05:00:00.000Z"),
    interviewer: { fullName: "Siti HR", currentPosition: { title: "Admin HR" } },
  },
};

describe("offboarding-pdf.ts - Generator PDF Exit Clearance & Exit Interview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCaseFindUnique.mockResolvedValue(BASE_CASE);
    mockUserFindMany.mockResolvedValue([
      { id: "u-hr", name: "Siti HR" },
      { id: "u-mgr", name: "Rama Wijaya" },
    ]);
  });

  it("generateExitClearancePdf (HR) menghasilkan buffer %PDF dengan kolom Konsultan, catatan dilewati, umpan balik, dan tanda tangan HR_DIRECT", async () => {
    const buf = await generateExitClearancePdf("case-pdf-1", "HR");
    const raw = buf.toString("latin1");

    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(raw).toContain("Nadia Putri");
    expect(raw).toContain("Project Leader");
    expect(raw).toContain("Dilewati oleh HR:");
    expect(raw).toContain("Umpan Balik");
    expect(raw).toContain("Belajar banyak mengenai riset kebijakan pendidikan.");
    expect(raw).toContain("Disahkan langsung oleh HR");
  });

  it("generateExitClearancePdf (MANAGER) TIDAK memuat bagian Umpan Balik maupun isinya", async () => {
    const buf = await generateExitClearancePdf("case-pdf-1", "MANAGER");
    const raw = buf.toString("latin1");

    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(raw).toContain("Nadia Putri");
    expect(raw).not.toContain("Umpan Balik");
    expect(raw).not.toContain("Belajar banyak mengenai riset kebijakan pendidikan.");
    expect(raw).not.toContain("Dokumentasi proyek dapat diseragamkan lebih awal.");
  });

  it("generateExitInterviewPdf menghasilkan buffer %PDF lengkap untuk HR", async () => {
    const buf = await generateExitInterviewPdf("case-pdf-1");
    const raw = buf.toString("latin1");

    expect(raw.startsWith("%PDF-")).toBe(true);
    expect(raw).toContain("EXIT INTERVIEW");
    expect(raw).toContain("C.1");
    expect(raw).toContain("Meneruskan pendidikan");
    expect(raw).toContain("Meneruskan studi S2 Kebijakan Pendidikan.");
    expect(raw).toContain("Kandidat alumni sangat baik dan kooperatif.");
  });
});
