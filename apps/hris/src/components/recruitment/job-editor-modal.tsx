"use client";

import React, { useEffect, useState, useTransition } from "react";
import { X, AlertTriangle, Save } from "lucide-react";
import {
  DEFAULT_JOB_FORM_SCHEMA,
  JobFormSchema,
  RECRUITMENT_EMPLOYMENT_TYPES,
} from "@/lib/recruitment-constants";
import { slugifyJobTitle } from "@/lib/public-url";
import {
  createJobOpeningAction,
  updateJobOpeningAction,
} from "@/server/actions/recruitment.actions";
import type { JobOpeningSummaryItem } from "@/server/queries/recruitment.queries";
import { ApplicationFormBuilder } from "./application-form-builder";
import { RECRUITMENT_COPY } from "./copy";

export interface DepartmentOption {
  id: string;
  name: string;
}

interface JobEditorModalProps {
  job: JobOpeningSummaryItem | null;
  departments: DepartmentOption[];
  consentText: string;
  baseOrigin: string;
  onClose: () => void;
  onSaved: () => void;
}

function toDateInputValue(date: Date | string | null): string {
  if (!date) return "";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

export function JobEditorModal({
  job,
  departments,
  consentText,
  baseOrigin,
  onClose,
  onSaved,
}: JobEditorModalProps) {
  const isEditing = Boolean(job);
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const [title, setTitle] = useState(job?.title || "");
  const [slug, setSlug] = useState(job?.slug || "");
  const [slugTouched, setSlugTouched] = useState(Boolean(job?.slug));
  const [departmentId, setDepartmentId] = useState(job?.departmentId || "");
  const [employmentType, setEmploymentType] = useState(job?.employmentType || "");
  const [location, setLocation] = useState(job?.location || "Jakarta Selatan (Hybrid)");
  const [closesAt, setClosesAt] = useState(toDateInputValue(job?.closesAt || null));
  const [description, setDescription] = useState(job?.description || "");
  const [requirements, setRequirements] = useState(job?.requirements || "");
  const [formSchema, setFormSchema] = useState<JobFormSchema>(
    job?.formSchema || DEFAULT_JOB_FORM_SCHEMA,
  );

  const effectiveSlug = (slug || slugifyJobTitle(title) || "slug-lowongan").trim();
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : baseOrigin;
  const previewUrl = `${origin.replace(/\/+$/, "")}/lamar/${effectiveSlug}`;

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    if (!isEditing && !slugTouched) {
      setSlug(slugifyJobTitle(nextTitle));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (title.trim().length < 3) {
      setErrorMsg("Judul lowongan minimal 3 karakter.");
      return;
    }

    for (const q of formSchema.customQuestions) {
      if (q.label.trim().length < 2) {
        setErrorMsg("Semua pertanyaan tambahan wajib memiliki teks pertanyaan minimal 2 karakter.");
        return;
      }
      if (
        (q.type === "single_choice" || q.type === "multiple_choice") &&
        (!q.options || q.options.length < 2)
      ) {
        setErrorMsg(`Pertanyaan "${q.label}" membutuhkan minimal 2 pilihan jawaban.`);
        return;
      }
    }

    startTransition(async () => {
      const payload = {
        title: title.trim(),
        slug: slug.trim() || undefined,
        departmentId: departmentId || null,
        employmentType: employmentType || null,
        location: location.trim() || null,
        closesAt: closesAt || null,
        description: description.trim() || null,
        requirements: requirements.trim() || null,
        formSchema,
      };

      const res =
        isEditing && job
          ? await updateJobOpeningAction({ ...payload, id: job.id })
          : await createJobOpeningAction(payload);

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      onSaved();
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? RECRUITMENT_COPY.editor.editTitle : RECRUITMENT_COPY.editor.createTitle}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white w-full h-full sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#102E50] font-heading">
              {isEditing ? RECRUITMENT_COPY.editor.editTitle : RECRUITMENT_COPY.editor.createTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur detail posisi sekaligus susun form yang diisi pelamar di halaman publik.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 font-medium">
              {errorMsg}
            </div>
          )}

          {isEditing && job && job.applicationCount > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                {RECRUITMENT_COPY.editor.versionWarning.replace(
                  "{count}",
                  String(job.applicationCount),
                )}
              </span>
            </div>
          )}

          {/* Section: Info Lowongan */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-[#102E50] border-b border-slate-100 pb-2 font-heading">
              {RECRUITMENT_COPY.editor.sectionInfo}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul Lowongan *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => handleTitleChange(e.target.value)}
                  placeholder="Contoh: Analis Kebijakan Pendidikan"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Slug Link Publik
                </label>
                <input
                  type="text"
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
                  }}
                  placeholder="analis-kebijakan-pendidikan"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                />
                <p className="text-[11px] text-slate-500 mt-1 truncate">
                  Link: <span className="font-mono text-[#102E50]">{previewUrl}</span>
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Unit / Divisi
                </label>
                <select
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                >
                  <option value="">-- Pilih Unit / Divisi --</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tipe Hubungan Kerja
                </label>
                <select
                  value={employmentType}
                  onChange={(e) => setEmploymentType(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                >
                  <option value="">-- Pilih Tipe --</option>
                  {RECRUITMENT_EMPLOYMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Lokasi Kerja
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Jakarta Selatan (Hybrid)"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Batas Akhir Lamaran (Opsional)
                </label>
                <input
                  type="date"
                  value={closesAt}
                  onChange={(e) => setClosesAt(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Deskripsi Posisi
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ringkasan tanggung jawab dan ruang lingkup pekerjaan..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Kualifikasi / Persyaratan
                </label>
                <textarea
                  rows={4}
                  value={requirements}
                  onChange={(e) => setRequirements(e.target.value)}
                  placeholder="Pendidikan, pengalaman, dan kompetensi yang diharapkan..."
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                />
              </div>
            </div>
          </div>

          {/* Section: Form Builder */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#102E50] border-b border-slate-100 pb-2 font-heading">
              {RECRUITMENT_COPY.editor.sectionForm}
            </h3>
            <ApplicationFormBuilder
              value={formSchema}
              onChange={setFormSchema}
              consentText={consentText}
            />
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-4 border-t border-slate-100 bg-slate-50/70 shrink-0 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isPending}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {isPending
                ? "Menyimpan..."
                : isEditing
                  ? RECRUITMENT_COPY.editor.saveChanges
                  : RECRUITMENT_COPY.editor.saveDraft}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
