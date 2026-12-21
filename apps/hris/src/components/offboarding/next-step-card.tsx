"use client";

import React from "react";
import { ArrowRight, CheckCircle2, Info, AlertTriangle } from "lucide-react";
import type { NextStepGuidance } from "./offboarding-labels";

export interface NextStepCardProps {
  guidance: NextStepGuidance;
  onActionClick?: (tab: NonNullable<NextStepGuidance["targetTab"]>) => void;
}

export function NextStepCard({ guidance, onActionClick }: NextStepCardProps) {
  const toneClasses =
    guidance.tone === "warning"
      ? "border-l-[#F2AF3E] bg-amber-50/70 border-amber-200 text-amber-950"
      : guidance.tone === "success"
        ? "border-l-emerald-600 bg-emerald-50/70 border-emerald-200 text-emerald-950"
        : guidance.tone === "muted"
          ? "border-l-slate-400 bg-slate-50 border-slate-200 text-slate-800"
          : "border-l-[#102E50] bg-[#f0f5ff]/80 border-[#dee9fc] text-[#102E50]";

  const Icon =
    guidance.tone === "warning"
      ? AlertTriangle
      : guidance.tone === "success"
        ? CheckCircle2
        : Info;

  return (
    <section
      aria-label="Panduan langkah berikutnya"
      className={`rounded-2xl border border-l-4 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${toneClasses}`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <Icon className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider opacity-75">
            Langkah berikutnya
          </p>
          <h2 className="text-sm sm:text-base font-bold leading-snug mt-0.5">{guidance.title}</h2>
          <p className="text-xs sm:text-sm opacity-90 mt-1 leading-relaxed">
            {guidance.description}
          </p>
        </div>
      </div>

      {guidance.targetTab && guidance.actionLabel && onActionClick && (
        <button
          type="button"
          onClick={() => onActionClick(guidance.targetTab!)}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-[#193d68] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102E50] active:scale-[0.98] transition-all cursor-pointer"
        >
          <span>{guidance.actionLabel}</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
