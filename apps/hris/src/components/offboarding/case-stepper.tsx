"use client";

import React from "react";
import { Check, CircleDot, Circle, ShieldAlert } from "lucide-react";

interface StepItem {
  key: string;
  label: string;
  caption: string;
}

const STEPS: readonly StepItem[] = [
  { key: "SUBMITTED", label: "Diajukan", caption: "Pengajuan tercatat" },
  { key: "MANAGER", label: "Konfirmasi Atasan", caption: "Tinjauan atasan" },
  { key: "PROCESS", label: "Proses & Kelengkapan", caption: "Serah terima, fasilitas, wawancara" },
  { key: "APPROVAL", label: "Pengesahan", caption: "Persetujuan akhir" },
  { key: "COMPLETED", label: "Selesai", caption: "Arsip tuntas" },
];

function resolveActiveStepIndex(status: string): number {
  switch (status) {
    case "PENDING_MANAGER":
      return 1;
    case "PENDING_HR":
    case "IN_PROGRESS":
      return 2;
    case "PENDING_APPROVAL":
      return 3;
    case "APPROVED":
      return 4;
    case "COMPLETED":
      return 5;
    default:
      return 0;
  }
}

export interface OffboardingCaseStepperProps {
  status: string;
  managerSkipped?: boolean;
  exitAppliedAt?: Date | string | null;
}

export function OffboardingCaseStepper({
  status,
  managerSkipped = false,
  exitAppliedAt,
}: OffboardingCaseStepperProps) {
  const isTerminatedFlow = status === "CANCELLED" || status === "REJECTED";
  const activeIdx = resolveActiveStepIndex(status);

  return (
    <div className="rounded-2xl border border-[#dee9fc] bg-white p-4 sm:p-5 space-y-4">
      {exitAppliedAt && status !== "COMPLETED" && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs sm:text-sm text-amber-900"
        >
          <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <span className="font-semibold">Akses dicabut, menunggu kelengkapan.</span> Akun login
            sudah dinonaktifkan sesuai tanggal terakhir bekerja sambil menunggu penyelesaian berkas.
          </p>
        </div>
      )}

      <ol
        aria-label="Tahapan proses offboarding"
        className="grid grid-cols-1 gap-3 md:grid-cols-5 md:gap-2"
      >
        {STEPS.map((step, idx) => {
          const isSkippedManager = step.key === "MANAGER" && managerSkipped;
          const isDone = !isTerminatedFlow && (idx < activeIdx || (step.key === "COMPLETED" && status === "COMPLETED"));
          const isCurrent = !isTerminatedFlow && idx === activeIdx && status !== "COMPLETED";

          return (
            <li
              key={step.key}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex items-start gap-3 md:flex-col md:items-center md:text-center rounded-xl p-2.5 transition-colors ${
                isCurrent
                  ? "bg-[#102E50]/5 border border-[#102E50]/20"
                  : "border border-transparent"
              }`}
            >
              <span
                className={`mt-0.5 md:mt-0 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isDone
                    ? "bg-emerald-600 text-white"
                    : isCurrent
                      ? "bg-[#102E50] text-[#F2AF3E] ring-4 ring-[#102E50]/10"
                      : "bg-slate-100 text-slate-400 border border-slate-200"
                }`}
              >
                {isDone ? (
                  <Check className="h-4 w-4" aria-hidden="true" />
                ) : isCurrent ? (
                  <CircleDot className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </span>

              <div className="min-w-0">
                <p
                  className={`text-xs font-semibold leading-snug ${
                    isCurrent
                      ? "text-[#102E50]"
                      : isDone
                        ? "text-slate-800"
                        : "text-slate-500"
                  }`}
                >
                  {step.label}
                </p>
                <p className="text-[11px] text-slate-500 leading-tight mt-0.5">
                  {isSkippedManager ? "Tanpa atasan langsung" : step.caption}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
