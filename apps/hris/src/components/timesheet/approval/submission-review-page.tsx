"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ExternalLink,
  History,
  Paperclip,
  Play,
  RotateCcw,
  Lock,
  UserCheck,
} from "lucide-react";
import { formatRupiah } from "@pspk/shared";
import type { TimesheetSubmissionDetail } from "@/server/queries/timesheet.queries";
import {
  startTimesheetReviewAction,
  submitReviewDecisionAction,
} from "@/server/actions/timesheet.actions";
import {
  MONTH_NAMES_ID,
  TIMESHEET_STATUS_META,
  REVIEWER_STATUS_META,
  SOURCE_META,
  EVENT_ACTION_LABELS,
  formatMinutesToHoursText,
  formatIsoDateId,
  formatDateTimeId,
} from "../submission-status";
import type { DailyChartPoint } from "./daily-hours-chart";

const DailyHoursChart = dynamic(
  () => import("./daily-hours-chart").then((m) => m.DailyHoursChart),
  {
    ssr: false,
    loading: () => (
      <div className="bg-white rounded-2xl border border-slate-200 p-5 text-xs text-slate-500">
        Memuat grafik jam kerja harian...
      </div>
    ),
  },
);

interface SubmissionReviewPageProps {
  detail: TimesheetSubmissionDetail;
  currentEmployeeId: string;
}

function formatMinuteRange(startMinute: number | null, endMinute: number | null): string | null {
  if (startMinute === null || endMinute === null) return null;
  const fmt = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return `${fmt(startMinute)} – ${fmt(endMinute)}`;
}

