"use client";

import React, { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2, Lock, Save } from "lucide-react";
import { saveFeedbackAction } from "@/server/actions/offboarding.actions";

export interface FeedbackFormProps {
  caseId: string;
  initialLearning: string | null;
  initialImprovement: string | null;
  skippedReason?: string | null;
  editable: boolean;
  onNotify?: (tone: "success" | "error", message: string) => void;
}

export function FeedbackForm({
  caseId,
  initialLearning,
  initialImprovement,
  skippedReason,
  editable,
  onNotify,
}: FeedbackFormProps) {
  const router = useRouter();
  const formId = useId();
  const draftKey = `pspk_offboarding_feedback_draft_${caseId}`;

  const [learning, setLearning] = useState(initialLearning ?? "");
  const [improvement, setImprovement] = useState(initialImprovement ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!editable || initialLearning || initialImprovement) return;
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(draftKey);
        if (!saved) return;
        const parsed = JSON.parse(saved) as { learning?: string; improvement?: string };
        if (parsed.learning) setLearning(parsed.learning);
        if (parsed.improvement) setImprovement(parsed.improvement);
      } catch {
        // Abaikan
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [draftKey, editable, initialLearning, initialImprovement]);

  useEffect(() => {
    if (!editable) return;
    try {
      window.localStorage.setItem(draftKey, JSON.stringify({ learning, improvement }));
    } catch {
      // Abaikan
    }
  }, [draftKey, editable, learning, improvement]);

  if (skippedReason) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-1.5">
        <p className="text-sm font-semibold text-slate-800">
          Umpan balik dilewati oleh HR
        </p>
        <p className="text-xs sm:text-sm text-slate-600">Alasan: {skippedReason}</p>
      </div>
    );
  }

  const isSaved = Boolean(initialLearning?.trim() && initialImprovement?.trim());

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (learning.trim().length < 5 || improvement.trim().length < 5) {
      setError("Lengkapi kedua jawaban umpan balik masing-masing minimal 5 karakter.");
      return;
    }

    startTransition(async () => {
      const res = await saveFeedbackAction({
        caseId,
        feedbackLearning: learning.trim(),
        feedbackImprovement: improvement.trim(),
      });

      if (!res.success) {
        setError(res.message || "Umpan balik gagal disimpan. Coba simpan ulang.");
        return;
      }

      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // Abaikan
      }
      onNotify?.("success", "Umpan balik berhasil disimpan.");
      router.refresh();
    });
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#dee9fc] bg-[#f8faff] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <Lock className="h-4 w-4 mt-0.5 shrink-0 text-[#102E50]" aria-hidden="true" />
          <p className="text-xs sm:text-sm text-slate-700">
            Umpan balik ini tidak ditampilkan kepada atasan langsung. Jawaban hanya dapat dibaca
            oleh HR dan pengesah akhir untuk perbaikan organisasi.
          </p>
        </div>
        {isSaved && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Tersimpan
          </span>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#A8281C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor={`${formId}-learning`} className="block text-sm font-semibold text-slate-800">
          1. Selama bekerja bersama PSPK, apa saja pembelajaran yang Anda dapatkan yang membantu
          perjalanan karir selanjutnya?{" "}
          <span className="text-[#A8281C]" aria-hidden="true">*</span>
        </label>
        <textarea
          id={`${formId}-learning`}
          rows={4}
          required
          disabled={!editable || isPending}
          value={learning}
          onChange={(e) => {
            setLearning(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Tuliskan pengalaman, keterampilan, atau pembelajaran utama Anda."
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30 disabled:bg-slate-50 disabled:text-slate-600"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={`${formId}-improvement`}
          className="block text-sm font-semibold text-slate-800"
        >
          2. Hal apa yang perlu ditingkatkan oleh PSPK sebagai organisasi profesional dengan misi
          advokasi kebijakan pendidikan?{" "}
          <span className="text-[#A8281C]" aria-hidden="true">*</span>
        </label>
        <textarea
          id={`${formId}-improvement`}
          rows={4}
          required
          disabled={!editable || isPending}
          value={improvement}
          onChange={(e) => {
            setImprovement(e.target.value);
            if (error) setError(null);
          }}
          placeholder="Sampaikan saran konstruktif terkait proses kerja, kolaborasi, atau dukungan tim."
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30 disabled:bg-slate-50 disabled:text-slate-600"
        />
      </div>

      {editable && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#102E50] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Simpan umpan balik</span>
          </button>
        </div>
      )}
    </form>
  );
}
