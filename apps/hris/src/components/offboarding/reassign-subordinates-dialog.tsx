"use client";

import React, { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  Info,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  getSubordinateReassignmentDataAction,
  reassignSubordinatesAction,
} from "@/server/actions/offboarding.actions";
import type {
  ReassignManagerCandidate,
  ReassignSubordinateItem,
  SubordinateReassignmentData,
} from "@/server/queries/offboarding.queries";
import { computeBlockedManagerIds } from "@/server/services/offboarding/reporting-hierarchy";

export interface ReassignSubordinatesDialogProps {
  open: boolean;
  caseId: string;
  oldManagerName: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

type DialogStep = "select" | "confirm";

function employeeStatusBadge(status: string): string | null {
  if (status === "ON_LEAVE") return "Sedang Cuti";
  if (status === "PROBATION") return "Masa Percobaan";
  return null;
}

function isPointerOutsideDialog(e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) {
  const rect = dialog.getBoundingClientRect();
  return (
    e.clientX < rect.left ||
    e.clientX > rect.right ||
    e.clientY < rect.top ||
    e.clientY > rect.bottom
  );
}

export function ReassignSubordinatesDialog({
  open,
  caseId,
  oldManagerName,
  onClose,
  onSuccess,
}: ReassignSubordinatesDialogProps) {
  const dialogId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pressedOutsideRef = useRef(false);

  const [data, setData] = useState<SubordinateReassignmentData | null>(null);
  const [fetchState, setFetchState] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);

