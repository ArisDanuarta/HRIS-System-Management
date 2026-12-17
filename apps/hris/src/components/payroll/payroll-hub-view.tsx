"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  LayoutGrid,
  Receipt,
  ShieldCheck,
  Calculator,
  PlayCircle,
  Landmark,
  History,
  AlertTriangle,
  CheckCircle2,
  ArrowLeft,
  ExternalLink,
  Lock,
  BookOpen,
  Award,
  Users,
} from "lucide-react";
import type { JkkRiskClass, PtkpStatus, TaxMethod } from "@pspk/db";
import { formatDateTime, formatRupiah, summarizeAuditLog } from "@pspk/shared";
import { CurrencyInput } from "@pspk/ui";
import {
  BIAYA_JABATAN_RATE,
  MAX_BIAYA_JABATAN_ANNUAL,
  MAX_BIAYA_JABATAN_MONTHLY,
  PASAL_17_BRACKETS,
  PTKP_ANNUAL_AMOUNT,
  PTKP_TO_TER_CATEGORY,
} from "@/server/services/tax/ter-tables";
import {
  calculateEmployeePayslipPure,
  type MasterSalaryComponentInput,
  type StatutoryRateInput,
} from "@/lib/payroll/payslip-calculator-core";
import type {
  EmployeeSalaryMatrixRow,
  GradeMatrixColumn,
  GradeMatrixRow,
  MatrixTemplateComponent,
  PayrollAuditHistoryItem,
  PayrollHubSummaryData,
  PayrollSettingsData,
} from "@/server/queries/payroll-settings.queries";
import { SalaryComponentsTable } from "./salary-components-table";
import type { SalaryComponentItem } from "./salary-component-modal";
import { PayrollSettingsView, type StatutoryRateItem } from "./payroll-settings-view";
import { SalaryMatrixPanel } from "./salary-matrix-panel";
import { GradeTemplateMatrixPanel } from "./grade-template-matrix-panel";
import { GradeManagement } from "@/components/tata-kelola/grade-management";
import type { GradeItem } from "@/server/queries/grade.queries";

export type PayrollHubTab =
  | "ringkasan"
  | "grade"
  | "komponen"
  | "matriks-pegawai"
  | "bpjs"
  | "pajak"
  | "simulasi"
  | "slip-bank"
  | "riwayat";

const VALID_TABS: PayrollHubTab[] = [
  "ringkasan",
  "grade",
  "komponen",
  "matriks-pegawai",
  "bpjs",
  "pajak",
  "simulasi",
  "slip-bank",
  "riwayat",
];

function resolveTab(raw: string | null): PayrollHubTab {
  if (!raw) return "ringkasan";
  if (raw === "grade" || raw === "grade-template" || raw === "matriks-grade") return "grade";
  if (raw === "payroll-komponen" || raw === "komponen") return "komponen";
  if (raw === "matriks-pegawai" || raw === "matriks") return "matriks-pegawai";
  if (raw === "payroll-tarif" || raw === "tarif-bpjs" || raw === "bpjs") return "bpjs";
  if (raw === "bank-pengirim" || raw === "dokumen-bank" || raw === "kop-dokumen" || raw === "slip-bank") {
    return "slip-bank";
  }
  if (VALID_TABS.includes(raw as PayrollHubTab)) return raw as PayrollHubTab;
  return "ringkasan";
}

interface PayrollHubViewProps {
  summary: PayrollHubSummaryData;
  salaryComponents: SalaryComponentItem[];
  payrollSettings: PayrollSettingsData;
  statutoryRates: StatutoryRateItem[];
  auditHistory: PayrollAuditHistoryItem[];
  matrixData: {
    templateComponents: MatrixTemplateComponent[];
    rows: EmployeeSalaryMatrixRow[];
  };
  gradeMatrixData: {
    grades: GradeMatrixColumn[];
    rows: GradeMatrixRow[];
  };
  grades: GradeItem[];
  canManagePayroll: boolean;
  canManageRegulations: boolean;
}

