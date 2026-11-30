import { describe, it, expect } from "vitest";
import { validateTimesheetEvidenceBuffer } from "./timesheet-upload";

describe("validateTimesheetEvidenceBuffer", () => {
  it("menerima berkas PNG valid dengan magic bytes benar", () => {
    const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const res = validateTimesheetEvidenceBuffer({
      fileName: "bukti-kerja.png",
      declaredMimeType: "image/png",
      buffer: pngBuffer,
      maxSizeBytes: 10 * 1024 * 1024,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.attachmentType).toBe("IMAGE");
      expect(res.data.mimeType).toBe("image/png");
      expect(res.data.sha256).toHaveLength(64);
    }
  });

  it("menerima berkas XLSX valid dengan ZIP header PK\\x03\\x04", () => {
    const xlsxBuffer = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00]);
    const res = validateTimesheetEvidenceBuffer({
      fileName: "rekap-data.xlsx",
      declaredMimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: xlsxBuffer,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.attachmentType).toBe("FILE");
      expect(res.data.extension).toBe("xlsx");
    }
  });

  it("menolak executable atau file palsu yang diganti ekstensi menjadi .pdf atau .csv", () => {
    const exeBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]); // MZ header
    const resPdf = validateTimesheetEvidenceBuffer({
      fileName: "palsu.pdf",
      declaredMimeType: "application/pdf",
      buffer: exeBuffer,
    });
    expect(resPdf.ok).toBe(false);

    const resCsv = validateTimesheetEvidenceBuffer({
      fileName: "palsu.csv",
      declaredMimeType: "text/csv",
      buffer: exeBuffer,
    });
    expect(resCsv.ok).toBe(false);
  });

  it("menolak file melebihi batas ukuran", () => {
    const bigBuffer = Buffer.alloc(2 * 1024 * 1024, 0x41);
    const res = validateTimesheetEvidenceBuffer({
      fileName: "besar.csv",
      declaredMimeType: "text/csv",
      buffer: bigBuffer,
      maxSizeBytes: 1024 * 1024,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("FILE_TOO_LARGE");
    }
  });
});
