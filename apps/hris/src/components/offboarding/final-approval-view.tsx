"use client";

import React, { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  History,
  Laptop,
  Loader2,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { finalDecisionAction } from "@/server/actions/offboarding.actions";
import {
  documentCategoryLabel,
  formatOffboardingDate,
  formatTenureIndonesia,
  nextStepFor,
  type NextStepGuidance,
} from "./offboarding-labels";
import { OffboardingStatusBadge, OffboardingTypeBadge } from "./status-badge";
import { OffboardingCaseStepper } from "./case-stepper";
import { NextStepCard } from "./next-step-card";
import { HandoverTable, type HandoverItemData } from "./handover-table";
import { ClearanceList, type ClearanceItemRow } from "./clearance-list";
import { CaseTimeline, type TimelineEventItem } from "./case-timeline";
import { OffboardingDocumentPreview } from "./document-preview";
import type { MyOffboardingDocumentData } from "./my-offboarding-view";

export interface FinalApproverCaseData {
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
  finalApprovalNote: string | null;
  finalApprovedAt: string | null;
  exitAppliedAt: string | null;
  employee: {
    id: string;
    employeeNo: string;
    fullName: string;
    joinDate: string;
    departmentName: string | null;
    positionTitle: string | null;
  };
  approverManager: { id: string; fullName: string } | null;
  handoverItems: HandoverItemData[];
  clearanceItems: ClearanceItemRow[];
  documents: MyOffboardingDocumentData[];
  events: TimelineEventItem[];
}

type ApproverTabKey = "ringkasan" | "serah-terima" | "umpan-balik" | "fasilitas" | "riwayat";

const APPROVER_TABS: ReadonlyArray<{
  key: ApproverTabKey;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "ringkasan", label: "Ringkasan & Surat", Icon: FileText },
  { key: "serah-terima", label: "Serah Terima", Icon: ClipboardList },
  { key: "umpan-balik", label: "Umpan Balik", Icon: MessageSquare },
  { key: "fasilitas", label: "Fasilitas", Icon: Laptop },
  { key: "riwayat", label: "Riwayat", Icon: History },
];

