"use client";

import React, { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CheckCircle2,
  Loader2,
  Lock,
  SkipForward,
} from "lucide-react";
import {
  completeInterviewAction,
  scheduleInterviewAction,
} from "@/server/actions/offboarding.actions";
import {
  EXIT_REASON_OPTIONS,
  formatOffboardingDateTime,
} from "./offboarding-labels";

export interface HrExitInterviewData {
  reason: string | null;
  explanation: string | null;
  suggestions: string | null;
  submittedAt: string | null;
  scheduledAt: string | null;
  interviewerId: string | null;
  interviewer: { id: string; fullName: string } | null;
  interviewerNote: string | null;
  completedAt: string | null;
}

export interface InterviewHrPanelProps {
  caseId: string;
  interview: HrExitInterviewData | null;
  skippedReason: string | null;
  canManage: boolean;
  interviewerOptions: Array<{ id: string; fullName: string; employeeNo: string }>;
  onOpenSkip: () => void;
  onNotify: (tone: "success" | "error", message: string) => void;
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  // Format lokal Asia/Jakarta (+07:00) untuk input datetime-local
  const jakartaMs = d.getTime() + 7 * 60 * 60 * 1000;
  return new Date(jakartaMs).toISOString().slice(0, 16);
}

export function InterviewHrPanel({
  caseId,
  interview,
  skippedReason,
  canManage,
  interviewerOptions,
  onOpenSkip,
  onNotify,
}: InterviewHrPanelProps) {
  const router = useRouter();
  const formId = useId();

  const [scheduledLocal, setScheduledLocal] = useState(
    toDatetimeLocalValue(interview?.scheduledAt),
  );
  const [interviewerId, setInterviewerId] = useState(interview?.interviewerId ?? "");
  const [interviewerNote, setInterviewerNote] = useState(interview?.interviewerNote ?? "");
  const [isScheduling, startScheduling] = useTransition();
  const [isCompleting, startCompleting] = useTransition();

  const reasonEntry = interview?.reason
    ? EXIT_REASON_OPTIONS.find((o) => o.value === interview.reason)
    : null;
  const isCompleted = Boolean(interview?.completedAt);

  if (skippedReason) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-1.5">
        <p className="text-sm font-bold text-slate-900">Exit interview dilewati oleh HR</p>
        <p className="text-xs sm:text-sm text-slate-600">Alasan: {skippedReason}</p>
      </div>
    );
  }

  const handleSaveSchedule = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const scheduledIso = scheduledLocal
      ? new Date(`${scheduledLocal}:00+07:00`).toISOString()
      : null;

    startScheduling(async () => {
      const res = await scheduleInterviewAction({
        caseId,
        scheduledAt: scheduledIso,
        interviewerId: interviewerId || null,
        interviewerNote: interviewerNote.trim() || null,
      });
      if (!res.success) {
        onNotify("error", res.message || "Gagal menyimpan jadwal exit interview.");
        return;
      }
      onNotify("success", "Jadwal dan catatan exit interview berhasil disimpan.");
      router.refresh();
    });
  };

  const handleComplete = () => {
    startCompleting(async () => {
      const res = await completeInterviewAction({
        caseId,
        interviewerNote: interviewerNote.trim() || undefined,
      });
      if (!res.success) {
        onNotify("error", res.message || "Gagal menyelesaikan exit interview.");
        return;
      }
      onNotify("success", "Exit interview selesai dan jawaban karyawan kini terkunci.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#dee9fc] bg-[#f8faff] px-4 py-3">
        <div className="flex items-start gap-2.5">
          <Lock className="h-4 w-4 mt-0.5 shrink-0 text-[#102E50]" aria-hidden="true" />
          <p className="text-xs sm:text-sm text-slate-700">
            <strong>Rahasia (Khusus HR).</strong> Data wawancara ini tidak dapat diakses oleh
            atasan maupun pengesah akhir.
          </p>
        </div>

        {canManage && !isCompleted && (
          <button
            type="button"
            onClick={onOpenSkip}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lewati dengan alasan</span>
          </button>
        )}
      </div>

      {/* Jawaban Karyawan */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#102E50]">Jawaban Karyawan</h3>
          {interview?.submittedAt ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Dikirim {formatOffboardingDateTime(interview.submittedAt)}
            </span>
          ) : (
            <span className="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              Belum diisi karyawan
            </span>
          )}
        </div>

        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-slate-500">Alasan Utama Berhenti</dt>
            <dd className="font-semibold text-slate-900 mt-0.5">
              {reasonEntry ? `${reasonEntry.code} - ${reasonEntry.label}` : "-"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Penjelasan Terperinci</dt>
            <dd className="text-slate-800 whitespace-pre-wrap mt-0.5">
              {interview?.explanation || "-"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Saran untuk PSPK</dt>
            <dd className="text-slate-800 whitespace-pre-wrap mt-0.5">
              {interview?.suggestions || "-"}
            </dd>
          </div>
        </dl>
      </section>

      {/* Penjadwalan & Catatan HR */}
      <form
        onSubmit={handleSaveSchedule}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#102E50]">
            Jadwal & Catatan Pewawancara HR
          </h3>
          {isCompleted && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Selesai pada {formatOffboardingDateTime(interview?.completedAt)}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label htmlFor={`${formId}-sched`} className="block text-xs font-semibold text-slate-800">
              Jadwal Wawancara (WIB)
            </label>
            <input
              id={`${formId}-sched`}
              type="datetime-local"
              disabled={!canManage || isCompleted}
              value={scheduledLocal}
              onChange={(e) => setScheduledLocal(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm disabled:bg-slate-50"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor={`${formId}-interviewer`} className="block text-xs font-semibold text-slate-800">
              Pewawancara
            </label>
            <select
              id={`${formId}-interviewer`}
              disabled={!canManage || isCompleted}
              value={interviewerId}
              onChange={(e) => setInterviewerId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm disabled:bg-slate-50"
            >
              <option value="">Pilih pewawancara HR</option>
              {interviewerOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.fullName} ({opt.employeeNo})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <label htmlFor={`${formId}-note`} className="block text-xs font-semibold text-slate-800">
            Catatan Pewawancara HR (Khusus HR)
          </label>
          <textarea
            id={`${formId}-note`}
            rows={4}
            disabled={!canManage || isCompleted}
            value={interviewerNote}
            onChange={(e) => setInterviewerNote(e.target.value)}
            placeholder="Ringkasan poin diskusi wawancara akhir."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-base sm:text-sm disabled:bg-slate-50"
          />
        </div>

        {canManage && !isCompleted && (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
            <button
              type="submit"
              disabled={isScheduling || isCompleting}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#102E50] bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#102E50] hover:bg-[#f0f5ff] disabled:opacity-60 cursor-pointer"
            >
              {isScheduling ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Simpan jadwal & catatan</span>
            </button>

            <button
              type="button"
              disabled={isScheduling || isCompleting || !interview?.submittedAt}
              title={
                !interview?.submittedAt
                  ? "Menunggu karyawan mengirim formulir exit interview (atau gunakan Lewati dengan alasan)"
                  : undefined
              }
              onClick={handleComplete}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              {isCompleting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Selesaikan wawancara</span>
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
