"use client";

import React from "react";
import { formatRupiah, decryptField } from "@pspk/shared";
import {
  FileText,
  Building2,
  Briefcase,
  CreditCard,
  TrendingUp,
  TrendingDown,
  Clock,
  DownloadCloud,
  FileSpreadsheet,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";

export interface PayslipDetailData {
  id: string;
  grossAmount: number;
  totalDeduction: number;
  netAmount: number;
  taxableGross?: number | null;
  pph21Amount?: number | null;
  terCategory?: string | null;
  terRate?: number | null;
  status: string;
  wageType?: string | null;
  totalHours?: number | null;
  originalTotalHours?: number | null;
  hoursAdjusted?: boolean;
  hoursAdjustmentNote?: string | null;
  timesheetSubmissionId?: string | null;
  hourlyRate?: number | null;
  timesheetKey?: string | null;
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
    bankAccountEnc: string | null;
    ptkpStatus?: string | null;
    taxMethod?: string | null;
    currentDepartment: { id: string; name: string } | null;
    currentPosition: { id: string; title: string } | null;
  };
  lines: {
    id: string;
    label: string;
    type: "EARNING" | "DEDUCTION";
    amount: number;
  }[];
}

interface PayslipDetailModalProps {
  payslip: PayslipDetailData | null;
  periodTitle: string;
  onClose: () => void;
}

