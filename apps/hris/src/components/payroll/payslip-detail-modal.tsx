"use client";

import React from "react";
import Link from "next/link";
import { formatRupiah } from "@pspk/shared";
import {
  FileText,
  Clock,
  DownloadCloud,
  FileSpreadsheet,
  ExternalLink,
  CheckCircle2,
  Printer,
} from "lucide-react";
import { buildPayslipDocumentData } from "@/lib/payslip-document-builder";
import { PayslipDocument } from "@/components/payslip/payslip-document";

export interface PayslipDetailData {
  id: string;
  periodId?: string;
  grossAmount: number;
  cashEarningsAmount?: number | null;
  totalDeduction: number;
  netAmount: number;
  taxableGross?: number | null;
  pph21Amount?: number | null;
  terCategory?: string | null;
  terRate?: number | null;
  status: string;
  publishedAt?: string | null;
  wageType?: string | null;
  totalHours?: number | null;
  originalTotalHours?: number | null;
  hoursAdjusted?: boolean;
  hoursAdjustmentNote?: string | null;
  timesheetSubmissionId?: string | null;
  hourlyRate?: number | null;
  timesheetKey?: string | null;
  snapshot?: Record<string, unknown> | null;
  timesheetApproval?: {
    id: string;
    status: string;
    source?: "SPREADSHEET" | "ENTRY";
    spreadsheetUrl?: string | null;
    totalMinutes?: number | null;
    approvedAt: string | null;
    reviewers: string[];
    title?: string | null;
    entries?: {
      workDate: string;
      durationMinutes: number;
      projectTag: string | null;
      description: string;
    }[];
  } | null;
  contract?: {
    wageType: string;
    hourlyRate: number | null;
    baseSalary: number | null;
  } | null;
  employee: {
    id: string;
    employeeNo: string;
    fullName: string;
    bankName: string | null;
    bankAccountMasked?: string;
    ptkpStatus?: string | null;
    taxMethod?: string | null;
    joinDate?: string | null;
    gradeLabel?: string | null;
    employmentStatus?: string | null;
    currentDepartment: { id: string; name: string } | null;
    currentPosition: { id: string; title: string } | null;
  };
  lines: {
    id: string;
    code?: string | null;
    label: string;
    type: "EARNING" | "DEDUCTION";
    amount: number;
  }[];
}

interface PayslipDetailModalProps {
  payslip: PayslipDetailData | null;
  periodTitle: string;
  periodId?: string;
  periodYear?: number;
  periodMonth?: number;
  periodKind?: "REGULAR" | "THR";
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
  onClose: () => void;
}

