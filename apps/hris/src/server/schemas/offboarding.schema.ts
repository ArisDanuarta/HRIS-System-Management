import { z } from "zod";

const isoDateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "Format tanggal harus YYYY-MM-DD." });

const nonEmptyId = (label: string) =>
  z.string().trim().min(1, { message: `${label} tidak valid.` });

export const offboardingTypeEnum = z.enum(["RESIGNATION", "CONTRACT_END", "RETIREMENT"]);
export const offboardingTemplateEnum = z.enum(["EMPLOYEE", "CONSULTANT"]);
export const exitReasonEnum = z.enum([
  "A1_CAREER",
  "A2_INCOME",
  "B1_MANAGER",
  "B2_JOB_TYPE",
  "B3_POLICY",
  "B4_LEADERSHIP",
  "B5_ROTATION",
  "B6_ENVIRONMENT",
  "C1_EDUCATION",
  "C2_FAMILY",
  "C3_HEALTH",
  "C4_HOMETOWN",
  "C5_DISTANCE",
  "D1_CONTRACT_END",
  "D2_RETIREMENT",
]);

export const waiverSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, { message: "Alasan pengecualian aturan 30 hari minimal 5 karakter." })
    .max(1000, { message: "Alasan pengecualian maksimal 1000 karakter." }),
});

export const submitResignationSchema = z.object({
  requestedLastDate: isoDateString,
  reasonNote: z
    .string()
    .trim()
    .min(5, { message: "Alasan keluar singkat minimal 5 karakter." })
    .max(2000, { message: "Alasan keluar singkat maksimal 2000 karakter." }),
});

export const createCaseForEmployeeSchema = z.object({
  employeeId: nonEmptyId("ID pegawai"),
  type: offboardingTypeEnum,
  requestedLastDate: isoDateString,
  reasonNote: z
    .string()
    .trim()
    .min(5, { message: "Alasan singkat minimal 5 karakter." })
    .max(2000, { message: "Alasan singkat maksimal 2000 karakter." }),
  hasServiceBond: z.boolean().default(false),
  waiverReason: z
    .string()
    .trim()
    .max(1000, { message: "Alasan pengecualian maksimal 1000 karakter." })
    .optional(),
});

export const cancelCaseSchema = z.object({
  caseId: nonEmptyId("ID kasus offboarding"),
  reason: z
    .string()
    .trim()
    .min(5, { message: "Alasan pembatalan wajib diisi minimal 5 karakter." })
    .max(1000, { message: "Alasan pembatalan maksimal 1000 karakter." }),
});

export const managerDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    caseId: nonEmptyId("ID kasus offboarding"),
    decision: z.literal("CONFIRM"),
    note: z.string().trim().max(2000, { message: "Catatan maksimal 2000 karakter." }).optional(),
  }),
  z.object({
    caseId: nonEmptyId("ID kasus offboarding"),
    decision: z.literal("OBJECT"),
    note: z
      .string()
      .trim()
      .min(5, { message: "Catatan keberatan wajib diisi minimal 5 karakter." })
      .max(2000, { message: "Catatan keberatan maksimal 2000 karakter." }),
  }),
]);

export const hrApproveSchema = z.object({
  caseId: nonEmptyId("ID kasus offboarding"),
  template: offboardingTemplateEnum.default("EMPLOYEE"),
  hasServiceBond: z.boolean().default(false),
  reassignManagerId: z.string().trim().min(1).nullable().optional(),
});

export const changeLastDateSchema = z.object({
  caseId: nonEmptyId("ID kasus offboarding"),
  newLastDate: isoDateString,
  reason: z
    .string()
    .trim()
    .min(5, { message: "Alasan perubahan tanggal wajib diisi minimal 5 karakter." })
    .max(1000, { message: "Alasan perubahan tanggal maksimal 1000 karakter." }),
  waiverReason: z
    .string()
    .trim()
    .max(1000, { message: "Alasan pengecualian maksimal 1000 karakter." })
    .optional(),
});

export const handoverItemSchema = z.object({
  id: z.string().trim().min(1).optional(),
  caseId: nonEmptyId("ID kasus offboarding"),
  subject: z
    .string()
    .trim()
    .min(2, { message: "Subjek serah terima minimal 2 karakter." })
    .max(200, { message: "Subjek serah terima maksimal 200 karakter." }),
  projectLeader: z
    .string()
    .trim()
    .max(200, { message: "Nama penanggung jawab maksimal 200 karakter." })
    .nullable()
    .optional(),
  jobDesc: z
    .string()
    .trim()
    .min(3, { message: "Uraian pekerjaan minimal 3 karakter." })
    .max(4000, { message: "Uraian pekerjaan maksimal 4000 karakter." }),
  outputDetail: z
    .string()
    .trim()
    .max(2000, { message: "Detail output maksimal 2000 karakter." })
    .nullable()
    .optional(),
  outputLocation: z
    .string()
    .trim()
    .max(1000, { message: "Lokasi dokumen maksimal 1000 karakter." })
    .nullable()
    .optional(),
  followUp: z
    .string()
    .trim()
    .max(2000, { message: "Informasi tindak lanjut maksimal 2000 karakter." })
    .nullable()
    .optional(),
  receiverId: z.string().trim().min(1).nullable().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
});

