"use client";

import React, { useState, useTransition, useMemo } from "react";
import Link from "next/link";
import { formatRupiah, formatDate } from "@pspk/shared";
import {
  Users,
  CreditCard,
  Download,
  Play,
  RotateCcw,
  CheckCircle2,
  TrendingUp,
  Lock,
  Search,
  AlertCircle,
  Eye,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Clock,
  FileSpreadsheet,
  ExternalLink,
  AlertTriangle,
  Calculator,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  calculatePayrollAction,
  approvePayrollAction,
  publishPayrollAction,
  lockPayrollAction,
  revertPayrollAction,
  exportPayrollExcelAction,
  exportPayrollBankCsvAction,
} from "@/server/actions/payroll.actions";
import { PayslipDetailModal, PayslipDetailData } from "./payslip-detail-modal";
import { TimesheetInputModal } from "./timesheet-input-modal";

interface PeriodDetail {
  id: string;
  year: number;
  month: number;
  kind: "REGULAR" | "THR";
  status: "DRAFT" | "CALCULATED" | "APPROVED" | "PUBLISHED" | "LOCKED";
  cutoffDate: Date | string | null;
  lockedAt: Date | string | null;
  totalEmployees: number;
  totalGross: number;
  totalCashEarnings?: number;
  totalDeduction: number;
  totalNet: number;
  institutionSettings?: {
    institutionName: string;
    subHeader: string;
    addressLine: string | null;
    logoUrl: string | null;
    headerBannerUrl: string | null;
    borderStyle: string;
    disclaimerText: string;
    authorizedSignerName: string | null;
    authorizedSignerTitle: string | null;
    signatureUrl: string | null;
    stampUrl: string | null;
    showBankInfo?: boolean;
    bpjsFootnoteText?: string | null;
    nettTaxFootnoteText?: string | null;
  } | null;
  payslips: PayslipDetailData[];
  timesheetValidation?: {
    canProceed: boolean;
    totalHourlyEmployees: number;
    approvedTimesheetsCount: number;
    blockers: Array<{
      employeeId: string;
      employeeName: string;
      employeeNo: string;
      submissionId?: string;
      submissionTitle?: string;
      submissionStatus?: string;
      totalHours?: number;
      reason: "MISSING_TIMESHEET" | "PENDING_APPROVAL";
      pendingReviewers: string[];
    }>;
  };
  manualComponentOptions?: Array<{
    id: string;
    code: string;
    name: string;
    type: "EARNING" | "DEDUCTION";
  }>;
}

interface PayrollDetailViewProps {
  period: PeriodDetail;
}

