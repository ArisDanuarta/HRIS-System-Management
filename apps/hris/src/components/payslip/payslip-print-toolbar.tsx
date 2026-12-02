"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Printer } from "lucide-react";

interface PayslipPrintToolbarProps {
  backHref: string;
  backLabel?: string;
  title: string;
  autoPrint?: boolean;
}

export function PayslipPrintToolbar({
  backHref,
  backLabel = "Kembali",
  title,
  autoPrint = false,
}: PayslipPrintToolbarProps) {
  useEffect(() => {
    if (!autoPrint) return;
    const timer = setTimeout(() => {
      window.print();
    }, 250);
    return () => clearTimeout(timer);
  }, [autoPrint]);

  return (
    <div className="no-print max-w-[210mm] mx-auto mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-2xs">
      <div className="flex items-center gap-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{backLabel}</span>
        </Link>
        <span className="text-xs font-semibold text-[#102E50] truncate">{title}</span>
      </div>

      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] transition-colors cursor-pointer shadow-2xs"
      >
        <Printer className="w-3.5 h-3.5 text-[#F2AF3E]" />
        <span>Cetak / Simpan PDF</span>
      </button>
    </div>
  );
}
