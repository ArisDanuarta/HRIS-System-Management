"use client";

import React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import type { ReadinessItem } from "@/server/services/offboarding/impact";

export interface ReadinessPanelProps {
  ready: boolean;
  blocking: ReadinessItem[];
  warnings: ReadinessItem[];
  onNavigateTab?: (tab: "serah-terima" | "fasilitas" | "exit-interview" | "ringkasan") => void;
  onReassignSubordinates?: () => void;
}

function mapBlockingKeyToTab(
  key: string,
): "serah-terima" | "fasilitas" | "exit-interview" | "ringkasan" {
  if (key === "handover") return "serah-terima";
  if (key === "clearance") return "fasilitas";
  if (key === "interview") return "exit-interview";
  return "ringkasan";
}

export function ReadinessPanel({
  ready,
  blocking,
  warnings,
  onNavigateTab,
  onReassignSubordinates,
}: ReadinessPanelProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Panel 1: Syarat Siap Disahkan / Ditutup */}
      <section
        aria-label="Kelengkapan syarat offboarding"
        className={`rounded-2xl border p-4 sm:p-5 space-y-3 ${
          ready
            ? "border-emerald-200 bg-emerald-50/60"
            : "border-amber-200 bg-amber-50/50"
        }`}
      >
        <div className="flex items-center gap-2">
          {ready ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
          ) : (
            <XCircle className="h-5 w-5 text-amber-700 shrink-0" aria-hidden="true" />
          )}
          <h3 className="text-sm font-bold text-slate-900">
            {ready
              ? "Seluruh syarat kelengkapan terpenuhi"
              : `Belum siap (${blocking.length} syarat tersisa)`}
          </h3>
        </div>

        {ready ? (
          <p className="text-xs sm:text-sm text-emerald-900">
            Serah terima, fasilitas, umpan balik, dan exit interview sudah tuntas atau dilewati
            dengan alasan tertulis. Kasus siap diajukan untuk pengesahan atau ditutup.
          </p>
        ) : (
          <ul className="space-y-2">
            {blocking.map((item) => (
              <li
                key={item.key}
                className="rounded-xl border border-amber-200/80 bg-white px-3.5 py-2.5 flex items-start justify-between gap-2 text-xs sm:text-sm text-slate-800"
              >
                <span>{item.label}</span>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab(mapBlockingKeyToTab(item.key))}
                    className="shrink-0 font-semibold text-[#102E50] hover:underline cursor-pointer"
                  >
                    Buka
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Panel 2: Peringatan Dampak Lintas Modul */}
      <section
        aria-label="Peringatan dampak lintas modul"
        className="rounded-2xl border border-[#dee9fc] bg-white p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-[#F2AF3E] shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-bold text-[#102E50]">
            Peringatan Dampak Lintas Modul ({warnings.length})
          </h3>
        </div>

        {warnings.length === 0 ? (
          <p className="text-xs sm:text-sm text-slate-600">
            Tidak ditemukan tanggungan terbuka pada modul cuti, timesheet, kinerja, rekrutmen,
            maupun bawahan langsung.
          </p>
        ) : (
          <ul className="space-y-2">
            {warnings.map((w) => {
              const showReassignAction =
                w.key === "direct_reports" && Boolean(onReassignSubordinates);
              return (
                <li
                  key={w.key}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs sm:text-sm text-slate-800 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="leading-relaxed">{w.label}</span>
                    {w.href && !showReassignAction && (
                      <Link
                        href={w.href}
                        className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[#102E50] hover:underline"
                      >
                        <span>Tinjau</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>

                  {showReassignAction && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={onReassignSubordinates}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#102E50] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#193d68] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102E50] transition-colors motion-reduce:transition-none cursor-pointer"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Alihkan semua bawahan</span>
                      </button>
                      {w.href && (
                        <Link
                          href={w.href}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <span>Tinjau di Karyawan</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
