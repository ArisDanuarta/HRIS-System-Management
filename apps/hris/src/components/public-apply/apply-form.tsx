"use client";

import React, { useState } from "react";
import { CheckCircle2, AlertCircle, Send, MapPin, Briefcase, Calendar } from "lucide-react";
import type { PublicConsentConfig, PublicJobOpeningView } from "@/server/queries/public-job.queries";
import { EDUCATION_LEVEL_LABELS } from "@/lib/enum-labels";
import { CANDIDATE_DOC_CATEGORY_LABELS } from "@/lib/talent-pool-constants";
import { FileDropzone, SelectedPublicFile } from "./file-dropzone";
import { PUBLIC_APPLY_COPY } from "./copy";

interface ApplyFormProps {
  job: PublicJobOpeningView;
  consentConfig: PublicConsentConfig;
}

const EDUCATION_OPTIONS = ["SMA_SMK", "D3", "D4", "S1", "S2", "S3", "OTHER"] as const;

function formatCloseDate(dateInput: Date | string | null): string | null {
  if (!dateInput) return null;
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

export function ApplyForm({ job, consentConfig }: ApplyFormProps) {
  const { formSchema } = job;
  const { builtInFields, optionalFields, customQuestions, documents } = formSchema;

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [domicileCity, setDomicileCity] = useState("");
  const [highestEducation, setHighestEducation] = useState("");
  const [institution, setInstitution] = useState("");
  const [major, setMajor] = useState("");
  const [graduationYear, setGraduationYear] = useState("");
  const [yearsOfExperience, setYearsOfExperience] = useState("");
  const [currentTitle, setCurrentTitle] = useState("");
  const [currentCompany, setCurrentCompany] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [salaryExpectation, setSalaryExpectation] = useState("");
  const [availableStartDate, setAvailableStartDate] = useState("");
  const [customAnswers, setCustomAnswers] = useState<Record<string, unknown>>({});
  const [selectedFiles, setSelectedFiles] = useState<SelectedPublicFile[]>([]);
  const [consentChecked, setConsentChecked] = useState(false);
  const [companyFax, setCompanyFax] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const toggleMultiChoice = (qId: string, option: string) => {
    const prev = Array.isArray(customAnswers[qId]) ? (customAnswers[qId] as string[]) : [];
    const next = prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option];
    setCustomAnswers({ ...customAnswers, [qId]: next });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!consentChecked) {
      setErrorMsg("Centang persetujuan pengelolaan data pribadi di bawah untuk mengirim lamaran.");
      return;
    }

    for (const reqCat of documents.requiredCategories) {
      const hasFile = selectedFiles.some((f) => f.category === reqCat);
      if (!hasFile) {
        const label = CANDIDATE_DOC_CATEGORY_LABELS[reqCat] || reqCat;
        setErrorMsg(`Berkas "${label}" wajib dilampirkan.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        domicileCity: domicileCity.trim() || undefined,
        highestEducation: highestEducation || undefined,
        institution: institution.trim() || undefined,
        major: major.trim() || undefined,
        graduationYear: graduationYear ? Number(graduationYear) : undefined,
        yearsOfExperience: yearsOfExperience !== "" ? Number(yearsOfExperience) : undefined,
        currentTitle: currentTitle.trim() || undefined,
        currentCompany: currentCompany.trim() || undefined,
        linkedinUrl: linkedinUrl.trim() || undefined,
        portfolioUrl: portfolioUrl.trim() || undefined,
        salaryExpectation: salaryExpectation.trim() || undefined,
        availableStartDate: availableStartDate.trim() || undefined,
        consent: true,
        customAnswers,
      };

      const formData = new FormData();
      formData.append("payload", JSON.stringify(payload));
      formData.append("company_fax", companyFax);
      for (const item of selectedFiles) {
        formData.append("files", item.file);
        formData.append("fileCategories", item.category);
        formData.append("fileTitles", item.title);
      }

      const res = await fetch(`/api/lamar/${encodeURIComponent(job.slug)}/submit`, {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || "Lamaran belum bisa dikirim. Periksa kembali isian Anda.");
        return;
      }

      setSuccessMsg(data.message || PUBLIC_APPLY_COPY.successMessage);
    } catch {
      setErrorMsg("Koneksi terputus saat mengirim lamaran. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  };

  if (successMsg) {
    return (
      <div className="bg-white rounded-2xl border border-emerald-200 p-8 sm:p-10 text-center shadow-xs space-y-4">
        <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-7 h-7" />
        </div>
        <h2 className="text-xl font-bold text-[#102E50] font-heading">
          {PUBLIC_APPLY_COPY.successTitle}
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">{successMsg}</p>
        <p className="text-xs text-slate-500 pt-2">
          Pertanyaan atau permintaan penghapusan data dapat dikirim ke{" "}
          <a
            href={`mailto:${consentConfig.contactEmail}`}
            className="text-[#102E50] font-semibold underline"
          >
            {consentConfig.contactEmail}
          </a>
          .
        </p>
      </div>
    );
  }

  const closesLabel = formatCloseDate(job.closesAt);

  return (
    <div className="space-y-6">
      {/* Job Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-4">
        <div className="space-y-2">
          {job.departmentName && (
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#102E50]/8 text-[#102E50] text-xs font-semibold">
              {job.departmentName}
            </span>
          )}
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102E50] font-heading">
            {job.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          {job.employmentType && (
            <span className="inline-flex items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5 text-[#102E50]" />
              {job.employmentType}
            </span>
          )}
          {job.location && (
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#102E50]" />
              {job.location}
            </span>
          )}
          {closesLabel && (
            <span className="inline-flex items-center gap-1.5 text-[#A8281C] font-medium">
              <Calendar className="w-3.5 h-3.5" />
              Batas lamaran: {closesLabel}
            </span>
          )}
        </div>

        {job.description && (
          <div className="pt-2 border-t border-slate-100">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
              Tentang Posisi Ini
            </h2>
            <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
              {job.description}
            </p>
          </div>
        )}

        {job.requirements && (
          <div className="pt-2 border-t border-slate-100">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">
              Kualifikasi
            </h2>
            <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
              {job.requirements}
            </p>
          </div>
        )}
      </div>

      {/* Application Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-xs space-y-7"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 className="text-lg font-bold text-[#102E50] font-heading">Formulir Lamaran</h2>
          <span className="text-xs text-slate-500">{PUBLIC_APPLY_COPY.requiredLegend}</span>
        </div>

        {/* Honeypot anti-bot field (hidden from genuine humans) */}
        <input
          type="text"
          name="company_fax"
          value={companyFax}
          onChange={(e) => setCompanyFax(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#A8281C]" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Section 1: Data Diri */}
        <section className="space-y-4">
          <h3 className="text-sm font-bold text-[#102E50] font-heading">
            {PUBLIC_APPLY_COPY.sections.personal}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap <span className="text-[#A8281C]">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nama lengkap sesuai KTP"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alamat Email Aktif <span className="text-[#A8281C]">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor Telepon / WhatsApp{" "}
                {builtInFields.phoneRequired && <span className="text-[#A8281C]">*</span>}
              </label>
              <input
                type="tel"
                required={builtInFields.phoneRequired}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="0812xxxxxxxx"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kota Domisili Saat Ini{" "}
                {builtInFields.domicileRequired && <span className="text-[#A8281C]">*</span>}
              </label>
              <input
                type="text"
                required={builtInFields.domicileRequired}
                value={domicileCity}
                onChange={(e) => setDomicileCity(e.target.value)}
                placeholder="Contoh: Jakarta Selatan / Bandung"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
              />
            </div>
          </div>
        </section>

        {/* Section 2: Pendidikan & Pengalaman */}
        <section className="space-y-4 pt-2 border-t border-slate-100">
          <h3 className="text-sm font-bold text-[#102E50] font-heading">
            {PUBLIC_APPLY_COPY.sections.education}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pendidikan Terakhir{" "}
                {builtInFields.educationRequired && <span className="text-[#A8281C]">*</span>}
              </label>
              <select
                required={builtInFields.educationRequired}
                value={highestEducation}
                onChange={(e) => setHighestEducation(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
              >
                <option value="">-- Pilih Pendidikan Terakhir --</option>
                {EDUCATION_OPTIONS.map((code) => (
                  <option key={code} value={code}>
                    {EDUCATION_LEVEL_LABELS[code] || code}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Institusi / Universitas{" "}
                {builtInFields.educationRequired && <span className="text-[#A8281C]">*</span>}
              </label>
              <input
                type="text"
                required={builtInFields.educationRequired}
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Contoh: Universitas Indonesia"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jurusan / Program Studi
              </label>
              <input
                type="text"
                value={major}
                onChange={(e) => setMajor(e.target.value)}
                placeholder="Contoh: Kebijakan Publik / Pendidikan"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tahun Lulus
                </label>
                <input
                  type="number"
                  min={1960}
                  max={2100}
                  value={graduationYear}
                  onChange={(e) => setGraduationYear(e.target.value)}
                  placeholder="2022"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pengalaman (Thn)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={yearsOfExperience}
                  onChange={(e) => setYearsOfExperience(e.target.value)}
                  placeholder="2"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Posisi / Jabatan Saat Ini atau Terakhir{" "}
                {builtInFields.currentPositionRequired && (
                  <span className="text-[#A8281C]">*</span>
                )}
              </label>
              <input
                type="text"
                required={builtInFields.currentPositionRequired}
                value={currentTitle}
                onChange={(e) => setCurrentTitle(e.target.value)}
                placeholder="Contoh: Asisten Peneliti"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Instansi / Perusahaan Saat Ini atau Terakhir
              </label>
              <input
                type="text"
                value={currentCompany}
                onChange={(e) => setCurrentCompany(e.target.value)}
                placeholder="Nama lembaga / perusahaan"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
              />
            </div>
          </div>
        </section>

        {/* Section 3: Optional Fields */}
        {(optionalFields.linkedin ||
          optionalFields.portfolio ||
          optionalFields.salaryExpectation ||
          optionalFields.availableStartDate) && (
          <section className="space-y-4 pt-2 border-t border-slate-100">
            <h3 className="text-sm font-bold text-[#102E50] font-heading">
              {PUBLIC_APPLY_COPY.sections.additionalInfo}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {optionalFields.linkedin && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tautan Profil LinkedIn
                  </label>
                  <input
                    type="url"
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="https://linkedin.com/in/username"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                  />
                </div>
              )}

              {optionalFields.portfolio && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tautan Portofolio / Tulisan
                  </label>
                  <input
                    type="url"
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                  />
                </div>
              )}

              {optionalFields.salaryExpectation && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ekspektasi Gaji Bulanan
                  </label>
                  <input
                    type="text"
                    value={salaryExpectation}
                    onChange={(e) => setSalaryExpectation(e.target.value)}
                    placeholder="Contoh: Rp 8.000.000 - Rp 10.000.000"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                  />
                </div>
              )}

              {optionalFields.availableStartDate && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ketersediaan Mulai Bekerja
                  </label>
                  <input
                    type="text"
                    value={availableStartDate}
                    onChange={(e) => setAvailableStartDate(e.target.value)}
                    placeholder="Contoh: Segera / 1 bulan setelah penawaran"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                  />
                </div>
              )}
            </div>
          </section>
        )}

        {/* Section 4: Custom Questions */}
        {customQuestions.length > 0 && (
          <section className="space-y-4 pt-2 border-t border-slate-100">
            <h3 className="text-sm font-bold text-[#102E50] font-heading">
              {PUBLIC_APPLY_COPY.sections.questions}
            </h3>
            <div className="space-y-4">
              {customQuestions.map((q) => {
                const currentVal = customAnswers[q.id];
                return (
                  <div key={q.id} className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-800">
                      {q.label} {q.required && <span className="text-[#A8281C]">*</span>}
                    </label>

                    {q.type === "short_text" && (
                      <input
                        type="text"
                        required={q.required}
                        value={typeof currentVal === "string" ? currentVal : ""}
                        onChange={(e) =>
                          setCustomAnswers({ ...customAnswers, [q.id]: e.target.value })
                        }
                        placeholder={q.placeholder || "Tulis jawaban singkat..."}
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                      />
                    )}

                    {q.type === "paragraph" && (
                      <textarea
                        rows={3}
                        required={q.required}
                        value={typeof currentVal === "string" ? currentVal : ""}
                        onChange={(e) =>
                          setCustomAnswers({ ...customAnswers, [q.id]: e.target.value })
                        }
                        placeholder={q.placeholder || "Jelaskan jawaban Anda..."}
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                      />
                    )}

                    {q.type === "yes_no" && (
                      <div className="flex items-center gap-4 pt-1">
                        {["Ya", "Tidak"].map((opt) => (
                          <label
                            key={opt}
                            className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-700 cursor-pointer min-h-[44px]"
                          >
                            <input
                              type="radio"
                              name={`q_${q.id}`}
                              required={q.required}
                              checked={currentVal === opt}
                              onChange={() => setCustomAnswers({ ...customAnswers, [q.id]: opt })}
                              className="text-[#102E50]"
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    {q.type === "single_choice" && (
                      <div className="space-y-1.5 pt-1">
                        {(q.options || []).map((opt) => (
                          <label
                            key={opt}
                            className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 cursor-pointer py-1"
                          >
                            <input
                              type="radio"
                              name={`q_${q.id}`}
                              required={q.required}
                              checked={currentVal === opt}
                              onChange={() => setCustomAnswers({ ...customAnswers, [q.id]: opt })}
                              className="text-[#102E50]"
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    {q.type === "multiple_choice" && (
                      <div className="space-y-1.5 pt-1">
                        {(q.options || []).map((opt) => {
                          const selected =
                            Array.isArray(currentVal) && currentVal.includes(opt);
                          return (
                            <label
                              key={opt}
                              className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-700 cursor-pointer py-1"
                            >
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => toggleMultiChoice(q.id, opt)}
                                className="rounded border-slate-300 text-[#102E50]"
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Section 5: File Upload */}
        <section className="space-y-3 pt-2 border-t border-slate-100">
          <h3 className="text-sm font-bold text-[#102E50] font-heading">
            {PUBLIC_APPLY_COPY.sections.documents}
          </h3>
          <FileDropzone
            enabledCategories={documents.enabledCategories}
            requiredCategories={documents.requiredCategories}
            maxFileSizeMb={documents.maxFileSizeMb}
            maxFilesCount={documents.maxFilesCount}
            selectedFiles={selectedFiles}
            onChange={setSelectedFiles}
            onError={setErrorMsg}
          />
        </section>

        {/* Section 6: UU PDP Consent */}
        <section className="space-y-3 pt-2 border-t border-slate-100">
          <h3 className="text-sm font-bold text-[#102E50] font-heading">
            {PUBLIC_APPLY_COPY.sections.consent}
          </h3>
          <label className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50/70 p-4 cursor-pointer">
            <input
              type="checkbox"
              required
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-[#102E50] shrink-0"
            />
            <span className="text-xs sm:text-sm text-slate-700 leading-relaxed">
              {consentConfig.consentText}{" "}
              <span className="text-[#A8281C] font-semibold">*</span>
            </span>
          </label>
        </section>

        {/* Submit Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#102E50] text-white text-sm font-bold hover:bg-[#0c233d] disabled:opacity-60 shadow-sm cursor-pointer transition-colors"
          >
            <Send className="w-4 h-4" />
            <span>
              {submitting ? PUBLIC_APPLY_COPY.submittingButton : PUBLIC_APPLY_COPY.submitButton}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
