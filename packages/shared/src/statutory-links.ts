export const DEFAULT_STATUTORY_SOURCE_URLS: Record<string, string> = {
  "Perpres 64/2020": "https://peraturan.bpk.go.id/Details/137684/perpres-no-64-tahun-2020",
  "PP 44/2015": "https://peraturan.bpk.go.id/Details/5714/pp-no-44-tahun-2015",
  "PP 45/2015": "https://peraturan.bpk.go.id/Details/5715/pp-no-45-tahun-2015",
  "PP 46/2015": "https://peraturan.bpk.go.id/Details/5716/pp-no-46-tahun-2015",
  "Surat BPJS TK B/1226/022026":
    "https://peraturan.bpk.go.id/Details/5715/pp-no-45-tahun-2015",
};

/**
 * Validasi bahwa URL referensi menggunakan protokol http:// atau https:// yang aman.
 */
export function normalizeHttpUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Mengembalikan URL dokumen resmi: memprioritaskan `sourceUrl` eksplisit,
 * lalu fallback ke tautan JDIH BPK terverifikasi berdasarkan `sourceRef`.
 */
export function resolveStatutorySourceUrl(
  sourceUrl: string | null | undefined,
  sourceRef: string | null | undefined,
): string | null {
  const explicit = normalizeHttpUrl(sourceUrl);
  if (explicit) return explicit;

  const ref = sourceRef?.trim();
  if (!ref) return null;

  if (DEFAULT_STATUTORY_SOURCE_URLS[ref]) {
    return DEFAULT_STATUTORY_SOURCE_URLS[ref];
  }

  const lower = ref.toLowerCase();
  if (lower.includes("64") && lower.includes("2020")) {
    return DEFAULT_STATUTORY_SOURCE_URLS["Perpres 64/2020"] ?? null;
  }
  if (lower.includes("44") && lower.includes("2015")) {
    return DEFAULT_STATUTORY_SOURCE_URLS["PP 44/2015"] ?? null;
  }
  if ((lower.includes("45") && lower.includes("2015")) || lower.includes("1226/022026")) {
    return DEFAULT_STATUTORY_SOURCE_URLS["PP 45/2015"] ?? null;
  }
  if (lower.includes("46") && lower.includes("2015")) {
    return DEFAULT_STATUTORY_SOURCE_URLS["PP 46/2015"] ?? null;
  }

  return null;
}
