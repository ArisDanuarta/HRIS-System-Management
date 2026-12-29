"use client";

import React, { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  History,
  Laptop,
  Loader2,
  MessageSquareText,
  Power,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Upload,
  X,
} from "lucide-react";
import {
  cancelCaseAction,
  changeLastDateAction,
  closeCaseAction,
  completeNowAction,
  hrApproveAction,
  remindAction,
  verifyHandoverAction,
  withdrawApprovalAction,
} from "@/server/actions/offboarding.actions";
import type { FinalApproverCandidate } from "@/server/queries/offboarding.queries";
import type { ReadinessItem } from "@/server/services/offboarding/impact";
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
import { ReadinessPanel } from "./readiness-panel";
import { ApprovalDialog } from "./approval-dialog";
import { ReassignSubordinatesDialog } from "./reassign-subordinates-dialog";
import {
  SkipRequirementDialog,
  type SkipRequirementTarget,
} from "./skip-requirement-dialog";
import { ClearanceHrPanel } from "./clearance-hr-panel";
import {
  InterviewHrPanel,
  type HrExitInterviewData,
} from "./interview-hr-panel";
import { CaseTimeline, type TimelineEventItem } from "./case-timeline";
import { OffboardingDocumentPreview } from "./document-preview";
import { dispatchNotificationRefresh } from "@/components/shell/notification-bell";
import type { HandoverItemData } from "./handover-table";
import type { ClearanceItemRow } from "./clearance-list";
import type { MyOffboardingDocumentData } from "./my-offboarding-view";

export interface HrCaseDetailData {
  id: string;
  type: string;
  template: string;
  status: string;
  managerSkipped: boolean;
  managerObjectionNote: string | null;
  hasServiceBond: boolean;
  approvalMode: string | null;
  submittedAt: string;
  requestedLastDate: string;
  reasonNote: string;
  noticeWaiverReason: string | null;
  handoverSkippedReason: string | null;
  feedbackLearning: string | null;
  feedbackImprovement: string | null;
  feedbackSkippedReason: string | null;
  interviewSkippedReason: string | null;
  finalApprovalNote: string | null;
  finalApprovedAt: string | null;
  exitAppliedAt: string | null;
  completedAt: string | null;
  employee: {
    id: string;
    employeeNo: string;
    fullName: string;
    joinDate: string;
    departmentName: string | null;
    positionTitle: string | null;
  };
  approverManager: { id: string; fullName: string } | null;
  finalApprover: { id: string; fullName: string } | null;
  handoverItems: HandoverItemData[];
  clearanceItems: ClearanceItemRow[];
  documents: MyOffboardingDocumentData[];
  events: TimelineEventItem[];
  exitInterview: HrExitInterviewData | null;
}

export interface HrCaseDetailProps {
  caseData: HrCaseDetailData;
  readiness: {
    ready: boolean;
    blocking: ReadinessItem[];
    warnings: ReadinessItem[];
  };
  approverCandidates: FinalApproverCandidate[];
  defaultApproverId: string | null;
  minLastDate: string;
  initialTab?: string;
  isCurrentUserManager?: boolean;
}

type HrTabKey =
  | "ringkasan"
  | "serah-terima"
  | "fasilitas"
  | "exit-interview"
  | "dokumen"
  | "riwayat";

const HR_TABS: ReadonlyArray<{
  key: HrTabKey;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: "ringkasan", label: "Ringkasan", Icon: FileText },
  { key: "serah-terima", label: "Serah Terima", Icon: ClipboardList },
  { key: "fasilitas", label: "Fasilitas", Icon: Laptop },
  { key: "exit-interview", label: "Exit Interview", Icon: MessageSquareText },
  { key: "dokumen", label: "Dokumen", Icon: Upload },
  { key: "riwayat", label: "Riwayat", Icon: History },
];

function parseInitialTab(tab?: string): HrTabKey {
  if (
    tab === "ringkasan" ||
    tab === "serah-terima" ||
    tab === "fasilitas" ||
    tab === "exit-interview" ||
    tab === "dokumen" ||
    tab === "riwayat"
  ) {
    return tab;
  }
  return "ringkasan";
}

