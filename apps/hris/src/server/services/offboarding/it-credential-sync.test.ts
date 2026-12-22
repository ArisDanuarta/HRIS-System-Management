import { describe, it, expect } from "vitest";
import { evaluateCredentialSyncStatus } from "./it-credential-sync";

describe("it-credential-sync.ts - Evaluasi Sinkronisasi Kredensial System Management", () => {
  const referenceDate = new Date("2026-12-22T04:42:00.000Z");

  it("mengembalikan status PENDING ketika PIC masih pegawai resign dan sandi belum diganti sejak pengajuan", () => {
    const res = evaluateCredentialSyncStatus({
      offboardingEmployeeId: "emp-anisa",
      offboardingEmployeeName: "Anisa Rahmawati",
      referenceDate,
      credential: {
        picEmployeeId: "emp-anisa",
        picEmployeeName: "Anisa Rahmawati",
        isActive: true,
        lastRotatedAt: new Date("2026-11-01T00:00:00.000Z"), // sebelum pengajuan
      },
    });

    expect(res.state).toBe("PENDING");
    expect(res.picChanged).toBe(false);
    expect(res.passwordRotated).toBe(false);
    expect(res.suggestedNote).toBeNull();
  });

  it("mengembalikan status PARTIAL ketika hanya PIC yang dialihkan atau hanya sandi yang diganti", () => {
    const onlyPic = evaluateCredentialSyncStatus({
      offboardingEmployeeId: "emp-anisa",
      offboardingEmployeeName: "Anisa Rahmawati",
      referenceDate,
      credential: {
        picEmployeeId: "emp-budi",
        picEmployeeName: "Budi Prasetyo",
        isActive: true,
        lastRotatedAt: null,
      },
    });
    expect(onlyPic.state).toBe("PARTIAL");
    expect(onlyPic.picChanged).toBe(true);
    expect(onlyPic.passwordRotated).toBe(false);
    expect(onlyPic.picStatusText).toContain("Budi Prasetyo");
    expect(onlyPic.summaryLabel).toMatch(/Kata sandi masih perlu diganti/i);

    const onlyPass = evaluateCredentialSyncStatus({
      offboardingEmployeeId: "emp-anisa",
      offboardingEmployeeName: "Anisa Rahmawati",
      referenceDate,
      credential: {
        picEmployeeId: "emp-anisa",
        picEmployeeName: "Anisa Rahmawati",
        isActive: true,
        lastRotatedAt: new Date("2026-12-22T06:00:00.000Z"),
      },
    });
    expect(onlyPass.state).toBe("PARTIAL");
    expect(onlyPass.picChanged).toBe(false);
    expect(onlyPass.passwordRotated).toBe(true);
    expect(onlyPass.summaryLabel).toMatch(/PIC masih perlu dialihkan/i);
  });

  it("mengembalikan status READY ketika PIC sudah dialihkan/dilepas dan kata sandi diganti setelah pengajuan", () => {
    const reassigned = evaluateCredentialSyncStatus({
      offboardingEmployeeId: "emp-anisa",
      offboardingEmployeeName: "Anisa Rahmawati",
      referenceDate,
      credential: {
        picEmployeeId: "emp-budi",
        picEmployeeName: "Budi Prasetyo",
        isActive: true,
        lastRotatedAt: new Date("2026-12-22T06:00:00.000Z"),
      },
    });
    expect(reassigned.state).toBe("READY");
    expect(reassigned.picChanged).toBe(true);
    expect(reassigned.passwordRotated).toBe(true);
    expect(reassigned.suggestedNote).toContain("Budi Prasetyo");

    const unassigned = evaluateCredentialSyncStatus({
      offboardingEmployeeId: "emp-anisa",
      offboardingEmployeeName: "Anisa Rahmawati",
      referenceDate,
      credential: {
        picEmployeeId: null,
        picEmployeeName: null,
        isActive: true,
        lastRotatedAt: referenceDate, // batas tepat sama dengan referenceDate
      },
    });
    expect(unassigned.state).toBe("READY");
    expect(unassigned.picStatusText).toBe("PIC sudah dilepas");
    expect(unassigned.suggestedNote).toContain("PIC dilepas");
  });

  it("mengembalikan status READY ketika kredensial dinonaktifkan atau dihapus di System Management", () => {
    const inactive = evaluateCredentialSyncStatus({
      offboardingEmployeeId: "emp-anisa",
      offboardingEmployeeName: "Anisa Rahmawati",
      referenceDate,
      credential: {
        picEmployeeId: "emp-anisa",
        picEmployeeName: "Anisa Rahmawati",
        isActive: false,
        lastRotatedAt: null,
      },
    });
    expect(inactive.state).toBe("READY");
    expect(inactive.isActive).toBe(false);
    expect(inactive.credentialFound).toBe(true);
    expect(inactive.suggestedNote).toContain("dinonaktifkan");

    const deleted = evaluateCredentialSyncStatus({
      offboardingEmployeeId: "emp-anisa",
      offboardingEmployeeName: "Anisa Rahmawati",
      referenceDate,
      credential: null,
    });
    expect(deleted.state).toBe("READY");
    expect(deleted.credentialFound).toBe(false);
    expect(deleted.suggestedNote).toContain("dihapus");
  });
});
