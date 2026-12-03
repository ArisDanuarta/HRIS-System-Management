export const PSPK_WORK_EMAIL_DOMAIN = "@pspk.id";

export interface EmployeeEmailIdentity {
  workEmail?: string | null;
  personalEmail?: string | null;
}

export type EmployeeDeliveryEmailSource = "WORK" | "PERSONAL";

export interface EmployeeDeliveryEmailResult {
  email: string | null;
  source: EmployeeDeliveryEmailSource | null;
}

/**
 * Normalizes an optional email string by trimming whitespace and lowercasing;
 * returns null when empty so PostgreSQL UNIQUE indexes permit multiple null values.
 */
export function normalizeOptionalEmail(value?: string | null): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

/**
 * Checks whether an email address belongs to the official @pspk.id domain.
 */
export function isPspkWorkEmail(value?: string | null): boolean {
  const normalized = normalizeOptionalEmail(value);
  if (!normalized) return false;
  const atIdx = normalized.indexOf("@");
  return atIdx > 0 && normalized.endsWith(PSPK_WORK_EMAIL_DOMAIN);
}

/**
 * Resolves the active delivery email for an employee, preferring workEmail
 * and falling back to personalEmail when workEmail is unset.
 */
export function resolveEmployeeDeliveryEmail(
  emp: EmployeeEmailIdentity,
): EmployeeDeliveryEmailResult {
  const work = normalizeOptionalEmail(emp.workEmail);
  if (work) {
    return { email: work, source: "WORK" };
  }

  const personal = normalizeOptionalEmail(emp.personalEmail);
  if (personal) {
    return { email: personal, source: "PERSONAL" };
  }

  return { email: null, source: null };
}

/**
 * Resolves the primary login email used for Better Auth credentials (workEmail ?? personalEmail).
 */
export function resolveEmployeeLoginEmail(emp: EmployeeEmailIdentity): string | null {
  return resolveEmployeeDeliveryEmail(emp).email;
}

/**
 * Resolves the primary display/contact email for UI directories and profiles (workEmail ?? personalEmail).
 */
export function resolveEmployeeContactEmail(emp: EmployeeEmailIdentity): string | null {
  return resolveEmployeeDeliveryEmail(emp).email;
}
