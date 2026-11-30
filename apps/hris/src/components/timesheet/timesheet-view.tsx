"use client";

import React, { useState, useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Clock, CalendarDays, FileSpreadsheet, X } from "lucide-react";
import type { TimesheetPeriod, TimesheetConfig } from "@pspk/db";
import type {
  TimesheetSubmissionItem,
  TimesheetDaySummary,
  TimesheetEntryItem,
  TimesheetPeriodPreview,
} from "@/server/queries/timesheet.queries";
import { TimesheetStatsCards } from "./timesheet-stats-cards";
import { SubmissionTable } from "./submission/submission-table";
import {
  SubmitTimesheetModal,
  type EligibleReviewerOption,
} from "./submission/submit-timesheet-modal";
import { EntryForm } from "./entry/entry-form";
import { EntryList } from "./entry/entry-list";
import { PeriodProgress } from "./history/period-progress";
import { DayAccordion } from "./history/day-accordion";

interface TimesheetViewProps {
  todayStr: string;
  config: TimesheetConfig;
  availablePeriods: TimesheetPeriod[];
  daySummaries: TimesheetDaySummary[];
  todayEntries: TimesheetEntryItem[];
  periodPreview: TimesheetPeriodPreview;
  submissions: TimesheetSubmissionItem[];
  stats: {
    totalSubmissions: number;
    totalHoursApproved: number;
    totalHoursPending: number;
    approvedCount: number;
    pendingCount: number;
  };
  eligibleReviewers: EligibleReviewerOption[];
  hourlyRate?: number | null;
  wageType?: string;
  initialTab?: "today" | "history" | "submissions";
}

