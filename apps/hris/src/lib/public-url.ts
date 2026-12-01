import { resolveAppUrl } from "@pspk/shared";

interface HeaderLike {
  get(name: string): string | null;
}

function isLoopbackHost(host: string): boolean {
  const lower = host.toLowerCase();
  return (
    lower.startsWith("localhost") ||
    lower.startsWith("127.0.0.1") ||
    lower.startsWith("0.0.0.0") ||
    lower.startsWith("[::1]")
  );
}

function isUnroutableBindHost(host: string): boolean {
  const lower = host.toLowerCase();
  return lower === "0.0.0.0" || lower.startsWith("0.0.0.0:") || lower.startsWith("[::]");
}

/**
 * Menghitung base URL portal HRIS secara dinamis dari request headers (Caddy/proxy/lokal)
 * dengan fallback ke resolveAppUrl("hris") ketika dipanggil di luar konteks HTTP request (mis. email/cron).
 */
export function resolveHrisBaseUrl(reqHeaders?: HeaderLike | null): string {
  if (reqHeaders) {
    const rawForwardedHost = reqHeaders.get("x-forwarded-host")?.split(",")[0]?.trim();
    const rawDirectHost = reqHeaders.get("host")?.split(",")[0]?.trim();
    const rawHost =
      rawForwardedHost && !isUnroutableBindHost(rawForwardedHost)
        ? rawForwardedHost
        : rawDirectHost && !isUnroutableBindHost(rawDirectHost)
          ? rawDirectHost
          : undefined;

    if (rawHost) {
      const rawProto = reqHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
      const protocol =
        rawProto === "http" || rawProto === "https"
          ? rawProto
          : isLoopbackHost(rawHost)
            ? "http"
            : "https";

      return `${protocol}://${rawHost}`.replace(/\/+$/, "");
    }
  }

  return resolveAppUrl("hris").replace(/\/+$/, "");
}

/**
 * Menghasilkan URL lengkap form lamaran publik `/lamar/[slug]` secara dinamis
 * agar berfungsi di lokal (http://localhost:3001/lamar/...) maupun di domain hosting.
 */
export function getPublicApplyUrl(slug: string, reqHeaders?: HeaderLike | null): string {
  const cleanSlug = encodeURIComponent(slug.trim().replace(/^\/+|\/+$/g, ""));
  const baseUrl = resolveHrisBaseUrl(reqHeaders);
  return `${baseUrl}/lamar/${cleanSlug}`;
}

/**
 * Menghasilkan URL form lamaran publik di sisi client agar otomatis menyesuaikan
 * domain, protokol (http/https), dan port tempat aplikasi di-hosting saat ini.
 */
export function resolveClientPublicApplyUrl(slug: string, fallbackBaseOrigin?: string): string {
  const cleanSlug = encodeURIComponent(slug.trim().replace(/^\/+|\/+$/g, ""));
  const browserOrigin =
    typeof window !== "undefined" &&
    window.location?.origin &&
    window.location.origin !== "null"
      ? window.location.origin
      : undefined;

  const base = (browserOrigin || fallbackBaseOrigin || resolveAppUrl("hris")).replace(/\/+$/, "");
  return `${base}/lamar/${cleanSlug}`;
}

/**
 * Mengubah judul lowongan menjadi slug URL yang rapi dan aman.
 */
export function slugifyJobTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
}
