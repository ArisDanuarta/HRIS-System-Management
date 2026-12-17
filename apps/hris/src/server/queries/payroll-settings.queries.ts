import { prisma } from "@pspk/db";
import { decryptField, maskSensitiveData } from "@pspk/shared";
import { resolveComponentTemplateAmount } from "@/lib/payroll/payslip-calculator-core";

export interface PayrollSettingsData {
  id: string;
  institutionName: string;
  subHeader: string;
  addressLine: string | null;
  logoKey: string | null;
  logoUrl: string | null;
  headerBannerKey: string | null;
  headerBannerUrl: string | null;
  borderStyle: "NAVY_SOLID" | "NAVY_GOLD" | "DOUBLE_LINE" | "MINIMALIST" | string;
  disclaimerText: string;
  senderBankName: string;
  senderAccountMasked: string;
  senderAccountRaw: string;
  senderAccountName: string;
  senderBranch: string | null;
  payrollTransferNote: string;
  authorizedSignerName: string | null;
  authorizedSignerTitle: string | null;
  signatureKey: string | null;
  signatureUrl: string | null;
  stampKey: string | null;
  stampUrl: string | null;
  jkkRiskClass: "VERY_LOW" | "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH";
  showBankInfo: boolean;
  bpjsFootnoteText: string | null;
  nettTaxFootnoteText: string | null;
  isDefault: boolean;
  updatedAt: string;
}

