import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  mockEmpFindUnique,
  mockCandidateFindFirst,
  mockCandidateUpdate,
  mockEmpCreate,
  mockContractCreate,
  mockEmpHistoryCreate,
  mockEmpDocCreateMany,
  mockAppUpdateMany,
  mockTransaction,
  mockStorageGet,
  mockStoragePut,
  mockStorageDelete,
} = vi.hoisted(() => ({
  mockEmpFindUnique: vi.fn(),
  mockCandidateFindFirst: vi.fn(),
  mockCandidateUpdate: vi.fn(),
  mockEmpCreate: vi.fn(),
  mockContractCreate: vi.fn(),
  mockEmpHistoryCreate: vi.fn(),
  mockEmpDocCreateMany: vi.fn(),
  mockAppUpdateMany: vi.fn(),
  mockTransaction: vi.fn(),
  mockStorageGet: vi.fn(),
  mockStoragePut: vi.fn(),
  mockStorageDelete: vi.fn(async () => {}),
}));

vi.mock("@pspk/db", () => ({
  prisma: {
    employee: { findUnique: mockEmpFindUnique },
    candidate: { findFirst: mockCandidateFindFirst },
    $transaction: mockTransaction,
  },
  writeAudit: vi.fn(async () => {}),
  Religion: {},
  Citizenship: { WNI: "WNI", WNA: "WNA" },
  BloodType: {},
  AddressType: { KTP: "KTP", DOMICILE: "DOMICILE" },
  FamilyRelation: {},
  EducationLevel: {},
  Prisma: {},
}));

vi.mock("@pspk/shared", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@pspk/shared")>();
  return {
    ...actual,
    encryptField: vi.fn((v: string) => `enc:${v}`),
    decryptField: vi.fn((v: string) => v),
  };
});

vi.mock("@pspk/auth", () => ({
  hashPassword: vi.fn(async () => "hashed-pwd"),
}));

vi.mock("@pspk/storage", () => ({
  getStorageProvider: () => ({
    getBuffer: mockStorageGet,
    put: mockStoragePut,
    delete: mockStorageDelete,
  }),
}));

vi.mock("./email.service", () => ({
  sendEmployeeCredentialsEmail: vi.fn(async () => ({
    success: true,
    simulated: true,
    message: "ok",
  })),
}));

import { createEmployee } from "./employee.service";
import type { CreateEmployeeInput } from "../schemas/employee.schema";

const ACTOR = { id: "user-hr", email: "hr@pspk.id" };
const CAND_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const APP_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function buildBaseCreateInput(overrides?: Partial<CreateEmployeeInput>): CreateEmployeeInput {
  return {
    fullName: "Rina Wulandari",
    workEmail: "rina@pspk.id",
    personalEmail: "rina@gmail.com",
    phone: "081234567890",
    gender: "FEMALE",
    maritalStatus: "SINGLE",
    citizenship: "WNI",
    employeeNo: "PSPK-2026-099",
    currentDepartmentId: "dept-1",
    currentPositionId: "pos-1",
    joinDate: "2026-12-01",
    status: "ACTIVE",
    employmentType: "PERMANENT",
    wageType: "MONTHLY",
    contractStartDate: "2026-12-01",
    baseSalary: 9000000,
    allowancePosition: 0,
    allowanceTransport: 0,
    allowanceCommunication: 0,
    allowanceOther: 0,
    ptkpStatus: "TK_0",
    taxMethod: "GROSS",
    familyMembers: [],
    educations: [],
    trainings: [],
    workExperiences: [],
    createUserAccount: false,
    accountRole: "staff",
    fromCandidateId: CAND_ID,
    fromApplicationId: APP_ID,
    ...overrides,
  };
}

