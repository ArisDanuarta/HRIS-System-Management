"use client";

import React, { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
  X,
} from "lucide-react";
import { resolveAppUrl } from "@pspk/shared";
import { itConfirmClearanceAction } from "@/server/actions/offboarding.actions";
import type { CredentialSyncInfo } from "@/server/services/offboarding/it-credential-sync";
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
  credentialSync?: CredentialSyncInfo | null;
}

export interface ItTasksViewProps {
  tasks: ItTaskItem[];
  sysmgmtUrl?: string;
}

export function ItTasksView({ tasks, sysmgmtUrl }: ItTasksViewProps) {
  const router = useRouter();
  const dialogId = useId();
  const effectiveSysmgmtUrl = resolveAppUrl("sysmgmt", sysmgmtUrl);

  const [selectedTask, setSelectedTask] = useState<ItTaskItem | null>(null);
  const [note, setNote] = useState("");
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const lastFocusRefreshRef = useRef<number>(0);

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

  // Muat ulang status sinkronisasi SysMgmt saat Admin IT kembali ke tab Tugas IT
  useEffect(() => {
    const refreshIfNeeded = () => {
      if (selectedTask || isPending) return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 3_000) return;
      lastFocusRefreshRef.current = now;
      router.refresh();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        refreshIfNeeded();
      }
    };

    window.addEventListener("focus", refreshIfNeeded);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", refreshIfNeeded);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [router, selectedTask, isPending]);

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
            const sync = task.credentialSync ?? null;
            const isCredential = task.source === "CREDENTIAL";
            const sysmgmtSearchHref = `${effectiveSysmgmtUrl.replace(/\/$/, "")}/kredensial?q=${encodeURIComponent(task.title)}`;

            return (
              <li
                key={task.id}
                className={`rounded-2xl border bg-white p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4 ${
                  sync?.state === "READY"
                    ? "border-emerald-300 bg-emerald-50/15"
                    : sync?.state === "PARTIAL"
                      ? "border-amber-300"
                      : "border-[#dee9fc]"
                }`}
              >
                <div className="space-y-2 min-w-0">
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
                    {sync && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
                          sync.state === "READY"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : sync.state === "PARTIAL"
                              ? "bg-amber-50 text-amber-900 border-amber-200"
                              : "bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        {sync.state === "READY" ? (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : sync.state === "PARTIAL" ? (
                          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {sync.state === "READY"
                            ? "Siap dikonfirmasi"
                            : sync.state === "PARTIAL"
                              ? "Baru sebagian diperbarui"
                              : "Menunggu perubahan di SysMgmt"}
                        </span>
                      </span>
                    )}
                    {task.exitAppliedAt && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                        Akses HRIS sudah dicabut
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-bold text-slate-900">{task.title}</h2>
                  {task.detail && <p className="text-xs sm:text-sm text-slate-600">{task.detail}</p>}

                  {sync && (
                    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-xs space-y-1.5">
                      <p className="font-medium text-slate-700">{sync.summaryLabel}</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            sync.picChanged || !sync.isActive || !sync.credentialFound
                              ? "text-emerald-800"
                              : "text-amber-800"
                          }`}
                        >
                          {sync.picChanged || !sync.isActive || !sync.credentialFound ? (
                            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{sync.picStatusText}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            sync.passwordRotated || !sync.isActive || !sync.credentialFound
                              ? "text-emerald-800"
                              : "text-amber-800"
                          }`}
                        >
                          {sync.passwordRotated || !sync.isActive || !sync.credentialFound ? (
                            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>{sync.passwordStatusText}</span>
                        </span>
                      </div>
                    </div>
                  )}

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

                <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch sm:items-center gap-2 shrink-0">
                  {isCredential && (
                    <a
                      href={sysmgmtSearchHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#102E50] hover:bg-slate-50 transition-colors"
                    >
                      <span>Kelola di SysMgmt</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDialogError(null);
                      setNote(sync?.suggestedNote ?? "");
                      setSelectedTask(task);
                    }}
                    className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold text-white cursor-pointer transition-colors ${
                      sync?.state === "READY"
                        ? "bg-emerald-700 hover:bg-emerald-800"
                        : "bg-[#102E50] hover:bg-[#193d68]"
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>Konfirmasi selesai</span>
                  </button>
                </div>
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
