"use client";

import React, { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Lock,
  Send,
} from "lucide-react";
import { submitExitInterviewAction } from "@/server/actions/offboarding.actions";
import {
  EXIT_REASON_OPTIONS,
  formatOffboardingDateTime,
  type ExitReasonValue,
} from "./offboarding-labels";

export interface ExitInterviewOwnerData {
  reason: string | null;
  explanation: string | null;
  suggestions: string | null;
  submittedAt: Date | string | null;
  scheduledAt: Date | string | null;
  completedAt: Date | string | null;
  interviewer: { id: string; fullName: string } | null;
}

export interface ExitInterviewFormProps {
  caseId: string;
  interview: ExitInterviewOwnerData | null;
  skippedReason?: string | null;
  editable: boolean;
  onNotify?: (tone: "success" | "error", message: string) => void;
}

const REASON_GROUPS = Array.from(new Set(EXIT_REASON_OPTIONS.map((o) => o.group)));

export function ExitInterviewForm({
  caseId,
  interview,
  skippedReason,
  editable,
  onNotify,
}: ExitInterviewFormProps) {
  const router = useRouter();
  const formId = useId();
  const draftKey = `pspk_offboarding_interview_draft_${caseId}`;

  const isCompleted = Boolean(interview?.completedAt);
  const canEdit = editable && !isCompleted && !skippedReason;

  const [reason, setReason] = useState<string>(interview?.reason ?? "");
  const [explanation, setExplanation] = useState<string>(interview?.explanation ?? "");
  const [suggestions, setSuggestions] = useState<string>(interview?.suggestions ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!canEdit || interview?.submittedAt) return;
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(draftKey);
        if (!saved) return;
        const parsed = JSON.parse(saved) as {
          reason?: string;
          explanation?: string;
          suggestions?: string;
        };
        if (parsed.reason) setReason(parsed.reason);
        if (parsed.explanation) setExplanation(parsed.explanation);
        if (parsed.suggestions) setSuggestions(parsed.suggestions);
      } catch {
        // Abaikan
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [canEdit, draftKey, interview?.submittedAt]);

  useEffect(() => {
    if (!canEdit) return;
    try {
      window.localStorage.setItem(draftKey, JSON.stringify({ reason, explanation, suggestions }));
    } catch {
      // Abaikan
    }
  }, [canEdit, draftKey, reason, explanation, suggestions]);

  if (skippedReason) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-1.5">
        <p className="text-sm font-semibold text-slate-800">
          Exit interview dilewati oleh HR
        </p>
        <p className="text-xs sm:text-sm text-slate-600">Alasan: {skippedReason}</p>
      </div>
    );
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!reason) {
      setError("Pilih satu alasan utama berhenti terlebih dahulu.");
      return;
    }
    if (explanation.trim().length < 5) {
      setError("Tuliskan penjelasan terperinci minimal 5 karakter.");
      return;
    }

    startTransition(async () => {
      const res = await submitExitInterviewAction({
        caseId,
        reason: reason as ExitReasonValue,
        explanation: explanation.trim(),
        suggestions: suggestions.trim() || null,
      });

      if (!res.success) {
        setError(res.message || "Formulir exit interview gagal dikirim. Coba lagi.");
        return;
      }

      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // Abaikan
      }
      onNotify?.("success", "Formulir exit interview berhasil dikirim ke HR.");
      router.refresh();
    });
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {/* Banner Kerahasiaan */}
      <div className="rounded-xl border border-[#dee9fc] bg-[#f8faff] px-4 py-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Lock className="h-4 w-4 mt-0.5 shrink-0 text-[#102E50]" aria-hidden="true" />
          <p className="text-xs sm:text-sm text-slate-700">
            <strong>Rahasia (Khusus HR).</strong> Jawaban exit interview tidak pernah ditampilkan
            kepada atasan langsung maupun pengesah akhir.
          </p>
        </div>

        {isCompleted ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Wawancara Selesai (Terkunci)
          </span>
        ) : interview?.submittedAt ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 border border-sky-200 px-3 py-0.5 text-xs font-semibold text-[#102E50]">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Sudah Dikirim
          </span>
        ) : null}
      </div>

      {/* Info Jadwal Wawancara jika sudah ditetapkan HR */}
      {interview?.scheduledAt && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-amber-950">
          <CalendarClock className="h-4 w-4 mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Jadwal sesi exit interview: {formatOffboardingDateTime(interview.scheduledAt)}
            </p>
            {interview.interviewer && (
              <p className="text-xs mt-0.5">Pewawancara: {interview.interviewer.fullName}</p>
            )}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#A8281C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Alasan Utama */}
      <div className="space-y-1.5">
        <label htmlFor={`${formId}-reason`} className="block text-sm font-semibold text-slate-800">
          Alasan Utama Berhenti <span className="text-[#A8281C]" aria-hidden="true">*</span>
        </label>
        <select
          id={`${formId}-reason`}
          required
          disabled={!canEdit || isPending}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) setError(null);
          }}
          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30 disabled:bg-slate-50 disabled:text-slate-600"
        >
          <option value="">Pilih satu alasan utama</option>
          {REASON_GROUPS.map((group) => (
            <optgroup key={group} label={group}>
              {EXIT_REASON_OPTIONS.filter((o) => o.group === group).map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.code} - {opt.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {/* Penjelasan Terperinci */}
      <div className="space-y-1.5">
        <label
          htmlFor={`${formId}-explanation`}
          className="block text-sm font-semibold text-slate-800"
        >
          Penjelasan Terperinci <span className="text-[#A8281C]" aria-hidden="true">*</span>
        </label>
        <textarea
          id={`${formId}-explanation`}
          rows={4}
          required
          disabled={!canEdit || isPending}
          value={explanation}
          onChange={(e) => {
            setExplanation(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Ceritakan konteks atau pertimbangan utama keputusan Anda secara terbuka."
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30 disabled:bg-slate-50 disabled:text-slate-600"
        />
      </div>

      {/* Saran */}
      <div className="space-y-1.5">
        <label
          htmlFor={`${formId}-suggestions`}
          className="block text-sm font-semibold text-slate-800"
        >
          Saran untuk PSPK <span className="text-xs font-normal text-slate-500">(Opsional)</span>
        </label>
        <textarea
          id={`${formId}-suggestions`}
          rows={3}
          disabled={!canEdit || isPending}
          value={suggestions}
          onChange={(e) => setSuggestions(e.target.value)}
          placeholder="Saran terkait lingkungan kerja, kebijakan, atau dukungan tim."
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30 disabled:bg-slate-50 disabled:text-slate-600"
        />
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#102E50] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {interview?.submittedAt ? "Perbarui exit interview" : "Kirim exit interview"}
            </span>
          </button>
        </div>
      )}
    </form>
  );
}
