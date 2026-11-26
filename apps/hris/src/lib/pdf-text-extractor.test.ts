import { describe, it, expect } from "vitest";
import PDFDocument from "pdfkit";
import { extractPdfTextSafe } from "./pdf-text-extractor";

function generateTestPdfBuffer(textContent: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument();
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.text(textContent);
    doc.end();
  });
}

describe("pdf-text-extractor", () => {
  it("mengekstrak teks dari buffer PDF asli dengan rapi", async () => {
    const pdfBuffer = await generateTestPdfBuffer(
      "Kurikulum Merdeka - Riset Kuantitatif Stata Kemendikbudristek",
    );
    const extracted = await extractPdfTextSafe(pdfBuffer, "application/pdf");

    expect(extracted).not.toBeNull();
    expect(extracted).toContain("Kurikulum Merdeka");
    expect(extracted).toContain("Stata");
  });

  it("mengembalikan null untuk tipe non-PDF (gambar)", async () => {
    const imgBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const extracted = await extractPdfTextSafe(imgBuffer, "image/png");
    expect(extracted).toBeNull();
  });

  it("mengembalikan null tanpa melempar error untuk PDF rusak/tidak valid", async () => {
    const brokenPdf = Buffer.from("%PDF-1.4 broken binary content", "utf-8");
    const extracted = await extractPdfTextSafe(brokenPdf, "application/pdf");
    expect(extracted).toBeNull();
  });

  it("memotong hasil ekstraksi sesuai batas maxChars", async () => {
    const pdfBuffer = await generateTestPdfBuffer("KataPanjangUntukDiUjiBatasKarakter ".repeat(10));
    const extracted = await extractPdfTextSafe(pdfBuffer, "application/pdf", { maxChars: 25 });

    expect(extracted).not.toBeNull();
    expect(extracted!.length).toBeLessThanOrEqual(25);
  });
});
