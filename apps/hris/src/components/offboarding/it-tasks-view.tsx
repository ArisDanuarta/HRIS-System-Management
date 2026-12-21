"use client";

import React, { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  KeyRound,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import { itConfirmClearanceAction } from "@/server/actions/offboarding.actions";
import {
  clearanceSourceLabel,
  formatOffboardingDate,
} from "./offboarding-labels";

export interface ItTaskItem {
  id: string;
  caseId: string;
  source: string;
  title: string;
  detail: string | null;
  status: string;
  caseStatus: string;
  requestedLastDate: string;
  exitAppliedAt: string | null;
  daysLeft: number;
  employeeName: string;
  employeeNo: string;
  departmentName: string | null;
}

export function ItTasksView({ tasks }: { tasks: ItTaskItem[] }) {
  const router = useRouter();
  const dialogId = useId();

  const [selectedTask, setSelectedTask] = useState<ItTaskItem | null>(null);
  const [note, setNote] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!selectedTask) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending) setSelectedTask(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedTask, isPending]);

  const handleConfirm = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedTask) return;
    setDialogError(null);

    startTransition(async () => {
      const res = await itConfirmClearanceAction({
        itemId: selectedTask.id,
        note: note.trim() || undefined,
      });

      if (!res.success) {
        setDialogError(res.message || "Gagal mengonfirmasi item IT. Muat ulang halaman lalu coba lagi.");
        return;
      }

      setSelectedTask(null);
      setNote("");
      setToast({
        tone: "success",
        message: `Item "${selectedTask.title}" untuk ${selectedTask.employeeName} telah dikonfirmasi selesai.`,
      });
      router.refresh();
    });
  };

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6">
      <header className="space-y-1">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200 px-3 py-1 text-xs font-semibold text-indigo-800">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Khusus Admin IT</span>
        </div>
        <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#102E50] tracking-tight">
          Tugas IT Offboarding
        </h1>
        <p className="text-xs sm:text-sm text-slate-600">
          Konfirmasi pencabutan akses komputer, email kantor, dan pengalihan PIC kredensial bagi
          pegawai yang sedang menjalani offboarding. Kata sandi tidak pernah disimpan atau
          ditampilkan di halaman ini.
        </p>
      </header>

      {toast && (
        <div
          role={toast.tone === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            toast.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-[#A8281C]"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {toast.tone === "success" ? (
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <p className="font-medium">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup pemberitahuan"
            className="rounded-lg p-1 hover:bg-black/5 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {tasks.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
          <KeyRound className="h-7 w-7 mx-auto text-slate-400" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-800">
            Semua tugas IT offboarding telah selesai
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Saat ini tidak ada item akun kantor maupun kredensial yang menunggu konfirmasi Admin IT.
          </p>
        </section>
      ) : (
        <ul className="space-y-3">
          {tasks.map((task) => {
            const isOverdue = task.daysLeft <= 0;
            return (
              <li
                key={task.id}
                className="rounded-2xl border border-[#dee9fc] bg-white p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                      {clearanceSourceLabel(task.source)}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        isOverdue
                          ? "bg-red-50 text-[#A8281C] border border-red-200"
                          : task.daysLeft <= 7
                            ? "bg-amber-50 text-amber-900 border border-amber-200"
                            : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {task.daysLeft < 0
                        ? `Lewat ${Math.abs(task.daysLeft)} hari`
                        : task.daysLeft === 0
                          ? "Hari terakhir hari ini"
                          : `Sisa ${task.daysLeft} hari`}
                    </span>
                    {task.exitAppliedAt && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                        Akses HRIS sudah dicabut
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-bold text-slate-900">{task.title}</h2>
                  {task.detail && <p className="text-xs sm:text-sm text-slate-600">{task.detail}</p>}

                  <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                    <span>
                      Pegawai: <strong className="text-slate-900">{task.employeeName}</strong> (
                      {task.employeeNo})
                    </span>
                    {task.departmentName && <span>Unit: {task.departmentName}</span>}
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[#102E50]" aria-hidden="true" />
                      Tanggal terakhir: {formatOffboardingDate(task.requestedLastDate)}
                    </span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDialogError(null);
                    setNote("");
                    setSelectedTask(task);
                  }}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-[#193d68] cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Konfirmasi selesai</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* Dialog Konfirmasi Admin IT */}
      {selectedTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isPending) setSelectedTask(null);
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
                Konfirmasi Pencabutan Akses IT
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Pastikan <strong className="text-slate-900">{selectedTask.title}</strong> milik{" "}
                <strong className="text-slate-900">{selectedTask.employeeName}</strong> sudah
                dicabut atau dialihkan PIC-nya dan kata sandi telah diganti di luar sistem ini.
              </p>
            </div>

            <form onSubmit={handleConfirm} className="space-y-4">
              {dialogError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#A8281C]"
                >
                  {dialogError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor={`${dialogId}-note`}
                  className="block text-sm font-semibold text-slate-800"
                >
                  Catatan Verifikasi IT (Opsional)
                </label>
                <textarea
                  id={`${dialogId}-note`}
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Contoh: Email ditangguhkan di Google Workspace dan PIC dialihkan ke IT."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setSelectedTask(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                >
                  {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Konfirmasi selesai</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
