import { describe, it, expect } from "vitest";
import {
  submitResignationSchema,
  managerDecisionSchema,
  hrApproveSchema,
  handoverItemSchema,
  verifyHandoverSchema,
  feedbackSchema,
  exitInterviewEmployeeSchema,
  exitInterviewHrSchema,
  clearanceActionSchema,
  submitApprovalSchema,
  finalDecisionSchema,
  waiverSchema,
  historicalEntrySchema,
  skipRequirementSchema,
  reassignSubordinatesSchema,
} from "./offboarding.schema";

describe("offboarding.schema.ts - Validasi Zod Offboarding", () => {
  it("submitResignationSchema memvalidasi format tanggal dan batas panjang alasan", () => {
    expect(
      submitResignationSchema.safeParse({
        requestedLastDate: "2027-02-01",
        reasonNote: "Melanjutkan studi pascasarjana.",
      }).success,
    ).toBe(true);

    expect(
      submitResignationSchema.safeParse({
        requestedLastDate: "01-02-2027",
        reasonNote: "Alasan cukup panjang",
      }).success,
    ).toBe(false);

    expect(
      submitResignationSchema.safeParse({
        requestedLastDate: "2027-02-01",
        reasonNote: "ab",
      }).success,
    ).toBe(false);

    expect(
      submitResignationSchema.safeParse({
        requestedLastDate: "2027-02-01",
        reasonNote: "x".repeat(2001),
      }).success,
    ).toBe(false);
  });

  it("managerDecisionSchema mengizinkan CONFIRM tanpa catatan dan mewajibkan catatan pada OBJECT", () => {
    expect(
      managerDecisionSchema.safeParse({
        caseId: "case-1",
        decision: "CONFIRM",
      }).success,
    ).toBe(true);

    expect(
      managerDecisionSchema.safeParse({
        caseId: "case-1",
        decision: "OBJECT",
        note: "   ",
      }).success,
    ).toBe(false);

    expect(
      managerDecisionSchema.safeParse({
        caseId: "case-1",
        decision: "OBJECT",
        note: "Perlu penyesuaian jadwal serah terima proyek A.",
      }).success,
    ).toBe(true);
  });

  it("submitApprovalSchema membedakan mode DELEGATED (wajib pengesah) dan HR_DIRECT (catatan opsional)", () => {
    expect(
      submitApprovalSchema.safeParse({
        caseId: "case-1",
        mode: "DELEGATED",
        finalApproverId: "",
      }).success,
    ).toBe(false);

    expect(
      submitApprovalSchema.safeParse({
        caseId: "case-1",
        mode: "DELEGATED",
        finalApproverId: "emp-dir-1",
      }).success,
    ).toBe(true);

    expect(
      submitApprovalSchema.safeParse({
        caseId: "case-1",
        mode: "HR_DIRECT",
      }).success,
    ).toBe(true);

    expect(
      submitApprovalSchema.safeParse({
        caseId: "case-1",
        mode: "HR_DIRECT",
        note: "Pimpinan sudah menyetujui melalui rapat internal.",
        notifyEmployeeId: "emp-dir-1",
      }).success,
    ).toBe(true);
  });

  it("finalDecisionSchema mewajibkan catatan pada RETURN dan opsional pada APPROVE", () => {
    expect(
      finalDecisionSchema.safeParse({ caseId: "case-1", decision: "APPROVE" }).success,
    ).toBe(true);
    expect(
      finalDecisionSchema.safeParse({ caseId: "case-1", decision: "RETURN", note: "" }).success,
    ).toBe(false);
    expect(
      finalDecisionSchema.safeParse({
        caseId: "case-1",
        decision: "RETURN",
        note: "Mohon lengkapi dokumen serah terima proyek.",
      }).success,
    ).toBe(true);
  });

  it("memvalidasi skema serah terima, umpan balik, exit interview, fasilitas, waiver, skip, dan entri historis", () => {
    expect(
      hrApproveSchema.safeParse({
        caseId: "case-1",
        template: "CONSULTANT",
        hasServiceBond: true,
      }).success,
    ).toBe(true);

    expect(
      handoverItemSchema.safeParse({
        caseId: "case-1",
        subject: "Proyek Pemantik",
        projectLeader: "Rina",
        jobDesc: "Pengelolaan dokumentasi asesmen",
      }).success,
    ).toBe(true);

    expect(
      verifyHandoverSchema.safeParse({ itemId: "item-1", decision: "REVISION", note: "" }).success,
    ).toBe(false);
    expect(
      verifyHandoverSchema.safeParse({
        itemId: "item-1",
        decision: "REVISION",
        note: "Tautan berkas belum bisa diakses",
      }).success,
    ).toBe(true);

    expect(
      feedbackSchema.safeParse({
        caseId: "case-1",
        feedbackLearning: "Banyak belajar advokasi pendidikan.",
        feedbackImprovement: "Perlu SOP serah terima proyek yang lebih awal.",
      }).success,
    ).toBe(true);

    expect(
      exitInterviewEmployeeSchema.safeParse({
        caseId: "case-1",
        reason: "A1_CAREER",
        explanation: "Mendapat kesempatan memimpin tim riset di lembaga lain.",
      }).success,
    ).toBe(true);

    expect(
      exitInterviewEmployeeSchema.safeParse({
        caseId: "case-1",
        reason: "INVALID_CODE",
        explanation: "Penjelasan cukup panjang",
      }).success,
    ).toBe(false);

    expect(
      exitInterviewHrSchema.safeParse({
        caseId: "case-1",
        scheduledAt: "2027-01-20T09:00:00.000Z",
        interviewerId: "emp-hr-1",
        interviewerNote: "Wawancara berlangsung kondusif.",
      }).success,
    ).toBe(true);

    expect(
      clearanceActionSchema.safeParse({
        itemId: "clr-1",
        status: "DONE",
      }).success,
    ).toBe(true);

    expect(waiverSchema.safeParse({ reason: "   " }).success).toBe(false);
    expect(waiverSchema.safeParse({ reason: "Disetujui pimpinan lembaga." }).success).toBe(true);

    expect(
      skipRequirementSchema.safeParse({
        caseId: "case-1",
        requirement: "INTERVIEW",
        reason: "Pegawai tidak dapat dihubungi.",
      }).success,
    ).toBe(true);

    expect(
      historicalEntrySchema.safeParse({
        employeeId: "emp-1",
        status: "RESIGNED",
        lastWorkingDate: "2026-10-31",
      }).success,
    ).toBe(true);
  });

  it("reassignSubordinatesSchema memvalidasi bawahan wajib, deduplikasi ID, dan menolak atasan baru yang sama dengan bawahan terpilih", () => {
    const valid = reassignSubordinatesSchema.safeParse({
      caseId: "case-1",
      subordinateIds: ["emp-b1", "emp-b2", "emp-b1"],
      newManagerId: "emp-mgr-new",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.subordinateIds).toEqual(["emp-b1", "emp-b2"]);
    }

    expect(
      reassignSubordinatesSchema.safeParse({
        caseId: "case-1",
        subordinateIds: [],
        newManagerId: "emp-mgr-new",
      }).success,
    ).toBe(false);

    expect(
      reassignSubordinatesSchema.safeParse({
        caseId: "case-1",
        subordinateIds: ["emp-b1"],
        newManagerId: "   ",
      }).success,
    ).toBe(false);

    expect(
      reassignSubordinatesSchema.safeParse({
        caseId: "case-1",
        subordinateIds: ["emp-b1", "emp-b2"],
        newManagerId: "emp-b2",
      }).success,
    ).toBe(false);
  });
});
