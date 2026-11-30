"use client";

import React, { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  FileText,
  RotateCcw,
  RefreshCw,
  Eye,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Ban,
} from "lucide-react";
import type { TimesheetStatus } from "@pspk/db";
import type { TimesheetSubmissionItem } from "@/server/queries/timesheet.queries";
import { withdrawTimesheetAction } from "@/server/actions/timesheet.actions";
import {
  MONTH_NAMES_ID,
  TIMESHEET_STATUS_META,
  SOURCE_META,
  formatMinutesToHoursText,
  formatDateTimeId,
} from "../submission-status";
import { SubmissionDetailDrawer } from "./submission-detail";

interface SubmissionTableProps {
  submissions: TimesheetSubmissionItem[];
  onResubmit: (item: TimesheetSubmissionItem) => void;
}

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "PENDING", label: "Menunggu" },
  { value: "IN_REVIEW", label: "Ditinjau" },
  { value: "REVISION_REQUESTED", label: "Perlu Revisi" },
  { value: "APPROVED", label: "Disetujui" },
  { value: "REJECTED", label: "Ditolak" },
  { value: "WITHDRAWN", label: "Ditarik" },
];

function StatusIcon({ status }: { status: TimesheetStatus }) {
  switch (status) {
    case "APPROVED":
      return <CheckCircle2 className="w-3.5 h-3.5" />;
    case "REVISION_REQUESTED":
      return <AlertTriangle className="w-3.5 h-3.5" />;
    case "REJECTED":
      return <XCircle className="w-3.5 h-3.5" />;
    case "WITHDRAWN":
      return <Ban className="w-3.5 h-3.5" />;
    case "IN_REVIEW":
    case "PENDING":
    default:
      return <Clock className="w-3.5 h-3.5" />;
  }
}

export function SubmissionTable({ submissions, onResubmit }: SubmissionTableProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [detailSubmissionId, setDetailSubmissionId] = useState<string | null>(null);
  const [confirmWithdrawItem, setConfirmWithdrawItem] = useState<TimesheetSubmissionItem | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const filtered = submissions.filter((s) =>
    statusFilter === "ALL" ? true : s.status === statusFilter,
  );

  const canWithdrawSubmission = (item: TimesheetSubmissionItem) =>
    item.source === "ENTRY" &&
    item.status === "PENDING" &&
    item.reviewers.every((r) => r.status === "PENDING");

  const handleConfirmWithdraw = () => {
    if (!confirmWithdrawItem) return;
    setActionError(null);
    startTransition(async () => {
      const res = await withdrawTimesheetAction(confirmWithdrawItem.id);
      if (!res.ok) {
        setActionError(res.error);
        return;
      }
      setConfirmWithdrawItem(null);
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      {actionError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
          {actionError}
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((f) => {
          const active = statusFilter === f.value;
          const count =
            f.value === "ALL"
              ? submissions.length
              : submissions.filter((s) => s.status === f.value).length;
          return (
            <button
              key={f.value}
              type="button"
              onClick={() => setStatusFilter(f.value)}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                active
                  ? "bg-[#102E50] text-white border-[#102E50]"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {f.label} ({count})
            </button>
          );
        })}
      </div>

      {/* List / Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              Belum ada pengajuan timesheet
            </p>
            <p className="text-xs text-slate-500">
              Catat jam kerja di tab Hari Ini lalu klik Ajukan Timesheet.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((item) => {
              const statusMeta = TIMESHEET_STATUS_META[item.status];
              const sourceMeta = SOURCE_META[item.source];
              const isWithdrawable = canWithdrawSubmission(item);
              const needsRevision = item.status === "REVISION_REQUESTED";

              return (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{item.title}</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}
                      >
                        <StatusIcon status={item.status} />
                        <span>{statusMeta.label}</span>
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${sourceMeta.badgeClass}`}
                      >
                        {sourceMeta.label}
                      </span>
                      {item.revisionCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                          Revisi ke-{item.revisionCount}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>
                        Periode:{" "}
                        <strong className="text-slate-800">
                          {MONTH_NAMES_ID[(item.periodMonth || 1) - 1]} {item.periodYear}
                        </strong>
                      </span>
                      <span>
                        Total:{" "}
                        <strong className="text-[#102E50]">
                          {formatMinutesToHoursText(item.totalMinutes, item.totalHours)} (
                          {item.totalHours} jam)
                        </strong>
                      </span>
                      <span>Dikirim: {formatDateTimeId(item.submittedAt)}</span>
                    </div>

                    {/* Reviewer summary pills */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {item.reviewers.map((rev) => (
                        <span
                          key={rev.id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 text-[11px] text-slate-700"
                        >
                          <span className="font-medium">{rev.reviewerName}</span>
                          <span className="text-slate-400">·</span>
                          <span className="font-bold">
                            {rev.status === "APPROVED"
                              ? "Setuju"
                              : rev.status === "REVISION_REQUESTED"
                                ? "Revisi"
                                : rev.status === "REJECTED"
                                  ? "Tolak"
                                  : rev.status === "IN_REVIEW"
                                    ? "Ditinjau"
                                    : "Menunggu"}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {needsRevision && (
                      <button
                        type="button"
                        onClick={() => onResubmit(item)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Ajukan Ulang</span>
                      </button>
                    )}

                    {isWithdrawable && (
                      <button
                        type="button"
                        onClick={() => setConfirmWithdrawItem(item)}
                        disabled={isPending}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Tarik Kembali</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setDetailSubmissionId(item.id)}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#102E50]" />
                      <span>Lihat Detail</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirm Withdraw Dialog */}
      {confirmWithdrawItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Konfirmasi Tarik Kembali"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold font-serif text-[#102E50]">
              Tarik Kembali Pengajuan?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pengajuan <strong>{confirmWithdrawItem.title}</strong> akan berstatus{" "}
              <strong>Ditarik Kembali</strong>. Seluruh catatan harian akan kembali terbuka agar
              dapat Anda ubah lalu ajukan ulang.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmWithdrawItem(null)}
                disabled={isPending}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmWithdraw}
                disabled={isPending}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isPending ? "Menarik..." : "Ya, Tarik Kembali"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Drawer / Modal */}
      {detailSubmissionId && (
        <SubmissionDetailDrawer
          key={detailSubmissionId}
          submissionId={detailSubmissionId}
          onClose={() => setDetailSubmissionId(null)}
          onRequestResubmit={(item) => {
            setDetailSubmissionId(null);
            onResubmit(item);
          }}
        />
      )}
    </div>
  );
}
