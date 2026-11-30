"use client";

import React, { useState } from "react";
import { Clock, CheckCircle2, AlertTriangle, Users, Building2 } from "lucide-react";
import type { TimesheetSubmissionItem } from "@/server/queries/timesheet.queries";
import { TimesheetApprovalTable } from "./timesheet-approval-table";
import { OrgMonitoringTable, type MissingTimesheetEmployee } from "./org-monitoring-table";

interface TimesheetApprovalStats {
  totalAssigned: number;
  needsReviewCount: number;
  approvedCount: number;
  rejectedCount: number;
  totalHoursApproved: number;
  totalHoursPending: number;
}

interface TimesheetApprovalViewProps {
  items: TimesheetSubmissionItem[];
  stats: TimesheetApprovalStats;
  currentEmployeeId: string;
  canReview?: boolean;
  canReadAll?: boolean;
  orgItems?: TimesheetSubmissionItem[];
  missingEmployees?: MissingTimesheetEmployee[];
  currentPeriodLabel?: string;
}

export function TimesheetApprovalView({
  items,
  stats,
  currentEmployeeId,
  canReview = true,
  canReadAll = false,
  orgItems = [],
  missingEmployees = [],
  currentPeriodLabel = "",
}: TimesheetApprovalViewProps) {
  const [activeTab, setActiveTab] = useState<"review" | "monitoring">(
    canReview ? "review" : "monitoring",
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="bg-[#102e50] text-[#ffddb0] text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider">
              Tim & Approval
            </span>
            <span className="text-slate-400 text-xs">•</span>
            <span className="text-slate-500 text-xs font-medium">Verifikasi Jam Kerja</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-900 font-serif">Persetujuan Timesheet</h1>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            Tinjau catatan kerja harian atau arsip spreadsheet pegawai dan berikan persetujuan
            sebelum periode penggajian diproses oleh HR.
          </p>
        </div>

        {canReadAll && (
          <div
            role="tablist"
            aria-label="Mode Persetujuan Timesheet"
            className="inline-grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl shrink-0"
          >
            {canReview && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "review"}
                onClick={() => setActiveTab("review")}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === "review"
                    ? "bg-[#102E50] text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Users className="w-3.5 h-3.5 text-[#F2AF3E]" />
                <span>Daftar Tugas Saya</span>
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "monitoring"}
              onClick={() => setActiveTab("monitoring")}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === "monitoring"
                  ? "bg-[#102E50] text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Building2 className="w-3.5 h-3.5 text-[#F2AF3E]" />
              <span>Monitoring Organisasi</span>
            </button>
          </div>
        )}
      </div>

      {activeTab === "review" && (
        <>
          {/* Stats Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 1. Menunggu Persetujuan */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-slate-300 transition-all">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold text-amber-800">Menunggu Persetujuan</span>
                <div className="w-8 h-8 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600 border border-amber-100">
                  <Clock className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900">{stats.needsReviewCount}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {stats.totalHoursPending} jam kerja menunggu keputusan
              </div>
            </div>

            {/* 2. Telah Disetujui */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-slate-300 transition-all">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold text-emerald-800">Telah Anda Setujui</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-600 border border-emerald-100">
                  <CheckCircle2 className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-emerald-700">{stats.approvedCount}</div>
              <div className="text-[11px] text-slate-500 mt-1">
                {stats.totalHoursApproved} jam kerja disetujui
              </div>
            </div>

            {/* 3. Ditolak / Revisi */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-slate-300 transition-all">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold text-rose-800">Ditolak / Revisi</span>
                <div className="w-8 h-8 rounded-xl bg-rose-50 flex items-center justify-center text-rose-600 border border-rose-100">
                  <AlertTriangle className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900">{stats.rejectedCount}</div>
              <div className="text-[11px] text-slate-500 mt-1">Perlu perbaikan dari pegawai</div>
            </div>

            {/* 4. Total Penugasan */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:border-slate-300 transition-all">
              <div className="flex items-center justify-between text-slate-500 mb-2">
                <span className="text-xs font-semibold text-slate-700">Total Penugasan</span>
                <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 border border-slate-200">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <div className="text-2xl font-bold text-slate-900">{stats.totalAssigned}</div>
              <div className="text-[11px] text-slate-500 mt-1">Total pengajuan untuk Anda</div>
            </div>
          </div>

          <TimesheetApprovalTable items={items} currentEmployeeId={currentEmployeeId} />
        </>
      )}

      {activeTab === "monitoring" && canReadAll && (
        <OrgMonitoringTable
          items={orgItems}
          missingEmployees={missingEmployees}
          currentPeriodLabel={currentPeriodLabel}
        />
      )}
    </div>
  );
}
