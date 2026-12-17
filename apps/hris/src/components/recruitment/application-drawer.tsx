"use client";

import React, { useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  X,
  UserPlus,
  ExternalLink,
  FileText,
  Download,
  CalendarPlus,
  Mail,
  Save,
  Clock,
  CheckCircle2,
  Ban,
  Eye,
} from "lucide-react";
import {
  APPLICATION_BOARD_STAGES,
  APPLICATION_STAGE_BADGE_MAP,
  DEFAULT_REJECTION_REASONS,
  RecruitmentEmailTemplates,
  TalentEmailReplyMode,
  interpolateRecruitmentTemplate,
} from "@/lib/recruitment-constants";
import { TalentEmailReplySelector } from "../shared/talent-email-reply-selector";
import {
  APPLICATION_STAGE_LABELS,
  CANDIDATE_DOC_CATEGORY_LABELS,
  CandidateDocCategory,
} from "@/lib/talent-pool-constants";
import { formatAuditActionLabel } from "@pspk/shared";
import { getEducationLevelLabel } from "@/lib/enum-labels";
import type {
  ApplicationDetailData,
  InterviewerOption,
} from "@/server/queries/recruitment.queries";
import {
  fetchApplicationDetailAction,
  changeApplicationStageAction,
  updateApplicationNotesAction,
  scheduleInterviewAction,
  sendApplicationEmailAction,
  assignApplicationReviewerAction,
} from "@/server/actions/recruitment.actions";
import { RECRUITMENT_COPY } from "./copy";

interface ApplicationDrawerProps {
  applicationId: string;
  canManage: boolean;
  canReviewAssigned: boolean;
  canCreateEmployee: boolean;
  canAccessTalentPool: boolean;
  emailTemplates: RecruitmentEmailTemplates;
  contactEmail: string;
  currentEmployeeId?: string | null;
  currentUserEmail?: string;
  currentUserName?: string;
  interviewerOptions: InterviewerOption[];
  onClose: () => void;
  onUpdated: () => void;
  onMarkedRead?: (applicationId: string) => void;
  onNotify: (type: "success" | "error", msg: string) => void;
}

