import type { OffboardingStatus } from "@pspk/db";

export type OffboardingAction =
  | "MANAGER_CONFIRM"
  | "MANAGER_OBJECT"
  | "HR_APPROVE"
  | "HR_CHANGE_DATE"
  | "SUBMIT_APPROVAL"
  | "HR_DIRECT_APPROVE"
  | "FINAL_APPROVE"
  | "FINAL_RETURN"
  | "WITHDRAW_APPROVAL"
  | "CLOSE"
  | "CANCEL";

const TRANSITION_TABLE: Record<
  OffboardingStatus,
  Partial<Record<OffboardingAction, OffboardingStatus>>
> = {
  PENDING_MANAGER: {
    MANAGER_CONFIRM: "PENDING_HR",
    MANAGER_OBJECT: "PENDING_HR",
    CANCEL: "CANCELLED",
  },
  PENDING_HR: {
    HR_APPROVE: "IN_PROGRESS",
    HR_CHANGE_DATE: "PENDING_HR",
    CANCEL: "CANCELLED",
  },
  IN_PROGRESS: {
    SUBMIT_APPROVAL: "PENDING_APPROVAL",
    HR_DIRECT_APPROVE: "APPROVED",
    CANCEL: "CANCELLED",
  },
  PENDING_APPROVAL: {
    FINAL_APPROVE: "APPROVED",
    FINAL_RETURN: "IN_PROGRESS",
    WITHDRAW_APPROVAL: "IN_PROGRESS",
    CANCEL: "CANCELLED",
  },
  APPROVED: {
    CLOSE: "COMPLETED",
    CANCEL: "CANCELLED",
  },
  COMPLETED: {},
  REJECTED: {},
  CANCELLED: {},
};

/**
 * Mengembalikan status tujuan yang sah untuk pasangan (from, action),
 * atau `null` bila transisi tidak diizinkan.
 * Tidak ada aksi penolakan (REJECT) untuk pengunduran diri sesuai spesifikasi v1.3.
 */
export function canTransition(
  from: OffboardingStatus,
  action: OffboardingAction,
): OffboardingStatus | null {
  return TRANSITION_TABLE[from]?.[action] ?? null;
}