export const verifyHandoverSchema = z.discriminatedUnion("decision", [
  z.object({
    itemId: nonEmptyId("ID baris serah terima"),
    decision: z.literal("VERIFY"),
    note: z.string().trim().max(1000, { message: "Catatan maksimal 1000 karakter." }).optional(),
  }),
  z.object({
    itemId: nonEmptyId("ID baris serah terima"),
    decision: z.literal("REVISION"),
    note: z
      .string()
      .trim()
      .min(3, { message: "Catatan revisi wajib diisi minimal 3 karakter." })
      .max(1000, { message: "Catatan revisi maksimal 1000 karakter." }),
  }),
]);

export const feedbackSchema = z.object({
  caseId: nonEmptyId("ID kasus offboarding"),
  feedbackLearning: z
    .string()
    .trim()
    .min(5, { message: "Jawaban pembelajaran minimal 5 karakter." })
    .max(4000, { message: "Jawaban pembelajaran maksimal 4000 karakter." }),
  feedbackImprovement: z
    .string()
    .trim()
    .min(5, { message: "Jawaban masukan perbaikan minimal 5 karakter." })
    .max(4000, { message: "Jawaban masukan perbaikan maksimal 4000 karakter." }),
});

export const exitInterviewEmployeeSchema = z.object({
  caseId: nonEmptyId("ID kasus offboarding"),
  reason: exitReasonEnum,
  explanation: z
    .string()
    .trim()
    .min(5, { message: "Penjelasan terperinci wajib diisi minimal 5 karakter." })
    .max(5000, { message: "Penjelasan terperinci maksimal 5000 karakter." }),
  suggestions: z
    .string()
    .trim()
    .max(4000, { message: "Saran maksimal 4000 karakter." })
    .nullable()
    .optional(),
});

export const exitInterviewHrSchema = z.object({
  caseId: nonEmptyId("ID kasus offboarding"),
  scheduledAt: z.string().datetime({ message: "Format jadwal wawancara tidak valid." }).nullable().optional(),
  interviewerId: z.string().trim().min(1).nullable().optional(),
  interviewerNote: z
    .string()
    .trim()
    .max(5000, { message: "Catatan pewawancara maksimal 5000 karakter." })
    .nullable()
    .optional(),
});

export const clearanceActionSchema = z.object({
  itemId: nonEmptyId("ID item fasilitas"),
  status: z.enum(["PENDING", "DONE", "NOT_APPLICABLE"]),
  note: z.string().trim().max(1000, { message: "Catatan maksimal 1000 karakter." }).optional(),
});

export const returnAssetClearanceSchema = z.object({
  itemId: nonEmptyId("ID item aset"),
  conditionIn: z
    .string()
    .trim()
    .min(2, { message: "Kondisi pengembalian aset wajib diisi minimal 2 karakter." })
    .max(500, { message: "Kondisi pengembalian maksimal 500 karakter." }),
  nextStatus: z.enum(["IN_STOCK", "MAINTENANCE", "LOST"]),
  note: z.string().trim().max(1000, { message: "Catatan maksimal 1000 karakter." }).optional(),
});

export const addManualClearanceItemSchema = z.object({
  caseId: nonEmptyId("ID kasus offboarding"),
  title: z
    .string()
    .trim()
    .min(2, { message: "Judul item fasilitas minimal 2 karakter." })
    .max(200, { message: "Judul item fasilitas maksimal 200 karakter." }),
  detail: z
    .string()
    .trim()
    .max(1000, { message: "Detail item maksimal 1000 karakter." })
    .optional(),
  responsible: z.enum(["HR", "IT"]).default("HR"),
});

export const itConfirmClearanceSchema = z.object({
  itemId: nonEmptyId("ID item tugas IT"),
  note: z.string().trim().max(1000, { message: "Catatan maksimal 1000 karakter." }).optional(),
});

export const markClearanceNotApplicableSchema = z.object({
  itemId: nonEmptyId("ID item fasilitas"),
  reason: z
    .string()
    .trim()
    .min(5, { message: "Alasan penandaan tidak berlaku wajib diisi minimal 5 karakter." })
    .max(1000, { message: "Alasan maksimal 1000 karakter." }),
});