describe("createEmployee candidate conversion (Tahap 4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockEmpFindUnique.mockResolvedValue(null);
    mockStorageGet.mockResolvedValue(Buffer.from("%PDF-1.4\n%%EOF"));
    mockStoragePut.mockResolvedValue({ key: "copied", size: 15, sha256: "deadbeef" });

    mockTransaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        employee: { create: mockEmpCreate },
        employmentContract: { create: mockContractCreate },
        salaryComponent: { findUnique: vi.fn(async () => null), findMany: vi.fn(async () => []) },
        employmentHistory: { create: mockEmpHistoryCreate },
        employeeDocument: { createMany: mockEmpDocCreateMany },
        candidate: { update: mockCandidateUpdate },
        application: { updateMany: mockAppUpdateMany },
      }),
    );

    mockEmpCreate.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
      id: data.id || "emp-new",
      employeeNo: data.employeeNo,
      fullName: data.fullName,
      workEmail: data.workEmail,
      currentDepartmentId: data.currentDepartmentId,
      currentPositionId: data.currentPositionId,
      ptkpStatus: data.ptkpStatus,
      taxMethod: data.taxMethod,
    }));
    mockContractCreate.mockResolvedValue({ id: "ctr-1", type: "PERMANENT" });
  });

  it("menyalin dokumen daftar putih kandidat ke pegawai baru dan menandai kandidat serta lamaran HIRED", async () => {
    mockCandidateFindFirst.mockResolvedValue({
      id: CAND_ID,
      linkedEmployeeId: null,
      documents: [
        {
          id: "cd-1",
          category: "CV",
          title: "CV Rina",
          fileName: "cv-rina.pdf",
          fileKey: `candidates/${CAND_ID}/cv.pdf`,
          fileSize: 15,
          mimeType: "application/pdf",
          sha256: "abc",
          extractedText: "pengalaman riset",
        },
      ],
    });

    const res = await createEmployee(buildBaseCreateInput(), ACTOR);

    expect(res.employee.fullName).toBe("Rina Wulandari");
    expect(mockStorageGet).toHaveBeenCalledWith(`candidates/${CAND_ID}/cv.pdf`);
    expect(mockStoragePut).toHaveBeenCalledTimes(1);
    expect(mockEmpDocCreateMany).toHaveBeenCalledTimes(1);
    expect(mockCandidateUpdate).toHaveBeenCalledWith({
      where: { id: CAND_ID },
      data: {
        linkedEmployeeId: expect.any(String),
        availabilityStatus: "HIRED",
      },
    });
    expect(mockAppUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: APP_ID, candidateId: CAND_ID },
        data: expect.objectContaining({ stage: "HIRED" }),
      }),
    );
  });

  it("menolak konversi ulang jika kandidat sudah memiliki linkedEmployeeId", async () => {
    mockCandidateFindFirst.mockResolvedValue({
      id: CAND_ID,
      linkedEmployeeId: "emp-already-linked",
      documents: [],
    });

    await expect(createEmployee(buildBaseCreateInput(), ACTOR)).rejects.toThrow(
      "Pelamar ini sudah pernah dikonversi menjadi pegawai.",
    );
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("membersihkan berkas yang terlanjur disalin ke storage jika transaksi database gagal", async () => {
    mockCandidateFindFirst.mockResolvedValue({
      id: CAND_ID,
      linkedEmployeeId: null,
      documents: [
        {
          id: "cd-1",
          category: "CV",
          title: "CV Rina",
          fileName: "cv-rina.pdf",
          fileKey: `candidates/${CAND_ID}/cv.pdf`,
          fileSize: 15,
          mimeType: "application/pdf",
          sha256: "abc",
          extractedText: null,
        },
      ],
    });
    mockTransaction.mockRejectedValue(new Error("DB constraint error"));

    await expect(createEmployee(buildBaseCreateInput(), ACTOR)).rejects.toThrow(
      "DB constraint error",
    );
    expect(mockStoragePut).toHaveBeenCalledTimes(1);
    expect(mockStorageDelete).toHaveBeenCalledTimes(1);
  });
});
