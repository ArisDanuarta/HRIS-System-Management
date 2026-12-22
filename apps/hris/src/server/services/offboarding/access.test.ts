import { describe, it, expect } from "vitest";
import { getCaseRole, assertNotSelf, getPassiveCaseViewRole } from "./access";

describe("access.ts - Resolusi Peran Per Kasus & Konflik Kepentingan", () => {
  const baseCase = {
    employeeId: "emp-owner",
    approverManagerId: "emp-mgr",
    finalApproverId: "emp-dir",
  };

  it("mengenali pemilik kasus biasa tanpa peran pemroses", () => {
    expect(
      getCaseRole({
        caseRow: baseCase,
        actorEmployeeId: "emp-owner",
        isHr: false,
      }),
    ).toEqual({
      isOwner: true,
      isManager: false,
      isFinalApprover: false,
      isHr: false,
    });
  });

  it("menolak konflik kepentingan: pemohon HR tidak boleh menjadi HR pemroses pada kasus sendiri", () => {
    expect(
      getCaseRole({
        caseRow: {
          employeeId: "emp-hr-self",
          approverManagerId: "emp-hr-self",
          finalApproverId: "emp-hr-self",
        },
        actorEmployeeId: "emp-hr-self",
        isHr: true,
      }),
    ).toEqual({
      isOwner: true,
      isManager: false,
      isFinalApprover: false,
      isHr: false,
    });
  });

  it("mengenali atasan, pengesah, dan HR lain secara akurat", () => {
    expect(
      getCaseRole({
        caseRow: baseCase,
        actorEmployeeId: "emp-mgr",
        isHr: false,
      }),
    ).toEqual({
      isOwner: false,
      isManager: true,
      isFinalApprover: false,
      isHr: false,
    });

    expect(
      getCaseRole({
        caseRow: baseCase,
        actorEmployeeId: "emp-dir",
        isHr: false,
      }),
    ).toEqual({
      isOwner: false,
      isManager: false,
      isFinalApprover: true,
      isHr: false,
    });

    expect(
      getCaseRole({
        caseRow: baseCase,
        actorEmployeeId: "emp-hr-other",
        isHr: true,
      }),
    ).toEqual({
      isOwner: false,
      isManager: false,
      isFinalApprover: false,
      isHr: true,
    });
  });

  it("mendukung HR tanpa profil employeeId untuk kasus orang lain", () => {
    expect(
      getCaseRole({
        caseRow: baseCase,
        actorEmployeeId: null,
        isHr: true,
      }),
    ).toEqual({
      isOwner: false,
      isManager: false,
      isFinalApprover: false,
      isHr: true,
    });
  });

  it("assertNotSelf menolak pelaku yang sama dengan pemilik kasus dan lolos untuk orang lain", () => {
    expect(() => assertNotSelf("emp-1", "emp-1")).toThrow(/milik Anda sendiri/i);
    expect(() => assertNotSelf("emp-1", "emp-2")).not.toThrow();
    expect(() => assertNotSelf("emp-1", null)).not.toThrow();
  });

  it("getPassiveCaseViewRole mengenali penerima pemberitahuan dan pewawancara non-pemilik tanpa konflik kepentingan", () => {
    const passiveCase = {
      employeeId: "emp-owner",
      finalApprovalNotifyEmployeeId: "emp-notify",
      exitInterviewInterviewerId: "emp-interviewer",
    };

    expect(
      getPassiveCaseViewRole({ caseRow: passiveCase, actorEmployeeId: "emp-notify" }),
    ).toEqual({ isNotifyRecipient: true, isExitInterviewer: false });

    expect(
      getPassiveCaseViewRole({ caseRow: passiveCase, actorEmployeeId: "emp-interviewer" }),
    ).toEqual({ isNotifyRecipient: false, isExitInterviewer: true });

    expect(
      getPassiveCaseViewRole({
        caseRow: {
          employeeId: "emp-self",
          finalApprovalNotifyEmployeeId: "emp-self",
          exitInterviewInterviewerId: "emp-self",
        },
        actorEmployeeId: "emp-self",
      }),
    ).toEqual({ isNotifyRecipient: false, isExitInterviewer: false });
  });
});
