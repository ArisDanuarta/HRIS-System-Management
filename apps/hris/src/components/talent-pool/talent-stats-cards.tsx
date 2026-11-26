"use client";

import React from "react";
import { Users, UserCheck, FileText, Award } from "lucide-react";
import { TalentPoolStats } from "@/server/queries/talent-pool.queries";
import { CV_VAULT_COPY } from "./copy";

interface TalentStatsCardsProps {
  stats: TalentPoolStats;
}

export function TalentStatsCards({ stats }: TalentStatsCardsProps) {
  const cards = [
    {
      label: CV_VAULT_COPY.stats.totalProfiles,
      value: stats.totalProfiles,
      sub: "Pelamar, pegawai, dan alumni",
      icon: Users,
      iconBg: "bg-[#102E50]/10 text-[#102E50]",
    },
    {
      label: CV_VAULT_COPY.stats.availableCandidates,
      value: stats.availableCandidates,
      sub: "Siap dihubungi untuk peluang baru",
      icon: UserCheck,
      iconBg: "bg-emerald-50 text-emerald-700",
    },
    {
      label: CV_VAULT_COPY.stats.totalDocuments,
      value: stats.totalDocuments,
      sub: "CV, paklaring, ijazah, sertifikat",
      icon: FileText,
      iconBg: "bg-amber-50 text-[#805600]",
    },
    {
      label: CV_VAULT_COPY.stats.completeProfiles,
      value: stats.completeProfiles,
      sub: CV_VAULT_COPY.stats.completeHint,
      icon: Award,
      iconBg: "bg-sky-50 text-sky-700",
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-start justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">
                {card.label}
              </p>
              <p className="text-xl sm:text-2xl font-bold text-[#102E50] mt-1 font-heading">
                {card.value.toLocaleString("id-ID")}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{card.sub}</p>
            </div>
            <div
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBg}`}
            >
              <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </div>
        );
      })}
    </div>
  );
}
