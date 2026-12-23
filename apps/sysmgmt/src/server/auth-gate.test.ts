import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@pspk/auth", () => ({
  authHandlers: {
    GET: vi.fn(),
    POST: vi.fn(),
  },
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    userRole: {
      findFirst: vi.fn(),
    },
    session: {
      deleteMany: vi.fn(),
    },
  },
  writeAudit: vi.fn(async () => {}),
}));

import { prisma, writeAudit } from "@pspk/db";
import {
  createSysmgmtAuthPostHandler,
  SYSMGMT_ACCESS_DENIED_CODE,
  SYSMGMT_ACCESS_DENIED_MESSAGE,
} from "./auth-gate";

describe("createSysmgmtAuthPostHandler", () => {
  const mockAuthPost = vi.fn<(req: Request) => Promise<Response>>();
  const handler = createSysmgmtAuthPostHandler(mockAuthPost);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.session.deleteMany).mockResolvedValue({ count: 1 });
  });

  function createRequest(path = "/api/auth/sign-in/email"): Request {
    return new Request(`http://localhost:3002${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "10.0.0.5",
        "user-agent": "Vitest-Browser",
      },
      body: JSON.stringify({ email: "user@pspk.id", password: "password123" }),
    });
  }

  it("meneruskan endpoint auth selain sign-in/email secara langsung", async () => {
    const upstream = new Response(JSON.stringify({ ok: true }), { status: 200 });
    mockAuthPost.mockResolvedValueOnce(upstream);

    const res = await handler(createRequest("/api/auth/request-password-reset"));
    expect(res).toBe(upstream);
    expect(prisma.userRole.findFirst).not.toHaveBeenCalled();
  });

  it("meneruskan respons error Better Auth (mis. kata sandi salah / nonaktif / rate limit) tanpa menyentuh sesi", async () => {
    const upstream = new Response(JSON.stringify({ code: "INVALID_EMAIL_OR_PASSWORD" }), {
      status: 401,
    });
    mockAuthPost.mockResolvedValueOnce(upstream);

    const res = await handler(createRequest());
    expect(res.status).toBe(401);
    expect(prisma.userRole.findFirst).not.toHaveBeenCalled();
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
  });

  it("mengizinkan login jika user memiliki role admin_it atau super_admin dan mempertahankan Set-Cookie", async () => {
    const headers = new Headers({
      "content-type": "application/json",
      "set-cookie": "better-auth.session_token=tok_admin_123.sig; Path=/; HttpOnly",
    });
    const upstream = new Response(
      JSON.stringify({
        token: "tok_admin_123",
        user: { id: "user-it-1", email: "it@pspk.id" },
      }),
      { status: 200, headers },
    );
    mockAuthPost.mockResolvedValueOnce(upstream);
    vi.mocked(prisma.userRole.findFirst).mockResolvedValueOnce({
      roleId: "role-admin-it",
    } as Awaited<ReturnType<typeof prisma.userRole.findFirst>>);

    const res = await handler(createRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("tok_admin_123");
    expect(prisma.session.deleteMany).not.toHaveBeenCalled();
    expect(writeAudit).not.toHaveBeenCalled();
  });

  it("menolak akun HRIS murni (tanpa admin_it/super_admin), mencabut token sesi baru, mencatat audit, dan tidak mengirim Set-Cookie", async () => {
    const headers = new Headers({
      "content-type": "application/json",
      "set-cookie": "better-auth.session_token=tok_hris_999.sig; Path=/; HttpOnly",
    });
    const upstream = new Response(
      JSON.stringify({
        token: "tok_hris_999",
        user: { id: "user-staff-1", email: "staff@pspk.id" },
      }),
      { status: 200, headers },
    );
    mockAuthPost.mockResolvedValueOnce(upstream);
    vi.mocked(prisma.userRole.findFirst).mockResolvedValueOnce(null);

    const res = await handler(createRequest());
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();

    const body = await res.json();
    expect(body).toEqual({
      code: SYSMGMT_ACCESS_DENIED_CODE,
      message: SYSMGMT_ACCESS_DENIED_MESSAGE,
    });

    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { token: "tok_hris_999" },
    });
    expect(writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: "user-staff-1",
        actorEmail: "staff@pspk.id",
        app: "sysmgmt",
        action: "LOGIN_FAILED",
        entityType: "User",
        entityId: "user-staff-1",
      }),
    );
  });

  it("tetap mencabut sesi dari cookie jika body token tidak tersedia", async () => {
    const headers = new Headers({
      "content-type": "application/json",
      "set-cookie": "better-auth.session_token=tok_cookie_abc.sig123; Path=/; HttpOnly",
    });
    const upstream = new Response(
      JSON.stringify({
        user: { id: "user-hr-1", email: "hr@pspk.id" },
      }),
      { status: 200, headers },
    );
    mockAuthPost.mockResolvedValueOnce(upstream);
    vi.mocked(prisma.userRole.findFirst).mockResolvedValueOnce(null);

    const res = await handler(createRequest());
    expect(res.status).toBe(403);
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { token: "tok_cookie_abc" },
    });
  });

  it("fail-closed: menolak 403 dan mencabut cookie __Secure- jika respons 200 tidak memiliki user.id", async () => {
    const headers = new Headers({
      "content-type": "application/json",
      "set-cookie": "__Secure-better-auth.session_token=tok_secure_777.sig; Path=/; Secure",
    });
    const upstream = new Response("not-json", { status: 200, headers });
    mockAuthPost.mockResolvedValueOnce(upstream);

    const res = await handler(createRequest("/api/auth/sign-in/email/"));
    expect(res.status).toBe(403);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { token: "tok_secure_777" },
    });
  });
});
