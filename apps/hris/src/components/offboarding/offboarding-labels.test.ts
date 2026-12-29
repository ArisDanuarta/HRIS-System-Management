import { describe, it, expect } from "vitest";
import {
  offboardingStatusLabel,
  offboardingTypeLabel,
  eventActionLabel,
  nextStepFor,
  EXIT_REASON_OPTIONS,
} from "./offboarding-labels";

describe("offboarding-labels.ts - Label Status, Tipe, dan Panduan Langkah Berikutnya", () => {
  it("mengembalikan label Bahasa Indonesia baku untuk seluruh status dan tipe offboarding", () => {
    expect(offboardingStatusLabel("PENDING_MANAGER")).toBe("Menunggu Konfirmasi Atasan");
    expect(offboardingStatusLabel("PENDING_HR")).toBe("Menunggu Tinjauan HR");
    expect(offboardingStatusLabel("IN_PROGRESS")).toBe("Sedang Diproses");
    expect(offboardingStatusLabel("PENDING_APPROVAL")).toBe("Menunggu Pengesahan");
    expect(offboardingStatusLabel("APPROVED")).toBe("Disahkan");
    expect(offboardingStatusLabel("COMPLETED")).toBe("Selesai");
    expect(offboardingStatusLabel("CANCELLED")).toBe("Dibatalkan");
    expect(offboardingStatusLabel("REJECTED")).toBe("Ditolak");

    expect(offboardingTypeLabel("RESIGNATION")).toBe("Mengundurkan Diri");
    expect(offboardingTypeLabel("CONTRACT_END")).toBe("Kontrak Berakhir");
    expect(offboardingTypeLabel("RETIREMENT")).toBe("Pensiun");
    expect(eventActionLabel("REASSIGN_SUBORDINATES")).toBe(
      "Bawahan langsung dialihkan ke atasan baru",
    );
  });

  it("memuat tepat 15 pilihan alasan berhenti sesuai kode A.1 sampai D.2", () => {
    expect(EXIT_REASON_OPTIONS).toHaveLength(15);
    expect(EXIT_REASON_OPTIONS[0]).toMatchObject({ value: "A1_CAREER", code: "A.1" });
    expect(EXIT_REASON_OPTIONS[14]).toMatchObject({ value: "D2_RETIREMENT", code: "D.2" });
  });

  it("nextStepFor memberikan arahan tepat untuk karyawan pada tiap status kasus", () => {
    const pm = nextStepFor({ status: "PENDING_MANAGER", exitAppliedAt: null }, "EMPLOYEE");
    expect(pm.title).toMatch(/Menunggu konfirmasi atasan/i);

    const phr = nextStepFor({ status: "PENDING_HR", exitAppliedAt: null }, "EMPLOYEE");
    expect(phr.title).toMatch(/Menunggu tinjauan HR/i);

    const inProg = nextStepFor({ status: "IN_PROGRESS", exitAppliedAt: null }, "EMPLOYEE");
    expect(inProg.title).toMatch(/Lengkapi serah terima/i);
    expect(inProg.targetTab).toBe("serah-terima");

    const appr = nextStepFor({ status: "APPROVED", exitAppliedAt: null }, "EMPLOYEE");
    expect(appr.title).toMatch(/disahkan/i);

    const revokedPending = nextStepFor(
      { status: "APPROVED", exitAppliedAt: "2026-12-21T01:00:00.000Z" },
      "HR",
    );
    expect(revokedPending.title).toMatch(/Akses sudah dicabut/i);
  });

  it("nextStepFor membedakan panduan untuk atasan, pengesah akhir, dan HR", () => {
    const mgr = nextStepFor({ status: "PENDING_MANAGER", exitAppliedAt: null }, "MANAGER");
    expect(mgr.title).toMatch(/konfirmasi atau catat keberatan/i);

    const approver = nextStepFor({ status: "PENDING_APPROVAL", exitAppliedAt: null }, "FINAL_APPROVER");
    expect(approver.title).toMatch(/pengesahan/i);

    const hr = nextStepFor({ status: "PENDING_HR", exitAppliedAt: null }, "HR");
    expect(hr.title).toMatch(/Tinjau pengajuan/i);
  });
});
