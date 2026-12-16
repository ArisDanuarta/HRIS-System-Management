import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { EventEmitter } from "node:events";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("@pspk/auth", () => ({
  getSession: vi.fn(),
  getAuthContext: vi.fn(),
}));

const mockStorageExists = vi.fn();
const mockStorageGet = vi.fn();

vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    exists: mockStorageExists,
    get: mockStorageGet,
  }),
}));

import { GET } from "./route";
import { getSession, getAuthContext } from "@pspk/auth";

type MockSession = Awaited<ReturnType<typeof getSession>>;

describe("GET /api/assets/images/[...path]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function createRequest(urlPath: string): NextRequest {
    return new NextRequest(new URL(urlPath, "http://localhost:3002"));
  }

  it("harus menolak permintaan (401) jika sesi pengguna tidak ada", async () => {
    vi.mocked(getSession).mockResolvedValue(null);

    const req = createRequest("/api/assets/images/assets/images/sample.png");
    const res = await GET(req, {
      params: Promise.resolve({ path: ["assets", "images", "sample.png"] }),
    });

    expect(res.status).toBe(401);
  });

  it("harus menolak (403) jika authCtx tidak ditemukan", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-1", email: "user@pspk.id" },
      session: { id: "sess-1", userId: "user-1", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue(null);

    const req = createRequest("/api/assets/images/assets/images/sample.png");
    const res = await GET(req, {
      params: Promise.resolve({ path: ["assets", "images", "sample.png"] }),
    });

    expect(res.status).toBe(403);
  });

  it("harus menolak (400) jika terdapat path traversal '..'", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-staff", email: "staff@pspk.id" },
      session: { id: "sess-1", userId: "user-staff", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-staff",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: new Set(["sysmgmt.asset.read:own"]),
    });

    const req = createRequest("/api/assets/images/../../../etc/passwd");
    const res = await GET(req, {
      params: Promise.resolve({ path: ["..", "..", "..", "etc", "passwd"] }),
    });

    expect(res.status).toBe(400);
  });

  it("harus mengembalikan (404) jika berkas fisik tidak ditemukan di storage", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-staff", email: "staff@pspk.id" },
      session: { id: "sess-1", userId: "user-staff", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-staff",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: new Set(["sysmgmt.asset.read:own"]),
    });

    mockStorageExists.mockResolvedValue(false);

    const req = createRequest("/api/assets/images/assets/images/notfound.png");
    const res = await GET(req, {
      params: Promise.resolve({ path: ["assets", "images", "notfound.png"] }),
    });

    expect(res.status).toBe(404);
  });

  it("harus berhasil mengalirkan gambar (200) dengan header Cache-Control dan Content-Type yang sesuai", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-staff", email: "staff@pspk.id" },
      session: { id: "sess-1", userId: "user-staff", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-staff",
      employeeId: "emp-staff",
      roles: ["staff"],
      permissions: new Set(["sysmgmt.asset.read:own"]),
    });

    mockStorageExists.mockResolvedValue(true);

    const mockStream = new EventEmitter();
    setTimeout(() => {
      mockStream.emit("data", Buffer.from("image binary data"));
      mockStream.emit("end");
    }, 5);

    mockStorageGet.mockResolvedValue({
      stream: mockStream,
      size: 17,
      contentType: "image/png",
    });

    const req = createRequest("/api/assets/images/assets/images/laptop.png");
    const res = await GET(req, {
      params: Promise.resolve({ path: ["assets", "images", "laptop.png"] }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("image/png");
    expect(res.headers.get("Content-Length")).toBe("17");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=86400");
  });

  it("harus menolak (403) jika role tanpa izin RBAC sysmgmt.asset.read", async () => {
    vi.mocked(getSession).mockResolvedValue({
      user: { id: "user-no-perm", email: "noperm@pspk.id" },
      session: { id: "sess-1", userId: "user-no-perm", expiresAt: new Date() },
    } as unknown as MockSession);

    vi.mocked(getAuthContext).mockResolvedValue({
      userId: "user-no-perm",
      employeeId: "emp-1",
      roles: ["staff"],
      permissions: new Set(),
    });

    const req = createRequest("/api/assets/images/assets/images/laptop.png");
    const res = await GET(req, {
      params: Promise.resolve({ path: ["assets", "images", "laptop.png"] }),
    });

    expect(res.status).toBe(403);
  });
});