export type PayrollSettingRecord = {
  id: string;
  institutionName: string;
  subHeader: string;
  addressLine: string | null;
  logoKey: string | null;
  headerBannerKey: string | null;
  borderStyle: string;
  disclaimerText: string;
  senderBankName: string;
  senderBankAccountEnc: string | null;
  senderAccountName: string;
  senderBranch: string | null;
  payrollTransferNote: string;
  authorizedSignerName: string | null;
  authorizedSignerTitle: string | null;
  signatureKey: string | null;
  stampKey: string | null;
  jkkRiskClass: string;
  showBankInfo: boolean;
  bpjsFootnoteText: string | null;
  nettTaxFootnoteText: string | null;
  isDefault: boolean;
  updatedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type DbWithPayrollSetting = {
  payrollSetting: {
    findFirst: (args?: { where?: { isDefault?: boolean } }) => Promise<PayrollSettingRecord | null>;
    upsert: (args: {
      where: { id: string };
      update: Partial<PayrollSettingRecord>;
      create: Partial<PayrollSettingRecord>;
    }) => Promise<PayrollSettingRecord>;
    update: (args: {
      where: { id: string };
      data: Partial<PayrollSettingRecord>;
    }) => Promise<PayrollSettingRecord>;
    create: (args: { data: Partial<PayrollSettingRecord> }) => Promise<PayrollSettingRecord>;
  };
};

export const getPayrollDb = (): DbWithPayrollSetting => prisma as unknown as DbWithPayrollSetting;

/**
 * Mengambil pengaturan penggajian & dokumen resmi aktif
 */
export async function getPayrollSettings(options?: {
  includeRawBankAccount?: boolean;
}): Promise<PayrollSettingsData> {
  const db = getPayrollDb();
  let setting = await db.payrollSetting.findFirst({
    where: { isDefault: true },
  });

  // Jika belum ada di database, buat pengaturan default secara otomatis
  if (!setting) {
    setting = await db.payrollSetting.create({
      data: {
        institutionName: "Pusat Studi Pendidikan & Kebijakan",
        subHeader: "HR & Finance Division • Sistem Penggajian Elektronik",
        addressLine: "Gedung Edukasi Lt. 3, Jl. Kebijakan No. 45, Jakarta Selatan",
        borderStyle: "NAVY_SOLID",
        disclaimerText:
          "Dokumen ini diterbitkan secara elektronik oleh Divisi SDM & Keuangan Pusat Studi Pendidikan dan Kebijakan (PSPK). Sah tanpa tanda tangan basah.",
        senderBankName: "Bank Central Asia (BCA)",
        senderAccountName: "Pusat Studi Pendidikan dan Kebijakan",
        senderBranch: "KCU Jakarta Rasuna Said",
        payrollTransferNote: "Payroll Gaji Pegawai PSPK",
        authorizedSignerName: "Dewi Permata, S.Psi.",
        authorizedSignerTitle: "Staf Administrasi & HR Lead",
        isDefault: true,
      },
    });
  }

  // Dekripsi nomor rekening untuk keperluan administrasi HR
  let senderAccountRaw = "";
  let senderAccountMasked = "-";

  if (setting.senderBankAccountEnc) {
    try {
      senderAccountRaw = decryptField(setting.senderBankAccountEnc);
      if (senderAccountRaw.length > 4) {
        senderAccountMasked = `•••• ${senderAccountRaw.slice(-4)}`;
      } else {
        senderAccountMasked = senderAccountRaw;
      }
    } catch {
      senderAccountMasked = "[Tersimpan Terenkripsi]";
      senderAccountRaw = "";
    }
  }

  const logoUrl = setting.logoKey ? `/api/documents/${setting.logoKey}` : null;
  const headerBannerUrl = setting.headerBannerKey
    ? `/api/documents/${setting.headerBannerKey}`
    : null;
  const signatureUrl = setting.signatureKey ? `/api/documents/${setting.signatureKey}` : null;
  const stampUrl = setting.stampKey ? `/api/documents/${setting.stampKey}` : null;

  return {
    id: setting.id,
    institutionName: setting.institutionName,
    subHeader: setting.subHeader,
    addressLine: setting.addressLine,
    logoKey: setting.logoKey,
    logoUrl,
    headerBannerKey: setting.headerBannerKey,
    headerBannerUrl,
    borderStyle: setting.borderStyle,
    disclaimerText: setting.disclaimerText,
    senderBankName: setting.senderBankName,
    senderAccountMasked,
    senderAccountRaw: options?.includeRawBankAccount ? senderAccountRaw : "",
    senderAccountName: setting.senderAccountName,
    senderBranch: setting.senderBranch,
    payrollTransferNote: setting.payrollTransferNote,
    authorizedSignerName: setting.authorizedSignerName,
    authorizedSignerTitle: setting.authorizedSignerTitle,
    signatureKey: setting.signatureKey,
    signatureUrl,
    stampKey: setting.stampKey,
    stampUrl,
    jkkRiskClass: (setting.jkkRiskClass || "VERY_LOW") as
      | "VERY_LOW"
      | "LOW"
      | "MEDIUM"
      | "HIGH"
      | "VERY_HIGH",
    showBankInfo: setting.showBankInfo ?? true,
    bpjsFootnoteText: setting.bpjsFootnoteText ?? null,
    nettTaxFootnoteText: setting.nettTaxFootnoteText ?? null,
    isDefault: setting.isDefault,
    updatedAt: setting.updatedAt.toISOString(),
  };
}

export interface PayrollHubSummaryData {
  targetYear: number;
  targetMonth: number;
  missingBpjsPrograms: string[];
  overlappingRates: Array<{
    program: string;
    party: string;
    riskClass: string | null;
  }>;
  jpCapWarning: string | null;
  employeesWithoutContractCount: number;
  employeesWithoutContractSample: Array<{ id: string; employeeNo: string; fullName: string }>;
  totalActiveEmployees: number;
  activeComponentsCount: number;
}

/**
 * Mengambil ringkasan kesehatan konfigurasi payroll, BPJS, dan kontrak pegawai untuk tab Ringkasan
 */
export async function getPayrollHubSummary(
  targetYear?: number,
  targetMonth?: number,
): Promise<PayrollHubSummaryData> {
  const now = new Date();
  const year = targetYear ?? now.getUTCFullYear();
  const month = targetMonth ?? now.getUTCMonth() + 1;
  const periodStart = new Date(Date.UTC(year, month - 1, 1));
  const periodEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

  const [settings, rates, activeEmployees, activeComponentsCount] = await Promise.all([
    getPayrollSettings(),
    prisma.statutoryRate.findMany({
      orderBy: [{ program: "asc" }, { party: "asc" }, { effectiveFrom: "asc" }],
    }),
    prisma.employee.findMany({
      where: { status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] } },
      select: {
        id: true,
        employeeNo: true,
        fullName: true,
        contracts: {
          where: { status: "ACTIVE" },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: { fullName: "asc" },
    }),
    prisma.salaryComponent.count({ where: { isActive: true } }),
  ]);

  const jkkRiskClass = settings.jkkRiskClass;

  const isEffective = (effectiveFrom: Date, effectiveTo: Date | null) =>
    effectiveFrom <= periodEnd && (!effectiveTo || effectiveTo >= periodStart);

  const hasRate = (
    program: "BPJS_KES" | "JKK" | "JKM" | "JHT" | "JP",
    party: "EMPLOYER" | "EMPLOYEE",
    riskClass?: string,
  ) =>
    rates.some(
      (r) =>
        r.program === program &&
        r.party === party &&
        (program !== "JKK" || !riskClass || r.riskClass === riskClass) &&
        isEffective(r.effectiveFrom, r.effectiveTo),
    );

  const missingBpjsPrograms: string[] = [];
  if (!hasRate("BPJS_KES", "EMPLOYER")) missingBpjsPrograms.push("BPJS Kesehatan (Yayasan)");
  if (!hasRate("BPJS_KES", "EMPLOYEE")) missingBpjsPrograms.push("BPJS Kesehatan (Pegawai)");
  if (!hasRate("JHT", "EMPLOYER")) missingBpjsPrograms.push("JHT (Yayasan)");
  if (!hasRate("JHT", "EMPLOYEE")) missingBpjsPrograms.push("JHT (Pegawai)");
  if (!hasRate("JP", "EMPLOYER")) missingBpjsPrograms.push("JP (Yayasan)");
  if (!hasRate("JP", "EMPLOYEE")) missingBpjsPrograms.push("JP (Pegawai)");
  if (!hasRate("JKK", "EMPLOYER", jkkRiskClass)) {
    missingBpjsPrograms.push(`JKK (Yayasan - ${jkkRiskClass})`);
  }
  if (!hasRate("JKM", "EMPLOYER")) missingBpjsPrograms.push("JKM (Yayasan)");

  // Deteksi tumpang tindih rentang tanggal antar versi pada (program, party, riskClass) yang sama
  const overlappingRates: PayrollHubSummaryData["overlappingRates"] = [];
  const seenOverlapKey = new Set<string>();
  const groups = new Map<string, typeof rates>();
  for (const r of rates) {
    const key = `${r.program}|${r.party}|${r.riskClass ?? ""}`;
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  for (const [key, list] of groups.entries()) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!;
        const b = list[j]!;
        const aEnd = a.effectiveTo ? a.effectiveTo.getTime() : Number.POSITIVE_INFINITY;
        const bEnd = b.effectiveTo ? b.effectiveTo.getTime() : Number.POSITIVE_INFINITY;
        if (a.effectiveFrom.getTime() <= bEnd && b.effectiveFrom.getTime() <= aEnd) {
          if (!seenOverlapKey.has(key)) {
            seenOverlapKey.add(key);
            overlappingRates.push({
              program: a.program,
              party: a.party,
              riskClass: a.riskClass,
            });
          }
        }
      }
    }
  }

  // Cek batas upah JP (JP diperbarui tiap Maret setiap tahun oleh BPJS TK)
  const activeJpRate = rates
    .filter((r) => r.program === "JP" && isEffective(r.effectiveFrom, r.effectiveTo))
    .sort((a, b) => b.effectiveFrom.getTime() - a.effectiveFrom.getTime())[0];

  let jpCapWarning: string | null = null;
  if (!activeJpRate || !activeJpRate.wageCap) {
    jpCapWarning = "Batas upah Jaminan Pensiun (JP) belum ditetapkan pada tarif aktif.";
  } else {
    const marchThreshold = new Date(Date.UTC(year, 2, 1));
    if (month >= 3 && activeJpRate.effectiveFrom < marchThreshold) {
      jpCapWarning = `Batas upah JP aktif masih memakai versi ${activeJpRate.effectiveFrom.toISOString().slice(0, 10)}. Periksa penyesuaian tahunan per Maret ${year}.`;
    }
  }

  const withoutContract = activeEmployees.filter((e) => e.contracts.length === 0);

  return {
    targetYear: year,
    targetMonth: month,
    missingBpjsPrograms,
    overlappingRates,
    jpCapWarning,
    employeesWithoutContractCount: withoutContract.length,
    employeesWithoutContractSample: withoutContract.slice(0, 10).map((e) => ({
      id: e.id,
      employeeNo: e.employeeNo,
      fullName: e.fullName,
    })),
    totalActiveEmployees: activeEmployees.length,
    activeComponentsCount,
  };
}

