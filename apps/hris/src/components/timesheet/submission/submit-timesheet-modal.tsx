"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  X,
  Send,
  AlertTriangle,
  Clock,
  CalendarRange,
  Check,
  Users,
  Search,
  RefreshCw,
} from "lucide-react";
import type { TimesheetPeriod } from "@pspk/db";
import type {
  TimesheetPeriodPreview,
  TimesheetSubmissionItem,
} from "@/server/queries/timesheet.queries";
import {
  loadTimesheetPeriodPreviewAction,
  submitTimesheetAction,
  resubmitTimesheetAction,
} from "@/server/actions/timesheet.actions";
import { MONTH_NAMES_ID, formatMinutesToHoursText } from "../submission-status";
import { formatPeriodLabel } from "../history/period-progress";

export interface EligibleReviewerOption {
  id: string;
  fullName: string;
  employeeNo: string;
  positionTitle: string;
  departmentName: string;
  isLeadOrManager: boolean;
  isDirectManager?: boolean;
}

interface SubmitTimesheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  availablePeriods: TimesheetPeriod[];
  initialPreview: TimesheetPeriodPreview;
  eligibleReviewers: EligibleReviewerOption[];
  resubmitItem?: TimesheetSubmissionItem | null;
}

export function SubmitTimesheetModal({
  isOpen,
  onClose,
  availablePeriods,
  initialPreview,
  eligibleReviewers,
  resubmitItem,
}: SubmitTimesheetModalProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);

  const isResubmit = Boolean(resubmitItem);
  const initialYear = resubmitItem?.periodYear ?? initialPreview.period.payrollYear;
  const initialMonth = resubmitItem?.periodMonth ?? initialPreview.period.payrollMonth;

  const [selectedYear, setSelectedYear] = useState(initialYear);
  const [selectedMonth, setSelectedMonth] = useState(initialMonth);
  const [preview, setPreview] = useState<TimesheetPeriodPreview>(initialPreview);

  const defaultReviewerIds = resubmitItem
    ? resubmitItem.reviewers.map((r) => r.reviewerId)
    : eligibleReviewers.filter((r) => r.isDirectManager).map((r) => r.id);

  const [title, setTitle] = useState(
    resubmitItem?.title ??
      `Timesheet ${MONTH_NAMES_ID[(initialMonth || 1) - 1]} ${initialYear}`,
  );
  const [description, setDescription] = useState(resubmitItem?.description ?? "");
  const [selectedReviewerIds, setSelectedReviewerIds] = useState<string[]>(defaultReviewerIds);
  const [reviewerSearch, setReviewerSearch] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const yr = resubmitItem?.periodYear ?? initialPreview.period.payrollYear;
    const mo = resubmitItem?.periodMonth ?? initialPreview.period.payrollMonth;
    setSelectedYear(yr);
    setSelectedMonth(mo);
    setPreview(initialPreview);
    setTitle(
      resubmitItem?.title ?? `Timesheet ${MONTH_NAMES_ID[(mo || 1) - 1]} ${yr}`,
    );
    setDescription(resubmitItem?.description ?? "");
    setSelectedReviewerIds(
      resubmitItem
        ? resubmitItem.reviewers.map((r) => r.reviewerId)
        : eligibleReviewers.filter((r) => r.isDirectManager).map((r) => r.id),
    );
    setErrorMsg(null);
    setReviewerSearch("");

    if (
      resubmitItem &&
      (yr !== initialPreview.period.payrollYear || mo !== initialPreview.period.payrollMonth)
    ) {
      setIsLoadingPreview(true);
      loadTimesheetPeriodPreviewAction(yr, mo).then((res) => {
        setIsLoadingPreview(false);
        if (res.ok) setPreview(res.data);
      });
    }
  }, [isOpen, resubmitItem, initialPreview, eligibleReviewers]);

  if (!isOpen) return null;

  const handlePeriodChange = async (value: string) => {
    const [y, m] = value.split("-").map(Number);
    if (!y || !m) return;
    setSelectedYear(y);
    setSelectedMonth(m);
    if (!isResubmit) {
      setTitle(`Timesheet ${MONTH_NAMES_ID[m - 1]} ${y}`);
    }
    setIsLoadingPreview(true);
    setErrorMsg(null);
    const res = await loadTimesheetPeriodPreviewAction(y, m);
    setIsLoadingPreview(false);
    if (res.ok) {
      setPreview(res.data);
    } else {
      setErrorMsg(res.error);
    }
  };

  const toggleReviewer = (id: string) => {
    setSelectedReviewerIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const filteredReviewers = eligibleReviewers.filter((r) => {
    const q = reviewerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.fullName.toLowerCase().includes(q) ||
      r.departmentName.toLowerCase().includes(q) ||
      r.positionTitle.toLowerCase().includes(q)
    );
  });

  const canSubmitNew =
    !isLoadingPreview &&
    preview.totalMinutes > 0 &&
    !preview.activeSubmission &&
    selectedReviewerIds.length > 0;

  const canResubmit =
    !isLoadingPreview && preview.totalMinutes > 0 && selectedReviewerIds.length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (title.trim().length < 3) {
      setErrorMsg("Judul pengajuan minimal 3 karakter.");
      return;
    }
    if (selectedReviewerIds.length === 0) {
      setErrorMsg("Pilih minimal 1 atasan penilai.");
      return;
    }

    startTransition(async () => {
      const res = isResubmit && resubmitItem
        ? await resubmitTimesheetAction({
            submissionId: resubmitItem.id,
            title: title.trim(),
            reviewerIds: selectedReviewerIds,
            description: description.trim() || undefined,
          })
        : await submitTimesheetAction({
            title: title.trim(),
            payrollYear: selectedYear,
            payrollMonth: selectedMonth,
            reviewerIds: selectedReviewerIds,
            description: description.trim() || undefined,
          });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      onClose();
      router.refresh();
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="submit-ts-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl border border-slate-200 pb-[env(safe-area-inset-bottom,0px)]">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white border-b border-slate-200">
          <div>
            <h2
              id="submit-ts-title"
              className="text-base sm:text-lg font-bold font-serif text-[#102E50]"
            >
              {isResubmit ? "Ajukan Ulang Timesheet" : "Ajukan Timesheet Periode"}
            </h2>
            <p className="text-xs text-slate-500">
              Total jam dihitung otomatis oleh sistem dari catatan harian yang tersimpan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal pengajuan"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Periode & Ringkasan Jam */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-slate-700">
              Periode Payroll
            </label>
            <div className="relative">
              <select
                value={`${selectedYear}-${selectedMonth}`}
                disabled={isResubmit || isPending}
                onChange={(e) => handlePeriodChange(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-[#102E50] focus:outline-none focus:ring-2 focus:ring-[#102E50] disabled:bg-slate-100 disabled:text-slate-500"
              >
                {availablePeriods.map((p) => (
                  <option
                    key={`${p.payrollYear}-${p.payrollMonth}`}
                    value={`${p.payrollYear}-${p.payrollMonth}`}
                  >
                    Payroll {MONTH_NAMES_ID[p.payrollMonth - 1]} {p.payrollYear} (
                    {formatPeriodLabel(p)})
                  </option>
                ))}
              </select>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#102E50]">
                  <Clock className="w-4 h-4 text-[#F2AF3E]" />
                  {isLoadingPreview ? (
                    <span>Menghitung ulang catatan periode...</span>
                  ) : (
                    <span>
                      Total Terkumpul:{" "}
                      {formatMinutesToHoursText(preview.totalMinutes, preview.totalHours)} (
                      {preview.totalHours} jam)
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                  <CalendarRange className="w-3.5 h-3.5 text-slate-400" />
                  <span>
                    {preview.filledDaysCount} / {preview.expectedWorkingDaysCount} hari kerja terisi
                  </span>
                </div>
              </div>

              {!isLoadingPreview && !isResubmit && preview.activeSubmission && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                  Periode ini sudah memiliki pengajuan aktif ({preview.activeSubmission.title} —{" "}
                  {preview.activeSubmission.status}). Tarik kembali pengajuan lama atau selesaikan
                  revisinya sebelum mengajukan baru.
                </div>
              )}

              {!isLoadingPreview && preview.totalMinutes <= 0 && (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 font-medium">
                  Belum ada catatan kerja harian pada periode ini. Tambahkan catatan di tab Hari Ini
                  terlebih dahulu.
                </div>
              )}

              {/* Soft Warnings (BR-14) */}
              {!isLoadingPreview && preview.totalMinutes > 0 && (
                <div className="flex flex-wrap gap-2">
                  {preview.emptyWorkingDaysCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-800">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {preview.emptyWorkingDaysCount} hari kerja belum memiliki catatan
                    </span>
                  )}
                  {preview.lateEntriesCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-800">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {preview.lateEntriesCount} entri berstatus terlambat
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Judul */}
          <div className="space-y-1.5">
            <label htmlFor="ts-submit-title" className="block text-xs font-bold text-slate-700">
              Judul Pengajuan
            </label>
            <input
              id="ts-submit-title"
              type="text"
              required
              minLength={3}
              maxLength={150}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Timesheet November 2026"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
            />
          </div>

          {/* Multi-select Reviewers (TS-03) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700 inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#102E50]" />
                <span>Pilih Atasan / Lead Penilai ({selectedReviewerIds.length} dipilih)</span>
              </label>
              <span className="text-[11px] text-slate-500">
                Semua penilai wajib menyetujui (paralel)
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={reviewerSearch}
                onChange={(e) => setReviewerSearch(e.target.value)}
                placeholder="Cari nama atau divisi penilai..."
                className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
              />
            </div>

            <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {filteredReviewers.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  Tidak ada penilai yang cocok.
                </div>
              ) : (
                filteredReviewers.map((rev) => {
                  const selected = selectedReviewerIds.includes(rev.id);
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => toggleReviewer(rev.id)}
                      className={`w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        selected ? "bg-[#102E50]/5" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900">{rev.fullName}</span>
                          {rev.isDirectManager && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#F2AF3E]/20 text-[#102E50]">
                              Atasan Langsung
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {rev.positionTitle} · {rev.departmentName}
                        </p>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                          selected
                            ? "bg-[#102E50] border-[#102E50] text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Catatan Pengaju */}
          <div className="space-y-1.5">
            <label htmlFor="ts-submit-desc" className="block text-xs font-bold text-slate-700">
              Catatan Tambahan (Opsional)
            </label>
            <textarea
              id="ts-submit-desc"
              rows={2}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ringkasan capaian atau catatan untuk penilai..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
            />
          </div>

          {/* Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending || (isResubmit ? !canResubmit : !canSubmitNew)}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-[#102E50] hover:bg-[#1a4473] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isResubmit ? (
                <RefreshCw className="w-3.5 h-3.5 text-[#F2AF3E]" />
              ) : (
                <Send className="w-3.5 h-3.5 text-[#F2AF3E]" />
              )}
              <span>
                {isPending
                  ? "Memproses..."
                  : isResubmit
                    ? "Kirim Pengajuan Ulang"
                    : "Kirim Pengajuan Timesheet"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