export function PayslipDetailModal({ payslip, periodTitle, onClose }: PayslipDetailModalProps) {
  if (!payslip) return null;

  const earnings = payslip.lines.filter((l) => l.type === "EARNING");
  const deductions = payslip.lines.filter((l) => l.type === "DEDUCTION");

  let decryptedBankNo = "-";
  if (payslip.employee.bankAccountEnc) {
    try {
      decryptedBankNo = decryptField(payslip.employee.bankAccountEnc);
    } catch {
      decryptedBankNo = "[Terenkripsi]";
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full border border-slate-200 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden relative animate-in fade-in zoom-in-95 duration-150 my-auto">
        {/* Header Modal */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 shrink-0 bg-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#102E50] text-[#F2AF3E] flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base leading-tight">
                Rincian Slip Gaji Pegawai
              </h3>
              <p className="text-xs text-slate-500">{periodTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg text-sm hover:bg-slate-100 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
          {/* Profil Karyawan & Rekening */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="font-bold text-slate-900 text-sm block">
                {payslip.employee.fullName}
              </span>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 mt-0.5">
                <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200 text-[11px]">
                  {payslip.employee.employeeNo}
                </span>
                {payslip.employee.currentDepartment && (
                  <span className="flex items-center gap-1">
                    <Building2 className="w-3 h-3 text-slate-400" />
                    {payslip.employee.currentDepartment.name}
                  </span>
                )}
                {payslip.employee.currentPosition && (
                  <span className="flex items-center gap-1">
                    <Briefcase className="w-3 h-3 text-slate-400" />
                    {payslip.employee.currentPosition.title}
                  </span>
                )}
              </div>
            </div>

            <div className="bg-white px-3 py-2 rounded-lg border border-slate-200 shrink-0 text-right">
              <span className="text-[10px] text-slate-400 block uppercase tracking-wider font-semibold">
                Rekening Pembayaran
              </span>
              <div className="text-xs font-semibold text-slate-800 flex items-center justify-end gap-1.5 mt-0.5">
                <CreditCard className="w-3.5 h-3.5 text-slate-500" />
                <span>{payslip.employee.bankName || "BCA"}</span>
                <span className="font-mono text-slate-600 font-normal">({decryptedBankNo})</span>
              </div>
            </div>
          </div>
        </div>

        {/* Info Perpajakan PPh 21 */}
        {(payslip.taxableGross !== undefined || payslip.pph21Amount !== undefined) && (
          <div className="bg-slate-50/90 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-2 mb-2 border-b border-slate-200/80">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-md bg-[#102E50] text-[#F2AF3E] flex items-center justify-center text-[10px] font-bold">
                  %
                </span>
                <span className="font-bold text-[#102E50]">
                  Perhitungan PPh 21 ({payslip.employee.taxMethod || "GROSS"})
                </span>
              </div>
              <span className="font-mono text-xs font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200 self-start sm:self-auto">
                Potongan Pajak: {formatRupiah(payslip.pph21Amount ?? 0)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="text-slate-400 block text-[10px] uppercase font-medium">Status PTKP</span>
                <span className="font-semibold text-slate-800">
                  {payslip.employee.ptkpStatus ? payslip.employee.ptkpStatus.replace("_", "/") : "TK/0"}
                </span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="text-slate-400 block text-[10px] uppercase font-medium">Kategori & Tarif</span>
                <span className="font-semibold text-slate-800">
                  {payslip.terCategory ? payslip.terCategory.replace("_", " ") : "-"}{" "}
                  {payslip.terRate !== null && payslip.terRate !== undefined
                    ? `(${(Number(payslip.terRate) * 100).toFixed(2).replace(/\.00$/, "")}%)`
                    : ""}
                </span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="text-slate-400 block text-[10px] uppercase font-medium">Penghasilan Tunai</span>
                <span className="font-mono font-semibold text-slate-800">
                  {formatRupiah(payslip.grossAmount)}
                </span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <span className="text-slate-400 block text-[10px] uppercase font-medium">Dasar Bruto Pajak (DPP)</span>
                <span className="font-mono font-bold text-[#102E50]">
                  {formatRupiah(payslip.taxableGross ?? payslip.grossAmount)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Info Timesheet Khusus Pegawai Per Jam */}
        {payslip.wageType === "HOURLY" && (
          <div className="bg-amber-50/80 border border-amber-200/80 rounded-xl p-3.5 mb-5 text-xs text-amber-950 space-y-2.5">
            <div className="flex items-center justify-between font-bold text-amber-900">
              <span className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-600" />
                Skema Kompensasi: Pegawai Per Jam (Timesheet)
              </span>
              <span className="font-mono bg-amber-100 text-amber-800 px-2 py-0.5 rounded border border-amber-300">
                {payslip.totalHours || 0} Jam Terhitung
              </span>
            </div>
            <div className="text-[11px] text-amber-800/90 leading-relaxed">
              Tarif Kontrak:{" "}
              {payslip.hourlyRate || payslip.contract?.hourlyRate
                ? `${formatRupiah(payslip.hourlyRate || payslip.contract?.hourlyRate || 0)} / jam.`
                : "Tarif per jam belum diatur pada kontrak."}{" "}
              Kompensasi dihitung berdasarkan jam kerja yang telah disetujui pimpinan.
            </div>

            {payslip.hoursAdjusted && (
              <div className="p-2.5 rounded-lg bg-orange-50 border border-orange-200 text-[11px] text-orange-950 space-y-0.5">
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

            {payslip.timesheetApproval && (
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-amber-200/60">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  Telah Disetujui Pimpinan
                </span>
                {payslip.timesheetApproval.reviewers.length > 0 && (
                  <span className="text-[11px] text-amber-900 font-medium">
                    (Penilai: {payslip.timesheetApproval.reviewers.join(", ")})
                  </span>
                )}
              </div>
            )}

            {payslip.timesheetApproval?.source === "ENTRY" &&
            payslip.timesheetApproval.entries &&
            payslip.timesheetApproval.entries.length > 0 ? (
              <div className="pt-2 border-t border-amber-200/60 space-y-1.5">
                <p className="text-[11px] font-bold text-amber-950">
                  Ringkasan Catatan Harian ({payslip.timesheetApproval.entries.length} catatan):
                </p>
                <div className="max-h-36 overflow-y-auto rounded-lg border border-amber-200 bg-white divide-y divide-amber-100">
                  {payslip.timesheetApproval.entries.map((entry, idx) => (
                    <div
                      key={`${entry.workDate}-${idx}`}
                      className="px-2.5 py-1.5 flex items-start justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900">{entry.workDate}</span>
                        {entry.projectTag && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] text-slate-700">
                            {entry.projectTag}
                          </span>
                        )}
                        <p className="text-slate-600 truncate">{entry.description}</p>
                      </div>
                      <span className="font-mono font-semibold text-[#102E50] shrink-0">
                        {(entry.durationMinutes / 60).toFixed(2).replace(/\.00$/, "")}j
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : payslip.timesheetKey ? (
              (() => {
                const isExternal =
                  payslip.timesheetKey.startsWith("http://") ||
                  payslip.timesheetKey.startsWith("https://");

                return (
                  <div className="pt-1">
                    {isExternal ? (
                      <a
                        href={payslip.timesheetKey}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Buka Arsip Spreadsheet Terlampir</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <a
                        href={`/api/documents/${payslip.timesheetKey}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
                      >
                        <DownloadCloud className="w-3.5 h-3.5 text-amber-700" />
                        <span>Unduh Berkas Bukti Timesheet</span>
                      </a>
                    )}
                  </div>
                );
              })()
            ) : (
              !payslip.timesheetApproval && (
                <div className="text-[11px] text-amber-700 italic">
                  Belum ada catatan timesheet yang terhubung.
                </div>
              )
            )}
          </div>
        )}

        {/* Tabel Komponen Gaji: Pendapatan & Potongan */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          {/* Kolom Pendapatan (Earnings) */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 mb-2">
              <span className="text-xs font-bold text-emerald-800 flex items-center gap-1.5 uppercase tracking-wider">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                Pendapatan (Earnings)
              </span>
              <span className="text-xs font-bold text-emerald-700 font-mono">
                {formatRupiah(payslip.grossAmount)}
              </span>
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {earnings.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between text-xs py-1 border-b border-slate-50"
                >
                  <span className="text-slate-700">{l.label}</span>
                  <span className="font-mono font-medium text-slate-900">
                    {formatRupiah(l.amount)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Kolom Potongan (Deductions) */}
          <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 mb-2">
              <span className="text-xs font-bold text-rose-800 flex items-center gap-1.5 uppercase tracking-wider">
                <TrendingDown className="w-3.5 h-3.5 text-rose-600" />
                Potongan (Deductions)
              </span>
              <span className="text-xs font-bold text-rose-700 font-mono">
                {formatRupiah(payslip.totalDeduction)}
              </span>
            </div>
            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {deductions.length === 0 ? (
                <div className="text-xs text-slate-400 py-2 italic text-center">
                  Tidak ada potongan.
                </div>
              ) : (
                deductions.map((l) => (
                  <div
                    key={l.id}
                    className="flex items-center justify-between text-xs py-1 border-b border-slate-50"
                  >
                    <span className="text-slate-700">{l.label}</span>
                    <span className="font-mono font-medium text-rose-700">
                      -{formatRupiah(l.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Ringkasan Take-Home Pay */}
        <div className="bg-slate-900 text-white p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-md">
          <div>
            <span className="text-[11px] text-slate-400 block uppercase tracking-wider font-semibold">
              Gaji Bersih Diterima (Take-Home Pay)
            </span>
            <span className="text-xs text-slate-300">
              Total bruto dikurangi seluruh potongan resmi
            </span>
          </div>
          <div className="text-left sm:text-right">
            <span className="text-xl font-bold font-mono text-[#F2AF3E]">
              {formatRupiah(payslip.netAmount)}
            </span>
          </div>
        </div>
      </div>

      {/* Tombol Tutup - Fixed at bottom */}
      <div className="flex justify-end px-4 sm:px-6 py-3.5 border-t border-slate-100 shrink-0 bg-slate-50/70">
        <button
          type="button"
          onClick={onClose}
          className="px-5 py-2 text-xs font-semibold text-white bg-[#102E50] hover:bg-[#1a4473] rounded-xl transition-colors shadow-xs"
        >
          Tutup Rincian
        </button>
      </div>
    </div>
  </div>
);
}
