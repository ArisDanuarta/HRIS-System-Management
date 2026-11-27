"use client";

import React, { useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Mail,
  MapPin,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { PspkLogo } from "@pspk/ui";
import type {
  PublicConsentConfig,
  PublicJobOpeningView,
} from "@/server/queries/public-job.queries";
import { EDUCATION_LEVEL_LABELS } from "@/lib/enum-labels";
import { CANDIDATE_DOC_CATEGORY_LABELS } from "@/lib/talent-pool-constants";
import {
  DEFAULT_RECRUITMENT_DOMAINS,
  DEFAULT_RECRUITMENT_SKILLS,
} from "@/lib/recruitment-constants";
import { FileDropzone, SelectedPublicFile } from "./file-dropzone";
import { FormattedJobText } from "./formatted-job-text";
import { PUBLIC_APPLY_COPY } from "./copy";

interface ApplyFormProps {
  job: PublicJobOpeningView;
  consentConfig: PublicConsentConfig;
}

interface PublicWorkExperienceDraft {
  id: string;
  companyName: string;
  jobTitle: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  description: string;
}

const EDUCATION_OPTIONS = ["SMA_SMK", "D3", "D4", "S1", "S2", "S3", "OTHER"] as const;

const INPUT_CLASS =
  "w-full min-h-[44px] rounded-xl border border-[#cbd5e1] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#1b2430] placeholder:text-[#64748b] transition-colors focus:outline-none";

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

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function isValidHttpUrl(val: string): boolean {
  try {
    const parsed = new URL(val.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

interface SectionHeadingProps {
  stepNumber: string;
  title: string;
  description?: string;
  isComplete?: boolean;
}

function SectionHeading({
  stepNumber,
  title,
  description,
  isComplete = false,
}: SectionHeadingProps) {
  return (
    <div className="flex items-start gap-3">
      <span
        className={`mt-0.5 w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 transition-colors ${
          isComplete
            ? "bg-emerald-600 text-white"
            : "bg-[#f0f4f8] text-[#102E50] border border-[#d9e2ec]"
        }`}
        aria-hidden="true"
      >
        {isComplete ? <Check className="w-3.5 h-3.5" /> : stepNumber}
      </span>
      <div className="min-w-0">
        <h3 className="text-base font-bold text-[#102E50] font-heading leading-snug">{title}</h3>
        {description && <p className="text-xs text-[#5b6675] mt-0.5">{description}</p>}
      </div>
    </div>
  );
}

interface FieldErrorProps {
  id: string;
  message?: string;
}

function FieldError({ id, message }: FieldErrorProps) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-xs font-medium text-[#A8281C] flex items-center gap-1.5">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

export function ApplyForm({ job, consentConfig }: ApplyFormProps) {
  const { formSchema } = job;
  const { builtInFields, optionalFields, customQuestions, documents } = formSchema;

  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const errorAlertRef = useRef<HTMLDivElement>(null);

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
  const [workExperiences, setWorkExperiences] = useState<PublicWorkExperienceDraft[]>([]);
  const [selectedDomains, setSelectedDomains] = useState<string[]>([]);
  const [domainInput, setDomainInput] = useState("");
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [salaryExpectation, setSalaryExpectation] = useState("");
  const [availableStartDate, setAvailableStartDate] = useState("");
  const [customAnswers, setCustomAnswers] = useState<Record<string, unknown>>({});
  const [selectedFiles, setSelectedFiles] = useState<SelectedPublicFile[]>([]);
  const [consentChecked, setConsentChecked] = useState(false);
  const [companyFax, setCompanyFax] = useState("");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [mobileBriefExpanded, setMobileBriefExpanded] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const hasOptionalSection =
    optionalFields.linkedin ||
    optionalFields.portfolio ||
    optionalFields.salaryExpectation ||
    optionalFields.availableStartDate;
  const hasQuestionsSection = customQuestions.length > 0;

  const clearFieldError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const setSingleFieldError = (key: string, msg: string | undefined) => {
    setFieldErrors((prev) => {
      if (!msg) {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      }
      return { ...prev, [key]: msg };
    });
  };

  const validateSingleField = (key: string, value: string): string | undefined => {
    const trimmed = value.trim();
    switch (key) {
      case "fullName":
        if (!trimmed) return "Nama lengkap wajib diisi.";
        if (trimmed.length < 2) return "Nama lengkap minimal 2 karakter.";
        return undefined;
      case "email":
        if (!trimmed) return "Alamat email aktif wajib diisi.";
        if (!isValidEmail(trimmed))
          return "Format email belum tepat. Contoh: nama@domain.com.";
        return undefined;
      case "phone":
        if (builtInFields.phoneRequired && !trimmed) return "Nomor telepon wajib diisi.";
        if (trimmed && trimmed.length < 6) return "Nomor telepon minimal 6 digit.";
        return undefined;
      case "domicileCity":
        if (builtInFields.domicileRequired && !trimmed) return "Kota domisili wajib diisi.";
        if (trimmed && trimmed.length < 2) return "Kota domisili minimal 2 karakter.";
        return undefined;
      case "highestEducation":
        if (builtInFields.educationRequired && !trimmed)
          return "Pilih pendidikan terakhir Anda.";
        return undefined;
      case "institution":
        if (builtInFields.educationRequired && !trimmed)
          return "Nama institusi / universitas wajib diisi.";
        if (trimmed && trimmed.length < 2) return "Nama institusi minimal 2 karakter.";
        return undefined;
      case "graduationYear":
        if (trimmed) {
          const yr = Number(trimmed);
          if (!/^\d{4}$/.test(trimmed) || yr < 1960 || yr > 2100) {
            return "Masukkan tahun lulus 4 digit (1960 sampai 2100).";
          }
        }
        return undefined;
      case "yearsOfExperience":
        if (trimmed) {
          const yrs = Number(trimmed);
          if (!/^\d+$/.test(trimmed) || yrs < 0 || yrs > 60) {
            return "Masukkan angka pengalaman kerja antara 0 sampai 60 tahun.";
          }
        }
        return undefined;
      case "currentTitle":
        if (builtInFields.currentPositionRequired && !trimmed)
          return "Posisi saat ini / terakhir wajib diisi.";
        if (trimmed && trimmed.length < 2) return "Posisi minimal 2 karakter.";
        return undefined;
      case "linkedinUrl":
        if (trimmed && !isValidHttpUrl(trimmed))
          return "Masukkan tautan lengkap diawali https:// atau http://.";
        return undefined;
      case "portfolioUrl":
        if (trimmed && !isValidHttpUrl(trimmed))
          return "Masukkan tautan lengkap diawali https:// atau http://.";
        return undefined;
      default:
        return undefined;
    }
  };

  const handleBlurField = (key: string, value: string) => {
    const err = validateSingleField(key, value);
    setSingleFieldError(key, err);
  };

  const toggleMultiChoice = (qId: string, option: string) => {
    const prev = Array.isArray(customAnswers[qId]) ? (customAnswers[qId] as string[]) : [];
    const next = prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option];
    setCustomAnswers({ ...customAnswers, [qId]: next });
    clearFieldError(`custom_${qId}`);
  };

  const addWorkExperienceRow = () => {
    if (workExperiences.length >= 8) return;
    setWorkExperiences((prev) => [
      ...prev,
      {
        id: `exp_${Date.now()}_${prev.length}`,
        companyName: "",
        jobTitle: "",
        startDate: "",
        endDate: "",
        isCurrent: false,
        description: "",
      },
    ]);
    clearFieldError("workExperiences");
  };

  const updateWorkExperienceRow = (id: string, patch: Partial<PublicWorkExperienceDraft>) => {
    setWorkExperiences((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
    clearFieldError("workExperiences");
  };

  const removeWorkExperienceRow = (id: string) => {
    setWorkExperiences((prev) => prev.filter((row) => row.id !== id));
    clearFieldError("workExperiences");
  };

  const toggleTagValue = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    raw: string,
    maxItems: number,
  ) => {
    const clean = raw.trim();
    if (!clean) return;
    const exists = list.some((item) => item.toLowerCase() === clean.toLowerCase());
    if (exists) {
      setter(list.filter((item) => item.toLowerCase() !== clean.toLowerCase()));
    } else if (list.length < maxItems) {
      setter([...list, clean]);
    }
  };

  const addCustomTagValue = (
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    raw: string,
    clearInput: () => void,
    maxItems: number,
  ) => {
    const clean = raw.trim();
    if (!clean) return;
    if (!list.some((item) => item.toLowerCase() === clean.toLowerCase()) && list.length < maxItems) {
      setter([...list, clean]);
    }
    clearInput();
  };

  const sectionStatus = useMemo(() => {
    const personalReady =
      fullName.trim().length >= 2 &&
      isValidEmail(email) &&
      (!builtInFields.phoneRequired || phone.trim().length >= 6) &&
      (!builtInFields.domicileRequired || domicileCity.trim().length >= 2);

    const educationReady =
      (!builtInFields.educationRequired ||
        (highestEducation !== "" && institution.trim().length >= 2)) &&
      (!builtInFields.currentPositionRequired || currentTitle.trim().length >= 2);

    const questionsReady = customQuestions.every((q) => {
      if (!q.required) return true;
      const val = customAnswers[q.id];
      if (Array.isArray(val)) return val.length > 0;
      return typeof val === "string" && val.trim().length > 0;
    });

    const docsReady = documents.requiredCategories.every((reqCat) =>
      selectedFiles.some((f) => f.category === reqCat),
    );

    const consentReady = consentChecked;

    const items = [
      { id: "sec-personal", label: PUBLIC_APPLY_COPY.sections.personal, done: personalReady },
      { id: "sec-education", label: PUBLIC_APPLY_COPY.sections.education, done: educationReady },
      ...(hasQuestionsSection
        ? [{ id: "sec-questions", label: PUBLIC_APPLY_COPY.sections.questions, done: questionsReady }]
        : []),
      { id: "sec-documents", label: PUBLIC_APPLY_COPY.sections.documents, done: docsReady },
      { id: "sec-consent", label: PUBLIC_APPLY_COPY.sections.consent, done: consentReady },
    ];

    const completedCount = items.filter((item) => item.done).length;
    const percent = Math.round((completedCount / items.length) * 100);

    return {
      personalReady,
      educationReady,
      questionsReady,
      docsReady,
      consentReady,
      items,
      completedCount,
      totalCount: items.length,
      percent,
    };
  }, [
    fullName,
    email,
    phone,
    domicileCity,
    builtInFields,
    highestEducation,
    institution,
    currentTitle,
    customQuestions,
    customAnswers,
    hasQuestionsSection,
    documents.requiredCategories,
    selectedFiles,
    consentChecked,
  ]);

  const scrollToElement = (elementId: string) => {
    const target = document.getElementById(elementId);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const nextErrors: Record<string, string> = {};
    const fieldsToValidate: Array<[string, string]> = [
      ["fullName", fullName],
      ["email", email],
      ["phone", phone],
      ["domicileCity", domicileCity],
      ["highestEducation", highestEducation],
      ["institution", institution],
      ["graduationYear", graduationYear],
      ["yearsOfExperience", yearsOfExperience],
      ["currentTitle", currentTitle],
      ...(optionalFields.linkedin ? ([["linkedinUrl", linkedinUrl]] as Array<[string, string]>) : []),
      ...(optionalFields.portfolio ? ([["portfolioUrl", portfolioUrl]] as Array<[string, string]>) : []),
    ];

    for (const [key, val] of fieldsToValidate) {
      const msg = validateSingleField(key, val);
      if (msg) nextErrors[key] = msg;
    }

    const nonEmptyWorkExps = workExperiences.filter(
      (w) =>
        w.jobTitle.trim() !== "" ||
        w.companyName.trim() !== "" ||
        w.description.trim() !== "" ||
        w.startDate !== "",
    );
    const hasInvalidWorkExp = nonEmptyWorkExps.some(
      (w) => w.jobTitle.trim().length < 2 || w.companyName.trim().length < 2,
    );
    if (hasInvalidWorkExp) {
      nextErrors.workExperiences =
        "Lengkapi jabatan dan nama instansi (minimal 2 karakter) pada setiap riwayat pengalaman kerja yang diisi.";
    }

    for (const q of customQuestions) {
      if (!q.required) continue;
      const val = customAnswers[q.id];
      const empty =
        val === undefined ||
        val === null ||
        (typeof val === "string" && val.trim() === "") ||
        (Array.isArray(val) && val.length === 0);
      if (empty) {
        nextErrors[`custom_${q.id}`] = `Pertanyaan "${q.label}" wajib dijawab.`;
      }
    }

    for (const reqCat of documents.requiredCategories) {
      const hasFile = selectedFiles.some((f) => f.category === reqCat);
      if (!hasFile) {
        const label = CANDIDATE_DOC_CATEGORY_LABELS[reqCat] || reqCat;
        nextErrors.documents = `Berkas "${label}" wajib dilampirkan.`;
        break;
      }
    }

    if (!consentChecked) {
      nextErrors.consent =
        "Centang persetujuan pengelolaan data pribadi di bawah untuk mengirim lamaran.";
    }

    setFieldErrors(nextErrors);

    const errorKeys = Object.keys(nextErrors);
    if (errorKeys.length > 0) {
      const firstKey = errorKeys[0]!;
      setErrorMsg(
        errorKeys.length === 1
          ? nextErrors[firstKey]!
          : `Terdapat ${errorKeys.length} bagian yang perlu dilengkapi atau diperbaiki sebelum mengirim lamaran.`,
      );

      requestAnimationFrame(() => {
        if (firstKey === "documents") {
          scrollToElement(`${uid}-sec-documents`);
        } else if (firstKey === "workExperiences") {
          scrollToElement(`${uid}-sec-education`);
        } else if (firstKey === "consent") {
          const el = document.getElementById(`${uid}-consent`);
          el?.focus();
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        } else if (firstKey.startsWith("custom_")) {
          const qId = firstKey.replace("custom_", "");
          const el =
            document.getElementById(`${uid}-custom-${qId}`) ||
            document.getElementById(`${uid}-sec-questions`);
          el?.focus();
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        } else {
          const el = document.getElementById(`${uid}-${firstKey}`);
          el?.focus();
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
      return;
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
        graduationYear: graduationYear.trim() ? Number(graduationYear.trim()) : undefined,
        yearsOfExperience:
          yearsOfExperience.trim() !== "" ? Number(yearsOfExperience.trim()) : undefined,
        currentTitle: currentTitle.trim() || undefined,
        currentCompany: currentCompany.trim() || undefined,
        skills: optionalFields.skillsAndDomains ? selectedSkills : [],
        domains: optionalFields.skillsAndDomains ? selectedDomains : [],
        workExperiences: optionalFields.workHistory
          ? nonEmptyWorkExps.map((w) => ({
              companyName: w.companyName.trim(),
              jobTitle: w.jobTitle.trim(),
              startDate: w.startDate || null,
              endDate: w.isCurrent ? null : w.endDate || null,
              isCurrent: w.isCurrent,
              description: w.description.trim() || null,
            }))
          : [],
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
        requestAnimationFrame(() => {
          errorAlertRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        });
        return;
      }

      setSuccessMsg(data.message || PUBLIC_APPLY_COPY.successMessage);
    } catch {
      setErrorMsg("Koneksi terputus saat mengirim lamaran. Silakan coba lagi.");
      requestAnimationFrame(() => {
        errorAlertRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (successMsg) {
    return (
      <div className="max-w-xl mx-auto my-6 sm:my-10 bg-white rounded-2xl border border-[#e1e6ed] shadow-xs overflow-hidden">
        <div className="relative bg-[#102E50] px-6 py-7 text-center text-white overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -bottom-16 opacity-10"
            style={{ filter: "brightness(0) invert(1)" }}
          >
            <PspkLogo variant="static" size={210} title={null} />
          </div>
          <div className="relative z-10 inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white shadow-sm mb-3">
            <PspkLogo variant="draw" size={48} title="PSPK" />
          </div>
          <p className="relative z-10 text-xs font-semibold text-[#FCD34D]">
            Konfirmasi Penerimaan Lamaran
          </p>
        </div>

        <div className="p-7 sm:p-9 text-center space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>Terkirim untuk posisi {job.title}</span>
          </div>

          <h1 className="text-2xl font-bold text-[#102E50] font-heading">
            {PUBLIC_APPLY_COPY.successTitle}
          </h1>

          <p className="text-sm text-[#334e68] leading-relaxed max-w-md mx-auto">{successMsg}</p>

          <div className="rounded-xl bg-[#f5f7fa] border border-[#e1e6ed] p-4 text-xs text-[#5b6675] space-y-1">
            <p>
              Pertanyaan atau permintaan terkait pelindungan data pribadi (UU PDP) dapat dikirim ke:
            </p>
            <a
              href={`mailto:${consentConfig.contactEmail}`}
              className="inline-flex items-center gap-1.5 text-[#102E50] font-semibold underline underline-offset-4"
            >
              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{consentConfig.contactEmail}</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  const closesLabel = formatCloseDate(job.closesAt);

  let stepCounter = 1;
  const nextStep = () => String(stepCounter++).padStart(2, "0");
  const stepPersonal = nextStep();
  const stepEducation = nextStep();
  const stepOptional = hasOptionalSection ? nextStep() : null;
  const stepQuestions = hasQuestionsSection ? nextStep() : null;
  const stepDocuments = nextStep();
  const stepConsent = nextStep();

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Editorial Navy Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#102E50] text-white p-6 sm:p-8 lg:p-10 shadow-sm">
        {/* Official PSPK Geometric Logo Watermark */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -bottom-20 sm:-right-8 sm:-bottom-24 select-none opacity-[0.09]"
          style={{ filter: "brightness(0) invert(1)" }}
        >
          <PspkLogo variant="assemble" size={360} title={null} className="overflow-visible" />
        </div>

        <div className="relative z-10 max-w-3xl space-y-4">
          {job.departmentName && (
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#F2AF3E]/15 border border-[#F2AF3E]/35 text-[#FCD34D] text-xs font-semibold tracking-wide">
              {job.departmentName}
            </span>
          )}

          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white font-heading leading-[1.18] tracking-tight">
            {job.title}
          </h1>

          <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs">
            {job.employmentType && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-white/95 font-medium">
                <Briefcase className="w-3.5 h-3.5 text-[#F2AF3E]" aria-hidden="true" />
                {job.employmentType}
              </span>
            )}
            {job.location && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 border border-white/15 text-white/95 font-medium">
                <MapPin className="w-3.5 h-3.5 text-[#F2AF3E]" aria-hidden="true" />
                {job.location}
              </span>
            )}
            {closesLabel && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#A8281C]/35 border border-rose-300/35 text-rose-100 font-semibold">
                <Calendar className="w-3.5 h-3.5 text-[#FCD34D]" aria-hidden="true" />
                Batas lamaran: {closesLabel}
              </span>
            )}
          </div>

          <div className="pt-2 lg:hidden">
            <button
              type="button"
              onClick={() => scrollToElement(`${uid}-formulir-lamaran`)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F2AF3E] hover:bg-[#e09d2c] text-[#102E50] text-xs font-bold transition-colors cursor-pointer shadow-xs"
            >
              <span>Langsung ke Formulir</span>
              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Split Workspace: Job Brief & Live Checklist (Left) + Application Form (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left Sticky Column */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 space-y-5">
          {/* Job Description & Requirements */}
          {(job.description || job.requirements) && (
            <div className="bg-white rounded-2xl border border-[#e1e6ed] p-5 sm:p-6 shadow-2xs space-y-5">
              <div className="flex items-center justify-between gap-2 lg:block">
                <h2 className="text-base font-bold text-[#102E50] font-heading">
                  Informasi Posisi
                </h2>
                <button
                  type="button"
                  onClick={() => setMobileBriefExpanded((v) => !v)}
                  aria-expanded={mobileBriefExpanded}
                  className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#102E50] bg-[#f0f4f8] cursor-pointer"
                >
                  <span>{mobileBriefExpanded ? "Ringkas" : "Lihat Detail"}</span>
                  {mobileBriefExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className={`${mobileBriefExpanded ? "block" : "hidden lg:block"} space-y-5`}>
                {job.description && (
                  <div className="space-y-2 pt-2 border-t border-[#f0f4f8]">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#486581]">
                      Tentang Posisi Ini
                    </h3>
                    <FormattedJobText text={job.description} />
                  </div>
                )}

                {job.requirements && (
                  <div className="space-y-2 pt-4 border-t border-[#f0f4f8]">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#486581]">
                      Kualifikasi
                    </h3>
                    <FormattedJobText text={job.requirements} />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Interactive Checklist Card (Desktop Sticky) */}
          <div className="hidden lg:block bg-white rounded-2xl border border-[#e1e6ed] p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#102E50] font-heading">
                Kelengkapan Lamaran
              </h2>
              <span className="text-xs font-bold text-[#102E50] tabular-nums">
                {sectionStatus.completedCount}/{sectionStatus.totalCount} bagian
              </span>
            </div>

            <div
              className="h-2 w-full rounded-full bg-[#f0f4f8] overflow-hidden"
              role="progressbar"
              aria-valuenow={sectionStatus.percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progres kelengkapan formulir lamaran"
            >
              <div
                className="h-full rounded-full bg-[#102E50] transition-all duration-300"
                style={{ width: `${sectionStatus.percent}%` }}
              />
            </div>

            <ul className="space-y-1.5">
              {sectionStatus.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => scrollToElement(`${uid}-${item.id}`)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-xs hover:bg-[#f5f7fa] transition-colors cursor-pointer group"
                  >
                    <span
                      className={`font-medium transition-colors ${
                        item.done
                          ? "text-emerald-800"
                          : "text-[#486581] group-hover:text-[#102E50]"
                      }`}
                    >
                      {item.label}
                    </span>
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        item.done
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-100 text-slate-400"
                      }`}
                    >
                      <Check className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* HR Contact Note */}
          <div className="bg-white rounded-2xl border border-[#e1e6ed] px-5 py-4 shadow-2xs flex items-start gap-3 text-xs text-[#5b6675]">
            <ShieldCheck className="w-4 h-4 text-[#102E50] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-[#102E50]">Butuh bantuan terkait lamaran?</p>
              <p>
                Hubungi tim rekrutmen PSPK di{" "}
                <a
                  href={`mailto:${consentConfig.contactEmail}`}
                  className="text-[#102E50] font-semibold underline underline-offset-2"
                >
                  {consentConfig.contactEmail}
                </a>
                .
              </p>
            </div>
          </div>
        </aside>

        {/* Right Application Form */}
        <div className="lg:col-span-7" id={`${uid}-formulir-lamaran`}>
          <form
            ref={formRef}
            onSubmit={handleSubmit}
            noValidate
            aria-labelledby={`${uid}-form-title`}
            className="public-apply-form bg-white rounded-2xl border border-[#e1e6ed] p-5 sm:p-8 shadow-2xs space-y-8"
          >
            {/* Form Header */}
            <div className="space-y-3 border-b border-[#f0f4f8] pb-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id={`${uid}-form-title`} className="text-xl font-bold text-[#102E50] font-heading">
                  Formulir Lamaran
                </h2>
                <span className="text-xs text-[#5b6675]">{PUBLIC_APPLY_COPY.requiredLegend}</span>
              </div>

              {/* Compact Mobile Progress Bar */}
              <div className="lg:hidden space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-[#486581]">
                  <span>Progres pengisian</span>
                  <span className="tabular-nums font-bold text-[#102E50]">
                    {sectionStatus.completedCount}/{sectionStatus.totalCount} bagian
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#f0f4f8] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#102E50] transition-all duration-300"
                    style={{ width: `${sectionStatus.percent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Honeypot anti-bot field (hidden from humans and screen readers) */}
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
                ref={errorAlertRef}
                role="alert"
                aria-live="polite"
                className="rounded-xl border border-[#A8281C]/30 bg-rose-50 px-4 py-3.5 text-xs sm:text-sm text-[#8f2217] flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#A8281C]" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Section 1: Data Diri */}
            <section
              id={`${uid}-sec-personal`}
              data-section-anchor="true"
              className="space-y-5"
            >
              <SectionHeading
                stepNumber={stepPersonal}
                title={PUBLIC_APPLY_COPY.sections.personal}
                description={PUBLIC_APPLY_COPY.sectionDescriptions.personal}
                isComplete={sectionStatus.personalReady}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor={`${uid}-fullName`}
                    className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                  >
                    Nama Lengkap <span className="text-[#A8281C]" aria-hidden="true">*</span>
                  </label>
                  <input
                    id={`${uid}-fullName`}
                    name="fullName"
                    type="text"
                    required
                    minLength={2}
                    autoComplete="name"
                    enterKeyHint="next"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      clearFieldError("fullName");
                    }}
                    onBlur={(e) => handleBlurField("fullName", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.fullName)}
                    aria-describedby={fieldErrors.fullName ? `${uid}-err-fullName` : undefined}
                    placeholder="Nama lengkap sesuai KTP"
                    className={INPUT_CLASS}
                  />
                  <FieldError id={`${uid}-err-fullName`} message={fieldErrors.fullName} />
                </div>

                <div>
                  <label
                    htmlFor={`${uid}-email`}
                    className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                  >
                    Alamat Email Aktif <span className="text-[#A8281C]" aria-hidden="true">*</span>
                  </label>
                  <input
                    id={`${uid}-email`}
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="next"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearFieldError("email");
                    }}
                    onBlur={(e) => handleBlurField("email", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.email)}
                    aria-describedby={fieldErrors.email ? `${uid}-err-email` : undefined}
                    placeholder="nama@email.com"
                    className={INPUT_CLASS}
                  />
                  <FieldError id={`${uid}-err-email`} message={fieldErrors.email} />
                </div>

                <div>
                  <label
                    htmlFor={`${uid}-phone`}
                    className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                  >
                    Nomor Telepon / WhatsApp{" "}
                    {builtInFields.phoneRequired && (
                      <span className="text-[#A8281C]" aria-hidden="true">*</span>
                    )}
                  </label>
                  <input
                    id={`${uid}-phone`}
                    name="phone"
                    type="tel"
                    required={builtInFields.phoneRequired}
                    autoComplete="tel"
                    inputMode="tel"
                    enterKeyHint="next"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      clearFieldError("phone");
                    }}
                    onBlur={(e) => handleBlurField("phone", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.phone)}
                    aria-describedby={fieldErrors.phone ? `${uid}-err-phone` : undefined}
                    placeholder="0812xxxxxxxx"
                    className={INPUT_CLASS}
                  />
                  <FieldError id={`${uid}-err-phone`} message={fieldErrors.phone} />
                </div>

                <div>
                  <label
                    htmlFor={`${uid}-domicileCity`}
                    className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                  >
                    Kota Domisili Saat Ini{" "}
                    {builtInFields.domicileRequired && (
                      <span className="text-[#A8281C]" aria-hidden="true">*</span>
                    )}
                  </label>
                  <input
                    id={`${uid}-domicileCity`}
                    name="domicileCity"
                    type="text"
                    required={builtInFields.domicileRequired}
                    autoComplete="address-level2"
                    enterKeyHint="next"
                    value={domicileCity}
                    onChange={(e) => {
                      setDomicileCity(e.target.value);
                      clearFieldError("domicileCity");
                    }}
                    onBlur={(e) => handleBlurField("domicileCity", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.domicileCity)}
                    aria-describedby={
                      fieldErrors.domicileCity ? `${uid}-err-domicileCity` : undefined
                    }
                    placeholder="Contoh: Jakarta Selatan / Bandung"
                    className={INPUT_CLASS}
                  />
                  <FieldError id={`${uid}-err-domicileCity`} message={fieldErrors.domicileCity} />
                </div>
              </div>
            </section>

            {/* Section 2: Pendidikan & Pengalaman */}
            <section
              id={`${uid}-sec-education`}
              data-section-anchor="true"
              className="space-y-5 pt-6 border-t border-[#f0f4f8]"
            >
              <SectionHeading
                stepNumber={stepEducation}
                title={PUBLIC_APPLY_COPY.sections.education}
                description={PUBLIC_APPLY_COPY.sectionDescriptions.education}
                isComplete={sectionStatus.educationReady}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor={`${uid}-highestEducation`}
                    className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                  >
                    Pendidikan Terakhir{" "}
                    {builtInFields.educationRequired && (
                      <span className="text-[#A8281C]" aria-hidden="true">*</span>
                    )}
                  </label>
                  <select
                    id={`${uid}-highestEducation`}
                    name="highestEducation"
                    required={builtInFields.educationRequired}
                    value={highestEducation}
                    onChange={(e) => {
                      setHighestEducation(e.target.value);
                      clearFieldError("highestEducation");
                    }}
                    onBlur={(e) => handleBlurField("highestEducation", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.highestEducation)}
                    aria-describedby={
                      fieldErrors.highestEducation ? `${uid}-err-highestEducation` : undefined
                    }
                    className={INPUT_CLASS}
                  >
                    <option value="">-- Pilih Pendidikan Terakhir --</option>
                    {EDUCATION_OPTIONS.map((code) => (
                      <option key={code} value={code}>
                        {EDUCATION_LEVEL_LABELS[code] || code}
                      </option>
                    ))}
                  </select>
                  <FieldError
                    id={`${uid}-err-highestEducation`}
                    message={fieldErrors.highestEducation}
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${uid}-institution`}
                    className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                  >
                    Nama Institusi / Universitas{" "}
                    {builtInFields.educationRequired && (
                      <span className="text-[#A8281C]" aria-hidden="true">*</span>
                    )}
                  </label>
                  <input
                    id={`${uid}-institution`}
                    name="institution"
                    type="text"
                    required={builtInFields.educationRequired}
                    enterKeyHint="next"
                    value={institution}
                    onChange={(e) => {
                      setInstitution(e.target.value);
                      clearFieldError("institution");
                    }}
                    onBlur={(e) => handleBlurField("institution", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.institution)}
                    aria-describedby={
                      fieldErrors.institution ? `${uid}-err-institution` : undefined
                    }
                    placeholder="Contoh: Universitas Indonesia"
                    className={INPUT_CLASS}
                  />
                  <FieldError id={`${uid}-err-institution`} message={fieldErrors.institution} />
                </div>

                <div>
                  <label
                    htmlFor={`${uid}-major`}
                    className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                  >
                    Jurusan / Program Studi
                  </label>
                  <input
                    id={`${uid}-major`}
                    name="major"
                    type="text"
                    enterKeyHint="next"
                    value={major}
                    onChange={(e) => setMajor(e.target.value)}
                    placeholder="Contoh: Kebijakan Publik / Pendidikan"
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor={`${uid}-graduationYear`}
                      className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                    >
                      Tahun Lulus
                    </label>
                    <input
                      id={`${uid}-graduationYear`}
                      name="graduationYear"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{4}"
                      maxLength={4}
                      enterKeyHint="next"
                      value={graduationYear}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
                        setGraduationYear(digits);
                        clearFieldError("graduationYear");
                      }}
                      onBlur={(e) => handleBlurField("graduationYear", e.target.value)}
                      aria-invalid={Boolean(fieldErrors.graduationYear)}
                      aria-describedby={
                        fieldErrors.graduationYear ? `${uid}-err-graduationYear` : undefined
                      }
                      placeholder="2022"
                      className={INPUT_CLASS}
                    />
                    <FieldError
                      id={`${uid}-err-graduationYear`}
                      message={fieldErrors.graduationYear}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`${uid}-yearsOfExperience`}
                      className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                    >
                      Pengalaman (Thn)
                    </label>
                    <input
                      id={`${uid}-yearsOfExperience`}
                      name="yearsOfExperience"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{1,2}"
                      maxLength={2}
                      enterKeyHint="next"
                      value={yearsOfExperience}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, "").slice(0, 2);
                        setYearsOfExperience(digits);
                        clearFieldError("yearsOfExperience");
                      }}
                      onBlur={(e) => handleBlurField("yearsOfExperience", e.target.value)}
                      aria-invalid={Boolean(fieldErrors.yearsOfExperience)}
                      aria-describedby={
                        fieldErrors.yearsOfExperience
                          ? `${uid}-err-yearsOfExperience`
                          : undefined
                      }
                      placeholder="2"
                      className={INPUT_CLASS}
                    />
                    <FieldError
                      id={`${uid}-err-yearsOfExperience`}
                      message={fieldErrors.yearsOfExperience}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={`${uid}-currentTitle`}
                    className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                  >
                    Posisi / Jabatan Saat Ini atau Terakhir{" "}
                    {builtInFields.currentPositionRequired && (
                      <span className="text-[#A8281C]" aria-hidden="true">*</span>
                    )}
                  </label>
                  <input
                    id={`${uid}-currentTitle`}
                    name="currentTitle"
                    type="text"
                    required={builtInFields.currentPositionRequired}
                    autoComplete="organization-title"
                    enterKeyHint="next"
                    value={currentTitle}
                    onChange={(e) => {
                      setCurrentTitle(e.target.value);
                      clearFieldError("currentTitle");
                    }}
                    onBlur={(e) => handleBlurField("currentTitle", e.target.value)}
                    aria-invalid={Boolean(fieldErrors.currentTitle)}
                    aria-describedby={
                      fieldErrors.currentTitle ? `${uid}-err-currentTitle` : undefined
                    }
                    placeholder="Contoh: Asisten Peneliti"
                    className={INPUT_CLASS}
                  />
                  <FieldError id={`${uid}-err-currentTitle`} message={fieldErrors.currentTitle} />
                </div>

                <div>
                  <label
                    htmlFor={`${uid}-currentCompany`}
                    className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                  >
                    Instansi / Perusahaan Saat Ini atau Terakhir
                  </label>
                  <input
                    id={`${uid}-currentCompany`}
                    name="currentCompany"
                    type="text"
                    autoComplete="organization"
                    enterKeyHint="next"
                    value={currentCompany}
                    onChange={(e) => setCurrentCompany(e.target.value)}
                    placeholder="Nama lembaga / perusahaan"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>

              {optionalFields.workHistory && (
                <div className="pt-2 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#1b2430]">
                        Riwayat Pengalaman Kerja Sebelumnya (Opsional)
                      </p>
                      <p className="text-[11px] text-[#5b6675]">
                        Tambahkan posisi kerja/riset/magang yang relevan agar pengalaman Anda lebih mudah ditinjau tim HR.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addWorkExperienceRow}
                      disabled={workExperiences.length >= 8}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#102E50]/25 bg-[#f0f4f8] hover:bg-[#e2ebf3] disabled:opacity-50 text-xs font-semibold text-[#102E50] cursor-pointer transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Tambah Pengalaman</span>
                    </button>
                  </div>

                  {workExperiences.length > 0 && (
                    <div className="space-y-3">
                      {workExperiences.map((row, idx) => (
                        <div
                          key={row.id}
                          className="rounded-xl border border-[#cbd5e1] bg-[#f8fafc] p-3.5 sm:p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#102E50]">
                              Pengalaman #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeWorkExperienceRow(row.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A8281C] hover:underline cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Hapus</span>
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-[#1b2430] mb-1">
                                Jabatan / Peran <span className="text-[#A8281C]">*</span>
                              </label>
                              <input
                                type="text"
                                value={row.jobTitle}
                                onChange={(e) =>
                                  updateWorkExperienceRow(row.id, { jobTitle: e.target.value })
                                }
                                placeholder="Contoh: Peneliti Muda"
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#1b2430] mb-1">
                                Instansi / Perusahaan <span className="text-[#A8281C]">*</span>
                              </label>
                              <input
                                type="text"
                                value={row.companyName}
                                onChange={(e) =>
                                  updateWorkExperienceRow(row.id, { companyName: e.target.value })
                                }
                                placeholder="Contoh: Lembaga Riset Pendidikan"
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#1b2430] mb-1">
                                Tanggal Mulai
                              </label>
                              <input
                                type="date"
                                value={row.startDate}
                                onChange={(e) =>
                                  updateWorkExperienceRow(row.id, { startDate: e.target.value })
                                }
                                className={INPUT_CLASS}
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[#1b2430] mb-1">
                                Tanggal Selesai
                              </label>
                              <input
                                type="date"
                                disabled={row.isCurrent}
                                value={row.endDate}
                                onChange={(e) =>
                                  updateWorkExperienceRow(row.id, { endDate: e.target.value })
                                }
                                className={`${INPUT_CLASS} disabled:bg-slate-100 disabled:text-slate-400`}
                              />
                            </div>
                          </div>

                          <label className="inline-flex items-center gap-2 text-xs text-[#334e68] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={row.isCurrent}
                              onChange={(e) =>
                                updateWorkExperienceRow(row.id, {
                                  isCurrent: e.target.checked,
                                  endDate: e.target.checked ? "" : row.endDate,
                                })
                              }
                              className="h-4 w-4 rounded border-[#cbd5e1] text-[#102E50]"
                            />
                            <span>Masih bekerja di posisi ini</span>
                          </label>

                          <div>
                            <label className="block text-[11px] font-semibold text-[#1b2430] mb-1">
                              Ringkasan Tugas / Pencapaian (Opsional)
                            </label>
                            <textarea
                              rows={2}
                              value={row.description}
                              onChange={(e) =>
                                updateWorkExperienceRow(row.id, { description: e.target.value })
                              }
                              placeholder="Tuliskan fokus proyek, riset, atau pencapaian utama Anda..."
                              className={INPUT_CLASS}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <FieldError id={`${uid}-err-workExperiences`} message={fieldErrors.workExperiences} />
                </div>
              )}

              {optionalFields.skillsAndDomains && (
                <div className="pt-3 space-y-4 border-t border-[#f0f4f8]">
                  {/* Bidang Minat / Fokus */}
                  <div className="space-y-2">
                    <label
                      htmlFor={`${uid}-domainInput`}
                      className="block text-xs font-semibold text-[#1b2430]"
                    >
                      Bidang Fokus / Pengalaman (Opsional)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {DEFAULT_RECRUITMENT_DOMAINS.map((dom) => {
                        const active = selectedDomains.some(
                          (d) => d.toLowerCase() === dom.toLowerCase(),
                        );
                        return (
                          <button
                            key={dom}
                            type="button"
                            onClick={() =>
                              toggleTagValue(selectedDomains, setSelectedDomains, dom, 15)
                            }
                            aria-pressed={active}
                            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                              active
                                ? "bg-[#102E50] text-white border-[#102E50]"
                                : "bg-white text-[#334e68] border-[#cbd5e1] hover:border-[#102E50]/50"
                            }`}
                          >
                            {dom}
                          </button>
                        );
                      })}
                      {selectedDomains
                        .filter(
                          (d) =>
                            !(DEFAULT_RECRUITMENT_DOMAINS as readonly string[]).some(
                              (def) => def.toLowerCase() === d.toLowerCase(),
                            ),
                        )
                        .map((customDom) => (
                          <button
                            key={customDom}
                            type="button"
                            onClick={() =>
                              toggleTagValue(selectedDomains, setSelectedDomains, customDom, 15)
                            }
                            className="px-3 py-1.5 rounded-full text-xs font-medium border bg-[#102E50] text-white border-[#102E50] cursor-pointer"
                          >
                            {customDom} ×
                          </button>
                        ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        id={`${uid}-domainInput`}
                        type="text"
                        value={domainInput}
                        onChange={(e) => setDomainInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addCustomTagValue(
                              selectedDomains,
                              setSelectedDomains,
                              domainInput,
                              () => setDomainInput(""),
                              15,
                            );
                          }
                        }}
                        placeholder="Bidang lain (ketik lalu tekan Enter)"
                        className={INPUT_CLASS}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          addCustomTagValue(
                            selectedDomains,
                            setSelectedDomains,
                            domainInput,
                            () => setDomainInput(""),
                            15,
                          )
                        }
                        className="min-h-[44px] px-3.5 rounded-xl border border-[#cbd5e1] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#102E50] shrink-0 cursor-pointer"
                      >
                        Tambah
                      </button>
                    </div>
                  </div>

                  {/* Keahlian / Kompetensi */}
                  <div className="space-y-2">
                    <label
                      htmlFor={`${uid}-skillInput`}
                      className="block text-xs font-semibold text-[#1b2430]"
                    >
                      Keahlian &amp; Alat Kerja (Opsional)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {DEFAULT_RECRUITMENT_SKILLS.map((sk) => {
                        const active = selectedSkills.some(
                          (s) => s.toLowerCase() === sk.toLowerCase(),
                        );
                        return (
                          <button
                            key={sk}
                            type="button"
                            onClick={() =>
                              toggleTagValue(selectedSkills, setSelectedSkills, sk, 20)
                            }
                            aria-pressed={active}
                            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                              active
                                ? "bg-[#F2AF3E]/25 text-[#805600] border-[#F2AF3E] font-semibold"
                                : "bg-white text-[#334e68] border-[#cbd5e1] hover:border-[#102E50]/50"
                            }`}
                          >
                            {sk}
                          </button>
                        );
                      })}
                      {selectedSkills
                        .filter(
                          (s) =>
                            !(DEFAULT_RECRUITMENT_SKILLS as readonly string[]).some(
                              (def) => def.toLowerCase() === s.toLowerCase(),
                            ),
                        )
                        .map((customSkill) => (
                          <button
                            key={customSkill}
                            type="button"
                            onClick={() =>
                              toggleTagValue(selectedSkills, setSelectedSkills, customSkill, 20)
                            }
                            className="px-3 py-1.5 rounded-full text-xs font-semibold border bg-[#F2AF3E]/25 text-[#805600] border-[#F2AF3E] cursor-pointer"
                          >
                            {customSkill} ×
                          </button>
                        ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        id={`${uid}-skillInput`}
                        type="text"
                        value={skillInput}
                        onChange={(e) => setSkillInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addCustomTagValue(
                              selectedSkills,
                              setSelectedSkills,
                              skillInput,
                              () => setSkillInput(""),
                              20,
                            );
                          }
                        }}
                        placeholder="Keahlian lain, mis. NVivo / QGIS (tekan Enter)"
                        className={INPUT_CLASS}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          addCustomTagValue(
                            selectedSkills,
                            setSelectedSkills,
                            skillInput,
                            () => setSkillInput(""),
                            20,
                          )
                        }
                        className="min-h-[44px] px-3.5 rounded-xl border border-[#cbd5e1] bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#102E50] shrink-0 cursor-pointer"
                      >
                        Tambah
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Section 3: Optional Fields */}
            {hasOptionalSection && stepOptional && (
              <section
                id={`${uid}-sec-additional`}
                data-section-anchor="true"
                className="space-y-5 pt-6 border-t border-[#f0f4f8]"
              >
                <SectionHeading
                  stepNumber={stepOptional}
                  title={PUBLIC_APPLY_COPY.sections.additionalInfo}
                  description={PUBLIC_APPLY_COPY.sectionDescriptions.additionalInfo}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {optionalFields.linkedin && (
                    <div>
                      <label
                        htmlFor={`${uid}-linkedinUrl`}
                        className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                      >
                        Tautan Profil LinkedIn
                      </label>
                      <input
                        id={`${uid}-linkedinUrl`}
                        name="linkedinUrl"
                        type="url"
                        inputMode="url"
                        autoCapitalize="none"
                        spellCheck={false}
                        enterKeyHint="next"
                        value={linkedinUrl}
                        onChange={(e) => {
                          setLinkedinUrl(e.target.value);
                          clearFieldError("linkedinUrl");
                        }}
                        onBlur={(e) => handleBlurField("linkedinUrl", e.target.value)}
                        aria-invalid={Boolean(fieldErrors.linkedinUrl)}
                        aria-describedby={
                          fieldErrors.linkedinUrl ? `${uid}-err-linkedinUrl` : undefined
                        }
                        placeholder="https://linkedin.com/in/username"
                        className={INPUT_CLASS}
                      />
                      <FieldError id={`${uid}-err-linkedinUrl`} message={fieldErrors.linkedinUrl} />
                    </div>
                  )}

                  {optionalFields.portfolio && (
                    <div>
                      <label
                        htmlFor={`${uid}-portfolioUrl`}
                        className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                      >
                        Tautan Portofolio / Tulisan
                      </label>
                      <input
                        id={`${uid}-portfolioUrl`}
                        name="portfolioUrl"
                        type="url"
                        inputMode="url"
                        autoCapitalize="none"
                        spellCheck={false}
                        enterKeyHint="next"
                        value={portfolioUrl}
                        onChange={(e) => {
                          setPortfolioUrl(e.target.value);
                          clearFieldError("portfolioUrl");
                        }}
                        onBlur={(e) => handleBlurField("portfolioUrl", e.target.value)}
                        aria-invalid={Boolean(fieldErrors.portfolioUrl)}
                        aria-describedby={
                          fieldErrors.portfolioUrl ? `${uid}-err-portfolioUrl` : undefined
                        }
                        placeholder="https://..."
                        className={INPUT_CLASS}
                      />
                      <FieldError
                        id={`${uid}-err-portfolioUrl`}
                        message={fieldErrors.portfolioUrl}
                      />
                    </div>
                  )}

                  {optionalFields.salaryExpectation && (
                    <div>
                      <label
                        htmlFor={`${uid}-salaryExpectation`}
                        className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                      >
                        Ekspektasi Gaji Bulanan
                      </label>
                      <input
                        id={`${uid}-salaryExpectation`}
                        name="salaryExpectation"
                        type="text"
                        enterKeyHint="next"
                        value={salaryExpectation}
                        onChange={(e) => setSalaryExpectation(e.target.value)}
                        placeholder="Contoh: Rp 8.000.000 - Rp 10.000.000"
                        className={INPUT_CLASS}
                      />
                    </div>
                  )}

                  {optionalFields.availableStartDate && (
                    <div>
                      <label
                        htmlFor={`${uid}-availableStartDate`}
                        className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                      >
                        Ketersediaan Mulai Bekerja
                      </label>
                      <input
                        id={`${uid}-availableStartDate`}
                        name="availableStartDate"
                        type="text"
                        enterKeyHint="next"
                        value={availableStartDate}
                        onChange={(e) => setAvailableStartDate(e.target.value)}
                        placeholder="Contoh: Segera / 1 bulan setelah penawaran"
                        className={INPUT_CLASS}
                      />
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Section 4: Custom Questions */}
            {hasQuestionsSection && stepQuestions && (
              <section
                id={`${uid}-sec-questions`}
                data-section-anchor="true"
                className="space-y-5 pt-6 border-t border-[#f0f4f8]"
              >
                <SectionHeading
                  stepNumber={stepQuestions}
                  title={PUBLIC_APPLY_COPY.sections.questions}
                  description={PUBLIC_APPLY_COPY.sectionDescriptions.questions}
                  isComplete={sectionStatus.questionsReady}
                />

                <div className="space-y-5">
                  {customQuestions.map((q) => {
                    const currentVal = customAnswers[q.id];
                    const errKey = `custom_${q.id}`;
                    const errMsg = fieldErrors[errKey];
                    const controlId = `${uid}-custom-${q.id}`;
                    const errId = `${uid}-err-custom-${q.id}`;

                    if (q.type === "short_text" || q.type === "paragraph") {
                      return (
                        <div key={q.id}>
                          <label
                            htmlFor={controlId}
                            className="block text-xs font-semibold text-[#1b2430] mb-1.5"
                          >
                            {q.label}{" "}
                            {q.required && <span className="text-[#A8281C]" aria-hidden="true">*</span>}
                          </label>
                          {q.type === "short_text" ? (
                            <input
                              id={controlId}
                              name={controlId}
                              type="text"
                              required={q.required}
                              value={typeof currentVal === "string" ? currentVal : ""}
                              onChange={(e) => {
                                setCustomAnswers({ ...customAnswers, [q.id]: e.target.value });
                                clearFieldError(errKey);
                              }}
                              aria-invalid={Boolean(errMsg)}
                              aria-describedby={errMsg ? errId : undefined}
                              placeholder={q.placeholder || "Tulis jawaban singkat..."}
                              className={INPUT_CLASS}
                            />
                          ) : (
                            <textarea
                              id={controlId}
                              name={controlId}
                              rows={3}
                              required={q.required}
                              value={typeof currentVal === "string" ? currentVal : ""}
                              onChange={(e) => {
                                setCustomAnswers({ ...customAnswers, [q.id]: e.target.value });
                                clearFieldError(errKey);
                              }}
                              aria-invalid={Boolean(errMsg)}
                              aria-describedby={errMsg ? errId : undefined}
                              placeholder={q.placeholder || "Jelaskan jawaban Anda..."}
                              className={INPUT_CLASS}
                            />
                          )}
                          <FieldError id={errId} message={errMsg} />
                        </div>
                      );
                    }

                    if (q.type === "yes_no") {
                      return (
                        <fieldset key={q.id} aria-describedby={errMsg ? errId : undefined}>
                          <legend className="block text-xs font-semibold text-[#1b2430] mb-2">
                            {q.label}{" "}
                            {q.required && <span className="text-[#A8281C]" aria-hidden="true">*</span>}
                          </legend>
                          <div className="flex flex-wrap items-center gap-3">
                            {["Ya", "Tidak"].map((opt) => {
                              const checked = currentVal === opt;
                              return (
                                <label
                                  key={opt}
                                  className={`min-h-[44px] inline-flex items-center gap-2.5 px-4 py-2 rounded-xl border text-xs sm:text-sm cursor-pointer transition-colors ${
                                    checked
                                      ? "border-[#102E50] bg-[#f0f4f8] text-[#102E50] font-semibold"
                                      : "border-[#cbd5e1] bg-white text-[#334e68] hover:border-[#9fb3c8]"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={controlId}
                                    required={q.required}
                                    checked={checked}
                                    onChange={() => {
                                      setCustomAnswers({ ...customAnswers, [q.id]: opt });
                                      clearFieldError(errKey);
                                    }}
                                    className="h-4 w-4 text-[#102E50]"
                                  />
                                  <span>{opt}</span>
                                </label>
                              );
                            })}
                          </div>
                          <FieldError id={errId} message={errMsg} />
                        </fieldset>
                      );
                    }

                    if (q.type === "single_choice") {
                      return (
                        <fieldset key={q.id} aria-describedby={errMsg ? errId : undefined}>
                          <legend className="block text-xs font-semibold text-[#1b2430] mb-2">
                            {q.label}{" "}
                            {q.required && <span className="text-[#A8281C]" aria-hidden="true">*</span>}
                          </legend>
                          <div className="space-y-2">
                            {(q.options || []).map((opt) => {
                              const checked = currentVal === opt;
                              return (
                                <label
                                  key={opt}
                                  className={`min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm cursor-pointer transition-colors ${
                                    checked
                                      ? "border-[#102E50] bg-[#f0f4f8] text-[#102E50] font-semibold"
                                      : "border-[#cbd5e1] bg-white text-[#334e68] hover:border-[#9fb3c8]"
                                  }`}
                                >
                                  <input
                                    type="radio"
                                    name={controlId}
                                    required={q.required}
                                    checked={checked}
                                    onChange={() => {
                                      setCustomAnswers({ ...customAnswers, [q.id]: opt });
                                      clearFieldError(errKey);
                                    }}
                                    className="h-4 w-4 shrink-0 text-[#102E50]"
                                  />
                                  <span>{opt}</span>
                                </label>
                              );
                            })}
                          </div>
                          <FieldError id={errId} message={errMsg} />
                        </fieldset>
                      );
                    }

                    return (
                      <fieldset key={q.id} aria-describedby={errMsg ? errId : undefined}>
                        <legend className="block text-xs font-semibold text-[#1b2430] mb-2">
                          {q.label}{" "}
                          {q.required && <span className="text-[#A8281C]" aria-hidden="true">*</span>}
                        </legend>
                        <div className="space-y-2">
                          {(q.options || []).map((opt) => {
                            const selected = Array.isArray(currentVal) && currentVal.includes(opt);
                            return (
                              <label
                                key={opt}
                                className={`min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm cursor-pointer transition-colors ${
                                  selected
                                    ? "border-[#102E50] bg-[#f0f4f8] text-[#102E50] font-semibold"
                                    : "border-[#cbd5e1] bg-white text-[#334e68] hover:border-[#9fb3c8]"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={selected}
                                  onChange={() => toggleMultiChoice(q.id, opt)}
                                  className="h-4 w-4 shrink-0 rounded border-[#cbd5e1] text-[#102E50]"
                                />
                                <span>{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                        <FieldError id={errId} message={errMsg} />
                      </fieldset>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Section 5: File Upload */}
            <section
              id={`${uid}-sec-documents`}
              data-section-anchor="true"
              className="space-y-4 pt-6 border-t border-[#f0f4f8]"
            >
              <SectionHeading
                stepNumber={stepDocuments}
                title={PUBLIC_APPLY_COPY.sections.documents}
                description={PUBLIC_APPLY_COPY.sectionDescriptions.documents}
                isComplete={sectionStatus.docsReady}
              />
              <FileDropzone
                enabledCategories={documents.enabledCategories}
                requiredCategories={documents.requiredCategories}
                maxFileSizeMb={documents.maxFileSizeMb}
                maxFilesCount={documents.maxFilesCount}
                selectedFiles={selectedFiles}
                onChange={(nextFiles) => {
                  setSelectedFiles(nextFiles);
                  clearFieldError("documents");
                }}
                onError={(msg) => {
                  setErrorMsg(msg);
                  if (msg) setSingleFieldError("documents", msg);
                }}
              />
              <FieldError id={`${uid}-err-documents`} message={fieldErrors.documents} />
            </section>

            {/* Section 6: UU PDP Consent */}
            <section
              id={`${uid}-sec-consent`}
              data-section-anchor="true"
              className="space-y-4 pt-6 border-t border-[#f0f4f8]"
            >
              <SectionHeading
                stepNumber={stepConsent}
                title={PUBLIC_APPLY_COPY.sections.consent}
                description={PUBLIC_APPLY_COPY.sectionDescriptions.consent}
                isComplete={sectionStatus.consentReady}
              />

              <div>
                <label
                  htmlFor={`${uid}-consent`}
                  className={`flex items-start gap-3.5 rounded-xl border p-4 cursor-pointer transition-colors ${
                    consentChecked
                      ? "border-[#102E50]/40 bg-[#f0f4f8]"
                      : "border-[#cbd5e1] bg-[#f8fafc] hover:border-[#9fb3c8]"
                  }`}
                >
                  <input
                    id={`${uid}-consent`}
                    name="consent"
                    type="checkbox"
                    required
                    checked={consentChecked}
                    onChange={(e) => {
                      setConsentChecked(e.target.checked);
                      clearFieldError("consent");
                    }}
                    aria-invalid={Boolean(fieldErrors.consent)}
                    aria-describedby={fieldErrors.consent ? `${uid}-err-consent` : undefined}
                    className="mt-0.5 h-5 w-5 rounded border-[#cbd5e1] text-[#102E50] shrink-0"
                  />
                  <span className="text-xs sm:text-sm text-[#334e68] leading-relaxed">
                    {consentConfig.consentText}{" "}
                    <span className="text-[#A8281C] font-semibold" aria-hidden="true">
                      *
                    </span>
                  </span>
                </label>
                <FieldError id={`${uid}-err-consent`} message={fieldErrors.consent} />
              </div>
            </section>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[50px] inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#102E50] text-white text-sm font-bold hover:bg-[#0c233d] active:scale-[0.99] disabled:opacity-60 shadow-sm cursor-pointer transition-all"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>
                  {submitting
                    ? PUBLIC_APPLY_COPY.submittingButton
                    : PUBLIC_APPLY_COPY.submitButton}
                </span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
