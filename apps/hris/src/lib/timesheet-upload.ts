import crypto from "node:crypto";
import path from "node:path";
import { detectMagicBytesMime, sanitizeUploadFileName } from "./upload-validation";

export type AllowedTimesheetMime =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "application/pdf"
  | "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  | "text/csv";

export interface ValidatedTimesheetFile {
  safeFileName: string;
  extension: string;
  mimeType: AllowedTimesheetMime;
  attachmentType: "IMAGE" | "FILE";
  sizeBytes: number;
  sha256: string;
}

export type TimesheetUploadValidationResult =
  | { ok: true; data: ValidatedTimesheetFile }
  | { ok: false; code: "EMPTY_FILE" | "FILE_TOO_LARGE" | "UNSUPPORTED_TYPE"; message: string };

const ZIP_XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const ZIP_DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function isZipMagicBytes(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

function isLikelyUtf8Csv(buffer: Buffer): boolean {
  if (buffer.length === 0) return false;
  // Tolak binary executable atau file dengan NUL byte
  for (let i = 0; i < Math.min(buffer.length, 4096); i++) {
    const b = buffer[i]!;
    if (b === 0x00) return false;
    if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) {
      return false;
    }
  }
  return true;
}

/**
 * Memvalidasi berkas bukti kerja timesheet (gambar, PDF, XLSX, DOCX, CSV)
 * memakai inspeksi magic bytes aktual di server.
 */
export function validateTimesheetEvidenceBuffer(params: {
  fileName: string;
  declaredMimeType: string;
  buffer: Buffer;
  maxSizeBytes?: number;
}): TimesheetUploadValidationResult {
  const maxBytes = params.maxSizeBytes ?? 10 * 1024 * 1024;

  if (!params.buffer || params.buffer.length === 0) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      message: `Berkas "${params.fileName || "tanpa nama"}" kosong.`,
    };
  }

  if (params.buffer.length > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      message: `"${params.fileName}" melebihi batas ukuran maksimal ${maxMb} MB.`,
    };
  }

  const ext = path.extname(params.fileName || "").toLowerCase();
  const baseMagic = detectMagicBytesMime(params.buffer);

  let detectedMime: AllowedTimesheetMime | null = null;
  let extension = "";
  let attachmentType: "IMAGE" | "FILE" = "FILE";

  if (baseMagic) {
    detectedMime = baseMagic;
    if (baseMagic === "image/jpeg") {
      extension = "jpg";
      attachmentType = "IMAGE";
    } else if (baseMagic === "image/png") {
      extension = "png";
      attachmentType = "IMAGE";
    } else if (baseMagic === "image/webp") {
      extension = "webp";
      attachmentType = "IMAGE";
    } else {
      extension = "pdf";
      attachmentType = "FILE";
    }
  } else if (isZipMagicBytes(params.buffer) && (ext === ".xlsx" || ext === ".docx")) {
    detectedMime = ext === ".xlsx" ? ZIP_XLSX_MIME : ZIP_DOCX_MIME;
    extension = ext.slice(1);
    attachmentType = "FILE";
  } else if (ext === ".csv" && isLikelyUtf8Csv(params.buffer)) {
    detectedMime = "text/csv";
    extension = "csv";
    attachmentType = "FILE";
  }

  if (!detectedMime) {
    return {
      ok: false,
      code: "UNSUPPORTED_TYPE",
      message: `"${params.fileName}" tidak didukung. Gunakan JPG, PNG, WebP, PDF, XLSX, DOCX, atau CSV yang valid.`,
    };
  }

  const safeFileName = sanitizeUploadFileName(params.fileName, extension);
  const sha256 = crypto.createHash("sha256").update(params.buffer).digest("hex");

  return {
    ok: true,
    data: {
      safeFileName,
      extension,
      mimeType: detectedMime,
      attachmentType,
      sizeBytes: params.buffer.length,
      sha256,
    },
  };
}
