"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import {
  X,
  Mail,
  MessageCircle,
  MessageSquarePlus,
  FileText,
  Download,
  Trash2,
  Plus,
  Briefcase,
  GraduationCap,
  MapPin,
  Ban,
  ShieldAlert,
  Clock,
  UserPlus,
  Archive,
  ExternalLink,
  AlertCircle,
  Edit3,
  Building2,
} from "lucide-react";
import { formatDate } from "@pspk/shared";
import {
  TalentDetailResult,
  TalentDocumentDetail,
} from "@/server/queries/talent-pool.queries";
import {
  CANDIDATE_AVAILABILITY_LABELS,
  CANDIDATE_DOC_CATEGORIES,
  CANDIDATE_DOC_CATEGORY_LABELS,
  EMPLOYEE_DOC_CATEGORY_LABELS,
  APPLICATION_STAGE_LABELS,
  CONTACT_CHANNEL_LABELS,
  CONTACT_OUTCOME_LABELS,
  buildWhatsappUrl,
  CandidateDocCategory,
} from "@/lib/talent-pool-constants";
import { getEducationLevelLabel } from "@/lib/enum-labels";
import {
  uploadCandidateDocumentAction,
  deleteCandidateDocumentAction,
  addCandidateWorkExperienceAction,
  deleteCandidateWorkExperienceAction,
  updateCandidateAvailabilityAction,
  extendCandidateRetentionAction,
  archiveCandidateAction,
  purgeCandidatePermanentAction,
  toggleDoNotContactAction,
} from "@/server/actions/talent-pool.actions";
import { ContactDialog } from "./contact-dialog";
import { CV_VAULT_COPY } from "./copy";

interface TalentDetailDrawerProps {
  detail: TalentDetailResult | null;
  isLoading: boolean;
  contactEmail?: string;
  currentUserEmail?: string;
  onClose: () => void;
  onRefresh: () => void;
  onOpenEdit: (detail: TalentDetailResult) => void;
  onNotify: (type: "success" | "error", text: string) => void;
}

function pickInitialDocument(documents: TalentDocumentDetail[]): TalentDocumentDetail | null {
  if (documents.length === 0) return null;
  return (
    documents.find((d) => d.category === "CV" && d.mimeType === "application/pdf") ??
    documents.find((d) => d.category === "CV") ??
    documents[0] ??
    null
  );
}