export function PayslipDetailModal({
  payslip,
  periodTitle,
  periodId,
  periodYear = new Date().getFullYear(),
  periodMonth = new Date().getMonth() + 1,
  periodKind = "REGULAR",
  institutionSettings,
  onClose,
}: PayslipDetailModalProps) {
  if (!payslip) return null;

  const targetPeriodId = periodId || payslip.periodId;
  const docData = buildPayslipDocumentData({
    id: payslip.id,
    year: periodYear,
    month: periodMonth,
    kind: periodKind,
    status: payslip.status,
    publishedAt: payslip.publishedAt ?? null,
    grossAmount: payslip.grossAmount,
    cashEarningsAmount: payslip.cashEarningsAmount,
    totalDeduction: payslip.totalDeduction,
    netAmount: payslip.netAmount,
    pph21Amount: payslip.pph21Amount,
    terCategory: payslip.terCategory,
    terRate: payslip.terRate,
    wageType: payslip.wageType || "MONTHLY",
    totalHours: payslip.totalHours,
    hourlyRate: payslip.hourlyRate,
    hoursAdjusted: payslip.hoursAdjusted,
    hoursAdjustmentNote: payslip.hoursAdjustmentNote,
    snapshot: payslip.snapshot,
    employee: {
      fullName: payslip.employee.fullName,
      employeeNo: payslip.employee.employeeNo,
      positionTitle: payslip.employee.currentPosition?.title || "Pegawai",
      departmentName: payslip.employee.currentDepartment?.name || "Unit Riset / Staf",
      gradeLabel: payslip.employee.gradeLabel,
      employmentStatus: payslip.employee.employmentStatus,
      ptkpStatus: payslip.employee.ptkpStatus,
      taxMethod: payslip.employee.taxMethod,
      joinDate: payslip.employee.joinDate,
      bankName: payslip.employee.bankName,
      bankAccountMasked: payslip.employee.bankAccountMasked || "-",
    },
    lines: payslip.lines,
    institutionSettings: institutionSettings ?? undefined,
    timesheetDailySummaries: payslip.timesheetApproval?.entries ?? [],
  });

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-3xl w-full border border-slate-200 shadow-2xl flex flex-col max-h-[92vh] overflow-hidden relative animate-in fade-in zoom-in-95 duration-150 my-auto">
        {/* Header Modal */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 shrink-0 bg-[#102E50] text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/10 text-[#F2AF3E] flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-serif font-bold text-white text-sm sm:text-base leading-tight">
                Rincian Slip Gaji Pegawai
              </h3>
              <p className="text-[11px] text-[#adc8f2]">{periodTitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {targetPeriodId && (
              <Link
                href={`/payroll/${targetPeriodId}/cetak/${payslip.id}?auto=1`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F2AF3E] text-[#102E50] text-xs font-bold hover:bg-[#e09e2e] transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak / PDF</span>
              </Link>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-slate-300 hover:text-white p-1.5 rounded-lg text-sm hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Tutup"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 bg-slate-100/70">
          {/* Panel Admin Khusus Timesheet (Terpisah dari Dokumen Slip) */}
          {payslip.wageType === "HOURLY" && (
            <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-3.5 text-xs text-amber-950 space-y-2">
              <div className="flex items-center justify-between font-bold text-amber-900">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-600" />
                  Panel Verifikasi Timesheet (Admin)
                </span>
                <span className="font-mono bg-amber-100 text-amber-800 px-2 py-0.5 rounded border border-amber-300">
                  {payslip.totalHours || 0} Jam •{" "}
                  {payslip.hourlyRate || payslip.contract?.hourlyRate
                    ? `${formatRupiah(payslip.hourlyRate || payslip.contract?.hourlyRate || 0)}/jam`
                    : "Tarif belum diatur"}
                </span>
              </div>

              {payslip.hoursAdjusted && (
                <div className="p-2 rounded-lg bg-orange-50 border border-orange-200 text-[11px] text-orange-950">
                  <p className="font-bold">
                    Penyesuaian Jam oleh HR (
                    {payslip.originalTotalHours !== null && payslip.originalTotalHours !== undefined
                      ? `${payslip.originalTotalHours} jam disetujui → `
                      : ""}
                    {payslip.totalHours ?? 0} jam dibayarkan)
                  </p>
                  {payslip.hoursAdjustmentNote && (
                    <p className="text-orange-900">Catatan: {payslip.hoursAdjustmentNote}</p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                {payslip.timesheetApproval ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Telah Disetujui Pimpinan
                    </span>
                    {payslip.timesheetApproval.reviewers.length > 0 && (
                      <span className="text-[11px] text-amber-900 font-medium">
                        (Penilai: {payslip.timesheetApproval.reviewers.join(", ")})
                      </span>
                    )}
                  </div>
                ) : (
                  <span className="text-[11px] text-amber-700 italic">
                    Belum ada catatan persetujuan timesheet yang terhubung.
                  </span>
                )}

                {payslip.timesheetKey &&
                  (payslip.timesheetKey.startsWith("http://") ||
                  payslip.timesheetKey.startsWith("https://") ? (
                    <a
                      href={payslip.timesheetKey}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-semibold"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Buka Spreadsheet</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <a
                      href={`/api/documents/${payslip.timesheetKey}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 rounded-lg text-[11px] font-semibold"
                    >
                      <DownloadCloud className="w-3.5 h-3.5 text-amber-700" />
                      <span>Unduh Berkas Timesheet</span>
                    </a>
                  ))}
              </div>
            </div>
          )}

          {/* Dokumen Slip Gaji Tunggal */}
          <div className="bg-white border border-slate-200 shadow-xs">
            <PayslipDocument data={docData} />
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200 shrink-0 bg-slate-50">
          {targetPeriodId && (
            <Link
              href={`/payroll/${targetPeriodId}/cetak/${payslip.id}?auto=1`}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#102E50] bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Buka Halaman Cetak</span>
            </Link>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold text-white bg-[#102E50] hover:bg-[#0c233d] rounded-lg transition-colors cursor-pointer"
          >
            Tutup Rincian
          </button>
        </div>
      </div>
    </div>
  );
}
