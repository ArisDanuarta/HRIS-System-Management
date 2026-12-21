import { describe, it, expect } from "vitest";
import type { OffboardingStatus } from "@pspk/db";
import { canTransition, type OffboardingAction } from "./transitions";

describe("transitions.ts - Mesin Status Offboarding", () => {
  const validCases: Array<[OffboardingStatus, OffboardingAction, OffboardingStatus]> = [
    ["PENDING_MANAGER", "MANAGER_CONFIRM", "PENDING_HR"],
    ["PENDING_MANAGER", "MANAGER_OBJECT", "PENDING_HR"],
    ["PENDING_MANAGER", "CANCEL", "CANCELLED"],
    ["PENDING_HR", "HR_APPROVE", "IN_PROGRESS"],
    ["PENDING_HR", "HR_CHANGE_DATE", "PENDING_HR"],
    ["PENDING_HR", "CANCEL", "CANCELLED"],
    ["IN_PROGRESS", "SUBMIT_APPROVAL", "PENDING_APPROVAL"],
    ["IN_PROGRESS", "HR_DIRECT_APPROVE", "APPROVED"],
    ["IN_PROGRESS", "CANCEL", "CANCELLED"],
    ["PENDING_APPROVAL", "FINAL_APPROVE", "APPROVED"],
    ["PENDING_APPROVAL", "FINAL_RETURN", "IN_PROGRESS"],
    ["PENDING_APPROVAL", "WITHDRAW_APPROVAL", "IN_PROGRESS"],
    ["PENDING_APPROVAL", "CANCEL", "CANCELLED"],
    ["APPROVED", "CLOSE", "COMPLETED"],
    ["APPROVED", "CANCEL", "CANCELLED"],
  ];

  it.each(validCases)("mengizinkan transisi %s + %s -> %s", (from, action, expected) => {
    expect(canTransition(from, action)).toBe(expected);
  });

  const invalidCases: Array<[OffboardingStatus, OffboardingAction]> = [
    ["PENDING_MANAGER", "HR_APPROVE"],
    ["PENDING_MANAGER", "FINAL_APPROVE"],
    ["PENDING_MANAGER", "CLOSE"],
    ["PENDING_HR", "MANAGER_CONFIRM"],
    ["PENDING_HR", "FINAL_APPROVE"],
    ["PENDING_HR", "SUBMIT_APPROVAL"],
    ["IN_PROGRESS", "MANAGER_OBJECT"],
    ["IN_PROGRESS", "FINAL_APPROVE"],
    ["IN_PROGRESS", "CLOSE"],
    ["PENDING_APPROVAL", "HR_DIRECT_APPROVE"],
    ["PENDING_APPROVAL", "CLOSE"],
    ["APPROVED", "FINAL_RETURN"],
    ["APPROVED", "HR_APPROVE"],
    ["COMPLETED", "CANCEL"],
    ["COMPLETED", "CLOSE"],
    ["REJECTED", "HR_APPROVE"],
    ["CANCELLED", "HR_APPROVE"],
  ];

  it.each(invalidCases)("menolak transisi tidak valid %s + %s -> null", (from, action) => {
    expect(canTransition(from, action)).toBeNull();
  });
});