export interface PayrollAuditHistoryItem {
  id: string;
  occurredAt: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
}

/**
 * Mengambil riwayat audit log untuk seluruh entitas pengaturan & eksekusi payroll
 */
export async function getPayrollAuditHistory(limit = 50): Promise<PayrollAuditHistoryItem[]> {
  const logs = await prisma.auditLog.findMany({
    where: {
      entityType: {
        in: [
          "PayrollSetting",
          "PayrollBranding",
          "StatutoryRate",
          "SalaryComponent",
          "EmployeeSalaryComponent",
          "PayrollPeriod",
        ],
      },
    },
    orderBy: { occurredAt: "desc" },
    take: limit,
    select: {
      id: true,
      occurredAt: true,
      actorEmail: true,
      action: true,
      entityType: true,
      entityId: true,
      before: true,
      after: true,
    },
  });

  return logs.map((l) => ({
    id: l.id,
    occurredAt: l.occurredAt.toISOString(),
    actorEmail: l.actorEmail || "Sistem",
    action: l.action,
    entityType: l.entityType,
    entityId: l.entityId,
    before: maskSensitiveData(l.before),
    after: maskSensitiveData(l.after),
  }));
}

export interface MatrixTemplateComponent {
  id: string;
  code: string;
  name: string;
  type: "EARNING" | "DEDUCTION";
  calcType: "FIXED" | "PERCENT_OF_BASE" | "MANUAL" | "DAILY_ATTENDANCE";
  defaultValue: number;
  category: string;
}

