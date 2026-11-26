"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Briefcase,
  LayoutDashboard,
  Users,
  Settings,
  Plus,
  CheckCircle2,
  AlertCircle,
  X,
  ArrowRight,
  Inbox,
} from "lucide-react";
import type {
  JobOpeningSummaryItem,
  RecruitmentSettingsData,
  RecruitmentSummaryData,
} from "@/server/queries/recruitment.queries";
import { RecruitmentSummary } from "./recruitment-summary";
import { JobList } from "./job-list";
import { RecruitmentSettings } from "./recruitment-settings";
import type { DepartmentOption } from "./job-editor-modal";
import { RECRUITMENT_COPY } from "./copy";

// Lazy-load modal & QR generator agar bundle awal halaman Rekrutmen tetap ramping
const JobEditorModal = dynamic(
  () => import("./job-editor-modal").then((m) => m.JobEditorModal),
  { ssr: false },
);
const JobQrModal = dynamic(
  () => import("./job-qr-modal").then((m) => m.JobQrModal),
  { ssr: false },
);

type TabKey = "summary" | "jobs" | "applicants" | "settings";

interface RecruitmentViewProps {
  initialSummary: RecruitmentSummaryData;
  initialJobs: JobOpeningSummaryItem[];
  initialSettings: RecruitmentSettingsData;
  departments: DepartmentOption[];
  baseOrigin: string;
  canManage: boolean;
  canPublish: boolean;
  canAccessTalentPool: boolean;
}

function formatDateId(dateInput: Date | string): string {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "-";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function RecruitmentView({
  initialSummary,
  initialJobs,
  initialSettings,
  departments,
  baseOrigin,
  canManage,
  canPublish,
  canAccessTalentPool,
}: RecruitmentViewProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("summary");
  const [editingJob, setEditingJob] = useState<JobOpeningSummaryItem | null>(null);
  const [isCreatingJob, setIsCreatingJob] = useState(false);
  const [qrJob, setQrJob] = useState<JobOpeningSummaryItem | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  const notify = (type: "success" | "error", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  };

  const renderedConsentPreview = initialSettings.consentText
    .replace(/\{masa simpan\}/gi, `${initialSettings.retentionYears} tahun`)
    .replace(/\{email kontak\}/gi, initialSettings.contactEmail);

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: "summary", label: RECRUITMENT_COPY.tabs.summary, icon: LayoutDashboard },
    { key: "jobs", label: RECRUITMENT_COPY.tabs.jobs, icon: Briefcase },
    { key: "applicants", label: RECRUITMENT_COPY.tabs.applicants, icon: Users },
    { key: "settings", label: RECRUITMENT_COPY.tabs.settings, icon: Settings },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#102E50] font-heading">
            {RECRUITMENT_COPY.pageTitle}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            {RECRUITMENT_COPY.pageSubtitle}
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setEditingJob(null);
              setIsCreatingJob(true);
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] shadow-xs cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{RECRUITMENT_COPY.jobs.createButton}</span>
          </button>
        )}
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-3 ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{toast.msg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-t-xl text-xs font-semibold whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? "border-[#102E50] text-[#102E50] bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
              {tab.key === "applicants" && initialSummary.stats.unreadApplicationsCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                  {initialSummary.stats.unreadApplicationsCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === "summary" && (
        <RecruitmentSummary
          summary={initialSummary}
          baseOrigin={baseOrigin}
          onSelectJobsTab={() => setActiveTab("jobs")}
          onSelectApplicantsTab={() => setActiveTab("applicants")}
        />
      )}

      {activeTab === "jobs" && (
        <JobList
          jobs={initialJobs}
          baseOrigin={baseOrigin}
          canManage={canManage}
          canPublish={canPublish}
          onCreateJob={() => {
            setEditingJob(null);
            setIsCreatingJob(true);
          }}
          onEditJob={(job) => {
            setIsCreatingJob(false);
            setEditingJob(job);
          }}
          onOpenQr={(job) => setQrJob(job)}
          onRefresh={() => router.refresh()}
          onNotify={notify}
        />
      )}

      {activeTab === "applicants" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[#102E50] font-heading">
                {RECRUITMENT_COPY.applicantsPreview.bannerTitle}
              </h3>
              <p className="text-xs text-slate-700 leading-relaxed max-w-2xl">
                {RECRUITMENT_COPY.applicantsPreview.bannerBody}
              </p>
            </div>
            {canAccessTalentPool && (
              <Link
                href="/cv-vault"
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] shrink-0"
              >
                <span>{RECRUITMENT_COPY.applicantsPreview.openVaultButton}</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <Inbox className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-bold text-[#102E50] font-heading">
                {RECRUITMENT_COPY.applicantsPreview.recentUnreadTitle}
              </h3>
            </div>
            {initialSummary.unreadApplications.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                {RECRUITMENT_COPY.applicantsPreview.emptyUnread}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {initialSummary.unreadApplications.map((app) => (
                  <li key={app.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {app.candidateName}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{app.jobTitle}</p>
                    </div>
                    <span className="text-xs text-slate-500 shrink-0">
                      {formatDateId(app.submittedAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {activeTab === "settings" && (
        <RecruitmentSettings
          initialSettings={initialSettings}
          canManage={canManage}
          onSaved={() => router.refresh()}
          onNotify={notify}
        />
      )}

      {/* Lazy-Loaded Modals */}
      {(isCreatingJob || editingJob) && (
        <JobEditorModal
          job={editingJob}
          departments={departments}
          consentText={renderedConsentPreview}
          baseOrigin={baseOrigin}
          onClose={() => {
            setIsCreatingJob(false);
            setEditingJob(null);
          }}
          onSaved={() => {
            setIsCreatingJob(false);
            setEditingJob(null);
            notify("success", "Data lowongan berhasil disimpan.");
            router.refresh();
          }}
        />
      )}

      {qrJob && (
        <JobQrModal
          title={qrJob.title}
          slug={qrJob.slug}
          baseOrigin={baseOrigin}
          onClose={() => setQrJob(null)}
        />
      )}
    </div>
  );
}
