"use client";

import React, { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { skipRequirementAction } from "@/server/actions/offboarding.actions";

export type SkipRequirementTarget = "HANDOVER" | "FEEDBACK" | "INTERVIEW";

export interface SkipRequirementDialogProps {
  caseId: string;
  target: SkipRequirementTarget | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const TARGET_META: Record<
  SkipRequirementTarget,
  { title: string; description: string; placeholder: string; successMsg: string }
> = {
  HANDOVER: {
    title: "Tandai Tidak Ada Serah Terima?",
    description:
      "Syarat serah terima pekerjaan akan ditandai dilewati oleh HR dan dicatat pada riwayat serta dokumen Exit Clearance.",
    placeholder: "Contoh: Karyawan tidak memegang tugas atau proyek aktif lagi.",
    successMsg: "Syarat serah terima ditandai tidak diperlukan oleh HR.",
  },
  FEEDBACK: {
    title: "Lewati Pengisian Umpan Balik?",
    description:
      "Syarat umpan balik akan dianggap terpenuhi dengan alasan tertulis dan tercatat di riwayat serta Exit Clearance.",
    placeholder: "Contoh: Karyawan memilih tidak mengisi umpan balik hingga hari terakhir.",
    successMsg: "Syarat umpan balik dilewati dengan alasan tertulis.",
  },
  INTERVIEW: {
    title: "Lewati Exit Interview?",
    description:
      "Syarat exit interview akan ditandai dilewati oleh HR dan dicatat di riwayat kasus.",
    placeholder: "Contoh: Karyawan tidak dapat dihubungi untuk sesi wawancara akhir.",
    successMsg: "Syarat exit interview dilewati dengan alasan tertulis.",
  },
};

export function SkipRequirementDialog({
  caseId,
  target,
  onClose,
  onSuccess,
}: SkipRequirementDialogProps) {
  const router = useRouter();
  const dialogId = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, isPending, onClose]);

  if (!target) return null;

  const meta = TARGET_META[target];

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (reason.trim().length < 5) {
      setError("Tuliskan alasan tertulis minimal 5 karakter.");
      return;
    }

    startTransition(async () => {
      const res = await skipRequirementAction({
        caseId,
        requirement: target,
        reason: reason.trim(),
      });
      if (!res.success) {
        setError(res.message || "Gagal menyimpan alasan. Coba lagi.");
        return;
      }
      setReason("");
      onSuccess(meta.successMsg);
      onClose();
      router.refresh();
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={() => {
        if (!isPending) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${dialogId}-title`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
      >
        <div className="space-y-1">
          <h2 id={`${dialogId}-title`} className="font-heading text-lg font-bold text-[#102E50]">
            {meta.title}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{meta.description}</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#A8281C]"
            >
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor={`${dialogId}-reason`}
              className="block text-sm font-semibold text-slate-800"
            >
              Alasan Tertulis <span className="text-[#A8281C]" aria-hidden="true">*</span>
            </label>
            <textarea
              id={`${dialogId}-reason`}
              rows={3}
              required
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError(null);
              }}
              placeholder={meta.placeholder}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>Simpan & lewati</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
