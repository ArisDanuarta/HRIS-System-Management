"use client";

import React, { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Ban,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  History,
  Laptop,
  Loader2,
  MessageSquare,
  MessageSquareText,
  Plus,
  Upload,
  X,
} from "lucide-react";
import { cancelCaseAction } from "@/server/actions/offboarding.actions";
import {
  ACTIVE_OFFBOARDING_STATUS_SET,
  documentCategoryLabel,
  formatOffboardingDate,
  nextStepFor,
  offboardingStatusLabel,
  offboardingTypeLabel,
} from "./offboarding-labels";
import { OffboardingStatusBadge, OffboardingTypeBadge } from "./status-badge";
import { OffboardingCaseStepper } from "./case-stepper";
import { NextStepCard } from "./next-step-card";
import {
  ResignationForm,
  type ResignationEmployeeProfile,
} from "./resignation-form";
import {
  HandoverTable,
  type HandoverItemData,
  type ReceiverOption,
} from "./handover-table";
import { FeedbackForm } from "./feedback-form";
import {
  ExitInterviewForm,
  type ExitInterviewOwnerData,
} from "./exit-interview-form";
import { ClearanceList, type ClearanceItemRow } from "./clearance-list";
import { CaseTimeline, type TimelineEventItem } from "./case-timeline";
import { OffboardingDocumentPreview } from "./document-preview";

export interface MyOffboardingDocumentData {
  id: string;
  category: string;
  fileName: string;
  fileKey: string;
  fileSize: number;
  mimeType: string;
  createdAt: string;
}

export interface MyOffboardingCaseData {
  id: string;
  type: string;
  template: string;
  status: string;
  managerSkipped: boolean;
  managerObjectionNote: string | null;
  submittedAt: string;
  requestedLastDate: string;
  reasonNote: string;
  noticeWaiverReason: string | null;
  handoverSkippedReason: string | null;
  feedbackLearning: string | null;
  feedbackImprovement: string | null;
  feedbackSkippedReason: string | null;
  interviewSkippedReason: string | null;
  finalApprovedAt: string | null;
  exitAppliedAt: string | null;
  completedAt: string | null;
  approverManager: { id: string; fullName: string } | null;
  finalApprover: { id: string; fullName: string } | null;
  handoverItems: HandoverItemData[];
  clearanceItems: ClearanceItemRow[];
  documents: MyOffboardingDocumentData[];
  events: TimelineEventItem[];
  exitInterview: ExitInterviewOwnerData | null;
}

export interface MyOffboardingHistoryRow {
  id: string;
  type: string;
  status: string;
  submittedAt: string;
  requestedLastDate: string;
  completedAt: string | null;
}

export interface MyOffboardingViewProps {
  employee: ResignationEmployeeProfile;
  minLastDate: string;
  latestCase: MyOffboardingCaseData | null;
  history: MyOffboardingHistoryRow[];
  receivers: ReceiverOption[];
}

type TabKey =
  | "ringkasan"
  | "serah-terima"
  | "umpan-balik"
  | "exit-interview"
  | "fasilitas"
  | "riwayat";

const TABS: ReadonlyArray<{
  key: TabKey;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "ringkasan", label: "Ringkasan & Dokumen", Icon: FileText },
  { key: "serah-terima", label: "Serah Terima", Icon: ClipboardList },
  { key: "umpan-balik", label: "Umpan Balik", Icon: MessageSquare },
  { key: "exit-interview", label: "Exit Interview", Icon: MessageSquareText },
  { key: "fasilitas", label: "Fasilitas", Icon: Laptop },
  { key: "riwayat", label: "Riwayat", Icon: History },
];

