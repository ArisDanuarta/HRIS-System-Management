"use client";

import React, { useState, useTransition, useId } from "react";
import {
  Clock,
  FileSpreadsheet,
  UploadCloud,
  FileCheck,
  AlertCircle,
  Building2,
  Briefcase,
  Calculator,
  DownloadCloud,
  ExternalLink,
  CheckCircle2,
} from "lucide-react";
import { formatRupiah } from "@pspk/shared";
import { updatePayslipTimesheetAction } from "@/server/actions/payroll.actions";

export interface TimesheetModalPayslip {
  id: string;
  totalHours?: number | null;
  originalTotalHours?: number | null;
  hoursAdjusted?: boolean;
  hoursAdjustmentNote?: string | null;
  hourlyRate?: number | null;
  timesheetKey?: string | null;
  timesheetApproval?: {
    id: string;
    status: string;
    source?: "SPREADSHEET" | "ENTRY";
    approvedAt: string | null;
    reviewers: string[];
    title?: string | null;
  } | null;
  grossAmount: number;
  netAmount: number;
  wageType?: string | null;
  employee: {
    id: string;
    employeeNo: string;
    fullName: string;
    currentDepartment?: { id: string; name: string } | null;
    currentPosition?: { id: string; title: string } | null;
  };
  contract?: {
    wageType: string;
    hourlyRate: number | null;
    baseSalary: number | null;
  } | null;
}

interface TimesheetInputModalProps {
  isOpen: boolean;
  onClose: () => void;
  payslip: TimesheetModalPayslip;
  periodTitle: string;
}

