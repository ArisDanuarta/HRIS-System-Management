"use client";

import React, { useState, useCallback } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  Briefcase,
  LayoutDashboard,
  Users,
  Settings,
  Plus,
  CheckCircle2,
  AlertCircle,
  X,
  FolderSearch,
} from "lucide-react";
import type {
  ApplicationsBoardData,
  InterviewerOption,
  JobOpeningSummaryItem,
  RecruitmentSettingsData,
  RecruitmentSummaryData,
} from "@/server/queries/recruitment.queries";
import { RecruitmentSummary } from "./recruitment-summary";
import { JobList } from "./job-list";
import { ApplicationsBoard } from "./applications-board";
import { RecruitmentSettings } from "./recruitment-settings";
import type { DepartmentOption } from "./job-editor-modal";
import { RECRUITMENT_COPY } from "./copy";
import { DEFAULT_RECRUITMENT_EMAIL_TEMPLATES } from "@/lib/recruitment-constants";

// Lazy-load modal & QR generator agar bundle awal halaman Rekrutmen tetap ramping
const JobEditorModal = dynamic(
  () => import("./job-editor-modal").then((m) => m.JobEditorModal),
  { ssr: false },
);
const JobQrModal = dynamic(
  () => import("./job-qr-modal").then((m) => m.JobQrModal),
  { ssr: false },
);
const ApplicationDrawer = dynamic(
  () => import("./application-drawer").then((m) => m.ApplicationDrawer),
  { ssr: false },
);

type TabKey = "summary" | "jobs" | "applicants" | "settings";

const TAB_TO_QUERY: Record<TabKey, string | null> = {
  summary: null,
  jobs: "lowongan",
  applicants: "pelamar",
  settings: "pengaturan",
};

interface RecruitmentViewProps {
  initialSummary: RecruitmentSummaryData;
  initialJobs: JobOpeningSummaryItem[];
  initialSettings: RecruitmentSettingsData | null;
  initialBoard: ApplicationsBoardData;
  interviewerOptions: InterviewerOption[];
  departments: DepartmentOption[];
  baseOrigin: string;
  canReadAll: boolean;
  canManage: boolean;
  canReviewAssigned: boolean;
  canPublish: boolean;
  canAccessTalentPool: boolean;
  canCreateEmployee: boolean;
  currentEmployeeId?: string | null;
  currentUserEmail?: string;
  currentUserName?: string;
  initialTab?: TabKey;
  initialApplicationId?: string | null;
}

