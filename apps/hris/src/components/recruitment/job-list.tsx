"use client";

import React, { useState, useTransition } from "react";
import {
  Plus,
  Search,
  Copy,
  Check,
  QrCode,
  ExternalLink,
  Pencil,
  Files,
  Globe,
  Lock,
  Archive,
} from "lucide-react";
import { JOB_OPENING_STATUS_LABELS } from "@/lib/recruitment-constants";
import type { JobOpeningSummaryItem } from "@/server/queries/recruitment.queries";
import {
  changeJobOpeningStatusAction,
  duplicateJobOpeningAction,
} from "@/server/actions/recruitment.actions";
import { RECRUITMENT_COPY } from "./copy";

interface JobListProps {
  jobs: JobOpeningSummaryItem[];
  baseOrigin: string;
  canManage: boolean;
  canPublish: boolean;
  onCreateJob: () => void;
  onEditJob: (job: JobOpeningSummaryItem) => void;
  onOpenQr: (job: JobOpeningSummaryItem) => void;
  onRefresh: () => void;
  onNotify: (type: "success" | "error", msg: string) => void;
}

const STATUS_BADGE_MAP: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
  OPEN: "bg-emerald-50 text-emerald-800 border-emerald-200",
  CLOSED: "bg-rose-50 text-[#A8281C] border-rose-200",
  ARCHIVED: "bg-slate-100 text-slate-500 border-slate-200",
};

const STATUS_FILTERS = ["ALL", "OPEN", "DRAFT", "CLOSED", "ARCHIVED"] as const;