export function PayrollDetailView({ period }: PayrollDetailViewProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDeptFilter, setSelectedDeptFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;
  const [selectedPayslipId, setSelectedPayslipId] = useState<string | null>(null);
  const selectedPayslip = period.payslips.find((p) => p.id === selectedPayslipId) ?? null;
  const [timesheetPayslip, setTimesheetPayslip] = useState<PayslipDetailData | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // State untuk Dropdown Ekspor Payroll Responsif
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const exportDropdownRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        exportDropdownRef.current &&
        !exportDropdownRef.current.contains(event.target as Node)
      ) {
        setIsExportOpen(false);
      }
    }
    if (isExportOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isExportOpen]);

  const monthNames = [
    "Januari",
    "Februari",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agustus",
    "September",
    "Oktober",
    "November",
    "Desember",
  ];
  const periodTitle = `${period.kind === "THR" ? "THR" : "Gaji Reguler"} - ${monthNames[period.month - 1]} ${period.year}`;

  // Filter daftar departemen unik (di-memoize untuk performa 60 FPS)
  const departments = useMemo(() => {
    return Array.from(
      new Set(
        period.payslips.map((p) => p.employee.currentDepartment?.name).filter(Boolean) as string[],
      ),
    );
  }, [period.payslips]);

  // Filter slip (di-memoize untuk pencarian instan tanpa frame drop)
  const filteredPayslips = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    return period.payslips.filter((p) => {
      const matchSearch =
        q === "" ||
        p.employee.fullName.toLowerCase().includes(q) ||
        p.employee.employeeNo.toLowerCase().includes(q);

      const matchDept =
        selectedDeptFilter === "ALL" || p.employee.currentDepartment?.name === selectedDeptFilter;

      return matchSearch && matchDept;
    });
  }, [period.payslips, searchTerm, selectedDeptFilter]);

  const totalItems = filteredPayslips.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(Math.max(currentPage, 1), totalPages);
  const startIndex = (safeCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalItems);
  const paginatedPayslips = filteredPayslips.slice(startIndex, endIndex);

  // Action Handlers
  const handleCalculate = () => {
    setActionError(null);
    setActionSuccess(null);
    startTransition(async () => {
      const res = await calculatePayrollAction({ periodId: period.id });
      if (!res.ok) setActionError(res.error);
      else setActionSuccess(res.message);
    });
  };

  const handleApprove = () => {
    setActionError(null);
    setActionSuccess(null);
    startTransition(async () => {
      const res = await approvePayrollAction({ periodId: period.id });
      if (!res.ok) setActionError(res.error);
      else setActionSuccess(res.message);
    });
  };

  const handlePublish = () => {
    setActionError(null);
    setActionSuccess(null);
    startTransition(async () => {
      const res = await publishPayrollAction({ periodId: period.id });
      if (!res.ok) setActionError(res.error);
      else setActionSuccess(res.message);
    });
  };

  const [showRevertConfirm, setShowRevertConfirm] = useState(false);
  const [revertReason, setRevertReason] = useState("");
  const isTimesheetBlocked = Boolean(
    period.timesheetValidation &&
    period.timesheetValidation.totalHourlyEmployees > 0 &&
    !period.timesheetValidation.canProceed,
  );

  const handleLock = () => {
    setActionError(null);
    setActionSuccess(null);
    startTransition(async () => {
      const res = await lockPayrollAction({ periodId: period.id });
      if (!res.ok) setActionError(res.error);
      else setActionSuccess(res.message);
    });
  };

  const handleRevert = () => {
    setActionError(null);
    setActionSuccess(null);
    startTransition(async () => {
      const res = await revertPayrollAction({ periodId: period.id, reason: revertReason });
      if (!res.ok) {
        setActionError(res.error);
      } else {
        setShowRevertConfirm(false);
        setRevertReason("");
        setActionSuccess(res.message);
      }
    });
  };

  const handleExportExcel = async () => {
    setIsExportOpen(false);
    setActionError(null);
    setIsExportingExcel(true);
    try {
      const res = await exportPayrollExcelAction({ periodId: period.id });
      if (!res.ok) {
        setActionError(res.error);
        return;
      }

      // Konversi base64 string ke Blob dan unduh file di browser
      const binaryString = window.atob(res.base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", res.filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      setActionError("Terjadi kesalahan saat mengunduh berkas Excel.");
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportCsv = async () => {
    setIsExportOpen(false);
    setActionError(null);
    setIsExportingCsv(true);
    try {
      const res = await exportPayrollBankCsvAction({ periodId: period.id });
      if (!res.ok) {
        setActionError(res.error);
        return;
      }

      // Berkas CSV telah memiliki UTF-8 BOM (\uFEFF) dari server service
      const blob = new Blob([res.csvContent], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.setAttribute("href", url);
      link.setAttribute("download", res.filename);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      setActionError("Terjadi kesalahan saat mengunduh berkas CSV transfer perbankan.");
    } finally {
      setIsExportingCsv(false);
    }
  };

  // Stepper tahap siklus
  const steps = [
    { key: "DRAFT", label: "1. Draf Awal" },
    { key: "CALCULATED", label: "2. Kalkulasi" },
    { key: "APPROVED", label: "3. Disetujui HR" },
    { key: "PUBLISHED", label: "4. Dipublikasi" },
    { key: "LOCKED", label: "5. Terkunci" },
  ];

  const stepIndex = steps.findIndex((s) => s.key === period.status);

  return (
    <div className="space-y-6 w-full min-w-0 max-w-full">
      {/* Tombol Kembali & Header Periode */}
      <div>
        <Link
          href="/payroll"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-[#102E50] mb-2 transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Kembali ke Daftar Periode</span>
        </Link>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 font-serif leading-tight break-words">
                {periodTitle}
              </h1>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-mono shrink-0">
                {period.kind}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                Cut-Off: {period.cutoffDate ? formatDate(period.cutoffDate) : "Tgl 20 (Default)"}
              </span>
              <span>•</span>
              <span>Total Diproses: {period.totalEmployees} Pegawai</span>
            </p>
          </div>

          {/* Tombol Aksi Siklus */}
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            <Link
              href="/panduan-pajak"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg shadow-2xs transition-colors"
            >
              <span>Panduan PPh 21</span>
            </Link>
            {/* Tombol Dropdown Ekspor Payroll Responsif */}
            {period.status !== "DRAFT" && (
              <div className="relative w-full sm:w-auto" ref={exportDropdownRef}>
                <button
                  type="button"
                  disabled={isPending || isExportingExcel || isExportingCsv}
                  onClick={() => setIsExportOpen((prev) => !prev)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[40px] bg-emerald-50 border border-emerald-300 hover:bg-emerald-100/80 text-emerald-800 text-xs font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Pilih format berkas untuk mengekspor data penggajian"
                >
                  {isExportingExcel || isExportingCsv ? (
                    <RefreshCw className="w-4 h-4 animate-spin text-emerald-600 shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 text-emerald-700 shrink-0" />
                  )}
                  <span>
                    {isExportingExcel
                      ? "Mengunduh Excel..."
                      : isExportingCsv
                        ? "Mengunduh CSV..."
                        : "Ekspor Payroll"}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-emerald-600 transition-transform duration-200 shrink-0 ${
                      isExportOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {/* Dropdown Menu Popover */}
                {isExportOpen && (
                  <div className="absolute right-0 mt-1.5 w-full sm:w-72 bg-white rounded-xl shadow-lg border border-slate-200 p-1.5 z-30 transition-all">
                    <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1">
                      <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        Pilih Format Berkas
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isExportingExcel || isExportingCsv}
                      onClick={handleExportExcel}
                      className="w-full text-left flex items-start gap-3 p-2.5 rounded-lg hover:bg-emerald-50/70 transition-colors cursor-pointer group disabled:opacity-50"
                    >
                      <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-emerald-200 transition-colors">
                        <FileSpreadsheet className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 group-hover:text-emerald-900">
                          Rekap Payroll Resmi (.xlsx)
                        </p>
                        <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                          3 Sheet: Rekap Bank, Ledger Gaji, & Summary.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={isExportingExcel || isExportingCsv}
                      onClick={handleExportCsv}
                      className="w-full text-left flex items-start gap-3 p-2.5 rounded-lg hover:bg-blue-50/70 transition-colors cursor-pointer group disabled:opacity-50 mt-1"
                    >
                      <div className="w-8 h-8 rounded-lg bg-blue-100 text-[#102E50] flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-blue-200 transition-colors">
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-800 group-hover:text-[#102E50]">
                          Rekap Transfer Bank (.csv)
                        </p>
                        <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                          Disbursement list siap upload ke portal kliring/internet banking.
                        </p>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Aksi 1: Kalkulasi Massal (Saat DRAFT atau CALCULATED) */}
            {(period.status === "DRAFT" || period.status === "CALCULATED") && (
              <button
                type="button"
                disabled={isPending || isTimesheetBlocked}
                onClick={handleCalculate}
                title={
                  isTimesheetBlocked
                    ? "Kalkulasi ditangguhkan: masih terdapat timesheet pegawai per jam yang belum disetujui pimpinan"
                    : period.status === "DRAFT"
                      ? "Kalkulasi Penggajian Massal"
                      : "Hitung Ulang"
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#102E50] hover:bg-[#1a4473] text-white text-xs font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {isPending ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : period.status === "DRAFT" ? (
                  <Play className="w-3.5 h-3.5 text-[#F2AF3E]" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5 text-[#F2AF3E]" />
                )}
                <span>
                  {period.status === "DRAFT" ? "Kalkulasi Payroll Massal" : "Hitung Ulang"}
                </span>
              </button>
            )}

            {/* Aksi 2: Setujui Payroll (Saat CALCULATED) */}
            {period.status === "CALCULATED" && (
              <button
                type="button"
                disabled={isPending || isTimesheetBlocked}
                onClick={handleApprove}
                title={
                  isTimesheetBlocked
                    ? "Persetujuan ditangguhkan: seluruh timesheet pegawai per jam wajib disetujui terlebih dahulu"
                    : "Setujui Penggajian"
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Setujui Penggajian</span>
              </button>
            )}

            {/* Aksi 3: Publikasikan Slip (Saat APPROVED) */}
            {period.status === "APPROVED" && (
              <button
                type="button"
                disabled={isPending || isTimesheetBlocked}
                onClick={handlePublish}
                title={
                  isTimesheetBlocked
                    ? "Publikasi ditangguhkan: seluruh timesheet pegawai per jam wajib disetujui terlebih dahulu"
                    : "Publikasikan Slip Gaji"
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Terbitkan Slip Gaji</span>
              </button>
            )}

            {/* Aksi 4: Kunci Periode Permanen (Saat PUBLISHED) */}
            {period.status === "PUBLISHED" && (
              <button
                type="button"
                disabled={isPending || isTimesheetBlocked}
                onClick={handleLock}
                title={
                  isTimesheetBlocked
                    ? "Penguncian ditangguhkan: seluruh timesheet pegawai per jam wajib disetujui terlebih dahulu"
                    : "Kunci Periode Permanen"
                }
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold rounded-lg shadow-xs transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Kunci Periode</span>
              </button>
            )}

            {/* Aksi Reset: Kembalikan ke Draf Awal (Saat bukan DRAFT dan bukan LOCKED) */}
            {period.status !== "DRAFT" && period.status !== "LOCKED" && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => setShowRevertConfirm(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                title="Kembalikan status periode ke Draf Awal untuk perbaikan atau menunggu kelengkapan timesheet"
              >
                <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                <span>Kembalikan ke Draf</span>
              </button>
            )}

            {/* Badge Peringatan Alur Ditahan */}
            {isTimesheetBlocked && (
              <span className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold shadow-2xs">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Menunggu Persetujuan Timesheet</span>
              </span>
            )}

            {period.status === "LOCKED" && (
              <span className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-purple-50 text-purple-700 border border-purple-200 rounded-lg text-xs font-semibold">
                <Lock className="w-3.5 h-3.5" />
                Terkunci Permanen
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Pesan Feedback */}
      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {actionSuccess && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
          <span>{actionSuccess}</span>
        </div>
      )}

      {/* Stepper Status Alur Siklus */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
        {/* Mobile Compact Stepper (< sm) */}
        <div className="sm:hidden flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-slate-500">Tahap {stepIndex + 1} dari {steps.length}</span>
            <span className="text-[#102E50] font-bold">{steps[stepIndex]?.label}</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {steps.map((step, idx) => {
              const isCompleted = idx < stepIndex;
              const isCurrent = idx === stepIndex;
              return (
                <div
                  key={`mobile-${step.key}`}
                  className={`h-2 rounded-full transition-all ${
                    isCompleted
                      ? "bg-emerald-600"
                      : isCurrent
                        ? "bg-[#102E50]"
                        : "bg-slate-200"
                  }`}
                  title={step.label}
                />
              );
            })}
          </div>
        </div>

        {/* Desktop Full Stepper (>= sm) */}
        <div className="hidden sm:flex items-center justify-between">
          {steps.map((step, idx) => {
            const isCompleted = idx < stepIndex;
            const isCurrent = idx === stepIndex;

            return (
              <div key={step.key} className="flex-1 flex items-center">
                <div className="flex flex-col items-center flex-1">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                      isCompleted
                        ? "bg-emerald-600 text-white"
                        : isCurrent
                          ? "bg-[#102E50] text-[#F2AF3E] ring-4 ring-[#102E50]/15"
                          : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    {isCompleted ? "✓" : idx + 1}
                  </div>
                  <span
                    className={`text-[11px] font-semibold mt-1.5 ${
                      isCurrent
                        ? "text-[#102E50] font-bold"
                        : isCompleted
                          ? "text-emerald-700"
                          : "text-slate-400"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                {idx < steps.length - 1 && (
                  <div
                    className={`h-0.5 w-full mx-2 ${
                      idx < stepIndex ? "bg-emerald-600" : "bg-slate-200"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Widget Validasi Timesheet Freelance */}
      {period.timesheetValidation && period.timesheetValidation.totalHourlyEmployees > 0 && (
        <div
          className={`p-4 rounded-xl border ${
            period.timesheetValidation.canProceed
              ? "bg-emerald-50/70 border-emerald-200 text-emerald-900"
              : "bg-amber-50/80 border-amber-200 text-amber-900"
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                  period.timesheetValidation.canProceed
                    ? "bg-emerald-100 border-emerald-300 text-emerald-700"
                    : "bg-amber-100 border-amber-300 text-amber-700"
                }`}
              >
                {period.timesheetValidation.canProceed ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider">
                    {period.timesheetValidation.canProceed
                      ? "Timesheet Pegawai Per Jam Terverifikasi Lengkap"
                      : "Menunggu Persetujuan Timesheet Pegawai Per Jam"}
                  </h3>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      period.timesheetValidation.canProceed
                        ? "bg-emerald-200 text-emerald-800"
                        : "bg-amber-200 text-amber-900"
                    }`}
                  >
                    {period.timesheetValidation.approvedTimesheetsCount} /{" "}
                    {period.timesheetValidation.totalHourlyEmployees} Disetujui
                  </span>
                </div>
                <p className="text-xs mt-0.5 text-slate-700">
                  {period.timesheetValidation.canProceed
                    ? `Seluruh ${period.timesheetValidation.totalHourlyEmployees} pegawai kontrak per jam telah memperoleh persetujuan timesheet dari pimpinan terkait. Periode siap dihitung.`
                    : `Terdapat ${period.timesheetValidation.blockers.length} pegawai per jam yang timesheet-nya belum disetujui. Kalkulasi massal ditangguhkan sampai seluruh persetujuan selesai.`}
                </p>

                {/* Rincian kendala jika belum selesai */}
                {!period.timesheetValidation.canProceed && (
                  <div className="mt-2.5 space-y-1">
                    {period.timesheetValidation.blockers.map((b) => (
                      <div
                        key={b.employeeId}
                        className="text-[11px] bg-white/80 border border-amber-200 px-2.5 py-1.5 rounded-lg flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-slate-800">
                          {b.employeeName} ({b.employeeNo})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-amber-800">
                            {b.reason === "MISSING_TIMESHEET"
                              ? b.submissionStatus === "REJECTED"
                                ? "Pengajuan sebelumnya ditolak (menunggu pengajuan ulang)"
                                : "Belum mengajukan timesheet periode ini"
                              : b.submissionStatus === "REVISION_REQUESTED"
                                ? "Sedang dalam tahap revisi oleh pegawai"
                                : `Menunggu persetujuan: ${b.pendingReviewers.join(", ")}`}
                          </span>
                          {b.submissionId && (
                            <Link
                              href={`/timesheet/persetujuan/${b.submissionId}`}
                              className="font-bold text-[#102E50] hover:underline shrink-0"
                            >
                              Tinjau
                            </Link>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0 flex items-center gap-2">
              <Link
                href="/timesheet/persetujuan"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg shadow-2xs transition-colors"
              >
                <span>Halaman Persetujuan</span>
                <ExternalLink className="w-3 h-3 text-slate-500" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Metrik Rekapitulasi Periode */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 mb-1">
            <Users className="w-4 h-4 text-slate-400" />
            <span className="text-xs font-medium">Pegawai Diproses</span>
          </div>
          <div className="text-xl sm:text-2xl font-bold text-slate-900">{period.totalEmployees} Orang</div>
          <div className="text-[11px] text-slate-400 mt-1">
            {period.status === "DRAFT" && period.totalEmployees === 0
              ? "Menunggu kalkulasi awal"
              : "Status kepegawaian aktif"}
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-emerald-700 mb-1">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <span className="text-xs font-medium">Total Bruto (Gross)</span>
          </div>
          <div className="text-lg sm:text-xl font-bold text-emerald-900 font-mono truncate">
            {formatRupiah(period.totalGross)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Tunai: <span className="font-mono font-semibold">{formatRupiah(period.totalCashEarnings ?? period.totalGross)}</span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-rose-700 mb-1">
            <CreditCard className="w-4 h-4 text-rose-600" />
            <span className="text-xs font-medium">Total Potongan</span>
          </div>
          <div className="text-lg sm:text-xl font-bold text-rose-900 font-mono truncate">
            {formatRupiah(period.totalDeduction)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">BPJS & estimasi PPh 21</div>
        </div>

        <div className="bg-[#102E50] text-white p-4 rounded-xl shadow-xs">
          <div className="flex items-center gap-2 text-[#adc8f2] mb-1">
            <CreditCard className="w-4 h-4 text-[#F2AF3E]" />
            <span className="text-xs font-semibold">Total Netto Dibayarkan</span>
          </div>
          <div className="text-lg sm:text-xl font-bold text-[#F2AF3E] font-mono truncate">
            {formatRupiah(period.totalNet)}
          </div>
          <div className="text-[11px] text-slate-300 mt-1">
            {period.status === "DRAFT" && period.totalNet === 0
              ? "Siap diproses saat kalkulasi"
              : "Total beban transfer lembaga"}
          </div>
        </div>
      </div>

      {/* Tabel & Mobile Card Daftar Slip Pegawai */}
      <div className="space-y-3">
        {period.payslips.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 sm:p-10 text-center max-w-2xl mx-auto my-2 transition-all">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#102E50]/5 border border-[#102E50]/15 flex items-center justify-center mx-auto mb-4 text-[#102E50] shadow-xs">
              <Calculator className="w-8 h-8 sm:w-10 sm:h-10 text-[#102E50]" />
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-[#102E50] border border-blue-200 text-xs font-semibold mb-3">
              <Sparkles className="w-3.5 h-3.5 text-[#F2AF3E]" />
              <span>Tahap 1: Draf Awal Siklus Penggajian</span>
            </div>

            <h3 className="text-lg sm:text-xl font-bold text-slate-900 font-serif mb-2">
              Periode Penggajian Siap Dikalkulasi
            </h3>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-lg mx-auto mb-6">
              Belum ada slip gaji yang dibuat pada periode ini. Klik tombol di bawah untuk mengkalkulasi slip gaji seluruh pegawai aktif secara otomatis sesuai standar regulasi dan ketentuan lembaga PSPK.
            </p>

            {/* Fitur yang dihitung otomatis */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-6 text-left max-w-xl mx-auto">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs">
                <div className="font-bold text-slate-800 flex items-center gap-1.5 mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>BPJS Pegawai</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  1% Kesehatan & 2% Ketenagakerjaan proporsional otomatis.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs">
                <div className="font-bold text-slate-800 flex items-center gap-1.5 mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Pajak PPh 21</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Metode Gross TER (Kategori A, B, C) tarif resmi 2024.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/60 text-xs">
                <div className="font-bold text-slate-800 flex items-center gap-1.5 mb-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Timesheet Jam</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Sinkronisasi jam kerja pegawai per jam yang telah disetujui.
                </p>
              </div>
            </div>

            {/* Tombol Aksi Langsung */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                disabled={isPending || isTimesheetBlocked}
                onClick={handleCalculate}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] bg-[#102E50] hover:bg-[#1a4473] active:bg-[#0c233d] text-white text-xs sm:text-sm font-bold rounded-xl shadow-md shadow-[#102E50]/15 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed group"
              >
                {isPending ? (
                  <RefreshCw className="w-4 h-4 animate-spin text-[#F2AF3E]" />
                ) : (
                  <Play className="w-4 h-4 text-[#F2AF3E] fill-[#F2AF3E] transition-transform group-hover:scale-110" />
                )}
                <span>
                  {isPending ? "Sedang Menghitung Gaji Seluruh Pegawai..." : "Mulai Kalkulasi Payroll Massal"}
                </span>
              </button>
            </div>

            {isTimesheetBlocked && (
              <p className="text-xs text-amber-700 font-semibold mt-3 flex items-center justify-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Kalkulasi ditangguhkan: harap selesaikan persetujuan timesheet pegawai per jam di
                  atas terlebih dahulu.
                </span>
              </p>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-full sm:max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari nama pegawai atau NIP..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <label className="text-xs font-medium text-slate-500 whitespace-nowrap">Divisi:</label>
                <select
                  value={selectedDeptFilter}
                  onChange={(e) => {
                    setSelectedDeptFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="flex-1 sm:flex-none text-xs border border-slate-200 rounded-lg px-3 py-2 bg-white text-slate-800 font-medium focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50] max-w-full truncate"
                >
                  <option value="ALL">Semua Divisi</option>
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
              {/* Mobile Card View (< sm) */}
              <div className="sm:hidden divide-y divide-slate-100">
                {filteredPayslips.length === 0 ? (
                  <div className="py-12 px-4 text-center">
                    <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
                      <Search className="w-5 h-5 text-slate-400" />
                    </div>
                    <p className="font-bold text-slate-700 text-sm">
                      Tidak ada data pegawai yang sesuai
                    </p>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                      Tidak ditemukan slip gaji dengan kata kunci &quot;{searchTerm}&quot; pada divisi yang dipilih.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchTerm("");
                        setSelectedDeptFilter("ALL");
                        setCurrentPage(1);
                      }}
                      className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#102E50] bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3 text-[#102E50]" />
                      <span>Atur Ulang Filter & Pencarian</span>
                    </button>
                  </div>
                ) : (
              paginatedPayslips.map((p) => (
                <div
                  key={`mobile-${p.id}`}
                  className="p-4 flex flex-col gap-3 hover:bg-slate-50/50 transition-colors"
                >
                  {/* Header: Nama, NIP, Jenis Upah */}
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-slate-900 text-sm">
                          {p.employee.fullName}
                        </span>
                        {p.wageType === "HOURLY" ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80 px-1.5 py-0.5 rounded">
                            <Clock className="w-2.5 h-2.5 text-amber-600" />
                            Per Jam
                          </span>
                        ) : (
                          <span className="inline-flex items-center text-[10px] font-medium bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                            Bulanan
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{p.employee.employeeNo} • {p.employee.currentDepartment?.name || "PSPK"}</span>
                        {p.employee.ptkpStatus && (
                          <span className="text-[10px] text-slate-600 bg-slate-100 px-1 py-0.5 rounded font-sans">
                            PTKP: {p.employee.ptkpStatus.replace("_", "/")}
                          </span>
                        )}
                        {p.terCategory && (
                          <span className="text-[10px] text-[#102E50] bg-blue-50 px-1 py-0.5 rounded font-sans font-medium">
                            {p.terCategory.replace("_", " ")}
                          </span>
                        )}
                      </div>
                      {p.employee.currentPosition?.title && (
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {p.employee.currentPosition.title}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Info Pegawai Per Jam jika HOURLY */}
                  {p.wageType === "HOURLY" && (
                    <div className="bg-amber-50/70 p-2.5 rounded-lg border border-amber-200/70 text-xs flex flex-col gap-1">
                      <div className="flex items-center justify-between text-amber-900 font-medium">
                        <span>
                          Jam Kerja: {p.totalHours || 0} Jam
                          {p.hoursAdjusted ? " (Disesuaikan HR)" : ""}
                        </span>
                        <span>
                          {p.hourlyRate || p.contract?.hourlyRate
                            ? `@ ${formatRupiah(p.hourlyRate || p.contract?.hourlyRate || 0)}`
                            : "Tarif belum diatur"}
                        </span>
                      </div>
                      {p.timesheetApproval?.source !== "ENTRY" && p.timesheetKey && (
                        <div className="pt-1 border-t border-amber-200/50 flex items-center gap-2">
                          {p.timesheetKey.startsWith("http://") || p.timesheetKey.startsWith("https://") ? (
                            <a
                              href={p.timesheetKey}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-800 font-semibold underline text-[11px]"
                            >
                              <FileSpreadsheet className="w-3 h-3 text-emerald-700" />
                              <span>Buka Google Sheet Timesheet</span>
                            </a>
                          ) : (
                            <a
                              href={`/api/documents/${p.timesheetKey}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-blue-800 font-semibold underline text-[11px]"
                            >
                              <Download className="w-3 h-3" />
                              <span>Unduh File Timesheet</span>
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Rincian Finansial: Bruto, Potongan, Netto */}
                  <div className="bg-slate-50/80 p-2.5 rounded-xl border border-slate-100 flex flex-col gap-1.5 text-xs">
                    <div className="flex items-center justify-between text-slate-600">
                      <span>Gaji Bruto</span>
                      <span className="font-mono text-emerald-800 font-medium">{formatRupiah(p.grossAmount)}</span>
                    </div>
                    <div className="flex items-center justify-between text-rose-700">
                      <span>Potongan</span>
                      <span className="font-mono font-medium">-{formatRupiah(p.totalDeduction)}</span>
                    </div>
                    <div className="pt-1.5 border-t border-slate-200/80 flex items-center justify-between">
                      <span className="font-bold text-slate-900 text-xs">Gaji Bersih (Netto)</span>
                      <span className="font-bold text-[#102E50] font-mono text-sm">
                        {formatRupiah(p.netAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Tombol Aksi */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    {p.wageType === "HOURLY" && period.status !== "LOCKED" && (
                      <button
                        type="button"
                        onClick={() => setTimesheetPayslip(p)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 rounded-xl text-xs font-semibold transition-colors shadow-2xs"
                      >
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        <span>
                          {p.totalHours && p.totalHours > 0 ? "Ubah Timesheet" : "Input Timesheet"}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedPayslipId(p.id)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 hover:text-[#102E50] hover:bg-slate-50 rounded-xl text-xs font-semibold transition-colors shadow-2xs"
                    >
                      <Eye className="w-3.5 h-3.5 text-slate-500" />
                      <span>Lihat Rincian Slip</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table View (>= sm) */}
          <div className="hidden sm:block w-full min-w-0 max-w-full overflow-x-auto [overscroll-behavior-x:contain]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Pegawai</th>
                  <th className="py-3 px-4">Divisi & Jabatan</th>
                  <th className="py-3 px-4 text-right">Gaji Bruto</th>
                  <th className="py-3 px-4 text-right">Potongan</th>
                  <th className="py-3 px-4 text-right">Gaji Bersih (Netto)</th>
                  <th className="py-3 px-4 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPayslips.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3 text-slate-400">
                        <Search className="w-5 h-5 text-slate-400" />
                      </div>
                      <p className="font-bold text-slate-700 text-sm">
                        Tidak ada data pegawai yang sesuai
                      </p>
                      <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                        Tidak ditemukan slip gaji dengan kata kunci &quot;{searchTerm}&quot; pada divisi yang dipilih.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTerm("");
                          setSelectedDeptFilter("ALL");
                          setCurrentPage(1);
                        }}
                        className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#102E50] bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3 text-[#102E50]" />
                        <span>Atur Ulang Filter & Pencarian</span>
                      </button>
                    </td>
                  </tr>
                ) : (
                  paginatedPayslips.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/60 transition-colors group">
                      {/* Pegawai */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900 text-xs">
                            {p.employee.fullName}
                          </span>
                          {p.wageType === "HOURLY" ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80 px-1.5 py-0.5 rounded">
                              <Clock className="w-2.5 h-2.5 text-amber-600" />
                              Per Jam
                            </span>
                          ) : (
                            <span className="inline-flex items-center text-[10px] font-medium bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                              Bulanan
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1.5 flex-wrap">
                          <span>{p.employee.employeeNo}</span>
                          {p.employee.ptkpStatus && (
                            <span className="text-[10px] text-slate-600 bg-slate-100 px-1 py-0.5 rounded font-sans">
                              PTKP: {p.employee.ptkpStatus.replace("_", "/")}
                            </span>
                          )}
                          {p.terCategory && (
                            <span className="text-[10px] text-[#102E50] bg-blue-50 px-1 py-0.5 rounded font-sans font-medium">
                              {p.terCategory.replace("_", " ")}
                              {p.terRate !== null && p.terRate !== undefined
                                ? ` (${(Number(p.terRate) * 100).toFixed(2).replace(/\.00$/, "")}%)`
                                : ""}
                            </span>
                          )}
                        </div>
                        {p.wageType === "HOURLY" && (
                          <div className="text-[10px] text-amber-800 font-medium flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span>
                              {p.totalHours || 0} jam{" "}
                              {p.hourlyRate || p.contract?.hourlyRate
                                ? `@ ${formatRupiah(p.hourlyRate || p.contract?.hourlyRate || 0)}`
                                : "(Tarif belum diatur)"}
                            </span>
                            {p.hoursAdjusted && (
                              <span className="px-1.5 py-0.5 rounded bg-orange-100 text-orange-800 border border-orange-200 font-semibold">
                                Penyesuaian HR
                              </span>
                            )}
                            {p.timesheetApproval?.source !== "ENTRY" &&
                              p.timesheetKey &&
                              (p.timesheetKey.startsWith("http://") ||
                              p.timesheetKey.startsWith("https://") ? (
                                <a
                                  href={p.timesheetKey}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Buka Dokumen Google Spreadsheet Timesheet"
                                  className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800 font-semibold underline"
                                >
                                  <FileSpreadsheet className="w-2.5 h-2.5 text-emerald-600" />
                                  <span>Google Sheet</span>
                                  <ExternalLink className="w-2 h-2" />
                                </a>
                              ) : (
                                <a
                                  href={`/api/documents/${p.timesheetKey}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Unduh Bukti Timesheet yang Disetujui"
                                  className="inline-flex items-center gap-0.5 text-blue-600 hover:text-blue-800 font-semibold underline"
                                >
                                  <Download className="w-2.5 h-2.5" />
                                  <span>File Timesheet</span>
                                </a>
                              ))}
                          </div>
                        )}
                      </td>

                      {/* Divisi & Jabatan */}
                      <td className="py-3 px-4">
                        <div className="text-xs text-slate-700">
                          {p.employee.currentDepartment?.name || "-"}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {p.employee.currentPosition?.title || "-"}
                        </div>
                      </td>

                      {/* Gaji Bruto */}
                      <td className="py-3 px-4 text-right font-mono text-xs text-emerald-800 font-medium">
                        {formatRupiah(p.grossAmount)}
                      </td>

                      {/* Potongan */}
                      <td className="py-3 px-4 text-right font-mono text-xs text-rose-700 font-medium">
                        <div>-{formatRupiah(p.totalDeduction)}</div>
                        {p.pph21Amount !== undefined &&
                          p.pph21Amount !== null &&
                          Number(p.pph21Amount) > 0 && (
                            <div className="text-[10px] text-slate-400 font-normal">
                              PPh 21: {formatRupiah(p.pph21Amount)}
                            </div>
                          )}
                      </td>

                      {/* Gaji Bersih */}
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold text-slate-900">
                        {formatRupiah(p.netAmount)}
                      </td>

                      {/* Aksi */}
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5 flex-wrap">
                          {p.wageType === "HOURLY" && period.status !== "LOCKED" && (
                            <button
                              type="button"
                              onClick={() => setTimesheetPayslip(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-50 border border-amber-200 text-amber-900 hover:bg-amber-100 rounded-lg text-xs font-semibold transition-colors shadow-2xs"
                            >
                              <Clock className="w-3.5 h-3.5 text-amber-600" />
                              <span>
                                {p.totalHours && p.totalHours > 0
                                  ? "Ubah Timesheet"
                                  : "Input Timesheet"}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedPayslipId(p.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 text-slate-700 hover:text-[#102E50] hover:bg-slate-50 rounded-lg text-xs font-medium transition-colors shadow-2xs"
                          >
                            <Eye className="w-3.5 h-3.5 text-slate-500" />
                            <span>Rincian Slip</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Bilah Paginasi */}
          {totalItems > 0 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-slate-50/70 border-t border-slate-200 text-xs text-slate-500">
              <div>
                Menampilkan{" "}
                <span className="font-semibold text-slate-700">
                  {startIndex + 1} - {endIndex}
                </span>{" "}
                dari <span className="font-semibold text-slate-700">{totalItems}</span> slip gaji
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safeCurrentPage <= 1}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Sebelumnya
                </button>
                <span className="px-2.5 py-1 text-slate-600 font-medium">
                  Hal {safeCurrentPage} dari {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safeCurrentPage >= totalPages}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed shadow-2xs flex items-center gap-1 transition-colors cursor-pointer"
                >
                  Berikutnya
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </>
    )}
  </div>

      {/* Modal Detail Slip */}
      <PayslipDetailModal
        key={selectedPayslip?.id ?? "none"}
        payslip={selectedPayslip}
        periodTitle={periodTitle}
        periodId={period.id}
        periodYear={period.year}
        periodMonth={period.month}
        periodKind={period.kind}
        periodStatus={period.status}
        manualComponentOptions={period.manualComponentOptions}
        institutionSettings={period.institutionSettings}
        onClose={() => setSelectedPayslipId(null)}
      />

      {/* Modal Input Timesheet Jam Kerja */}
      {timesheetPayslip && (
        <TimesheetInputModal
          isOpen={!!timesheetPayslip}
          payslip={timesheetPayslip}
          periodTitle={periodTitle}
          onClose={() => setTimesheetPayslip(null)}
        />
      )}

      {/* Modal Konfirmasi Kembalikan ke Draf */}
      {showRevertConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="w-10 h-10 rounded-xl bg-rose-100 flex items-center justify-center shrink-0">
                <AlertCircle className="w-5 h-5 text-rose-600" />
              </div>
              <div>
                <h3 className="font-bold text-base text-slate-900 font-serif">
                  Kembalikan ke Draf Awal?
                </h3>
                <p className="text-xs text-slate-500">Kembalikan alur siklus penggajian periode ini ke draf awal</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Tindakan ini akan mengembalikan status periode penggajian ke <strong>Draf Awal</strong> dan membersihkan data kalkulasi slip gaji lama (seluruh metrik kembali menjadi Rp 0).
            </p>

            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>Data Timesheet Aman:</strong> Catatan jam kerja pegawai per jam yang telah
                disetujui pimpinan tetap tersimpan utuh dan tidak akan hilang.
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Alasan Pengembalian ke Draf <span className="text-rose-600">*</span>
              </label>
              <textarea
                value={revertReason}
                onChange={(e) => setRevertReason(e.target.value)}
                rows={2}
                placeholder="Contoh: Koreksi tunjangan atau komponen gaji pegawai sebelum publikasi ulang"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-400"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setShowRevertConfirm(false);
                  setRevertReason("");
                }}
                disabled={isPending}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleRevert}
                disabled={isPending || revertReason.trim().length < 5}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                {isPending && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{isPending ? "Memproses…" : "Kembalikan ke Draf"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
