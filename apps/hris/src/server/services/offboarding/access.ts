export interface CaseAccessInput {
  caseRow: {
    employeeId: string;
    approverManagerId: string | null;
    finalApproverId: string | null;
  };
  actorEmployeeId: string | null;
  isHr: boolean;
}

export interface CaseRole {
  isOwner: boolean;
  isManager: boolean;
  isFinalApprover: boolean;
  isHr: boolean;
}

/**
 * Menentukan peran efektif pelaku terhadap satu kasus offboarding.
 * Menegakkan aturan konflik kepentingan: pemilik kasus tidak pernah dianggap sebagai
 * atasan peninjau, pengesah akhir, maupun pemroses HR pada kasusnya sendiri.
 */
export function getCaseRole(p: CaseAccessInput): CaseRole {
  const isOwner = Boolean(p.actorEmployeeId && p.actorEmployeeId === p.caseRow.employeeId);
  const isManager = Boolean(
    !isOwner &&
      p.actorEmployeeId &&
      p.caseRow.approverManagerId &&
      p.actorEmployeeId === p.caseRow.approverManagerId,
  );
  const isFinalApprover = Boolean(
    !isOwner &&
      p.actorEmployeeId &&
      p.caseRow.finalApproverId &&
      p.actorEmployeeId === p.caseRow.finalApproverId,
  );
  const isHr = Boolean(p.isHr && !isOwner);

  return {
    isOwner,
    isManager,
    isFinalApprover,
    isHr,
  };
}

/**
 * Penjaga konflik kepentingan: melempar error jika pelaku mencoba memproses kasus miliknya sendiri.
 */
export function assertNotSelf(caseEmployeeId: string, actorEmployeeId: string | null): void {
  if (actorEmployeeId && actorEmployeeId === caseEmployeeId) {
    throw new Error("Anda tidak dapat memproses kasus offboarding milik Anda sendiri.");
  }
}
