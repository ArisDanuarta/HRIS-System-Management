import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  sanitizeBroadcastContent,
  htmlToPlainText,
  renderBroadcastEmailHtml,
  resolveSenderIdentity,
  executeSendBroadcast,
  enqueueBroadcast,
  processBroadcast,
  sendTestBroadcast,
  resendFailedRecipients,
  getBroadcastSenderContext,
  getBroadcastRecipients,
  absolutizeImageUrls,
  escapeHtml,
  replacePersonalizationVariables,
  interpolatePreviewVariables,
  buildEmailForRecipient,
  deleteBroadcastAttachment,
  dispatchScheduledBroadcasts,
  cancelScheduledBroadcast,
  markBroadcastAsRead,
} from "./broadcast-email.service";
import { sendBroadcastSchema } from "../schemas/broadcast.schema";

vi.mock("@pspk/auth", () => ({
  getAuthContext: vi.fn(),
}));

vi.mock("@pspk/rbac", () => ({
  can: vi.fn((ctx, perm: string) => {
    if (typeof perm === "string" && perm.endsWith(":all")) {
      return ctx?.roles?.includes("admin_hr") || ctx?.roles?.includes("super_admin") || false;
    }
    if (typeof perm === "string" && perm.endsWith(":team")) {
      return (
        ctx?.roles?.includes("manager") ||
        ctx?.roles?.includes("admin_hr") ||
        ctx?.roles?.includes("super_admin") ||
        false
      );
    }
    return false;
  }),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    emailBroadcast: {
      create: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      findMany: vi.fn(),
    },
    emailBroadcastRecipient: {
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      groupBy: vi.fn(),
      createMany: vi.fn(),
    },
    auditLog: {
      count: vi.fn(),
    },
    notification: {
      createMany: vi.fn(),
    },
    emailBroadcastAttachment: {
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
      delete: vi.fn(),
    },
    user: {
      findUnique: vi.fn().mockResolvedValue({ id: "user-1", email: "test@pspk.id" }),
      findFirst: vi.fn(),
    },
  },
  writeAudit: vi.fn(async () => {}),
  checkSmtpQuotaForCategory: vi.fn(async () => ({
    allowed: true,
    availableCount: 300,
    usage: {
      totalUsed: 0,
      totalRemaining: 450,
      broadcastUsed: 0,
      broadcastRemaining: 300,
      transactionalRemaining: 450,
    },
  })),
  recordEmailSendLog: vi.fn(async () => {}),
}));

const mockStorageGetBuffer = vi.fn(async () => Buffer.from("%PDF-1.4 mock buffer"));
const mockStorageDelete = vi.fn(async () => {});

vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    getBuffer: mockStorageGetBuffer,
    delete: mockStorageDelete,
  }),
}));

import { getAuthContext } from "@pspk/auth";
import { prisma, checkSmtpQuotaForCategory } from "@pspk/db";

type MockEmployeeFirst = Awaited<ReturnType<typeof prisma.employee.findFirst>>;
type MockEmployeeMany = Awaited<ReturnType<typeof prisma.employee.findMany>>;

