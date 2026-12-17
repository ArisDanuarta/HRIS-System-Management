import { describe, it, expect } from "vitest";
import {
  buildAuditChangeRows,
  formatAuditActionLabel,
  formatAuditAppLabel,
  formatAuditEntityLabel,
  formatAuditFieldLabel,
  summarizeAuditLog,
} from "./audit-humanizer";

describe("audit-humanizer", () => {
  it("menerjemahkan portal, aksi, dan entitas ke label Bahasa Indonesia", () => {
    expect(formatAuditAppLabel("sysmgmt")).toBe("System Management");
    expect(formatAuditAppLabel("hris")).toBe("HRIS");
    expect(formatAuditActionLabel("VIEW_SENSITIVE")).toBe("Akses Data Sensitif");
    expect(formatAuditActionLabel("PERMISSION_CHANGE")).toBe("Ubah Hak Akses");
    expect(formatAuditEntityLabel("SoftwareLicense")).toBe("Lisensi Perangkat Lunak");
    expect(formatAuditEntityLabel("PayrollPeriod")).toBe("Periode Penggajian");
    expect(formatAuditEntityLabel("StatutoryRate")).toBe("Tarif BPJS & Regulasi");
  });

  it("menyediakan fallback rapi untuk kode aksi atau entitas baru yang belum terdaftar", () => {
    expect(formatAuditActionLabel("CUSTOM_SYNC_JOB")).toBe("Custom Sync Job");
    expect(formatAuditEntityLabel("VendorInvoiceItem")).toBe("Vendor Invoice Item");
    expect(formatAuditFieldLabel("customScoreValue")).toBe("Custom Score Value");
  });

  it("membentuk ringkasan kalimat mudah dipahami untuk penambahan aset", () => {
    const summary = summarizeAuditLog({
      app: "sysmgmt",
      action: "CREATE",
      entityType: "Asset",
      entityId: "asset-uuid-123",
      after: {
        name: "MacBook Pro 14 M3",
        assetTag: "PSPK-IT-2026-0012",
        status: "IN_STOCK",
      },
    });

    expect(summary.headline).toBe(
      "Menambahkan Aset Inventaris: MacBook Pro 14 M3 • PSPK-IT-2026-0012",
    );
    expect(summary.appLabel).toBe("System Management");
    expect(summary.actionLabel).toBe("Tambah Data");
    expect(summary.entityLabel).toBe("Aset Inventaris");
  });

  it("menyorot kolom yang berubah pada perbandingan before vs after dan menjaga masking", () => {
    const summary = summarizeAuditLog({
      app: "sysmgmt",
      action: "UPDATE",
      entityType: "Credential",
      entityId: "550e8400-e29b-41d4-a716-446655440000",
      before: {
        title: "Cloudflare PSPK",
        isActive: true,
        passwordEnc: "[disembunyikan]",
        url: "https://dash.cloudflare.com",
      },
      after: {
        title: "Cloudflare PSPK",
        isActive: false,
        passwordEnc: "[disembunyikan]",
        url: "https://cloudflare.com",
      },
    });

    expect(summary.headline).toBe("Mengubah Akun & Kredensial: Cloudflare PSPK");
    expect(summary.changedCount).toBe(2);
    expect(summary.detailHint).toBe("2 data berubah: Status Aktif, Tautan / URL");

    const rows = buildAuditChangeRows(
      { isActive: true, passwordEnc: "[disembunyikan]", title: "A" },
      { isActive: false, passwordEnc: "[disembunyikan]", title: "A" },
    );
    expect(rows[0]?.fieldKey).toBe("isActive");
    expect(rows[0]?.changed).toBe(true);
    expect(rows[0]?.beforeDisplay).toBe("Ya");
    expect(rows[0]?.afterDisplay).toBe("Tidak");
    expect(rows.find((r) => r.fieldKey === "passwordEnc")?.afterDisplay).toBe(
      "[Disembunyikan sistem]",
    );
  });

  it("menerjemahkan riwayat perubahan pengaturan payroll dan tarif BPJS HRIS", () => {
    const summary = summarizeAuditLog({
      app: "hris",
      action: "UPDATE",
      entityType: "StatutoryRate",
      before: {
        program: "BPJS_KESEHATAN",
        party: "EMPLOYER",
        rate: 4,
        wageCap: 12000000,
      },
      after: {
        program: "BPJS_KESEHATAN",
        party: "EMPLOYER",
        rate: 4.5,
        wageCap: 14000000,
      },
    });

    expect(summary.headline).toBe(
      "Mengubah Tarif BPJS & Regulasi: BPJS_KESEHATAN • EMPLOYER",
    );
    expect(summary.changedCount).toBe(2);
    expect(summary.detailHint).toBe("2 data berubah: Tarif (%), Batas Atas Upah");
    expect(summary.changes[1]?.afterDisplay).toBe("Rp\u00a014.000.000");
  });

  it("menampilkan alasan atau metrik ekspor bila tersedia pada log tanpa diff", () => {
    const revealSummary = summarizeAuditLog({
      app: "sysmgmt",
      action: "REVEAL_PASSWORD",
      entityType: "Credential",
      after: {
        title: "Portal Bank BCA",
        reason: "Verifikasi pembayaran payroll",
      },
    });

    expect(revealSummary.headline).toBe("Membuka kata sandi Akun & Kredensial: Portal Bank BCA");
    expect(revealSummary.detailHint).toBe("Verifikasi pembayaran payroll");

    const exportSummary = summarizeAuditLog({
      app: "sysmgmt",
      action: "EXPORT",
      entityType: "AuditLog",
      after: {
        exportType: "XLSX",
        totalExported: 42,
      },
    });

    expect(exportSummary.detailHint).toBe("42 rekaman diekspor (XLSX)");
  });
});
