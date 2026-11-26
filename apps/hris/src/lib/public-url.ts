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

/**
 * Menghitung base URL portal HRIS secara dinamis dari request headers (Caddy/proxy/lokal)
 * dengan fallback ke resolveAppUrl("hris") ketika dipanggil di luar konteks HTTP request (mis. email/cron).
 */
export function resolveHrisBaseUrl(reqHeaders?: HeaderLike | null): string {
  if (reqHeaders) {
    const rawForwardedHost = reqHeaders.get("x-forwarded-host")?.split(",")[0]?.trim();
    const rawHost = rawForwardedHost || reqHeaders.get("host")?.split(",")[0]?.trim();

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
  const cleanSlug = encodeURIComponent(slug.trim().replace(/^\/+/, ""));
  const baseUrl = resolveHrisBaseUrl(reqHeaders);
  return `${baseUrl}/lamar/${cleanSlug}`;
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
