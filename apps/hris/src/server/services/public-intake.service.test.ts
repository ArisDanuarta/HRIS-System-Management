import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockJobFindUnique,
  mockCandidateFindFirst,
  mockCandidateCreate,
  mockCandidateUpdate,
  mockApplicationFindUnique,
  mockApplicationCreate,
  mockApplicationUpdate,
  mockCandidateDocFindFirst,
  mockCandidateDocCreate,
  mockTransaction,
  mockStoragePut,
  mockStorageDelete,
  mockGetConsent,
  mockNotifyRole,
} = vi.hoisted(() => ({
  mockJobFindUnique: vi.fn(),
  mockCandidateFindFirst: vi.fn(),
  mockCandidateCreate: vi.fn(),
  mockCandidateUpdate: vi.fn(),
  mockApplicationFindUnique: vi.fn(),
  mockApplicationCreate: vi.fn(),
  mockApplicationUpdate: vi.fn(),
  mockCandidateDocFindFirst: vi.fn(),
  mockCandidateDocCreate: vi.fn(),
  mockTransaction: vi.fn(),
  mockStoragePut: vi.fn(async () => ({ key: "k", size: 10, sha256: "abc" })),
  mockStorageDelete: vi.fn(async () => {}),
  mockGetConsent: vi.fn(async () => ({
    consentText: "Persetujuan uji coba",
    consentVersion: 1,
    retentionYears: 2,
    contactEmail: "hr@pspk.id",
  })),
  mockNotifyRole: vi.fn(async () => {}),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    jobOpening: { findUnique: mockJobFindUnique },
    candidate: { findFirst: mockCandidateFindFirst },
    $transaction: mockTransaction,
  },
  writeAudit: vi.fn(async () => {}),
  Prisma: { InputJsonValue: {} },
}));

vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    put: mockStoragePut,
    delete: mockStorageDelete,
  }),
}));

vi.mock("../../lib/pdf-text-extractor", () => ({
  extractPdfTextSafe: vi.fn(async () => "ringkasan cv kandidat"),
}));

vi.mock("../queries/public-job.queries", () => ({
  getPublicConsentConfig: mockGetConsent,
}));

vi.mock("./notification.service", () => ({
  createNotificationForRole: mockNotifyRole,
}));

import { submitPublicApplication } from "./public-intake.service";

const VALID_PDF_BUFFER = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF");

const BASE_OPEN_JOB = {
  id: "job-1",
  title: "Peneliti Pendidikan",
  slug: "peneliti-pendidikan",
  status: "OPEN",
  closesAt: null,
  formSchema: null,
  formVersion: 1,
};

const VALID_FIELDS = {
  fullName: "Budi Santoso",
  email: "budi@example.com",
  phone: "08123456789",
  domicileCity: "Jakarta Selatan",
  highestEducation: "S1",
  institution: "Universitas Indonesia",
  consent: true,
  customAnswers: {},
};

const VALID_FILES = [
  {
    category: "CV",
    title: "CV Budi",
    fileName: "cv-budi.pdf",
    declaredMimeType: "application/pdf",
    buffer: VALID_PDF_BUFFER,
  },
];

describe("public-intake.service (Tahap 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        candidate: {
          create: mockCandidateCreate,
          update: mockCandidateUpdate,
        },
        application: {
          findUnique: mockApplicationFindUnique,
          create: mockApplicationCreate,
          update: mockApplicationUpdate,
        },
        candidateDocument: {
          findFirst: mockCandidateDocFindFirst,
          create: mockCandidateDocCreate,
        },
      }),
    );
    mockApplicationCreate.mockResolvedValue({ id: "app-1" });
    mockApplicationUpdate.mockResolvedValue({ id: "app-existing" });
    mockCandidateDocFindFirst.mockResolvedValue(null);
  });

  it("menolak lamaran bila lowongan berstatus DRAFT atau CLOSED", async () => {
    mockJobFindUnique.mockResolvedValue({ ...BASE_OPEN_JOB, status: "CLOSED" });

    const res = await submitPublicApplication({
      slug: "peneliti-pendidikan",
      fields: VALID_FIELDS,
      files: VALID_FILES,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("JOB_CLOSED");
    }
    expect(mockStoragePut).not.toHaveBeenCalled();
  });

  it("menolak lamaran bila persetujuan UU PDP belum dicentang", async () => {
    mockJobFindUnique.mockResolvedValue(BASE_OPEN_JOB);

    const res = await submitPublicApplication({
      slug: "peneliti-pendidikan",
      fields: { ...VALID_FIELDS, consent: false },
      files: VALID_FILES,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("VALIDATION_ERROR");
      expect(res.message).toContain("Centang persetujuan");
    }
  });

  it("menolak berkas PDF palsu (spoofing magic bytes)", async () => {
    mockJobFindUnique.mockResolvedValue(BASE_OPEN_JOB);

    const res = await submitPublicApplication({
      slug: "peneliti-pendidikan",
      fields: VALID_FIELDS,
      files: [
        {
          category: "CV",
          title: "CV Palsu",
          fileName: "malware.pdf",
          declaredMimeType: "application/pdf",
          buffer: Buffer.from("MZ\x90\x00not-a-pdf"),
        },
      ],
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe("FILE_ERROR");
    }
    expect(mockStoragePut).not.toHaveBeenCalled();
  });

  it("melamar ulang dengan email sama tidak menimpa profil Candidate dan mendupe Application", async () => {
    mockJobFindUnique.mockResolvedValue(BASE_OPEN_JOB);
    mockCandidateFindFirst.mockResolvedValue({
      id: "cand-existing",
      consentBasis: "FORM",
      retentionUntil: new Date("2025-01-01T00:00:00Z"),
    });
    mockApplicationFindUnique.mockResolvedValue({ id: "app-existing" });

    const res = await submitPublicApplication({
      slug: "peneliti-pendidikan",
      fields: {
        ...VALID_FIELDS,
        fullName: "Nama Baru Palsu",
        phone: "089999999",
      },
      files: VALID_FILES,
    });

    expect(res).toEqual({
      ok: true,
      message:
        "Terima kasih sudah berminat bergabung dengan PSPK. Tim kami akan menghubungi Anda lewat email bila ada kelanjutan.",
    });

    expect(mockCandidateCreate).not.toHaveBeenCalled();
    expect(mockCandidateUpdate).toHaveBeenCalledTimes(1);
    const updateData = mockCandidateUpdate.mock.calls[0]?.[0]?.data as Record<string, unknown>;
    expect(updateData).not.toHaveProperty("fullName");
    expect(updateData).not.toHaveProperty("phone");
    expect(updateData).not.toHaveProperty("domicileCity");
    expect(updateData).toHaveProperty("lastApplicationAt");

    expect(mockApplicationCreate).not.toHaveBeenCalled();
    expect(mockApplicationUpdate).toHaveBeenCalledTimes(1);
  });

  it("menghapus berkas dari storage bila transaksi database gagal (rollback)", async () => {
    mockJobFindUnique.mockResolvedValue(BASE_OPEN_JOB);
    mockCandidateFindFirst.mockResolvedValue(null);
    mockTransaction.mockRejectedValue(new Error("DB deadlock"));

    await expect(
      submitPublicApplication({
        slug: "peneliti-pendidikan",
        fields: VALID_FIELDS,
        files: VALID_FILES,
      }),
    ).rejects.toThrow("DB deadlock");

    expect(mockStoragePut).toHaveBeenCalledTimes(1);
    expect(mockStorageDelete).toHaveBeenCalledTimes(1);
  });
});