export function FinalApprovalView({
  caseData,
  readOnly = false,
  roleLabel = "Peran Anda: Pengesah Akhir",
  customGuidance,
  hideFeedbackTab = false,
}: {
  caseData: FinalApproverCaseData;
  readOnly?: boolean;
  roleLabel?: string;
  customGuidance?: NextStepGuidance;
  hideFeedbackTab?: boolean;
}) {
  const router = useRouter();
  const dialogId = useId();
  const lastRefreshRef = useRef(0);

  const visibleTabs = hideFeedbackTab
    ? APPROVER_TABS.filter((tab) => tab.key !== "umpan-balik")
    : APPROVER_TABS;

  const [activeTab, setActiveTab] = useState<ApproverTabKey>("ringkasan");
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [decisionModal, setDecisionModal] = useState<"APPROVE" | "RETURN" | null>(null);
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const showToast = useCallback((tone: "success" | "error", message: string) => {
    setToast({ tone, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const refreshIfStale = () => {
      const now = Date.now();
      if (now - lastRefreshRef.current < 5000) return;
      lastRefreshRef.current = now;
      router.refresh();
    };
    const onVis = () => {
      if (document.visibilityState === "visible") refreshIfStale();
    };
    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [router]);

  useEffect(() => {
    if (!decisionModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending) setDecisionModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [decisionModal, isPending]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % visibleTabs.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + visibleTabs.length) % visibleTabs.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = visibleTabs.length - 1;
    else return;
    e.preventDefault();
    const nextTab = visibleTabs[nextIdx];
    if (nextTab) {
      setActiveTab(nextTab.key);
      document.getElementById(`appr-tab-${nextTab.key}`)?.focus();
    }
  };

  const handleDecisionSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!decisionModal) return;
    setFormError(null);

    const trimmed = note.trim();
    if (decisionModal === "RETURN" && trimmed.length < 5) {
      setFormError("Tuliskan alasan pengembalian minimal 5 karakter untuk ditindaklanjuti HR.");
      return;
    }

    startTransition(async () => {
      const payload =
        decisionModal === "RETURN"
          ? { caseId: caseData.id, decision: "RETURN" as const, note: trimmed }
          : { caseId: caseData.id, decision: "APPROVE" as const, note: trimmed || undefined };

      const res = await finalDecisionAction(payload);
      if (!res.success) {
        setFormError(res.message || "Keputusan gagal disimpan. Muat ulang halaman lalu coba lagi.");
        return;
      }

      setDecisionModal(null);
      setNote("");
      showToast(
        "success",
        decisionModal === "APPROVE"
          ? "Offboarding berhasil disahkan."
          : "Kasus dikembalikan ke HR untuk perbaikan.",
      );
      router.refresh();
    });
  };

  const guidance =
    customGuidance ??
    nextStepFor(
      { status: caseData.status, exitAppliedAt: caseData.exitAppliedAt },
      "FINAL_APPROVER",
    );

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6">
      <div>
        <Link
          href="/persetujuan-offboarding"
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-[#102E50]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Daftar Persetujuan Offboarding</span>
        </Link>
      </div>

      {/* Header Identitas */}
      <header className="rounded-2xl border border-[#dee9fc] bg-white p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <OffboardingStatusBadge status={caseData.status} />
              <OffboardingTypeBadge type={caseData.type} />
              <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                {roleLabel}
              </span>
            </div>
            <h1 className="font-heading text-xl sm:text-2xl font-bold text-[#102E50]">
              {caseData.employee.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              {caseData.employee.employeeNo} · {caseData.employee.departmentName ?? "-"} ·{" "}
              {caseData.employee.positionTitle ?? "-"}
            </p>
          </div>

          <a
            href={`/api/offboarding/${caseData.id}/pdf?type=clearance`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Unduh Exit Clearance</span>
          </a>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-100 pt-3 text-xs sm:text-sm">
          <div>
            <dt className="text-slate-500">Tanggal Terakhir Bekerja</dt>
            <dd className="font-semibold text-slate-900 inline-flex items-center gap-1.5 mt-0.5">
              <Calendar className="h-4 w-4 text-[#102E50]" aria-hidden="true" />
              {formatOffboardingDate(caseData.requestedLastDate)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Atasan Langsung</dt>
            <dd className="font-semibold text-slate-900 mt-0.5">
              {caseData.approverManager?.fullName ?? "Tanpa atasan langsung"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Lama Bekerja</dt>
            <dd className="font-semibold text-slate-900 mt-0.5">
              {formatTenureIndonesia(caseData.employee.joinDate, caseData.requestedLastDate)}
            </dd>
          </div>
        </dl>
      </header>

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

      <OffboardingCaseStepper
        status={caseData.status}
        managerSkipped={caseData.managerSkipped}
        exitAppliedAt={caseData.exitAppliedAt}
      />

      <NextStepCard guidance={guidance} />

      {/* Panel Keputusan Pengesah Akhir */}
      {!readOnly && caseData.status === "PENDING_APPROVAL" && (
        <section
          aria-label="Keputusan pengesahan akhir"
          className="rounded-2xl border border-[#102E50]/20 bg-[#f8faff] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-[#102E50]">
              Pengesahan Akhir Offboarding
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Setujui untuk mengesahkan seluruh proses offboarding, atau kembalikan ke HR bila
              masih ada kelengkapan yang perlu ditinjau ulang.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setNote("");
                setDecisionModal("RETURN");
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs sm:text-sm font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Kembalikan ke HR</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setNote("");
                setDecisionModal("APPROVE");
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Setujui pengesahan</span>
            </button>
          </div>
        </section>
      )}

      {/* Tab Panel (dengan Umpan Balik, TANPA Exit Interview) */}
      <div className="rounded-2xl border border-[#dee9fc] bg-white overflow-hidden">
        <div
          role="tablist"
          aria-label="Detail kasus untuk pengesahan akhir"
          className="flex overflow-x-auto border-b border-slate-200 bg-[#f8faff] px-2 pt-2 gap-1"
        >
          {visibleTabs.map((tab, idx) => {
            const isSelected = activeTab === tab.key;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.key}
                id={`appr-tab-${tab.key}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`appr-panel-${tab.key}`}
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
          {activeTab === "ringkasan" && (
            <div
              id="appr-panel-ringkasan"
              role="tabpanel"
              aria-labelledby="appr-tab-ringkasan"
              className="space-y-5"
            >
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                  Alasan Singkat & Catatan
                </h2>
                <p className="text-sm text-slate-800 whitespace-pre-wrap">{caseData.reasonNote}</p>
                {caseData.noticeWaiverReason && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                    <span className="font-semibold">Pengecualian 30 hari oleh HR:</span>{" "}
                    {caseData.noticeWaiverReason}
                  </div>
                )}
                {caseData.managerObjectionNote && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                    <span className="font-semibold">Catatan keberatan atasan:</span>{" "}
                    {caseData.managerObjectionNote}
                  </div>
                )}
                {caseData.finalApprovalNote && (
                  <div className="rounded-lg border border-[#dee9fc] bg-white p-2.5 text-xs text-slate-700">
                    <span className="font-semibold">Catatan HR saat pengajuan pengesahan:</span>{" "}
                    {caseData.finalApprovalNote}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <h2 className="text-sm font-bold text-[#102E50]">
                  Surat & Dokumen Terlampir ({caseData.documents.length})
                </h2>
                {caseData.documents.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs sm:text-sm text-slate-600">
                    Belum ada dokumen yang diunggah pada kasus ini.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {caseData.documents.map((doc) => (
                      <div key={doc.id} className="space-y-1.5">
                        <p className="text-xs font-semibold text-slate-600">
                          {documentCategoryLabel(doc.category)}
                        </p>
                        <OffboardingDocumentPreview
                          fileKey={doc.fileKey}
                          fileName={doc.fileName}
                          mimeType={doc.mimeType}
                          status={caseData.status}
                          approvedDateLabel={
                            caseData.finalApprovedAt
                              ? formatOffboardingDate(caseData.finalApprovedAt)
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

          {activeTab === "serah-terima" && (
            <div
              id="appr-panel-serah-terima"
              role="tabpanel"
              aria-labelledby="appr-tab-serah-terima"
            >
              <HandoverTable
                caseId={caseData.id}
                template={caseData.template}
                items={caseData.handoverItems}
                editable={false}
                skippedReason={caseData.handoverSkippedReason}
              />
            </div>
          )}

          {activeTab === "umpan-balik" && (
            <div
              id="appr-panel-umpan-balik"
              role="tabpanel"
              aria-labelledby="appr-tab-umpan-balik"
              className="space-y-4"
            >
              {caseData.feedbackSkippedReason ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  <p className="font-semibold text-slate-900">Umpan balik dilewati oleh HR</p>
                  <p className="text-xs sm:text-sm mt-1">
                    Alasan: {caseData.feedbackSkippedReason}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                      Pembelajaran Selama Bekerja Bersama PSPK
                    </h3>
                    <p className="text-sm text-slate-800 whitespace-pre-wrap">
                      {caseData.feedbackLearning || "Belum diisi."}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                      Masukan Peningkatan untuk PSPK
                    </h3>
                    <p className="text-sm text-slate-800 whitespace-pre-wrap">
                      {caseData.feedbackImprovement || "Belum diisi."}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "fasilitas" && (
            <div id="appr-panel-fasilitas" role="tabpanel" aria-labelledby="appr-tab-fasilitas">
              <ClearanceList items={caseData.clearanceItems} />
            </div>
          )}

          {activeTab === "riwayat" && (
            <div id="appr-panel-riwayat" role="tabpanel" aria-labelledby="appr-tab-riwayat">
              <CaseTimeline events={caseData.events} />
            </div>
          )}
        </div>
      </div>

      {/* Dialog Keputusan Pengesah Akhir */}
      {decisionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isPending) setDecisionModal(null);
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
                {decisionModal === "APPROVE"
                  ? "Sahkan Offboarding Karyawan?"
                  : "Kembalikan Kasus ke HR?"}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {decisionModal === "APPROVE"
                  ? `Pengesahan Anda akan tercatat pada Exit Clearance ${caseData.employee.fullName}. Akses login dinonaktifkan otomatis sehari setelah tanggal terakhir bekerja.`
                  : "Kasus akan kembali ke status Sedang Diproses agar HR dapat menindaklanjuti catatan Anda."}
              </p>
            </div>

            <form onSubmit={handleDecisionSubmit} className="space-y-4">
              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#A8281C]"
                >
                  {formError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor={`${dialogId}-note`}
                  className="block text-sm font-semibold text-slate-800"
                >
                  {decisionModal === "RETURN" ? (
                    <>
                      Catatan Pengembalian <span className="text-[#A8281C]" aria-hidden="true">*</span>
                    </>
                  ) : (
                    "Catatan Pengesahan (Opsional)"
                  )}
                </label>
                <textarea
                  id={`${dialogId}-note`}
                  rows={3}
                  required={decisionModal === "RETURN"}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={
                    decisionModal === "RETURN"
                      ? "Tuliskan hal yang masih perlu dilengkapi atau diperbaiki HR."
                      : "Catatan singkat bila diperlukan."
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setDecisionModal(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer ${
                    decisionModal === "APPROVE"
                      ? "bg-emerald-700 hover:bg-emerald-800"
                      : "bg-amber-700 hover:bg-amber-800"
                  }`}
                >
                  {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {decisionModal === "APPROVE" ? "Setujui pengesahan" : "Kembalikan ke HR"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