export function TimesheetInputModal({
  isOpen,
  onClose,
  payslip,
  periodTitle,
}: TimesheetInputModalProps) {
  const fileInputId = useId();
  const defaultRate =
    payslip.hourlyRate && payslip.hourlyRate > 0
      ? payslip.hourlyRate
      : payslip.contract?.hourlyRate && payslip.contract.hourlyRate > 0
        ? payslip.contract.hourlyRate
        : 0;

  const approvedReferenceHours =
    payslip.originalTotalHours !== null && payslip.originalTotalHours !== undefined
      ? payslip.originalTotalHours
      : payslip.timesheetApproval
        ? (payslip.totalHours ?? 0)
        : null;

  const [totalHours, setTotalHours] = useState<string>(
    payslip.totalHours !== null && payslip.totalHours !== undefined
      ? String(payslip.totalHours)
      : "0",
  );
  const [hourlyRate, setHourlyRate] = useState<string>(defaultRate > 0 ? String(defaultRate) : "");
  const [hoursAdjustmentNote, setHoursAdjustmentNote] = useState<string>(
    payslip.hoursAdjustmentNote ?? "",
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!isOpen) return null;

  const parsedHours = Math.max(0, parseFloat(totalHours) || 0);
  const parsedRate = Math.max(0, parseFloat(hourlyRate) || 0);
  const calculatedTotalPay = Math.round(parsedHours * parsedRate);
  const requiresAdjustmentNote =
    approvedReferenceHours !== null && Math.abs(parsedHours - approvedReferenceHours) > 0.001;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (parsedHours < 0) {
      setError("Total jam kerja tidak boleh bernilai negatif.");
      return;
    }

    if (parsedRate <= 0) {
      setError("Tarif upah per jam belum diatur dan harus lebih dari Rp 0.");
      return;
    }

    if (requiresAdjustmentNote && hoursAdjustmentNote.trim().length < 5) {
      setError(
        "Alasan penyesuaian jam wajib diisi (minimal 5 karakter) karena berbeda dari jam timesheet yang disetujui.",
      );
      return;
    }

    startTransition(async () => {
      const formData = new FormData();
      formData.append("payslipId", payslip.id);
      formData.append("totalHours", String(parsedHours));
      formData.append("hourlyRate", String(parsedRate));
      if (hoursAdjustmentNote.trim()) {
        formData.append("hoursAdjustmentNote", hoursAdjustmentNote.trim());
      }
      if (selectedFile) {
        formData.append("timesheetFile", selectedFile);
      }

      const res = await updatePayslipTimesheetAction(formData);
      if (!res.ok) {
        setError(res.error);
      } else {
        setSuccess(res.message);
        setTimeout(() => {
          onClose();
        }, 1200);
      }
    });
  };

  const handleResetToApproved = () => {
    setError(null);
    setSuccess(null);
    startTransition(async () => {
      const formData = new FormData();
      formData.append("payslipId", payslip.id);
      formData.append("resetToTimesheet", "true");
      if (parsedRate > 0) {
        formData.append("hourlyRate", String(parsedRate));
      }
      const res = await updatePayslipTimesheetAction(formData);
      if (!res.ok) {
        setError(res.error);
      } else {
        setSuccess(res.message);
        setTimeout(() => {
          onClose();
        }, 1200);
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full border border-slate-200 shadow-2xl flex flex-col max-h-[90vh] overflow-hidden relative animate-in fade-in zoom-in-95 duration-150 my-auto">
        {/* Header Modal */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 shrink-0 bg-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <Clock className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base leading-tight">
                Rekonsiliasi Timesheet Jam Kerja PKWT
              </h3>
              <p className="text-xs text-slate-500">{periodTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg text-sm hover:bg-slate-100 transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Form Container */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden min-h-0">
          {/* Scrollable Body */}
          <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
            {/* Profil Karyawan */}
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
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
                <div className="bg-amber-50 border border-amber-200/80 rounded-lg px-2.5 py-1 text-right shrink-0">
                  <span className="text-[10px] text-amber-700 font-bold uppercase tracking-wider block">
                    Skema Kontrak
                  </span>
                  <span className="text-xs font-bold text-amber-900">Per Jam (No Work, No Pay)</span>
                </div>
              </div>
            </div>

            {/* Info Kebijakan Pengumpulan Tgl 20 */}
            <div className="bg-blue-50/70 border border-blue-200/70 rounded-xl p-3 text-xs text-blue-900 flex items-start gap-2.5">
              <FileSpreadsheet className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <span className="font-semibold text-blue-950">Aturan Pengumpulan Timesheet: </span>
                Staf PKWT mencatat jam harian di template timesheet, meminta review & ttd persetujuan
                (acc) dari Lead Divisi/Project, lalu mengumpulkan ke HR pada{" "}
                <strong>tanggal 20</strong> setiap bulannya.
              </div>
            </div>

            {/* Notifikasi Pesan */}
            {error && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
                <FileCheck className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{success}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Input Total Jam */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Total Jam Kerja Valid <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    max="744"
                    value={totalHours}
                    onChange={(e) => setTotalHours(e.target.value)}
                    placeholder="Contoh: 120"
                    required
                    className="w-full pl-3 pr-12 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50] text-slate-900"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-medium">
                    Jam
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  {approvedReferenceHours !== null
                    ? `Jam disetujui pimpinan: ${approvedReferenceHours} jam`
                    : "Total jam kerja yang akan dibayarkan"}
                </p>
              </div>

              {/* Input Tarif Per Jam */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Tarif Upah Per Jam (Rp) <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="1000"
                    min="1000"
                    value={hourlyRate}
                    onChange={(e) => setHourlyRate(e.target.value)}
                    placeholder="Isi tarif sesuai kontrak"
                    required
                    className="w-full pl-3 pr-12 py-2 text-sm font-mono border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50] text-slate-900"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-medium">
                    / jam
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  {defaultRate > 0
                    ? `Tarif kontrak: ${formatRupiah(defaultRate)} / jam`
                    : "Tarif per jam belum diatur di kontrak pegawai"}
                </p>
              </div>
            </div>

            {/* Alasan Penyesuaian HR jika jam berbeda atau sebelumnya pernah disesuaikan */}
            {(requiresAdjustmentNote || payslip.hoursAdjusted) && (
              <div className="p-3 rounded-xl bg-orange-50/70 border border-orange-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-orange-950">
                    Alasan Penyesuaian Jam oleh HR{" "}
                    {requiresAdjustmentNote && <span className="text-rose-600">*</span>}
                  </label>
                  {payslip.hoursAdjusted && payslip.timesheetApproval && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleResetToApproved}
                      className="text-[11px] font-bold text-[#102E50] hover:underline cursor-pointer"
                    >
                      Kembalikan ke Jam Disetujui ({approvedReferenceHours} jam)
                    </button>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={hoursAdjustmentNote}
                  onChange={(e) => setHoursAdjustmentNote(e.target.value)}
                  required={requiresAdjustmentNote}
                  placeholder="Contoh: Penyesuaian jam perjalanan dinas yang telah disetujui manajemen..."
                  className="w-full px-3 py-2 text-xs bg-white border border-orange-200 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
                />
              </div>
            )}

            {/* Kotak Kalkulasi Upah */}
            <div className="bg-slate-900 text-white rounded-xl p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                <span className="flex items-center gap-1.5">
                  <Calculator className="w-3.5 h-3.5 text-[#F2AF3E]" />
                  Kalkulasi Upah Timesheet:
                </span>
                <span className="font-mono text-slate-400">
                  {parsedHours} jam × {formatRupiah(parsedRate)}
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-slate-400">Total Upah Bruto Terhitung</span>
                <span className="text-xl font-bold font-mono text-[#F2AF3E]">
                  {formatRupiah(calculatedTotalPay)}
                </span>
              </div>
            </div>

            {/* Berkas Timesheet Lampiran */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Verifikasi & Lampiran Timesheet
              </label>

              {payslip.timesheetKey && (() => {
                const isExternal =
                  payslip.timesheetKey.startsWith("http://") ||
                  payslip.timesheetKey.startsWith("https://");

                return (
                  <div className="mb-3 p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          Telah Disetujui Pimpinan
                        </span>
                        <span className="text-xs font-semibold text-emerald-950">
                          {isExternal ? "Arsip Spreadsheet" : "Berkas Tersimpan"}
                        </span>
                      </div>

                      {isExternal ? (
                        <a
                          href={payslip.timesheetKey}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          <span>Buka Google Spreadsheet</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <a
                          href={`/api/documents/${payslip.timesheetKey}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 rounded-lg text-xs font-semibold shadow-2xs transition-colors shrink-0"
                        >
                          <DownloadCloud className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Unduh Berkas Bukti</span>
                        </a>
                      )}
                    </div>

                    {payslip.timesheetApproval?.reviewers &&
                      payslip.timesheetApproval.reviewers.length > 0 && (
                        <div className="text-[11px] text-emerald-800/90 pt-1.5 border-t border-emerald-200/60 flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-emerald-950">Disetujui oleh:</span>
                          <span>{payslip.timesheetApproval.reviewers.join(", ")}</span>
                          {payslip.timesheetApproval.approvedAt && (
                            <>
                              <span className="text-emerald-400">•</span>
                              <span className="text-emerald-700">
                                {new Date(payslip.timesheetApproval.approvedAt).toLocaleDateString(
                                  "id-ID",
                                  {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  },
                                )}{" "}
                                WIB
                              </span>
                            </>
                          )}
                        </div>
                      )}
                  </div>
                );
              })()}

              <div className="border-2 border-dashed border-slate-200 hover:border-slate-300 rounded-xl p-3.5 text-center transition-colors bg-slate-50/50">
                <input
                  id={fileInputId}
                  type="file"
                  accept=".pdf,.xlsx,.xls,.csv"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setSelectedFile(e.target.files[0]);
                    }
                  }}
                  className="hidden"
                />
                <label
                  htmlFor={fileInputId}
                  className="cursor-pointer flex flex-col items-center justify-center gap-1.5"
                >
                  <UploadCloud className="w-6 h-6 text-slate-400" />
                  <span className="text-xs font-semibold text-slate-700">
                    {selectedFile
                      ? selectedFile.name
                      : payslip.timesheetKey
                        ? "Unggah berkas baru untuk mengganti lampiran (Opsional)"
                        : "Pilih atau seret berkas pendukung timesheet yang telah disetujui (PDF / Excel)"}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Format: PDF, XLSX, XLS, CSV (Maksimal 15 MB)
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Tombol Aksi */}
          <div className="flex items-center justify-end gap-2.5 px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-100 shrink-0 bg-slate-50/70">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold bg-[#102E50] text-white hover:bg-[#102E50]/90 rounded-xl transition-colors shadow-2xs disabled:opacity-50"
            >
              {isPending ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                  <span>Menyimpan & Menghitung...</span>
                </>
              ) : (
                <>
                  <Clock className="w-3.5 h-3.5 text-[#F2AF3E]" />
                  <span>Simpan & Hitung Ulang Slip</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