export function TimesheetView({
  todayStr,
  config,
  availablePeriods,
  daySummaries,
  todayEntries,
  periodPreview,
  submissions,
  stats,
  eligibleReviewers,
  hourlyRate,
  wageType,
  initialTab = "today",
}: TimesheetViewProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<"today" | "history" | "submissions">(initialTab);
  const [modalOpen, setModalOpen] = useState(false);
  const [resubmitItem, setResubmitItem] = useState<TimesheetSubmissionItem | null>(null);
  const [editingEntry, setEditingEntry] = useState<TimesheetEntryItem | null>(null);

  const [optimisticTodayEntries, addOptimisticEntry] = useOptimistic(
    todayEntries,
    (
      state: TimesheetEntryItem[],
      draft: {
        workDate: string;
        startMinute: number | null;
        endMinute: number | null;
        durationMinutes: number;
        description: string;
        projectTag: string | null;
        isLate: boolean;
      },
    ) => [
      ...state,
      {
        id: `optimistic-${Date.now()}`,
        employeeId: "",
        workDate: draft.workDate,
        startMinute: draft.startMinute,
        endMinute: draft.endMinute,
        durationMinutes: draft.durationMinutes,
        description: draft.description,
        projectTag: draft.projectTag,
        isLate: draft.isLate,
        lateReason: null,
        submissionId: null,
        submissionStatus: null,
        isLocked: false,
        attachments: [],
        createdAt: new Date().toISOString(),
      },
    ],
  );

  const refreshPage = () => {
    router.refresh();
  };

  const handleSelectPeriod = (year: number, month: number) => {
    router.push(`/timesheet?period=${year}-${String(month).padStart(2, "0")}&tab=history`);
  };

  const openNewSubmitModal = () => {
    setResubmitItem(null);
    setModalOpen(true);
  };

  return (
    <div className="space-y-5 pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <h1 className="text-xl sm:text-2xl font-bold font-serif text-slate-900 tracking-tight">
              Timesheet Saya
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#102E50]/10 text-[#102E50] border border-[#102E50]/20 inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F2AF3E]" />
              {wageType === "HOURLY" ? "PKWT Per Jam (Freelance)" : "Portal Jam Kerja"}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Catat jam kerja harian langsung di sistem, pantau ringkasan periode, dan ajukan ke atasan.
          </p>
        </div>

        {activeTab === "submissions" && (
          <button
            type="button"
            onClick={openNewSubmitModal}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#102E50] hover:bg-[#1a4473] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer touch-manipulation"
          >
            <Plus className="w-4 h-4 text-[#F2AF3E]" />
            <span>Ajukan Timesheet</span>
          </button>
        )}
      </div>

      {/* Navigasi 3 Tab Mobile-First */}
      <div
        role="tablist"
        aria-label="Bagian Timesheet"
        className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-2xl max-w-lg"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "today"}
          onClick={() => setActiveTab("today")}
          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer touch-manipulation ${
            activeTab === "today"
              ? "bg-[#102E50] text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-[#F2AF3E]" />
          <span>Hari Ini</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          onClick={() => setActiveTab("history")}
          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer touch-manipulation ${
            activeTab === "history"
              ? "bg-[#102E50] text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5 text-[#F2AF3E]" />
          <span>Riwayat</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "submissions"}
          onClick={() => setActiveTab("submissions")}
          className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer touch-manipulation ${
            activeTab === "submissions"
              ? "bg-[#102E50] text-white shadow-xs"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-[#F2AF3E]" />
          <span>Pengajuan</span>
        </button>
      </div>

      {/* Tab 1: Hari Ini */}
      {activeTab === "today" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5">
            <EntryForm
              defaultWorkDate={todayStr}
              backdateDays={config.backdateDays}
              maxAttachments={config.maxAttachmentsPerEntry}
              maxAttachmentMb={config.maxAttachmentMb}
              existingSameDayEntries={optimisticTodayEntries}
              onOptimisticAdd={(draft) => {
                startTransition(() => {
                  addOptimisticEntry(draft);
                });
              }}
              onSaved={refreshPage}
            />
          </div>

          <div className="lg:col-span-7">
            <EntryList
              workDate={todayStr}
              entries={optimisticTodayEntries}
              onEdit={(entry) => setEditingEntry(entry)}
              onChanged={refreshPage}
            />
          </div>
        </div>
      )}

      {/* Tab 2: Riwayat Periode */}
      {activeTab === "history" && (
        <div className="space-y-4">
          <PeriodProgress
            availablePeriods={availablePeriods}
            preview={periodPreview}
            onSelectPeriod={handleSelectPeriod}
            onOpenSubmitTab={openNewSubmitModal}
          />

          <DayAccordion
            summaries={daySummaries}
            onEditEntry={(entry) => setEditingEntry(entry)}
            onChanged={refreshPage}
          />
        </div>
      )}

      {/* Tab 3: Pengajuan */}
      {activeTab === "submissions" && (
        <div className="space-y-6">
          <TimesheetStatsCards stats={stats} hourlyRate={hourlyRate} />
          <SubmissionTable
            submissions={submissions}
            onResubmit={(item) => {
              setResubmitItem(item);
              setModalOpen(true);
            }}
          />
        </div>
      )}

      {/* Modal Ajukan / Ajukan Ulang Timesheet v2 */}
      {modalOpen && (
        <SubmitTimesheetModal
          key={resubmitItem?.id ?? `new-${periodPreview.period.payrollYear}-${periodPreview.period.payrollMonth}`}
          isOpen={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setResubmitItem(null);
          }}
          availablePeriods={availablePeriods}
          initialPreview={periodPreview}
          eligibleReviewers={eligibleReviewers}
          resubmitItem={resubmitItem}
        />
      )}

      {/* Modal Edit Entri (Hari Ini & Riwayat) */}
      {editingEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Ubah Catatan Kerja"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl pb-[env(safe-area-inset-bottom,0px)]">
            <div className="flex items-center justify-end px-4 pt-3 sm:hidden">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                aria-label="Tutup modal edit"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <EntryForm
              key={editingEntry.id}
              defaultWorkDate={editingEntry.workDate}
              backdateDays={config.backdateDays}
              maxAttachments={config.maxAttachmentsPerEntry}
              maxAttachmentMb={config.maxAttachmentMb}
              editingEntry={editingEntry}
              onSaved={() => {
                setEditingEntry(null);
                refreshPage();
              }}
              onCancelEdit={() => setEditingEntry(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
