import path from "node:path";

export const ALLOWED_CANDIDATE_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedCandidateMimeType = (typeof ALLOWED_CANDIDATE_MIME_TYPES)[number];

export const DEFAULT_MAX_UPLOAD_MB = 10;
export const DEFAULT_MAX_FILES_PER_APPLICATION = 6;

const MIME_EXTENSION_MAP: Record<AllowedCandidateMimeType, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Validasi magic bytes aktual di dalam buffer berkas untuk mencegah spoofing ekstensi/MIME.
 */
export function detectMagicBytesMime(buffer: Buffer): AllowedCandidateMimeType | null {
  if (buffer.length < 4) return null;

  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

/**
 * Membersihkan nama file dari karakter berbahaya, path traversal, dan membatasi panjang.
 */
export function sanitizeUploadFileName(rawName: string, fallbackExt = "pdf"): string {
  const baseName = path.basename(rawName || `berkas.${fallbackExt}`);
  const cleaned = baseName
    .replace(/[\r\n\0\t]/g, "")
    .replace(/[^a-zA-Z0-9.\-_\s]/g, "_")
    .replace(/\s+/g, "_")
    .trim();

  if (!cleaned || cleaned === "." || cleaned === "..") {
    return `berkas.${fallbackExt}`;
  }

  return cleaned.slice(0, 120);
}

export interface ValidatedUploadFile {
  safeFileName: string;
  extension: string;
  mimeType: AllowedCandidateMimeType;
  sizeBytes: number;
}

export type UploadValidationResult =
  | { ok: true; data: ValidatedUploadFile }
  | { ok: false; code: "EMPTY_FILE" | "FILE_TOO_LARGE" | "UNSUPPORTED_TYPE"; message: string };

/**
 * Validasi komprehensif berkas unggahan (ukuran, tipe MIME, dan magic bytes isi berkas).
 */
export function validateUploadedFileBuffer(params: {
  fileName: string;
  declaredMimeType: string;
  buffer: Buffer;
  maxSizeBytes?: number;
}): UploadValidationResult {
  const maxBytes = params.maxSizeBytes ?? DEFAULT_MAX_UPLOAD_MB * 1024 * 1024;

  if (!params.buffer || params.buffer.length === 0) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      message: `Berkas "${params.fileName || "tanpa nama"}" kosong dan tidak dapat diproses.`,
    };
  }

  if (params.buffer.length > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      message: `"${params.fileName}" terlalu besar. Ukuran maksimalnya ${maxMb} MB.`,
    };
  }

  const detectedMime = detectMagicBytesMime(params.buffer);
  if (!detectedMime) {
    return {
      ok: false,
      code: "UNSUPPORTED_TYPE",
      message: `"${params.fileName}" belum bisa diunggah. Gunakan format PDF, JPG, atau PNG yang valid.`,
    };
  }

  // Jika browser melaporkan MIME spesifik, pastikan selaras dengan isi berkas (kecuali octet-stream)
  if (
    params.declaredMimeType &&
    params.declaredMimeType !== "application/octet-stream" &&
    params.declaredMimeType !== detectedMime &&
    !(params.declaredMimeType === "image/jpg" && detectedMime === "image/jpeg")
  ) {
    return {
      ok: false,
      code: "UNSUPPORTED_TYPE",
      message: `Isi berkas "${params.fileName}" tidak sesuai dengan format yang dinyatakan.`,
    };
  }

  const extension = MIME_EXTENSION_MAP[detectedMime];
  const safeFileName = sanitizeUploadFileName(params.fileName, extension);

  return {
    ok: true,
    data: {
      safeFileName,
      extension,
      mimeType: detectedMime,
      sizeBytes: params.buffer.length,
    },
  };
}
