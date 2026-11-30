"use client";

import React from "react";
import { BarChart3 } from "lucide-react";

export interface DailyChartPoint {
  workDate: string;
  label: string;
  totalMinutes: number;
  hasLate: boolean;
}

interface DailyHoursChartProps {
  points: DailyChartPoint[];
}

export function DailyHoursChart({ points }: DailyHoursChartProps) {
  if (points.length === 0) {
    return null;
  }

  const maxMinutes = Math.max(480, ...points.map((p) => p.totalMinutes));

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#102E50]" />
          <h3 className="text-sm font-bold text-[#102E50]">Grafik Distribusi Jam Harian</h3>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#102E50]" />
            Tepat waktu
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#F2AF3E]" />
            Ada catatan melewati batas waktu
          </span>
        </div>
      </div>

      <div className="overflow-x-auto pb-1">
        <div className="min-w-[420px] flex items-end gap-1.5 sm:gap-2 h-36 pt-6 px-1 border-b border-slate-200">
          {points.map((pt) => {
            const pct = Math.max(6, Math.round((pt.totalMinutes / maxMinutes) * 100));
            const hoursText = (pt.totalMinutes / 60).toFixed(1).replace(/\.0$/, "");
            return (
              <div
                key={pt.workDate}
                className="flex-1 min-w-[24px] flex flex-col items-center justify-end h-full group"
              >
                <span className="text-[10px] font-bold text-slate-600 mb-1">
                  {hoursText}j
                </span>
                <div
                  title={`${pt.workDate}: ${hoursText} jam`}
                  style={{ height: `${pct}%` }}
                  className={`w-full max-w-[32px] rounded-t-md transition-all ${
                    pt.hasLate
                      ? "bg-[#F2AF3E] group-hover:bg-amber-500"
                      : "bg-[#102E50] group-hover:bg-[#1a4473]"
                  }`}
                />
              </div>
            );
          })}
        </div>
        <div className="min-w-[420px] flex gap-1.5 sm:gap-2 px-1 pt-1.5">
          {points.map((pt) => (
            <div
              key={pt.workDate}
              className="flex-1 min-w-[24px] text-center text-[10px] font-medium text-slate-500 truncate"
            >
              {pt.label}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
