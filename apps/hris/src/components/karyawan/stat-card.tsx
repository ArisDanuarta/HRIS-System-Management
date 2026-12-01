import React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

const TONES = {
  green: {
    value: "text-[#102E50]",
    hint: "text-emerald-600",
    icon: "bg-emerald-50 text-emerald-600",
  },
  amber: {
    value: "text-[#805600]",
    hint: "text-amber-600",
    icon: "bg-amber-50 text-[#805600]",
  },
  red: {
    value: "text-[#A8281C]",
    hint: "text-[#A8281C]",
    icon: "bg-red-50 text-[#A8281C]",
  },
  slate: {
    value: "text-slate-700",
    hint: "text-slate-500",
    icon: "bg-slate-100 text-slate-600",
  },
} as const;

export function StatCard({
  label,
  value,
  hint,
  href,
  active,
  tone,
  icon: Icon,
}: {
  label: string;
  value: number;
  hint: string;
  href: string;
  active?: boolean;
  tone: keyof typeof TONES;
  icon: LucideIcon;
}) {
  const t = TONES[tone];
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`bg-white rounded-xl border p-3.5 shadow-xs flex items-center justify-between gap-2 min-w-0 transition-all hover:shadow-sm hover:-translate-y-px ${
        active ? "border-[#102E50] ring-1 ring-[#102E50]" : "border-slate-200"
      }`}
    >
      <div className="flex flex-col min-w-0">
        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
          {label}
        </span>
        <span className={`text-2xl font-bold font-heading leading-tight mt-0.5 ${t.value}`}>
          {value}
        </span>
        <span className={`text-[11px] font-medium truncate ${t.hint}`}>{hint}</span>
      </div>
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${t.icon}`}>
        <Icon className="w-4 h-4" aria-hidden="true" />
      </div>
    </Link>
  );
}
