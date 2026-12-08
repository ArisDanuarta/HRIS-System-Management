"use client";

import React, { useState, useTransition, useEffect, useRef, useCallback } from "react";
import {
  LayoutGrid,
  List,
  Search,
  FileText,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  UserCheck,
  X,
} from "lucide-react";
import {
  APPLICATION_BOARD_STAGES,
  APPLICATION_STAGE_BADGE_MAP,
  DEFAULT_REJECTION_REASONS,
} from "@/lib/recruitment-constants";
import { APPLICATION_STAGE_LABELS } from "@/lib/talent-pool-constants";
import { getEducationLevelLabel } from "@/lib/enum-labels";
import type {
  ApplicationBoardItem,
  ApplicationsBoardData,
  InterviewerOption,
} from "@/server/queries/recruitment.queries";
import {
  fetchApplicationsBoardAction,
  changeApplicationStageAction,
  bulkChangeApplicationStageAction,
  bulkAssignApplicationReviewerAction,
} from "@/server/actions/recruitment.actions";
import { RECRUITMENT_COPY } from "./copy";

interface ApplicationsBoardProps {
  initialBoard: ApplicationsBoardData;
  canReadAll: boolean;
  canManage: boolean;
  canReviewAssigned: boolean;
  interviewerOptions: InterviewerOption[];
  onSelectApplication: (applicationId: string) => void;
  onBoardMutated?: () => void;
  onNotify: (type: "success" | "error", msg: string) => void;
}