export function RecruitmentView({
  initialSummary,
  initialJobs,
  initialSettings,
  initialBoard,
  interviewerOptions,
  departments,
  baseOrigin,
  canReadAll,
  canManage,
  canReviewAssigned,
  canPublish,
  canAccessTalentPool,
  canCreateEmployee,
  currentEmployeeId = null,
  currentUserEmail = "",
  currentUserName = "",
  initialTab = "summary",
  initialApplicationId = null,
}: RecruitmentViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab);
  const [editingJob, setEditingJob] = useState<JobOpeningSummaryItem | null>(null);
  const [isCreatingJob, setIsCreatingJob] = useState(false);
  const [qrJob, setQrJob] = useState<JobOpeningSummaryItem | null>(null);
  const [activeApplicationId, setActiveApplicationId] = useState<string | null>(
    initialApplicationId,
  );
  const [toast, setToast] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  const syncUrl = useCallback(
    (nextTab: TabKey, nextAppId: string | null) => {
      const sp = new URLSearchParams();
      const tabParam = TAB_TO_QUERY[nextTab];
      if (tabParam) sp.set("tab", tabParam);
      if (nextAppId) sp.set("applicationId", nextAppId);
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const selectTab = useCallback(
    (nextTab: TabKey) => {
      setActiveTab(nextTab);
      syncUrl(nextTab, activeApplicationId);
    },
    [activeApplicationId, syncUrl],
  );

  const openApplication = useCallback(
    (appId: string) => {
      setActiveApplicationId(appId);
      syncUrl(activeTab, appId);
    },
    [activeTab, syncUrl],
  );

  const closeApplication = useCallback(() => {
    setActiveApplicationId(null);
    syncUrl(activeTab, null);
  }, [activeTab, syncUrl]);

  const notify = useCallback((type: "success" | "error", msg: string) => {
    setToast({ type, msg });
    setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  }, []);

  const handleBoardRefresh = useCallback(() => {
    router.refresh();
  }, [router]);

  const renderedConsentPreview = (initialSettings?.consentText ?? "")
    .replace(/\{masa simpan\}/gi, `${initialSettings?.retentionYears ?? 2} tahun`)
    .replace(/\{email kontak\}/gi, initialSettings?.contactEmail ?? "");

  const tabs: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = canReadAll
    ? [
        { key: "summary", label: RECRUITMENT_COPY.tabs.summary, icon: LayoutDashboard },
        { key: "jobs", label: RECRUITMENT_COPY.tabs.jobs, icon: Briefcase },
        { key: "applicants", label: RECRUITMENT_COPY.tabs.applicants, icon: Users },
        { key: "settings", label: RECRUITMENT_COPY.tabs.settings, icon: Settings },
      ]
    : [{ key: "applicants", label: "Pelamar Ditugaskan", icon: Users }];

  return (
    <div className="flex flex-col gap-5 w-full min-w-0 max-w-[1400px] mx-auto pb-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#102E50] text-[#F2AF3E] flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#102E50] font-heading tracking-tight">
              {RECRUITMENT_COPY.pageTitle}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {RECRUITMENT_COPY.pageSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canAccessTalentPool && (
            <Link
              href="/cv-vault"
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#102E50] transition-colors"
            >
              <FolderSearch className="w-4 h-4" aria-hidden="true" />
              <span>Buka Arsip CV</span>
            </Link>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setEditingJob(null);
                setIsCreatingJob(true);
              }}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] shadow-xs cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>{RECRUITMENT_COPY.jobs.createButton}</span>
            </button>
          )}
        </div>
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
              onClick={() => selectTab(tab.key)}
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
      {canReadAll && activeTab === "summary" && (
        <RecruitmentSummary
          summary={initialSummary}
          baseOrigin={baseOrigin}
          onSelectJobsTab={() => selectTab("jobs")}
          onSelectApplicantsTab={() => selectTab("applicants")}
          onSelectApplication={openApplication}
        />
      )}

      {canReadAll && activeTab === "jobs" && (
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

      {(activeTab === "applicants" || !canReadAll) && (
        <ApplicationsBoard
          initialBoard={initialBoard}
          canReadAll={canReadAll}
          canManage={canManage}
          canReviewAssigned={canReviewAssigned}
          interviewerOptions={interviewerOptions}
          onSelectApplication={openApplication}
          onBoardMutated={handleBoardRefresh}
          onNotify={notify}
        />
      )}

      {canReadAll && activeTab === "settings" && initialSettings && (
        <RecruitmentSettings
          initialSettings={initialSettings}
          canManage={canManage}
          onSaved={() => router.refresh()}
          onNotify={notify}
        />
      )}

      {/* Lazy-Loaded Modals */}
      {activeApplicationId && (
        <ApplicationDrawer
          applicationId={activeApplicationId}
          canManage={canManage}
          canReviewAssigned={canReviewAssigned}
          canCreateEmployee={canCreateEmployee}
          canAccessTalentPool={canAccessTalentPool}
          emailTemplates={initialSettings?.emailTemplates ?? DEFAULT_RECRUITMENT_EMAIL_TEMPLATES}
          contactEmail={initialSettings?.contactEmail ?? ""}
          currentEmployeeId={currentEmployeeId}
          currentUserEmail={currentUserEmail}
          currentUserName={currentUserName}
          interviewerOptions={interviewerOptions}
          onClose={closeApplication}
          onUpdated={handleBoardRefresh}
          onMarkedRead={handleBoardRefresh}
          onNotify={notify}
        />
      )}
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
          departmentName={qrJob.departmentName}
          employmentType={qrJob.employmentType}
          location={qrJob.location}
          closesAt={qrJob.closesAt}
          onClose={() => setQrJob(null)}
        />
      )}
    </div>
  );
}
