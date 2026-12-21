"use client";

import React, { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  History,
  Laptop,
  Loader2,
  MessageSquareWarning,
  RotateCcw,
  X,
} from "lucide-react";
import {
  managerDecisionAction,
  verifyHandoverAction,
} from "@/server/actions/offboarding.actions";
import {
  documentCategoryLabel,
  formatOffboardingDate,
  formatTenureIndonesia,
  handoverStatusLabel,
  nextStepFor,
} from "./offboarding-labels";
import { OffboardingStatusBadge, OffboardingTypeBadge } from "./status-badge";
import { OffboardingCaseStepper } from "./case-stepper";
import { NextStepCard } from "./next-step-card";
import { ClearanceList, type ClearanceItemRow } from "./clearance-list";
import { CaseTimeline, type TimelineEventItem } from "./case-timeline";
import { OffboardingDocumentPreview } from "./document-preview";
import type { HandoverItemData } from "./handover-table";
import type { MyOffboardingDocumentData } from "./my-offboarding-view";

export interface ManagerCaseData {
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
  handoverItems: HandoverItemData[];
  clearanceItems: ClearanceItemRow[];
  documents: MyOffboardingDocumentData[];
  events: TimelineEventItem[];
}

type ManagerTabKey = "ringkasan" | "serah-terima" | "fasilitas" | "riwayat";

const MANAGER_TABS: ReadonlyArray<{
  key: ManagerTabKey;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "ringkasan", label: "Ringkasan & Surat", Icon: FileText },
  { key: "serah-terima", label: "Serah Terima", Icon: ClipboardList },
  { key: "fasilitas", label: "Fasilitas", Icon: Laptop },
  { key: "riwayat", label: "Riwayat", Icon: History },
];