const TABS: Array<{ id: PayrollHubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "ringkasan", label: "Ringkasan", icon: LayoutGrid },
  { id: "grade", label: "Grade & Template Gaji", icon: Award },
  { id: "komponen", label: "Komponen Gaji", icon: Receipt },
  { id: "matriks-pegawai", label: "Matriks Pegawai", icon: Users },
  { id: "bpjs", label: "Tarif BPJS & JKK", icon: ShieldCheck },
  { id: "pajak", label: "Pajak PPh 21", icon: Calculator },
  { id: "simulasi", label: "Simulasi", icon: PlayCircle },
  { id: "slip-bank", label: "Slip & Bank", icon: Landmark },
  { id: "riwayat", label: "Riwayat Audit", icon: History },
];

export function PayrollHubView({
  summary,
  salaryComponents,
  payrollSettings,
  statutoryRates,
  auditHistory,
  matrixData,
  gradeMatrixData,
  grades,
  canManagePayroll,
  canManageRegulations,
}: PayrollHubViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeTab = resolveTab(searchParams.get("tab"));

  const [historyFilter, setHistoryFilter] = useState<string>("ALL");

  // Simulasi tab state
  const [simBaseSalaryInput, setSimBaseSalaryInput] = useState<string>("10000000");
  const [simAllowanceInput, setSimAllowanceInput] = useState<string>("0");
  const simBaseSalary = Math.max(0, Number(simBaseSalaryInput) || 0);
  const simAllowance = Math.max(0, Number(simAllowanceInput) || 0);
  const [simPtkp, setSimPtkp] = useState<PtkpStatus>("TK_0");
  const [simTaxMethod, setSimTaxMethod] = useState<TaxMethod>("GROSS");
  const [simAppliesBpjs, setSimAppliesBpjs] = useState<boolean>(true);
  const [simMonth, setSimMonth] = useState<number>(3);

  const handleTabChange = (tab: PayrollHubTab) => {
    router.push(`/tata-kelola/payroll?tab=${tab}`, { scroll: false });
  };

  const systemComponents = useMemo(
    () => salaryComponents.filter((c) => c.isSystem),
    [salaryComponents],
  );
  const foundationComponents = useMemo(
    () => salaryComponents.filter((c) => !c.isSystem),
    [salaryComponents],
  );

  const simResult = useMemo(() => {
    try {
      const year = new Date().getFullYear();
      const masterInputs: MasterSalaryComponentInput[] = salaryComponents
        .filter((c) => c.isActive)
        .map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          type: c.type as "EARNING" | "DEDUCTION",
          calcType: c.calcType as "FIXED" | "PERCENT_OF_BASE" | "MANUAL" | "DAILY_ATTENDANCE",
          defaultValue: c.defaultValue,
          category: c.category as MasterSalaryComponentInput["category"],
          taxTreatment: c.taxTreatment as MasterSalaryComponentInput["taxTreatment"],
          inBpjsBase: c.inBpjsBase,
          isPinned: c.isPinned,
          slotCode: c.slotCode,
          sortOrder: c.sortOrder,
          isSystem: c.isSystem,
          isActive: c.isActive,
        }));

      const rateInputs: StatutoryRateInput[] = statutoryRates.map((r) => ({
        id: r.id,
        program: r.program as StatutoryRateInput["program"],
        party: r.party as StatutoryRateInput["party"],
        riskClass: r.riskClass as StatutoryRateInput["riskClass"],
        rate: r.rate,
        wageCap: r.wageCap,
        effectiveFrom: new Date(`${r.effectiveFrom}T00:00:00.000Z`),
        effectiveTo: r.effectiveTo ? new Date(`${r.effectiveTo}T00:00:00.000Z`) : null,
      }));

      const extraComp = foundationComponents.find(
        (c) => c.isActive && c.type === "EARNING" && c.code !== "BASE_SALARY",
      );

      const empComponents =
        simAllowance > 0 && extraComp
          ? [
              {
                componentId: extraComp.id,
                valueType: "AMOUNT" as const,
                amount: simAllowance,
                effectiveFrom: new Date(Date.UTC(year, simMonth - 1, 1)),
                effectiveTo: null,
              },
            ]
          : [];

      const res = calculateEmployeePayslipPure({
        year,
        month: simMonth,
        employee: {
          id: "sim",
          employeeNo: "SIM-001",
          fullName: "Simulasi Pegawai",
          joinDate: new Date(Date.UTC(year, 0, 1)),
          ptkpStatus: simPtkp,
          taxMethod: simTaxMethod,
          bankName: payrollSettings.senderBankName,
          bankAccountEnc: null,
          departmentName: "Riset & Kebijakan",
          positionTitle: "Peneliti",
          gradeCode: null,
          gradeName: null,
          employmentTypeName: "PKWTT",
          appliesBpjs: simAppliesBpjs,
          wageType: "MONTHLY",
          baseSalary: simBaseSalary,
          hourlyRate: 0,
          totalHours: 0,
          salaryComponents: empComponents,
        },
        masterComponents: masterInputs,
        statutoryRates: rateInputs,
        jkkRiskClass: payrollSettings.jkkRiskClass as JkkRiskClass,
      });

      return { ok: true as const, data: res };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : "Simulasi gagal dijalankan.",
      };
    }
  }, [
    salaryComponents,
    statutoryRates,
    foundationComponents,
    simBaseSalary,
    simAllowance,
    simPtkp,
    simTaxMethod,
    simAppliesBpjs,
    simMonth,
    payrollSettings.senderBankName,
    payrollSettings.jkkRiskClass,
  ]);

  const filteredHistory = useMemo(() => {
    if (historyFilter === "ALL") return auditHistory;
    return auditHistory.filter((item) => item.entityType === historyFilter);
  }, [auditHistory, historyFilter]);

  const hasHealthWarnings =
    summary.missingBpjsPrograms.length > 0 ||
    summary.overlappingRates.length > 0 ||
    Boolean(summary.jpCapWarning) ||
    summary.employeesWithoutContractCount > 0;

  return (
    <div className="flex flex-col gap-6 max-w-[1440px] w-full min-w-0 mx-auto pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link
            href="/tata-kelola"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#102E50] mb-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Tata Kelola HR</span>
          </Link>
          <h1 className="text-xl sm:text-2xl font-bold text-[#102E50] font-serif">
            Pusat Pengaturan Payroll & Pajak
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Konfigurasi terpadu grade &amp; template gaji, komponen gaji, tarif BPJS, aturan PPh 21, dan rekening lembaga.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/panduan-pajak"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#102E50]" />
            <span>Panduan Pajak PPh 21</span>
          </Link>
          <Link
            href="/payroll"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d]"
          >
            <span>Buka Eksekusi Payroll</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Desktop Horizontal Tabs */}
      <div className="hidden md:flex items-center gap-1.5 border-b border-slate-200 pb-2 overflow-x-auto">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? "bg-[#102E50] text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? "text-[#F2AF3E]" : "text-slate-400"}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mobile Select Dropdown */}
      <div className="md:hidden">
        <select
          value={activeTab}
          onChange={(e) => handleTabChange(e.target.value as PayrollHubTab)}
          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800"
        >
          {TABS.map((tab) => (
            <option key={tab.id} value={tab.id}>
              {tab.label}
            </option>
          ))}
        </select>
      </div>

      {/* TAB 1: RINGKASAN */}
      {activeTab === "ringkasan" && (
        <div className="space-y-6">
          <div
            className={`rounded-2xl border p-4 sm:p-5 flex items-start gap-3 ${
              hasHealthWarnings
                ? "bg-amber-50/70 border-amber-200 text-amber-950"
                : "bg-emerald-50 border-emerald-200 text-emerald-950"
            }`}
          >
            {hasHealthWarnings ? (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-2 text-xs flex-1">
              <div className="font-bold text-sm">
                {hasHealthWarnings
                  ? "Pemeriksaan Kesiapan Payroll Membutuhkan Perhatian"
                  : "Seluruh Konfigurasi Regulasi & Komponen Siap Digunakan"}
              </div>
              {summary.missingBpjsPrograms.length > 0 && (
                <div className="text-rose-700 font-medium">
                  Tarif BPJS aktif belum lengkap untuk bulan ini:{" "}
                  {summary.missingBpjsPrograms.join(", ")}.
                </div>
              )}
              {summary.overlappingRates.length > 0 && (
                <div className="text-rose-700 font-medium">
                  Terdeteksi rentang tanggal tarif BPJS tumpang tindih pada:{" "}
                  {summary.overlappingRates.map((r) => `${r.program} (${r.party})`).join(", ")}.
                </div>
              )}
              {summary.jpCapWarning && (
                <div className="text-amber-800">{summary.jpCapWarning}</div>
              )}
              {summary.employeesWithoutContractCount > 0 && (
                <div className="text-amber-800">
                  Terdapat {summary.employeesWithoutContractCount} pegawai aktif tanpa kontrak kerja aktif (
                  {summary.employeesWithoutContractSample.map((e) => e.fullName).join(", ")}).
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Pegawai Aktif</div>
              <div className="text-2xl font-bold text-[#102E50] mt-1">
                {summary.totalActiveEmployees} Orang
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Komponen Gaji Aktif</div>
              <div className="text-2xl font-bold text-[#102E50] mt-1">
                {summary.activeComponentsCount} Item
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Kelas Risiko JKK</div>
              <div className="text-lg font-bold text-[#102E50] mt-1">
                {payrollSettings.jkkRiskClass}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Rekening Pengirim</div>
              <div className="text-sm font-bold text-[#102E50] mt-1 truncate">
                {payrollSettings.senderBankName}
              </div>
              <div className="text-[11px] text-slate-500 font-mono">
                {payrollSettings.senderAccountMasked}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: GRADE & TEMPLATE GAJI */}
      {activeTab === "grade" && (
        <div className="space-y-6">
          {!canManagePayroll && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Mode baca-saja: Anda memiliki izin melihat konfigurasi payroll, namun perubahan template atau grade membutuhkan izin pengelolaan payroll.
            </div>
          )}

          <GradeTemplateMatrixPanel
            grades={gradeMatrixData.grades}
            rows={gradeMatrixData.rows}
            canManagePayroll={canManagePayroll}
          />

          <GradeManagement
            grades={grades}
            hideMatrixLink={true}
          />
        </div>
      )}

      {/* TAB 3: KOMPONEN GAJI */}
      {activeTab === "komponen" && (
        <div className="space-y-6">
          {!canManagePayroll && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Mode baca-saja: Anda memiliki izin melihat konfigurasi payroll, namun perubahan komponen membutuhkan izin pengelolaan payroll.
            </div>
          )}

          <SalaryComponentsTable components={foundationComponents} isEmbedded={true} />

          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#102E50]" />
              <h3 className="text-sm font-bold text-slate-900 font-serif">
                Komponen Otomatis Sistem ({systemComponents.length})
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              Komponen ini dikelola otomatis oleh mesin kalkulasi BPJS, PPh 21, dan gaji pokok sehingga tidak dapat dihapus manual.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {systemComponents.map((c) => (
                <div
                  key={c.id}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-slate-800">{c.name}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{c.code}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-200/80 text-slate-700 text-[10px] font-semibold">
                    {c.type === "EARNING" ? "Pendapatan" : "Potongan"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: MATRIKS PEGAWAI */}
      {activeTab === "matriks-pegawai" && (
        <div className="space-y-6">
          {!canManagePayroll && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Mode baca-saja: Anda memiliki izin melihat konfigurasi payroll, namun penyesuaian khusus pegawai membutuhkan izin pengelolaan payroll.
            </div>
          )}

          <SalaryMatrixPanel
            templateComponents={matrixData.templateComponents}
            rows={matrixData.rows}
            canManagePayroll={canManagePayroll}
          />
        </div>
      )}

      {/* TAB 5: TARIF BPJS & JKK */}
      {activeTab === "bpjs" && (
        <PayrollSettingsView
          initialSettings={payrollSettings}
          statutoryRates={statutoryRates}
          isEmbedded={true}
          activeSubTab="rates"
          hideSubNav={true}
          canManageRegulations={canManageRegulations}
        />
      )}

      {/* TAB 4: PAJAK PPH 21 */}
      {activeTab === "pajak" && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-[#102E50] font-serif">
                Parameter Aktif PPh 21 (PP 58/2023 & PMK 168/2023)
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Seluruh angka bersumber langsung dari tabel regulasi sistem.
              </p>
            </div>
            <Link
              href="/panduan-pajak"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5 text-[#F2AF3E]" />
              <span>Buka Panduan Pajak Lengkap</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h4 className="text-sm font-bold text-slate-900">Status PTKP & Kategori TER</h4>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {Object.entries(PTKP_ANNUAL_AMOUNT).map(([status, amount]) => (
                  <div
                    key={status}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between"
                  >
                    <div>
                      <span className="font-bold text-slate-800">{status.replace("_", "/")}</span>
                      <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                        {PTKP_TO_TER_CATEGORY[status as PtkpStatus]?.replace("_", " ")}
                      </span>
                    </div>
                    <span className="font-mono text-slate-700">{formatRupiah(amount)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
              <h4 className="text-sm font-bold text-slate-900">
                Biaya Jabatan & Lapisan Pasal 17 UU HPP
              </h4>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1">
                <div>
                  Biaya Jabatan:{" "}
                  <strong>{(BIAYA_JABATAN_RATE * 100).toFixed(0)}%</strong> dari bruto, maksimal{" "}
                  <strong>{formatRupiah(MAX_BIAYA_JABATAN_MONTHLY)}/bulan</strong> (
                  <strong>{formatRupiah(MAX_BIAYA_JABATAN_ANNUAL)}/tahun</strong>).
                </div>
              </div>
              <div className="space-y-1.5 text-xs">
                {PASAL_17_BRACKETS.map((b, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between p-2 rounded-lg border border-slate-100"
                  >
                    <span className="text-slate-600">
                      Lapisan {idx + 1}:{" "}
                      {b.limit ? `s.d. ${formatRupiah(b.limit)}` : "Di atas Rp 5.000.000.000"}
                    </span>
                    <span className="font-bold font-mono text-[#102E50]">
                      {(b.rate * 100).toFixed(0)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: SIMULASI */}
      {activeTab === "simulasi" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[#102E50] font-serif">
              Parameter Simulasi Gaji & Pajak
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Gaji Pokok (Rp)</label>
                <CurrencyInput
                  showPrefix
                  value={simBaseSalaryInput}
                  onValueChange={setSimBaseSalaryInput}
                  placeholder="10.000.000"
                  className="w-full rounded-lg border border-slate-200 pr-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tunjangan Kena Pajak Tambahan (Rp)
                </label>
                <CurrencyInput
                  showPrefix
                  value={simAllowanceInput}
                  onValueChange={setSimAllowanceInput}
                  placeholder="0"
                  className="w-full rounded-lg border border-slate-200 pr-3 py-2 font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status PTKP</label>
                  <select
                    value={simPtkp}
                    onChange={(e) => setSimPtkp(e.target.value as PtkpStatus)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  >
                    {Object.keys(PTKP_ANNUAL_AMOUNT).map((k) => (
                      <option key={k} value={k}>
                        {k.replace("_", "/")}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Metode Pajak</label>
                  <select
                    value={simTaxMethod}
                    onChange={(e) => setSimTaxMethod(e.target.value as TaxMethod)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  >
                    <option value="GROSS">GROSS (Ditanggung Pegawai)</option>
                    <option value="NETT">NETT (Ditanggung Yayasan)</option>
                    <option value="GROSS_UP">GROSS_UP (Tunjangan Pajak)</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bulan (1-11 TER)</label>
                  <select
                    value={simMonth}
                    onChange={(e) => setSimMonth(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2"
                  >
                    {Array.from({ length: 11 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>
                        Bulan {m}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="inline-flex items-center gap-2 pt-5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={simAppliesBpjs}
                    onChange={(e) => setSimAppliesBpjs(e.target.checked)}
                    className="w-4 h-4 rounded text-[#102E50]"
                  />
                  <span className="font-semibold text-slate-700">Ikut BPJS</span>
                </label>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-[#102E50] font-serif">
              Hasil Rincian Simulasi (Tanpa Menyimpan ke DB)
            </h3>
            {!simResult.ok ? (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800">
                {simResult.error}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-slate-50">
                    <div className="text-[11px] text-slate-500">Penghasilan Tunai</div>
                    <div className="font-bold font-mono text-slate-900 mt-0.5">
                      {formatRupiah(simResult.data.cashEarningsAmount)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50">
                    <div className="text-[11px] text-slate-500">Bruto Kena Pajak</div>
                    <div className="font-bold font-mono text-slate-900 mt-0.5">
                      {formatRupiah(simResult.data.taxableGross)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50">
                    <div className="text-[11px] text-slate-500">
                      PPh 21 ({simResult.data.terCategory?.replace("_", " ")}{" "}
                      {simResult.data.terRate !== null
                        ? `${(simResult.data.terRate * 100).toFixed(2)}%`
                        : ""}
                      )
                    </div>
                    <div className="font-bold font-mono text-rose-700 mt-0.5">
                      {formatRupiah(simResult.data.pph21Amount)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#102E50] text-white">
                    <div className="text-[11px] text-slate-300">Gaji Bersih (THP)</div>
                    <div className="font-bold font-mono text-[#F2AF3E] mt-0.5">
                      {formatRupiah(simResult.data.netAmount)}
                    </div>
                  </div>
                </div>

                {simResult.data.terRate === 0 && simResult.data.pph21Amount === 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                    Bruto kena pajak ({formatRupiah(simResult.data.taxableGross)}) berada pada lapisan TER 0% untuk status {simPtkp.replace("_", "/")}, sehingga PPh 21 bernilai Rp 0 untuk seluruh metode pajak (GROSS, NETT, maupun GROSS_UP).
                  </div>
                )}

                <div className="border border-slate-100 rounded-xl divide-y divide-slate-100">
                  {simResult.data.lines.map((line, i) => (
                    <div key={i} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-medium text-slate-800">{line.label}</span>
                        <span className="ml-2 text-[10px] text-slate-400 font-mono">
                          {line.code}
                        </span>
                      </div>
                      <span
                        className={`font-mono font-semibold ${
                          line.type === "DEDUCTION" ? "text-rose-700" : "text-emerald-700"
                        }`}
                      >
                        {line.type === "DEDUCTION" ? "-" : "+"}
                        {formatRupiah(line.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: SLIP & BANK */}
      {activeTab === "slip-bank" && (
        <div className="space-y-6">
          <PayrollSettingsView
            initialSettings={payrollSettings}
            isEmbedded={true}
            activeSubTab="bank"
            hideSubNav={true}
          />
          <PayrollSettingsView
            initialSettings={payrollSettings}
            statutoryRates={statutoryRates}
            isEmbedded={true}
            activeSubTab="document"
            hideSubNav={true}
          />
        </div>
      )}

      {/* TAB 7: RIWAYAT AUDIT */}
      {activeTab === "riwayat" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 font-serif">
                Riwayat Audit Perubahan Pengaturan & Payroll
              </h3>
              <p className="text-xs text-slate-500">
                Menampilkan 50 catatan audit terbaru untuk regulasi, komponen, pengaturan, dan periode payroll.
              </p>
            </div>
            <select
              value={historyFilter}
              onChange={(e) => setHistoryFilter(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs bg-white"
            >
              <option value="ALL">Semua Data ({auditHistory.length})</option>
              <option value="StatutoryRate">Tarif BPJS &amp; Regulasi</option>
              <option value="SalaryComponent">Komponen Gaji</option>
              <option value="EmployeeSalaryComponent">Komponen Gaji Karyawan</option>
              <option value="PayrollSetting">Pengaturan Slip &amp; Bank</option>
              <option value="PayrollBranding">Identitas Visual Slip Gaji</option>
              <option value="PayrollPeriod">Periode Penggajian</option>
            </select>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Belum ada catatan audit pada kategori yang dipilih.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredHistory.map((item) => {
                const summary = summarizeAuditLog({
                  app: "hris",
                  action: item.action,
                  entityType: item.entityType,
                  entityId: item.entityId,
                  before: item.before,
                  after: item.after,
                });
                const hasBefore = item.before !== null && item.before !== undefined;
                const hasAfter = item.after !== null && item.after !== undefined;

                return (
                  <div key={item.id} className="p-4 text-xs space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <p className="font-semibold text-slate-900 leading-snug">
                          {summary.headline}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            title={`Kode aksi: ${item.action}`}
                            className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold"
                          >
                            {summary.actionLabel}
                          </span>
                          <span
                            title={item.entityType}
                            className="px-2 py-0.5 rounded bg-[#102E50]/10 text-[#102E50] text-[10px] font-semibold"
                          >
                            {summary.entityLabel}
                          </span>
                          <span className="text-slate-500">oleh {item.actorEmail}</span>
                          {summary.detailHint && (
                            <span className="text-slate-500">• {summary.detailHint}</span>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400 whitespace-nowrap">
                        {formatDateTime(item.occurredAt)}
                      </span>
                    </div>

                    {(hasBefore || hasAfter) && (
                      <details className="text-[11px] text-slate-600">
                        <summary className="cursor-pointer text-[#102E50] font-semibold">
                          Lihat rincian perubahan
                        </summary>
                        <div className="mt-2 space-y-2">
                          {summary.changes.length > 0 && (
                            <div className="rounded-lg border border-slate-200 overflow-x-auto">
                              <table className="w-full text-left border-collapse text-[11px]">
                                <thead>
                                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                                    <th className="py-1.5 px-2.5">Informasi</th>
                                    {hasBefore && (
                                      <th className="py-1.5 px-2.5">
                                        {hasAfter ? "Nilai Sebelumnya" : "Data Sebelum Dihapus"}
                                      </th>
                                    )}
                                    {hasAfter && (
                                      <th className="py-1.5 px-2.5">
                                        {hasBefore ? "Nilai Sesudah" : "Nilai Tercatat"}
                                      </th>
                                    )}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {summary.changes.map((row) => (
                                    <tr
                                      key={row.fieldKey}
                                      className={row.changed ? "bg-amber-50/40" : "bg-white"}
                                    >
                                      <td className="py-1.5 px-2.5 font-medium text-slate-800 align-top">
                                        <span>{row.fieldLabel}</span>
                                        {row.changed && (
                                          <span className="ml-1.5 px-1 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-semibold">
                                            Berubah
                                          </span>
                                        )}
                                      </td>
                                      {hasBefore && (
                                        <td className="py-1.5 px-2.5 text-slate-600 align-top break-words max-w-xs">
                                          <span className={row.changed ? "line-through text-rose-700/80" : ""}>
                                            {row.beforeDisplay}
                                          </span>
                                        </td>
                                      )}
                                      {hasAfter && (
                                        <td className="py-1.5 px-2.5 text-slate-900 align-top break-words max-w-xs">
                                          <span className={row.changed ? "text-emerald-800 font-semibold" : ""}>
                                            {row.afterDisplay}
                                          </span>
                                        </td>
                                      )}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          <details className="text-[10px] text-slate-500">
                            <summary className="cursor-pointer hover:text-slate-700">
                              Lihat data teknis (JSON)
                            </summary>
                            <div className="mt-1.5 grid grid-cols-1 md:grid-cols-2 gap-2">
                              <pre className="p-2 rounded bg-slate-50 overflow-x-auto">
                                {JSON.stringify(item.before ?? null, null, 2)}
                              </pre>
                              <pre className="p-2 rounded bg-slate-50 overflow-x-auto">
                                {JSON.stringify(item.after ?? null, null, 2)}
                              </pre>
                            </div>
                          </details>
                        </div>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
