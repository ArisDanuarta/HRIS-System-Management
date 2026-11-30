"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Search, AlertCircle, Eye, Users, Clock } from "lucide-react";
import type { TimesheetSubmissionItem } from "@/server/queries/timesheet.queries";
import {
  MONTH_NAMES_ID,
  TIMESHEET_STATUS_META,
  SOURCE_META,
  formatMinutesToHoursText,
  formatDateTimeId,
} from "../submission-status";

export interface MissingTimesheetEmployee {
  employeeId: string;
  employeeName: string;
  employeeNo: string;
  departmentName: string;
}

interface OrgMonitoringTableProps {
  items: TimesheetSubmissionItem[];
  missingEmployees: MissingTimesheetEmployee[];
  currentPeriodLabel: string;
}

export function OrgMonitoringTable({
  items,
  missingEmployees,
  currentPeriodLabel,
}: OrgMonitoringTableProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [departmentFilter, setDepartmentFilter] = useState("ALL");
  const [periodFilter, setPeriodFilter] = useState("ALL");

  const departments = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => set.add(i.employeeDepartment));
    missingEmployees.forEach((m) => set.add(m.departmentName));
    return Array.from(set).sort();
  }, [items, missingEmployees]);

  const periodOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of items) {
      const key = `${item.periodYear}-${String(item.periodMonth).padStart(2, "0")}`;
      map.set(key, `${MONTH_NAMES_ID[(item.periodMonth || 1) - 1]} ${item.periodYear}`);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (departmentFilter !== "ALL" && item.employeeDepartment !== departmentFilter) return false;
      if (periodFilter !== "ALL") {
        const key = `${item.periodYear}-${String(item.periodMonth).padStart(2, "0")}`;
        if (key !== periodFilter) return false;
      }
      if (q) {
        return (
          item.employeeName.toLowerCase().includes(q) ||
          item.employeeNo.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, search, statusFilter, departmentFilter, periodFilter]);

  return (
    <div className="space-y-5">
      {/* Missing Timesheets Alert Section */}
      <div className="bg-white rounded-2xl border border-amber-200 shadow-xs p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Pegawai Per Jam Belum Mengajukan ({currentPeriodLabel})
            </h3>
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
            {missingEmployees.length} pegawai
          </span>
        </div>

        {missingEmployees.length === 0 ? (
          <p className="text-xs text-emerald-700 font-medium">
            Seluruh pegawai kontrak per jam aktif sudah memiliki pengajuan pada periode berjalan.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {missingEmployees.map((emp) => (
              <div
                key={emp.employeeId}
                className="px-3 py-1.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs"
              >
                <span className="font-bold text-slate-900">{emp.employeeName}</span>{" "}
                <span className="text-slate-500">
                  ({emp.employeeNo} · {emp.departmentName})
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, NIP, atau judul..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
            />
          </div>

          <select
            aria-label="Filter Periode"
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
          >
            <option value="ALL">Semua Periode</option>
            {periodOptions.map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Divisi"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
          >
            <option value="ALL">Semua Divisi</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50]"
          >
            <option value="ALL">Semua Status</option>
            <option value="PENDING">Menunggu</option>
            <option value="IN_REVIEW">Sedang Ditinjau</option>
            <option value="REVISION_REQUESTED">Perlu Revisi</option>
            <option value="APPROVED">Disetujui</option>
            <option value="REJECTED">Ditolak</option>
            <option value="WITHDRAWN">Ditarik Kembali</option>
          </select>
        </div>

        {/* Results */}
        {filteredItems.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              Tidak ada data timesheet sesuai filter
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredItems.map((item) => {
              const statusMeta = TIMESHEET_STATUS_META[item.status];
              const sourceMeta = SOURCE_META[item.source];
              const pendingBlockers = item.reviewers.filter((r) => r.status !== "APPROVED");

              return (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {item.employeeName}
                      </span>
                      <span className="text-xs text-slate-500">
                        {item.employeeNo} · {item.employeeDepartment}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${sourceMeta.badgeClass}`}
                      >
                        {sourceMeta.label}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="font-medium text-slate-800">{item.title}</span>
                      <span>
                        Periode: {MONTH_NAMES_ID[(item.periodMonth || 1) - 1]} {item.periodYear}
                      </span>
                      <span className="inline-flex items-center gap-1 font-bold text-[#102E50]">
                        <Clock className="w-3.5 h-3.5 text-[#F2AF3E]" />
                        {formatMinutesToHoursText(item.totalMinutes, item.totalHours)} (
                        {item.totalHours} jam)
                      </span>
                      <span>Dikirim: {formatDateTimeId(item.submittedAt)}</span>
                    </div>

                    {/* Blocker penilai */}
                    {item.status !== "APPROVED" &&
                      item.status !== "WITHDRAWN" &&
                      pendingBlockers.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                          <span className="text-slate-500 font-semibold">
                            Menunggu persetujuan dari:
                          </span>
                          {pendingBlockers.map((r) => (
                            <span
                              key={r.id}
                              className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900 font-medium"
                            >
                              {r.reviewerName} (
                              {r.status === "REVISION_REQUESTED"
                                ? "Meminta Revisi"
                                : r.status === "REJECTED"
                                  ? "Ditolak"
                                  : r.status === "IN_REVIEW"
                                    ? "Sedang Ditinjau"
                                    : "Belum Ditinjau"}
                              )
                            </span>
                          ))}
                        </div>
                      )}
                  </div>

                  <Link
                    href={`/timesheet/persetujuan/${item.id}`}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-[#102E50] inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Buka Detail</span>
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