function formatDateShort(date: Date | string | null): string {
  if (!date) return RECRUITMENT_COPY.jobs.noCloseDeadline;
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return RECRUITMENT_COPY.jobs.noCloseDeadline;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function JobList({
  jobs,
  baseOrigin,
  canManage,
  canPublish,
  onCreateJob,
  onEditJob,
  onOpenQr,
  onRefresh,
  onNotify,
}: JobListProps) {
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    job: JobOpeningSummaryItem;
    nextStatus: "CLOSED" | "ARCHIVED";
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const filteredJobs = jobs.filter((j) => {
    const matchesStatus =
      statusFilter === "ALL" ? j.status !== "ARCHIVED" : j.status === statusFilter;
    if (!matchesStatus) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      j.title.toLowerCase().includes(q) ||
      j.slug.toLowerCase().includes(q) ||
      (j.departmentName || "").toLowerCase().includes(q)
    );
  });

  const copyApplyLink = async (job: JobOpeningSummaryItem) => {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : baseOrigin;
    const url = `${origin.replace(/\/+$/, "")}/lamar/${job.slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(job.id);
      setTimeout(() => setCopiedId((prev) => (prev === job.id ? null : prev)), 2000);
      onNotify("success", `Link /lamar/${job.slug} disalin ke clipboard.`);
    } catch {
      onNotify("error", "Gagal menyalin link. Salin manual lewat tombol QR Code.");
    }
  };

  const handleStatusChange = (
    job: JobOpeningSummaryItem,
    nextStatus: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED",
  ) => {
    startTransition(async () => {
      const res = await changeJobOpeningStatusAction(job.id, nextStatus);
      setConfirmAction(null);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onNotify(
        "success",
        `Status "${job.title}" diubah ke ${JOB_OPENING_STATUS_LABELS[nextStatus] || nextStatus}.`,
      );
      onRefresh();
    });
  };

  const handleDuplicate = (job: JobOpeningSummaryItem) => {
    startTransition(async () => {
      const res = await duplicateJobOpeningAction(job.id);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onNotify("success", `Lowongan "${job.title}" diduplikasi sebagai draf baru.`);
      onRefresh();
    });
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_FILTERS.map((st) => {
            const label = st === "ALL" ? "Semua Aktif & Draf" : JOB_OPENING_STATUS_LABELS[st] || st;
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-[#102E50] text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={RECRUITMENT_COPY.jobs.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
            />
          </div>

          {canManage && (
            <button
              type="button"
              onClick={onCreateJob}
              className="min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{RECRUITMENT_COPY.jobs.createButton}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Confirm Banner (Close / Archive) */}
      {confirmAction && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-amber-950">
            <p className="font-bold">
              {confirmAction.nextStatus === "CLOSED"
                ? RECRUITMENT_COPY.jobs.confirmCloseTitle
                : RECRUITMENT_COPY.jobs.confirmArchiveTitle}{" "}
              ({confirmAction.job.title})
            </p>
            <p className="mt-0.5 text-amber-900">
              {confirmAction.nextStatus === "CLOSED"
                ? RECRUITMENT_COPY.jobs.confirmCloseBody
                : RECRUITMENT_COPY.jobs.confirmArchiveBody}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              disabled={isPending}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-amber-300 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => handleStatusChange(confirmAction.job, confirmAction.nextStatus)}
              disabled={isPending}
              className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#A8281C] text-white text-xs font-semibold cursor-pointer"
            >
              {isPending ? "Memproses..." : "Ya, Lanjutkan"}
            </button>
          </div>
        </div>
      )}

      {/* Empty State */}
      {filteredJobs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center">
          <p className="text-sm font-bold text-[#102E50] font-heading">
            {RECRUITMENT_COPY.jobs.emptyTitle}
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {RECRUITMENT_COPY.jobs.emptyBody}
          </p>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3.5 px-4">Lowongan & Link</th>
                    <th className="py-3.5 px-4">Unit / Tipe</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Pelamar</th>
                    <th className="py-3.5 px-4">Batas Akhir</th>
                    <th className="py-3.5 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredJobs.map((job) => (
                    <tr key={job.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4 max-w-[280px]">
                        <p className="font-bold text-[#102E50] text-sm truncate">{job.title}</p>
                        <p className="font-mono text-[11px] text-slate-500 truncate mt-0.5">
                          /lamar/{job.slug} • v{job.formVersion}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        <p className="font-medium text-slate-800">{job.departmentName || "-"}</p>
                        <p className="text-[11px] text-slate-500">{job.employmentType || "-"}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
                            STATUS_BADGE_MAP[job.status] || STATUS_BADGE_MAP.DRAFT
                          }`}
                        >
                          {JOB_OPENING_STATUS_LABELS[job.status] || job.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-[#102E50]">{job.applicationCount}</span>
                        {job.unreadCount > 0 && (
                          <span className="ml-1.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                            {job.unreadCount} baru
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {formatDateShort(job.closesAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => copyApplyLink(job)}
                            title={RECRUITMENT_COPY.jobs.copyLink}
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            {copiedId === job.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenQr(job)}
                            title={RECRUITMENT_COPY.jobs.qrButton}
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                          </button>
                          <a
                            href={`/lamar/${job.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={RECRUITMENT_COPY.jobs.previewButton}
                            className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditJob(job)}
                                title={RECRUITMENT_COPY.jobs.editButton}
                                className="p-2 rounded-lg border border-slate-200 text-[#102E50] hover:bg-slate-100 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDuplicate(job)}
                                disabled={isPending}
                                title={RECRUITMENT_COPY.jobs.duplicateButton}
                                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                              >
                                <Files className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {canPublish && (job.status === "DRAFT" || job.status === "CLOSED") && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(job, "OPEN")}
                              disabled={isPending}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer"
                            >
                              <Globe className="w-3.5 h-3.5" />
                              <span>
                                {job.status === "CLOSED"
                                  ? RECRUITMENT_COPY.jobs.reopenButton
                                  : RECRUITMENT_COPY.jobs.publishButton}
                              </span>
                            </button>
                          )}
                          {canPublish && job.status === "OPEN" && (
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ job, nextStatus: "CLOSED" })}
                              disabled={isPending}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-[#A8281C] border border-rose-200 text-[11px] font-semibold hover:bg-rose-100 cursor-pointer"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              <span>Tutup</span>
                            </button>
                          )}
                          {canManage && job.status !== "ARCHIVED" && job.status !== "OPEN" && (
                            <button
                              type="button"
                              onClick={() => setConfirmAction({ job, nextStatus: "ARCHIVED" })}
                              disabled={isPending}
                              title={RECRUITMENT_COPY.jobs.archiveButton}
                              className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 cursor-pointer"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filteredJobs.map((job) => (
              <div
                key={job.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#102E50]">{job.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {job.departmentName || "Umum"} • {job.employmentType || "Belum diatur"}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold shrink-0 ${
                      STATUS_BADGE_MAP[job.status] || STATUS_BADGE_MAP.DRAFT
                    }`}
                  >
                    {JOB_OPENING_STATUS_LABELS[job.status] || job.status}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 bg-slate-50 rounded-xl px-3 py-2">
                  <span>
                    <strong className="text-[#102E50]">{job.applicationCount}</strong> pelamar
                    {job.unreadCount > 0 ? ` (${job.unreadCount} baru)` : ""}
                  </span>
                  <span>{formatDateShort(job.closesAt)}</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => copyApplyLink(job)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedId === job.id ? "Tersalin" : "Salin Link"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenQr(job)}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>QR Code</span>
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => onEditJob(job)}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#102E50]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Ubah & Form</span>
                    </button>
                  )}
                  {canPublish && (job.status === "DRAFT" || job.status === "CLOSED") && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(job, "OPEN")}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>{job.status === "CLOSED" ? "Buka Lagi" : "Publikasikan"}</span>
                    </button>
                  )}
                  {canPublish && job.status === "OPEN" && (
                    <button
                      type="button"
                      onClick={() => setConfirmAction({ job, nextStatus: "CLOSED" })}
                      className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-50 text-[#A8281C] border border-rose-200 text-xs font-semibold"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Tutup Lowongan</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
