import { describe, it, expect } from "vitest";
import {
  detectMagicBytesMime,
  sanitizeUploadFileName,
  validateUploadedFileBuffer,
} from "./upload-validation";

describe("upload-validation helper", () => {
  const validPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj", "utf-8");
  const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  const validJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

  it("mendeteksi magic bytes PDF, PNG, dan JPEG dengan akurat", () => {
    expect(detectMagicBytesMime(validPdf)).toBe("application/pdf");
    expect(detectMagicBytesMime(validPng)).toBe("image/png");
    expect(detectMagicBytesMime(validJpg)).toBe("image/jpeg");
    expect(detectMagicBytesMime(Buffer.from("<html>fake</html>"))).toBeNull();
  });

  it("menolak file .pdf palsu (spoofing teks/HTML dengan MIME application/pdf)", () => {
    const res = validateUploadedFileBuffer({
      fileName: "cv-palsu.pdf",
      declaredMimeType: "application/pdf",
      buffer: Buffer.from("<script>alert(1)</script>"),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("UNSUPPORTED_TYPE");
    }
  });

  it("menolak berkas melebihi batas ukuran", () => {
    const res = validateUploadedFileBuffer({
      fileName: "cv-besar.pdf",
      declaredMimeType: "application/pdf",
      buffer: validPdf,
      maxSizeBytes: 10,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("FILE_TOO_LARGE");
    }
  });

  it("membersihkan path traversal dan karakter kontrol pada nama file", () => {
    expect(sanitizeUploadFileName("../../etc/passwd\r\n.pdf")).toBe("passwd_.pdf");
  });

  it("meloloskan PDF valid dan mengembalikan metadata bersih", () => {
    const res = validateUploadedFileBuffer({
      fileName: "CV Budi Santoso.pdf",
      declaredMimeType: "application/pdf",
      buffer: validPdf,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.mimeType).toBe("application/pdf");
      expect(res.data.extension).toBe("pdf");
      expect(res.data.safeFileName).toBe("CV_Budi_Santoso.pdf");
    }
  });
});