function formatDateTimeId(dateInput: Date | string | null): string {
  if (!dateInput) return "-";
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function ApplicationDrawer({
  applicationId,
  canManage,
  canReviewAssigned,
  canCreateEmployee,
  canAccessTalentPool,
  emailTemplates,
  contactEmail,
  currentEmployeeId = null,
  currentUserEmail = "",
  currentUserName = "",
  interviewerOptions,
  onClose,
  onUpdated,
  onMarkedRead,
  onNotify,
}: ApplicationDrawerProps) {
  const uid = useId();
  const [detail, setDetail] = useState<ApplicationDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    id: string;
    title: string;
    fileName: string;
    fileKey: string;
    mimeType: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Rejection inline box
  const [pendingRejectStage, setPendingRejectStage] = useState(false);
  const [outcomeReason, setOutcomeReason] = useState<string>(DEFAULT_REJECTION_REASONS[0]);

  // Internal Notes
  const [notesDraft, setNotesDraft] = useState("");

  // Assigned Reviewer (Atasan Peninjau / Penguji)
  const [reviewerDraftId, setReviewerDraftId] = useState("");

  // Interview scheduling
  const [showInterviewForm, setShowInterviewForm] = useState(false);
  const [interviewAt, setInterviewAt] = useState("");
  const [interviewerId, setInterviewerId] = useState(interviewerOptions[0]?.id || "");
  const [interviewNotes, setInterviewNotes] = useState("");
  const [interviewScore, setInterviewScore] = useState("");

  // Email Composer
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [emailTemplateKey, setEmailTemplateKey] = useState<
    "received" | "interview" | "rejected" | "outreach" | "custom"
  >("interview");
  const [emailReplyToMode, setEmailReplyToMode] =
    useState<TalentEmailReplyMode>("ORGANIZATION_HR");
  const [emailSubject, setEmailSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const emailSectionRef = useRef<HTMLElement | null>(null);

  const loadDetail = async (id: string) => {
    setLoading(true);
    setLoadError(null);
    const res = await fetchApplicationDetailAction(id);
    if (!res.ok) {
      setLoadError(res.error);
      setLoading(false);
      return;
    }
    setDetail(res.data);
    setNotesDraft(res.data.internalNotes || "");
    setReviewerDraftId(res.data.assignedReviewer?.id || "");
    if (res.data.assignedReviewer?.id) {
      setInterviewerId(res.data.assignedReviewer.id);
    }
    setLoading(false);
  };

  useEffect(() => {
    let active = true;
    fetchApplicationDetailAction(applicationId).then((res) => {
      if (!active) return;
      if (!res.ok) {
        setLoadError(res.error);
      } else {
        setDetail(res.data);
        setNotesDraft(res.data.internalNotes || "");
        setReviewerDraftId(res.data.assignedReviewer?.id || "");
        if (res.data.assignedReviewer?.id) {
          setInterviewerId(res.data.assignedReviewer.id);
        }
        onMarkedRead?.(applicationId);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [applicationId, onMarkedRead]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (previewDoc) {
        setPreviewDoc(null);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previewDoc, onClose]);

  const applyEmailTemplate = (
    key: "received" | "interview" | "rejected" | "outreach" | "custom",
    app: ApplicationDetailData,
    modeOverride?: TalentEmailReplyMode,
    interviewOverride?: ApplicationDetailData["interviews"][number] | null,
  ) => {
    setEmailTemplateKey(key);
    if (key === "custom") return;
    const activeMode = modeOverride ?? emailReplyToMode;
    const targetInterview = interviewOverride ?? app.interviews[0];
    const tpl = emailTemplates[key];
    const vars = {
      nama: app.candidate.fullName,
      posisi: app.jobOpening.title,
      tanggal: targetInterview ? formatDateTimeId(targetInterview.scheduledAt) : undefined,
      lokasi: targetInterview?.notes || undefined,
      kontak:
        activeMode === "SENDER_PERSONAL" && currentUserEmail
          ? currentUserEmail
          : contactEmail,
      namaPengirim:
        activeMode === "SENDER_PERSONAL"
          ? currentUserName || currentUserEmail || "Tim HR PSPK"
          : "Tim HR PSPK",
    };
    setEmailSubject(interpolateRecruitmentTemplate(tpl.subject, vars));
    setEmailBody(interpolateRecruitmentTemplate(tpl.body, vars));
  };

  const handleOpenInterviewEmail = (iv: ApplicationDetailData["interviews"][number]) => {
    if (!detail || detail.candidate.doNotContact) return;
    applyEmailTemplate("interview", detail, undefined, iv);
    setShowEmailForm(true);
    requestAnimationFrame(() => {
      emailSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  };

  const canOperateSelection =
    canManage ||
    (canReviewAssigned &&
      Boolean(currentEmployeeId && detail?.assignedReviewer?.id === currentEmployeeId));

  const handleAssignReviewer = () => {
    if (!detail) return;
    startTransition(async () => {
      const res = await assignApplicationReviewerAction({
        applicationId: detail.id,
        reviewerId: reviewerDraftId || null,
        moveToScreeningIfApplied: true,
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onNotify(
        "success",
        res.data.assignedReviewerName
          ? `Pelamar ditugaskan kepada ${res.data.assignedReviewerName}.`
          : "Penugasan atasan peninjau dilepas.",
      );
      await loadDetail(detail.id);
      onUpdated();
    });
  };

  const handleStageSelect = (nextStage: string) => {
    if (!detail) return;
    if (nextStage === "REJECTED") {
      setOutcomeReason(detail.outcomeReason || DEFAULT_REJECTION_REASONS[0]);
      setPendingRejectStage(true);
      return;
    }

    setPendingRejectStage(false);
    startTransition(async () => {
      const res = await changeApplicationStageAction({
        applicationId: detail.id,
        stage: nextStage as "APPLIED",
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onNotify(
        "success",
        `Tahap seleksi diubah menjadi ${APPLICATION_STAGE_LABELS[nextStage] || nextStage}.`,
      );
      await loadDetail(detail.id);
      onUpdated();
    });
  };

  const handleConfirmReject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    startTransition(async () => {
      const res = await changeApplicationStageAction({
        applicationId: detail.id,
        stage: "REJECTED",
        outcomeReason: outcomeReason.trim(),
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      setPendingRejectStage(false);
      onNotify("success", "Lamaran dipindahkan ke Tidak Lanjut. Profil tetap ada di Arsip CV.");
      await loadDetail(detail.id);
      onUpdated();
    });
  };

  const handleSaveNotes = () => {
    if (!detail) return;
    startTransition(async () => {
      const res = await updateApplicationNotesAction({
        applicationId: detail.id,
        internalNotes: notesDraft.trim() || null,
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onNotify("success", "Catatan seleksi HR disimpan.");
      await loadDetail(detail.id);
    });
  };

  const handleScheduleInterview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    startTransition(async () => {
      const res = await scheduleInterviewAction({
        applicationId: detail.id,
        scheduledAt: interviewAt,
        interviewerId,
        notes: interviewNotes.trim() || null,
        score: interviewScore !== "" ? Number(interviewScore) : null,
        moveToInterviewStage: true,
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      setShowInterviewForm(false);
      setInterviewNotes("");
      setInterviewScore("");
      onNotify("success", "Jadwal wawancara berhasil ditambahkan.");
      await loadDetail(detail.id);
      onUpdated();
    });
  };

  const handleSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    startTransition(async () => {
      const res = await sendApplicationEmailAction({
        applicationId: detail.id,
        templateKey: emailTemplateKey,
        subject: emailSubject.trim(),
        body: emailBody.trim(),
        replyToMode: emailReplyToMode,
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      setShowEmailForm(false);
      onNotify(
        "success",
        res.data.simulated
          ? "Email disimulasikan di mode dev dan dicatat ke log komunikasi."
          : "Email berhasil dikirim ke pelamar.",
      );
      await loadDetail(detail.id);
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Detail Lamaran"
    >
      <div className="bg-white w-full max-w-2xl h-full shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#102E50] font-heading truncate">
              {detail ? detail.candidate.fullName : "Memuat Lamaran..."}
            </h2>
            {detail && (
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {detail.jobOpening.title} • Dikirim {formatDateTimeId(detail.submittedAt)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {loading ? (
            <div className="py-16 text-center text-xs text-slate-500">Memuat rincian lamaran...</div>
          ) : loadError || !detail ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
              {loadError || "Data lamaran tidak ditemukan."}
            </div>
          ) : (
            <>
              {/* Stage & Actions Header */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`px-3 py-1 rounded-full border text-xs font-bold ${
                      APPLICATION_STAGE_BADGE_MAP[detail.stage] || ""
                    }`}
                  >
                    {APPLICATION_STAGE_LABELS[detail.stage] || detail.stage}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    {canAccessTalentPool && (
                      <Link
                        href={`/cv-vault?q=${encodeURIComponent(detail.candidate.email)}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#102E50] hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{RECRUITMENT_COPY.applicants.openInVault}</span>
                      </Link>
                    )}

                    {detail.candidate.linkedEmployeeId ? (
                      <Link
                        href={`/karyawan/${detail.candidate.linkedEmployeeId}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{RECRUITMENT_COPY.applicants.alreadyEmployee}</span>
                      </Link>
                    ) : (
                      canCreateEmployee && (
                        <Link
                          href={`/karyawan/baru?fromCandidateId=${detail.candidate.id}&fromApplicationId=${detail.id}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#F2AF3E] hover:bg-[#e5a230] text-[#102E50] text-xs font-bold shadow-2xs"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{RECRUITMENT_COPY.applicants.convertToEmployee}</span>
                        </Link>
                      )
                    )}
                  </div>
                </div>

                {canOperateSelection && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {APPLICATION_BOARD_STAGES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={isPending || detail.stage === st}
                        onClick={() => handleStageSelect(st)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                          detail.stage === st
                            ? "bg-[#102E50] text-white border-[#102E50]"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {APPLICATION_STAGE_LABELS[st] || st}
                      </button>
                    ))}
                  </div>
                )}

                {/* Penugasan Atasan Peninjau / Penguji */}
                <div className="pt-2 border-t border-slate-200/80 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[#102E50]">
                      Atasan Peninjau / Penguji
                    </span>
                    {detail.assignedReviewer && (
                      <span className="text-slate-500">
                        Aktif:{" "}
                        <strong className="text-[#102E50]">
                          {detail.assignedReviewer.fullName}
                        </strong>
                        {detail.assignedReviewer.positionTitle
                          ? ` (${detail.assignedReviewer.positionTitle})`
                          : ""}
                      </span>
                    )}
                  </div>
                  {canManage ? (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        aria-label="Pilih atasan peninjau"
                        value={reviewerDraftId}
                        onChange={(e) => setReviewerDraftId(e.target.value)}
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                      >
                        <option value="">— Belum ditugaskan ke atasan —</option>
                        {interviewerOptions.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.fullName}
                            {opt.positionTitle ? ` — ${opt.positionTitle}` : ""}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={
                          isPending ||
                          reviewerDraftId === (detail.assignedReviewer?.id || "")
                        }
                        onClick={handleAssignReviewer}
                        className="px-3 py-1.5 rounded-lg bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        Tugaskan Atasan
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600">
                      {detail.assignedReviewer
                        ? `Anda ditugaskan untuk meninjau & menguji pelamar ini (${detail.assignedReviewer.fullName}).`
                        : "Belum ada atasan peninjau yang ditugaskan."}
                    </p>
                  )}
                </div>

                {pendingRejectStage && (
                  <form
                    onSubmit={handleConfirmReject}
                    className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2"
                  >
                    <p className="text-xs font-bold text-[#A8281C]">
                      Alasan memindahkan ke Tidak Lanjut
                    </p>
                    <input
                      type="text"
                      required
                      value={outcomeReason}
                      onChange={(e) => setOutcomeReason(e.target.value)}
                      className="w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingRejectStage(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
                      >
                        Batal
                      </button>
                      <button
                        type="submit"
                        disabled={isPending}
                        className="px-3 py-1.5 rounded-lg bg-[#A8281C] text-white text-xs font-semibold cursor-pointer"
                      >
                        Simpan
                      </button>
                    </div>
                  </form>
                )}

                {detail.stage === "REJECTED" && detail.outcomeReason && (
                  <p className="text-xs text-[#A8281C] bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    <strong>Alasan Tidak Lanjut:</strong> {detail.outcomeReason}
                  </p>
                )}
              </div>

              {/* Profil & Jawaban Form */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Profil & Jawaban Form (v{detail.formVersion})
                </h3>
                <div className="rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Email</span>
                    <span className="font-semibold text-slate-800">{detail.candidate.email}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Telepon / WhatsApp</span>
                    <span className="font-semibold text-slate-800">
                      {detail.candidate.phone || "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Domisili</span>
                    <span className="font-semibold text-slate-800">
                      {detail.candidate.domicileCity || "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Pendidikan</span>
                    <span className="font-semibold text-slate-800">
                      {detail.candidate.highestEducation
                        ? getEducationLevelLabel(detail.candidate.highestEducation)
                        : "-"}{" "}
                      {detail.candidate.institution ? `• ${detail.candidate.institution}` : ""}
                    </span>
                  </div>
                  {typeof detail.answers.availableStartDate === "string" &&
                    detail.answers.availableStartDate && (
                      <div>
                        <span className="text-slate-400 block">Ketersediaan Bergabung</span>
                        <span className="font-semibold text-slate-800">
                          {detail.answers.availableStartDate}
                        </span>
                      </div>
                    )}
                  {typeof detail.answers.salaryExpectation === "string" &&
                    detail.answers.salaryExpectation && (
                      <div>
                        <span className="text-slate-400 block">Ekspektasi Gaji</span>
                        <span className="font-semibold text-slate-800">
                          {detail.answers.salaryExpectation}
                        </span>
                      </div>
                    )}
                </div>

                {detail.jobOpening.formSchema.customQuestions.length > 0 && (
                  <div className="space-y-2">
                    {detail.jobOpening.formSchema.customQuestions.map((q) => {
                      const customMap =
                        detail.answers.customAnswers &&
                        typeof detail.answers.customAnswers === "object"
                          ? (detail.answers.customAnswers as Record<string, unknown>)
                          : {};
                      const ans = customMap[q.id];
                      const formatted = Array.isArray(ans)
                        ? ans.join(", ")
                        : typeof ans === "string" && ans
                          ? ans
                          : "-";
                      return (
                        <div
                          key={q.id}
                          className="rounded-xl border border-slate-200 p-3 text-xs space-y-1"
                        >
                          <p className="font-semibold text-slate-700">{q.label}</p>
                          <p className="text-slate-900 whitespace-pre-line">{formatted}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Berkas Pelamar */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Berkas Pelamar ({detail.documents.length})
                </h3>
                {detail.documents.length === 0 ? (
                  <p className="text-xs text-slate-400">{RECRUITMENT_COPY.applicants.noDocuments}</p>
                ) : (
                  <div className="space-y-2">
                    {detail.documents.map((doc) => {
                      const docUrl = `/api/documents/${doc.fileKey}`;
                      const catLabel =
                        CANDIDATE_DOC_CATEGORY_LABELS[doc.category as CandidateDocCategory] ||
                        doc.category;
                      return (
                        <div
                          key={doc.id}
                          className="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <FileText className="w-4 h-4 text-[#102E50] shrink-0" />
                            <div className="min-w-0">
                              <p className="font-bold text-slate-800 truncate">{doc.title}</p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {catLabel} • {doc.fileName}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  id: doc.id,
                                  title: doc.title,
                                  fileName: doc.fileName,
                                  fileKey: doc.fileKey,
                                  mimeType: doc.mimeType,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Pratinjau</span>
                            </button>
                            <a
                              href={`${docUrl}?download=true&filename=${encodeURIComponent(doc.fileName)}`}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                              aria-label={`Unduh ${doc.fileName}`}
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Kirim Email dari Template */}
              {canOperateSelection && (
                <section ref={emailSectionRef} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Komunikasi Email
                    </h3>
                    {detail.candidate.doNotContact ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A8281C]">
                        <Ban className="w-3.5 h-3.5" />
                        Meminta tidak dihubungi lagi
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (!showEmailForm) {
                            applyEmailTemplate("interview", detail);
                          }
                          setShowEmailForm(!showEmailForm);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#102E50] hover:bg-slate-50 cursor-pointer"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        <span>{showEmailForm ? "Tutup Form Email" : "Kirim Email Template"}</span>
                      </button>
                    )}
                  </div>

                  {showEmailForm && !detail.candidate.doNotContact && (
                    <form
                      onSubmit={handleSendEmail}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          canManage
                            ? ([
                                { key: "received", label: "Konfirmasi Masuk" },
                                { key: "interview", label: "Undangan Wawancara" },
                                { key: "rejected", label: "Tidak Lanjut" },
                              ] as const)
                            : ([{ key: "interview", label: "Undangan Wawancara" }] as const)
                        ).map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => applyEmailTemplate(opt.key, detail)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                              emailTemplateKey === opt.key
                                ? "bg-[#102E50] text-white border-[#102E50]"
                                : "bg-white text-slate-600 border-slate-200"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <TalentEmailReplySelector
                        value={emailReplyToMode}
                        onChange={(mode) => {
                          setEmailReplyToMode(mode);
                          if (emailTemplateKey !== "custom") {
                            applyEmailTemplate(emailTemplateKey, detail, mode);
                          }
                        }}
                        hrEmail={contactEmail}
                        personalEmail={currentUserEmail}
                      />
                      <div className="space-y-1">
                        <label
                          htmlFor={`${uid}-email-subject`}
                          className="block text-[11px] font-semibold text-slate-700"
                        >
                          Subjek Email
                        </label>
                        <input
                          id={`${uid}-email-subject`}
                          type="text"
                          required
                          value={emailSubject}
                          onChange={(e) => setEmailSubject(e.target.value)}
                          placeholder="Subjek email..."
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <label
                          htmlFor={`${uid}-email-body`}
                          className="block text-[11px] font-semibold text-slate-700"
                        >
                          Isi Pesan
                        </label>
                        <textarea
                          id={`${uid}-email-body`}
                          rows={5}
                          required
                          value={emailBody}
                          onChange={(e) => setEmailBody(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={isPending}
                          className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#102E50] text-white text-xs font-semibold cursor-pointer"
                        >
                          {isPending ? "Mengirim..." : "Kirim Email"}
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              )}

              {/* Jadwal Wawancara */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Jadwal Wawancara ({detail.interviews.length})
                  </h3>
                  {canOperateSelection && interviewerOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowInterviewForm(!showInterviewForm)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#102E50] hover:underline cursor-pointer"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>{showInterviewForm ? "Tutup" : "Jadwalkan Wawancara"}</span>
                    </button>
                  )}
                </div>

                {showInterviewForm && (
                  <form
                    onSubmit={handleScheduleInterview}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label
                          htmlFor={`${uid}-interview-at`}
                          className="block font-semibold text-slate-700 mb-1"
                        >
                          Tanggal &amp; Jam *
                        </label>
                        <input
                          id={`${uid}-interview-at`}
                          type="datetime-local"
                          required
                          value={interviewAt}
                          onChange={(e) => setInterviewAt(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`${uid}-interviewer`}
                          className="block font-semibold text-slate-700 mb-1"
                        >
                          Pewawancara *
                        </label>
                        <select
                          id={`${uid}-interviewer`}
                          required
                          value={interviewerId}
                          onChange={(e) => setInterviewerId(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          {interviewerOptions.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.fullName}
                              {opt.positionTitle ? ` (${opt.positionTitle})` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`${uid}-interview-notes`}
                          className="block font-semibold text-slate-700 mb-1"
                        >
                          Catatan / Tautan Rapat
                        </label>
                        <input
                          id={`${uid}-interview-notes`}
                          type="text"
                          value={interviewNotes}
                          onChange={(e) => setInterviewNotes(e.target.value)}
                          placeholder="Tautan Google Meet atau catatan penilaian..."
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`${uid}-interview-score`}
                          className="block font-semibold text-slate-700 mb-1"
                        >
                          Skor (0-100)
                        </label>
                        <input
                          id={`${uid}-interview-score`}
                          type="number"
                          min={0}
                          max={100}
                          value={interviewScore}
                          onChange={(e) => setInterviewScore(e.target.value)}
                          placeholder="Opsional"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={isPending}
                        className="px-4 py-1.5 rounded-xl bg-[#102E50] text-white text-xs font-semibold cursor-pointer"
                      >
                        Simpan Jadwal
                      </button>
                    </div>
                  </form>
                )}

                {detail.interviews.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {RECRUITMENT_COPY.applicants.noInterviews}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {detail.interviews.map((iv) => (
                      <div
                        key={iv.id}
                        className="rounded-xl border border-slate-200 p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-[#102E50]">
                            {formatDateTimeId(iv.scheduledAt)}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {iv.score !== null && (
                              <span className="px-2 py-0.5 rounded-full bg-purple-50 text-purple-800 font-bold text-[10px]">
                                Skor: {iv.score}
                              </span>
                            )}
                            {canOperateSelection && !detail.candidate.doNotContact && (
                              <button
                                type="button"
                                onClick={() => handleOpenInterviewEmail(iv)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-[#102E50] cursor-pointer"
                              >
                                <Mail className="w-3 h-3" />
                                <span>Kirim Email Undangan</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-slate-600">Pewawancara: {iv.interviewerName}</p>
                        {iv.notes && <p className="text-slate-700 pt-0.5">{iv.notes}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Catatan Internal HR */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Catatan Seleksi Internal HR
                </h3>
                <textarea
                  rows={3}
                  disabled={!canOperateSelection}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder={RECRUITMENT_COPY.applicants.notesPlaceholder}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                {canOperateSelection && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleSaveNotes}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#102E50] cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Simpan Catatan</span>
                    </button>
                  </div>
                )}
              </section>

              {/* Riwayat Perpindahan Tahap */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Riwayat Tahapan
                </h3>
                {detail.stageHistory.length === 0 ? (
                  <p className="text-xs text-slate-400">{RECRUITMENT_COPY.applicants.noHistory}</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {detail.stageHistory.map((h) => (
                      <li
                        key={h.id}
                        className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-slate-600"
                      >
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[10px] font-semibold">
                              {formatAuditActionLabel(h.action)}
                            </span>
                            <p className="font-medium text-slate-800">
                              {h.action === "PUBLIC_APPLICATION_SUBMIT"
                                ? "Lamaran dikirim melalui formulir publik"
                                : h.beforeStage
                                  ? `Tahap diubah dari ${APPLICATION_STAGE_LABELS[h.beforeStage] || h.beforeStage} ke ${APPLICATION_STAGE_LABELS[h.afterStage || ""] || h.afterStage || "-"}`
                                  : `Tahap diubah menjadi ${APPLICATION_STAGE_LABELS[h.afterStage || ""] || h.afterStage || "-"}`}
                            </p>
                          </div>
                          {h.outcomeReason && (
                            <p className="text-[11px] text-[#A8281C]">Alasan: {h.outcomeReason}</p>
                          )}
                          <p className="text-[11px] text-slate-400">
                            {formatDateTimeId(h.createdAt)} • {h.actorEmail || "Sistem"}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </div>

              {/* Inline Document Preview Modal */}
      {previewDoc && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewDoc(null);
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/75 backdrop-blur-xs sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau ${previewDoc.title}`}
        >
          <div className="bg-white w-full h-full sm:h-[90vh] sm:max-w-4xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 shrink-0">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-[#102E50] truncate">{previewDoc.title}</h4>
                <p className="text-[11px] text-slate-500 truncate">{previewDoc.fileName}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`/api/documents/${previewDoc.fileKey}?download=true&filename=${encodeURIComponent(previewDoc.fileName)}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102E50] text-white text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  aria-label="Tutup pratinjau"
                  className="p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 overflow-auto flex items-center justify-center p-2 sm:p-4">
              {previewDoc.mimeType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/documents/${previewDoc.fileKey}`}
                  alt={previewDoc.title}
                  className="max-w-full max-h-full object-contain rounded-lg shadow-sm"
                />
              ) : (
                <iframe
                  src={`/api/documents/${previewDoc.fileKey}`}
                  title={previewDoc.title}
                  className="w-full h-full rounded-lg bg-white border border-slate-200"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
