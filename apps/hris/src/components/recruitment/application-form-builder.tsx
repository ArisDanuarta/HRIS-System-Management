"use client";

import React, { useState } from "react";
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Lock,
  Eye,
  Sliders,
} from "lucide-react";
import {
  CUSTOM_QUESTION_TYPES,
  CUSTOM_QUESTION_TYPE_LABELS,
  CustomFormQuestion,
  CustomQuestionType,
  JobFormSchema,
} from "@/lib/recruitment-constants";
import { CANDIDATE_DOC_CATEGORY_LABELS } from "@/lib/talent-pool-constants";
import { EDUCATION_LEVEL_LABELS } from "@/lib/enum-labels";

interface ApplicationFormBuilderProps {
  value: JobFormSchema;
  onChange: (next: JobFormSchema) => void;
  consentText: string;
}

const SELECTABLE_DOC_CATEGORIES = [
  "CV",
  "EXPERIENCE_LETTER",
  "DIPLOMA",
  "CERTIFICATE",
  "PORTFOLIO",
  "OTHER",
] as const;

function QuestionOptionsTextarea({
  options,
  onChange,
}: {
  options: string[];
  onChange: (next: string[]) => void;
}) {
  const [rawText, setRawText] = useState(() => options.join("\n"));

  return (
    <textarea
      rows={3}
      value={rawText}
      onChange={(e) => {
        const nextRaw = e.target.value;
        setRawText(nextRaw);
        onChange(
          nextRaw
            .replace(/\r/g, "")
            .split("\n")
            .map((item) => item.trim())
            .filter(Boolean),
        );
      }}
      placeholder={"Tulis satu pilihan per baris, contoh:\nKurang dari 1 tahun\n1 - 3 tahun\nLebih dari 3 tahun"}
      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
    />
  );
}

