import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "x-forwarded-for": "192.168.1.50" })),
}));

vi.mock("@pspk/auth", () => ({
  getSession: vi.fn(),
  getAuthContext: vi.fn(),
}));

vi.mock("@pspk/db", () => ({
  writeAudit: vi.fn(async () => {}),
}));

const mockStoragePut = vi.fn();

vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    put: mockStoragePut,
  }),
}));

import { POST, isValidImageMagicBytes } from "./route";
import { getSession, getAuthContext } from "@pspk/auth";
import { writeAudit } from "@pspk/db";

type MockSession = Awaited<ReturnType<typeof getSession>>;

describe("POST /api/assets/upload-image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("isValidImageMagicBytes unit helper", () => {
    it("harus memvalidasi magic bytes JPEG secara tepat", () => {
      const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
      expect(isValidImageMagicBytes(validJpeg, "image/jpeg")).toBe(true);
      expect(isValidImageMagicBytes(validJpeg, "image/png")).toBe(false);
    });

    it("harus memvalidasi magic bytes PNG secara tepat", () => {
      const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
      expect(isValidImageMagicBytes(validPng, "image/png")).toBe(true);
      expect(isValidImageMagicBytes(validPng, "image/jpeg")).toBe(false);
    });

    it("harus menolak buffer yang terlalu pendek (< 12 byte)", () => {
      const shortBuf = Buffer.from([0xff, 0xd8, 0xff]);
      expect(isValidImageMagicBytes(shortBuf, "image/jpeg")).toBe(false);
    });
  });

  it("harus menolak permintaan (401) jika sesi pengguna tidak ada", async () => {
    vi.mocked(getSession).mockResolvedValue(null);

    const req = new NextRequest("http://localhost:3002/api/assets/upload-image", {
      method: "POST",
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toContain("Sesi tidak valid");
  });

  it("harus menolak (403) jika pengguna tidak memiliki izin write aset", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-staff-1", email: "staff@pspk.id", name: "Staff Biasa" },
      session: { id: "sess-1", userId: "user-staff-1", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-staff-1",
      employeeId: "emp-staff-1",
      roles: ["staff"],
      permissions: new Set(["sysmgmt.asset.read:own"]),
    });

    const req = new NextRequest("http://localhost:3002/api/assets/upload-image", {
      method: "POST",
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain("Akses ditolak");
  });

  it("harus menolak (400) jika berkas tidak disertakan pada form data", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-it-1", email: "it@pspk.id", name: "Admin IT" },
      session: { id: "sess-it", userId: "user-it-1", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-it-1",
      employeeId: null,
      roles: ["admin_it"],
      permissions: new Set(["sysmgmt.asset.write:all"]),
    });

    const formData = new FormData();
    const req = new NextRequest("http://localhost:3002/api/assets/upload-image", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Berkas gambar tidak ditemukan");
  });

  it("harus menolak (400) jika ukuran berkas melebihi batas 3 MB", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-it-1", email: "it@pspk.id", name: "Admin IT" },
      session: { id: "sess-it", userId: "user-it-1", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-it-1",
      employeeId: null,
      roles: ["admin_it"],
      permissions: new Set(["sysmgmt.asset.write:all"]),
    });

    const oversizedBuffer = Buffer.alloc(3.5 * 1024 * 1024);
    const oversizedBlob = new Blob([oversizedBuffer], { type: "image/png" });
    const formData = new FormData();
    formData.append("file", oversizedBlob, "large.png");

    const req = new NextRequest("http://localhost:3002/api/assets/upload-image", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("melebihi batas maksimum 3 MB");
  });

  it("harus menolak (400) jika tipe berkas bukan JPG, PNG, atau WebP (misal PDF)", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-it-1", email: "it@pspk.id", name: "Admin IT" },
      session: { id: "sess-it", userId: "user-it-1", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-it-1",
      employeeId: null,
      roles: ["admin_it"],
      permissions: new Set(["sysmgmt.asset.write:all"]),
    });

    const pdfBlob = new Blob([Buffer.from("%PDF-1.4...")], { type: "application/pdf" });
    const formData = new FormData();
    formData.append("file", pdfBlob, "manual.pdf");

    const req = new NextRequest("http://localhost:3002/api/assets/upload-image", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Format berkas tidak didukung");
  });

  it("harus menolak (400) jika magic bytes tidak cocok dengan ekstensi gambar", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-it-1", email: "it@pspk.id", name: "Admin IT" },
      session: { id: "sess-it", userId: "user-it-1", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-it-1",
      employeeId: null,
      roles: ["admin_it"],
      permissions: new Set(["sysmgmt.asset.write:all"]),
    });

    const fakePng = new Blob([Buffer.from("Ini teks biasa pura-pura PNG")], { type: "image/png" });
    const formData = new FormData();
    formData.append("file", fakePng, "fake.png");

    const req = new NextRequest("http://localhost:3002/api/assets/upload-image", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Validasi biner berkas gagal");
  });

  it("harus berhasil (200) mengunggah foto PNG yang valid dan mencatat audit log", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-it-1", email: "it@pspk.id", name: "Admin IT" },
      session: { id: "sess-it", userId: "user-it-1", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-it-1",
      employeeId: null,
      roles: ["admin_it"],
      permissions: new Set(["sysmgmt.asset.write:all"]),
    });

    mockStoragePut.mockResolvedValue({
      key: "assets/images/mock_key.png",
      size: 16,
      sha256: "mock-hash",
    });

    const validPngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const validPngBlob = new Blob([validPngBytes], { type: "image/png" });
    const formData = new FormData();
    formData.append("file", validPngBlob, "laptop.png");

    const req = new NextRequest("http://localhost:3002/api/assets/upload-image", {
      method: "POST",
      body: formData,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.key).toMatch(/^assets\/images\/.*\.png$/);
    expect(json.url).toMatch(/^\/api\/assets\/images\/assets\/images\/.*\.png$/);

    expect(mockStoragePut).toHaveBeenCalledTimes(1);
    expect(writeAudit).toHaveBeenCalledTimes(1);
  });

  it("harus menolak (403) jika role admin_it tidak memiliki izin RBAC sysmgmt.asset.write:all", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-it-noperm", email: "it@pspk.id", name: "Admin IT" },
      session: { id: "sess-it", userId: "user-it-noperm", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-it-noperm",
      employeeId: null,
      roles: ["admin_it"],
      permissions: new Set(["sysmgmt.asset.read:all"]),
    });

    const req = new NextRequest("http://localhost:3002/api/assets/upload-image", {
      method: "POST",
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
  });
});