  const [step, setStep] = useState<DialogStep>("select");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedManagerId, setSelectedManagerId] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectionNotice, setSelectionNotice] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [isPending, startTransition] = useTransition();

  const resetDialogState = () => {
    setData(null);
    setFetchState("loading");
    setLoadError(null);
    setStep("select");
    setSelectedIds([]);
    setSelectedManagerId("");
    setSearchTerm("");
    setSelectionNotice(null);
    setSubmitError(null);
  };

  // Sinkronkan native <dialog> top-layer modal dan muat data secara asinkron saat dibuka
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!open) {
      if (dialog.open) {
        dialog.close();
      }
      return;
    }

    if (!dialog.open) {
      dialog.showModal();
    }

    let cancelled = false;
    getSubordinateReassignmentDataAction(caseId)
      .then((res) => {
        if (cancelled) return;
        if (!res.success) {
          setData(null);
          setLoadError(res.message || "Gagal memuat data bawahan dan kandidat atasan.");
          setFetchState("error");
          return;
        }
        setData(res.data);
        setSelectedIds(res.data.subordinates.map((s) => s.id));
        setSelectedManagerId("");
        setSearchTerm("");
        setSelectionNotice(null);
        setSubmitError(null);
        setStep("select");
        setLoadError(null);
        setFetchState("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setData(null);
        setLoadError("Koneksi terputus saat memuat data pengalihan bawahan.");
        setFetchState("error");
      });

    return () => {
      cancelled = true;
    };
  }, [open, caseId, reloadSeq]);

  const isLoading = fetchState === "loading";

  const handleRetryLoad = () => {
    setFetchState("loading");
    setLoadError(null);
    setReloadSeq((n) => n + 1);
  };

  // Hitung himpunan kandidat terblokir secara dinamis (anti rantai berputar)
  const blockedManagerIds = useMemo(() => {
    if (!data) return new Set<string>();
    return computeBlockedManagerIds({
      oldManagerId: data.oldManager.id,
      selectedSubordinateIds: selectedIds,
      hierarchy: data.hierarchy,
    });
  }, [data, selectedIds]);

  // Kandidat yang lolos filter anti-siklus
  const eligibleCandidates = useMemo(() => {
    if (!data) return [];
    return data.candidates.filter((c) => !blockedManagerIds.has(c.id));
  }, [data, blockedManagerIds]);

  const effectiveSelectedManagerId =
    selectedManagerId && !blockedManagerIds.has(selectedManagerId) ? selectedManagerId : "";

  // Saring berdasarkan pencarian teks
  const filteredCandidates = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return eligibleCandidates;
    return eligibleCandidates.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.employeeNo.toLowerCase().includes(q) ||
        (c.departmentName ?? "").toLowerCase().includes(q) ||
        (c.positionTitle ?? "").toLowerCase().includes(q),
    );
  }, [eligibleCandidates, searchTerm]);

  const readyCandidates = useMemo(
    () => filteredCandidates.filter((c) => c.hasManagerAccess),
    [filteredCandidates],
  );
  const needsRoleCandidates = useMemo(
    () => filteredCandidates.filter((c) => !c.hasManagerAccess),
    [filteredCandidates],
  );

  const selectedManager: ReassignManagerCandidate | null = useMemo(
    () => eligibleCandidates.find((c) => c.id === effectiveSelectedManagerId) ?? null,
    [eligibleCandidates, effectiveSelectedManagerId],
  );

  const selectedSubordinates: ReassignSubordinateItem[] = useMemo(() => {
    if (!data) return [];
    const selectedSet = new Set(selectedIds);
    return data.subordinates.filter((s) => selectedSet.has(s.id));
  }, [data, selectedIds]);

  const impactSummary = useMemo(() => {
    return selectedSubordinates.reduce(
      (acc, sub) => ({
        pendingLeaves: acc.pendingLeaves + sub.pendingLeavesCount,
        openPerformance: acc.openPerformance + sub.openPerformanceReviewsCount,
        keptManagerReviews: acc.keptManagerReviews + sub.keptManagerReviewsCount,
        pendingTimesheets: acc.pendingTimesheets + sub.pendingTimesheetsCount,
        activeOffboarding: acc.activeOffboarding + (sub.hasActiveOffboarding ? 1 : 0),
      }),
      {
        pendingLeaves: 0,
        openPerformance: 0,
        keptManagerReviews: 0,
        pendingTimesheets: 0,
        activeOffboarding: 0,
      },
    );
  }, [selectedSubordinates]);

  const allSelected = Boolean(data && data.subordinates.length > 0 && selectedIds.length === data.subordinates.length);
  const effectiveOldManagerName = data?.oldManager.fullName ?? oldManagerName;

  const applyNextSelectedIds = (nextIds: string[]) => {
    setSubmitError(null);
    setSelectedIds(nextIds);
    if (data && selectedManagerId) {
      const nextBlocked = computeBlockedManagerIds({
        oldManagerId: data.oldManager.id,
        selectedSubordinateIds: nextIds,
        hierarchy: data.hierarchy,
      });
      if (nextBlocked.has(selectedManagerId)) {
        setSelectedManagerId("");
        setSelectionNotice(
          "Pilihan atasan baru dikosongkan karena pegawai tersebut kini termasuk dalam daftar bawahan atau rantai di bawahnya.",
        );
        return;
      }
    }
    setSelectionNotice(null);
  };

  const toggleSubordinate = (id: string) => {
    const nextIds = selectedIds.includes(id)
      ? selectedIds.filter((item) => item !== id)
      : [...selectedIds, id];
    applyNextSelectedIds(nextIds);
  };

  const handleToggleAll = () => {
    if (!data) return;
    applyNextSelectedIds(allSelected ? [] : data.subordinates.map((s) => s.id));
  };

  const handleRequestClose = () => {
    if (isPending) return;
    resetDialogState();
    onClose();
  };

  const handleConfirmSubmit = () => {
    if (isPending || !selectedManager || selectedIds.length === 0) return;
    setSubmitError(null);

    startTransition(async () => {
      const res = await reassignSubordinatesAction({
        caseId,
        subordinateIds: selectedIds,
        newManagerId: selectedManager.id,
      });

      if (!res.success) {
        setSubmitError(res.message || "Gagal mengalihkan bawahan ke atasan baru.");
        return;
      }

      onSuccess(res.message);
      resetDialogState();
      onClose();
    });
  };

  const renderCandidateRow = (candidate: ReassignManagerCandidate) => {
    const isChecked = effectiveSelectedManagerId === candidate.id;
    const subtitleParts = [candidate.employeeNo, candidate.positionTitle, candidate.departmentName].filter(
      Boolean,
    );

    return (
      <label
        key={candidate.id}
        className={`flex min-h-[52px] items-start gap-3 rounded-xl border px-3 py-2.5 cursor-pointer transition-colors motion-reduce:transition-none ${
          isChecked
            ? "border-[#102E50] bg-[#f0f5ff] ring-1 ring-[#102E50]/20"
            : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/80"
        }`}
      >
        <input
          type="radio"
          name={`${dialogId}-new-manager`}
          value={candidate.id}
          checked={isChecked}
          onChange={() => {
            setSelectedManagerId(candidate.id);
            setSelectionNotice(null);
            setSubmitError(null);
          }}
          className="mt-1 h-4 w-4 shrink-0 accent-[#102E50]"
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-slate-900 break-words">
              {candidate.fullName}
            </span>
            {candidate.hasManagerAccess ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Siap menyetujui</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{candidate.hasActiveAccount ? "Perlu peran Manajer" : "Belum punya akun"}</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 break-words">{subtitleParts.join(" · ")}</p>
        </div>
        {isChecked && (
          <Check className="h-4 w-4 shrink-0 mt-1 text-[#102E50]" aria-hidden="true" />
        )}
      </label>
    );
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${dialogId}-title`}
      onCancel={(e) => {
        if (isPending) {
          e.preventDefault();
        }
      }}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = "";
        }
        resetDialogState();
        if (open) onClose();
      }}
      onPointerDown={(e) => {
        const dialog = dialogRef.current;
        if (!dialog || isPending) {
          pressedOutsideRef.current = false;
          return;
        }
        pressedOutsideRef.current = isPointerOutsideDialog(e, dialog);
      }}
      onPointerUp={(e) => {
        const dialog = dialogRef.current;
        if (!dialog || isPending) return;
        if (pressedOutsideRef.current && isPointerOutsideDialog(e, dialog)) {
          handleRequestClose();
        }
        pressedOutsideRef.current = false;
      }}
      className="m-auto w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] max-w-2xl max-h-[90dvh] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl overscroll-contain open:flex open:flex-col backdrop:bg-slate-950/60 backdrop:backdrop-blur-xs backdrop:overflow-hidden backdrop:overscroll-contain"
    >
      {/* Header Modal Sticky */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 bg-[#f8faff] px-5 py-4 sm:px-6 shrink-0">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-[#102E50] shrink-0" aria-hidden="true" />
            <h1
              id={`${dialogId}-title`}
              className="font-heading text-lg sm:text-xl font-bold text-[#102E50] leading-snug"
            >
              {step === "select" ? "Alihkan Semua Bawahan" : "Konfirmasi Pengalihan Bawahan"}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-600">
            {step === "select"
              ? `Pindahkan bawahan aktif dari ${effectiveOldManagerName} ke satu atasan pengganti sekaligus.`
              : "Periksa kembali daftar pegawai dan dampak pengalihan sebelum disimpan."}
          </p>
        </div>
        <button
          type="button"
          disabled={isPending}
          onClick={handleRequestClose}
          aria-label="Tutup dialog pengalihan bawahan"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 hover:text-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Body Scrollable */}
      <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 space-y-5">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-12 text-center space-y-3">
            <Loader2 className="h-7 w-7 animate-spin text-[#102E50]" aria-hidden="true" />
            <p className="text-sm font-medium text-slate-600">
              Memuat daftar bawahan dan kandidat atasan pengganti...
            </p>
          </div>
        ) : loadError ? (
          <div className="rounded-2xl border border-red-200 bg-red-50/80 p-5 text-center space-y-3">
            <AlertCircle className="h-7 w-7 mx-auto text-[#A8281C]" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#A8281C]">Gagal memuat data pengalihan</p>
              <p className="text-xs sm:text-sm text-red-900/90">{loadError}</p>
            </div>
            <button
              type="button"
              onClick={handleRetryLoad}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#193d68] cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Coba lagi</span>
            </button>
          </div>
        ) : !data || data.subordinates.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-6 text-center space-y-2.5">
            <CheckCircle2 className="h-8 w-8 mx-auto text-emerald-700" aria-hidden="true" />
            <p className="text-sm font-bold text-emerald-950">
              Tidak ada bawahan aktif tersisa
            </p>
            <p className="text-xs sm:text-sm text-emerald-900/80">
              Seluruh bawahan langsung dari {effectiveOldManagerName} sudah memiliki atasan lain.
            </p>
          </div>
        ) : step === "select" ? (
          <>
            {selectionNotice && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-950"
              >
                <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-700" aria-hidden="true" />
                <p>{selectionNotice}</p>
              </div>
            )}

            {/* Bagian 1: Daftar Bawahan (semua tercentang default) */}
            <section aria-labelledby={`${dialogId}-subs-heading`} className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#102E50]" aria-hidden="true" />
                  <h2
                    id={`${dialogId}-subs-heading`}
                    className="text-sm font-bold text-[#102E50]"
                  >
                    1. Daftar Bawahan Aktif
                  </h2>
                  <span className="rounded-full bg-[#dee9fc] px-2.5 py-0.5 text-xs font-semibold text-[#102E50]">
                    {selectedIds.length} dari {data.subordinates.length} dipilih
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleToggleAll}
                  className="inline-flex min-h-[36px] items-center rounded-lg px-2.5 text-xs font-semibold text-[#102E50] hover:bg-[#f0f5ff] cursor-pointer"
                >
                  {allSelected ? "Kosongkan pilihan" : "Pilih semua"}
                </button>
              </div>

              <div className="max-h-52 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white">
                {data.subordinates.map((sub) => {
                  const checked = selectedIds.includes(sub.id);
                  const statusLabel = employeeStatusBadge(sub.status);
                  const chips: string[] = [];
                  if (sub.pendingLeavesCount > 0) chips.push(`${sub.pendingLeavesCount} cuti`);
                  if (sub.openPerformanceReviewsCount > 0)
                    chips.push(`${sub.openPerformanceReviewsCount} kinerja`);
                  if (sub.pendingTimesheetsCount > 0)
                    chips.push(`${sub.pendingTimesheetsCount} timesheet`);
                  if (sub.hasActiveOffboarding) chips.push("sedang offboarding");

                  return (
                    <label
                      key={sub.id}
                      className={`flex min-h-[48px] items-start gap-3 px-3.5 py-2.5 cursor-pointer transition-colors ${
                        checked ? "bg-[#f8faff]" : "bg-white hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSubordinate(sub.id)}
                        className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 accent-[#102E50]"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-900 break-words">
                            {sub.fullName}
                          </span>
                          <span className="text-xs text-slate-500">({sub.employeeNo})</span>
                          {statusLabel && (
                            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                              {statusLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 break-words">
                          {[sub.positionTitle, sub.departmentName].filter(Boolean).join(" · ") ||
                            "Belum memiliki penempatan"}
                        </p>
                        {chips.length > 0 && (
                          <p className="text-[11px] font-medium text-[#102E50]/80 pt-0.5">
                            Tanggungan aktif: {chips.join(" · ")}
                          </p>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>

              <p className="flex items-start gap-1.5 text-xs text-slate-500 leading-relaxed">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-400" aria-hidden="true" />
                <span>
                  Ingin mengangkat salah satu bawahan di atas sebagai atasan pengganti? Lepas
                  centang pada namanya agar ia tersedia pada pilihan Atasan Baru.
                </span>
              </p>
            </section>

            {/* Bagian 2: Combobox Searchable Atasan Baru */}
            <section aria-labelledby={`${dialogId}-mgr-heading`} className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={`${dialogId}-mgr-heading`} className="text-sm font-bold text-[#102E50]">
                  2. Pilih Atasan Baru <span className="text-[#A8281C]" aria-hidden="true">*</span>
                </h2>
                {selectedManager && (
                  <span className="text-xs font-semibold text-emerald-800">
                    Terpilih: {selectedManager.fullName}
                  </span>
                )}
              </div>

              <div className="relative">
                <label htmlFor={`${dialogId}-search`} className="sr-only">
                  Cari atasan baru berdasarkan nama, NIP, divisi, atau jabatan
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id={`${dialogId}-search`}
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari nama, NIP, jabatan, atau divisi atasan baru..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#102E50] focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                />
              </div>

              <div
                role="radiogroup"
                aria-labelledby={`${dialogId}-mgr-heading`}
                className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 space-y-3"
              >
                {filteredCandidates.length === 0 ? (
                  <p className="py-6 text-center text-xs sm:text-sm text-slate-500">
                    {eligibleCandidates.length === 0
                      ? "Tidak ada kandidat pegawai aktif yang memenuhi syarat untuk pilihan bawahan saat ini."
                      : "Tidak ditemukan pegawai yang cocok dengan kata kunci pencarian Anda."}
                  </p>
                ) : (
                  <>
                    {readyCandidates.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                          Siap Menyetujui — Sudah Punya Akses Atasan ({readyCandidates.length})
                        </p>
                        <div className="space-y-1.5">{readyCandidates.map(renderCandidateRow)}</div>
                      </div>
                    )}

                    {needsRoleCandidates.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-amber-900">
                          Perlu Aktivasi Akses Atasan ({needsRoleCandidates.length})
                        </p>
                        <div className="space-y-1.5">
                          {needsRoleCandidates.map(renderCandidateRow)}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Helper banner bila memilih kandidat non-manajer */}
              {selectedManager && !selectedManager.hasManagerAccess && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-950 leading-relaxed"
                >
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 mt-0.5 text-amber-700"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="font-semibold">
                      {selectedManager.fullName} belum memiliki peran Manajer
                    </p>
                    <p>
                      Pengalihan struktur bawahan tetap dapat disimpan sekarang. Sistem akan{" "}
                      <strong>otomatis mengirim pengingat ke Admin IT</strong> untuk mengaktifkan
                      peran Manajer agar persetujuan cuti, timesheet, dan kinerja dapat diproses.
                      {impactSummary.pendingTimesheets > 0 && !selectedManager.canReviewTimesheet && (
                        <>
                          {" "}
                          Peninjauan {impactSummary.pendingTimesheets} timesheet tertunda belum
                          dialihkan hingga izin penilai aktif.
                        </>
                      )}
                    </p>
                  </div>
                </div>
              )}
            </section>
          </>
        ) : (
          /* Langkah 2: Layar Konfirmasi */
          <div className="space-y-4">
            {submitError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs sm:text-sm text-[#A8281C]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{submitError}</p>
              </div>
            )}

            <div className="rounded-2xl border border-[#102E50]/20 bg-[#f0f5ff] p-4 space-y-1.5">
              <p className="text-sm sm:text-base font-bold text-[#102E50]">
                {selectedSubordinates.length} pegawai akan dialihkan dari{" "}
                <span className="underline decoration-[#F2AF3E] decoration-2 underline-offset-2">
                  {effectiveOldManagerName}
                </span>{" "}
                ke{" "}
                <span className="underline decoration-[#102E50] decoration-2 underline-offset-2">
                  {selectedManager?.fullName}
                </span>
              </p>
              <p className="text-xs text-slate-600">
                Seluruh perubahan struktur dan tanggungan terkait akan disimpan dalam satu transaksi
                dan tercatat di audit log sistem.
              </p>
            </div>

            {/* Ringkasan nama pegawai yang dipindahkan */}
            <div className="space-y-1.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Pegawai yang Dialihkan ({selectedSubordinates.length})
              </h2>
              <ul className="max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 text-xs sm:text-sm">
                {selectedSubordinates.map((sub) => (
                  <li
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2"
                  >
                    <span className="font-semibold text-slate-900">{sub.fullName}</span>
                    <span className="text-xs text-slate-500">
                      {sub.positionTitle ?? sub.employeeNo}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Ringkasan Dampak Lintas Modul */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Dampak Otomatis Lintas Modul
              </h2>
              <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
                  <span>
                    <strong>Cuti menunggu:</strong>{" "}
                    {impactSummary.pendingLeaves > 0
                      ? `${impactSummary.pendingLeaves} pengajuan otomatis berpindah ke ${selectedManager?.fullName}.`
                      : "Tidak ada pengajuan cuti tertunda."}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
                  <span>
                    <strong>Evaluasi kinerja terbuka:</strong>{" "}
                    {impactSummary.openPerformance > 0
                      ? `${impactSummary.openPerformance} evaluasi (Draf / Evaluasi Mandiri) dialihkan penilainya ke ${selectedManager?.fullName}.`
                      : "Tidak ada evaluasi Draf atau Evaluasi Mandiri yang perlu dialihkan."}
                    {impactSummary.keptManagerReviews > 0 && (
                      <span className="block text-xs text-slate-500 mt-0.5">
                        Catatan: {impactSummary.keptManagerReviews} evaluasi yang sudah dinilai
                        atasan lama (Menunggu Finalisasi HR) tetap dipertahankan untuk menjaga rekam
                        jejak penilaian.
                      </span>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  {impactSummary.pendingTimesheets > 0 && !selectedManager?.canReviewTimesheet ? (
                    <AlertTriangle
                      className="h-4 w-4 shrink-0 mt-0.5 text-amber-600"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    <strong>Peninjauan timesheet tertunda:</strong>{" "}
                    {impactSummary.pendingTimesheets === 0
                      ? "Tidak ada peninjauan timesheet tertunda."
                      : selectedManager?.canReviewTimesheet
                        ? `${impactSummary.pendingTimesheets} peninjauan timesheet ikut dialihkan ke ${selectedManager.fullName}.`
                        : `${impactSummary.pendingTimesheets} peninjauan timesheet belum dialihkan karena ${selectedManager?.fullName} belum memiliki izin penilai timesheet.`}
                  </span>
                </li>
                {impactSummary.activeOffboarding > 0 && (
                  <li className="flex items-start gap-2">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600"
                      aria-hidden="true"
                    />
                    <span>
                      <strong>Offboarding aktif bawahan:</strong> {impactSummary.activeOffboarding}{" "}
                      kasus akan diperbarui atasan peninjaunya ke {selectedManager?.fullName}.
                    </span>
                  </li>
                )}
              </ul>
            </div>

            {selectedManager && !selectedManager.hasManagerAccess && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                <p>
                  Setelah disimpan, sistem akan mengirim notifikasi tindak lanjut ke{" "}
                  <strong>Admin IT</strong> untuk mengaktifkan peran Manajer pada akun{" "}
                  <strong>{selectedManager.fullName}</strong>.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Sticky */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 sm:px-6 shrink-0">
        {isLoading || loadError || !data || data.subordinates.length === 0 ? (
          <div className="flex justify-end w-full">
            <button
              type="button"
              onClick={handleRequestClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        ) : step === "select" ? (
          <>
            <button
              type="button"
              onClick={handleRequestClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0 || !selectedManager}
              onClick={() => {
                setSubmitError(null);
                setStep("confirm");
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-5 py-2 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>Lanjut ke Konfirmasi</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setSubmitError(null);
                setStep("select");
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Kembali</span>
            </button>
            <button
              type="button"
              disabled={isPending || selectedIds.length === 0 || !selectedManager}
              onClick={handleConfirmSubmit}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#102E50] px-5 py-2 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isPending ? "Mengalihkan..." : "Ya, Alihkan Sekarang"}</span>
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