export function ApplicationFormBuilder({
  value,
  onChange,
  consentText,
}: ApplicationFormBuilderProps) {
  const [mode, setMode] = useState<"builder" | "preview">("builder");

  const updateBuiltIn = (key: keyof JobFormSchema["builtInFields"], checked: boolean) => {
    onChange({
      ...value,
      builtInFields: { ...value.builtInFields, [key]: checked },
    });
  };

  const updateOptional = (key: keyof JobFormSchema["optionalFields"], checked: boolean) => {
    onChange({
      ...value,
      optionalFields: { ...value.optionalFields, [key]: checked },
    });
  };

  const addCustomQuestion = () => {
    if (value.customQuestions.length >= 8) return;
    const newQuestion: CustomFormQuestion = {
      id: `q_${Date.now().toString(36)}`,
      label: "",
      type: "short_text",
      required: false,
      placeholder: "",
      options: [],
    };
    onChange({
      ...value,
      customQuestions: [...value.customQuestions, newQuestion],
    });
  };

  const updateQuestion = (index: number, patch: Partial<CustomFormQuestion>) => {
    const next = [...value.customQuestions];
    const current = next[index];
    if (!current) return;
    next[index] = { ...current, ...patch };
    onChange({ ...value, customQuestions: next });
  };

  const removeQuestion = (index: number) => {
    onChange({
      ...value,
      customQuestions: value.customQuestions.filter((_, idx) => idx !== index),
    });
  };

  const moveQuestion = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= value.customQuestions.length) return;
    const next = [...value.customQuestions];
    const a = next[index];
    const b = next[target];
    if (!a || !b) return;
    next[index] = b;
    next[target] = a;
    onChange({ ...value, customQuestions: next });
  };

  const toggleDocCategoryEnabled = (cat: (typeof SELECTABLE_DOC_CATEGORIES)[number]) => {
    if (cat === "CV") return; // CV always enabled
    const isEnabled = value.documents.enabledCategories.includes(cat);
    const enabledCategories = isEnabled
      ? value.documents.enabledCategories.filter((c) => c !== cat)
      : [...value.documents.enabledCategories, cat];
    const requiredCategories = isEnabled
      ? value.documents.requiredCategories.filter((c) => c !== cat)
      : value.documents.requiredCategories;

    onChange({
      ...value,
      documents: {
        ...value.documents,
        enabledCategories,
        requiredCategories,
      },
    });
  };

  const toggleDocCategoryRequired = (cat: (typeof SELECTABLE_DOC_CATEGORIES)[number]) => {
    if (cat === "CV") return; // CV always required
    const isRequired = value.documents.requiredCategories.includes(cat);
    const enabledCategories = value.documents.enabledCategories.includes(cat)
      ? value.documents.enabledCategories
      : [...value.documents.enabledCategories, cat];
    const requiredCategories = isRequired
      ? value.documents.requiredCategories.filter((c) => c !== cat)
      : [...value.documents.requiredCategories, cat];

    onChange({
      ...value,
      documents: {
        ...value.documents,
        enabledCategories,
        requiredCategories,
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 bg-slate-100 p-1 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setMode("builder")}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            mode === "builder" ? "bg-white text-[#102E50] shadow-xs" : "text-slate-600"
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Atur Form</span>
        </button>
        <button
          type="button"
          onClick={() => setMode("preview")}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            mode === "preview" ? "bg-white text-[#102E50] shadow-xs" : "text-slate-600"
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Pratinjau Pelamar</span>
        </button>
      </div>

      {mode === "preview" ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-4">
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs text-amber-900">
            Ini tampilan kolom yang akan dilihat pelamar di halaman publik{" "}
            <span className="font-mono font-semibold">/lamar/[slug]</span>.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="font-semibold text-slate-800">Nama Lengkap *</span>
              <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                Sesuai KTP
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="font-semibold text-slate-800">Email Aktif *</span>
              <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                nama@email.com
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="font-semibold text-slate-800">
                Nomor Telepon / WhatsApp {value.builtInFields.phoneRequired ? "*" : "(Opsional)"}
              </span>
              <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                08xxxxxxxxxx
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="font-semibold text-slate-800">
                Kota Domisili {value.builtInFields.domicileRequired ? "*" : "(Opsional)"}
              </span>
              <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                Jakarta Selatan
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="font-semibold text-slate-800">
                Pendidikan Terakhir & Institusi{" "}
                {value.builtInFields.educationRequired ? "*" : "(Opsional)"}
              </span>
              <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                {Object.values(EDUCATION_LEVEL_LABELS)[0]}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-3">
              <span className="font-semibold text-slate-800">
                Posisi Saat Ini / Terakhir{" "}
                {value.builtInFields.currentPositionRequired ? "*" : "(Opsional)"}
              </span>
              <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                Analis Kebijakan / dll.
              </div>
            </div>
            {value.optionalFields.linkedin && (
              <div className="bg-white border border-slate-200 rounded-xl p-3">
                <span className="font-semibold text-slate-800">Profil LinkedIn</span>
                <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                  https://linkedin.com/in/...
                </div>
              </div>
            )}
            {value.optionalFields.portfolio && (
              <div className="bg-white border border-slate-200 rounded-xl p-3">
                <span className="font-semibold text-slate-800">Tautan Portofolio</span>
                <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                  https://...
                </div>
              </div>
            )}
            {value.optionalFields.salaryExpectation && (
              <div className="bg-white border border-slate-200 rounded-xl p-3">
                <span className="font-semibold text-slate-800">Ekspektasi Gaji</span>
                <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                  Rp ...
                </div>
              </div>
            )}
            {value.optionalFields.availableStartDate && (
              <div className="bg-white border border-slate-200 rounded-xl p-3">
                <span className="font-semibold text-slate-800">Ketersediaan Mulai Bekerja</span>
                <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                  Segera / 1 bulan pemberitahuan
                </div>
              </div>
            )}
            {value.optionalFields.workHistory && (
              <div className="bg-white border border-slate-200 rounded-xl p-3 sm:col-span-2">
                <span className="font-semibold text-slate-800">
                  Riwayat Pengalaman Kerja (Opsional, repeater hingga 8 posisi)
                </span>
                <div className="mt-1.5 h-9 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-2.5 flex items-center text-slate-400">
                  + Tambah Pengalaman Kerja (Jabatan, Instansi, Periode, Ringkasan)
                </div>
              </div>
            )}
            {value.optionalFields.skillsAndDomains && (
              <div className="bg-white border border-slate-200 rounded-xl p-3 sm:col-span-2">
                <span className="font-semibold text-slate-800">
                  Bidang Minat &amp; Keahlian (Opsional, masuk otomatis ke CV Vault)
                </span>
                <div className="mt-1.5 h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 flex items-center text-slate-400">
                  Pilih chip bidang/keahlian atau ketik kata kunci
                </div>
              </div>
            )}
          </div>

          {value.customQuestions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#102E50]">Pertanyaan Tambahan</p>
              {value.customQuestions.map((q, idx) => (
                <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-3 text-xs">
                  <p className="font-semibold text-slate-800">
                    {idx + 1}. {q.label || "(Belum diberi label)"} {q.required ? "*" : ""}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Tipe: {CUSTOM_QUESTION_TYPE_LABELS[q.type]}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-3 text-xs space-y-1.5">
            <p className="font-semibold text-slate-800">
              Berkas yang Diminta (Maks {value.documents.maxFilesCount} berkas, {value.documents.maxFileSizeMb} MB/file)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {value.documents.enabledCategories.map((cat) => (
                <span
                  key={cat}
                  className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px]"
                >
                  {CANDIDATE_DOC_CATEGORY_LABELS[cat] || cat}
                  {value.documents.requiredCategories.includes(cat) ? " *" : ""}
                </span>
              ))}
            </div>
          </div>

          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5 text-xs text-slate-700">
            <div className="flex items-center gap-1.5 font-semibold text-[#102E50] mb-1">
              <Lock className="w-3.5 h-3.5" />
              <span>Kotak Persetujuan UU PDP (Otomatis Wajib)</span>
            </div>
            <p className="leading-relaxed">{consentText}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Kolom Bawaan */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wide text-[#102E50]">
                1. Kolom Bawaan Pelamar
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Nama lengkap dan email selalu wajib diisi. Atur kolom bawaan lain di bawah ini.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.builtInFields.phoneRequired}
                  onChange={(e) => updateBuiltIn("phoneRequired", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">Telepon / WhatsApp wajib</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.builtInFields.domicileRequired}
                  onChange={(e) => updateBuiltIn("domicileRequired", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">Kota domisili wajib</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.builtInFields.educationRequired}
                  onChange={(e) => updateBuiltIn("educationRequired", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">Pendidikan & institusi wajib</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.builtInFields.currentPositionRequired}
                  onChange={(e) => updateBuiltIn("currentPositionRequired", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">Posisi saat ini wajib</span>
              </label>
            </div>
          </div>

          {/* Kolom Opsional */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#102E50]">
              2. Kolom Tambahan Opsional
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.optionalFields.linkedin}
                  onChange={(e) => updateOptional("linkedin", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">Tampilkan Tautan LinkedIn</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.optionalFields.portfolio}
                  onChange={(e) => updateOptional("portfolio", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">Tampilkan Tautan Portofolio</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.optionalFields.salaryExpectation}
                  onChange={(e) => updateOptional("salaryExpectation", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">Tampilkan Ekspektasi Gaji</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.optionalFields.availableStartDate}
                  onChange={(e) => updateOptional("availableStartDate", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">Tampilkan Ketersediaan Bergabung</span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.optionalFields.workHistory}
                  onChange={(e) => updateOptional("workHistory", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">
                  Tampilkan Riwayat Pengalaman Kerja (ke CV Vault)
                </span>
              </label>
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={value.optionalFields.skillsAndDomains}
                  onChange={(e) => updateOptional("skillsAndDomains", e.target.checked)}
                  className="rounded border-slate-300 text-[#102E50]"
                />
                <span className="font-medium text-slate-800">
                  Tampilkan Pilihan Bidang &amp; Keahlian (ke CV Vault)
                </span>
              </label>
            </div>
          </div>

          {/* Pertanyaan Tambahan */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wide text-[#102E50]">
                  3. Pertanyaan Khusus Posisi ({value.customQuestions.length}/8)
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tambahkan pertanyaan spesifik seperti pengalaman riset atau kesediaan dinas.
                </p>
              </div>
              <button
                type="button"
                onClick={addCustomQuestion}
                disabled={value.customQuestions.length >= 8}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-xs font-semibold text-[#102E50] shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Pertanyaan</span>
              </button>
            </div>

            {value.customQuestions.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-2">
                Belum ada pertanyaan tambahan untuk lowongan ini.
              </p>
            ) : (
              <div className="space-y-3">
                {value.customQuestions.map((q, idx) => {
                  const needsOptions = q.type === "single_choice" || q.type === "multiple_choice";
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#102E50]">
                          Pertanyaan #{idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Naikkan urutan"
                            className="p-1.5 text-slate-500 hover:bg-white rounded-lg disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, 1)}
                            disabled={idx === value.customQuestions.length - 1}
                            aria-label="Turunkan urutan"
                            className="p-1.5 text-slate-500 hover:bg-white rounded-lg disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeQuestion(idx)}
                            aria-label="Hapus pertanyaan"
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="sm:col-span-2">
                          <input
                            type="text"
                            value={q.label}
                            onChange={(e) => updateQuestion(idx, { label: e.target.value })}
                            placeholder="Tulis pertanyaan untuk pelamar..."
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                          />
                        </div>
                        <select
                          value={q.type}
                          onChange={(e) =>
                            updateQuestion(idx, {
                              type: e.target.value as CustomQuestionType,
                            })
                          }
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                        >
                          {CUSTOM_QUESTION_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {CUSTOM_QUESTION_TYPE_LABELS[t]}
                            </option>
                          ))}
                        </select>
                      </div>

                      {needsOptions && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-600 mb-1">
                            Pilihan jawaban (tulis satu pilihan per baris)
                          </label>
                          <QuestionOptionsTextarea
                            options={q.options || []}
                            onChange={(nextOpts) => updateQuestion(idx, { options: nextOpts })}
                          />
                        </div>
                      )}

                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={q.required}
                          onChange={(e) => updateQuestion(idx, { required: e.target.checked })}
                          className="rounded border-slate-300 text-[#102E50]"
                        />
                        <span>Wajib dijawab</span>
                      </label>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Berkas Upload */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-[#102E50]">
              4. Berkas yang Diminta
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Maksimal Ukuran per Berkas (MB)
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={value.documents.maxFileSizeMb}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      documents: {
                        ...value.documents,
                        maxFileSizeMb: Math.min(25, Math.max(1, Number(e.target.value) || 10)),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Maksimal Jumlah Berkas
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={value.documents.maxFilesCount}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      documents: {
                        ...value.documents,
                        maxFilesCount: Math.min(10, Math.max(1, Number(e.target.value) || 6)),
                      },
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
              {SELECTABLE_DOC_CATEGORIES.map((cat) => {
                const enabled = value.documents.enabledCategories.includes(cat);
                const required = value.documents.requiredCategories.includes(cat);
                const isCv = cat === "CV";
                return (
                  <div
                    key={cat}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enabled}
                        disabled={isCv}
                        onChange={() => toggleDocCategoryEnabled(cat)}
                        className="rounded border-slate-300 text-[#102E50]"
                      />
                      <span className="font-medium text-slate-800">
                        {CANDIDATE_DOC_CATEGORY_LABELS[cat] || cat}
                      </span>
                    </label>
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={required}
                        disabled={isCv || !enabled}
                        onChange={() => toggleDocCategoryRequired(cat)}
                        className="rounded border-slate-300 text-[#102E50]"
                      />
                      <span>Wajib</span>
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Kotak Persetujuan UU PDP terkunci */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[#102E50] mb-1">
              <Lock className="w-3.5 h-3.5" />
              <span>5. Persetujuan UU PDP (Terkunci & Wajib)</span>
            </div>
            <p className="text-slate-600 leading-relaxed">{consentText}</p>
          </div>
        </div>
      )}
    </div>
  );
}