describe("broadcast-email.service.ts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("HTML Sanitization & Plain Text Conversion", () => {
    it("harus membersihkan script berbahaya dan atribut event handler dari konten HTML", () => {
      const unsafeHtml = `
        <h2>Pengumuman Penting</h2>
        <p>Halo tim, silakan cek tautan berikut.</p>
        <script>alert('xss attack');</script>
        <img src="/api/documents/broadcast-images/test.png" onerror="alert(1)" alt="Bagan" />
        <a href="javascript:alert('steal')" target="_blank">Klik Di Sini</a>
      `;

      const cleaned = sanitizeBroadcastContent(unsafeHtml);

      expect(cleaned).not.toContain("<script>");
      expect(cleaned).not.toContain("alert");
      expect(cleaned).not.toContain("onerror");
      expect(cleaned).not.toContain("javascript:");
      expect(cleaned).toContain("<h2>Pengumuman Penting</h2>");
      expect(cleaned).toContain('alt="Bagan"');
    });

    it("harus mengonversi HTML ke teks polos (plain text) yang rapi", () => {
      const html = `
        <h2>Rapat Kerja</h2>
        <p>Berikut agenda rapat:</p>
        <ul>
          <li>Evaluasi Program</li>
          <li>Perencanaan Anggaran</li>
        </ul>
      `;

      const text = htmlToPlainText(html);

      expect(text).toContain("Rapat Kerja");
      expect(text).toContain("Berikut agenda rapat:");
      expect(text).toContain("• Evaluasi Program");
      expect(text).toContain("• Perencanaan Anggaran");
      expect(text).not.toContain("<h2>");
      expect(text).not.toContain("<li>");
    });
  });

  describe("renderBroadcastEmailHtml", () => {
    it("harus merender email HTML dengan identitas resmi PSPK dan nama penerima", () => {
      const html = renderBroadcastEmailHtml({
        subject: "Pengumuman Libur Bersama",
        contentHtml: "<p>Kantor libur tanggal 1 Mei.</p>",
        recipientName: "Budi Santoso",
        senderName: "Dian Sastro",
        senderTitle: "Head of Operations",
        scopeBadge: "PENGUMUMAN ORGANISASI",
        year: 2026,
      });

      expect(html).toContain("Pusat Studi Pendidikan dan Kebijakan");
      expect(html).toContain("Halo Budi Santoso,");
      expect(html).toContain("Dian Sastro");
      expect(html).toContain("Head of Operations");
      expect(html).toContain("PENGUMUMAN ORGANISASI");
      expect(html).toContain("&copy; 2026");
      expect(html).toContain("no-reply@pspk.id");
    });

    it("harus merender kartu institusi resmi dan kotak no-reply jika bukan perorangan", () => {
      const html = renderBroadcastEmailHtml({
        subject: "Selamat Tahun Baru 2026",
        contentHtml: "<p>Selamat menyambut tahun baru seluruh keluarga besar PSPK.</p>",
        recipientName: "Rekan PSPK",
        senderName: "Pusat Studi Pendidikan dan Kebijakan (PSPK)",
        senderTitle: "Pengumuman Resmi Institusi",
        scopeBadge: "PENGUMUMAN ORGANISASI",
        isPersonal: false,
        replyToMode: "NO_REPLY",
        year: 2026,
      });

      expect(html).toContain("Diterbitkan secara resmi oleh:");
      expect(html).toContain("Pusat Studi Pendidikan dan Kebijakan (PSPK)");
      expect(html).toContain("Pengumuman Resmi Institusi");
      expect(html).toContain("Email ini bersifat pengumuman satu arah resmi");
      expect(html).toContain("reply-box-noreply");
    });

    it("harus merender informasi kontak Tim HR jika mode balasan ORGANIZATION_HR", () => {
      const html = renderBroadcastEmailHtml({
        subject: "Pembaruan Kebijakan Asuransi",
        contentHtml: "<p>Mohon perbarui formulir data tanggungan keluarga.</p>",
        recipientName: "Budi Santoso",
        senderName: "Tim People & Culture (HR) PSPK",
        senderTitle: "Pengumuman Kepegawaian & Operasional",
        scopeBadge: "PENGUMUMAN ORGANISASI",
        isPersonal: false,
        replyToMode: "ORGANIZATION_HR",
        replyToEmail: "hr@pspk.id",
      });

      expect(html).toContain("Tim People &amp; Culture (HR) PSPK");
      expect(html).toContain("hr@pspk.id");
    });
  });

  describe("resolveSenderIdentity", () => {
    const mockCtx = {
      userId: "user-1",
      userEmail: "aris@pspk.id",
      userName: "Aris Danuarta",
      employeeId: "emp-1",
      employeeTitle: "IT Administrator",
      isSuperAdmin: true,
      isAdminHr: true,
      isManager: false,
      canSendAll: true,
      canSendTeam: true,
      allowedScopes: ["ALL_EMPLOYEES" as const],
      teamMembersCount: 0,
    };

    it("harus menyelesaikan persona ORGANIZATION secara default", () => {
      const resolved = resolveSenderIdentity(mockCtx);
      expect(resolved.displayName).toBe("Pusat Studi Pendidikan dan Kebijakan (PSPK)");
      expect(resolved.displayTitle).toBe("Pengumuman Resmi Institusi");
      expect(resolved.isPersonal).toBe(false);
      expect(resolved.replyToEmail).toBe("no-reply@pspk.id");
      expect(resolved.replyToMode).toBe("NO_REPLY");
    });

    it("harus menyelesaikan persona HR_TEAM dengan balasan ORGANIZATION_HR", () => {
      const resolved = resolveSenderIdentity(
        mockCtx,
        "HR_TEAM",
        undefined,
        "ORGANIZATION_HR",
      );
      expect(resolved.displayName).toBe("Tim People & Culture (HR) PSPK");
      expect(resolved.displayTitle).toBe("Pengumuman Kepegawaian & Operasional");
      expect(resolved.isPersonal).toBe(false);
      expect(resolved.replyToEmail).toBe("hr@pspk.id");
      expect(resolved.replyToHeader).toContain("hr@pspk.id");
    });

    it("harus menyelesaikan persona PERSONAL dengan balasan SENDER_PERSONAL", () => {
      const resolved = resolveSenderIdentity(
        mockCtx,
        "PERSONAL",
        undefined,
        "SENDER_PERSONAL",
      );
      expect(resolved.displayName).toBe("Aris Danuarta");
      expect(resolved.displayTitle).toBe("IT Administrator");
      expect(resolved.isPersonal).toBe(true);
      expect(resolved.replyToEmail).toBe("aris@pspk.id");
      expect(resolved.replyToHeader).toContain("aris@pspk.id");
    });

    it("harus menyelesaikan persona CUSTOM dengan nama dan email kustom", () => {
      const resolved = resolveSenderIdentity(
        mockCtx,
        "CUSTOM",
        "Panitia Raker 2026",
        "CUSTOM",
        "raker@pspk.id",
      );
      expect(resolved.displayName).toBe("Panitia Raker 2026");
      expect(resolved.isPersonal).toBe(false);
      expect(resolved.replyToEmail).toBe("raker@pspk.id");
      expect(resolved.replyToHeader).toContain("raker@pspk.id");
    });
  });

  describe("getBroadcastSenderContext", () => {
    it("harus mengembalikan konteks Admin HR dengan seluruh cakupan yang diizinkan", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-hr",
        employeeId: "emp-hr",
        roles: ["admin_hr"],
        permissions: new Set(["hris.broadcast.send:all"]),
      });

      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-hr",
        fullName: "Siti Rahma",
        workEmail: "siti.rahma@pspk.id",
        currentPosition: { title: "HR Manager", isUnitHead: false },
        currentDepartment: { id: "dept-1", name: "People & Culture" },
      } as unknown as MockEmployeeFirst);

      vi.mocked(prisma.employee.count).mockResolvedValue(5);

      const ctx = await getBroadcastSenderContext("user-hr");

      expect(ctx.isAdminHr).toBe(true);
      expect(ctx.canSendAll).toBe(true);
      expect(ctx.canSendTeam).toBe(true);
      expect(ctx.userName).toBe("Siti Rahma");
      expect(ctx.allowedScopes).toEqual(["ALL_EMPLOYEES", "DEPARTMENT", "TEAM", "CUSTOM"]);
    });

    it("harus mengembalikan konteks Manajer dengan cakupan hanya TEAM", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-mgr",
        employeeId: "emp-mgr",
        roles: ["manager"],
        permissions: new Set(["hris.broadcast.send:team"]),
      });

      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-mgr",
        fullName: "Agus Pratama",
        workEmail: "agus.pratama@pspk.id",
        currentPosition: { title: "Lead Peneliti", isUnitHead: true },
        currentDepartment: { id: "dept-2", name: "Riset Kebijakan" },
      } as unknown as MockEmployeeFirst);

      vi.mocked(prisma.employee.count).mockResolvedValue(8);

      const ctx = await getBroadcastSenderContext("user-mgr");

      expect(ctx.isManager).toBe(true);
      expect(ctx.isAdminHr).toBe(false);
      expect(ctx.canSendAll).toBe(false);
      expect(ctx.canSendTeam).toBe(true);
      expect(ctx.allowedScopes).toEqual(["TEAM"]);
      expect(ctx.teamMembersCount).toBe(8);
    });

    it("harus melempar error jika pengguna adalah staf biasa tanpa peran pengirim", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-staff",
        employeeId: "emp-staff",
        roles: ["staff"],
        permissions: new Set(["hris.broadcast.read:own"]),
      });

      await expect(getBroadcastSenderContext("user-staff")).rejects.toThrow(
        "Akses ditolak: Anda tidak memiliki izin",
      );
    });
  });

  describe("getBroadcastRecipients", () => {
    it("harus menolak manajer yang mencoba mengirim ke ALL_EMPLOYEES", async () => {
      const managerCtx = {
        userId: "user-mgr",
        userEmail: "agus@pspk.id",
        userName: "Agus",
        employeeId: "emp-mgr",
        employeeTitle: "Lead",
        isSuperAdmin: false,
        isAdminHr: false,
        isManager: true,
        canSendAll: false,
        canSendTeam: true,
        allowedScopes: ["TEAM" as const],
        teamMembersCount: 4,
      };

      await expect(
        getBroadcastRecipients(managerCtx, "ALL_EMPLOYEES"),
      ).rejects.toThrow("Akses ditolak: Anda hanya diizinkan mengirim pengumuman ke anggota timnya sendiri.");
    });

    it("harus mengambil daftar anggota tim langsung untuk manajer", async () => {
      const managerCtx = {
        userId: "user-mgr",
        userEmail: "agus@pspk.id",
        userName: "Agus",
        employeeId: "emp-mgr",
        employeeTitle: "Lead",
        isSuperAdmin: false,
        isAdminHr: false,
        isManager: true,
        canSendAll: false,
        canSendTeam: true,
        allowedScopes: ["TEAM" as const],
        teamMembersCount: 2,
      };

      vi.mocked(prisma.employee.findMany).mockResolvedValue([
        {
          id: "emp-1",
          fullName: "Deni",
          workEmail: "deni@pspk.id",
          userId: "user-1",
          currentDepartment: { name: "Riset" },
        },
        {
          id: "emp-2",
          fullName: "Eka",
          workEmail: "eka@pspk.id",
          userId: "user-2",
          currentDepartment: { name: "Riset" },
        },
      ] as unknown as MockEmployeeMany);

      const recipients = await getBroadcastRecipients(managerCtx, "TEAM");

      expect(recipients).toHaveLength(2);
      expect(recipients[0]?.fullName).toBe("Deni");
      expect(recipients[1]?.workEmail).toBe("eka@pspk.id");
      expect(prisma.employee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            managerId: "emp-mgr",
            status: "ACTIVE",
          }),
        }),
      );
    });

    it("harus mendukung pemilihan multi-departemen dengan opsi departmentIds", async () => {
      const adminCtx = {
        userId: "user-admin",
        userEmail: "admin@pspk.id",
        userName: "Admin HR",
        employeeId: "emp-admin",
        employeeTitle: "HR Lead",
        isSuperAdmin: true,
        isAdminHr: true,
        isManager: false,
        canSendAll: true,
        canSendTeam: true,
        allowedScopes: ["ALL_EMPLOYEES" as const, "DEPARTMENT" as const, "TEAM" as const, "CUSTOM" as const],
        teamMembersCount: 0,
      };

      vi.mocked(prisma.employee.findMany).mockResolvedValue([
        {
          id: "emp-10",
          fullName: "Faisal",
          workEmail: "faisal@pspk.id",
          userId: "user-10",
          currentDepartment: { name: "Riset" },
        },
        {
          id: "emp-11",
          fullName: "Gita",
          workEmail: "gita@pspk.id",
          userId: "user-11",
          currentDepartment: { name: "Kebijakan" },
        },
      ] as unknown as MockEmployeeMany);

      const recipients = await getBroadcastRecipients(adminCtx, "DEPARTMENT", {
        departmentIds: ["dept-riset", "dept-kebijakan"],
      });

      expect(recipients).toHaveLength(2);
      expect(prisma.employee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            currentDepartmentId: { in: ["dept-riset", "dept-kebijakan"] },
            status: "ACTIVE",
          }),
        }),
      );
    });

    it("harus mengecualikan karyawan yang didaftarkan pada excludedEmployeeIds", async () => {
      const adminCtx = {
        userId: "user-admin",
        userEmail: "admin@pspk.id",
        userName: "Admin HR",
        employeeId: "emp-admin",
        employeeTitle: "HR Lead",
        isSuperAdmin: true,
        isAdminHr: true,
        isManager: false,
        canSendAll: true,
        canSendTeam: true,
        allowedScopes: ["ALL_EMPLOYEES" as const, "DEPARTMENT" as const, "TEAM" as const, "CUSTOM" as const],
        teamMembersCount: 0,
      };

      vi.mocked(prisma.employee.findMany).mockResolvedValue([
        {
          id: "emp-12",
          fullName: "Hadi",
          workEmail: "hadi@pspk.id",
          userId: "user-12",
          currentDepartment: { name: "Operasional" },
        },
      ] as unknown as MockEmployeeMany);

      const recipients = await getBroadcastRecipients(adminCtx, "ALL_EMPLOYEES", {
        excludedEmployeeIds: ["emp-cuti-1", "emp-cuti-2"],
      });

      expect(recipients).toHaveLength(1);
      expect(prisma.employee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: { notIn: ["emp-cuti-1", "emp-cuti-2"] },
            status: "ACTIVE",
          }),
        }),
      );
    });

    it("harus mendukung fallback data lama dengan string targetDepartmentId", async () => {
      const adminCtx = {
        userId: "user-admin",
        userEmail: "admin@pspk.id",
        userName: "Admin HR",
        employeeId: "emp-admin",
        employeeTitle: "HR Lead",
        isSuperAdmin: true,
        isAdminHr: true,
        isManager: false,
        canSendAll: true,
        canSendTeam: true,
        allowedScopes: ["ALL_EMPLOYEES" as const, "DEPARTMENT" as const, "TEAM" as const, "CUSTOM" as const],
        teamMembersCount: 0,
      };

      vi.mocked(prisma.employee.findMany).mockResolvedValue([
        {
          id: "emp-legacy",
          fullName: "Indra",
          workEmail: "indra@pspk.id",
          userId: "user-legacy",
          currentDepartment: { name: "Riset" },
        },
      ] as unknown as MockEmployeeMany);

      const recipients = await getBroadcastRecipients(adminCtx, "DEPARTMENT", "dept-legacy-1");

      expect(recipients).toHaveLength(1);
      expect(prisma.employee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            currentDepartmentId: { in: ["dept-legacy-1"] },
            status: "ACTIVE",
          }),
        }),
      );
    });

    it("harus mendukung pengecualian anggota tim pada scope TEAM bagi manajer", async () => {
      const managerCtx = {
        userId: "user-mgr",
        userEmail: "agus@pspk.id",
        userName: "Agus Lead",
        employeeId: "emp-mgr",
        employeeTitle: "Lead Peneliti",
        isSuperAdmin: false,
        isAdminHr: false,
        isManager: true,
        canSendAll: false,
        canSendTeam: true,
        allowedScopes: ["TEAM" as const],
        teamMembersCount: 2,
      };

      vi.mocked(prisma.employee.findMany).mockResolvedValue([
        {
          id: "emp-aktif-team",
          fullName: "Karyawan Masuk",
          workEmail: "masuk@pspk.id",
          userId: "user-masuk",
          currentDepartment: { name: "Riset" },
        },
      ] as unknown as MockEmployeeMany);

      const recipients = await getBroadcastRecipients(managerCtx, "TEAM", null, undefined, {
        excludedEmployeeIds: ["emp-cuti-team"],
      });

      expect(recipients).toHaveLength(1);
      expect(prisma.employee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            managerId: "emp-mgr",
            id: { notIn: ["emp-cuti-team"] },
            status: "ACTIVE",
          }),
        }),
      );
    });
  });

  describe("executeSendBroadcast - Otorisasi Persona", () => {
    it("harus menolak jika Manajer mencoba mengirim atas nama Lembaga (ORGANIZATION)", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-mgr-2",
        employeeId: "emp-mgr-2",
        roles: ["manager"],
        permissions: new Set(["hris.broadcast.send:team"]),
      });

      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-mgr-2",
        fullName: "Agus Manajer",
        workEmail: "agus@pspk.id",
        currentPosition: { title: "Lead Peneliti", isUnitHead: true },
        currentDepartment: { id: "dept-2", name: "Riset Kebijakan" },
      } as unknown as MockEmployeeFirst);

      await expect(
        executeSendBroadcast("user-mgr-2", {
          subject: "Pengumuman Palsu Lembaga",
          contentHtml: "<p>Ini tidak boleh lolos.</p>",
          targetScope: "TEAM",
          senderPersona: "ORGANIZATION",
        }),
      ).rejects.toThrow("Akses ditolak: Anda hanya dapat menerbitkan pengumuman atas nama pribadi.");
    });

    it("harus menolak jika Manajer mencoba mengirim dengan persona CUSTOM", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-mgr-2",
        employeeId: "emp-mgr-2",
        roles: ["manager"],
        permissions: new Set(["hris.broadcast.send:team"]),
      });

      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-mgr-2",
        fullName: "Agus Manajer",
        workEmail: "agus@pspk.id",
        currentPosition: { title: "Lead Peneliti", isUnitHead: true },
        currentDepartment: { id: "dept-2", name: "Riset Kebijakan" },
      } as unknown as MockEmployeeFirst);

      await expect(
        executeSendBroadcast("user-mgr-2", {
          subject: "Pengumuman Palsu Panitia",
          contentHtml: "<p>Ini tidak boleh lolos.</p>",
          targetScope: "TEAM",
          senderPersona: "CUSTOM",
          customSenderName: "Panitia Kustom",
        }),
      ).rejects.toThrow("Akses ditolak: Anda hanya dapat menerbitkan pengumuman atas nama pribadi.");
    });
  });

  describe("absolutizeImageUrls", () => {
    it("harus mengubah URL gambar relatif /api/documents/... menjadi absolut", () => {
      const originalEnv = process.env.HRIS_URL;
      process.env.HRIS_URL = "https://hris.pspk.id";

      try {
        const inputHtml = '<p>Lihat bagan berikut:</p><img src="/api/documents/broadcast-images/test-123.png" alt="Bagan" />';
        const result = absolutizeImageUrls(inputHtml);

        expect(result).toContain('src="https://hris.pspk.id/api/documents/broadcast-images/test-123.png"');
      } finally {
        process.env.HRIS_URL = originalEnv;
      }
    });

    it("tidak mengubah gambar yang sudah memiliki URL eksternal http/https", () => {
      const inputHtml = '<img src="https://images.unsplash.com/photo-123" alt="Foto" />';
      const result = absolutizeImageUrls(inputHtml);

      expect(result).toBe(inputHtml);
    });
  });

  describe("enqueueBroadcast & processBroadcast", () => {
    it("enqueueBroadcast harus membuat record berstatus QUEUED dan mendaftarkan recipient PENDING", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-hr-1",
        employeeId: "emp-hr-1",
        roles: ["admin_hr"],
        permissions: new Set(["hris.broadcast.send:all"]),
      });

      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-hr-1",
        fullName: "Admin HR",
        workEmail: "hr@pspk.id",
        currentPosition: { title: "HR Specialist", isUnitHead: false },
        currentDepartment: { id: "dept-1", name: "People & Culture" },
      } as unknown as MockEmployeeFirst);

      vi.mocked(prisma.employee.findMany).mockResolvedValue([
        {
          id: "emp-2",
          fullName: "Staf 2",
          workEmail: "staf2@pspk.id",
          userId: "user-staf-2",
          currentDepartment: { name: "Riset" },
        },
      ] as unknown as MockEmployeeMany);

      vi.mocked(prisma.emailBroadcast.create).mockResolvedValue({
        id: "bc-queued-1",
        subject: "Surat Edaran Libur",
      } as never);

      const res = await enqueueBroadcast("user-hr-1", {
        subject: "Surat Edaran Libur",
        contentHtml: "<p>Libur bersama dimulai lusa.</p>",
        targetScope: "ALL_EMPLOYEES",
      });

      expect(res.success).toBe(true);
      expect(res.broadcastId).toBe("bc-queued-1");
      expect(res.totalRecipients).toBe(1);
      expect(prisma.emailBroadcast.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: "QUEUED",
            totalRecipients: 1,
            recipients: expect.objectContaining({
              create: expect.arrayContaining([
                expect.objectContaining({
                  email: "staf2@pspk.id",
                  status: "PENDING",
                }),
              ]),
            }),
          }),
        }),
      );
    });

    it("processBroadcast harus mengembalikan reason BROADCAST_NOT_FOUND jika broadcast id tidak ada", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue(null);

      const res = await processBroadcast("bc-none");
      expect(res.processed).toBe(false);
      expect(res.reason).toBe("BROADCAST_NOT_FOUND");
    });

    it("processBroadcast harus mengembalikan reason ALREADY_FINISHED jika status sudah SENT", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
        id: "bc-done",
        status: "SENT",
        sentCount: 10,
        failedCount: 0,
      } as never);

      const res = await processBroadcast("bc-done");
      expect(res.processed).toBe(false);
      expect(res.reason).toBe("ALREADY_FINISHED");
      expect(res.finalStatus).toBe("SENT");
    });

    it("processBroadcast berhasil memproses antrean QUEUED dan memperbarui status menjadi SENT", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
        id: "bc-to-process",
        subject: "Pengumuman Rapat",
        contentHtml: "<p>Konten rapat.</p>",
        contentText: "Konten rapat.",
        senderName: "Admin HR",
        senderEmail: "hr@pspk.id",
        replyToEmail: "hr@pspk.id",
        targetScope: "ALL_EMPLOYEES",
        status: "QUEUED",
        sendInApp: false,
        totalRecipients: 1,
        sentCount: 0,
        failedCount: 0,
      } as never);

      vi.mocked(prisma.emailBroadcast.updateMany).mockResolvedValue({ count: 1 });
      vi.mocked(prisma.emailBroadcastRecipient.updateMany).mockResolvedValue({ count: 1 });

      // Batch loop: 1 item pada iterasi pertama, lalu kosong
      vi.mocked(prisma.emailBroadcastRecipient.findMany)
        .mockResolvedValueOnce([
          {
            id: "rcpt-1",
            recipientName: "Staf 1",
            email: "staf1@pspk.id",
          },
        ] as never)
        .mockResolvedValueOnce([] as never);

      vi.mocked(prisma.emailBroadcastRecipient.groupBy).mockResolvedValue([
        { status: "SENT", _count: { id: 1 } },
      ] as never);

      vi.mocked(prisma.emailBroadcast.update).mockResolvedValue({} as never);

      const res = await processBroadcast("bc-to-process");
      expect(res.processed).toBe(true);
      expect(res.finalStatus).toBe("SENT");
      expect(res.sentCount).toBe(1);
      expect(res.failedCount).toBe(0);
      expect(prisma.emailBroadcast.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "bc-to-process" },
          data: expect.objectContaining({
            status: "SENT",
            lockedAt: null,
          }),
        }),
      );
    });
  });

  describe("sendTestBroadcast", () => {
    it("harus melempar error jika akun pengguna belum memiliki email kerja yang valid", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-no-email",
        employeeId: "emp-no-email",
        roles: ["admin_hr"],
        permissions: new Set(["hris.broadcast.send:all"]),
      });

      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-no-email",
        fullName: "Staf Tanpa Email",
        workEmail: "",
        personalEmail: null,
        currentPosition: { title: "Staf" },
      } as unknown as MockEmployeeFirst);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        id: "user-no-email",
        email: "",
        name: "Staf Tanpa Email",
      } as never);

      await expect(
        sendTestBroadcast("user-no-email", {
          subject: "Uji Coba",
          contentHtml: "<p>Konten uji coba yang valid.</p>",
        }),
      ).rejects.toThrow("Akun Anda belum memiliki alamat email kerja yang valid");
    });

    it("harus melempar error jika melebihi batas rate limit 5x dalam 10 menit", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-rate-limited",
        employeeId: "emp-rl",
        roles: ["admin_hr"],
        permissions: new Set(["hris.broadcast.send:all"]),
      });

      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-rl",
        fullName: "Admin Terbatas",
        workEmail: "admin@pspk.id",
        currentPosition: { title: "Admin" },
      } as unknown as MockEmployeeFirst);

      vi.mocked(prisma.auditLog.count).mockResolvedValue(5);

      await expect(
        sendTestBroadcast("user-rate-limited", {
          subject: "Uji Coba",
          contentHtml: "<p>Konten uji coba yang valid.</p>",
        }),
      ).rejects.toThrow("Terlalu sering mengirim email uji. Batas maksimal adalah 5 kali per 10 menit.");
    });

    it("berhasil mengirim email uji simulasi tanpa membuat record EmailBroadcast dan mencatat audit", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-test-ok",
        employeeId: "emp-ok",
        roles: ["admin_hr"],
        permissions: new Set(["hris.broadcast.send:all"]),
      });

      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-ok",
        fullName: "Budi Peneliti",
        workEmail: "budi@pspk.id",
        currentPosition: { title: "Peneliti Senior" },
      } as unknown as MockEmployeeFirst);

      vi.mocked(prisma.auditLog.count).mockResolvedValue(1);

      const res = await sendTestBroadcast("user-test-ok", {
        subject: "Surat Edaran Percobaan",
        contentHtml: "<p>Ini pesan uji coba pengumuman.</p>",
        senderPersona: "ORGANIZATION",
      });

      expect(res.success).toBe(true);
      expect(res.message).toContain("budi@pspk.id");
      // Memastikan TIDAK membuat record EmailBroadcast
      expect(prisma.emailBroadcast.create).not.toHaveBeenCalled();
    });
  });

  describe("resendFailedRecipients", () => {
    it("harus melempar error jika broadcast tidak ditemukan", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue(null);

      await expect(
        resendFailedRecipients("user-1", "bc-notfound"),
      ).rejects.toThrow("Pengumuman tidak ditemukan.");
    });

    it("harus melempar error jika broadcast masih berstatus QUEUED atau SENDING", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
        id: "bc-running",
        status: "SENDING",
      } as never);

      await expect(
        resendFailedRecipients("user-1", "bc-running"),
      ).rejects.toThrow("Pengumuman masih dalam proses pengiriman antrean.");
    });

    it("harus melempar error jika pengguna bukan pembuat dan bukan pemegang hak all", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
        id: "bc-failed-1",
        status: "PARTIALLY_FAILED",
        senderUserId: "author-other",
        recipients: [
          { id: "rcpt-1", status: "FAILED", employee: { status: "ACTIVE", workEmail: "a@pspk.id" } },
        ],
      } as never);

      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-unauthorized",
        employeeId: "emp-unauth",
        roles: ["employee"],
        permissions: new Set(),
      });

      await expect(
        resendFailedRecipients("user-unauthorized", "bc-failed-1"),
      ).rejects.toThrow("Akses ditolak: Anda tidak memiliki izin untuk mengirim ulang pengumuman ini.");
    });

    it("harus melempar error jika tidak ada penerima berstatus FAILED", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
        id: "bc-all-sent",
        status: "SENT",
        senderUserId: "user-author",
        recipients: [],
      } as never);

      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-author",
        employeeId: "emp-author",
        roles: ["employee"],
        permissions: new Set(),
      });

      await expect(
        resendFailedRecipients("user-author", "bc-all-sent"),
      ).rejects.toThrow("Tidak ada penerima berstatus gagal pada pengumuman ini.");
    });

    it("berhasil mengubah status recipient FAILED yang valid ke PENDING dan mengembalikan broadcast ke QUEUED", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
        id: "bc-to-resend",
        status: "PARTIALLY_FAILED",
        senderUserId: "user-author",
        senderEmail: "author@pspk.id",
        subject: "Pengumuman Penting",
        recipients: [
          {
            id: "rcpt-failed-active",
            status: "FAILED",
            employee: { id: "emp-1", status: "ACTIVE", workEmail: "emp1@pspk.id" },
          },
          {
            id: "rcpt-failed-inactive",
            status: "FAILED",
            employee: { id: "emp-2", status: "TERMINATED", workEmail: "emp2@pspk.id" },
          },
        ],
      } as never);

      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-author",
        employeeId: "emp-author",
        roles: ["employee"],
        permissions: new Set(),
      });

      vi.mocked(prisma.emailBroadcastRecipient.updateMany).mockResolvedValue({ count: 1 });
      vi.mocked(prisma.emailBroadcast.update).mockResolvedValue({} as never);

      const res = await resendFailedRecipients("user-author", "bc-to-resend");

      expect(res.success).toBe(true);
      expect(res.retriedCount).toBe(1);
      // Memastikan yang inactive ditandai FAILED dengan pesan tidak aktif
      expect(prisma.emailBroadcastRecipient.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ["rcpt-failed-inactive"] } },
          data: expect.objectContaining({
            status: "FAILED",
            errorMessage: "Karyawan sudah tidak aktif atau email kerja tidak valid.",
          }),
        }),
      );
      // Memastikan yang active disetel ke PENDING
      expect(prisma.emailBroadcastRecipient.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ["rcpt-failed-active"] } },
          data: expect.objectContaining({
            status: "PENDING",
            errorMessage: null,
          }),
        }),
      );
      // Memastikan status broadcast induk disetel kembali ke QUEUED
      expect(prisma.emailBroadcast.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "bc-to-resend" },
          data: expect.objectContaining({
            status: "QUEUED",
            lockedAt: null,
          }),
        }),
      );
    });
  });

  describe("Personalization Variables & HTML Escaping", () => {
    it("harus meng-escape karakter HTML khusus dengan aman", () => {
      expect(escapeHtml("Budi & Joko")).toBe("Budi &amp; Joko");
      expect(escapeHtml("<script>alert('xss')</script>")).toBe(
        "&lt;script&gt;alert(&#039;xss&#039;)&lt;/script&gt;",
      );
      expect(escapeHtml('"quoted"')).toBe("&quot;quoted&quot;");
    });

    it("harus mengganti variabel {{nama}} dan {{nama_depan}} untuk penerima", () => {
      const template = "Halo {{nama}}, apakah nama panggilanmu {{nama_depan}}?";
      const recipient = {
        fullName: "Siti Rahmawati Putri",
        workEmail: "siti@pspk.id",
      };

      const result = replacePersonalizationVariables(template, recipient);
      expect(result).toBe("Halo Siti Rahmawati Putri, apakah nama panggilanmu Siti?");
    });

    it("harus meng-escape karakter HTML pada nama penerima saat interpolasi variabel", () => {
      const template = "<p>Selamat datang, {{nama}} ({{nama_depan}})!</p>";
      const maliciousRecipient = {
        fullName: "Budi <img src=x onerror=alert(1)> Santoso",
        workEmail: "budi@pspk.id",
      };

      const result = replacePersonalizationVariables(template, maliciousRecipient);
      expect(result).not.toContain("<img");
      expect(result).toContain("&lt;img src=x onerror=alert(1)&gt;");
    });

    it("harus menangani kasus nama kosong atau whitespace saja dengan fallback 'Rekan PSPK'", () => {
      const template = "Halo {{nama}}, sapaan singkat: {{nama_depan}}.";
      const emptyRecipient = {
        fullName: "   ",
        workEmail: "anon@pspk.id",
      };

      const result = replacePersonalizationVariables(template, emptyRecipient);
      expect(result).toBe("Halo Rekan PSPK, sapaan singkat: Rekan.");
    });

    it("harus menginterpolasi preview dengan nama contoh Budi Santoso", () => {
      const template = "Yth. {{nama}}, terima kasih atas kerja keras Anda, {{nama_depan}}.";
      const preview = interpolatePreviewVariables(template);
      expect(preview).toBe("Yth. Budi Santoso, terima kasih atas kerja keras Anda, Budi.");
    });
  });

  describe("Lampiran Dokumen PDF", () => {
    it("renderBroadcastEmailHtml harus menyertakan daftar lampiran berkas jika disediakan", () => {
      const html = renderBroadcastEmailHtml({
        subject: "Surat Edaran",
        contentHtml: "<p>Silakan unduh lampiran terlampir.</p>",
        recipientName: "Budi",
        senderName: "Admin HR",
        senderTitle: "Head of People",
        scopeBadge: "PENGUMUMAN ORGANISASI",
        isPersonal: false,
        replyToMode: "NO_REPLY",
        attachments: [
          { fileName: "Kebijakan_Cuti_2026.pdf", sizeBytes: 204800 },
          { fileName: "Formulir_Reimbursement.pdf", sizeBytes: 102400 },
        ],
      });

      expect(html).toContain("Lampiran Dokumen (2 berkas):");
      expect(html).toContain("Kebijakan_Cuti_2026.pdf");
      expect(html).toContain("200 KB");
      expect(html).toContain("Formulir_Reimbursement.pdf");
      expect(html).toContain("100 KB");
    });

    it("buildEmailForRecipient harus menyertakan lampiran Buffer dan metadata teks polos", () => {
      const broadcast = {
        subject: "Pengumuman Lampiran",
        contentHtml: "<p>Isi pengumuman</p>",
        contentText: "Isi pengumuman",
        senderName: "HR PSPK",
        senderDisplayTitle: "Divisi SDM",
        replyToEmail: "hr@pspk.id",
        replyToMode: "ORGANIZATION_HR",
        targetScope: "ALL_EMPLOYEES",
      };

      const recipient = {
        recipientName: "Ahmad",
        email: "ahmad@pspk.id",
      };

      const attachmentsBuffer = [
        {
          filename: "Panduan.pdf",
          content: Buffer.from("%PDF-mocked"),
          contentType: "application/pdf",
        },
      ];

      const attachmentsMetadata = [
        {
          fileName: "Panduan.pdf",
          sizeBytes: 1024,
        },
      ];

      const emailPayload = buildEmailForRecipient(
        broadcast,
        recipient,
        attachmentsBuffer,
        attachmentsMetadata,
      );

      expect(emailPayload.attachments).toHaveLength(1);
      expect(emailPayload.attachments?.[0]?.filename).toBe("Panduan.pdf");
      expect(emailPayload.text).toContain("Lampiran Dokumen (1 berkas):");
      expect(emailPayload.text).toContain("Panduan.pdf (1 KB)");
      expect(emailPayload.html).toContain("Lampiran Dokumen (1 berkas):");
      expect(emailPayload.html).toContain("Panduan.pdf");
    });

    it("deleteBroadcastAttachment harus menghapus berkas lampiran yang belum tertaut broadcast", async () => {
      vi.mocked(prisma.emailBroadcastAttachment.findUnique).mockResolvedValue({
        id: "att-1",
        uploadedBy: "user-1",
        broadcastId: null,
        key: "broadcast-attachments/file-1.pdf",
        fileName: "Dokumen.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1000,
        sha256: "hash-1",
        createdAt: new Date(),
        draftId: null,
      });

      await deleteBroadcastAttachment("user-1", "att-1");

      expect(mockStorageDelete).toHaveBeenCalledWith("broadcast-attachments/file-1.pdf");
      expect(prisma.emailBroadcastAttachment.delete).toHaveBeenCalledWith({
        where: { id: "att-1" },
      });
    });

    it("deleteBroadcastAttachment harus menolak penghapusan lampiran milik user lain atau yang sudah tertaut broadcast", async () => {
      // 1. Bukan pemilik
      vi.mocked(prisma.emailBroadcastAttachment.findUnique).mockResolvedValueOnce({
        id: "att-2",
        uploadedBy: "user-other",
        broadcastId: null,
        key: "broadcast-attachments/file-2.pdf",
        fileName: "Dokumen.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1000,
        sha256: "hash-2",
        createdAt: new Date(),
        draftId: null,
      });

      await expect(deleteBroadcastAttachment("user-1", "att-2")).rejects.toThrow(
        "Akses ditolak: Anda bukan pemilik berkas lampiran ini.",
      );

      // 2. Sudah tertaut broadcast
      vi.mocked(prisma.emailBroadcastAttachment.findUnique).mockResolvedValueOnce({
        id: "att-3",
        uploadedBy: "user-1",
        broadcastId: "bc-sent-123",
        key: "broadcast-attachments/file-3.pdf",
        fileName: "Dokumen.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1000,
        sha256: "hash-3",
        createdAt: new Date(),
        draftId: null,
      });

      await expect(deleteBroadcastAttachment("user-1", "att-3")).rejects.toThrow(
        "Berkas lampiran yang sudah terkirim pada pengumuman tidak dapat dihapus.",
      );
    });
  });

  describe("Task 8: Jadwal Kirim (Scheduled Broadcast)", () => {
    describe("sendBroadcastSchema Validation for scheduledAt", () => {
      it("harus menolak jadwal pengiriman kurang dari 5 menit dari waktu saat ini atau di masa lalu", () => {
        const pastDate = new Date(Date.now() - 60 * 1000);
        const resPast = sendBroadcastSchema.safeParse({
          subject: "Pengumuman Lampau",
          contentHtml: "<p>Konten</p>",
          targetScope: "ALL_EMPLOYEES",
          scheduledAt: pastDate,
        });
        expect(resPast.success).toBe(false);
        if (!resPast.success) {
          expect(resPast.error.issues[0]?.message).toContain("minimal 5 menit");
        }

        const twoMinutesFuture = new Date(Date.now() + 2 * 60 * 1000);
        const resTwoMins = sendBroadcastSchema.safeParse({
          subject: "Pengumuman Terlalu Cepat",
          contentHtml: "<p>Konten</p>",
          targetScope: "ALL_EMPLOYEES",
          scheduledAt: twoMinutesFuture,
        });
        expect(resTwoMins.success).toBe(false);
      });

      it("harus menolak jadwal pengiriman lebih dari 90 hari di masa depan", () => {
        const farFuture = new Date(Date.now() + 95 * 24 * 60 * 60 * 1000);
        const res = sendBroadcastSchema.safeParse({
          subject: "Pengumuman Terlalu Jauh",
          contentHtml: "<p>Konten</p>",
          targetScope: "ALL_EMPLOYEES",
          scheduledAt: farFuture,
        });
        expect(res.success).toBe(false);
        if (!res.success) {
          expect(res.error.issues[0]?.message).toContain("maksimal 90 hari");
        }
      });

      it("harus meloloskan jadwal pengiriman yang valid dalam rentang 5 menit - 90 hari", () => {
        const validDate = new Date(Date.now() + 2 * 60 * 60 * 1000); // 2 jam dari sekarang
        const res = sendBroadcastSchema.safeParse({
          subject: "Pengumuman Sah",
          contentHtml: "<p>Konten</p>",
          targetScope: "ALL_EMPLOYEES",
          scheduledAt: validDate,
        });
        expect(res.success).toBe(true);
      });
    });

    describe("enqueueBroadcast with scheduledAt", () => {
      it("harus menyimpan broadcast dengan status SCHEDULED tanpa membuat record penerima secara langsung", async () => {
        vi.mocked(getAuthContext).mockResolvedValue({
          userId: "user-hr-1",
          employeeId: "emp-hr-1",
          roles: ["admin_hr"],
          permissions: new Set(["hris.broadcast.send:all"]),
        });

        vi.mocked(prisma.employee.findFirst).mockResolvedValue({
          id: "emp-hr-1",
          fullName: "Admin HR",
          workEmail: "hr@pspk.id",
          currentPosition: { title: "HR Specialist", isUnitHead: false },
          currentDepartment: { id: "dept-1", name: "People & Culture" },
        } as unknown as MockEmployeeFirst);

        vi.mocked(prisma.employee.findMany).mockResolvedValue([
          {
            id: "emp-2",
            fullName: "Staf 2",
            workEmail: "staf2@pspk.id",
            userId: "user-staf-2",
            currentDepartment: { name: "Riset" },
          },
        ] as unknown as MockEmployeeMany);

        vi.mocked(prisma.emailBroadcast.create).mockResolvedValue({
          id: "bc-scheduled-1",
          subject: "Pengumuman Terjadwal",
          status: "SCHEDULED",
        } as never);

        const scheduledAt = new Date(Date.now() + 3 * 60 * 60 * 1000);
        const res = await enqueueBroadcast("user-hr-1", {
          subject: "Pengumuman Terjadwal",
          contentHtml: "<p>Akan dikirim nanti.</p>",
          targetScope: "ALL_EMPLOYEES",
          scheduledAt,
        });

        expect(res.success).toBe(true);
        expect(res.scheduled).toBe(true);
        expect(res.scheduledAt).toEqual(scheduledAt);
        expect(res.broadcastId).toBe("bc-scheduled-1");

        const createCall = vi.mocked(prisma.emailBroadcast.create).mock.calls[0]?.[0];
        expect(createCall?.data.status).toBe("SCHEDULED");
        expect(createCall?.data.scheduledAt).toEqual(scheduledAt);
        expect(createCall?.data.recipients).toBeUndefined();
      });
    });

    describe("cancelScheduledBroadcast", () => {
      it("harus membatalkan broadcast terjadwal secara atomik jika pengguna adalah pembuat", async () => {
        vi.mocked(getAuthContext).mockResolvedValue({
          userId: "user-author",
          employeeId: "emp-author",
          roles: ["employee"],
          permissions: new Set(),
        });

        vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
          id: "bc-sched-cancel",
          senderUserId: "user-author",
          status: "SCHEDULED",
          subject: "Acara Dibatalkan",
          scheduledAt: new Date(Date.now() + 3600000),
        } as never);

        vi.mocked(prisma.emailBroadcast.updateMany).mockResolvedValue({ count: 1 });

        const res = await cancelScheduledBroadcast("user-author", "bc-sched-cancel");
        expect(res.success).toBe(true);
        expect(prisma.emailBroadcast.updateMany).toHaveBeenCalledWith({
          where: { id: "bc-sched-cancel", status: "SCHEDULED" },
          data: { status: "CANCELED" },
        });
      });

      it("harus menolak pembatalan jika pengguna bukan pembuat dan bukan pemegang hak all", async () => {
        vi.mocked(getAuthContext).mockResolvedValue({
          userId: "user-other",
          employeeId: "emp-other",
          roles: ["employee"],
          permissions: new Set(),
        });

        vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
          id: "bc-sched-forbidden",
          senderUserId: "user-author-orig",
          status: "SCHEDULED",
          subject: "Acara Rahasia",
        } as never);

        await expect(
          cancelScheduledBroadcast("user-other", "bc-sched-forbidden"),
        ).rejects.toThrow("Akses ditolak: Anda tidak memiliki izin untuk membatalkan pengumuman ini.");
      });

      it("harus menolak pembatalan jika broadcast sudah bukan berstatus SCHEDULED", async () => {
        vi.mocked(getAuthContext).mockResolvedValue({
          userId: "user-author",
          employeeId: "emp-author",
          roles: ["admin_hr"],
          permissions: new Set(["hris.broadcast.send:all"]),
        });

        vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
          id: "bc-already-queued",
          senderUserId: "user-author",
          status: "QUEUED",
          subject: "Sedang Berjalan",
        } as never);

        await expect(
          cancelScheduledBroadcast("user-author", "bc-already-queued"),
        ).rejects.toThrow("Hanya pengumuman berstatus terjadwal yang dapat dibatalkan.");
      });
    });

    describe("dispatchScheduledBroadcasts", () => {
      it("harus mengklaim broadcast terjadwal yang telah jatuh tempo ke status QUEUED dan memprosesnya", async () => {
        const pastSchedule = new Date(Date.now() - 10000);
        vi.mocked(prisma.emailBroadcast.findMany).mockResolvedValue([
          {
            id: "bc-due-1",
            subject: "Pengumuman Jatuh Tempo",
            senderUserId: "user-hr-due",
            targetScope: "ALL_EMPLOYEES",
            targetDepartmentId: null,
            targetDepartmentIds: [],
            customEmployeeIds: [],
            excludedEmployeeIds: [],
            status: "SCHEDULED",
            scheduledAt: pastSchedule,
            senderPersona: "ORGANIZATION",
          },
        ] as never);

        // Atomic claim
        vi.mocked(prisma.emailBroadcast.updateMany).mockResolvedValue({ count: 1 });

        // Sender context valid
        vi.mocked(getAuthContext).mockResolvedValue({
          userId: "user-hr-due",
          employeeId: "emp-hr-due",
          roles: ["admin_hr"],
          permissions: new Set(["hris.broadcast.send:all"]),
        });

        vi.mocked(prisma.employee.findFirst).mockResolvedValue({
          id: "emp-hr-due",
          fullName: "HR Staff",
          workEmail: "hr@pspk.id",
          currentPosition: { title: "HR", isUnitHead: false },
          currentDepartment: { id: "dept-1", name: "People" },
        } as unknown as MockEmployeeFirst);

        // Recipients resolution
        vi.mocked(prisma.employee.findMany).mockResolvedValue([
          {
            id: "emp-active-1",
            fullName: "Staf Aktif",
            workEmail: "staf@pspk.id",
            userId: "user-staf-1",
            currentDepartment: { name: "Riset" },
          },
        ] as unknown as MockEmployeeMany);

        vi.mocked(prisma.emailBroadcastRecipient.createMany).mockResolvedValue({ count: 1 });
        vi.mocked(prisma.emailBroadcast.update).mockResolvedValue({ id: "bc-due-1" } as never);

        // Mock processBroadcast setup
        vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
          id: "bc-due-1",
          subject: "Pengumuman Jatuh Tempo",
          contentHtml: "<p>Isi</p>",
          contentText: "Isi",
          status: "QUEUED",
          lockedAt: null,
          senderName: "PSPK HR",
          senderEmail: "hr@pspk.id",
          replyToEmail: "no-reply@pspk.id",
          sendInApp: false,
          recipients: [],
          attachments: [],
        } as never);

        const res = await dispatchScheduledBroadcasts();
        expect(res.dispatchedCount).toBe(1);
        expect(res.failedCount).toBe(0);
        expect(prisma.emailBroadcastRecipient.createMany).toHaveBeenCalledWith({
          data: expect.arrayContaining([
            expect.objectContaining({
              broadcastId: "bc-due-1",
              employeeId: "emp-active-1",
              email: "staf@pspk.id",
              status: "PENDING",
            }),
          ]),
        });
      });

      it("harus menandai FAILED jika pengirim broadcast terjadwal kehilangan izin saat jadwal tiba", async () => {
        const pastSchedule = new Date(Date.now() - 10000);
        vi.mocked(prisma.emailBroadcast.findMany).mockResolvedValue([
          {
            id: "bc-due-unauth",
            subject: "Pengumuman Ilegal",
            senderUserId: "user-demoted",
            targetScope: "ALL_EMPLOYEES",
            targetDepartmentId: null,
            targetDepartmentIds: [],
            customEmployeeIds: [],
            excludedEmployeeIds: [],
            status: "SCHEDULED",
            scheduledAt: pastSchedule,
            senderPersona: "ORGANIZATION",
          },
        ] as never);

        vi.mocked(prisma.emailBroadcast.updateMany).mockResolvedValue({ count: 1 });

        // Sender context demoted: staf biasa tanpa hak canSendAll
        vi.mocked(getAuthContext).mockResolvedValue({
          userId: "user-demoted",
          employeeId: "emp-demoted",
          roles: ["employee"],
          permissions: new Set(),
        });

        vi.mocked(prisma.employee.findFirst).mockResolvedValue({
          id: "emp-demoted",
          fullName: "Staf Biasa",
          workEmail: "demoted@pspk.id",
          currentPosition: { title: "Staff", isUnitHead: false },
          currentDepartment: { id: "dept-1", name: "People" },
        } as unknown as MockEmployeeFirst);

        const res = await dispatchScheduledBroadcasts();
        expect(res.failedCount).toBe(1);
        expect(res.dispatchedCount).toBe(0);
        expect(prisma.emailBroadcast.update).toHaveBeenCalledWith({
          where: { id: "bc-due-unauth" },
          data: { status: "FAILED" },
        });
      });
    });
  });

  describe("Fleksibilitas Email Pegawai & additionalEmails (Task 5)", () => {
    it("getBroadcastRecipients menyertakan pegawai kontrak tanpa workEmail memakai personalEmail (emailSource: PERSONAL)", async () => {
      const adminCtx = {
        userId: "user-admin",
        userEmail: "hr@pspk.id",
        userName: "Admin HR",
        employeeId: "emp-admin",
        employeeTitle: "HR Lead",
        isSuperAdmin: false,
        isAdminHr: true,
        isManager: false,
        canSendAll: true,
        canSendTeam: true,
        allowedScopes: ["ALL_EMPLOYEES" as const, "DEPARTMENT" as const, "TEAM" as const, "CUSTOM" as const],
        teamMembersCount: 0,
      };

      vi.mocked(prisma.employee.findMany).mockResolvedValue([
        {
          id: "emp-indhi",
          fullName: "Indhi Tetap",
          workEmail: "indhi@pspk.id",
          personalEmail: "indhi@gmail.com",
          userId: "user-indhi",
          currentDepartment: { name: "Riset" },
        },
        {
          id: "emp-kontrak",
          fullName: "Nadia Kontrak",
          workEmail: null,
          personalEmail: "kontrak@gmail.com",
          userId: "user-kontrak",
          currentDepartment: { name: "Program" },
        },
        {
          id: "emp-tanpa-email",
          fullName: "Tanpa Email",
          workEmail: null,
          personalEmail: null,
          userId: null,
          currentDepartment: null,
        },
      ] as unknown as MockEmployeeMany);

      const recipients = await getBroadcastRecipients(adminCtx, "ALL_EMPLOYEES");

      expect(recipients).toHaveLength(2);
      expect(recipients[0]).toMatchObject({
        id: "emp-indhi",
        workEmail: "indhi@pspk.id",
        deliveryEmail: "indhi@pspk.id",
        emailSource: "WORK",
      });
      expect(recipients[1]).toMatchObject({
        id: "emp-kontrak",
        workEmail: "kontrak@gmail.com",
        deliveryEmail: "kontrak@gmail.com",
        emailSource: "PERSONAL",
      });
    });

    it("getBroadcastSenderContext melakukan fallback userEmail ke personalEmail atau user.email bila tidak punya workEmail", async () => {
      vi.mocked(getAuthContext).mockResolvedValueOnce({
        userId: "user-kontrak-mgr",
        employeeId: "emp-kontrak-mgr",
        roles: ["manager"],
        permissions: new Set(["hris.broadcast.send:team"]),
      });
      vi.mocked(prisma.employee.findFirst).mockResolvedValueOnce({
        id: "emp-kontrak-mgr",
        fullName: "Manajer Kontrak",
        workEmail: null,
        personalEmail: "mgr.kontrak@gmail.com",
        currentPosition: { title: "Lead Proyek", isUnitHead: true },
        currentDepartment: { id: "dept-1", name: "Riset" },
      } as unknown as MockEmployeeFirst);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        email: "mgr.kontrak@gmail.com",
        name: "Manajer Kontrak",
      } as never);
      vi.mocked(prisma.employee.count).mockResolvedValueOnce(2);

      const mgrCtx = await getBroadcastSenderContext("user-kontrak-mgr");
      expect(mgrCtx.userEmail).toBe("mgr.kontrak@gmail.com");

      vi.mocked(getAuthContext).mockResolvedValueOnce({
        userId: "user-superadmin",
        employeeId: null,
        roles: ["super_admin"],
        permissions: new Set(["hris.broadcast.send:all"]),
      });
      vi.mocked(prisma.employee.findFirst).mockResolvedValueOnce(null);
      vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
        email: "it@pspk.id",
        name: "IT Super Admin",
      } as never);

      const adminCtx = await getBroadcastSenderContext("user-superadmin");
      expect(adminCtx.userEmail).toBe("it@pspk.id");
      expect(adminCtx.userName).toBe("IT Super Admin");
    });

    it("enqueueBroadcast menambahkan additionalEmails unik (misal pemantik@pspk.id) dan mendeduplikasi terhadap penerima pegawai", async () => {
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-hr",
        employeeId: "emp-hr",
        roles: ["admin_hr"],
        permissions: new Set(["hris.broadcast.send:all"]),
      });
      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-hr",
        fullName: "Admin HR",
        workEmail: "hr@pspk.id",
        personalEmail: null,
        currentPosition: { title: "HR Lead", isUnitHead: true },
        currentDepartment: { id: "dept-hr", name: "People" },
      } as unknown as MockEmployeeFirst);
      vi.mocked(prisma.employee.count).mockResolvedValue(1);
      vi.mocked(prisma.employee.findMany).mockResolvedValue([
        {
          id: "emp-indhi",
          fullName: "Indhi Staff",
          workEmail: "indhi@pspk.id",
          personalEmail: "indhi@gmail.com",
          userId: "user-indhi",
          currentDepartment: { name: "Riset" },
        },
      ] as unknown as MockEmployeeMany);
      vi.mocked(prisma.emailBroadcast.create).mockResolvedValue({
        id: "bc-extra-1",
      } as never);

      const res = await enqueueBroadcast("user-hr", {
        subject: "Pengumuman Tim & Pemantik",
        contentHtml: "<p>Informasi koordinasi proyek Pemantik.</p>",
        targetScope: "ALL_EMPLOYEES",
        additionalEmails: ["pemantik@pspk.id", "indhi@pspk.id", "PEMANTIK@pspk.id"],
      });

      expect(res.success).toBe(true);
      expect(res.totalRecipients).toBe(2);
      expect(prisma.emailBroadcast.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          totalRecipients: 2,
          additionalEmails: ["pemantik@pspk.id"],
          recipients: {
            create: [
              expect.objectContaining({
                employeeId: "emp-indhi",
                email: "indhi@pspk.id",
              }),
              expect.objectContaining({
                employeeId: null,
                email: "pemantik@pspk.id",
              }),
            ],
          },
        }),
      });
    });

    it("dispatchScheduledBroadcasts ikut menyertakan additionalEmails yang tersimpan pada broadcast terjadwal", async () => {
      const pastSchedule = new Date(Date.now() - 10000);
      vi.mocked(prisma.emailBroadcast.findMany).mockResolvedValue([
        {
          id: "bc-sched-extra",
          subject: "Pengumuman Terjadwal Proyek",
          senderUserId: "user-hr",
          targetScope: "ALL_EMPLOYEES",
          targetDepartmentId: null,
          targetDepartmentIds: [],
          customEmployeeIds: [],
          excludedEmployeeIds: [],
          additionalEmails: ["pemantik@pspk.id", "staf@pspk.id"],
          status: "SCHEDULED",
          scheduledAt: pastSchedule,
          senderPersona: "ORGANIZATION",
        },
      ] as never);
      vi.mocked(prisma.emailBroadcast.updateMany).mockResolvedValue({ count: 1 });
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-hr",
        employeeId: "emp-hr",
        roles: ["admin_hr"],
        permissions: new Set(["hris.broadcast.send:all"]),
      });
      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-hr",
        fullName: "Admin HR",
        workEmail: "hr@pspk.id",
        personalEmail: null,
        currentPosition: { title: "HR", isUnitHead: true },
        currentDepartment: { id: "dept-hr", name: "HR" },
      } as unknown as MockEmployeeFirst);
      vi.mocked(prisma.employee.count).mockResolvedValue(1);
      vi.mocked(prisma.employee.findMany).mockResolvedValue([
        {
          id: "emp-staf",
          fullName: "Staf PSPK",
          workEmail: "staf@pspk.id",
          personalEmail: null,
          userId: "user-staf",
          currentDepartment: { name: "Riset" },
        },
      ] as unknown as MockEmployeeMany);
      vi.mocked(prisma.emailBroadcastRecipient.createMany).mockResolvedValue({ count: 2 });
      vi.mocked(prisma.emailBroadcast.update).mockResolvedValue({ id: "bc-sched-extra" } as never);
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
        id: "bc-sched-extra",
        subject: "Pengumuman Terjadwal Proyek",
        contentHtml: "<p>Isi</p>",
        contentText: "Isi",
        status: "QUEUED",
        lockedAt: null,
        senderName: "PSPK",
        senderEmail: "no-reply@pspk.id",
        replyToEmail: "no-reply@pspk.id",
        sendInApp: false,
        recipients: [],
        attachments: [],
      } as never);

      const res = await dispatchScheduledBroadcasts();
      expect(res.dispatchedCount).toBe(1);
      expect(prisma.emailBroadcastRecipient.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            broadcastId: "bc-sched-extra",
            employeeId: "emp-staf",
            email: "staf@pspk.id",
          }),
          expect.objectContaining({
            broadcastId: "bc-sched-extra",
            employeeId: null,
            email: "pemantik@pspk.id",
          }),
        ],
      });
    });

    it("resendFailedRecipients mengizinkan retry untuk pegawai dengan personalEmail dan penerima additionalEmails", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
        id: "bc-retry-flex",
        status: "PARTIALLY_FAILED",
        senderUserId: "user-author",
        senderEmail: "hr@pspk.id",
        recipients: [
          {
            id: "rcpt-personal",
            status: "FAILED",
            email: "kontrak@gmail.com",
            employeeId: "emp-kontrak",
            employee: {
              id: "emp-kontrak",
              status: "ACTIVE",
              workEmail: null,
              personalEmail: "kontrak@gmail.com",
            },
          },
          {
            id: "rcpt-extra",
            status: "FAILED",
            email: "pemantik@pspk.id",
            employeeId: null,
            employee: null,
          },
          {
            id: "rcpt-no-email",
            status: "FAILED",
            email: "",
            employeeId: "emp-tanpa-email",
            employee: {
              id: "emp-tanpa-email",
              status: "ACTIVE",
              workEmail: null,
              personalEmail: null,
            },
          },
        ],
      } as never);
      vi.mocked(getAuthContext).mockResolvedValue({
        userId: "user-author",
        employeeId: "emp-author",
        roles: ["admin_hr"],
        permissions: new Set(["hris.broadcast.send:all"]),
      });
      vi.mocked(prisma.emailBroadcastRecipient.updateMany).mockResolvedValue({ count: 2 });
      vi.mocked(prisma.emailBroadcast.update).mockResolvedValue({} as never);

      const res = await resendFailedRecipients("user-author", "bc-retry-flex");
      expect(res.success).toBe(true);
      expect(res.retriedCount).toBe(2);
      expect(prisma.emailBroadcastRecipient.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ["rcpt-no-email"] } },
        }),
      );
    });

    it("markBroadcastAsRead mencocokkan personalEmail milik pegawai maupun session email", async () => {
      vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValue({
        id: "bc-read-personal",
        subject: "Pengumuman Kontrak",
      } as never);
      vi.mocked(prisma.employee.findFirst).mockResolvedValue({
        id: "emp-kontrak",
        workEmail: null,
        personalEmail: "kontrak@gmail.com",
      } as never);
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        email: "kontrak@gmail.com",
      } as never);
      vi.mocked(prisma.emailBroadcastRecipient.findFirst).mockResolvedValue({
        id: "rcpt-personal-1",
        broadcastId: "bc-read-personal",
        email: "kontrak@gmail.com",
        readAt: null,
      } as never);
      vi.mocked(prisma.emailBroadcastRecipient.update).mockResolvedValue({
        id: "rcpt-personal-1",
        readAt: new Date("2026-12-03T10:00:00Z"),
      } as never);

      const res = await markBroadcastAsRead("user-kontrak", "bc-read-personal");
      expect(res.success).toBe(true);
      expect(prisma.emailBroadcastRecipient.findFirst).toHaveBeenCalledWith({
        where: {
          broadcastId: "bc-read-personal",
          OR: expect.arrayContaining([
            { employeeId: "emp-kontrak" },
            { email: { equals: "kontrak@gmail.com", mode: "insensitive" } },
          ]),
        },
      });
    });
  });

  describe("Penegakan Kuota SMTP Broadcast Rolling 24 Jam", () => {
    it("menunda broadcast (status kembali QUEUED) tanpa menandai recipient FAILED saat kuota broadcast 24 jam habis", async () => {
      const origHost = process.env.SMTP_HOST;
      const origUser = process.env.SMTP_USER;
      const origPass = process.env.SMTP_PASS;
      process.env.SMTP_HOST = "smtp.gmail.com";
      process.env.SMTP_USER = "notifikasi@pspk.id";
      process.env.SMTP_PASS = "abcd efgh ijkl mnop";

      try {
        vi.mocked(prisma.emailBroadcast.findUnique).mockResolvedValueOnce({
          id: "bc-quota-full",
          subject: "Pengumuman Besar",
          contentHtml: "<p>Isi</p>",
          contentText: "Isi",
          senderUserId: "user-hr-1",
          senderName: "Tim HR",
          senderEmail: "hr@pspk.id",
          replyToEmail: "hr@pspk.id",
          targetScope: "ALL_EMPLOYEES",
          totalRecipients: 20,
          sentCount: 5,
          failedCount: 0,
          sendInApp: false,
          inAppDispatchedAt: new Date(),
          status: "QUEUED",
          startedAt: new Date(),
        } as never);

        vi.mocked(prisma.emailBroadcast.updateMany).mockResolvedValueOnce({ count: 1 } as never);
        vi.mocked(prisma.emailBroadcastRecipient.updateMany).mockResolvedValueOnce({ count: 0 } as never);
        vi.mocked(prisma.emailBroadcastAttachment.findMany).mockResolvedValueOnce([] as never);
        vi.mocked(checkSmtpQuotaForCategory).mockResolvedValueOnce({
          allowed: false,
          availableCount: 0,
          usage: {
            limits: {
              totalLimit: 450,
              broadcastLimit: 300,
              reservedNonBroadcastMin: 150,
              windowHours: 24,
            },
            windowStart: new Date(),
            totalUsed: 300,
            broadcastUsed: 300,
            transactionalUsed: 0,
            authCriticalUsed: 0,
            totalRemaining: 150,
            broadcastRemaining: 0,
            transactionalRemaining: 150,
          },
        });
        vi.mocked(prisma.emailBroadcastRecipient.groupBy).mockResolvedValueOnce([
          { status: "SENT", _count: { id: 5 } },
          { status: "PENDING", _count: { id: 15 } },
        ] as never);
        vi.mocked(prisma.emailBroadcast.update).mockResolvedValueOnce({} as never);

        const res = await processBroadcast("bc-quota-full");

        expect(res.deferred).toBe(true);
        expect(res.finalStatus).toBe("QUEUED");
        expect(res.reason).toBe("SMTP_QUOTA_DEFERRED");
        expect(res.sentCount).toBe(5);
        expect(res.failedCount).toBe(0);
        expect(prisma.emailBroadcast.update).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: "bc-quota-full" },
            data: expect.objectContaining({
              status: "QUEUED",
              lockedAt: null,
              sentCount: 5,
              failedCount: 0,
            }),
          }),
        );
      } finally {
        if (origHost === undefined) delete process.env.SMTP_HOST;
        else process.env.SMTP_HOST = origHost;
        if (origUser === undefined) delete process.env.SMTP_USER;
        else process.env.SMTP_USER = origUser;
        if (origPass === undefined) delete process.env.SMTP_PASS;
        else process.env.SMTP_PASS = origPass;
      }
    });
  });
});