function handoverBadgeClass(status: string): string {
  switch (status) {
    case "VERIFIED":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "SUBMITTED":
      return "bg-sky-50 text-[#102E50] border-sky-200";
    case "REVISION":
      return "bg-red-50 text-[#A8281C] border-red-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export function ManagerCaseView({ caseData }: { caseData: ManagerCaseData }) {
  const router = useRouter();
  const dialogId = useId();
  const lastRefreshRef = useRef(0);

  const [activeTab, setActiveTab] = useState<ManagerTabKey>("ringkasan");
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  // Dialog Konfirmasi / Catat Keberatan
  const [decisionModal, setDecisionModal] = useState<"CONFIRM" | "OBJECT" | null>(null);
  const [decisionNote, setDecisionNote] = useState("");
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [isDeciding, startDeciding] = useTransition();

  // Dialog Minta Revisi Serah Terima
  const [revisionItem, setRevisionItem] = useState<HandoverItemData | null>(null);
  const [revisionNote, setRevisionNote] = useState("");
  const [revisionError, setRevisionError] = useState<string | null>(null);
  const [verifyingItemId, setVerifyingItemId] = useState<string | null>(null);
  const [isVerifying, startVerifying] = useTransition();

  const showToast = useCallback((tone: "success" | "error", message: string) => {
    setToast({ tone, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Refetch saat tab browser kembali aktif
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

  // Tutup modal dengan Escape
  useEffect(() => {
    if (!decisionModal && !revisionItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isDeciding && !isVerifying) {
        setDecisionModal(null);
        setRevisionItem(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [decisionModal, revisionItem, isDeciding, isVerifying]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % MANAGER_TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + MANAGER_TABS.length) % MANAGER_TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = MANAGER_TABS.length - 1;
    else return;
    e.preventDefault();
    const nextTab = MANAGER_TABS[nextIdx];
    if (nextTab) {
      setActiveTab(nextTab.key);
      document.getElementById(`mgr-tab-${nextTab.key}`)?.focus();
    }
  };

  const handleDecisionSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!decisionModal) return;
    setDecisionError(null);

    const trimmed = decisionNote.trim();
    if (decisionModal === "OBJECT" && trimmed.length < 5) {
      setDecisionError("Tuliskan catatan keberatan minimal 5 karakter untuk diteruskan ke HR.");
      return;
    }

    startDeciding(async () => {
      const payload =
        decisionModal === "OBJECT"
          ? { caseId: caseData.id, decision: "OBJECT" as const, note: trimmed }
          : { caseId: caseData.id, decision: "CONFIRM" as const, note: trimmed || undefined };

      const res = await managerDecisionAction(payload);
      if (!res.success) {
        setDecisionError(res.message || "Keputusan gagal disimpan. Muat ulang halaman lalu coba lagi.");
        return;
      }

      setDecisionModal(null);
      setDecisionNote("");
      showToast(
        "success",
        decisionModal === "CONFIRM"
          ? "Pengajuan dikonfirmasi dan diteruskan ke HR."
          : "Catatan keberatan tersimpan dan pengajuan diteruskan ke HR.",
      );
      router.refresh();
    });
  };

  const handleVerifyRow = (itemId: string) => {
    setVerifyingItemId(itemId);
    startVerifying(async () => {
      const res = await verifyHandoverAction({ itemId, decision: "VERIFY" });
      setVerifyingItemId(null);
      if (!res.success) {
        showToast("error", res.message || "Gagal memverifikasi baris serah terima.");
        return;
      }
      showToast("success", "Baris serah terima telah diverifikasi.");
      router.refresh();
    });
  };

  const handleRevisionSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!revisionItem) return;
    setRevisionError(null);

    const trimmed = revisionNote.trim();
    if (trimmed.length < 3) {
      setRevisionError("Tuliskan catatan revisi minimal 3 karakter agar karyawan tahu bagian yang diperbaiki.");
      return;
    }

    setVerifyingItemId(revisionItem.id);
    startVerifying(async () => {
      const res = await verifyHandoverAction({
        itemId: revisionItem.id,
        decision: "REVISION",
        note: trimmed,
      });
      setVerifyingItemId(null);
      if (!res.success) {
        setRevisionError(res.message || "Gagal mengirim permintaan revisi.");
        return;
      }
      setRevisionItem(null);
      setRevisionNote("");
      showToast("success", "Permintaan revisi serah terima dikirim kepada karyawan.");
      router.refresh();
    });
  };

  const isConsultant = caseData.template === "CONSULTANT";
  const canVerifyHandover = caseData.status === "IN_PROGRESS";
  const submittedHandoverCount = caseData.handoverItems.filter((h) => h.status === "SUBMITTED").length;
  const guidance = nextStepFor(
    { status: caseData.status, exitAppliedAt: caseData.exitAppliedAt },
    "MANAGER",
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

      {/* Header Identitas Bawahan */}
      <header className="rounded-2xl border border-[#dee9fc] bg-white p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <OffboardingStatusBadge status={caseData.status} />
              <OffboardingTypeBadge type={caseData.type} />
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                Peran Anda: Atasan Langsung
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
            <dt className="text-slate-500">Tanggal Pengajuan</dt>
            <dd className="font-semibold text-slate-900 mt-0.5">
              {formatOffboardingDate(caseData.submittedAt)}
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

      <NextStepCard
        guidance={guidance}
        onActionClick={(tab) => {
          if (tab === "serah-terima" || tab === "fasilitas" || tab === "ringkasan") {
            setActiveTab(tab);
          }
        }}
      />

      {/* Panel Keputusan Atasan (hanya saat PENDING_MANAGER, tanpa tombol Tolak) */}
      {caseData.status === "PENDING_MANAGER" && (
        <section
          aria-label="Tindakan atasan langsung"
          className="rounded-2xl border border-[#102E50]/20 bg-[#f8faff] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-[#102E50]">
              Tinjau Pengajuan Pengunduran Diri
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Konfirmasi untuk meneruskan ke HR, atau catat keberatan bila Anda memiliki masukan
              terkait tanggal atau transisi kerja (kasus tetap diteruskan ke HR).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDecisionError(null);
                setDecisionNote("");
                setDecisionModal("OBJECT");
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs sm:text-sm font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
              <span>Catat keberatan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDecisionError(null);
                setDecisionNote("");
                setDecisionModal("CONFIRM");
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#193d68] cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Konfirmasi pengajuan</span>
            </button>
          </div>
        </section>
      )}

      {/* Tab Panel (tanpa Umpan Balik & tanpa Exit Interview) */}
      <div className="rounded-2xl border border-[#dee9fc] bg-white overflow-hidden">
        <div
          role="tablist"
          aria-label="Detail kasus offboarding bawahan"
          className="flex overflow-x-auto border-b border-slate-200 bg-[#f8faff] px-2 pt-2 gap-1"
        >
          {MANAGER_TABS.map((tab, idx) => {
            const isSelected = activeTab === tab.key;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.key}
                id={`mgr-tab-${tab.key}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`mgr-panel-${tab.key}`}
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
                {tab.key === "serah-terima" && submittedHandoverCount > 0 && (
                  <span className="rounded-full bg-[#F2AF3E] px-1.5 py-0.2 text-[11px] font-bold text-[#102E50]">
                    {submittedHandoverCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="p-4 sm:p-6">
          {activeTab === "ringkasan" && (
            <div
              id="mgr-panel-ringkasan"
              role="tabpanel"
              aria-labelledby="mgr-tab-ringkasan"
              className="space-y-5"
            >
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                  Alasan Pengunduran Diri (Singkat)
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
                    <span className="font-semibold">Catatan keberatan Anda:</span>{" "}
                    {caseData.managerObjectionNote}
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
              id="mgr-panel-serah-terima"
              role="tabpanel"
              aria-labelledby="mgr-tab-serah-terima"
              className="space-y-4"
            >
              {caseData.handoverSkippedReason ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  <p className="font-semibold text-slate-900">
                    Serah terima dilewati oleh HR
                  </p>
                  <p className="text-xs sm:text-sm mt-1">
                    Alasan: {caseData.handoverSkippedReason}
                  </p>
                </div>
              ) : caseData.handoverItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
                  Karyawan belum menambahkan baris serah terima pekerjaan.
                </div>
              ) : (
                <div className="space-y-3">
                  {caseData.handoverItems.map((item) => {
                    const canAction = canVerifyHandover && item.status === "SUBMITTED";
                    const busy = isVerifying && verifyingItemId === item.id;
                    return (
                      <article
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-xs text-slate-500">
                              {isConsultant ? "Nama Project" : "User Terkait"}
                            </p>
                            <h3 className="text-sm font-bold text-slate-900">{item.subject}</h3>
                            {isConsultant && item.projectLeader && (
                              <p className="text-xs text-slate-600">
                                Project Leader: {item.projectLeader}
                              </p>
                            )}
                          </div>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${handoverBadgeClass(item.status)}`}
                          >
                            {handoverStatusLabel(item.status)}
                          </span>
                        </div>

                        <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap">
                          {item.jobDesc}
                        </p>

                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 border-t border-slate-100 pt-2">
                          {item.outputDetail && (
                            <div>
                              <dt className="inline font-semibold text-slate-700">Output: </dt>
                              <dd className="inline">{item.outputDetail}</dd>
                            </div>
                          )}
                          {item.outputLocation && (
                            <div>
                              <dt className="inline font-semibold text-slate-700">Lokasi: </dt>
                              <dd className="inline break-all">{item.outputLocation}</dd>
                            </div>
                          )}
                          {item.followUp && (
                            <div>
                              <dt className="inline font-semibold text-slate-700">Tindak lanjut: </dt>
                              <dd className="inline">{item.followUp}</dd>
                            </div>
                          )}
                          <div>
                            <dt className="inline font-semibold text-slate-700">Penerima: </dt>
                            <dd className="inline">{item.receiver?.fullName ?? "-"}</dd>
                          </div>
                        </dl>

                        {item.reviewNote && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                            <span className="font-semibold">Catatan Anda:</span> {item.reviewNote}
                          </div>
                        )}

                        {canAction && (
                          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRevisionError(null);
                                setRevisionNote("");
                                setRevisionItem(item);
                              }}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs sm:text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
                            >
                              <RotateCcw className="h-4 w-4" aria-hidden="true" />
                              <span>Minta revisi</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleVerifyRow(item.id)}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                            >
                              {busy ? (
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              )}
                              <span>Verifikasi</span>
                            </button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === "fasilitas" && (
            <div id="mgr-panel-fasilitas" role="tabpanel" aria-labelledby="mgr-tab-fasilitas">
              <ClearanceList items={caseData.clearanceItems} />
            </div>
          )}

          {activeTab === "riwayat" && (
            <div id="mgr-panel-riwayat" role="tabpanel" aria-labelledby="mgr-tab-riwayat">
              <CaseTimeline events={caseData.events} />
            </div>
          )}
        </div>
      </div>

      {/* Dialog Konfirmasi atau Catat Keberatan */}
      {decisionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isDeciding) setDecisionModal(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${dialogId}-decision-title`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="space-y-1">
              <h2
                id={`${dialogId}-decision-title`}
                className="font-heading text-lg font-bold text-[#102E50]"
              >
                {decisionModal === "CONFIRM"
                  ? "Konfirmasi Pengajuan Offboarding?"
                  : "Catat Keberatan pada Pengajuan?"}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                {decisionModal === "CONFIRM"
                  ? `Pengajuan ${caseData.employee.fullName} akan diteruskan ke HR untuk memulai checklist fasilitas dan proses serah terima.`
                  : `Catatan keberatan Anda akan tercatat di riwayat dan dikirim ke HR. Pengajuan ${caseData.employee.fullName} tetap berlanjut ke HR untuk ditindaklanjuti.`}
              </p>
            </div>

            <form onSubmit={handleDecisionSubmit} className="space-y-4">
              {decisionError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#A8281C]"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{decisionError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor={`${dialogId}-decision-note`}
                  className="block text-sm font-semibold text-slate-800"
                >
                  {decisionModal === "OBJECT" ? (
                    <>
                      Catatan Keberatan <span className="text-[#A8281C]" aria-hidden="true">*</span>
                    </>
                  ) : (
                    "Catatan untuk HR (Opsional)"
                  )}
                </label>
                <textarea
                  id={`${dialogId}-decision-note`}
                  rows={3}
                  required={decisionModal === "OBJECT"}
                  value={decisionNote}
                  onChange={(e) => {
                    setDecisionNote(e.target.value);
                    if (decisionError) setDecisionError(null);
                  }}
                  placeholder={
                    decisionModal === "OBJECT"
                      ? "Jelaskan keberatan atau kebutuhan penyesuaian tanggal transisi proyek."
                      : "Tambahkan catatan singkat bila diperlukan."
                  }
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={isDeciding}
                  onClick={() => setDecisionModal(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isDeciding}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 cursor-pointer ${
                    decisionModal === "OBJECT"
                      ? "bg-amber-700 hover:bg-amber-800"
                      : "bg-[#102E50] hover:bg-[#193d68]"
                  }`}
                >
                  {isDeciding && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>
                    {decisionModal === "CONFIRM" ? "Konfirmasi & teruskan ke HR" : "Simpan keberatan"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dialog Minta Revisi Serah Terima */}
      {revisionItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isVerifying) setRevisionItem(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${dialogId}-rev-title`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="space-y-1">
              <h2
                id={`${dialogId}-rev-title`}
                className="font-heading text-lg font-bold text-[#102E50]"
              >
                Minta Revisi Serah Terima
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Baris: <strong className="text-slate-900">{revisionItem.subject}</strong>
              </p>
            </div>

            <form onSubmit={handleRevisionSubmit} className="space-y-4">
              {revisionError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#A8281C]"
                >
                  {revisionError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor={`${dialogId}-rev-note`}
                  className="block text-sm font-semibold text-slate-800"
                >
                  Catatan Revisi <span className="text-[#A8281C]" aria-hidden="true">*</span>
                </label>
                <textarea
                  id={`${dialogId}-rev-note`}
                  rows={3}
                  required
                  value={revisionNote}
                  onChange={(e) => {
                    setRevisionNote(e.target.value);
                    if (revisionError) setRevisionError(null);
                  }}
                  placeholder="Contoh: Mohon sertakan tautan folder laporan akhir dan nama penerima tugas."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={isVerifying}
                  onClick={() => setRevisionItem(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isVerifying}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
                >
                  {isVerifying && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Kirim permintaan revisi</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
