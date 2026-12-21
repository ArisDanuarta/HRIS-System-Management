"use client";

import React, { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  FileText,
  Loader2,
  Send,
  Upload,
  X,
  Info,
} from "lucide-react";
import { submitResignationAction } from "@/server/actions/offboarding.actions";
import { formatOffboardingDate, formatTenureIndonesia } from "./offboarding-labels";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["application/pdf", "image/jpeg", "image/png"]);

export interface ResignationEmployeeProfile {
  id: string;
  employeeNo: string;
  fullName: string;
  joinDate: string;
  departmentName: string | null;
  positionTitle: string | null;
  managerName: string | null;
}

export interface ResignationFormProps {
  employee: ResignationEmployeeProfile;
  minLastDate: string;
  onCancel?: () => void;
  onSuccess?: (message: string) => void;
}

export function ResignationForm({
  employee,
  minLastDate,
  onCancel,
  onSuccess,
}: ResignationFormProps) {
  const router = useRouter();
  const formId = useId();
  const draftKey = `pspk_offboarding_resign_draft_${employee.id}`;

  const [requestedLastDate, setRequestedLastDate] = useState<string>(minLastDate);
  const [reasonNote, setReasonNote] = useState<string>("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    requestedLastDate?: string;
    reasonNote?: string;
    file?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [isPending, startTransition] = useTransition();

  // Muat draf tersimpan dari localStorage setelah mount (bebas hydration mismatch)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(draftKey);
        if (!saved) return;
        const parsed = JSON.parse(saved) as { requestedLastDate?: string; reasonNote?: string };
        if (parsed.requestedLastDate && parsed.requestedLastDate >= minLastDate) {
          setRequestedLastDate(parsed.requestedLastDate);
        }
        if (parsed.reasonNote) {
          setReasonNote(parsed.reasonNote);
          setDraftRestored(true);
        }
      } catch {
        // Abaikan bila localStorage tidak tersedia
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [draftKey, minLastDate]);

  // Simpan draf otomatis setiap ada perubahan
  useEffect(() => {
    try {
      window.localStorage.setItem(
        draftKey,
        JSON.stringify({ requestedLastDate, reasonNote }),
      );
    } catch {
      // Abaikan kesalahan penyimpanan browser
    }
  }, [draftKey, requestedLastDate, reasonNote]);

  const validateFields = () => {
    const nextErrors: { requestedLastDate?: string; reasonNote?: string; file?: string } = {};

    if (!requestedLastDate) {
      nextErrors.requestedLastDate = "Pilih tanggal terakhir bekerja.";
    } else if (requestedLastDate < minLastDate) {
      nextErrors.requestedLastDate = `Tanggal terakhir bekerja paling cepat ${formatOffboardingDate(minLastDate)} (minimal 30 hari kalender sejak hari ini).`;
    }

    const trimmedReason = reasonNote.trim();
    if (trimmedReason.length < 5) {
      nextErrors.reasonNote =
        "Tulis alasan pengunduran diri singkat minimal 5 karakter agar dapat dipahami atasan dan HR.";
    }

    if (selectedFile) {
      if (selectedFile.size > MAX_FILE_BYTES) {
        nextErrors.file = "Ukuran berkas melebihi 5 MB. Kompres berkas lalu pilih ulang.";
      } else if (selectedFile.type && !ALLOWED_MIME_TYPES.has(selectedFile.type)) {
        nextErrors.file = "Format berkas harus PDF, JPG, atau PNG.";
      }
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setFieldErrors((prev) => ({ ...prev, file: undefined }));
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        file: "Ukuran berkas melebihi 5 MB. Kompres berkas lalu unggah ulang.",
      }));
      setSelectedFile(null);
      e.target.value = "";
      return;
    }
    setSelectedFile(file);
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitError(null);
    if (!validateFields()) return;

    startTransition(async () => {
      const res = await submitResignationAction({
        requestedLastDate,
        reasonNote: reasonNote.trim(),
      });

      if (!res.success || !res.data?.id) {
        setSubmitError(
          res.message ||
            "Pengajuan belum dapat dikirim. Periksa kembali isian Anda lalu coba lagi.",
        );
        return;
      }

      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // Abaikan
      }

      let finalMessage = "Pengajuan pengunduran diri berhasil dikirim ke atasan dan HR.";

      if (selectedFile) {
        try {
          const fd = new FormData();
          fd.append("caseId", res.data.id);
          fd.append("category", "RESIGN_LETTER");
          fd.append("file", selectedFile);

          const uploadResp = await fetch("/api/offboarding/documents", {
            method: "POST",
            body: fd,
          });
          const uploadJson = (await uploadResp.json()) as { success?: boolean; message?: string };
          if (!uploadResp.ok || !uploadJson.success) {
            finalMessage =
              "Pengajuan sudah tercatat, tetapi surat gagal diunggah. Anda dapat mengunggah ulang surat di tab Ringkasan & Dokumen.";
          }
        } catch {
          finalMessage =
            "Pengajuan sudah tercatat, tetapi unggahan surat terputus. Unggah ulang surat di tab Ringkasan & Dokumen.";
        }
      }

      onSuccess?.(finalMessage);
      router.refresh();
    });
  };

  const tenureText = formatTenureIndonesia(
    employee.joinDate,
    requestedLastDate || new Date().toISOString().slice(0, 10),
  );

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby={`${formId}-heading`}
      className="rounded-2xl border border-[#dee9fc] bg-white p-5 sm:p-6 space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2
            id={`${formId}-heading`}
            className="font-heading text-lg sm:text-xl font-bold text-[#102E50]"
          >
            Formulir Pengajuan Pengunduran Diri
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            Periksa data kepegawaian Anda, lalu tentukan tanggal terakhir bekerja dan alasan singkat.
          </p>
        </div>
        {draftRestored && (
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            Draf tersimpan otomatis
          </span>
        )}
      </div>

      {/* Data Pegawai Otomatis (Read-only) */}
      <fieldset className="rounded-xl border border-slate-200 bg-[#f8faff] p-4">
        <legend className="px-1.5 text-xs font-bold uppercase tracking-wider text-[#102E50]">
          Data Pegawai (Otomatis)
        </legend>
        <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Nama Lengkap</dt>
            <dd className="font-semibold text-slate-900">{employee.fullName}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">NIP</dt>
            <dd className="font-semibold text-slate-900">{employee.employeeNo}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Unit Kerja / Jabatan</dt>
            <dd className="font-semibold text-slate-900">
              {employee.departmentName ?? "-"} / {employee.positionTitle ?? "-"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Atasan Langsung</dt>
            <dd className="font-semibold text-slate-900">
              {employee.managerName ?? "Tanpa atasan langsung (langsung ke HR)"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Tanggal Bergabung</dt>
            <dd className="font-semibold text-slate-900">
              {formatOffboardingDate(employee.joinDate)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Lama Bekerja</dt>
            <dd className="font-semibold text-slate-900">{tenureText}</dd>
          </div>
        </dl>
      </fieldset>

      {submitError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#A8281C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p>{submitError}</p>
        </div>
      )}

      {/* Tanggal Terakhir Bekerja */}
      <div className="space-y-1.5">
        <label
          htmlFor={`${formId}-last-date`}
          className="block text-sm font-semibold text-slate-800"
        >
          Tanggal Terakhir Bekerja <span className="text-[#A8281C]" aria-hidden="true">*</span>
        </label>
        <div className="relative max-w-xs">
          <input
            id={`${formId}-last-date`}
            name="requestedLastDate"
            type="date"
            required
            min={minLastDate}
            value={requestedLastDate}
            onChange={(e) => {
              setRequestedLastDate(e.target.value);
              if (fieldErrors.requestedLastDate) {
                setFieldErrors((prev) => ({ ...prev, requestedLastDate: undefined }));
              }
            }}
            onBlur={() => {
              if (requestedLastDate && requestedLastDate < minLastDate) {
                setFieldErrors((prev) => ({
                  ...prev,
                  requestedLastDate: `Tanggal paling cepat adalah ${formatOffboardingDate(minLastDate)}.`,
                }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.requestedLastDate)}
            aria-describedby={`${formId}-last-date-help ${fieldErrors.requestedLastDate ? `${formId}-last-date-err` : ""}`}
            className={`w-full min-h-[44px] rounded-xl border px-3.5 py-2.5 text-base sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]/30 ${
              fieldErrors.requestedLastDate ? "border-[#A8281C]" : "border-slate-300"
            }`}
          />
        </div>
        <p id={`${formId}-last-date-help`} className="flex items-center gap-1.5 text-xs text-slate-600">
          <Calendar className="h-3.5 w-3.5 shrink-0 text-[#102E50]" aria-hidden="true" />
          <span>
            Paling cepat <strong className="text-slate-800">{formatOffboardingDate(minLastDate)}</strong>{" "}
            (30 hari kalender sejak pengajuan). Untuk kesepakatan tanggal lebih cepat, hubungi HR.
          </span>
        </p>
        {fieldErrors.requestedLastDate && (
          <p id={`${formId}-last-date-err`} role="alert" className="text-xs font-medium text-[#A8281C]">
            {fieldErrors.requestedLastDate}
          </p>
        )}
      </div>

      {/* Alasan Singkat */}
      <div className="space-y-1.5">
        <label
          htmlFor={`${formId}-reason`}
          className="block text-sm font-semibold text-slate-800"
        >
          Alasan Singkat <span className="text-[#A8281C]" aria-hidden="true">*</span>
        </label>
        <textarea
          id={`${formId}-reason`}
          name="reasonNote"
          required
          rows={4}
          value={reasonNote}
          onChange={(e) => {
            setReasonNote(e.target.value);
            if (fieldErrors.reasonNote) {
              setFieldErrors((prev) => ({ ...prev, reasonNote: undefined }));
            }
          }}
          aria-invalid={Boolean(fieldErrors.reasonNote)}
          aria-describedby={`${formId}-reason-help ${fieldErrors.reasonNote ? `${formId}-reason-err` : ""}`}
          placeholder="Contoh: Melanjutkan studi pascasarjana mulai semester depan."
          className={`w-full rounded-xl border px-3.5 py-2.5 text-base sm:text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]/30 ${
            fieldErrors.reasonNote ? "border-[#A8281C]" : "border-slate-300"
          }`}
        />
        <p id={`${formId}-reason-help`} className="text-xs text-slate-600">
          Dibaca oleh atasan dan HR. Alasan rinci diisi di exit interview yang hanya dibaca HR.
        </p>
        {fieldErrors.reasonNote && (
          <p id={`${formId}-reason-err`} role="alert" className="text-xs font-medium text-[#A8281C]">
            {fieldErrors.reasonNote}
          </p>
        )}
      </div>

      {/* Unggah Surat Pengunduran Diri */}
      <div className="space-y-1.5">
        <label
          htmlFor={`${formId}-letter`}
          className="block text-sm font-semibold text-slate-800"
        >
          Surat Pengunduran Diri <span className="text-xs font-normal text-slate-500">(PDF, JPG, atau PNG, maks. 5 MB)</span>
        </label>

        {!selectedFile ? (
          <label
            htmlFor={`${formId}-letter`}
            className="flex min-h-[96px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-center hover:border-[#102E50]/50 hover:bg-[#f0f5ff]/50 transition-colors"
          >
            <Upload className="h-5 w-5 text-[#102E50]" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-semibold text-slate-800">
              Pilih berkas surat pengunduran diri
            </span>
            <span className="text-xs text-slate-500">
              Opsional saat mengirim; dapat dilengkapi atau diperbarui setelah pengajuan tercatat.
            </span>
            <input
              id={`${formId}-letter`}
              name="letter"
              type="file"
              accept=".pdf,image/jpeg,image/png,application/pdf"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#dee9fc] bg-[#f8faff] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileText className="h-5 w-5 shrink-0 text-[#102E50]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{selectedFile.name}</p>
                <p className="text-xs text-slate-500">
                  {(selectedFile.size / 1024).toFixed(0)} KB
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFile(null)}
              aria-label="Hapus berkas terpilih"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {fieldErrors.file && (
          <p role="alert" className="text-xs font-medium text-[#A8281C]">
            {fieldErrors.file}
          </p>
        )}
      </div>

      {/* Tombol Aksi */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 border-t border-slate-100 pt-4">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={isPending}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            Batal
          </button>
        )}
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#102E50] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#193d68] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102E50] active:scale-[0.98] disabled:opacity-60 transition-all cursor-pointer"
        >
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Mengirim pengajuan...</span>
            </>
          ) : (
            <>
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>Kirim pengajuan</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
