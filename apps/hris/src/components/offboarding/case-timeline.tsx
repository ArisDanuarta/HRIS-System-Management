"use client";

import React from "react";
import { Clock, History } from "lucide-react";
import { eventActionLabel, formatOffboardingDateTime } from "./offboarding-labels";

export interface TimelineEventItem {
  id: string;
  actorId: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  createdAt: Date | string;
}

export function CaseTimeline({ events }: { events: TimelineEventItem[] }) {
  if (events.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
        <History className="h-6 w-6 mx-auto text-slate-400" aria-hidden="true" />
        <p className="mt-2 text-sm font-semibold text-slate-700">Belum ada riwayat aktivitas</p>
        <p className="mt-1 text-xs text-slate-500">
          Setiap perubahan status dan pembaruan kelengkapan akan tercatat otomatis di sini.
        </p>
      </div>
    );
  }

  return (
    <ol className="relative space-y-4 border-l-2 border-[#dee9fc] pl-5 ml-2">
      {events.map((ev) => (
        <li key={ev.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute -left-[27px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-[#102E50] ring-2 ring-[#dee9fc]"
          />
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">
                {eventActionLabel(ev.action)}
              </p>
              <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {formatOffboardingDateTime(ev.createdAt)}
              </span>
            </div>
            {ev.note && (
              <p className="mt-1.5 text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-wrap">
                {ev.note}
              </p>
            )}
            {ev.actorId === "SYSTEM" && (
              <p className="mt-1 text-[11px] font-medium text-slate-400">
                Dijalankan otomatis oleh sistem
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