export interface EmployeeSalaryMatrixCell {
  componentId: string;
  status: "MENGIKUTI_TEMPLATE" | "PENYESUAIAN_KHUSUS";
  overrideId: string | null;
  valueType: "AMOUNT" | "PERCENT";
  overrideAmount: number | null;
  effectiveAmount: number;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  note: string | null;
}

export interface EmployeeSalaryMatrixRow {
  employeeId: string;
  employeeNo: string;
  fullName: string;
  departmentName: string;
  positionTitle: string;
  gradeCode: string | null;
  employmentTypeName: string;
  baseSalary: number;
  cells: Record<string, EmployeeSalaryMatrixCell>;
}

/**
 * Mengambil matriks komponen gaji pegawai aktif: "Mengikuti Template" vs "Penyesuaian Khusus"
 */
export async function getEmployeeSalaryMatrix(): Promise<{
  templateComponents: MatrixTemplateComponent[];
  rows: EmployeeSalaryMatrixRow[];
}> {
  const now = new Date();
  const [components, employees] = await Promise.all([
    prisma.salaryComponent.findMany({
      where: {
        isActive: true,
        isSystem: false,
        category: {
          notIn: ["EMPLOYER_BENEFIT", "EMPLOYEE_CONTRIBUTION", "TAX"],
        },
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.employee.findMany({
      where: { status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] } },
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        employeeNo: true,
        fullName: true,
        currentDepartment: { select: { name: true } },
        currentPosition: {
          select: {
            title: true,
            grade: {
              select: {
                code: true,
                allowanceDefaults: {
                  select: {
                    salaryComponentId: true,
                    valueType: true,
                    defaultAmount: true,
                  },
                },
              },
            },
          },
        },
        gradeOverrideId: true,
        gradeOverride: {
          select: {
            code: true,
            allowanceDefaults: {
              select: {
                salaryComponentId: true,
                valueType: true,
                defaultAmount: true,
              },
            },
          },
        },
        contracts: {
          where: { status: "ACTIVE" },
          orderBy: { startDate: "desc" },
          take: 1,
          select: {
            baseSalary: true,
            wageType: true,
            employmentTypeMaster: { select: { name: true } },
            type: true,
          },
        },
        salaryComponents: {
          where: {
            effectiveFrom: { lte: now },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: now } }],
          },
          orderBy: { effectiveFrom: "desc" },
        },
      },
    }),
  ]);

  const templateComponents: MatrixTemplateComponent[] = components.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    type: c.type,
    calcType: c.calcType,
    defaultValue: c.defaultValue ? Number(c.defaultValue) : 0,
    category: c.category,
  }));

  const rows: EmployeeSalaryMatrixRow[] = employees.map((emp) => {
    const activeContract = emp.contracts[0];
    const baseSalary = activeContract?.baseSalary ? Number(activeContract.baseSalary) : 0;
    const wageType = activeContract?.wageType ?? "MONTHLY";
    const rawGradeDefaults = emp.gradeOverrideId
      ? emp.gradeOverride?.allowanceDefaults
      : emp.currentPosition?.grade?.allowanceDefaults;
    const gradeDefaultMap = new Map(
      (rawGradeDefaults ?? []).map((gd) => [gd.salaryComponentId, gd]),
    );
    const cells: Record<string, EmployeeSalaryMatrixCell> = {};

    for (const comp of templateComponents) {
      const override = emp.salaryComponents.find((sc) => sc.componentId === comp.id);
      const gradeDefault = gradeDefaultMap.get(comp.id) ?? null;
      const templateAmount = resolveComponentTemplateAmount({
        calcType: comp.calcType,
        defaultValue: comp.defaultValue,
        baseSalary,
        wageType,
        gradeDefault,
      });

      if (override) {
        const rawOverrideAmt = Number(override.amount);
        const effectiveAmount =
          override.valueType === "PERCENT"
            ? Math.round((baseSalary * rawOverrideAmt) / 100)
            : Math.round(rawOverrideAmt);

        cells[comp.id] = {
          componentId: comp.id,
          status: "PENYESUAIAN_KHUSUS",
          overrideId: override.id,
          valueType: override.valueType,
          overrideAmount: rawOverrideAmt,
          effectiveAmount,
          effectiveFrom: override.effectiveFrom.toISOString().slice(0, 10),
          effectiveTo: override.effectiveTo ? override.effectiveTo.toISOString().slice(0, 10) : null,
          note: override.note,
        };
      } else {
        cells[comp.id] = {
          componentId: comp.id,
          status: "MENGIKUTI_TEMPLATE",
          overrideId: null,
          valueType: comp.calcType === "PERCENT_OF_BASE" ? "PERCENT" : "AMOUNT",
          overrideAmount: null,
          effectiveAmount: templateAmount,
          effectiveFrom: null,
          effectiveTo: null,
          note: null,
        };
      }
    }

    return {
      employeeId: emp.id,
      employeeNo: emp.employeeNo,
      fullName: emp.fullName,
      departmentName: emp.currentDepartment?.name || "-",
      positionTitle: emp.currentPosition?.title || "-",
      gradeCode: emp.gradeOverrideId
        ? (emp.gradeOverride?.code ?? null)
        : (emp.currentPosition?.grade?.code ?? null),
      employmentTypeName:
        activeContract?.employmentTypeMaster?.name || activeContract?.type || "-",
      baseSalary,
      cells,
    };
  });

  return { templateComponents, rows };
}

