"use client";

import React from "react";
import {
  Briefcase,
  Inbox,
  Clock,
  UserCheck,
  CalendarClock,
  Copy,
  Check,
  ChevronRight,
} from "lucide-react";
import type { RecruitmentSummaryData } from "@/server/queries/recruitment.queries";
import { RECRUITMENT_COPY } from "./copy";

interface RecruitmentSummaryProps {
  summary: RecruitmentSummaryData;
  baseOrigin: string;
  onSelectJobsTab: () => void;
  onSelectApplicantsTab: () => void;
  onSelectApplication?: (applicationId: string) => void;
}

function formatDateId(dateInput: Date | string): string {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function RecruitmentSummary({
  summary,
  baseOrigin,
  onSelectJobsTab,
  onSelectApplicantsTab,
  onSelectApplication,
}: RecruitmentSummaryProps) {
  const [copiedSlug, setCopiedSlug] = React.useState<string | null>(null);

  const handleCopy = async (slug: string) => {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : baseOrigin;
    const url = `${origin.replace(/\/+$/, "")}/lamar/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(slug);
      setTimeout(() => setCopiedSlug((curr) => (curr === slug ? null : curr)), 2000);
    } catch {
      // Ignore clipboard failures on non-HTTPS context
    }
  };

  const maxJobCount = Math.max(1, ...summary.applicationsByJob.map((j) => j.count));
  const maxSourceCount = Math.max(1, ...summary.applicationsBySource.map((s) => s.count));

  const kpis = [
    {
      label: RECRUITMENT_COPY.stats.openJobs,
      value: summary.stats.openJobsCount,
      icon: Briefcase,
      tone: "bg-blue-50 text-[#102E50] border-blue-100",
    },
    {
      label: RECRUITMENT_COPY.stats.unreadApps,
      value: summary.stats.unreadApplicationsCount,
      icon: Inbox,
      tone: "bg-amber-50 text-amber-800 border-amber-200",
    },
    {
      label: RECRUITMENT_COPY.stats.inProcess,
      value: summary.stats.inProcessCount,
      icon: Clock,
      tone: "bg-indigo-50 text-indigo-800 border-indigo-100",
    },
    {
      label: RECRUITMENT_COPY.stats.hiredThisMonth,
      value: summary.stats.hiredThisMonthCount,
      icon: UserCheck,
      tone: "bg-emerald-50 text-emerald-800 border-emerald-100",
    },
  ];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 truncate">{item.label}</p>
                <p className="text-2xl sm:text-3xl font-bold text-[#102E50] mt-1 font-heading">
                  {item.value}
                </p>
              </div>
              <div
                className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 ${item.tone}`}
              >
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Actionable Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Lowongan Segera Ditutup */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-[#A8281C]" />
              <h3 className="text-sm font-bold text-[#102E50] font-heading">
                {RECRUITMENT_COPY.summary.closingSoonTitle}
              </h3>
            </div>
            <button
              type="button"
              onClick={onSelectJobsTab}
              className="text-xs font-semibold text-[#102E50] hover:underline cursor-pointer"
            >
              Semua Lowongan
            </button>
          </div>
          {summary.closingSoonJobs.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {RECRUITMENT_COPY.summary.closingSoonEmpty}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {summary.closingSoonJobs.map((job) => (
                <li
                  key={job.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{job.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Tutup {formatDateId(job.closesAt)} • {job.applicationCount} pelamar
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(job.slug)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 shrink-0 min-h-[36px] cursor-pointer"
                  >
                    {copiedSlug === job.slug ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Lamaran Belum Dibaca */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Inbox className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-bold text-[#102E50] font-heading">
                {RECRUITMENT_COPY.summary.unreadTitle}
              </h3>
            </div>
            <button
              type="button"
              onClick={onSelectApplicantsTab}
              className="text-xs font-semibold text-[#102E50] hover:underline cursor-pointer"
            >
              Lihat Pelamar
            </button>
          </div>
          {summary.unreadApplications.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {RECRUITMENT_COPY.summary.unreadEmpty}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {summary.unreadApplications.map((app) => (
                <li key={app.id}>
                  <button
                    type="button"
                    onClick={() =>
                      onSelectApplication ? onSelectApplication(app.id) : onSelectApplicantsTab()
                    }
                    className="w-full py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors group"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 group-hover:text-[#102E50] group-hover:underline truncate">
                        {app.candidateName}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{app.jobTitle}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
                        {formatDateId(app.submittedAt)}
                      </span>
                      <ChevronRight
                        className="w-4 h-4 text-slate-400 group-hover:text-[#102E50]"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Simple Bar Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-[#102E50] font-heading mb-4">
            {RECRUITMENT_COPY.summary.byJobTitle}
          </h3>
          {summary.applicationsByJob.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {RECRUITMENT_COPY.summary.noChartData}
            </p>
          ) : (
            <div className="space-y-3">
              {summary.applicationsByJob.map((row) => (
                <div key={row.jobId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-700 truncate">{row.title}</span>
                    <span className="font-bold text-[#102E50] shrink-0">{row.count}</span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#102E50] rounded-full transition-all"
                      style={{ width: `${Math.max(4, Math.round((row.count / maxJobCount) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
          <h3 className="text-sm font-bold text-[#102E50] font-heading mb-4">
            {RECRUITMENT_COPY.summary.bySourceTitle}
          </h3>
          {summary.applicationsBySource.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              {RECRUITMENT_COPY.summary.noChartData}
            </p>
          ) : (
            <div className="space-y-3">
              {summary.applicationsBySource.map((row) => (
                <div key={row.source} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-700 truncate">{row.source}</span>
                    <span className="font-bold text-[#102E50] shrink-0">{row.count}</span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#F2AF3E] rounded-full transition-all"
                      style={{
                        width: `${Math.max(4, Math.round((row.count / maxSourceCount) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
