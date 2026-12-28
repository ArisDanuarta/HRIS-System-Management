import { describe, it, expect, vi, beforeEach } from "vitest";
import { writeAudit } from "@pspk/db";
import {
  applyEmployeeExit,
  assertNoActiveOffboardingCase,
  assertHistoricalExitAllowed,
  ACTIVE_OFFBOARDING_STATUSES,
} from "./exit.service";

vi.mock("@pspk/db", () => ({
  writeAudit: vi.fn(),
}));

function createMockTx() {
  return {
    employee: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    employmentContract: {
      updateMany: vi.fn(),
    },
    employmentHistory: {
      updateMany: vi.fn(),
    },
    user: {
      update: vi.fn(),
    },
    session: {
      deleteMany: vi.fn(),
    },
    verification: {
      deleteMany: vi.fn(),
    },
    assetAssignment: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    credential: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    userRole: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    notification: {
      createMany: vi.fn(),
    },
    offboardingCase: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  };
}

describe("exit.service.ts - Mesin Penonaktifan Bersama & Penjaga", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("applyEmployeeExit", () => {
    it("menonaktifkan pegawai, kontrak (TERMINATED), riwayat jabatan, akun login, sesi, notifikasi IT, dan audit untuk pelaku HR", async () => {
      const tx = createMockTx();
      const lastWorkingDate = new Date("2026-12-15T00:00:00.000Z");

      tx.employee.findUnique.mockResolvedValueOnce({
        id: "emp-1",
        fullName: "Nadia Putri",
        employeeNo: "PSPK-2026-001",
        status: "ACTIVE",
        userId: "user-1",
      });
      tx.assetAssignment.findMany.mockResolvedValueOnce([
        { asset: { assetTag: "PSPK-IT-001", name: "Laptop ThinkPad" } },
      ]);
      tx.credential.findMany.mockResolvedValueOnce([{ title: "Google Workspace" }]);
      tx.userRole.findMany.mockResolvedValueOnce([{ userId: "it-1" }]);

      await applyEmployeeExit(tx as never, {
        employeeId: "emp-1",
        status: "RESIGNED",
        lastWorkingDate,
        contractOutcome: "TERMINATED",
        actor: {
          id: "hr-1",
          email: "hr@pspk.id",
          ip: "127.0.0.1",
          userAgent: "Vitest",
        },
        caseId: "case-1",
        reasonLabel: "Mengundurkan Diri",
      });

      expect(tx.employee.update).toHaveBeenCalledWith({
        where: { id: "emp-1" },
        data: {
          status: "RESIGNED",
          endDate: lastWorkingDate,
          deletedAt: null,
        },
      });

      expect(tx.employmentContract.updateMany).toHaveBeenCalledWith({
        where: { employeeId: "emp-1", status: "ACTIVE" },
        data: {
          status: "TERMINATED",
          endDate: lastWorkingDate,
        },
      });

      expect(tx.employmentHistory.updateMany).toHaveBeenCalledWith({
        where: { employeeId: "emp-1", endDate: null },
        data: {
          endDate: lastWorkingDate,
        },
      });

      expect(tx.user.update).toHaveBeenCalledWith({
        where: { id: "user-1" },
        data: { isActive: false },
      });

      expect(tx.session.deleteMany).toHaveBeenCalledWith({
        where: { userId: "user-1" },
      });

      expect(tx.verification.deleteMany).toHaveBeenCalledWith({
        where: {
          value: "user-1",
          identifier: { startsWith: "reset-password:" },
        },
      });

      expect(tx.notification.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            userId: "it-1",
            type: "ACTION_REQUIRED",
            message: expect.stringContaining("Laptop ThinkPad"),
          }),
        ],
      });

      expect(writeAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: "hr-1",
          actorEmail: "hr@pspk.id",
          app: "hris",
          action: "UPDATE",
          entityType: "Employee",
          entityId: "emp-1",
          after: expect.objectContaining({
            status: "RESIGNED",
            endDate: "2026-12-15",
            contractOutcome: "TERMINATED",
            offboardingCaseId: "case-1",
            reasonLabel: "Mengundurkan Diri",
          }),
        }),
        tx,
      );
    });

    it("mendukung contractOutcome EXPIRED, pelaku SYSTEM, dan pegawai tanpa akun userId", async () => {
      const tx = createMockTx();
      const lastWorkingDate = new Date("2026-12-20T00:00:00.000Z");

      tx.employee.findUnique.mockResolvedValueOnce({
        id: "emp-2",
        fullName: "Raka Pratama",
        employeeNo: "PSPK-2026-002",
        status: "ACTIVE",
        userId: null,
      });

      await applyEmployeeExit(tx as never, {
        employeeId: "emp-2",
        status: "TERMINATED",
        lastWorkingDate,
        contractOutcome: "EXPIRED",
        actor: "SYSTEM",
        caseId: "case-2",
        reasonLabel: "Kontrak Berakhir",
      });

      expect(tx.employmentContract.updateMany).toHaveBeenCalledWith({
        where: { employeeId: "emp-2", status: "ACTIVE" },
        data: {
          status: "EXPIRED",
          endDate: lastWorkingDate,
        },
      });
      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.session.deleteMany).not.toHaveBeenCalled();
      expect(tx.verification.deleteMany).not.toHaveBeenCalled();
      expect(tx.notification.createMany).not.toHaveBeenCalled();

      expect(writeAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: null,
          actorEmail: "system@pspk.id",
          after: expect.objectContaining({
            status: "TERMINATED",
            contractOutcome: "EXPIRED",
            executedBy: "Sistem",
            offboardingCaseId: "case-2",
          }),
        }),
        tx,
      );
    });

    it("melempar error bila data pegawai tidak ditemukan", async () => {
      const tx = createMockTx();
      tx.employee.findUnique.mockResolvedValueOnce(null);

      await expect(
        applyEmployeeExit(tx as never, {
          employeeId: "emp-missing",
          status: "TERMINATED",
          lastWorkingDate: new Date("2026-12-10T00:00:00.000Z"),
          contractOutcome: "TERMINATED",
          actor: "SYSTEM",
        }),
      ).rejects.toThrow("Data pegawai tidak ditemukan.");
    });
  });

  describe("assertNoActiveOffboardingCase", () => {
    it("lolos jika tidak ada kasus offboarding aktif", async () => {
      const tx = createMockTx();
      tx.offboardingCase.findFirst.mockResolvedValueOnce(null);

      await expect(assertNoActiveOffboardingCase(tx as never, "emp-1")).resolves.toBeUndefined();
      expect(tx.offboardingCase.findFirst).toHaveBeenCalledWith({
        where: {
          employeeId: "emp-1",
          status: { in: [...ACTIVE_OFFBOARDING_STATUSES] },
        },
        select: { id: true },
      });
    });

    it("menolak jika pegawai memiliki kasus offboarding aktif beserta tautan kasusnya", async () => {
      const tx = createMockTx();
      tx.offboardingCase.findFirst.mockResolvedValueOnce({ id: "case-active-9" });

      await expect(assertNoActiveOffboardingCase(tx as never, "emp-1")).rejects.toThrow(
        /Ada proses offboarding berjalan.*\/offboarding\/case-active-9/,
      );
    });
  });

  describe("assertHistoricalExitAllowed", () => {
    it("menolak pelaku bukan HR", () => {
      expect(() =>
        assertHistoricalExitAllowed({
          lastWorkingDate: new Date("2026-12-01T00:00:00.000Z"),
          isHr: false,
          today: "2026-12-21",
        }),
      ).toThrow(/hanya dapat dilakukan oleh HR/i);
    });

    it("menolak jika tanggal terakhir bekerja kosong atau tidak valid", () => {
      expect(() =>
        assertHistoricalExitAllowed({
          lastWorkingDate: null,
          isHr: true,
          today: "2026-12-21",
        }),
      ).toThrow(/wajib diisi/i);

      expect(() =>
        assertHistoricalExitAllowed({
          lastWorkingDate: new Date("invalid"),
          isHr: true,
          today: "2026-12-21",
        }),
      ).toThrow(/wajib diisi/i);
    });

    it("menolak tanggal hari ini atau masa depan dan mengarahkan ke menu Offboarding", () => {
      expect(() =>
        assertHistoricalExitAllowed({
          lastWorkingDate: new Date("2026-12-21T00:00:00.000Z"),
          isHr: true,
          today: "2026-12-21",
        }),
      ).toThrow(/menu Offboarding/i);

      expect(() =>
        assertHistoricalExitAllowed({
          lastWorkingDate: new Date("2027-01-15T00:00:00.000Z"),
          isHr: true,
          today: "2026-12-21",
        }),
      ).toThrow(/menu Offboarding/i);
    });

    it("mengizinkan tanggal terakhir bekerja yang sudah lewat untuk HR", () => {
      expect(() =>
        assertHistoricalExitAllowed({
          lastWorkingDate: new Date("2026-12-20T00:00:00.000Z"),
          isHr: true,
          today: "2026-12-21",
        }),
      ).not.toThrow();
    });
  });
});
