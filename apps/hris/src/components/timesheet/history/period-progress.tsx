"use client";

import React from "react";
import { CalendarRange, Clock, AlertTriangle, Send, CheckCircle2 } from "lucide-react";
import type { TimesheetPeriod } from "@pspk/db";
import type { TimesheetPeriodPreview } from "@/server/queries/timesheet.queries";
import { formatDurationLabel } from "../entry/entry-list";

const MONTH_NAMES_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function formatPeriodLabel(p: TimesheetPeriod): string {
  const [, sm, sd] = p.start.split("-").map(Number);
  const [, em, ed] = p.end.split("-").map(Number);
  return `${sd} ${MONTH_NAMES_SHORT[(sm || 1) - 1]} – ${ed} ${MONTH_NAMES_SHORT[(em || 1) - 1]} ${p.payrollYear}`;
}

interface PeriodProgressProps {
  availablePeriods: TimesheetPeriod[];
  preview: TimesheetPeriodPreview;
  onSelectPeriod: (year: number, month: number) => void;
  onOpenSubmitTab?: () => void;
}

export function PeriodProgress({
  availablePeriods,
  preview,
  onSelectPeriod,
  onOpenSubmitTab,
}: PeriodProgressProps) {
  const {
    period,
    totalMinutes,
    filledDaysCount,
    expectedWorkingDaysCount,
    emptyWorkingDaysCount,
    lateEntriesCount,
    activeSubmission,
  } = preview;

  const progressPct =
    expectedWorkingDaysCount > 0
      ? Math.min(100, Math.round((filledDaysCount / expectedWorkingDaysCount) * 100))
      : filledDaysCount > 0
        ? 100
        : 0;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <CalendarRange className="w-4 h-4 text-[#102E50]" />
            <span>Periode Tutup Buku Penggajian</span>
          </div>
          <select
            aria-label="Pilih Periode Timesheet"
            value={`${period.payrollYear}-${period.payrollMonth}`}
            onChange={(e) => {
              const [y, m] = e.target.value.split("-").map(Number);
              if (y && m) onSelectPeriod(y, m);
            }}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-[#102E50] focus:outline-none focus:ring-2 focus:ring-[#102E50] cursor-pointer"
          >
            {availablePeriods.map((p) => (
              <option
                key={`${p.payrollYear}-${p.payrollMonth}`}
                value={`${p.payrollYear}-${p.payrollMonth}`}
              >
                Payroll {MONTH_NAMES_SHORT[p.payrollMonth - 1]} {p.payrollYear} (
                {formatPeriodLabel(p)})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeSubmission ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Status: {activeSubmission.status}</span>
            </span>
          ) : (
            onOpenSubmitTab && (
              <button
                type="button"
                disabled={totalMinutes <= 0}
                onClick={onOpenSubmitTab}
                className="min-h-[44px] px-4 py-2 bg-[#102E50] hover:bg-[#1a4473] text-white text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 touch-manipulation"
              >
                <Send className="w-3.5 h-3.5 text-[#F2AF3E]" />
                <span>Ajukan Timesheet</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-slate-900">
            <Clock className="w-4 h-4 text-[#F2AF3E]" />
            <span>
              {formatDurationLabel(totalMinutes)} ({preview.totalHours} jam)
            </span>
          </div>
          <span className="text-slate-600 font-medium">
            <strong className="text-[#102E50]">{filledDaysCount}</strong> dari{" "}
            {expectedWorkingDaysCount} hari kerja terisi
          </span>
        </div>

        <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#102E50] to-[#F2AF3E] motion-safe:transition-all motion-safe:duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {emptyWorkingDaysCount > 0 && (
            <span className="text-slate-500">
              {emptyWorkingDaysCount} hari kerja belum memiliki catatan.
            </span>
          )}
          {lateEntriesCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
              <AlertTriangle className="w-3 h-3" />
              <span>{lateEntriesCount} catatan melewati batas pengisian</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
