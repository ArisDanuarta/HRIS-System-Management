"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  Clock,
  Calendar,
  ExternalLink,
  AlertTriangle,
  History,
  Paperclip,
  RefreshCw,
} from "lucide-react";
import type {
  TimesheetSubmissionDetail,
  TimesheetSubmissionItem,
} from "@/server/queries/timesheet.queries";
import { loadTimesheetSubmissionDetailAction } from "@/server/actions/timesheet.actions";
import {
  TIMESHEET_STATUS_META,
  REVIEWER_STATUS_META,
  SOURCE_META,
  EVENT_ACTION_LABELS,
  formatMinutesToHoursText,
  formatIsoDateId,
  formatDateTimeId,
} from "../submission-status";

interface SubmissionDetailDrawerProps {
  submissionId: string;
  onClose: () => void;
  onRequestResubmit?: (item: TimesheetSubmissionItem) => void;
}

interface SnapshotEntry {
  id: string;
  workDate: string;
  durationMinutes: number;
  description: string;
  projectTag?: string | null;
  isLate?: boolean;
}

export function SubmissionDetailDrawer({
  submissionId,
  onClose,
  onRequestResubmit,
}: SubmissionDetailDrawerProps) {
  const [detail, setDetail] = useState<TimesheetSubmissionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const loading = loadedId !== submissionId;

  useEffect(() => {
    let active = true;
    loadTimesheetSubmissionDetailAction(submissionId).then((res) => {
      if (!active) return;
      setLoadedId(submissionId);
      if (res.ok) {
        setDetail(res.data);
        setError(null);
      } else {
        setDetail(null);
        setError(res.error);
      }
    });
    return () => {
      active = false;
    };
  }, [submissionId]);

  const snapshotEntries: SnapshotEntry[] = React.useMemo(() => {
    if (!detail || detail.entries.length > 0) return [];
    for (const ev of detail.events) {
      const snap = ev.meta?.entriesSnapshot;
      if (Array.isArray(snap) && snap.length > 0) {
        return snap as SnapshotEntry[];
      }
    }
    return [];
  }, [detail]);

  const latestDayNotes = React.useMemo(() => {
    const map = new Map<string, Array<{ actorName: string; note: string }>>();
    if (!detail) return map;
    for (const ev of detail.events) {
      if (!ev.dayNotes) continue;
      for (const dn of ev.dayNotes) {
        const list = map.get(dn.date) ?? [];
        list.push({ actorName: ev.actorName, note: dn.note });
        map.set(dn.date, list);
      }
    }
    return map;
  }, [detail]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Detail Pengajuan Timesheet"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl border border-slate-200 pb-[env(safe-area-inset-bottom,0px)]">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-white border-b border-slate-200">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold font-serif text-[#102E50] truncate">
              {detail ? detail.title : "Memuat Detail Timesheet..."}
            </h2>
            {detail && (
              <p className="text-xs text-slate-500">
                Dikirim {formatDateTimeId(detail.submittedAt)}
                {detail.periodStart && detail.periodEnd
                  ? ` · Periode ${detail.periodStart} s.d. ${detail.periodEnd}`
                  : ""}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail pengajuan"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {loading && (
            <div className="py-10 text-center text-xs text-slate-500">
              Memuat rincian catatan harian dan riwayat persetujuan...
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          {detail && (
            <>
              {/* Ringkasan Status & Total Jam */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold border ${
                      TIMESHEET_STATUS_META[detail.status].badgeClass
                    }`}
                  >
                    {TIMESHEET_STATUS_META[detail.status].label}
                  </span>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                      SOURCE_META[detail.source].badgeClass
                    }`}
                  >
                    {SOURCE_META[detail.source].label}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-sm font-bold text-[#102E50]">
                  <Clock className="w-4 h-4 text-[#F2AF3E]" />
                  <span>
                    {formatMinutesToHoursText(detail.totalMinutes, detail.totalHours)} (
                    {detail.totalHours} jam)
                  </span>
                </div>
              </div>

              {detail.status === "REVISION_REQUESTED" && onRequestResubmit && (
                <div className="p-3.5 rounded-xl bg-orange-50 border border-orange-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-orange-900">
                    <p className="font-bold">Revisi diminta oleh atasan</p>
                    <p className="text-orange-800">
                      Perbarui catatan harian Anda lalu ajukan ulang agar peninjauan dapat
                      dilanjutkan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onRequestResubmit({
                        id: detail.id,
                        employeeId: detail.employeeId,
                        employeeName: detail.employeeName,
                        employeeNo: detail.employeeNo,
                        employeeDepartment: detail.employeeDepartment,
                        employeePosition: detail.employeePosition,
                        source: detail.source,
                        periodMonth: detail.periodMonth,
                        periodYear: detail.periodYear,
                        periodStart: detail.periodStart,
                        periodEnd: detail.periodEnd,
                        title: detail.title,
                        spreadsheetUrl: detail.spreadsheetUrl,
                        totalHours: detail.totalHours,
                        totalMinutes: detail.totalMinutes,
                        revisionCount: detail.revisionCount,
                        description: detail.description,
                        status: detail.status,
                        submittedAt: detail.submittedAt,
                        approvedAt: detail.approvedAt,
                        payrollPeriodId: detail.payrollPeriodId,
                        reviewers: detail.reviewers,
                      })
                    }
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Ajukan Ulang</span>
                  </button>
                </div>
              )}

              {/* Legacy Spreadsheet Link */}
              {detail.source === "SPREADSHEET" && detail.spreadsheetUrl && (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-600">Tautan Arsip Spreadsheet:</span>
                  <a
                    href={detail.spreadsheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold text-[#102E50] hover:underline inline-flex items-center gap-1"
                  >
                    <span>Buka Spreadsheet</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {/* Status Penilai */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Daftar Penilai ({detail.reviewers.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {detail.reviewers.map((rev) => {
                    const meta = REVIEWER_STATUS_META[rev.status];
                    return (
                      <div
                        key={rev.id}
                        className="p-3 rounded-xl border border-slate-200 bg-white space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {rev.reviewerName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {rev.reviewerPosition} · {rev.reviewerDepartment}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </div>
                        {rev.notes && (
                          <p className="text-xs text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100">
                            &ldquo;{rev.notes}&rdquo;
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Catatan Harian / Snapshot */}
              {(detail.entries.length > 0 || snapshotEntries.length > 0) && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>
                      {detail.entries.length > 0
                        ? `Rincian Catatan Harian (${detail.entries.length} catatan)`
                        : `Arsip Riwayat Catatan (${snapshotEntries.length} catatan)`}
                    </span>
                  </h3>

                  <div className="space-y-2">
                    {(detail.entries.length > 0
                      ? detail.entries
                      : snapshotEntries.map((s) => ({ ...s, attachments: undefined }))
                    ).map((entry) => {
                      const dayNotes = latestDayNotes.get(entry.workDate) ?? [];
                      const attachments = entry.attachments ?? [];
                      return (
                        <div
                          key={entry.id}
                          className="p-3 rounded-xl border border-slate-200 bg-white space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-bold text-[#102E50]">
                                {formatIsoDateId(entry.workDate)}
                              </span>
                              <span className="font-semibold text-slate-700">
                                {formatMinutesToHoursText(entry.durationMinutes)}
                              </span>
                              {entry.projectTag && (
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-medium text-slate-700">
                                  {entry.projectTag}
                                </span>
                              )}
                              {entry.isLate && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                                  <AlertTriangle className="w-3 h-3" />
                                  Terlambat
                                </span>
                              )}
                            </div>
                          </div>

                          <p className="text-xs text-slate-700 whitespace-pre-line">
                            {entry.description}
                          </p>

                          {attachments.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {attachments.map((att) =>
                                att.url ? (
                                  <a
                                    key={att.id}
                                    href={att.url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-medium text-[#102E50] hover:bg-slate-100"
                                  >
                                    <Paperclip className="w-3 h-3" />
                                    <span>{att.fileName || "Bukti Kerja"}</span>
                                  </a>
                                ) : (
                                  <span
                                    key={att.id}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-medium text-slate-500"
                                  >
                                    <Paperclip className="w-3 h-3" />
                                    <span>{att.fileName || "Bukti Kerja"}</span>
                                  </span>
                                ),
                              )}
                            </div>
                          )}

                          {dayNotes.length > 0 && (
                            <div className="p-2 rounded-lg bg-orange-50 border border-orange-200 text-[11px] text-orange-900 space-y-1">
                              {dayNotes.map((dn, idx) => (
                                <p key={idx}>
                                  <strong>Catatan {dn.actorName}:</strong> {dn.note}
                                </p>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Timeline Audit Event */}
              {detail.events.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    <span>Riwayat Proses & Keputusan</span>
                  </h3>
                  <div className="space-y-2 border-l-2 border-slate-200 pl-3.5">
                    {detail.events.map((ev) => (
                      <div key={ev.id} className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900">{ev.actorName}</span>
                          <span className="text-[#102E50] font-semibold">
                            {EVENT_ACTION_LABELS[ev.action] || ev.action}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatDateTimeId(ev.createdAt)}
                          </span>
                        </div>
                        {ev.notes && <p className="text-xs text-slate-600">{ev.notes}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