export function HrCaseDetail({
  caseData,
  readiness,
  approverCandidates,
  defaultApproverId,
  minLastDate,
  initialTab,
  isCurrentUserManager = false,
}: HrCaseDetailProps) {
  const router = useRouter();
  const dialogId = useId();
  const lastRefreshRef = useRef(0);

  const [activeTab, setActiveTab] = useState<HrTabKey>(parseInitialTab(initialTab));
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  // Persetujuan HR (PENDING_HR -> IN_PROGRESS)
  const [selectedTemplate, setSelectedTemplate] = useState<"EMPLOYEE" | "CONSULTANT">(
    caseData.template === "CONSULTANT" ? "CONSULTANT" : "EMPLOYEE",
  );
  const [serviceBondFlag, setServiceBondFlag] = useState(caseData.hasServiceBond);

  // Dialog-dialog HR
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [skipTarget, setSkipTarget] = useState<SkipRequirementTarget | null>(null);
  const [changeDateOpen, setChangeDateOpen] = useState(false);
  const [newLastDate, setNewLastDate] = useState(caseData.requestedLastDate.slice(0, 10));
  const [changeDateReason, setChangeDateReason] = useState("");
  const [changeDateWaiver, setChangeDateWaiver] = useState("");
  const [changeDateError, setChangeDateError] = useState<string | null>(null);

  const [completeNowOpen, setCompleteNowOpen] = useState(false);
  const [completeNowNote, setCompleteNowNote] = useState("");

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [uploadCategory, setUploadCategory] = useState<"RESIGN_LETTER" | "HANDOVER" | "OTHER">(
    "OTHER",
  );
  const [isUploading, setIsUploading] = useState(false);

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

  const isClosed =
    caseData.status === "COMPLETED" ||
    caseData.status === "CANCELLED" ||
    caseData.status === "REJECTED";
  const canEditOperational =
    caseData.status === "IN_PROGRESS" ||
    caseData.status === "PENDING_APPROVAL" ||
    caseData.status === "APPROVED";

  const handleHrApprove = () => {
    startTransition(async () => {
      const res = await hrApproveAction({
        caseId: caseData.id,
        template: selectedTemplate,
        hasServiceBond: serviceBondFlag,
      });
      if (!res.success) {
        showToast("error", res.message || "Gagal menyetujui pengajuan.");
        return;
      }
      showToast(
        "success",
        "Pengajuan diterima HR. Checklist fasilitas otomatis terbentuk dan tugas IT telah dikirim.",
      );
      router.refresh();
    });
  };

  const handleRemind = () => {
    startTransition(async () => {
      const res = await remindAction({ caseId: caseData.id });
      if (!res.success) {
        showToast("error", res.message || "Gagal mengirim pengingat.");
        return;
      }
      showToast("success", "Pengingat telah dikirim ke pihak yang sedang ditunggu.");
      dispatchNotificationRefresh();
      router.refresh();
    });
  };

  const handleWithdrawApproval = () => {
    startTransition(async () => {
      const res = await withdrawApprovalAction({ caseId: caseData.id });
      if (!res.success) {
        showToast("error", res.message || "Gagal menarik kembali pengajuan pengesahan.");
        return;
      }
      showToast("success", "Pengajuan pengesahan ditarik kembali ke tahap Sedang Diproses.");
      router.refresh();
    });
  };

  const handleCompleteNow = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await completeNowAction({
        caseId: caseData.id,
        note: completeNowNote.trim() || undefined,
      });
      if (!res.success) {
        showToast("error", res.message || "Gagal menonaktifkan karyawan sekarang.");
        return;
      }
      setCompleteNowOpen(false);
      setCompleteNowNote("");
      showToast("success", "Akses karyawan dinonaktifkan dan kasus diperbarui.");
      router.refresh();
    });
  };

  const handleCloseCase = () => {
    startTransition(async () => {
      const res = await closeCaseAction({ caseId: caseData.id });
      if (!res.success) {
        showToast("error", res.message || "Kasus belum dapat ditutup.");
        return;
      }
      showToast("success", "Kasus offboarding resmi ditutup (Selesai).");
      router.refresh();
    });
  };

  const handleChangeDateSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setChangeDateError(null);
    if (!newLastDate) {
      setChangeDateError("Pilih tanggal terakhir bekerja yang baru.");
      return;
    }
    if (changeDateReason.trim().length < 5) {
      setChangeDateError("Alasan perubahan tanggal minimal 5 karakter.");
      return;
    }
    const needsWaiver = caseData.type === "RESIGNATION" && newLastDate < minLastDate;
    if (needsWaiver && changeDateWaiver.trim().length < 5) {
      setChangeDateError("Alasan pengecualian 30 hari minimal 5 karakter.");
      return;
    }

    startTransition(async () => {
      const res = await changeLastDateAction({
        caseId: caseData.id,
        newLastDate,
        reason: changeDateReason.trim(),
        waiverReason: needsWaiver ? changeDateWaiver.trim() : undefined,
      });
      if (!res.success) {
        setChangeDateError(res.message || "Gagal mengubah tanggal terakhir bekerja.");
        return;
      }
      setChangeDateOpen(false);
      setChangeDateReason("");
      setChangeDateWaiver("");
      showToast("success", "Tanggal terakhir bekerja berhasil diperbarui.");
      router.refresh();
    });
  };

  const handleCancelSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCancelError(null);
    if (cancelReason.trim().length < 5) {
      setCancelError("Tuliskan alasan pembatalan minimal 5 karakter.");
      return;
    }
    startTransition(async () => {
      const res = await cancelCaseAction({ caseId: caseData.id, reason: cancelReason.trim() });
      if (!res.success) {
        setCancelError(res.message || "Gagal membatalkan kasus.");
        return;
      }
      setCancelOpen(false);
      setCancelReason("");
      showToast("success", "Kasus offboarding dibatalkan.");
      router.refresh();
    });
  };

  const handleHrVerifyHandover = (itemId: string) => {
    startTransition(async () => {
      const res = await verifyHandoverAction({ itemId, decision: "VERIFY" });
      if (!res.success) {
        showToast("error", res.message || "Gagal memverifikasi baris serah terima.");
        return;
      }
      showToast("success", "Baris serah terima diverifikasi oleh HR.");
      router.refresh();
    });
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    if (file.size > 5 * 1024 * 1024) {
      showToast("error", "Ukuran berkas melebihi 5 MB.");
      return;
    }
    setIsUploading(true);
    try {
      const fd = new FormData();
      fd.append("caseId", caseData.id);
      fd.append("category", uploadCategory);
      fd.append("file", file);
      const resp = await fetch("/api/offboarding/documents", { method: "POST", body: fd });
      const data = (await resp.json()) as { success?: boolean; message?: string };
      if (!resp.ok || !data.success) {
        showToast("error", data.message || "Berkas gagal diunggah.");
      } else {
        showToast("success", "Dokumen berhasil diunggah.");
        router.refresh();
      }
    } catch {
      showToast("error", "Koneksi terputus saat mengunggah dokumen.");
    } finally {
      setIsUploading(false);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % HR_TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + HR_TABS.length) % HR_TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = HR_TABS.length - 1;
    else return;
    e.preventDefault();
    const nextTab = HR_TABS[nextIdx];
    if (nextTab) {
      setActiveTab(nextTab.key);
      document.getElementById(`hr-tab-${nextTab.key}`)?.focus();
    }
  };

  const guidance = nextStepFor(
    { status: caseData.status, exitAppliedAt: caseData.exitAppliedAt },
    "HR",
  );
  const interviewerOptions = approverCandidates.map((c) => ({
    id: c.id,
    fullName: c.fullName,
    employeeNo: c.employeeNo,
  }));

  return (
    <div className="max-w-6xl mx-auto w-full space-y-6">
      <div>
        <Link
          href="/offboarding"
          className="inline-flex min-h-[36px] items-center gap-1.5 text-xs sm:text-sm font-semibold text-slate-600 hover:text-[#102E50]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Daftar Offboarding</span>
        </Link>
      </div>

      {/* Header Identitas & Aksi Utama */}
      <header className="rounded-2xl border border-[#dee9fc] bg-white p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <OffboardingStatusBadge status={caseData.status} />
              <OffboardingTypeBadge type={caseData.type} />
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                Versi {caseData.template === "CONSULTANT" ? "Konsultan" : "Karyawan"}
              </span>
              {caseData.hasServiceBond && (
                <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                  Ikatan Dinas
                </span>
              )}
            </div>
            <h1 className="font-heading text-xl sm:text-2xl font-bold text-[#102E50]">
              {caseData.employee.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">
              {caseData.employee.employeeNo} · {caseData.employee.departmentName ?? "-"} ·{" "}
              {caseData.employee.positionTitle ?? "-"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`/api/offboarding/${caseData.id}/pdf?type=clearance`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>PDF Exit Clearance</span>
            </a>
            <a
              href={`/api/offboarding/${caseData.id}/pdf?type=interview`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>PDF Exit Interview</span>
            </a>
            {["PENDING_MANAGER", "IN_PROGRESS", "PENDING_APPROVAL"].includes(caseData.status) && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleRemind}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#102E50] bg-white px-3.5 py-2 text-xs font-semibold text-[#102E50] hover:bg-[#f0f5ff] cursor-pointer"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                <span>Ingatkan</span>
              </button>
            )}
            {!isClosed && (
              <button
                type="button"
                onClick={() => {
                  setChangeDateError(null);
                  setChangeDateOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Calendar className="h-4 w-4" aria-hidden="true" />
                <span>Ubah tanggal</span>
              </button>
            )}
            {!isClosed && caseData.status !== "APPROVED" && (
              <button
                type="button"
                onClick={() => {
                  setCancelError(null);
                  setCancelOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-[#A8281C] hover:bg-red-100 cursor-pointer"
              >
                <Ban className="h-4 w-4" aria-hidden="true" />
                <span>Batalkan</span>
              </button>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border-t border-slate-100 pt-3 text-xs sm:text-sm">
          <div>
            <dt className="text-slate-500">Tanggal Terakhir Bekerja</dt>
            <dd className="font-semibold text-slate-900 mt-0.5">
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
            <dt className="text-slate-500">Pengesahan Akhir</dt>
            <dd className="font-semibold text-slate-900 mt-0.5">
              {caseData.approvalMode === "HR_DIRECT"
                ? "Disahkan langsung oleh HR"
                : caseData.finalApprover?.fullName ?? "-"}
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
          if (tab === "serah-terima" || tab === "fasilitas" || tab === "exit-interview" || tab === "ringkasan") {
            setActiveTab(tab);
          }
        }}
      />

      {caseData.status === "PENDING_MANAGER" && isCurrentUserManager && (
        <section
          aria-label="Pintasan tinjauan atasan langsung"
          className="rounded-2xl border border-[#F2AF3E]/60 bg-amber-50/75 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="space-y-1 min-w-0">
            <p className="text-sm font-bold text-[#102E50]">
              Anda tercatat sebagai atasan langsung pada pengajuan ini
            </p>
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              Konfirmasi pengajuan atau pencatatan keberatan atasan dilakukan terlebih dahulu di
              halaman Persetujuan Offboarding sebelum diproses lebih lanjut oleh HR.
            </p>
          </div>
          <Link
            href={`/persetujuan-offboarding/${caseData.id}`}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#102E50] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#193d68] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102E50] transition-colors"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Tinjau &amp; Konfirmasi sebagai Atasan</span>
          </Link>
        </section>
      )}

      {/* Tabs HR */}
      <div className="rounded-2xl border border-[#dee9fc] bg-white overflow-hidden">
        <div
          role="tablist"
          aria-label="Navigasi detail kasus HR"
          className="flex overflow-x-auto border-b border-slate-200 bg-[#f8faff] px-2 pt-2 gap-1"
        >
          {HR_TABS.map((tab, idx) => {
            const isSelected = activeTab === tab.key;
            const Icon = tab.Icon;
            return (
              <button
                key={tab.key}
                id={`hr-tab-${tab.key}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`hr-panel-${tab.key}`}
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
          {/* TAB: RINGKASAN */}
          {activeTab === "ringkasan" && (
            <div
              id="hr-panel-ringkasan"
              role="tabpanel"
              aria-labelledby="hr-tab-ringkasan"
              className="space-y-6"
            >
              {/* Aksi Tahap PENDING_HR: Setujui & Mulai */}
              {caseData.status === "PENDING_HR" && (
                <section className="rounded-2xl border border-[#102E50]/25 bg-[#f8faff] p-5 space-y-4">
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-[#102E50]">
                      Terima Pengajuan & Mulai Proses Offboarding
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600">
                      Menyetujui tahap ini akan otomatis membentuk daftar aset, kredensial IT, dan
                      akun kerja, serta membuka formulir serah terima dan exit interview bagi
                      karyawan.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label htmlFor="hr-approve-tpl" className="block text-xs font-semibold text-slate-800">
                        Versi Formulir Serah Terima
                      </label>
                      <select
                        id="hr-approve-tpl"
                        value={selectedTemplate}
                        onChange={(e) =>
                          setSelectedTemplate(e.target.value as "EMPLOYEE" | "CONSULTANT")
                        }
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
                      >
                        <option value="EMPLOYEE">Versi Karyawan (User Terkait)</option>
                        <option value="CONSULTANT">Versi Konsultan (Nama Project & Project Leader)</option>
                      </select>
                    </div>

                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={serviceBondFlag}
                          onChange={(e) => setServiceBondFlag(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-[#102E50]"
                        />
                        <span>Tandai memiliki ikatan dinas</span>
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleHrApprove}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#102E50] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
                    >
                      {isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>Setujui & mulai offboarding</span>
                    </button>
                  </div>
                </section>
              )}

              {/* Panel Siap / Belum & Peringatan Dampak */}
              {!isClosed && (
                <ReadinessPanel
                  ready={readiness.ready}
                  blocking={readiness.blocking}
                  warnings={readiness.warnings}
                  onNavigateTab={(t) => setActiveTab(t)}
                  onReassignSubordinates={() => setReassignOpen(true)}
                />
              )}

              {/* Panel Aksi Pengesahan / Penutupan */}
              {caseData.status === "IN_PROGRESS" && (
                <section className="rounded-2xl border border-[#dee9fc] bg-[#f8faff] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-bold text-[#102E50]">
                      Pengesahan Offboarding
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600">
                      {readiness.ready
                        ? "Seluruh kelengkapan siap. Ajukan ke pengesah akhir atau sahkan langsung oleh HR."
                        : "Tombol pengesahan baru aktif setelah seluruh syarat pada panel di atas terpenuhi atau dilewati dengan alasan."}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!readiness.ready}
                    title={
                      !readiness.ready
                        ? "Lengkapi atau lewati seluruh syarat yang masih tersisa terlebih dahulu"
                        : undefined
                    }
                    onClick={() => setApprovalOpen(true)}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#102E50] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                    <span>Ajukan pengesahan / Sahkan</span>
                  </button>
                </section>
              )}

              {caseData.status === "PENDING_APPROVAL" && (
                <section className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-bold text-indigo-950">
                      Menunggu Pengesahan dari {caseData.finalApprover?.fullName ?? "Pengesah Akhir"}
                    </h2>
                    <p className="text-xs sm:text-sm text-indigo-900/80">
                      Tarik kembali pengajuan apabila masih ada data yang perlu diperbarui HR.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleWithdrawApproval}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border border-indigo-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-indigo-900 hover:bg-indigo-100 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Tarik kembali pengajuan</span>
                  </button>
                </section>
              )}

              {caseData.status === "APPROVED" && (
                <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-bold text-emerald-950">
                      {caseData.exitAppliedAt
                        ? "Akses sudah dicabut; siap ditutup setelah lengkap"
                        : "Penonaktifan Otomatis Terjadwal"}
                    </h2>
                    <p className="text-xs sm:text-sm text-emerald-900">
                      {caseData.exitAppliedAt
                        ? "Akun login karyawan telah dinonaktifkan. Tutup kasus apabila seluruh kelengkapan sudah terpenuhi."
                        : `Akses akun karyawan akan dinonaktifkan otomatis sehari setelah ${formatOffboardingDate(caseData.requestedLastDate)}.`}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!caseData.exitAppliedAt ? (
                      <button
                        type="button"
                        onClick={() => setCompleteNowOpen(true)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#A8281C] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#8c2016] cursor-pointer"
                      >
                        <Power className="h-4 w-4" aria-hidden="true" />
                        <span>Nonaktifkan sekarang</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!readiness.ready || isPending}
                        title={
                          !readiness.ready
                            ? "Lengkapi atau lewati syarat yang masih tersisa sebelum menutup kasus"
                            : undefined
                        }
                        onClick={handleCloseCase}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        <span>Tutup kasus (Selesai)</span>
                      </button>
                    )}
                  </div>
                </section>
              )}

              {/* Alasan & Catatan */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                    Alasan Singkat & Pengecualian
                  </h3>
                  <p className="text-sm text-slate-800 whitespace-pre-wrap">{caseData.reasonNote}</p>
                  {caseData.noticeWaiverReason && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                      <strong>Pengecualian 30 hari:</strong> {caseData.noticeWaiverReason}
                    </p>
                  )}
                  {caseData.managerObjectionNote && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                      <strong>Catatan keberatan atasan:</strong> {caseData.managerObjectionNote}
                    </p>
                  )}
                </div>

                {/* Umpan Balik Karyawan */}
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                      Umpan Balik Karyawan
                    </h3>
                    {canEditOperational &&
                      !caseData.feedbackSkippedReason &&
                      (!caseData.feedbackLearning || !caseData.feedbackImprovement) && (
                        <button
                          type="button"
                          onClick={() => setSkipTarget("FEEDBACK")}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#102E50] hover:underline cursor-pointer"
                        >
                          <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Lewati dengan alasan</span>
                        </button>
                      )}
                  </div>

                  {caseData.feedbackSkippedReason ? (
                    <p className="text-xs text-slate-600 italic">
                      Dilewati oleh HR: {caseData.feedbackSkippedReason}
                    </p>
                  ) : (
                    <div className="space-y-2 text-xs sm:text-sm">
                      <div>
                        <p className="text-xs font-semibold text-slate-500">Pembelajaran:</p>
                        <p className="text-slate-800 whitespace-pre-wrap">
                          {caseData.feedbackLearning || "Belum diisi."}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-500">Masukan peningkatan:</p>
                        <p className="text-slate-800 whitespace-pre-wrap">
                          {caseData.feedbackImprovement || "Belum diisi."}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: SERAH TERIMA */}
          {activeTab === "serah-terima" && (
            <div
              id="hr-panel-serah-terima"
              role="tabpanel"
              aria-labelledby="hr-tab-serah-terima"
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[#102E50]">
                  Serah Terima Pekerjaan (
                  {caseData.template === "CONSULTANT" ? "Versi Konsultan" : "Versi Karyawan"})
                </h3>
                {canEditOperational && !caseData.handoverSkippedReason && (
                  <button
                    type="button"
                    onClick={() => setSkipTarget("HANDOVER")}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tidak ada serah terima</span>
                  </button>
                )}
              </div>

              {caseData.handoverSkippedReason ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  <p className="font-semibold text-slate-900">
                    Ditandai tidak ada serah terima oleh HR
                  </p>
                  <p className="text-xs sm:text-sm mt-1">Alasan: {caseData.handoverSkippedReason}</p>
                </div>
              ) : caseData.handoverItems.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-600">
                  Belum ada baris serah terima dari karyawan.
                </p>
              ) : (
                <ul className="space-y-3">
                  {caseData.handoverItems.map((item) => (
                    <li
                      key={item.id}
                      className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">{item.subject}</p>
                          {caseData.template === "CONSULTANT" && item.projectLeader && (
                            <p className="text-xs text-slate-600">
                              Project Leader: {item.projectLeader}
                            </p>
                          )}
                        </div>
                        <span className="rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                          {handoverStatusLabel(item.status)}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap">
                        {item.jobDesc}
                      </p>
                      <p className="text-xs text-slate-500">
                        Penerima: {item.receiver?.fullName ?? "-"}
                        {item.outputLocation ? ` · Lokasi: ${item.outputLocation}` : ""}
                      </p>
                      {canEditOperational && item.status === "SUBMITTED" && (
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleHrVerifyHandover(item.id)}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Verifikasi oleh HR</span>
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* TAB: FASILITAS */}
          {activeTab === "fasilitas" && (
            <div id="hr-panel-fasilitas" role="tabpanel" aria-labelledby="hr-tab-fasilitas">
              <ClearanceHrPanel
                caseId={caseData.id}
                items={caseData.clearanceItems}
                canManage={canEditOperational}
                onNotify={showToast}
              />
            </div>
          )}

          {/* TAB: EXIT INTERVIEW */}
          {activeTab === "exit-interview" && (
            <div
              id="hr-panel-exit-interview"
              role="tabpanel"
              aria-labelledby="hr-tab-exit-interview"
            >
              <InterviewHrPanel
                caseId={caseData.id}
                interview={caseData.exitInterview}
                skippedReason={caseData.interviewSkippedReason}
                canManage={canEditOperational}
                interviewerOptions={interviewerOptions}
                onOpenSkip={() => setSkipTarget("INTERVIEW")}
                onNotify={showToast}
              />
            </div>
          )}

          {/* TAB: DOKUMEN */}
          {activeTab === "dokumen" && (
            <div
              id="hr-panel-dokumen"
              role="tabpanel"
              aria-labelledby="hr-tab-dokumen"
              className="space-y-5"
            >
              {!isClosed && (
                <div className="rounded-xl border border-slate-200 bg-[#f8faff] p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <select
                    aria-label="Kategori dokumen"
                    value={uploadCategory}
                    onChange={(e) =>
                      setUploadCategory(e.target.value as "RESIGN_LETTER" | "HANDOVER" | "OTHER")
                    }
                    className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
                  >
                    <option value="RESIGN_LETTER">Surat Pengunduran Diri</option>
                    <option value="HANDOVER">Dokumen Serah Terima</option>
                    <option value="OTHER">Dokumen Pendukung</option>
                  </select>
                  <label className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#193d68]">
                    {isUploading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{isUploading ? "Mengunggah..." : "Unggah dokumen (maks. 5 MB)"}</span>
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png,application/pdf"
                      disabled={isUploading}
                      onChange={handleUploadDoc}
                      className="sr-only"
                    />
                  </label>
                </div>
              )}

              {caseData.documents.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-sm text-slate-600">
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
          )}

          {/* TAB: RIWAYAT */}
          {activeTab === "riwayat" && (
            <div id="hr-panel-riwayat" role="tabpanel" aria-labelledby="hr-tab-riwayat">
              <CaseTimeline events={caseData.events} />
            </div>
          )}
        </div>
      </div>

      {/* Dialog Pengesahan */}
      <ApprovalDialog
        open={approvalOpen}
        caseId={caseData.id}
        employeeName={caseData.employee.fullName}
        candidates={approverCandidates}
        defaultApproverId={defaultApproverId}
        onClose={() => setApprovalOpen(false)}
        onSuccess={(msg) => showToast("success", msg)}
      />

      {/* Dialog Alihkan Semua Bawahan */}
      <ReassignSubordinatesDialog
        open={reassignOpen}
        caseId={caseData.id}
        oldManagerName={caseData.employee.fullName}
        onClose={() => setReassignOpen(false)}
        onSuccess={(msg) => {
          showToast("success", msg);
          dispatchNotificationRefresh();
          router.refresh();
        }}
      />

      {/* Dialog Lewati Syarat */}
      <SkipRequirementDialog
        caseId={caseData.id}
        target={skipTarget}
        onClose={() => setSkipTarget(null)}
        onSuccess={(msg) => showToast("success", msg)}
      />

      {/* Dialog Ubah Tanggal Terakhir */}
      {changeDateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isPending) setChangeDateOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${dialogId}-cd-title`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
          >
            <h2 id={`${dialogId}-cd-title`} className="font-heading text-lg font-bold text-[#102E50]">
              Ubah Tanggal Terakhir Bekerja
            </h2>
            <form onSubmit={handleChangeDateSubmit} className="space-y-4">
              {changeDateError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#A8281C]"
                >
                  {changeDateError}
                </div>
              )}
              <div className="space-y-1">
                <label htmlFor={`${dialogId}-ndate`} className="block text-sm font-semibold text-slate-800">
                  Tanggal Baru *
                </label>
                <input
                  id={`${dialogId}-ndate`}
                  type="date"
                  required
                  value={newLastDate}
                  onChange={(e) => setNewLastDate(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor={`${dialogId}-nreason`} className="block text-sm font-semibold text-slate-800">
                  Alasan Perubahan *
                </label>
                <textarea
                  id={`${dialogId}-nreason`}
                  rows={2}
                  required
                  value={changeDateReason}
                  onChange={(e) => setChangeDateReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              {caseData.type === "RESIGNATION" && newLastDate < minLastDate && (
                <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <label htmlFor={`${dialogId}-nwaiver`} className="block text-xs font-semibold text-amber-950">
                    Alasan Pengecualian 30 Hari (Wajib karena &lt; {formatOffboardingDate(minLastDate)}) *
                  </label>
                  <textarea
                    id={`${dialogId}-nwaiver`}
                    rows={2}
                    required
                    value={changeDateWaiver}
                    onChange={(e) => setChangeDateWaiver(e.target.value)}
                    className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-base sm:text-sm"
                  />
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setChangeDateOpen(false)}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
                >
                  {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Simpan tanggal</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dialog Nonaktifkan Sekarang */}
      {completeNowOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isPending) setCompleteNowOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${dialogId}-cn-title`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="h-5 w-5 text-[#A8281C] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <h2 id={`${dialogId}-cn-title`} className="font-heading text-lg font-bold text-[#102E50]">
                  Nonaktifkan Karyawan Sekarang?
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  Akun login dan seluruh sesi aktif {caseData.employee.fullName} akan dicabut
                  seketika, status kepegawaian diubah, dan kontrak aktif ditutup.
                </p>
              </div>
            </div>
            <form onSubmit={handleCompleteNow} className="space-y-4">
              <div className="space-y-1">
                <label htmlFor={`${dialogId}-cn-note`} className="block text-sm font-semibold text-slate-800">
                  Catatan HR (Opsional)
                </label>
                <textarea
                  id={`${dialogId}-cn-note`}
                  rows={2}
                  value={completeNowNote}
                  onChange={(e) => setCompleteNowNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCompleteNowOpen(false)}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#A8281C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8c2016] disabled:opacity-60 cursor-pointer"
                >
                  {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Nonaktifkan sekarang</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dialog Batalkan Kasus */}
      {cancelOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isPending) setCancelOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${dialogId}-cxl-title`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
          >
            <h2 id={`${dialogId}-cxl-title`} className="font-heading text-lg font-bold text-[#102E50]">
              Batalkan Kasus Offboarding?
            </h2>
            <form onSubmit={handleCancelSubmit} className="space-y-4">
              {cancelError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#A8281C]"
                >
                  {cancelError}
                </div>
              )}
              <div className="space-y-1">
                <label htmlFor={`${dialogId}-cxl-reason`} className="block text-sm font-semibold text-slate-800">
                  Alasan Pembatalan *
                </label>
                <textarea
                  id={`${dialogId}-cxl-reason`}
                  rows={3}
                  required
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelOpen(false)}
                  className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Kembali
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#A8281C] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8c2016] disabled:opacity-60 cursor-pointer"
                >
                  {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Batalkan kasus</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
