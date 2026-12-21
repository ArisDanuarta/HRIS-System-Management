"use client";

import React, { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Loader2,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import {
  deleteHandoverItemAction,
  saveHandoverItemAction,
  submitHandoverAction,
} from "@/server/actions/offboarding.actions";
import { handoverStatusLabel } from "./offboarding-labels";

export interface HandoverItemData {
  id: string;
  subject: string;
  projectLeader: string | null;
  jobDesc: string;
  outputDetail: string | null;
  outputLocation: string | null;
  followUp: string | null;
  receiverId: string | null;
  receiver: { id: string; fullName: string; employeeNo?: string } | null;
  status: string;
  reviewNote: string | null;
}

export interface ReceiverOption {
  id: string;
  fullName: string;
  employeeNo: string;
}

export interface HandoverTableProps {
  caseId: string;
  template: string;
  items: HandoverItemData[];
  editable: boolean;
  skippedReason?: string | null;
  receivers?: ReceiverOption[];
  onNotify?: (tone: "success" | "error", message: string) => void;
}

interface DraftRow {
  id?: string;
  subject: string;
  projectLeader: string;
  jobDesc: string;
  outputDetail: string;
  outputLocation: string;
  followUp: string;
  receiverId: string;
}

const EMPTY_DRAFT: DraftRow = {
  subject: "",
  projectLeader: "",
  jobDesc: "",
  outputDetail: "",
  outputLocation: "",
  followUp: "",
  receiverId: "",
};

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

export function HandoverTable({
  caseId,
  template,
  items,
  editable,
  skippedReason,
  receivers = [],
  onNotify,
}: HandoverTableProps) {
  const router = useRouter();
  const formId = useId();
  const isConsultant = template === "CONSULTANT";
  const draftKey = `pspk_offboarding_handover_draft_${caseId}`;

  const [showEditor, setShowEditor] = useState(false);
  const [draft, setDraft] = useState<DraftRow>(EMPTY_DRAFT);
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isSubmittingAll, startSubmitAll] = useTransition();

  useEffect(() => {
    if (!editable) return;
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(draftKey);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<DraftRow>;
          if (parsed.subject || parsed.jobDesc) {
            setDraft({ ...EMPTY_DRAFT, ...parsed });
          }
        }
      } catch {
        // Abaikan
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [draftKey, editable]);

  useEffect(() => {
    if (!editable || !showEditor) return;
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(draft));
    } catch {
      // Abaikan
    }
  }, [draft, draftKey, editable, showEditor]);

  if (skippedReason) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-1.5">
        <p className="text-sm font-semibold text-slate-800">
          Serah terima ditandai tidak diperlukan oleh HR
        </p>
        <p className="text-xs sm:text-sm text-slate-600">Alasan: {skippedReason}</p>
      </div>
    );
  }

  const submittableCount = items.filter((i) => i.status === "DRAFT" || i.status === "REVISION").length;

  const openCreate = () => {
    setFormError(null);
    setShowEditor(true);
  };

  const openEdit = (item: HandoverItemData) => {
    setFormError(null);
    setDraft({
      id: item.id,
      subject: item.subject,
      projectLeader: item.projectLeader ?? "",
      jobDesc: item.jobDesc,
      outputDetail: item.outputDetail ?? "",
      outputLocation: item.outputLocation ?? "",
      followUp: item.followUp ?? "",
      receiverId: item.receiverId ?? "",
    });
    setShowEditor(true);
  };

  const handleSaveItem = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    if (draft.subject.trim().length < 2) {
      setFormError(
        `${isConsultant ? "Nama project" : "User terkait"} wajib diisi minimal 2 karakter.`,
      );
      return;
    }
    if (draft.jobDesc.trim().length < 3) {
      setFormError("Uraian pekerjaan wajib diisi minimal 3 karakter.");
      return;
    }

    startTransition(async () => {
      const res = await saveHandoverItemAction({
        id: draft.id,
        caseId,
        subject: draft.subject.trim(),
        projectLeader: isConsultant ? draft.projectLeader.trim() || null : null,
        jobDesc: draft.jobDesc.trim(),
        outputDetail: draft.outputDetail.trim() || null,
        outputLocation: draft.outputLocation.trim() || null,
        followUp: draft.followUp.trim() || null,
        receiverId: draft.receiverId || null,
      });

      if (!res.success) {
        setFormError(res.message || "Baris serah terima gagal disimpan. Periksa kembali isian Anda.");
        return;
      }

      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // Abaikan
      }
      setDraft(EMPTY_DRAFT);
      setShowEditor(false);
      onNotify?.("success", "Baris serah terima berhasil disimpan.");
      router.refresh();
    });
  };

  const handleDelete = (itemId: string) => {
    startTransition(async () => {
      const res = await deleteHandoverItemAction({ itemId });
      if (!res.success) {
        onNotify?.("error", res.message || "Baris serah terima tidak dapat dihapus.");
        return;
      }
      onNotify?.("success", "Baris serah terima dihapus.");
      router.refresh();
    });
  };

  const handleSubmitAll = () => {
    startSubmitAll(async () => {
      const res = await submitHandoverAction({ caseId });
      if (!res.success) {
        onNotify?.("error", res.message || "Gagal mengirim daftar serah terima ke atasan.");
        return;
      }
      onNotify?.("success", "Daftar serah terima berhasil dikirim ke atasan untuk diverifikasi.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      {/* Header & Aksi */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#102E50]">
            Daftar Serah Terima Pekerjaan ({isConsultant ? "Versi Konsultan" : "Versi Karyawan"})
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            {editable
              ? "Tambahkan pekerjaan yang perlu dialihkan, lalu kirim ke atasan untuk diverifikasi."
              : "Daftar pekerjaan yang diserahterimakan beserta status verifikasinya."}
          </p>
        </div>

        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCreate}
              disabled={isPending || isSubmittingAll}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#102E50] bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#102E50] hover:bg-[#f0f5ff] disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah baris</span>
            </button>
            {submittableCount > 0 && (
              <button
                type="button"
                onClick={handleSubmitAll}
                disabled={isPending || isSubmittingAll}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
              >
                {isSubmittingAll ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Kirim ke atasan ({submittableCount})</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Form Tambah / Ubah Baris */}
      {editable && showEditor && (
        <form
          onSubmit={handleSaveItem}
          noValidate
          className="rounded-2xl border border-[#102E50]/25 bg-[#f8faff] p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-[#102E50]">
              {draft.id ? "Ubah Baris Serah Terima" : "Tambah Baris Serah Terima"}
            </h4>
          </div>

          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-[#A8281C]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1">
              <label htmlFor={`${formId}-subject`} className="block text-xs font-semibold text-slate-800">
                {isConsultant ? "Nama Project" : "User Terkait"}{" "}
                <span className="text-[#A8281C]" aria-hidden="true">*</span>
              </label>
              <input
                id={`${formId}-subject`}
                type="text"
                required
                value={draft.subject}
                onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
                placeholder={isConsultant ? "Contoh: Kajian Pemantik 2026" : "Contoh: Divisi Riset / Tim Keuangan"}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
              />
            </div>

            {isConsultant && (
              <div className="space-y-1">
                <label htmlFor={`${formId}-leader`} className="block text-xs font-semibold text-slate-800">
                  Project Leader
                </label>
                <input
                  id={`${formId}-leader`}
                  type="text"
                  value={draft.projectLeader}
                  onChange={(e) => setDraft((d) => ({ ...d, projectLeader: e.target.value }))}
                  placeholder="Nama penanggung jawab proyek"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
                />
              </div>
            )}

            <div className="space-y-1 md:col-span-2">
              <label htmlFor={`${formId}-job`} className="block text-xs font-semibold text-slate-800">
                {isConsultant ? "Uraian Pekerjaan pada Project" : "Uraian Pekerjaan"}{" "}
                <span className="text-[#A8281C]" aria-hidden="true">*</span>
              </label>
              <textarea
                id={`${formId}-job`}
                rows={3}
                required
                value={draft.jobDesc}
                onChange={(e) => setDraft((d) => ({ ...d, jobDesc: e.target.value }))}
                placeholder="Jelaskan ruang lingkup tugas yang diserahterimakan."
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${formId}-output`} className="block text-xs font-semibold text-slate-800">
                Output / Hasil Kerja
              </label>
              <input
                id={`${formId}-output`}
                type="text"
                value={draft.outputDetail}
                onChange={(e) => setDraft((d) => ({ ...d, outputDetail: e.target.value }))}
                placeholder="Contoh: Dokumen laporan final & dataset"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${formId}-location`} className="block text-xs font-semibold text-slate-800">
                Lokasi Berkas / Tautan
              </label>
              <input
                id={`${formId}-location`}
                type="text"
                value={draft.outputLocation}
                onChange={(e) => setDraft((d) => ({ ...d, outputLocation: e.target.value }))}
                placeholder="Contoh: Google Drive / Folder Riset 2026"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${formId}-followup`} className="block text-xs font-semibold text-slate-800">
                Tindak Lanjut
              </label>
              <input
                id={`${formId}-followup`}
                type="text"
                value={draft.followUp}
                onChange={(e) => setDraft((d) => ({ ...d, followUp: e.target.value }))}
                placeholder="Hal yang perlu dilanjutkan oleh penerima"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${formId}-receiver`} className="block text-xs font-semibold text-slate-800">
                Penerima Serah Terima (Opsional)
              </label>
              <select
                id={`${formId}-receiver`}
                value={draft.receiverId}
                onChange={(e) => setDraft((d) => ({ ...d, receiverId: e.target.value }))}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
              >
                <option value="">Belum ditentukan</option>
                {receivers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.fullName} ({r.employeeNo})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowEditor(false);
                setDraft(EMPTY_DRAFT);
                setFormError(null);
              }}
              disabled={isPending}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#102E50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{draft.id ? "Simpan perubahan" : "Simpan baris"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Empty State */}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
          <ClipboardList className="h-6 w-6 mx-auto text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            Belum ada baris serah terima pekerjaan
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {editable
              ? "Klik Tambah baris untuk mencatat pekerjaan, dokumen, dan penerima tugas."
              : "Karyawan belum menambahkan daftar serah terima."}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards (< md) */}
          <div className="space-y-3 md:hidden">
            {items.map((item) => {
              const canEditRow = editable && (item.status === "DRAFT" || item.status === "REVISION");
              return (
                <article
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">
                        {isConsultant ? "Nama Project" : "User Terkait"}
                      </p>
                      <h4 className="text-sm font-bold text-slate-900 break-words">{item.subject}</h4>
                      {isConsultant && item.projectLeader && (
                        <p className="text-xs text-slate-600 mt-0.5">
                          Project Leader: {item.projectLeader}
                        </p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${handoverBadgeClass(item.status)}`}
                    >
                      {handoverStatusLabel(item.status)}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-700 whitespace-pre-wrap">
                    {item.jobDesc}
                  </p>

                  <dl className="grid grid-cols-1 gap-1.5 text-xs text-slate-600 border-t border-slate-100 pt-2">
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
                      <span className="font-semibold">Catatan peninjau:</span> {item.reviewNote}
                    </div>
                  )}

                  {canEditRow && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        disabled={isPending}
                        className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Ubah</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        disabled={isPending}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-[#A8281C] hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          {/* Desktop Table (md+) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600 uppercase tracking-wider">
                  <th className="px-4 py-3">{isConsultant ? "Nama Project" : "User Terkait"}</th>
                  {isConsultant && <th className="px-4 py-3">Project Leader</th>}
                  <th className="px-4 py-3">Pekerjaan & Output</th>
                  <th className="px-4 py-3">Penerima</th>
                  <th className="px-4 py-3">Status</th>
                  {editable && <th className="px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const canEditRow =
                    editable && (item.status === "DRAFT" || item.status === "REVISION");
                  return (
                    <tr key={item.id} className="align-top hover:bg-slate-50/50">
                      <td className="px-4 py-3 font-semibold text-slate-900">{item.subject}</td>
                      {isConsultant && (
                        <td className="px-4 py-3 text-slate-700">{item.projectLeader || "-"}</td>
                      )}
                      <td className="px-4 py-3 space-y-1 max-w-md">
                        <p className="text-slate-800 whitespace-pre-wrap">{item.jobDesc}</p>
                        {item.outputDetail && (
                          <p className="text-xs text-slate-600">
                            <span className="font-semibold">Output:</span> {item.outputDetail}
                          </p>
                        )}
                        {item.outputLocation && (
                          <p className="text-xs text-slate-600 break-all">
                            <span className="font-semibold">Lokasi:</span> {item.outputLocation}
                          </p>
                        )}
                        {item.followUp && (
                          <p className="text-xs text-slate-600">
                            <span className="font-semibold">Tindak lanjut:</span> {item.followUp}
                          </p>
                        )}
                        {item.reviewNote && (
                          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1">
                            <span className="font-semibold">Catatan peninjau:</span>{" "}
                            {item.reviewNote}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {item.receiver?.fullName ?? "-"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${handoverBadgeClass(item.status)}`}
                        >
                          {item.status === "VERIFIED" && (
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {handoverStatusLabel(item.status)}
                        </span>
                      </td>
                      {editable && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canEditRow ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                disabled={isPending}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Ubah</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id)}
                                disabled={isPending}
                                aria-label={`Hapus baris ${item.subject}`}
                                className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-[#A8281C] hover:bg-red-100 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Terkunci</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