function formatDateShort(dateInput: Date | string): string {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function ApplicationsBoard({
  initialBoard,
  canReadAll,
  canManage,
  canReviewAssigned,
  interviewerOptions,
  onSelectApplication,
  onBoardMutated,
  onNotify,
}: ApplicationsBoardProps) {
  const canOperateBoard = canManage || canReviewAssigned;
  const [board, setBoard] = useState<ApplicationsBoardData>(initialBoard);
  const [prevInitialBoard, setPrevInitialBoard] = useState(initialBoard);

  const [viewMode, setViewMode] = useState<"kanban" | "list">("kanban");
  const [jobFilter, setJobFilter] = useState("ALL");
  const [reviewerFilter, setReviewerFilter] = useState("ALL");
  const [mobileStage, setMobileStage] = useState<string>("APPLIED");
  const [listStageFilter, setListStageFilter] = useState("ALL");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkReviewerId, setBulkReviewerId] = useState<string>("");
  const requestSeqRef = useRef(0);
  const hasMountedRef = useRef(false);

  const hasActiveBoardFilter =
    jobFilter !== "ALL" ||
    reviewerFilter !== "ALL" ||
    unreadOnly ||
    includeArchived ||
    debouncedQuery.trim() !== "";

  if (initialBoard !== prevInitialBoard) {
    setPrevInitialBoard(initialBoard);
    if (!hasActiveBoardFilter) {
      setBoard(initialBoard);
    }
  }

  // Modal alasan "Tidak Lanjut" (satuan maupun massal)
  const [rejectPrompt, setRejectPrompt] = useState<{
    mode: "single" | "bulk";
    applicationIds: string[];
    title: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState<string>(DEFAULT_REJECTION_REASONS[0]);
  const [bulkTargetStage, setBulkTargetStage] = useState("SCREENING");

  const [isPending, startTransition] = useTransition();

  const reloadBoard = useCallback(
    (
      overrides?: {
        jobOpeningId?: string;
        stage?: string;
        assignedReviewerId?: string;
        unreadOnly?: boolean;
        includeArchived?: boolean;
        q?: string;
        page?: number;
        append?: boolean;
      },
    ) => {
      const targetPage = overrides?.page ?? 1;
      const shouldAppend = Boolean(overrides?.append && targetPage > 1);
      const nextFilter = {
        jobOpeningId: overrides?.jobOpeningId ?? jobFilter,
        stage: overrides?.stage ?? "ALL",
        assignedReviewerId: overrides?.assignedReviewerId ?? reviewerFilter,
        unreadOnly: overrides?.unreadOnly ?? unreadOnly,
        includeArchived: overrides?.includeArchived ?? includeArchived,
        q: overrides?.q ?? debouncedQuery,
        page: targetPage,
        pageSize: 60,
      };
      const reqSeq = ++requestSeqRef.current;

      startTransition(async () => {
        const res = await fetchApplicationsBoardAction(nextFilter);
        if (reqSeq !== requestSeqRef.current) return;
        if (res.ok) {
          setPage(targetPage);
          if (shouldAppend) {
            setBoard((prev) => {
              const seen = new Set(prev.items.map((item) => item.id));
              const merged = [...prev.items];
              for (const item of res.data.items) {
                if (!seen.has(item.id)) merged.push(item);
              }
              return { ...res.data, items: merged };
            });
          } else {
            setBoard(res.data);
          }
        } else {
          onNotify("error", res.error);
        }
      });
    },
    [jobFilter, reviewerFilter, unreadOnly, includeArchived, debouncedQuery, onNotify],
  );

  // Debounce pencarian teks 350ms agar tidak memicu race condition per ketukan
  useEffect(() => {
    if (searchQuery === debouncedQuery) return;
    const timer = setTimeout(() => {
      setDebouncedQuery(searchQuery);
      reloadBoard({ q: searchQuery, page: 1 });
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, debouncedQuery, reloadBoard]);

  // Saat router.refresh() memperbarui initialBoard sementara filter kustom aktif, muat ulang sesuai filter
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    if (hasActiveBoardFilter) {
      reloadBoard({ page: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBoard]);

  useEffect(() => {
    if (!rejectPrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRejectPrompt(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [rejectPrompt]);

  const handleSingleStageMove = (app: ApplicationBoardItem, nextStage: string) => {
    if (nextStage === "REJECTED") {
      setRejectReason(DEFAULT_REJECTION_REASONS[0]);
      setRejectPrompt({
        mode: "single",
        applicationIds: [app.id],
        title: app.candidateName,
      });
      return;
    }

    startTransition(async () => {
      const res = await changeApplicationStageAction({
        applicationId: app.id,
        stage: nextStage as "APPLIED",
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onNotify(
        "success",
        `${app.candidateName} dipindahkan ke tahap ${APPLICATION_STAGE_LABELS[nextStage] || nextStage}.`,
      );
      reloadBoard({ page: 1 });
      onBoardMutated?.();
    });
  };

  const handleBulkAssignReviewer = () => {
    if (selectedIds.length === 0) return;
    startTransition(async () => {
      const res = await bulkAssignApplicationReviewerAction({
        applicationIds: selectedIds,
        reviewerId: bulkReviewerId || null,
        moveToScreeningIfApplied: true,
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      setSelectedIds([]);
      onNotify(
        "success",
        res.data.assignedReviewerName
          ? `${res.data.updatedCount} lamaran ditugaskan ke ${res.data.assignedReviewerName}.`
          : `Penugasan atasan untuk ${res.data.updatedCount} lamaran dilepas.`,
      );
      reloadBoard({ page: 1 });
      onBoardMutated?.();
    });
  };

  const handleBulkMove = () => {
    if (selectedIds.length === 0) return;
    if (bulkTargetStage === "REJECTED") {
      setRejectReason(DEFAULT_REJECTION_REASONS[0]);
      setRejectPrompt({
        mode: "bulk",
        applicationIds: selectedIds,
        title: `${selectedIds.length} pelamar terpilih`,
      });
      return;
    }

    startTransition(async () => {
      const res = await bulkChangeApplicationStageAction({
        applicationIds: selectedIds,
        stage: bulkTargetStage as "APPLIED",
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      setSelectedIds([]);
      onNotify(
        "success",
        `${res.data.updatedCount} lamaran dipindahkan ke ${APPLICATION_STAGE_LABELS[bulkTargetStage] || bulkTargetStage}.`,
      );
      reloadBoard({ page: 1 });
      onBoardMutated?.();
    });
  };

  const handleConfirmReject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectPrompt) return;
    const cleanReason = rejectReason.trim();
    if (cleanReason.length < 3) {
      onNotify("error", "Tuliskan alasan minimal 3 karakter.");
      return;
    }

    startTransition(async () => {
      const res =
        rejectPrompt.mode === "single"
          ? await changeApplicationStageAction({
              applicationId: rejectPrompt.applicationIds[0]!,
              stage: "REJECTED",
              outcomeReason: cleanReason,
            })
          : await bulkChangeApplicationStageAction({
              applicationIds: rejectPrompt.applicationIds,
              stage: "REJECTED",
              outcomeReason: cleanReason,
            });

      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }

      setRejectPrompt(null);
      setSelectedIds([]);
      onNotify("success", "Status lamaran diperbarui ke Tidak Lanjut. Profil tetap ada di Arsip CV.");
      reloadBoard({ page: 1 });
      onBoardMutated?.();
    });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const visibleListItems =
    listStageFilter === "ALL"
      ? board.items
      : board.items.filter((item) => item.stage === listStageFilter);

  const toggleSelectAllVisible = () => {
    const visibleIds = visibleListItems.map((i) => i.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds(Array.from(new Set([...selectedIds, ...visibleIds])));
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter & View Switcher Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row flex-1 gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={RECRUITMENT_COPY.applicants.searchPlaceholder}
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
            />
          </div>

          <select
            value={jobFilter}
            onChange={(e) => {
              const val = e.target.value;
              setJobFilter(val);
              reloadBoard({ jobOpeningId: val });
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium text-slate-700"
          >
            <option value="ALL">{RECRUITMENT_COPY.applicants.allJobs}</option>
            {board.jobOptions.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
                {j.status === "ARCHIVED" ? " (Diarsipkan)" : ""}
              </option>
            ))}
          </select>

          {canReadAll && (
            <select
              aria-label="Filter atasan peninjau"
              value={reviewerFilter}
              onChange={(e) => {
                const val = e.target.value;
                setReviewerFilter(val);
                reloadBoard({ assignedReviewerId: val, page: 1 });
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium text-slate-700"
            >
              <option value="ALL">Semua Penugasan Atasan</option>
              <option value="UNASSIGNED">Belum Ditugaskan</option>
              {interviewerOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  Atasan: {opt.fullName}
                </option>
              ))}
            </select>
          )}

          <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => {
                const val = e.target.checked;
                setUnreadOnly(val);
                reloadBoard({ unreadOnly: val });
              }}
              className="rounded border-slate-300 text-[#102E50]"
            />
            <span>{RECRUITMENT_COPY.applicants.unreadOnly}</span>
          </label>

          <label
            title="Sembunyikan secara default lamaran dari lowongan yang sudah diarsipkan"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer shrink-0"
          >
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => {
                const val = e.target.checked;
                setIncludeArchived(val);
                const selectedJob = board.jobOptions.find((j) => j.id === jobFilter);
                if (!val && selectedJob?.status === "ARCHIVED") {
                  setJobFilter("ALL");
                  reloadBoard({ includeArchived: false, jobOpeningId: "ALL", page: 1 });
                } else {
                  reloadBoard({ includeArchived: val, page: 1 });
                }
              }}
              className="rounded border-slate-300 text-[#102E50]"
            />
            <span>{RECRUITMENT_COPY.applicants.includeArchived}</span>
          </label>
        </div>

        {/* Desktop View Toggle */}
        <div className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setViewMode("kanban")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              viewMode === "kanban" ? "bg-white text-[#102E50] shadow-xs" : "text-slate-600"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{RECRUITMENT_COPY.applicants.viewKanban}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              viewMode === "list" ? "bg-white text-[#102E50] shadow-xs" : "text-slate-600"
            }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>{RECRUITMENT_COPY.applicants.viewList}</span>
          </button>
        </div>
      </div>

      {/* Bulk Action Bar (List mode) */}
      {canOperateBoard && selectedIds.length > 0 && (
        <div className="rounded-2xl border border-[#102E50]/20 bg-[#102E50]/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#102E50]">
            <CheckCircle2 className="w-4 h-4" />
            <span>{selectedIds.length} lamaran dipilih</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManage && (
              <>
                <select
                  aria-label="Pilih atasan peninjau massal"
                  value={bulkReviewerId}
                  onChange={(e) => setBulkReviewerId(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                >
                  <option value="">Lepas Penugasan Atasan</option>
                  {interviewerOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      Tugaskan: {opt.fullName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleBulkAssignReviewer}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[#102E50] bg-white text-[#102E50] text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Tugaskan Atasan
                </button>
              </>
            )}
            <select
              value={bulkTargetStage}
              onChange={(e) => setBulkTargetStage(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
            >
              {APPLICATION_BOARD_STAGES.map((st) => (
                <option key={st} value={st}>
                  Pindah ke: {APPLICATION_STAGE_LABELS[st] || st}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={isPending}
              onClick={handleBulkMove}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] cursor-pointer"
            >
              Terapkan Massal
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Batal
            </button>
          </div>
        </div>
      )}

      {/* Modal Alasan Tidak Lanjut */}
      {rejectPrompt && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setRejectPrompt(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmReject}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-[#A8281C]">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-bold text-[#102E50] font-heading">
                  {RECRUITMENT_COPY.applicants.rejectModalTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRejectPrompt(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Target: <strong>{rejectPrompt.title}</strong>.{" "}
              {RECRUITMENT_COPY.applicants.rejectModalBody}
            </p>

            <div className="space-y-2">
              <p className="text-[11px] font-semibold text-slate-600">Pilih cepat:</p>
              <div className="flex flex-wrap gap-1.5">
                {DEFAULT_REJECTION_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRejectReason(r)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                      rejectReason === r
                        ? "bg-rose-50 border-[#A8281C] text-[#A8281C] font-semibold"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alasan Internal *
              </label>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder={RECRUITMENT_COPY.applicants.rejectReasonPlaceholder}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectPrompt(null)}
                className="min-h-[40px] px-4 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="min-h-[40px] px-4 py-1.5 rounded-xl bg-[#A8281C] text-white text-xs font-semibold cursor-pointer"
              >
                {isPending ? "Menyimpan..." : "Simpan ke Tidak Lanjut"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DESKTOP KANBAN VIEW */}
      {viewMode === "kanban" && (
        <div className="hidden md:flex md:gap-3 md:overflow-x-auto md:pb-2 xl:grid xl:grid-cols-6 xl:overflow-visible items-start">
          {APPLICATION_BOARD_STAGES.map((stage) => {
            const stageApps = board.items.filter((i) => i.stage === stage);
            const count = board.countsByStage[stage] ?? stageApps.length;
            return (
              <div
                key={stage}
                className="bg-slate-100/70 rounded-2xl border border-slate-200/80 p-3 flex flex-col gap-2.5 min-h-[340px] md:w-[270px] md:shrink-0 xl:w-auto xl:shrink"
              >
                <div className="flex items-center justify-between gap-1 px-1">
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${
                      APPLICATION_STAGE_BADGE_MAP[stage] || ""
                    }`}
                  >
                    {APPLICATION_STAGE_LABELS[stage] || stage}
                  </span>
                  <span className="text-xs font-bold text-slate-500">{count}</span>
                </div>

                {stageApps.length === 0 ? (
                  <div className="flex-1 flex items-center justify-center text-[11px] text-slate-400 italic py-8 text-center">
                    Kosong
                  </div>
                ) : (
                  <div className="space-y-2">
                    {stageApps.map((app) => (
                      <div
                        key={app.id}
                        className="bg-white rounded-xl border border-slate-200/90 p-3 shadow-2xs hover:border-[#102E50]/40 transition-colors space-y-2"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectApplication(app.id)}
                          className="w-full text-left cursor-pointer space-y-1"
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <p className="text-xs font-bold text-[#102E50] leading-snug line-clamp-2">
                              {app.candidateName}
                            </p>
                            {!app.readAt && (
                              <span
                                title="Belum dibaca"
                                className="w-2 h-2 rounded-full bg-amber-500 shrink-0 mt-1"
                              />
                            )}
                          </div>
                          <p className="text-[11px] font-medium text-slate-600 truncate flex items-center gap-1">
                            <span className="truncate">{app.jobTitle}</span>
                            {app.jobStatus === "ARCHIVED" && (
                              <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-500 text-[9px] font-semibold shrink-0">
                                Arsip
                              </span>
                            )}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {app.highestEducation
                              ? getEducationLevelLabel(app.highestEducation)
                              : "Pendidikan -"}{" "}
                            {app.yearsOfExperience !== null ? `• ${app.yearsOfExperience} thn` : ""}
                          </p>
                        </button>

                        <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                          <span className="inline-flex items-center gap-1">
                            <FileText className="w-3 h-3" />
                            {app.documentsCount}
                          </span>
                          {app.interviewsCount > 0 && (
                            <span className="inline-flex items-center gap-1 text-purple-700 font-semibold">
                              <Calendar className="w-3 h-3" />
                              {app.interviewsCount}
                            </span>
                          )}
                          {app.linkedEmployeeId && (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700 font-semibold">
                              <UserCheck className="w-3 h-3" />
                              Pegawai
                            </span>
                          )}
                          <span className="ml-auto">{formatDateShort(app.submittedAt)}</span>
                        </div>

                        {app.assignedReviewerName && (
                          <div className="text-[10.5px] font-medium text-[#102E50] bg-slate-100 rounded-md px-2 py-1 truncate">
                            Atasan: {app.assignedReviewerName}
                          </div>
                        )}

                        {canOperateBoard && (
                          <select
                            aria-label={`Ubah tahap ${app.candidateName}`}
                            value={app.stage}
                            onChange={(e) => handleSingleStageMove(app, e.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700"
                          >
                            {APPLICATION_BOARD_STAGES.map((st) => (
                              <option key={st} value={st}>
                                {APPLICATION_STAGE_LABELS[st] || st}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* DESKTOP LIST VIEW */}
      {viewMode === "list" && (
        <div className="hidden md:block space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {["ALL", ...APPLICATION_BOARD_STAGES].map((st) => {
              const active = listStageFilter === st;
              const label = st === "ALL" ? "Semua Tahap" : APPLICATION_STAGE_LABELS[st] || st;
              const count =
                st === "ALL" ? board.totalCount : (board.countsByStage[st] ?? 0);
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setListStageFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    active
                      ? "bg-[#102E50] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>

          {visibleListItems.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center">
              <p className="text-sm font-bold text-[#102E50] font-heading">
                {RECRUITMENT_COPY.applicants.emptyTitle}
              </p>
              <p className="text-xs text-slate-500 mt-1">{RECRUITMENT_COPY.applicants.emptyBody}</p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {canOperateBoard && (
                        <th className="py-3 px-4 w-10">
                          <input
                            type="checkbox"
                            checked={
                              visibleListItems.length > 0 &&
                              visibleListItems.every((i) => selectedIds.includes(i.id))
                            }
                            onChange={toggleSelectAllVisible}
                            aria-label="Pilih semua baris"
                            className="w-4 h-4 rounded border-slate-300 text-[#102E50] accent-[#102E50] cursor-pointer"
                          />
                        </th>
                      )}
                      <th className="py-3 px-4">Pelamar</th>
                      <th className="py-3 px-4">Lowongan</th>
                      <th className="py-3 px-4">Tahap</th>
                      <th className="py-3 px-4">Berkas & Wawancara</th>
                      <th className="py-3 px-4">Masuk</th>
                      <th className="py-3 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {visibleListItems.map((app) => (
                      <tr key={app.id} className="hover:bg-slate-50/60">
                        {canOperateBoard && (
                          <td className="py-3 px-4">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(app.id)}
                              onChange={() => toggleSelect(app.id)}
                              aria-label={`Pilih ${app.candidateName}`}
                              className="w-4 h-4 rounded border-slate-300 text-[#102E50] accent-[#102E50] cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => onSelectApplication(app.id)}
                            className="text-left cursor-pointer group"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-[#102E50] group-hover:underline">
                                {app.candidateName}
                              </span>
                              {!app.readAt && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                                  Baru
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500">{app.candidateEmail}</p>
                          </button>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-700">
                          <span>{app.jobTitle}</span>
                          {app.jobStatus === "ARCHIVED" && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">
                              Arsip
                            </span>
                          )}
                          {app.assignedReviewerName && (
                            <p className="text-[10.5px] text-slate-500 mt-0.5">
                              Atasan: <span className="font-semibold text-[#102E50]">{app.assignedReviewerName}</span>
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${
                              APPLICATION_STAGE_BADGE_MAP[app.stage] || ""
                            }`}
                          >
                            {APPLICATION_STAGE_LABELS[app.stage] || app.stage}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {app.documentsCount} berkas • {app.interviewsCount} wawancara
                        </td>
                        <td className="py-3 px-4 text-slate-500">
                          {formatDateShort(app.submittedAt)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onSelectApplication(app.id)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#102E50] hover:bg-slate-100 cursor-pointer transition-colors"
                          >
                            Tinjau
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MOBILE SEGMENTED STAGE + CARDS */}
      <div className="md:hidden space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {APPLICATION_BOARD_STAGES.map((st) => {
            const active = mobileStage === st;
            const count = board.countsByStage[st] ?? 0;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setMobileStage(st)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${
                  active ? "bg-[#102E50] text-white" : "bg-white border border-slate-200 text-slate-600"
                }`}
              >
                {APPLICATION_STAGE_LABELS[st] || st} ({count})
              </button>
            );
          })}
        </div>

        {board.items.filter((i) => i.stage === mobileStage).length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
            Belum ada pelamar di tahap {APPLICATION_STAGE_LABELS[mobileStage] || mobileStage}.
          </div>
        ) : (
          <div className="space-y-2.5">
            {board.items
              .filter((i) => i.stage === mobileStage)
              .map((app) => (
                <div
                  key={app.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#102E50]">{app.candidateName}</p>
                      <p className="text-xs text-slate-600 flex items-center gap-1.5">
                        <span>{app.jobTitle}</span>
                        {app.jobStatus === "ARCHIVED" && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-semibold">
                            Arsip
                          </span>
                        )}
                      </p>
                    </div>
                    {!app.readAt && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                        Baru
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{app.documentsCount} berkas</span>
                    <span>{formatDateShort(app.submittedAt)}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectApplication(app.id)}
                      className="min-h-[44px] rounded-xl bg-[#102E50] text-white text-xs font-semibold"
                    >
                      Buka Detail
                    </button>
                    {canOperateBoard && (
                      <select
                        value={app.stage}
                        onChange={(e) => handleSingleStageMove(app, e.target.value)}
                        className="min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700"
                      >
                        {APPLICATION_BOARD_STAGES.map((st) => (
                          <option key={st} value={st}>
                            {APPLICATION_STAGE_LABELS[st] || st}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Pagination Footer */}
      {board.totalCount > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 pt-1">
          <span>
            Menampilkan <strong className="text-[#102E50]">{board.items.length}</strong> dari{" "}
            <strong className="text-[#102E50]">{board.totalCount}</strong> lamaran
          </span>
          {board.items.length < board.totalCount && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => reloadBoard({ page: page + 1, append: true })}
              className="min-h-[40px] px-4 py-1.5 rounded-xl border border-slate-200 bg-white font-semibold text-[#102E50] hover:bg-slate-50 cursor-pointer"
            >
              {isPending ? "Memuat..." : "Muat Lebih Banyak"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
