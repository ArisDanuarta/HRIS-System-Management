"use client";

import React, { useMemo, useState, useOptimistic, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Plus,
  Clock,
  CalendarDays,
  FileSpreadsheet,
  X,
  WifiOff,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  CloudUpload,
  UserCheck,
} from "lucide-react";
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
import { useTimesheetOfflineSync } from "@/hooks/use-timesheet-offline-sync";

interface TimesheetViewProps {
  employeeId: string;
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
  canReview?: boolean;
  readOnly?: boolean;
  initialTab?: "today" | "history" | "submissions";
}

export function TimesheetView({
  employeeId,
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
  canReview = false,
  readOnly = false,
  initialTab = "today",
}: TimesheetViewProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<"today" | "history" | "submissions">(
    readOnly && initialTab === "today" ? "submissions" : initialTab,
  );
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

  const {
    isOnline,
    queuedEntries,
    isSyncing,
    lastSyncMessage,
    enqueueEntry,
    syncNow,
    discardItem,
  } = useTimesheetOfflineSync({ employeeId, onSynced: refreshPage });

  const projectTagSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const e of todayEntries) {
      if (e.projectTag?.trim()) set.add(e.projectTag.trim());
    }
    return Array.from(set).sort();
  }, [todayEntries]);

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
              {wageType === "HOURLY" ? "Kontrak Per Jam" : "Catatan Aktivitas (Gaji Tetap)"}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Catat jam kerja harian langsung di sistem, pantau ringkasan periode, dan ajukan ke atasan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canReview && (
            <Link
              href="/timesheet/persetujuan"
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-50 text-[#102E50] border border-slate-200 text-xs font-semibold rounded-xl shadow-xs transition-colors touch-manipulation"
            >
              <UserCheck className="w-4 h-4 text-[#F2AF3E]" />
              <span>Persetujuan Tim</span>
            </Link>
          )}
          {!readOnly && activeTab === "submissions" && (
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
      </div>

      {readOnly && (
        <div className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50 text-amber-950 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Pencatatan Timesheet Baru Nonaktif</p>
            <p className="text-amber-900/90 mt-0.5">
              HR telah menonaktifkan pencatatan timesheet baru untuk profil Anda. Anda tetap dapat
              membaca riwayat dan menyelesaikan pengajuan yang masih berjalan.
            </p>
          </div>
        </div>
      )}

      {/* Navigasi 3 Tab Mobile-First */}
      {(!isOnline || queuedEntries.length > 0 || lastSyncMessage) && (
        <div
          className={`p-3.5 rounded-2xl border space-y-2.5 ${
            !isOnline
              ? "bg-amber-50 border-amber-200 text-amber-950"
              : queuedEntries.some((q) => q.syncStatus === "FAILED")
                ? "bg-rose-50 border-rose-200 text-rose-950"
                : queuedEntries.length > 0
                  ? "bg-sky-50 border-sky-200 text-sky-950"
                  : "bg-emerald-50 border-emerald-200 text-emerald-950"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              {!isOnline ? (
                <>
                  <WifiOff className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    Koneksi Internet Terputus — Catatan kerja baru akan disimpan di perangkat Anda.
                  </span>
                </>
              ) : queuedEntries.length > 0 ? (
                <>
                  <CloudUpload className="w-4 h-4 text-[#102E50] shrink-0" />
                  <span>
                    {queuedEntries.length} catatan kerja di antrean perangkat menunggu sinkronisasi.
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{lastSyncMessage}</span>
                </>
              )}
            </div>

            {isOnline && queuedEntries.length > 0 && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => void syncNow()}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#102E50] hover:bg-[#1a4473] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                <span>{isSyncing ? "Menyinkronkan..." : "Sinkronkan Sekarang"}</span>
              </button>
            )}
          </div>

          {queuedEntries.length > 0 && (
            <div className="space-y-1.5">
              {queuedEntries.map((item) => (
                <div
                  key={item.clientId}
                  className="p-2.5 rounded-xl bg-white/90 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{item.workDate}</span>
                      <span className="text-slate-600">({item.durationMinutes} menit)</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          item.syncStatus === "FAILED"
                            ? "bg-rose-50 text-rose-800 border-rose-200"
                            : item.syncStatus === "SYNCING"
                              ? "bg-sky-50 text-sky-800 border-sky-200"
                              : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {item.syncStatus === "FAILED"
                          ? "Gagal Disinkronkan"
                          : item.syncStatus === "SYNCING"
                            ? "Sedang Menyinkronkan"
                            : "Tersimpan di Perangkat"}
                      </span>
                    </div>
                    <p className="text-slate-700 truncate">{item.description}</p>
                    {item.errorMessage && (
                      <p className="text-[11px] text-rose-700 inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>{item.errorMessage}</span>
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void discardItem(item.clientId)}
                    aria-label="Hapus dari antrean perangkat"
                    className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-600 hover:text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Navigasi Tab Mobile-First */}
      <div
        role="tablist"
        aria-label="Bagian Timesheet"
        className={`grid ${readOnly ? "grid-cols-2 max-w-sm" : "grid-cols-3 max-w-lg"} gap-1.5 p-1 bg-slate-100 rounded-2xl`}
      >
        {!readOnly && (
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
        )}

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
      {!readOnly && activeTab === "today" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {!readOnly && (
            <div className="lg:col-span-5">
              <EntryForm
                defaultWorkDate={todayStr}
                backdateDays={config.backdateDays}
                maxAttachments={config.maxAttachmentsPerEntry}
                maxAttachmentMb={config.maxAttachmentMb}
                existingSameDayEntries={optimisticTodayEntries}
                isOnline={isOnline}
                projectTagSuggestions={projectTagSuggestions}
                onQueueOffline={enqueueEntry}
                onOptimisticAdd={(draft) => {
                  startTransition(() => {
                    addOptimisticEntry(draft);
                  });
                }}
                onSaved={refreshPage}
              />
            </div>
          )}

          <div className={readOnly ? "lg:col-span-12" : "lg:col-span-7"}>
            <EntryList
              workDate={todayStr}
              entries={optimisticTodayEntries}
              readOnly={readOnly}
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
            onOpenSubmitTab={readOnly ? undefined : openNewSubmitModal}
          />

          <DayAccordion
            summaries={daySummaries}
            readOnly={readOnly}
            onEditEntry={(entry) => setEditingEntry(entry)}
            onChanged={refreshPage}
          />
        </div>
      )}

      {/* Tab 3: Pengajuan */}
      {activeTab === "submissions" && (
        <div className="space-y-6">
          <TimesheetStatsCards stats={stats} hourlyRate={hourlyRate} wageType={wageType} />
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