export function SubmissionReviewPage({
  detail,
  currentEmployeeId,
}: SubmissionReviewPageProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const myReviewer = detail.reviewers.find((r) => r.reviewerId === currentEmployeeId) ?? null;
  const isPayrollLocked = detail.payrollPeriod?.status === "LOCKED";
  const canTakeAction =
    Boolean(myReviewer) &&
    !isPayrollLocked &&
    detail.status !== "WITHDRAWN" &&
    detail.status !== "REJECTED" &&
    detail.status !== "APPROVED" &&
    (myReviewer?.status === "PENDING" || myReviewer?.status === "IN_REVIEW");

  const [generalNotes, setGeneralNotes] = useState(myReviewer?.notes ?? "");
  const [dayNotesMap, setDayNotesMap] = useState<Record<string, string>>({});
  const [selectedProjectTag, setSelectedProjectTag] = useState<string>("ALL");
  const [confirmRejectOpen, setConfirmRejectOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const projectCategories = useMemo(() => {
    const counts = new Map<string, { key: string; label: string; totalMinutes: number }>();
    for (const entry of detail.entries) {
      const key = entry.projectTag?.trim() ? entry.projectTag.trim() : "__NO_TAG__";
      const label = key === "__NO_TAG__" ? "Tanpa Kategori" : key;
      const cur = counts.get(key) ?? { key, label, totalMinutes: 0 };
      cur.totalMinutes += entry.durationMinutes;
      counts.set(key, cur);
    }
    return Array.from(counts.values()).sort((a, b) => b.totalMinutes - a.totalMinutes);
  }, [detail.entries]);

  const filteredEntries = useMemo(() => {
    if (selectedProjectTag === "ALL") return detail.entries;
    return detail.entries.filter((entry) => {
      const key = entry.projectTag?.trim() ? entry.projectTag.trim() : "__NO_TAG__";
      return key === selectedProjectTag;
    });
  }, [detail.entries, selectedProjectTag]);

  const groupedDays = useMemo(() => {
    const map = new Map<
      string,
      {
        workDate: string;
        totalMinutes: number;
        hasLate: boolean;
        entries: TimesheetSubmissionDetail["entries"];
      }
    >();
    for (const entry of filteredEntries) {
      const existing = map.get(entry.workDate) ?? {
        workDate: entry.workDate,
        totalMinutes: 0,
        hasLate: false,
        entries: [],
      };
      existing.totalMinutes += entry.durationMinutes;
      if (entry.isLate) existing.hasLate = true;
      existing.entries.push(entry);
      map.set(entry.workDate, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.workDate.localeCompare(b.workDate));
  }, [filteredEntries]);

  const chartPoints: DailyChartPoint[] = useMemo(
    () =>
      groupedDays.map((g) => {
        const [, m, d] = g.workDate.split("-").map(Number);
        return {
          workDate: g.workDate,
          label: `${d}/${m}`,
          totalMinutes: g.totalMinutes,
          hasLate: g.hasLate,
        };
      }),
    [groupedDays],
  );

  const estimatedGross =
    detail.contract?.wageType === "HOURLY" && detail.contract.hourlyRate
      ? detail.totalHours * detail.contract.hourlyRate
      : null;

  const handleStartReview = () => {
    setActionError(null);
    setActionSuccess(null);
    startTransition(async () => {
      const res = await startTimesheetReviewAction(detail.id);
      if (!res.ok) {
        setActionError(res.error);
        return;
      }
      setActionSuccess(res.message || "Status diubah menjadi Sedang Ditinjau.");
      router.refresh();
    });
  };

  const handleDecision = (decision: "APPROVE" | "REQUEST_REVISION" | "REJECT") => {
    setActionError(null);
    setActionSuccess(null);

    const dayNotes = Object.entries(dayNotesMap)
      .map(([date, note]) => ({ date, note: note.trim() }))
      .filter((item) => item.note.length > 0);

    if (
      (decision === "REQUEST_REVISION" || decision === "REJECT") &&
      generalNotes.trim().length < 5 &&
      dayNotes.length === 0
    ) {
      setActionError(
        decision === "REJECT"
          ? "Alasan penolakan wajib diisi minimal 5 karakter."
          : "Catatan revisi wajib diisi minimal 5 karakter (catatan umum atau catatan harian).",
      );
      return;
    }

    if (decision === "REJECT" && !confirmRejectOpen) {
      setConfirmRejectOpen(true);
      return;
    }

    startTransition(async () => {
      const res = await submitReviewDecisionAction({
        submissionId: detail.id,
        decision,
        notes: generalNotes.trim() || undefined,
        dayNotes: dayNotes.length > 0 ? dayNotes : undefined,
      });

      if (!res.ok) {
        setActionError(res.error);
        return;
      }

      setConfirmRejectOpen(false);
      setActionSuccess(
        decision === "APPROVE"
          ? "Persetujuan berhasil disimpan."
          : decision === "REQUEST_REVISION"
            ? "Permintaan revisi dikirim ke pegawai."
            : "Pengajuan timesheet telah ditolak.",
      );
      router.refresh();
    });
  };

  const statusMeta = TIMESHEET_STATUS_META[detail.status];
  const sourceMeta = SOURCE_META[detail.source];

  return (
    <div className="space-y-5 pb-8">
      {/* Breadcrumb & Header */}
      <div className="space-y-3">
        <Link
          href="/timesheet/persetujuan"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#102E50] hover:underline min-h-[36px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Daftar Persetujuan</span>
        </Link>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${sourceMeta.badgeClass}`}
                >
                  {sourceMeta.label}
                </span>
                {detail.revisionCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-700 border border-orange-200">
                    Revisi ke-{detail.revisionCount}
                  </span>
                )}
              </div>

              <h1 className="text-xl sm:text-2xl font-bold font-serif text-[#102E50]">
                {detail.title}
              </h1>

              <p className="text-xs text-slate-600">
                <strong className="text-slate-900">{detail.employeeName}</strong> (
                {detail.employeeNo}) · {detail.employeePosition} · {detail.employeeDepartment}
              </p>
              <p className="text-xs text-slate-500">
                Periode Payroll {MONTH_NAMES_ID[(detail.periodMonth || 1) - 1]}{" "}
                {detail.periodYear}
                {detail.periodStart && detail.periodEnd
                  ? ` (${detail.periodStart} s.d. ${detail.periodEnd})`
                  : ""}
                {" · "}Dikirim {formatDateTimeId(detail.submittedAt)}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500 font-medium">Total Jam Kerja</p>
                <p className="text-lg font-bold text-[#102E50] inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#F2AF3E]" />
                  <span>
                    {formatMinutesToHoursText(detail.totalMinutes, detail.totalHours)} (
                    {detail.totalHours} jam)
                  </span>
                </p>
              </div>
              {estimatedGross !== null ? (
                <div className="px-4 py-2.5 rounded-xl bg-[#102E50]/5 border border-[#102E50]/15">
                  <p className="text-[11px] text-slate-500 font-medium">Estimasi Upah Jam</p>
                  <p className="text-lg font-bold text-[#102E50]">
                    {formatRupiah(estimatedGross)}
                  </p>
                </div>
              ) : (
                <div className="px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-[11px] text-slate-500 font-medium">Skema Pengupahan</p>
                  <p className="text-xs font-bold text-[#102E50] mt-1">
                    Catatan Aktivitas (Gaji Tetap)
                  </p>
                </div>
              )}
            </div>
          </div>

          {detail.description && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700">
              <span className="font-bold text-slate-800">Catatan Pengaju: </span>
              {detail.description}
            </div>
          )}

          {/* Status Per Reviewer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-1">
            {detail.reviewers.map((rev) => {
              const revMeta = REVIEWER_STATUS_META[rev.status];
              const isMe = rev.reviewerId === currentEmployeeId;
              return (
                <div
                  key={rev.id}
                  className={`p-3 rounded-xl border space-y-1 ${
                    isMe
                      ? "bg-[#102E50]/5 border-[#102E50]/30"
                      : "bg-white border-slate-200"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate inline-flex items-center gap-1">
                        {isMe && <UserCheck className="w-3.5 h-3.5 text-[#102E50] shrink-0" />}
                        <span>{rev.reviewerName}</span>
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {rev.reviewerPosition} · {rev.reviewerDepartment}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${revMeta.badgeClass}`}
                    >
                      {revMeta.label}
                    </span>
                  </div>
                  {rev.notes && (
                    <p className="text-[11px] text-slate-700 bg-white/80 p-2 rounded-lg border border-slate-100">
                      &ldquo;{rev.notes}&rdquo;
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 cols: Project Filter, Chart, Daily Entries, Review Action Box */}
        <div className="lg:col-span-8 space-y-5">
          {projectCategories.length > 1 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-2">
              <p className="text-xs font-bold text-[#102E50]">Filter Kategori / Proyek</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedProjectTag("ALL")}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    selectedProjectTag === "ALL"
                      ? "bg-[#102E50] text-white border-[#102E50]"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Semua ({formatMinutesToHoursText(detail.totalMinutes, detail.totalHours)})
                </button>
                {projectCategories.map((cat) => (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => setSelectedProjectTag(cat.key)}
                    className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                      selectedProjectTag === cat.key
                        ? "bg-[#102E50] text-white border-[#102E50]"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {cat.label} ({formatMinutesToHoursText(cat.totalMinutes)})
                  </button>
                ))}
              </div>
            </div>
          )}

          {chartPoints.length > 0 && <DailyHoursChart points={chartPoints} />}

          {/* Spreadsheet fallback for legacy SPREADSHEET */}
          {detail.source === "SPREADSHEET" && detail.spreadsheetUrl && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#102E50]">
                  Arsip Dokumen Spreadsheet (Pengajuan Lama)
                </h3>
                <p className="text-xs text-slate-500">
                  Pengajuan ini dikirim menggunakan tautan spreadsheet sebelum sistem catatan
                  harian aktif.
                </p>
              </div>
              <a
                href={detail.spreadsheetUrl}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#102E50] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <span>Buka Spreadsheet</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#F2AF3E]" />
              </a>
            </div>
          )}

          {/* Expandable Per-Day Entries using native <details>/<summary> */}
          {groupedDays.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#102E50]">
                  Rincian Catatan Harian ({groupedDays.length} hari)
                </h3>
                <span className="text-[11px] text-slate-500">
                  Klik tanggal untuk melihat detail dan menambah catatan per hari
                </span>
              </div>

              <div className="space-y-2">
                {groupedDays.map((day, idx) => (
                  <details
                    key={day.workDate}
                    open={idx === 0 || day.hasLate}
                    className="group rounded-xl border border-slate-200 bg-slate-50/40 overflow-hidden"
                  >
                    <summary className="min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer select-none list-none hover:bg-slate-50">
                      <span className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-900">
                        <span>{formatIsoDateId(day.workDate)}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-[#102E50]">
                          {formatMinutesToHoursText(day.totalMinutes)}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500">
                          ({day.entries.length} catatan)
                        </span>
                        {day.hasLate && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                            <AlertTriangle className="w-3 h-3" />
                            Terlambat
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] font-semibold text-[#102E50] group-open:hidden">
                        Buka
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 hidden group-open:inline">
                        Tutup
                      </span>
                    </summary>

                    <div className="p-4 pt-2 border-t border-slate-200 bg-white space-y-3">
                      {day.entries.map((entry) => {
                        const range = formatMinuteRange(entry.startMinute, entry.endMinute);
                        return (
                          <div
                            key={entry.id}
                            className="p-3 rounded-xl border border-slate-100 bg-slate-50/70 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-bold text-[#102E50]">
                                {formatMinutesToHoursText(entry.durationMinutes)}
                              </span>
                              {range && <span className="text-slate-500">({range})</span>}
                              {entry.projectTag && (
                                <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
                                  {entry.projectTag}
                                </span>
                              )}
                              {entry.isLate && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                                  Terlambat
                                </span>
                              )}
                            </div>

                            <p className="text-xs text-slate-800 whitespace-pre-line">
                              {entry.description}
                            </p>

                            {entry.lateReason && (
                              <p className="text-[11px] text-amber-800 bg-amber-50/80 px-2.5 py-1.5 rounded-lg border border-amber-200">
                                <strong>Alasan keterlambatan:</strong> {entry.lateReason}
                              </p>
                            )}

                            {entry.attachments.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {entry.attachments.map((att) =>
                                  att.url ? (
                                    <a
                                      key={att.id}
                                      href={att.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-[#102E50] hover:bg-slate-100"
                                    >
                                      <Paperclip className="w-3 h-3" />
                                      <span>{att.fileName || "Lampiran"}</span>
                                    </a>
                                  ) : (
                                    <span
                                      key={att.id}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-500"
                                    >
                                      <Paperclip className="w-3 h-3" />
                                      <span>{att.fileName || "Lampiran"}</span>
                                    </span>
                                  ),
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {canTakeAction && (
                        <div className="pt-1">
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Catatan khusus tanggal {day.workDate} (opsional, untuk revisi):
                          </label>
                          <input
                            type="text"
                            value={dayNotesMap[day.workDate] ?? ""}
                            onChange={(e) =>
                              setDayNotesMap((prev) => ({
                                ...prev,
                                [day.workDate]: e.target.value,
                              }))
                            }
                            placeholder="Contoh: Mohon perjelas output rapat hari ini..."
                            className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
                          />
                        </div>
                      )}
                    </div>
                  </details>
                ))}
              </div>
            </div>
          )}

          {/* Action Panel for Reviewer */}
          {myReviewer && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#102E50]">Keputusan Persetujuan</h3>
                {myReviewer.status === "PENDING" && canTakeAction && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleStartReview}
                    className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Mulai Peninjauan</span>
                  </button>
                )}
              </div>

              {actionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {actionError}
                </div>
              )}

              {actionSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
                  {actionSuccess}
                </div>
              )}

              {isPayrollLocked ? (
                <div className="p-3.5 rounded-xl bg-slate-100 border border-slate-300 text-xs text-slate-700 flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0 text-slate-600" />
                  <span>
                    Periode payroll untuk timesheet ini sudah <strong>DIKUNCI</strong>. Keputusan
                    review tidak dapat diubah lagi.
                  </span>
                </div>
              ) : !canTakeAction ? (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  Status penilaian Anda saat ini:{" "}
                  <strong>{REVIEWER_STATUS_META[myReviewer.status].label}</strong>. Tidak ada aksi
                  tertunda untuk pengajuan ini.
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="review-notes" className="block text-xs font-bold text-slate-700">
                      Catatan Umum Penilai (wajib minimal 5 karakter untuk Revisi/Tolak)
                    </label>
                    <textarea
                      id="review-notes"
                      rows={3}
                      maxLength={1000}
                      value={generalNotes}
                      onChange={(e) => setGeneralNotes(e.target.value)}
                      placeholder="Tuliskan umpan balik, apresiasi, atau poin yang perlu diperbaiki..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
                    />
                  </div>

                  {confirmRejectOpen && (
                    <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                      <p className="text-xs font-bold text-rose-900">
                        Konfirmasi Tolak Permanen?
                      </p>
                      <p className="text-xs text-rose-800">
                        Penolakan permanen menghentikan proses approval ini dan mengembalikan catatan
                        harian pegawai agar dapat diajukan ulang pada pengajuan baru.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleDecision("REJECT")}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#A8281C] hover:bg-rose-800 text-white text-xs font-bold cursor-pointer"
                        >
                          {isPending ? "Memproses…" : "Tolak Permanen"}
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => setConfirmRejectOpen(false)}
                          className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-300 bg-white text-xs font-bold text-rose-800 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDecision("APPROVE")}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Setujui</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDecision("REQUEST_REVISION")}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Minta Revisi</span>
                    </button>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDecision("REJECT")}
                      className="min-h-[44px] px-5 py-2 rounded-xl border border-[#A8281C]/40 bg-rose-50 hover:bg-rose-100 text-[#A8281C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Tolak</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right 4 cols: Event Timeline */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#102E50]" />
            <h3 className="text-sm font-bold text-[#102E50]">Riwayat Aktivitas</h3>
          </div>

          {detail.events.length === 0 ? (
            <p className="text-xs text-slate-500">Belum ada riwayat aktivitas tercatat.</p>
          ) : (
            <div className="space-y-3 border-l-2 border-slate-200 pl-3.5">
              {detail.events.map((ev) => (
                <div key={ev.id} className="space-y-1">
                  <p className="text-xs font-bold text-slate-900">{ev.actorName}</p>
                  <p className="text-xs font-semibold text-[#102E50]">
                    {EVENT_ACTION_LABELS[ev.action] || ev.action}
                  </p>
                  <p className="text-[11px] text-slate-400">{formatDateTimeId(ev.createdAt)}</p>
                  {ev.notes && (
                    <p className="text-xs text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100">
                      {ev.notes}
                    </p>
                  )}
                  {ev.dayNotes && ev.dayNotes.length > 0 && (
                    <div className="space-y-1 pt-0.5">
                      {ev.dayNotes.map((dn, i) => (
                        <p
                          key={i}
                          className="text-[11px] text-orange-900 bg-orange-50 px-2 py-1 rounded border border-orange-100"
                        >
                          <strong>{dn.date}:</strong> {dn.note}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