export function MyOffboardingView({
  employee,
  minLastDate,
  latestCase,
  history,
  receivers,
}: MyOffboardingViewProps) {
  const router = useRouter();
  const dialogId = useId();
  const lastRefreshRef = useRef<number>(0);

  const hasActiveCase = Boolean(latestCase && ACTIVE_OFFBOARDING_STATUS_SET.has(latestCase.status));
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("ringkasan");
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  // Dialog pembatalan
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [isCancelling, startCancel] = useTransition();

  // Unggah dokumen tambahan pada kasus berjalan
  const [uploadCategory, setUploadCategory] = useState<"RESIGN_LETTER" | "HANDOVER" | "OTHER">(
    "RESIGN_LETTER",
  );
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);

  const showToast = useCallback((tone: "success" | "error", message: string) => {
    setToast({ tone, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Refetch data saat tab browser kembali aktif (dengan jeda minimal 5 detik)
  useEffect(() => {
    const refreshIfStale = () => {
      const now = Date.now();
      if (now - lastRefreshRef.current < 5000) return;
      lastRefreshRef.current = now;
      router.refresh();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshIfStale();
      }
    };

    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [router]);

  // Tutup dialog pembatalan dengan tombol Escape
  useEffect(() => {
    if (!cancelModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isCancelling) {
        setCancelModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [cancelModalOpen, isCancelling]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;
    else return;

    e.preventDefault();
    const nextTab = TABS[nextIdx];
    if (nextTab) {
      setActiveTab(nextTab.key);
      const nextBtn = document.getElementById(`tab-btn-${nextTab.key}`);
      nextBtn?.focus();
    }
  };

  const handleUploadExtraDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !latestCase) return;
    e.target.value = "";

    if (file.size > 5 * 1024 * 1024) {
      showToast("error", "Ukuran berkas melebihi 5 MB. Kompres berkas lalu unggah ulang.");
      return;
    }

    setIsUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append("caseId", latestCase.id);
      fd.append("category", uploadCategory);
      fd.append("file", file);

      const resp = await fetch("/api/offboarding/documents", { method: "POST", body: fd });
      const data = (await resp.json()) as { success?: boolean; message?: string };
      if (!resp.ok || !data.success) {
        showToast("error", data.message || "Berkas gagal diunggah. Periksa format dan ukuran berkas.");
      } else {
        showToast("success", "Dokumen berhasil diunggah.");
        router.refresh();
      }
    } catch {
      showToast("error", "Koneksi terputus saat mengunggah dokumen. Coba lagi.");
    } finally {
      setIsUploadingDoc(false);
    }
  };

  const handleConfirmCancel = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!latestCase) return;
    setCancelError(null);

    if (cancelReason.trim().length < 5) {
      setCancelError("Tuliskan alasan pembatalan minimal 5 karakter.");
      return;
    }

    startCancel(async () => {
      const res = await cancelCaseAction({
        caseId: latestCase.id,
        reason: cancelReason.trim(),
      });
      if (!res.success) {
        setCancelError(res.message || "Pengajuan gagal dibatalkan.");
        return;
      }
      setCancelModalOpen(false);
      setCancelReason("");
      showToast("success", "Pengajuan offboarding berhasil dibatalkan.");
      router.refresh();
    });
  };

  const canCancelActive =
    hasActiveCase &&
    latestCase !== null &&
    ["PENDING_MANAGER", "PENDING_HR", "IN_PROGRESS", "PENDING_APPROVAL"].includes(
      latestCase.status,
    );

  const isWorkStage = Boolean(latestCase && latestCase.status === "IN_PROGRESS");
  const isFeedbackEditable = Boolean(
    latestCase && ["IN_PROGRESS", "PENDING_APPROVAL"].includes(latestCase.status),
  );

  const guidance = latestCase
    ? nextStepFor(
        {
          status: latestCase.status,
          exitAppliedAt: latestCase.exitAppliedAt,
          handoverTotalCount: latestCase.handoverItems.length,
          handoverDraftCount: latestCase.handoverItems.filter((i) => i.status === "DRAFT").length,
          handoverRevisionCount: latestCase.handoverItems.filter((i) => i.status === "REVISION")
            .length,
          handoverSkipped: Boolean(latestCase.handoverSkippedReason),
          feedbackDone: Boolean(
            latestCase.feedbackSkippedReason ||
              (latestCase.feedbackLearning?.trim() && latestCase.feedbackImprovement?.trim()),
          ),
          interviewSubmitted: Boolean(latestCase.exitInterview?.submittedAt),
          interviewCompleted: Boolean(latestCase.exitInterview?.completedAt),
          interviewSkipped: Boolean(latestCase.interviewSkippedReason),
        },
        "EMPLOYEE",
      )
    : null;

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6">
      {/* Header Halaman */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#102E50] tracking-tight">
            Resign Saya
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            Ajukan pengunduran diri, kelola serah terima pekerjaan, dan pantau kelengkapan
            offboarding Anda secara terpadu.
          </p>
        </div>

        {!hasActiveCase && !showCreateForm && (
          <button
            type="button"
            onClick={() => setShowCreateForm(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#102E50] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#193d68] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102E50] active:scale-[0.98] transition-all cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Ajukan pengunduran diri</span>
          </button>
        )}
      </header>

      {/* Toast Umpan Balik */}
      {toast && (
        <div
          role={toast.tone === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            toast.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-[#A8281C]"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {toast.tone === "success" ? (
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <p className="font-medium">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup pemberitahuan"
            className="rounded-lg p-1 hover:bg-black/5 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Kondisi 1: Tidak ada kasus aktif & sedang membuka formulir */}
      {!hasActiveCase && showCreateForm && (
        <ResignationForm
          employee={employee}
          minLastDate={minLastDate}
          onCancel={() => setShowCreateForm(false)}
          onSuccess={(msg) => {
            setShowCreateForm(false);
            showToast("success", msg);
          }}
        />
      )}

      {/* Kondisi 2: Tidak ada kasus aktif & formulir belum dibuka */}
      {!hasActiveCase && !showCreateForm && (
        <section className="rounded-2xl border border-[#dee9fc] bg-white p-6 sm:p-8 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#102E50]/8 text-[#102E50]">
            <FileText className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="max-w-lg mx-auto space-y-1.5">
            <h2 className="font-heading text-lg sm:text-xl font-bold text-[#102E50]">
              Belum ada proses offboarding yang berjalan
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Pengajuan pengunduran diri dilakukan minimal 30 hari kalender sebelum tanggal terakhir
              bekerja. Setelah diajukan, atasan langsung dan HR akan memandu proses serah terima
              hingga pengembalian fasilitas.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#102E50] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#193d68] cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Ajukan pengunduran diri</span>
            </button>
          </div>
        </section>
      )}

      {/* Kondisi 3: Ada kasus aktif (atau tampilkan kasus terakhir yang selesai) */}
      {hasActiveCase && latestCase && (
        <div className="space-y-5">
          {/* Kartu Ringkas Status */}
          <section className="rounded-2xl border border-[#dee9fc] bg-white p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <OffboardingStatusBadge status={latestCase.status} />
                <OffboardingTypeBadge type={latestCase.type} />
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs sm:text-sm text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 text-[#102E50]" aria-hidden="true" />
                  <span>
                    Tanggal terakhir bekerja:{" "}
                    <strong className="text-slate-900">
                      {formatOffboardingDate(latestCase.requestedLastDate)}
                    </strong>
                  </span>
                </span>
                <span>Diajukan pada {formatOffboardingDate(latestCase.submittedAt)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/offboarding/${latestCase.id}/pdf?type=clearance`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Unduh Exit Clearance</span>
              </a>
              {canCancelActive && (
                <button
                  type="button"
                  onClick={() => {
                    setCancelError(null);
                    setCancelModalOpen(true);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#A8281C] hover:bg-red-100 cursor-pointer"
                >
                  <Ban className="h-4 w-4" aria-hidden="true" />
                  <span>Batalkan pengajuan</span>
                </button>
              )}
            </div>
          </section>

          {/* Stepper Progres */}
          <OffboardingCaseStepper
            status={latestCase.status}
            managerSkipped={latestCase.managerSkipped}
            exitAppliedAt={latestCase.exitAppliedAt}
          />

          {/* Kartu Panduan Langkah Berikutnya */}
          {guidance && (
            <NextStepCard
              guidance={guidance}
              onActionClick={(tab) => setActiveTab(tab)}
            />
          )}

          {/* Tab Panel */}
          <div className="rounded-2xl border border-[#dee9fc] bg-white overflow-hidden">
            <div
              role="tablist"
              aria-label="Bagian proses offboarding"
              className="flex overflow-x-auto border-b border-slate-200 bg-[#f8faff] px-2 pt-2 gap-1"
            >
              {TABS.map((tab, idx) => {
                const isSelected = activeTab === tab.key;
                const Icon = tab.Icon;
                return (
                  <button
                    key={tab.key}
                    id={`tab-btn-${tab.key}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={`tab-panel-${tab.key}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => setActiveTab(tab.key)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-t-xl border-b-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? "border-[#102E50] bg-white text-[#102E50]"
                        : "border-transparent text-slate-600 hover:text-[#102E50] hover:bg-white/60"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 sm:p-6">
              {/* TAB: RINGKASAN & DOKUMEN */}
              {activeTab === "ringkasan" && (
                <div
                  id="tab-panel-ringkasan"
                  role="tabpanel"
                  aria-labelledby="tab-btn-ringkasan"
                  className="space-y-6"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                        Rincian Pengajuan
                      </h3>
                      <dl className="space-y-2 text-sm">
                        <div>
                          <dt className="text-xs text-slate-500">Atasan Langsung</dt>
                          <dd className="font-semibold text-slate-900">
                            {latestCase.approverManager?.fullName ?? "Tanpa atasan langsung"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-slate-500">Alasan Singkat</dt>
                          <dd className="text-slate-800 whitespace-pre-wrap">
                            {latestCase.reasonNote}
                          </dd>
                        </div>
                        {latestCase.noticeWaiverReason && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                            <span className="font-semibold">Pengecualian 30 hari oleh HR:</span>{" "}
                            {latestCase.noticeWaiverReason}
                          </div>
                        )}
                        {latestCase.managerObjectionNote && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                            <span className="font-semibold">Catatan keberatan atasan:</span>{" "}
                            {latestCase.managerObjectionNote}
                          </div>
                        )}
                      </dl>
                    </div>

                    {/* Unggah Dokumen */}
                    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                        Unggah Surat atau Dokumen Pendukung
                      </h3>
                      <p className="text-xs text-slate-600">
                        Format PDF, JPG, atau PNG dengan ukuran maksimal 5 MB. Berkas asli tetap
                        disimpan utuh tanpa perubahan.
                      </p>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <label htmlFor="extra-doc-category" className="sr-only">
                          Kategori dokumen
                        </label>
                        <select
                          id="extra-doc-category"
                          value={uploadCategory}
                          onChange={(e) =>
                            setUploadCategory(
                              e.target.value as "RESIGN_LETTER" | "HANDOVER" | "OTHER",
                            )
                          }
                          disabled={isUploadingDoc}
                          className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900"
                        >
                          <option value="RESIGN_LETTER">Surat Pengunduran Diri</option>
                          <option value="HANDOVER">Dokumen Serah Terima</option>
                          <option value="OTHER">Dokumen Pendukung</option>
                        </select>

                        <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#193d68]">
                          {isUploadingDoc ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Upload className="h-4 w-4" aria-hidden="true" />
                          )}
                          <span>{isUploadingDoc ? "Mengunggah..." : "Pilih berkas"}</span>
                          <input
                            type="file"
                            accept=".pdf,image/jpeg,image/png,application/pdf"
                            disabled={isUploadingDoc}
                            onChange={handleUploadExtraDocument}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Pratinjau Dokumen Terunggah */}
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold text-[#102E50]">
                      Dokumen Terunggah ({latestCase.documents.length})
                    </h3>
                    {latestCase.documents.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs sm:text-sm text-slate-600">
                        Belum ada dokumen yang diunggah. Anda dapat mengunggah surat pengunduran
                        diri melalui panel di atas.
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {latestCase.documents.map((doc) => (
                          <div key={doc.id} className="space-y-1.5">
                            <p className="text-xs font-semibold text-slate-600">
                              {documentCategoryLabel(doc.category)}
                            </p>
                            <OffboardingDocumentPreview
                              fileKey={doc.fileKey}
                              fileName={doc.fileName}
                              mimeType={doc.mimeType}
                              status={latestCase.status}
                              approvedDateLabel={
                                latestCase.finalApprovedAt
                                  ? formatOffboardingDate(latestCase.finalApprovedAt)
                                  : null
                              }
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB: SERAH TERIMA */}
              {activeTab === "serah-terima" && (
                <div
                  id="tab-panel-serah-terima"
                  role="tabpanel"
                  aria-labelledby="tab-btn-serah-terima"
                >
                  {!isWorkStage &&
                  ["PENDING_MANAGER", "PENDING_HR"].includes(latestCase.status) ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
                      Tab Serah Terima akan terbuka untuk diisi setelah HR menyetujui pengajuan dan
                      memulai proses offboarding.
                    </div>
                  ) : (
                    <HandoverTable
                      caseId={latestCase.id}
                      template={latestCase.template}
                      items={latestCase.handoverItems}
                      editable={isWorkStage}
                      skippedReason={latestCase.handoverSkippedReason}
                      receivers={receivers}
                      onNotify={showToast}
                    />
                  )}
                </div>
              )}

              {/* TAB: UMPAN BALIK */}
              {activeTab === "umpan-balik" && (
                <div
                  id="tab-panel-umpan-balik"
                  role="tabpanel"
                  aria-labelledby="tab-btn-umpan-balik"
                >
                  {["PENDING_MANAGER", "PENDING_HR"].includes(latestCase.status) ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
                      Formulir Umpan Balik dapat diisi setelah proses offboarding dimulai oleh HR.
                    </div>
                  ) : (
                    <FeedbackForm
                      caseId={latestCase.id}
                      initialLearning={latestCase.feedbackLearning}
                      initialImprovement={latestCase.feedbackImprovement}
                      skippedReason={latestCase.feedbackSkippedReason}
                      editable={isFeedbackEditable}
                      onNotify={showToast}
                    />
                  )}
                </div>
              )}

              {/* TAB: EXIT INTERVIEW */}
              {activeTab === "exit-interview" && (
                <div
                  id="tab-panel-exit-interview"
                  role="tabpanel"
                  aria-labelledby="tab-btn-exit-interview"
                >
                  {["PENDING_MANAGER", "PENDING_HR"].includes(latestCase.status) ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
                      Formulir Exit Interview akan tersedia setelah HR memulai proses offboarding.
                    </div>
                  ) : (
                    <ExitInterviewForm
                      caseId={latestCase.id}
                      interview={latestCase.exitInterview}
                      skippedReason={latestCase.interviewSkippedReason}
                      editable={isFeedbackEditable}
                      onNotify={showToast}
                    />
                  )}
                </div>
              )}

              {/* TAB: FASILITAS */}
              {activeTab === "fasilitas" && (
                <div
                  id="tab-panel-fasilitas"
                  role="tabpanel"
                  aria-labelledby="tab-btn-fasilitas"
                >
                  <ClearanceList items={latestCase.clearanceItems} />
                </div>
              )}

              {/* TAB: RIWAYAT */}
              {activeTab === "riwayat" && (
                <div
                  id="tab-panel-riwayat"
                  role="tabpanel"
                  aria-labelledby="tab-btn-riwayat"
                >
                  <CaseTimeline events={latestCase.events} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Riwayat Pengajuan Terdahulu (jika ada kasus yang sudah selesai/dibatalkan) */}
      {history.filter((h) => !hasActiveCase || h.id !== latestCase?.id).length > 0 && (
        <section className="rounded-2xl border border-[#dee9fc] bg-white p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#102E50]">Riwayat Pengajuan Sebelumnya</h2>
          <ul className="divide-y divide-slate-100">
            {history
              .filter((h) => !hasActiveCase || h.id !== latestCase?.id)
              .map((row) => (
                <li
                  key={row.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {offboardingTypeLabel(row.type)} · Tanggal terakhir{" "}
                      {formatOffboardingDate(row.requestedLastDate)}
                    </p>
                    <p className="text-xs text-slate-500">
                      Diajukan {formatOffboardingDate(row.submittedAt)}
                    </p>
                  </div>
                  <span className="rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
                    {offboardingStatusLabel(row.status)}
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {/* Dialog Konfirmasi Pembatalan */}
      {cancelModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isCancelling) setCancelModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${dialogId}-title`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="space-y-1">
              <h2 id={`${dialogId}-title`} className="font-heading text-lg font-bold text-[#102E50]">
                Batalkan Pengajuan Offboarding?
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Atasan langsung dan HR akan menerima pemberitahuan pembatalan. Status kepegawaian
                Anda tetap aktif seperti biasa.
              </p>
            </div>

            <form onSubmit={handleConfirmCancel} className="space-y-4">
              {cancelError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#A8281C]"
                >
                  {cancelError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor={`${dialogId}-reason`}
                  className="block text-sm font-semibold text-slate-800"
                >
                  Alasan Pembatalan <span className="text-[#A8281C]" aria-hidden="true">*</span>
                </label>
                <textarea
                  id={`${dialogId}-reason`}
                  rows={3}
                  required
                  value={cancelReason}
                  onChange={(e) => {
                    setCancelReason(e.target.value);
                    if (cancelError) setCancelError(null);
                  }}
                  placeholder="Contoh: Memutuskan melanjutkan kerja setelah diskusi dengan atasan."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelModalOpen(false)}
                  disabled={isCancelling}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  disabled={isCancelling}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#A8281C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8c2016] disabled:opacity-60 cursor-pointer"
                >
                  {isCancelling && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Batalkan pengajuan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
