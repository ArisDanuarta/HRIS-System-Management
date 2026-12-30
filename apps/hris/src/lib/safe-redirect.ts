const BLOCKED_NEXT_PREFIXES = [
  "/login",
  "/lupa-kata-sandi",
  "/reset-kata-sandi",
  "/ganti-password-wajib",
  "/api/",
] as const;

/**
 * Sanitizes a post-login redirect path to strictly allow relative internal portal routes
 * and prevent open-redirect or auth redirect loops.
 */
export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = "/",
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\r\n\0]/.test(trimmed)
  ) {
    return fallback;
  }

  const lower = trimmed.toLowerCase();
  for (const prefix of BLOCKED_NEXT_PREFIXES) {
    if (lower === prefix || lower.startsWith(`${prefix}?`) || lower.startsWith(`${prefix}/`)) {
      return fallback;
    }
  }

  return trimmed;
}

/**
 * Builds a safe `/login` URL that preserves the requested deep link path in `?next=...`.
 */
export function buildLoginRedirectUrl(requestedPath: string | null | undefined): string {
  const safePath = sanitizeNextPath(requestedPath, "");
  if (!safePath || safePath === "/") {
    return "/login";
  }
  return `/login?next=${encodeURIComponent(safePath)}`;
}