export interface GradeMatrixColumn {
  id: string;
  code: string;
  name: string;
  level: number;
  salaryMin: number | null;
  salaryMid: number | null;
  salaryMax: number | null;
  activeEmployeesCount: number;
}

export interface GradeMatrixCell {
  valueType: "AMOUNT" | "PERCENT";
  defaultAmount: number | null;
}

export interface GradeMatrixRow {
  componentId: string;
  code: string;
  name: string;
  type: "EARNING" | "DEDUCTION";
  calcType: "FIXED" | "PERCENT_OF_BASE" | "MANUAL" | "DAILY_ATTENDANCE";
  defaultValue: number;
  inBpjsBase: boolean;
  isPinned: boolean;
  cells: Record<string, GradeMatrixCell>;
}

/**
 * Mengambil matriks Template Paket Gaji per Grade (Komponen × P1..P5) beserta jumlah pegawai aktif terdampak.
 */
export async function getGradeSalaryTemplateMatrix(): Promise<{
  grades: GradeMatrixColumn[];
  rows: GradeMatrixRow[];
}> {
  const [rawGrades, components, employees] = await Promise.all([
    prisma.grade.findMany({
      where: { isActive: true },
      orderBy: [{ level: "asc" }, { code: "asc" }],
      include: {
        allowanceDefaults: true,
      },
    }),
    prisma.salaryComponent.findMany({
      where: {
        isActive: true,
        isSystem: false,
        category: {
          notIn: ["EMPLOYER_BENEFIT", "EMPLOYEE_CONTRIBUTION", "TAX"],
        },
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.employee.findMany({
      where: {
        deletedAt: null,
        status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] },
      },
      select: {
        gradeOverrideId: true,
        currentPosition: { select: { gradeId: true } },
      },
    }),
  ]);

  const countByGradeId = new Map<string, number>();
  for (const emp of employees) {
    const resolvedGradeId = emp.gradeOverrideId ?? emp.currentPosition?.gradeId ?? null;
    if (resolvedGradeId) {
      countByGradeId.set(resolvedGradeId, (countByGradeId.get(resolvedGradeId) ?? 0) + 1);
    }
  }

  const defaultLookup = new Map<string, { valueType: "AMOUNT" | "PERCENT"; defaultAmount: number }>();
  for (const g of rawGrades) {
    for (const ad of g.allowanceDefaults) {
      defaultLookup.set(`${g.id}:${ad.salaryComponentId}`, {
        valueType: ad.valueType,
        defaultAmount: Number(ad.defaultAmount),
      });
    }
  }

  const grades: GradeMatrixColumn[] = rawGrades.map((g) => ({
    id: g.id,
    code: g.code,
    name: g.name,
    level: g.level,
    salaryMin: g.salaryMin ? Number(g.salaryMin) : null,
    salaryMid: g.salaryMid ? Number(g.salaryMid) : null,
    salaryMax: g.salaryMax ? Number(g.salaryMax) : null,
    activeEmployeesCount: countByGradeId.get(g.id) ?? 0,
  }));

  const rows: GradeMatrixRow[] = components.map((comp) => {
    const cells: Record<string, GradeMatrixCell> = {};
    for (const g of rawGrades) {
      const hit = defaultLookup.get(`${g.id}:${comp.id}`);
      cells[g.id] = hit
        ? { valueType: hit.valueType, defaultAmount: hit.defaultAmount }
        : {
            valueType: comp.calcType === "PERCENT_OF_BASE" ? "PERCENT" : "AMOUNT",
            defaultAmount: null,
          };
    }

    return {
      componentId: comp.id,
      code: comp.code,
      name: comp.name,
      type: comp.type,
      calcType: comp.calcType,
      defaultValue: comp.defaultValue ? Number(comp.defaultValue) : 0,
      inBpjsBase: comp.inBpjsBase,
      isPinned: comp.isPinned,
      cells,
    };
  });

  return { grades, rows };
}
