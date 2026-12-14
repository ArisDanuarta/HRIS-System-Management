import { describe, expect, it } from "vitest";
import { createEmployeeSchema, updateEmployeeSchema } from "./employee.schema";

function buildValidEmployeeInput(overrides?: Record<string, unknown>) {
  return {
    fullName: "Nadia Kusuma",
    workEmail: "nadia@pspk.id",
    personalEmail: "nadia.kusuma@gmail.com",
    employeeNo: "PSPK-2026-201",
    currentDepartmentId: "dept-riset",
    currentPositionId: "pos-peneliti",
    joinDate: "2026-12-01",
    contractStartDate: "2026-12-01",
    createUserAccount: true,
    ...overrides,
  };
}

describe("employee.schema.ts - Validasi Email Fleksibel Pegawai", () => {
  describe("createEmployeeSchema", () => {
    it("meloloskan pegawai baru tanpa workEmail (hasWorkEmail: false) jika personalEmail valid", () => {
      const res = createEmployeeSchema.safeParse(
        buildValidEmployeeInput({
          hasWorkEmail: false,
          workEmail: "",
          personalEmail: "kontrak@gmail.com",
          createUserAccount: true,
        }),
      );

      expect(res.success).toBe(true);
    });

    it("gagal jika hasWorkEmail: true tetapi workEmail kosong", () => {
      const res = createEmployeeSchema.safeParse(
        buildValidEmployeeInput({
          hasWorkEmail: true,
          workEmail: "",
          personalEmail: "kontrak@gmail.com",
        }),
      );

      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.issues[0]?.path).toEqual(["workEmail"]);
        expect(res.error.issues[0]?.message).toContain("@pspk.id");
      }
    });

    it("gagal jika workEmail diisi dengan domain selain @pspk.id", () => {
      const res = createEmployeeSchema.safeParse(
        buildValidEmployeeInput({
          hasWorkEmail: true,
          workEmail: "salah@gmail.com",
        }),
      );

      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.issues[0]?.path).toEqual(["workEmail"]);
        expect(res.error.issues[0]?.message).toContain("@pspk.id");
      }
    });

    it("gagal pada pendaftaran baru jika personalEmail kosong meskipun createUserAccount: false", () => {
      const res = createEmployeeSchema.safeParse(
        buildValidEmployeeInput({
          createUserAccount: false,
          personalEmail: "",
        }),
      );

      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.issues[0]?.path).toEqual(["personalEmail"]);
        expect(res.error.issues[0]?.message).toBe("Email pribadi aktif wajib diisi.");
      }
    });

    it("gagal jika personalEmail memakai domain kantor @pspk.id", () => {
      const res = createEmployeeSchema.safeParse(
        buildValidEmployeeInput({
          personalEmail: "jody@pspk.id",
        }),
      );

      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.issues[0]?.path).toEqual(["personalEmail"]);
        expect(res.error.issues[0]?.message).toBe(
          "Email pribadi tidak boleh menggunakan domain kantor @pspk.id.",
        );
      }
    });
  });

  describe("updateEmployeeSchema", () => {
    it("meloloskan pembaruan data lama yang masih punya workEmail meski personalEmail kosong", () => {
      const res = updateEmployeeSchema.safeParse(
        buildValidEmployeeInput({
          id: "emp-1",
          workEmail: "indhi@pspk.id",
          personalEmail: "",
        }),
      );

      expect(res.success).toBe(true);
    });

    it("meloloskan pembaruan ketika workEmail dilepas (null/kosong) selama personalEmail valid terisi", () => {
      const res = updateEmployeeSchema.safeParse(
        buildValidEmployeeInput({
          id: "emp-1",
          hasWorkEmail: false,
          workEmail: null,
          personalEmail: "indhi@gmail.com",
        }),
      );

      expect(res.success).toBe(true);
    });

    it("menolak pembaruan ketika workEmail dan personalEmail sama-sama kosong", () => {
      const res = updateEmployeeSchema.safeParse(
        buildValidEmployeeInput({
          id: "emp-1",
          hasWorkEmail: false,
          workEmail: "",
          personalEmail: "",
        }),
      );

      expect(res.success).toBe(false);
      if (!res.success) {
        expect(res.error.issues[0]?.path).toEqual(["personalEmail"]);
      }
    });
  });

  describe("timesheetEnabled", () => {
    it("bersifat opsional (undefined/false) ketika tidak dikirim pada createEmployeeSchema", () => {
      const res = createEmployeeSchema.safeParse(buildValidEmployeeInput());
      expect(res.success).toBe(true);
      if (res.success) {
        expect(Boolean(res.data.timesheetEnabled)).toBe(false);
      }
    });

    it("menerima nilai eksplisit true pada createEmployeeSchema dan updateEmployeeSchema", () => {
      const created = createEmployeeSchema.safeParse(
        buildValidEmployeeInput({ wageType: "MONTHLY", timesheetEnabled: true }),
      );
      const updated = updateEmployeeSchema.safeParse(
        buildValidEmployeeInput({ id: "emp-1", wageType: "MONTHLY", timesheetEnabled: true }),
      );

      expect(created.success).toBe(true);
      expect(updated.success).toBe(true);
      if (created.success && updated.success) {
        expect(created.data.timesheetEnabled).toBe(true);
        expect(updated.data.timesheetEnabled).toBe(true);
      }
    });
  });
});
