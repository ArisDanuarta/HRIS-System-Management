"use client";

import React from "react";
import { CheckCircle2, Clock, MinusCircle, Shield, Laptop } from "lucide-react";
import {
  clearanceSourceLabel,
  clearanceStatusLabel,
  formatOffboardingDateTime,
} from "./offboarding-labels";

export interface ClearanceItemRow {
  id: string;
  source: string;
  responsible: string;
  title: string;
  detail: string | null;
  status: string;
  doneAt: Date | string | null;
  note: string | null;
}

export function ClearanceList({ items }: { items: ClearanceItemRow[] }) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
        <Laptop className="h-6 w-6 mx-auto text-slate-400" aria-hidden="true" />
        <p className="mt-2 text-sm font-semibold text-slate-700">
          Daftar fasilitas belum terbentuk
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Daftar aset, akun kerja, dan kredensial akan muncul otomatis setelah HR menyetujui
          pengajuan dan memulai proses offboarding.
        </p>
      </div>
    );
  }

  const completedCount = items.filter(
    (i) => i.status === "DONE" || i.status === "NOT_APPLICABLE",
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dee9fc] bg-[#f8faff] px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-[#102E50]">
            Progres Kelengkapan Fasilitas: {completedCount} dari {items.length} selesai
          </p>
          <p className="text-xs text-slate-600 mt-0.5">
            Pengembalian aset dikonfirmasi oleh HR, sedangkan akun kantor dan kredensial
            dikonfirmasi oleh Admin IT.
          </p>
        </div>
      </div>

      <ul className="space-y-2.5">
        {items.map((item) => {
          const isDone = item.status === "DONE";
          const isNa = item.status === "NOT_APPLICABLE";
          const isIt = item.responsible === "IT";

          return (
            <li
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">{item.title}</span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {clearanceSourceLabel(item.source)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      isIt
                        ? "bg-indigo-50 text-indigo-800"
                        : "bg-[#102E50]/10 text-[#102E50]"
                    }`}
                  >
                    <Shield className="h-3 w-3" aria-hidden="true" />
                    {isIt ? "Penanggung jawab: Admin IT" : "Penanggung jawab: HR"}
                  </span>
                </div>

                {item.detail && <p className="text-xs text-slate-600">{item.detail}</p>}
                {item.note && (
                  <p className="text-xs text-slate-700 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                    Catatan: {item.note}
                  </p>
                )}
                {item.doneAt && (
                  <p className="text-[11px] text-slate-500">
                    Diperbarui pada {formatOffboardingDateTime(item.doneAt)}
                  </p>
                )}
              </div>

              <span
                className={`inline-flex items-center gap-1.5 self-start shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${
                  isDone
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : isNa
                      ? "bg-slate-100 text-slate-700 border-slate-300"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : isNa ? (
                  <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {clearanceStatusLabel(item.status)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
