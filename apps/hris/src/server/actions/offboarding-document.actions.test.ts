import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockGetSession,
  mockGetAuthContext,
  mockCaseFindUnique,
  mockDocCreate,
  mockEventCreate,
  mockWriteAudit,
  mockStoragePut,
  mockRevalidatePath,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockGetAuthContext: vi.fn(),
  mockCaseFindUnique: vi.fn(),
  mockDocCreate: vi.fn(),
  mockEventCreate: vi.fn(),
  mockWriteAudit: vi.fn(),
  mockStoragePut: vi.fn(),
  mockRevalidatePath: vi.fn(),
}));

const mockTx = {
  offboardingDocument: { create: mockDocCreate },
  offboardingEvent: { create: mockEventCreate },
};

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "user-agent": "Vitest" })),
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("@pspk/auth", () => ({
  getSession: mockGetSession,
  getAuthContext: mockGetAuthContext,
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    offboardingCase: { findUnique: mockCaseFindUnique },
    $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
  },
  writeAudit: mockWriteAudit,
}));

vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    put: mockStoragePut,
  }),
}));

import {
  validateOffboardingFileBuffer,
  MAX_OFFBOARDING_FILE_BYTES,
} from "../services/offboarding/document.service";
import { uploadOffboardingDocumentAction } from "./offboarding-document.actions";

const VALID_PDF_BYTES = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n", "latin1");
const ENCRYPTED_PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj\n%%EOF\n",
  "latin1",
);
const CORRUPTED_PDF_BYTES = Buffer.from("%PDF-1.4\ngarbage-without-eof", "latin1");
const VALID_PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const VALID_JPG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe("offboarding-document.actions.ts - Validasi & Unggah Dokumen Offboarding", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStoragePut.mockResolvedValue({
      key: "offboarding/case-1/test.pdf",
      size: VALID_PDF_BYTES.length,
      sha256: "abc123sha256",
    });
    mockDocCreate.mockResolvedValue({
      id: "doc-1",
      fileName: "surat-resign.pdf",
      fileKey: "offboarding/case-1/test.pdf",
      sha256: "abc123sha256",
    });
  });

  it("validateOffboardingFileBuffer menerima PDF, PNG, dan JPG yang valid <= 5 MB", () => {
    expect(validateOffboardingFileBuffer(VALID_PDF_BYTES, "resign.pdf")).toEqual({
      ok: true,
      mimeType: "application/pdf",
    });
    expect(validateOffboardingFileBuffer(VALID_PNG_BYTES, "scan.png")).toEqual({
      ok: true,
      mimeType: "image/png",
    });
    expect(validateOffboardingFileBuffer(VALID_JPG_BYTES, "foto.jpg")).toEqual({
      ok: true,
      mimeType: "image/jpeg",
    });
  });

  it("menolak file .pdf yang isinya bukan PDF (magic bytes), PDF terenkripsi, PDF rusak, dan file > 5 MB", () => {
    const fakePdf = Buffer.from("<html>bukan pdf</html>", "utf8");
    const rFake = validateOffboardingFileBuffer(fakePdf, "palsu.pdf");
    expect(rFake.ok).toBe(false);

    const rEnc = validateOffboardingFileBuffer(ENCRYPTED_PDF_BYTES, "terkunci.pdf");
    expect(rEnc.ok).toBe(false);
    if (!rEnc.ok) expect(rEnc.message).toMatch(/terenkripsi|sandi/i);

    const rCorrupt = validateOffboardingFileBuffer(CORRUPTED_PDF_BYTES, "rusak.pdf");
    expect(rCorrupt.ok).toBe(false);
    if (!rCorrupt.ok) expect(rCorrupt.message).toMatch(/rusak|tidak utuh/i);

    const oversized = Buffer.alloc(MAX_OFFBOARDING_FILE_BYTES + 1, 0x25);
    const rBig = validateOffboardingFileBuffer(oversized, "besar.pdf");
    expect(rBig.ok).toBe(false);
    if (!rBig.ok) expect(rBig.message).toMatch(/5 MB/i);
  });

  it("uploadOffboardingDocumentAction menyimpan berkas & sha256 untuk pemilik kasus dan menolak pengguna lain", async () => {
    // 1. Pemilik berhasil mengunggah
    mockGetSession.mockResolvedValueOnce({ user: { id: "u-owner", email: "owner@pspk.id" } });
    mockGetAuthContext.mockResolvedValueOnce({
      userId: "u-owner",
      employeeId: "emp-owner",
      roles: ["staff"],
      permissions: new Set(["hris.offboarding.request:own"]),
    });
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-owner",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      status: "PENDING_MANAGER",
    });

    const fd = new FormData();
    fd.append("caseId", "case-1");
    fd.append("category", "RESIGN_LETTER");
    fd.append("file", new File([VALID_PDF_BYTES], "surat-resign.pdf", { type: "application/pdf" }));

    const okRes = await uploadOffboardingDocumentAction(fd);
    expect(okRes.success).toBe(true);
    expect(mockStoragePut).toHaveBeenCalledTimes(1);
    expect(mockDocCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          caseId: "case-1",
          category: "RESIGN_LETTER",
          sha256: "abc123sha256",
        }),
      }),
    );

    // 2. Karyawan lain ditolak
    mockGetSession.mockResolvedValueOnce({ user: { id: "u-other", email: "other@pspk.id" } });
    mockGetAuthContext.mockResolvedValueOnce({
      userId: "u-other",
      employeeId: "emp-other",
      roles: ["staff"],
      permissions: new Set(["hris.offboarding.request:own"]),
    });
    mockCaseFindUnique.mockResolvedValueOnce({
      id: "case-1",
      employeeId: "emp-owner",
      approverManagerId: "emp-mgr",
      finalApproverId: null,
      status: "PENDING_MANAGER",
    });

    const deniedRes = await uploadOffboardingDocumentAction(fd);
    expect(deniedRes.success).toBe(false);
  });
});