function formatDurationLabel(
  startDate: Date | string | null,
  endDate: Date | string | null,
  isCurrent: boolean,
  nowMs: number,
): string {
  if (!startDate) return "";
  const start = new Date(startDate);
  const end = isCurrent ? new Date(nowMs) : endDate ? new Date(endDate) : null;
  if (Number.isNaN(start.getTime()) || !end || Number.isNaN(end.getTime())) return "";
  const totalMonths = Math.max(
    1,
    (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1,
  );
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  if (years > 0 && months > 0) return `${years} thn ${months} bln`;
  if (years > 0) return `${years} thn`;
  return `${months} bln`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TalentDetailDrawer({
  detail,
  isLoading,
  contactEmail = "hr@pspk.id",
  currentUserEmail = "",
  onClose,
  onRefresh,
  onOpenEdit,
  onNotify,
}: TalentDetailDrawerProps) {
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const [prevDetailId, setPrevDetailId] = useState<string | null>(detail?.id ?? null);
  const [mobilePanel, setMobilePanel] = useState<"career" | "documents">("career");

  if ((detail?.id ?? null) !== prevDetailId) {
    setPrevDetailId(detail?.id ?? null);
    setSelectedDocId(null);
    setMobilePanel("career");
  }

  const [contactModalMode, setContactModalMode] = useState<"email" | "log" | null>(null);
  const [defaultLogChannel, setDefaultLogChannel] = useState<"WHATSAPP" | "EMAIL">("WHATSAPP");

  // Upload berkas cepat di dalam drawer
  const [showUploadBox, setShowUploadBox] = useState(false);
  const [uploadCategory, setUploadCategory] = useState<CandidateDocCategory>("CV");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);

  // Tambah riwayat kerja cepat
  const [showWorkExpForm, setShowWorkExpForm] = useState(false);
  const [expCompany, setExpCompany] = useState("");
  const [expJobTitle, setExpJobTitle] = useState("");
  const [expStartDate, setExpStartDate] = useState("");
  const [expEndDate, setExpEndDate] = useState("");
  const [expIsCurrent, setExpIsCurrent] = useState(false);
  const [expDescription, setExpDescription] = useState("");

  // Konfirmasi arsip / purge / cabut doNotContact
  const [confirmAction, setConfirmAction] = useState<"archive" | "purge" | "unblockContact" | null>(
    null,
  );
  const [unblockReason, setUnblockReason] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (confirmAction) {
        setConfirmAction(null);
      } else if (contactModalMode) {
        setContactModalMode(null);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmAction, contactModalMode, onClose]);

  const [mountNowMs] = useState<number>(() => Date.now());
  const isCandidate = detail?.sourceType === "CANDIDATE";

  const activeDoc = detail
    ? (detail.documents.find((d) => d.id === selectedDocId) ??
      pickInitialDocument(detail.documents))
    : null;

  const retentionSoon = (() => {
    if (!detail?.retentionUntil) return false;
    const diffDays =
      (new Date(detail.retentionUntil).getTime() - mountNowMs) / (1000 * 60 * 60 * 24);
    return diffDays <= 30;
  })();

  const whatsappUrl = buildWhatsappUrl(
    detail?.phone,
    detail ? `Halo ${detail.fullName}, kami dari Tim PSPK.` : undefined,
  );

  const handleUploadDoc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !isCandidate || !uploadFile) return;

    startTransition(async () => {
      const fd = new FormData();
      fd.append("candidateId", detail.id);
      fd.append("category", uploadCategory);
      fd.append("title", uploadTitle.trim() || uploadFile.name.replace(/\.[^/.]+$/, ""));
      fd.append("file", uploadFile);

      const res = await uploadCandidateDocumentAction(fd);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      setShowUploadBox(false);
      setUploadTitle("");
      setUploadFile(null);
      if (res.data?.id) {
        setSelectedDocId(res.data.id);
      }
      onNotify("success", "Berkas berhasil diunggah.");
      onRefresh();
    });
  };

  const handleAddWorkExp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !isCandidate) return;

    startTransition(async () => {
      const res = await addCandidateWorkExperienceAction({
        candidateId: detail.id,
        companyName: expCompany,
        jobTitle: expJobTitle,
        startDate: expStartDate || null,
        endDate: expIsCurrent ? null : expEndDate || null,
        isCurrent: expIsCurrent,
        description: expDescription.trim() || null,
      });
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      setShowWorkExpForm(false);
      setExpCompany("");
      setExpJobTitle("");
      setExpStartDate("");
      setExpEndDate("");
      setExpIsCurrent(false);
      setExpDescription("");
      onNotify("success", "Riwayat kerja sudah disimpan.");
      onRefresh();
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex justify-end">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <aside className="relative z-10 bg-white w-full lg:max-w-5xl xl:max-w-6xl h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
        {/* Header Drawer Sticky (Fokus Identitas & Karir) */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg sm:text-xl font-bold text-[#102E50] font-heading truncate">
                {isLoading ? "Memuat profil..." : detail?.fullName || "-"}
              </h2>
              {detail && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-[#805600] border border-amber-200">
                  {detail.subSource === "EMPLOYEE"
                    ? "Pegawai"
                    : detail.subSource === "ALUMNI"
                      ? "Alumni"
                      : "Pelamar"}
                </span>
              )}
              {detail && detail.yearsOfExperience !== null && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#102E50]/10 text-[#102E50] tabular-nums">
                  {detail.yearsOfExperience} thn pengalaman
                </span>
              )}
            </div>
            {detail && (
              <div className="flex items-center gap-2 flex-wrap text-xs text-slate-600 mt-1">
                {(detail.currentTitle || detail.currentCompany || detail.headline) && (
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                    <Briefcase className="w-3.5 h-3.5 text-[#102E50]/70" aria-hidden="true" />
                    <span>
                      {detail.currentTitle
                        ? detail.currentCompany
                          ? `${detail.currentTitle} • ${detail.currentCompany}`
                          : detail.currentTitle
                        : detail.headline}
                    </span>
                  </span>
                )}
                {detail.domicileCity && (
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <MapPin className="w-3 h-3 text-slate-400" aria-hidden="true" />
                    <span>{detail.domicileCity}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {detail && isCandidate && detail.canManage && (
              <button
                type="button"
                onClick={() => onOpenEdit(detail)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ubah</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={CV_VAULT_COPY.actions.close}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Segmented Switcher (< lg) */}
        {detail && !isLoading && (
          <div className="lg:hidden px-4 py-2 border-b border-slate-200 bg-white flex gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobilePanel("career")}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                mobilePanel === "career"
                  ? "bg-[#102E50] text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              Profil &amp; Karir
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel("documents")}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                mobilePanel === "documents"
                  ? "bg-[#102E50] text-white"
                  : "bg-slate-100 text-slate-600"
              }`}
            >
              CV &amp; Berkas ({detail.documents.length})
            </button>
          </div>
        )}

        {/* Content Body (Split 2 Kolom di Desktop lg+, Tab di Mobile) */}
        {isLoading || !detail ? (
          <div className="flex-1 p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div className="h-20 rounded-xl bg-slate-100 animate-pulse" />
              <div className="h-44 rounded-xl bg-slate-100 animate-pulse" />
              <div className="h-32 rounded-xl bg-slate-100 animate-pulse" />
            </div>
            <div className="hidden lg:block h-full min-h-[400px] rounded-xl bg-slate-100 animate-pulse" />
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
            {/* PANEL KIRI: Dossier Karir & Kualifikasi */}
            <div
              className={`lg:col-span-6 overflow-y-auto p-5 space-y-6 lg:border-r lg:border-slate-200 ${
                mobilePanel === "career" ? "block" : "hidden lg:block"
              }`}
            >
              {/* Banner Peringatan */}
              {detail.doNotContact && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Ban className="w-4 h-4 text-[#A8281C] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{CV_VAULT_COPY.drawer.doNotContactBanner}</span>
                  </div>
                  {isCandidate && detail.canManage && (
                    <button
                      type="button"
                      onClick={() => setConfirmAction("unblockContact")}
                      className="text-[11px] font-bold underline shrink-0 cursor-pointer"
                    >
                      Cabut
                    </button>
                  )}
                </div>
              )}

              {isCandidate && detail.consentBasis === "LEGACY" && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{CV_VAULT_COPY.drawer.legacyConsentWarning}</span>
                </div>
              )}

              {isCandidate && retentionSoon && detail.retentionUntil && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{CV_VAULT_COPY.drawer.expiringWarning}</span>
                  </div>
                  {detail.canManage && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const res = await extendCandidateRetentionAction(detail.id);
                            if (res.ok) {
                              onNotify("success", "Masa simpan sudah diperpanjang.");
                              onRefresh();
                            } else {
                              onNotify("error", res.error);
                            }
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#102E50] text-white text-[11px] font-semibold cursor-pointer"
                      >
                        {CV_VAULT_COPY.drawer.extendButton}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAction("archive")}
                        className="px-2.5 py-1 rounded-lg border border-amber-300 bg-white text-amber-900 text-[11px] font-semibold cursor-pointer"
                      >
                        {CV_VAULT_COPY.drawer.archiveButton}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Aksi Cepat Menghubungi & Status */}
              {isCandidate && (
                <div className="flex flex-wrap items-center gap-2">
                  {detail.canContact && (
                    <>
                      <button
                        type="button"
                        disabled={detail.doNotContact}
                        onClick={() => setContactModalMode("email")}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#102E50] hover:bg-[#0c233d] disabled:opacity-40 text-xs font-semibold text-white cursor-pointer min-h-[38px]"
                      >
                        <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{CV_VAULT_COPY.contact.emailButton}</span>
                      </button>

                      {whatsappUrl && !detail.doNotContact ? (
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            setDefaultLogChannel("WHATSAPP");
                            setContactModalMode("log");
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white min-h-[38px]"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{CV_VAULT_COPY.contact.whatsappButton}</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 text-slate-400 text-xs font-semibold min-h-[38px] cursor-not-allowed"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{CV_VAULT_COPY.contact.whatsappButton}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setDefaultLogChannel("WHATSAPP");
                          setContactModalMode("log");
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer min-h-[38px]"
                      >
                        <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{CV_VAULT_COPY.contact.logButton}</span>
                      </button>
                    </>
                  )}

                  {detail.canManage && (
                    <select
                      aria-label="Ubah status pelamar"
                      value={detail.statusBadge}
                      disabled={isPending}
                      onChange={(e) => {
                        const nextStatus = e.target.value as
                          | "AVAILABLE"
                          | "SHORTLISTED"
                          | "HIRED"
                          | "NOT_AVAILABLE"
                          | "ARCHIVED";
                        startTransition(async () => {
                          const res = await updateCandidateAvailabilityAction(
                            detail.id,
                            nextStatus,
                          );
                          if (res.ok) {
                            onNotify(
                              "success",
                              CV_VAULT_COPY.drawer.statusChanged.replace(
                                "{status}",
                                CANDIDATE_AVAILABILITY_LABELS[nextStatus] || nextStatus,
                              ),
                            );
                            onRefresh();
                          } else {
                            onNotify("error", res.error);
                          }
                        });
                      }}
                      className="ml-auto px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      {Object.entries(CANDIDATE_AVAILABILITY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          Status: {label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Bagian 1 (Prioritas): Jejak Karir & Pengalaman Kerja */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                    {CV_VAULT_COPY.drawer.sections.workExperiences} ({detail.workExperiences.length})
                  </h3>
                  {isCandidate && detail.canManage && (
                    <button
                      type="button"
                      onClick={() => setShowWorkExpForm(!showWorkExpForm)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#102E50] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Tambah Riwayat</span>
                    </button>
                  )}
                </div>

                {showWorkExpForm && isCandidate && (
                  <form
                    onSubmit={handleAddWorkExp}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={expCompany}
                        onChange={(e) => setExpCompany(e.target.value)}
                        placeholder="Nama Instansi / Perusahaan"
                        className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={expJobTitle}
                        onChange={(e) => setExpJobTitle(e.target.value)}
                        placeholder="Jabatan"
                        className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <input
                        type="date"
                        value={expStartDate}
                        onChange={(e) => setExpStartDate(e.target.value)}
                        aria-label="Tanggal mulai"
                        className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                      />
                      <input
                        type="date"
                        disabled={expIsCurrent}
                        value={expEndDate}
                        onChange={(e) => setExpEndDate(e.target.value)}
                        aria-label="Tanggal selesai"
                        className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs disabled:opacity-50"
                      />
                    </div>
                    <textarea
                      rows={2}
                      value={expDescription}
                      onChange={(e) => setExpDescription(e.target.value)}
                      placeholder="Ringkasan tanggung jawab, riset, atau pencapaian (opsional)"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={expIsCurrent}
                          onChange={(e) => setExpIsCurrent(e.target.checked)}
                        />
                        <span>Masih bekerja di sini</span>
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setShowWorkExpForm(false)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={isPending}
                          className="px-3 py-1.5 rounded-lg bg-[#102E50] text-white text-xs font-semibold cursor-pointer"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {detail.workExperiences.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-500">
                    {detail.currentTitle || detail.currentCompany ? (
                      <span>
                        Posisi saat ini tercatat sebagai{" "}
                        <strong className="text-slate-800">{detail.currentTitle || "-"}</strong>
                        {detail.currentCompany ? ` di ${detail.currentCompany}` : ""}. Tambahkan
                        riwayat lengkap agar mudah dicari oleh HR.
                      </span>
                    ) : (
                      <span>Belum ada catatan riwayat kerja terstruktur.</span>
                    )}
                  </div>
                ) : (
                  <ol className="relative border-l-2 border-slate-200 ml-2 space-y-3 pl-4">
                    {detail.workExperiences.map((we, idx) => {
                      const duration = formatDurationLabel(
                        we.startDate,
                        we.endDate,
                        we.isCurrent,
                        mountNowMs,
                      );
                      return (
                        <li
                          key={we.id}
                          className="relative p-3.5 rounded-xl border border-slate-200 bg-white shadow-2xs"
                        >
                          <span
                            aria-hidden="true"
                            className={`absolute -left-[23px] top-4 w-3 h-3 rounded-full border-2 border-white ${
                              we.isCurrent || idx === 0 ? "bg-[#F2AF3E]" : "bg-slate-400"
                            }`}
                          />
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 text-xs space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="font-bold text-[#102E50] text-sm">{we.jobTitle}</p>
                                {we.isCurrent && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                    Saat Ini
                                  </span>
                                )}
                              </div>
                              <p className="inline-flex items-center gap-1 font-semibold text-slate-700">
                                <Building2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                                <span>{we.companyName}</span>
                              </p>
                              {(we.startDate || we.isCurrent || duration) && (
                                <p className="text-[11px] text-slate-500">
                                  {we.startDate ? formatDate(we.startDate) : "-"} –{" "}
                                  {we.isCurrent
                                    ? "Sekarang"
                                    : we.endDate
                                      ? formatDate(we.endDate)
                                      : "-"}
                                  {duration && (
                                    <span className="ml-1.5 font-semibold text-[#102E50]">
                                      • {duration}
                                    </span>
                                  )}
                                </p>
                              )}
                              {we.description && (
                                <p className="text-xs text-slate-600 leading-relaxed pt-1.5 whitespace-pre-wrap">
                                  {we.description}
                                </p>
                              )}
                            </div>

                            {isCandidate && detail.canManage && (
                              <button
                                type="button"
                                onClick={() =>
                                  startTransition(async () => {
                                    const res = await deleteCandidateWorkExperienceAction(we.id);
                                    if (res.ok) onRefresh();
                                    else onNotify("error", res.error);
                                  })
                                }
                                aria-label="Hapus riwayat kerja"
                                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </section>

              {/* Bagian 2: Ringkasan, Bidang & Keahlian */}
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {CV_VAULT_COPY.drawer.sections.summary} &amp; Keahlian
                </h3>
                <div className="bg-slate-50/70 rounded-xl border border-slate-200/80 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 block">Email</span>
                    <span className="font-semibold text-slate-800 break-all">{detail.email}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Telepon / WA</span>
                    <span className="font-semibold text-slate-800">{detail.phone || "-"}</span>
                  </div>
                  {(detail.linkedinUrl || detail.portfolioUrl) && (
                    <div className="sm:col-span-2 flex flex-wrap gap-3 pt-1">
                      {detail.linkedinUrl && (
                        <a
                          href={detail.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#102E50] hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>LinkedIn</span>
                        </a>
                      )}
                      {detail.portfolioUrl && (
                        <a
                          href={detail.portfolioUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#102E50] hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Portofolio</span>
                        </a>
                      )}
                    </div>
                  )}
                  {(detail.domains.length > 0 || detail.skills.length > 0) && (
                    <div className="sm:col-span-2 flex flex-wrap gap-1.5 pt-1 border-t border-slate-200/70">
                      {detail.domains.map((d) => (
                        <span
                          key={`dom-${d}`}
                          className="px-2.5 py-0.5 rounded-full bg-[#102E50]/10 text-[#102E50] text-[11px] font-bold"
                        >
                          {d}
                        </span>
                      ))}
                      {detail.skills.map((s) => (
                        <span
                          key={`sk-${s}`}
                          className="px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 text-[11px] font-semibold"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                  {detail.retentionUntil && (
                    <div className="sm:col-span-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                      {CV_VAULT_COPY.drawer.retentionLabel.replace(
                        "{date}",
                        formatDate(detail.retentionUntil),
                      )}
                    </div>
                  )}
                </div>
              </section>

              {/* Bagian 3: Pendidikan */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {CV_VAULT_COPY.drawer.sections.educations}
                </h3>
                {detail.educations.length === 0 ? (
                  <p className="text-xs text-slate-400">Belum ada data pendidikan.</p>
                ) : (
                  <div className="space-y-2">
                    {detail.educations.map((edu) => (
                      <div
                        key={edu.id}
                        className="p-3 rounded-xl border border-slate-200 bg-white flex items-start gap-2.5 text-xs"
                      >
                        <GraduationCap
                          className="w-4 h-4 text-slate-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-bold text-slate-800">
                            {getEducationLevelLabel(edu.level)} — {edu.institution}
                          </p>
                          <p className="text-slate-600">
                            {edu.major || "-"}
                            {edu.graduationYear ? ` (${edu.graduationYear})` : ""}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Bagian 4: Riwayat Lamaran & Konversi Pegawai */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {CV_VAULT_COPY.drawer.sections.applications}
                </h3>
                {detail.applications.length === 0 ? (
                  <p className="text-xs text-slate-400">{CV_VAULT_COPY.drawer.applicationsEmpty}</p>
                ) : (
                  <div className="space-y-2">
                    {detail.applications.map((app) => (
                      <div
                        key={app.id}
                        className="p-3 rounded-xl border border-slate-200 bg-white text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          {detail.canViewRecruitmentNotes ? (
                            <Link
                              href={`/rekrutmen?tab=pelamar&applicationId=${app.id}`}
                              className="font-bold text-[#102E50] hover:underline inline-flex items-center gap-1"
                            >
                              <span>{app.jobTitle}</span>
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </Link>
                          ) : (
                            <span className="font-bold text-[#102E50]">{app.jobTitle}</span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            {APPLICATION_STAGE_LABELS[app.stage] || app.stage}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Dikirim {formatDate(app.submittedAt)}
                        </p>
                        {detail.canViewRecruitmentNotes &&
                          (app.outcomeReason || app.internalNotes) && (
                            <p className="text-slate-600 pt-1 border-t border-slate-100">
                              {app.outcomeReason ? `Alasan: ${app.outcomeReason}. ` : ""}
                              {app.internalNotes || ""}
                            </p>
                          )}
                      </div>
                    ))}
                  </div>
                )}

                {detail.linkedEmployeeId ? (
                  <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-blue-900">
                      {CV_VAULT_COPY.drawer.alreadyLinked}
                    </span>
                    <Link
                      href={`/karyawan/${detail.linkedEmployeeId}`}
                      className="inline-flex items-center gap-1 font-bold text-[#102E50] hover:underline"
                    >
                      <span>{CV_VAULT_COPY.drawer.viewEmployeeLink}</span>
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ) : (
                  isCandidate &&
                  detail.canManage && (
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-[11px] text-slate-600">
                        {CV_VAULT_COPY.drawer.convertHint}
                      </p>
                      <Link
                        href={`/karyawan/baru?fromCandidateId=${detail.id}`}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F2AF3E] hover:bg-[#e5a230] text-[#102E50] text-xs font-bold shrink-0"
                      >
                        <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{CV_VAULT_COPY.drawer.convertButton}</span>
                      </Link>
                    </div>
                  )
                )}
              </section>

              {/* Bagian 5: Catatan Hubungan */}
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {CV_VAULT_COPY.drawer.sections.contactLogs}
                </h3>
                {detail.contactLogs.length === 0 ? (
                  <p className="text-xs text-slate-400">Belum ada catatan hubungan.</p>
                ) : (
                  <div className="space-y-2">
                    {detail.contactLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-xl border border-slate-200 bg-white text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-800">
                            {CONTACT_CHANNEL_LABELS[log.channel] || log.channel}
                            {log.outcome
                              ? ` • ${CONTACT_OUTCOME_LABELS[log.outcome] || log.outcome}`
                              : ""}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatDate(log.contactedAt)}
                          </span>
                        </div>
                        <p className="text-slate-600">{log.summary}</p>
                        <p className="text-[10px] text-slate-400">Oleh {log.contactedByName}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Bagian 6: Catatan HR & Tindakan Kepatuhan */}
              {isCandidate && detail.canManage && (
                <section className="space-y-3 pt-2 border-t border-slate-200">
                  {detail.notes && (
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
                        {CV_VAULT_COPY.drawer.sections.notes}
                      </h3>
                      <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-200 whitespace-pre-wrap">
                        {detail.notes}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    {!detail.doNotContact && (
                      <button
                        type="button"
                        onClick={() =>
                          startTransition(async () => {
                            const res = await toggleDoNotContactAction({
                              candidateId: detail.id,
                              doNotContact: true,
                            });
                            if (res.ok) {
                              onNotify("success", "Ditandai tidak untuk dihubungi lagi.");
                              onRefresh();
                            } else {
                              onNotify("error", res.error);
                            }
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{CV_VAULT_COPY.drawer.doNotContactButton}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setConfirmAction("archive")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-900 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{CV_VAULT_COPY.drawer.archiveButton}</span>
                    </button>

                    {detail.canPurge && !detail.linkedEmployeeId && (
                      <button
                        type="button"
                        onClick={() => setConfirmAction("purge")}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-[#A8281C] cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{CV_VAULT_COPY.drawer.purgeButton}</span>
                      </button>
                    )}
                  </div>
                </section>
              )}
            </div>

            {/* PANEL KANAN: Instant CV & Document Viewer */}
            <div
              className={`lg:col-span-6 bg-slate-50/80 flex flex-col min-h-0 overflow-y-auto p-4 sm:p-5 gap-3 ${
                mobilePanel === "documents" ? "flex" : "hidden lg:flex"
              }`}
            >
              <div className="flex items-center justify-between gap-2 shrink-0">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#102E50]">
                  {CV_VAULT_COPY.drawer.sections.documents} ({detail.documents.length})
                </h3>
                {isCandidate && detail.canManage && (
                  <button
                    type="button"
                    onClick={() => setShowUploadBox(!showUploadBox)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-[#102E50] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tambah Berkas</span>
                  </button>
                )}
              </div>

              {showUploadBox && isCandidate && (
                <form
                  onSubmit={handleUploadDoc}
                  className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5 shrink-0"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={uploadCategory}
                      onChange={(e) => setUploadCategory(e.target.value as CandidateDocCategory)}
                      className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                    >
                      {CANDIDATE_DOC_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {CANDIDATE_DOC_CATEGORY_LABELS[c]}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={uploadTitle}
                      onChange={(e) => setUploadTitle(e.target.value)}
                      placeholder="Judul berkas (opsional)"
                      className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                    />
                  </div>
                  <input
                    type="file"
                    required
                    accept=".pdf,.jpg,.jpeg,.png,.webp"
                    onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    className="block w-full text-xs text-slate-600"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowUploadBox(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isPending || !uploadFile}
                      className="px-3 py-1.5 rounded-lg bg-[#102E50] text-white text-xs font-semibold cursor-pointer"
                    >
                      {isPending ? "Mengunggah..." : "Unggah"}
                    </button>
                  </div>
                </form>
              )}

              {detail.documents.length === 0 || !activeDoc ? (
                <div className="flex-1 rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 flex flex-col items-center justify-center text-center gap-2 min-h-[260px]">
                  <FileText className="w-8 h-8 text-slate-300" aria-hidden="true" />
                  <p className="text-xs font-semibold text-slate-600">
                    {CV_VAULT_COPY.drawer.documentsEmpty}
                  </p>
                  {isCandidate && detail.canManage && (
                    <button
                      type="button"
                      onClick={() => setShowUploadBox(true)}
                      className="mt-1 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#102E50] text-white text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Unggah CV / Berkas</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Switcher Pill antar Dokumen */}
                  <div className="flex flex-wrap gap-1.5 shrink-0">
                    {detail.documents.map((doc) => {
                      const catLabel =
                        CANDIDATE_DOC_CATEGORY_LABELS[doc.category as CandidateDocCategory] ||
                        EMPLOYEE_DOC_CATEGORY_LABELS[doc.category] ||
                        doc.category;
                      const isActive = doc.id === activeDoc.id;
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => setSelectedDocId(doc.id)}
                          aria-pressed={isActive}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer max-w-full ${
                            isActive
                              ? "bg-[#102E50] text-white border-[#102E50] shadow-xs"
                              : "bg-white text-slate-700 border-slate-200 hover:border-[#102E50]/40"
                          }`}
                        >
                          <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate max-w-[180px]">
                            {catLabel}: {doc.title}
                          </span>
                          {!doc.hasReadableText && (
                            <AlertCircle
                              className={`w-3 h-3 shrink-0 ${
                                isActive ? "text-[#F2AF3E]" : "text-amber-600"
                              }`}
                              aria-label="PDF pindaian"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Card Pratinjau Aktif */}
                  <div className="flex-1 min-h-[380px] rounded-2xl border border-slate-200 bg-white shadow-xs flex flex-col overflow-hidden">
                    <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#102E50] truncate">
                          {activeDoc.title}
                        </p>
                        <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500">
                          <span>{activeDoc.fileName}</span>
                          <span>• {formatFileSize(activeDoc.fileSize)}</span>
                          {activeDoc.sourceLabel && <span>• {activeDoc.sourceLabel}</span>}
                          {!activeDoc.hasReadableText && (
                            <span
                              title={CV_VAULT_COPY.drawer.unreadableBadge}
                              className="text-amber-700 inline-flex items-center gap-0.5 font-medium"
                            >
                              • <AlertCircle className="w-3 h-3" aria-hidden="true" /> PDF pindaian
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={`/api/documents/${activeDoc.fileKey}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Buka di tab baru"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Tab Baru</span>
                        </a>
                        <a
                          href={`/api/documents/${activeDoc.fileKey}?download=true&filename=${encodeURIComponent(activeDoc.fileName)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#102E50] hover:bg-[#0c233d] text-xs font-semibold text-white"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Unduh</span>
                        </a>
                        {isCandidate &&
                          detail.canManage &&
                          activeDoc.fileKey.startsWith("candidates/") && (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                startTransition(async () => {
                                  const res = await deleteCandidateDocumentAction(activeDoc.id);
                                  if (res.ok) {
                                    setSelectedDocId(null);
                                    onNotify("success", "Berkas berhasil dihapus.");
                                    onRefresh();
                                  } else {
                                    onNotify("error", res.error);
                                  }
                                })
                              }
                              aria-label="Hapus berkas"
                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                      </div>
                    </div>

                    <div className="flex-1 min-h-[340px] bg-slate-100/60 overflow-auto">
                      {activeDoc.mimeType === "application/pdf" ? (
                        <iframe
                          key={activeDoc.id}
                          src={`/api/documents/${activeDoc.fileKey}`}
                          title={activeDoc.fileName}
                          className="w-full h-full min-h-[420px] lg:min-h-[540px] bg-white"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center p-4">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={`/api/documents/${activeDoc.fileKey}`}
                            alt={activeDoc.fileName}
                            className="max-h-[520px] max-w-full object-contain rounded-lg shadow-xs bg-white"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </aside>

      {/* Dialog Kontak / Catat Hubungan */}
      {detail && isCandidate && contactModalMode && (
        <ContactDialog
          mode={contactModalMode}
          candidateId={detail.id}
          candidateName={detail.fullName}
          candidateEmail={detail.email}
          defaultChannel={defaultLogChannel}
          contactEmail={contactEmail}
          currentUserEmail={currentUserEmail}
          onClose={() => setContactModalMode(null)}
          onSuccess={(msg) => {
            setContactModalMode(null);
            onNotify("success", msg);
            onRefresh();
          }}
        />
      )}

      {/* Dialog Konfirmasi Arsip / Purge / Cabut DoNotContact */}
      {detail && isCandidate && confirmAction && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmAction(null);
          }}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-[#102E50] font-heading">
              {confirmAction === "archive"
                ? CV_VAULT_COPY.drawer.archiveConfirmTitle
                : confirmAction === "purge"
                  ? CV_VAULT_COPY.drawer.purgeConfirmTitle
                  : CV_VAULT_COPY.drawer.allowContactButton}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmAction === "archive"
                ? CV_VAULT_COPY.drawer.archiveConfirmBody
                : confirmAction === "purge"
                  ? CV_VAULT_COPY.drawer.purgeConfirmBody
                  : "Tuliskan alasan pencabutan penanda jangan dihubungi lagi (tercatat di log aktivitas)."}
            </p>

            {confirmAction === "unblockContact" && (
              <textarea
                rows={3}
                value={unblockReason}
                onChange={(e) => setUnblockReason(e.target.value)}
                placeholder="Mis. Pelamar mengajukan lamaran ulang dan bersedia dihubungi kembali."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-[#102E50]"
              />
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={isPending}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {CV_VAULT_COPY.actions.cancel}
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    if (confirmAction === "archive") {
                      const res = await archiveCandidateAction(detail.id);
                      if (res.ok) {
                        setConfirmAction(null);
                        onNotify("success", CV_VAULT_COPY.drawer.archiveSuccess);
                        onClose();
                      } else {
                        onNotify("error", res.error);
                      }
                    } else if (confirmAction === "purge") {
                      const res = await purgeCandidatePermanentAction(detail.id);
                      if (res.ok) {
                        setConfirmAction(null);
                        onNotify("success", "Data pelamar sudah dihapus permanen.");
                        onClose();
                      } else {
                        onNotify("error", res.error);
                      }
                    } else {
                      const res = await toggleDoNotContactAction({
                        candidateId: detail.id,
                        doNotContact: false,
                        reason: unblockReason,
                      });
                      if (res.ok) {
                        setConfirmAction(null);
                        setUnblockReason("");
                        onNotify("success", "Penanda dicabut.");
                        onRefresh();
                      } else {
                        onNotify("error", res.error);
                      }
                    }
                  })
                }
                className={`px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer ${
                  confirmAction === "purge"
                    ? "bg-[#A8281C] hover:bg-[#8d2016]"
                    : "bg-[#102E50] hover:bg-[#0c233d]"
                }`}
              >
                {isPending
                  ? "Memproses..."
                  : confirmAction === "purge"
                    ? CV_VAULT_COPY.drawer.purgeConfirmAction
                    : "Lanjutkan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
