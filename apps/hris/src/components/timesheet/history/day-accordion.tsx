"use client";

import React, { useState } from "react";
import { ChevronRight, Lock, AlertTriangle, Loader2, Calendar } from "lucide-react";
import type {
  TimesheetDaySummary,
  TimesheetEntryItem,
} from "@/server/queries/timesheet.queries";
import { loadTimesheetEntriesByDateAction } from "@/server/actions/timesheet.actions";
import { EntryList, formatDurationLabel } from "../entry/entry-list";

function formatDayHeading(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString("id-ID", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

interface DayAccordionProps {
  summaries: TimesheetDaySummary[];
  onEditEntry: (entry: TimesheetEntryItem) => void;
  onChanged: () => void;
  readOnly?: boolean;
}

export function DayAccordion({
  summaries,
  onEditEntry,
  onChanged,
  readOnly = false,
}: DayAccordionProps) {
  const [entriesByDate, setEntriesByDate] = useState<Record<string, TimesheetEntryItem[]>>({});
  const [loadingDates, setLoadingDates] = useState<Record<string, boolean>>({});
  const [errorDates, setErrorDates] = useState<Record<string, string>>({});

  const loadDate = async (dateStr: string, force = false) => {
    if (!force && entriesByDate[dateStr]) return;
    setLoadingDates((prev) => ({ ...prev, [dateStr]: true }));
    setErrorDates((prev) => {
      const next = { ...prev };
      delete next[dateStr];
      return next;
    });

    try {
      const res = await loadTimesheetEntriesByDateAction(dateStr);
      if (!res.ok) {
        setErrorDates((prev) => ({ ...prev, [dateStr]: res.error }));
        return;
      }
      setEntriesByDate((prev) => ({ ...prev, [dateStr]: res.data }));
    } catch {
      setErrorDates((prev) => ({ ...prev, [dateStr]: "Gagal memuat catatan hari ini." }));
    } finally {
      setLoadingDates((prev) => ({ ...prev, [dateStr]: false }));
    }
  };

  if (summaries.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-1.5">
        <Calendar className="w-7 h-7 text-slate-300 mx-auto" />
        <p className="text-sm font-semibold text-slate-700">
          Belum ada catatan kerja pada periode ini
        </p>
        <p className="text-xs text-slate-500">
          Catatan kerja yang Anda simpan di tab Hari Ini akan otomatis terangkum di sini.
        </p>
      </div>
    );
  }

  return (
    <section aria-label="Riwayat harian periode timesheet" className="space-y-2.5">
      {summaries.map((day) => {
        const isLoading = Boolean(loadingDates[day.workDate]);
        const dayEntries = entriesByDate[day.workDate];
        const dayError = errorDates[day.workDate];

        return (
          <details
            key={day.workDate}
            onToggle={(e) => {
              if (e.currentTarget.open) {
                void loadDate(day.workDate);
              }
            }}
            className="group bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
          >
            {/* Panduan modern-web-guidance: jangan menaruh tag heading di dalam <summary> */}
            <summary className="list-none cursor-pointer min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#102E50] [&::-webkit-details-marker]:hidden">
              <div className="flex items-center gap-2.5 min-w-0">
                <ChevronRight
                  aria-hidden="true"
                  className="w-4 h-4 text-slate-500 shrink-0 group-open:rotate-90 motion-safe:transition-transform motion-safe:duration-200"
                />
                <div className="min-w-0">
                  <span className="block text-xs sm:text-sm font-bold text-slate-900 truncate">
                    {formatDayHeading(day.workDate)}
                  </span>
                  <span className="block text-[11px] text-slate-500">
                    {day.entryCount} catatan kerja
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {day.hasLate && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800">
                    <AlertTriangle className="w-3 h-3" />
                    <span className="hidden sm:inline">Terlambat</span>
                  </span>
                )}
                {day.isLocked && (
                  <span
                    title="Terkunci karena sudah diajukan"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-600"
                  >
                    <Lock className="w-3 h-3" />
                    <span className="hidden sm:inline">Terkunci</span>
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-lg bg-[#102E50]/10 text-[#102E50] font-mono text-xs font-bold">
                  {formatDurationLabel(day.totalMinutes)}
                </span>
              </div>
            </summary>

            <div className="px-4 pb-4 pt-2 border-t border-slate-100 bg-slate-50/40">
              {isLoading && !dayEntries ? (
                <div className="py-4 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#102E50]" />
                  <span>Memuat rincian catatan...</span>
                </div>
              ) : dayError ? (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
                  <span>{dayError}</span>
                  <button
                    type="button"
                    onClick={() => void loadDate(day.workDate, true)}
                    className="px-3 py-1 rounded-lg bg-white border border-rose-300 font-semibold cursor-pointer"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : dayEntries ? (
                <EntryList
                  workDate={day.workDate}
                  entries={dayEntries}
                  showCopyYesterday={false}
                  readOnly={readOnly}
                  onEdit={onEditEntry}
                  onChanged={() => {
                    void loadDate(day.workDate, true);
                    onChanged();
                  }}
                />
              ) : null}
            </div>
          </details>
        );
      })}
    </section>
  );
}