export const skipRequirementSchema = z.object({
  caseId: nonEmptyId("ID kasus offboarding"),
  requirement: z.enum(["HANDOVER", "FEEDBACK", "INTERVIEW"]),
  reason: z
    .string()
    .trim()
    .min(5, { message: "Alasan melewati syarat wajib diisi minimal 5 karakter." })
    .max(1000, { message: "Alasan maksimal 1000 karakter." }),
});

export const submitApprovalSchema = z.discriminatedUnion("mode", [
  z.object({
    caseId: nonEmptyId("ID kasus offboarding"),
    mode: z.literal("DELEGATED"),
    finalApproverId: nonEmptyId("Pengesah akhir"),
    note: z.string().trim().max(1000, { message: "Catatan maksimal 1000 karakter." }).optional(),
  }),
  z.object({
    caseId: nonEmptyId("ID kasus offboarding"),
    mode: z.literal("HR_DIRECT"),
    note: z.string().trim().max(1000, { message: "Catatan maksimal 1000 karakter." }).optional(),
    notifyEmployeeId: z.string().trim().min(1).nullable().optional(),
  }),
]);

export const finalDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    caseId: nonEmptyId("ID kasus offboarding"),
    decision: z.literal("APPROVE"),
    note: z.string().trim().max(1000, { message: "Catatan maksimal 1000 karakter." }).optional(),
  }),
  z.object({
    caseId: nonEmptyId("ID kasus offboarding"),
    decision: z.literal("RETURN"),
    note: z
      .string()
      .trim()
      .min(5, { message: "Catatan pengembalian wajib diisi minimal 5 karakter." })
      .max(1000, { message: "Catatan pengembalian maksimal 1000 karakter." }),
  }),
]);

export const historicalEntrySchema = z.object({
  employeeId: nonEmptyId("ID pegawai"),
  status: z.enum(["RESIGNED", "TERMINATED"]),
  lastWorkingDate: isoDateString,
  contractOutcome: z.enum(["TERMINATED", "EXPIRED"]).default("TERMINATED"),
  reasonLabel: z
    .string()
    .trim()
    .max(500, { message: "Catatan alasan maksimal 500 karakter." })
    .optional(),
});

export const reassignSubordinatesSchema = z
  .object({
    caseId: nonEmptyId("ID kasus offboarding"),
    subordinateIds: z
      .array(nonEmptyId("ID bawahan"))
      .min(1, { message: "Pilih minimal satu bawahan yang akan dialihkan." })
      .max(500, { message: "Jumlah bawahan dalam satu pengalihan maksimal 500 pegawai." })
      .transform((ids) => Array.from(new Set(ids))),
    newManagerId: nonEmptyId("Atasan baru"),
  })
  .refine((val) => !val.subordinateIds.includes(val.newManagerId), {
    message: "Atasan baru tidak boleh termasuk dalam daftar bawahan yang sedang dialihkan.",
    path: ["newManagerId"],
  });

export type SubmitResignationInput = z.infer<typeof submitResignationSchema>;
export type CreateCaseForEmployeeInput = z.infer<typeof createCaseForEmployeeSchema>;
export type CancelCaseInput = z.infer<typeof cancelCaseSchema>;
export type ManagerDecisionInput = z.infer<typeof managerDecisionSchema>;
export type HrApproveInput = z.infer<typeof hrApproveSchema>;
export type ChangeLastDateInput = z.infer<typeof changeLastDateSchema>;
export type HandoverItemInput = z.infer<typeof handoverItemSchema>;
export type VerifyHandoverInput = z.infer<typeof verifyHandoverSchema>;
export type FeedbackInput = z.infer<typeof feedbackSchema>;
export type ExitInterviewEmployeeInput = z.infer<typeof exitInterviewEmployeeSchema>;
export type ExitInterviewHrInput = z.infer<typeof exitInterviewHrSchema>;
export type ClearanceActionInput = z.infer<typeof clearanceActionSchema>;
export type ReturnAssetClearanceInput = z.infer<typeof returnAssetClearanceSchema>;
export type AddManualClearanceItemInput = z.infer<typeof addManualClearanceItemSchema>;
export type ItConfirmClearanceInput = z.infer<typeof itConfirmClearanceSchema>;
export type MarkClearanceNotApplicableInput = z.infer<typeof markClearanceNotApplicableSchema>;
export type SkipRequirementInput = z.infer<typeof skipRequirementSchema>;
export type SubmitApprovalInput = z.infer<typeof submitApprovalSchema>;
export type FinalDecisionInput = z.infer<typeof finalDecisionSchema>;
export type HistoricalEntryInput = z.infer<typeof historicalEntrySchema>;
export type ReassignSubordinatesInput = z.infer<typeof reassignSubordinatesSchema>;
