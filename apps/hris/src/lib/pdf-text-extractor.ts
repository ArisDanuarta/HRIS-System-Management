import { extractText } from "unpdf";

const DEFAULT_EXTRACTION_TIMEOUT_MS = 5000;
const DEFAULT_MAX_EXTRACTED_CHARS = 200_000;

export interface ExtractPdfTextOptions {
  timeoutMs?: number;
  maxChars?: number;
}

/**
 * Mengekstrak teks mentah dari berkas PDF untuk kebutuhan indeks pencarian CV Vault.
 * Bersifat toleran galat: mengembalikan null bila berkas bukan PDF, hasil pindaian gambar tanpa teks,
 * rusak, atau melebihi batas waktu eksekusi agar tidak pernah menggagalkan proses unggahan.
 */
export async function extractPdfTextSafe(
  buffer: Buffer,
  mimeType: string,
  options: ExtractPdfTextOptions = {},
): Promise<string | null> {
  if (mimeType !== "application/pdf" || !buffer || buffer.length < 5) {
    return null;
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_EXTRACTION_TIMEOUT_MS;
  const maxChars = options.maxChars ?? DEFAULT_MAX_EXTRACTED_CHARS;

  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const extractionPromise = extractText(new Uint8Array(buffer), { mergePages: true });
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("PDF_EXTRACTION_TIMEOUT")), timeoutMs);
    });

    const result = await Promise.race([extractionPromise, timeoutPromise]);
    const rawText = typeof result?.text === "string" ? result.text : "";

    const normalized = rawText
      .replace(/\0/g, "")
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();

    if (!normalized) {
      return null;
    }

    return normalized.length > maxChars ? normalized.slice(0, maxChars) : normalized;
  } catch (err) {
    console.warn("Ekstraksi teks PDF dilewati (fallback ke null):", err);
    return null;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
