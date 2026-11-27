"use client";

import React, { useEffect, useState, useRef, useTransition } from "react";
import { X, UploadCloud, FileText, Trash2, Plus, AlertCircle } from "lucide-react";
import {
  CANDIDATE_DOC_CATEGORIES,
  CANDIDATE_DOC_CATEGORY_LABELS,
  CandidateDocCategory,
} from "@/lib/talent-pool-constants";
import { DEFAULT_MAX_UPLOAD_MB } from "@/lib/upload-validation";
import { EDUCATION_LEVEL_LABELS } from "@/lib/enum-labels";
import {
  createCandidateWithFilesAction,
  updateCandidateAction,
} from "@/server/actions/talent-pool.actions";
import { TalentDetailResult } from "@/server/queries/talent-pool.queries";
import { CV_VAULT_COPY } from "./copy";

interface QueuedFile {
  id: string;
  file: File;
  category: CandidateDocCategory;
  title: string;
}

interface CandidateFormModalProps {
  mode: "create" | "edit";
  initialData?: TalentDetailResult | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function CandidateFormModal({
  mode,
  initialData,
  onClose,
  onSuccess,
}: CandidateFormModalProps) {
  const [fullName, setFullName] = useState(initialData?.fullName ?? "");
  const [email, setEmail] = useState(initialData?.email ?? "");
  const [phone, setPhone] = useState(initialData?.phone ?? "");
  const [headline, setHeadline] = useState(initialData?.headline ?? "");
  const [currentTitle, setCurrentTitle] = useState(initialData?.currentTitle ?? "");
  const [currentCompany, setCurrentCompany] = useState(initialData?.currentCompany ?? "");
  const [domicileCity, setDomicileCity] = useState(initialData?.domicileCity ?? "");
  const [highestEducation, setHighestEducation] = useState(
    initialData?.highestEducation ?? "",
  );
  const [institution, setInstitution] = useState(initialData?.institution ?? "");
  const [major, setMajor] = useState(initialData?.major ?? "");
  const [graduationYear, setGraduationYear] = useState(
    initialData?.graduationYear ? String(initialData.graduationYear) : "",
  );
  const [yearsOfExperience, setYearsOfExperience] = useState(
    initialData?.yearsOfExperience !== null && initialData?.yearsOfExperience !== undefined
      ? String(initialData.yearsOfExperience)
      : "",
  );
  const [skills, setSkills] = useState<string[]>(initialData?.skills ?? []);
  const [skillInput, setSkillInput] = useState("");
  const [source, setSource] = useState(initialData?.source ?? "Arsip Pelamar Lama");
  const [linkedinUrl, setLinkedinUrl] = useState(initialData?.linkedinUrl ?? "");
  const [portfolioUrl, setPortfolioUrl] = useState(initialData?.portfolioUrl ?? "");
  const [notes, setNotes] = useState(initialData?.notes ?? "");
  const [consentAttested, setConsentAttested] = useState(
    initialData?.consentBasis === "HR_ATTESTED" || initialData?.consentBasis === "FORM",
  );

  // Antrean multi-berkas (khusus mode create)
  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const addSkillTag = () => {
    const clean = skillInput.trim();
    if (!clean) return;
    if (!skills.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setSkills((prev) => [...prev, clean]);
    }
    setSkillInput("");
  };

  const handleFilesAdded = (fileList: FileList | null) => {
    if (!fileList) return;
    const next: QueuedFile[] = [];
    for (const f of Array.from(fileList)) {
      const lower = f.name.toLowerCase();
      let defaultCat: CandidateDocCategory = "CV";
      if (lower.includes("paklaring") || lower.includes("pengalaman")) {
        defaultCat = "EXPERIENCE_LETTER";
      } else if (lower.includes("ijazah") || lower.includes("transkrip")) {
        defaultCat = "DIPLOMA";
      } else if (lower.includes("sertifikat")) {
        defaultCat = "CERTIFICATE";
      } else if (lower.includes("portofolio") || lower.includes("portfolio")) {
        defaultCat = "PORTFOLIO";
      }

      next.push({
        id: `${f.name}-${Date.now()}-${Math.random()}`,
        file: f,
        category: defaultCat,
        title: f.name.replace(/\.[^/.]+$/, "") || "Berkas Pelamar",
      });
    }
    setQueuedFiles((prev) => [...prev, ...next]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg("Nama lengkap minimal 2 karakter.");
      return;
    }
    if (!email.trim()) {
      setErrorMsg("Alamat email wajib diisi.");
      return;
    }
    if (mode === "create" && !queuedFiles.some((q) => q.category === "CV")) {
      setErrorMsg("Tambahkan minimal satu berkas berkategori CV / Resume.");
      return;
    }

    startTransition(async () => {
      if (mode === "create") {
        const payload = {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          headline: headline.trim() || null,
          currentTitle: currentTitle.trim() || null,
          currentCompany: currentCompany.trim() || null,
          domicileCity: domicileCity.trim() || null,
          highestEducation: highestEducation || null,
          institution: institution.trim() || null,
          major: major.trim() || null,
          graduationYear: graduationYear ? parseInt(graduationYear, 10) : null,
          yearsOfExperience: yearsOfExperience !== "" ? parseInt(yearsOfExperience, 10) : null,
          skills,
          source: source.trim() || null,
          linkedinUrl: linkedinUrl.trim() || null,
          portfolioUrl: portfolioUrl.trim() || null,
          notes: notes.trim() || null,
          consentAttested,
        };

        const formData = new FormData();
        formData.append("payload", JSON.stringify(payload));
        for (const q of queuedFiles) {
          formData.append("files", q.file);
          formData.append("fileCategories", q.category);
          formData.append("fileTitles", q.title);
        }

        const res = await createCandidateWithFilesAction(formData);
        if (!res.ok) {
          setErrorMsg(res.error);
          return;
        }

        if (res.data.failedFiles.length > 0) {
          const msg = CV_VAULT_COPY.form.partialUpload
            .replace("{ok}", String(res.data.uploadedCount))
            .replace("{total}", String(queuedFiles.length))
            .replace("{errors}", res.data.failedFiles.join("; "));
          onSuccess(msg);
        } else {
          onSuccess(CV_VAULT_COPY.form.saveSuccess);
        }
      } else if (initialData) {
        const res = await updateCandidateAction({
          id: initialData.id,
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          headline: headline.trim() || null,
          currentTitle: currentTitle.trim() || null,
          currentCompany: currentCompany.trim() || null,
          domicileCity: domicileCity.trim() || null,
          highestEducation: highestEducation || null,
          institution: institution.trim() || null,
          major: major.trim() || null,
          graduationYear: graduationYear ? parseInt(graduationYear, 10) : null,
          yearsOfExperience: yearsOfExperience !== "" ? parseInt(yearsOfExperience, 10) : null,
          skills,
          source: source.trim() || null,
          linkedinUrl: linkedinUrl.trim() || null,
          portfolioUrl: portfolioUrl.trim() || null,
          notes: notes.trim() || null,
          consentAttested,
        });

        if (!res.ok) {
          setErrorMsg(res.error);
          return;
        }
        onSuccess(CV_VAULT_COPY.form.updateSuccess);
      }
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white w-full sm:max-w-2xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <h2 className="text-base sm:text-lg font-bold text-[#102E50] font-heading">
            {mode === "create" ? CV_VAULT_COPY.form.createTitle : CV_VAULT_COPY.form.editTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={CV_VAULT_COPY.actions.close}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Data Diri */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap <span className="text-[#A8281C]">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email <span className="text-[#A8281C]">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor Telepon / WhatsApp
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Domisili</label>
              <input
                type="text"
                value={domicileCity}
                onChange={(e) => setDomicileCity(e.target.value)}
                placeholder="Jakarta Selatan"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>
          </div>

          {/* Kualifikasi & Pengalaman */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ringkasan Profil / Headline
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Mis. Peneliti Kebijakan Pendidikan | 4 tahun riset kuantitatif"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jabatan Terakhir
              </label>
              <input
                type="text"
                value={currentTitle}
                onChange={(e) => setCurrentTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Instansi / Perusahaan Terakhir
              </label>
              <input
                type="text"
                value={currentCompany}
                onChange={(e) => setCurrentCompany(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pendidikan Terakhir
              </label>
              <select
                value={highestEducation}
                onChange={(e) => setHighestEducation(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm bg-white focus:border-[#102E50] outline-none"
              >
                <option value="">Pilih jenjang</option>
                {Object.entries(EDUCATION_LEVEL_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lama Pengalaman (Tahun)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={yearsOfExperience}
                onChange={(e) => setYearsOfExperience(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Universitas / Institusi
              </label>
              <input
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jurusan</label>
                <input
                  type="text"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Lulus</label>
                <input
                  type="number"
                  min={1960}
                  max={2100}
                  value={graduationYear}
                  onChange={(e) => setGraduationYear(e.target.value)}
                  placeholder="2022"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Keahlian & Bidang */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {CV_VAULT_COPY.form.skillsLabel}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={skillInput}
                onChange={(e) => setSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSkillTag();
                  }
                }}
                placeholder="Stata, R, Advokasi Kebijakan..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
              <button
                type="button"
                onClick={addSkillTag}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">{CV_VAULT_COPY.form.skillsHelp}</p>
            {skills.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {skills.map((s) => (
                  <span
                    key={s}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#102E50]/10 text-[#102E50] text-xs font-semibold"
                  >
                    {s}
                    <button
                      type="button"
                      onClick={() => setSkills((prev) => prev.filter((item) => item !== s))}
                      className="text-slate-500 hover:text-rose-700 cursor-pointer"
                      aria-label={`Hapus ${s}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Sumber & Tautan */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sumber</label>
              <input
                type="text"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">LinkedIn</label>
              <input
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Portofolio</label>
              <input
                type="url"
                value={portfolioUrl}
                onChange={(e) => setPortfolioUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
              />
            </div>
          </div>

          {/* Multi-Upload Berkas (Mode Create) */}
          {mode === "create" && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-700">
                Berkas CV &amp; Kualifikasi <span className="text-[#A8281C]">*</span>
              </label>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  handleFilesAdded(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? "border-[#102E50] bg-[#102E50]/5"
                    : "border-slate-300 hover:border-[#102E50]/60 bg-slate-50/70"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.jpg,.jpeg,.png,.webp"
                  className="hidden"
                  onChange={(e) => handleFilesAdded(e.target.files)}
                />
                <UploadCloud className="w-7 h-7 text-[#102E50] mx-auto mb-2" />
                <p className="text-xs font-medium text-slate-700">{CV_VAULT_COPY.form.uploadHint}</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {CV_VAULT_COPY.form.uploadLimits.replace("{maxMb}", String(DEFAULT_MAX_UPLOAD_MB))}
                </p>
              </div>

              {queuedFiles.length > 0 && (
                <div className="space-y-2">
                  {queuedFiles.map((q) => (
                    <div
                      key={q.id}
                      className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-xl border border-slate-200 bg-white"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <FileText className="w-4 h-4 text-[#102E50] shrink-0" />
                        <input
                          type="text"
                          value={q.title}
                          onChange={(e) =>
                            setQueuedFiles((prev) =>
                              prev.map((item) =>
                                item.id === q.id ? { ...item, title: e.target.value } : item,
                              ),
                            )
                          }
                          className="flex-1 min-w-0 text-xs font-medium text-slate-800 border border-slate-200 rounded-lg px-2.5 py-1.5"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={q.category}
                          onChange={(e) =>
                            setQueuedFiles((prev) =>
                              prev.map((item) =>
                                item.id === q.id
                                  ? { ...item, category: e.target.value as CandidateDocCategory }
                                  : item,
                              ),
                            )
                          }
                          className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                        >
                          {CANDIDATE_DOC_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {CANDIDATE_DOC_CATEGORY_LABELS[cat]}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setQueuedFiles((prev) => prev.filter((item) => item.id !== q.id))
                          }
                          aria-label="Hapus berkas dari antrean"
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Catatan & Izin UU PDP */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan HR</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan singkat kesesuaian kualifikasi..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-[#102E50] outline-none"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={consentAttested}
              onChange={(e) => setConsentAttested(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#102E50] mt-0.5 shrink-0"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              {CV_VAULT_COPY.form.consentCheckbox}
            </span>
          </label>
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-end gap-2 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            {CV_VAULT_COPY.actions.cancel}
          </button>
          <button
            type="button"
            onClick={(e) => {
              const form = (e.currentTarget.closest(".fixed")?.querySelector("form") ??
                null) as HTMLFormElement | null;
              form?.requestSubmit();
            }}
            disabled={isPending}
            className="px-5 py-2.5 rounded-xl bg-[#102E50] hover:bg-[#0c233d] disabled:opacity-60 text-xs font-semibold text-white cursor-pointer min-h-[44px]"
          >
            {isPending ? "Menyimpan..." : CV_VAULT_COPY.actions.save}
          </button>
        </div>
      </div>
    </div>
  );
}
