"use client";

import React, { useState, useTransition, useRef, useEffect } from "react";
import Link from "next/link";
import {
  Calendar,
  Plus,
  Download,
  FileSpreadsheet,
  Lock,
  Unlock,
  RefreshCw,
  ChevronDown,
  Layers,
} from "lucide-react";
import { PerformancePeriodSummary } from "@/server/queries/performance.queries";
import {
  updatePerformancePeriodStatusAction,
  exportPerformanceReportAction,
  exportPerformanceExcelAction,
} from "@/server/actions/performance.actions";
import { PerformancePeriodModal } from "./performance-period-modal";

interface PerformanceHeaderProps {
  periods: PerformancePeriodSummary[];
  activePeriod: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    status: string;
  } | null;
  onSelectPeriod: (periodId: string) => void;
  isManager?: boolean;
  managerDepartmentName?: string;
  activeTab?: "team" | "mine";
}

export function PerformanceHeader({
  periods,
  activePeriod,
  onSelectPeriod,
  isManager = false,
  managerDepartmentName,
  activeTab = "team",
}: PerformanceHeaderProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [isTogglingStatus, startTransition] = useTransition();

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
        setIsExportMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsExportMenuOpen(false);
      }
    }
    if (isExportMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isExportMenuOpen]);

  const isOpen = activePeriod?.status === "OPEN";

  const handleToggleStatus = () => {
    if (!activePeriod) return;
    const nextStatus = isOpen ? "CLOSED" : "OPEN";
    const confirmMsg = isOpen
      ? `Tutup pengisian evaluasi periode "${activePeriod.name}"? Pegawai tidak dapat mengubah sasaran kerja setelah ditutup.`
      : `Buka kembali periode "${activePeriod.name}" untuk pengisian review kinerja?`;

    if (!window.confirm(confirmMsg)) return;

    startTransition(async () => {
      const res = await updatePerformancePeriodStatusAction({
        id: activePeriod.id,
        status: nextStatus,
      });

      if (!res.success) {
        alert(res.error || "Gagal memperbarui status periode.");
      }
    });
  };

  const triggerBrowserDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExport = async (format: "xlsx" | "csv") => {
    if (!activePeriod || isExporting) return;
    setIsExportMenuOpen(false);
    try {
      setIsExporting(true);
      if (format === "xlsx") {
        const res = await exportPerformanceExcelAction(activePeriod.id);
        if (!res.success || !res.data) {
          alert(res.error || "Gagal mengunduh rekap kinerja Excel.");
          return;
        }
        const byteChars = atob(res.data.base64);
        const bytes = new Uint8Array(byteChars.length);
        for (let i = 0; i < byteChars.length; i++) {
          bytes[i] = byteChars.charCodeAt(i);
        }
        const blob = new Blob([bytes], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        triggerBrowserDownload(blob, res.data.filename);
      } else {
        const res = await exportPerformanceReportAction(activePeriod.id);
        if (!res.success || !res.data) {
          alert(res.error || "Gagal mengunduh rekap kinerja.");
          return;
        }
        const blob = new Blob([res.data.content], { type: "text/csv;charset=utf-8;" });
        triggerBrowserDownload(blob, res.data.filename);
      }
    } catch (err) {
      console.error("Gagal ekspor:", err);
      alert("Terjadi kesalahan saat mengekspor laporan kinerja.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4 pb-4 border-b border-slate-200">
      {/* Tab Navigation for Manager */}
      {isManager && (
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl w-fit border border-slate-200/80">
          <Link
            href={`/kinerja?tab=team${activePeriod ? `&periodId=${activePeriod.id}` : ""}`}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "team"
                ? "bg-white text-[#102E50] shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Kinerja Tim
          </Link>
          <Link
            href={`/kinerja?tab=mine${activePeriod ? `&periodId=${activePeriod.id}` : ""}`}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-all ${
              activeTab === "mine"
                ? "bg-white text-[#102E50] shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Kinerja Saya
          </Link>
        </div>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Left Title */}
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-xl font-bold text-slate-900 font-serif tracking-tight">
              {isManager ? "Kinerja Tim" : "Kinerja & Riset"}
            </h1>
            {isManager && managerDepartmentName && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#102E50]/10 text-[#102E50] border border-[#102E50]/20 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F2AF3E]"></span>
                {managerDepartmentName}
              </span>
            )}
            {activePeriod && (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tracking-wide ${
                  isOpen
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-slate-100 text-slate-600 border border-slate-200"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isOpen ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
                {isOpen ? "Siklus Aktif Berjalan" : "Siklus Ditutup / Terkunci"}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {isManager
              ? "Pantau sasaran riset kebijakan (OKR), evaluasi mandiri staf, dan penilaian kinerja anggota divisi Anda."
              : "Kelola formula sasaran riset kebijakan (*OKR/KPI*), evaluasi staf, dan rekap penilaian kinerja organisasi."}
          </p>
        </div>

        {/* Right Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Period Selector Dropdown */}
          {periods.length > 0 && (
            <div className="relative inline-block">
              <select
                aria-label="Pilih Periode Evaluasi"
                value={activePeriod?.id || ""}
                onChange={(e) => onSelectPeriod(e.target.value)}
                className="appearance-none inline-flex items-center gap-2 pl-3.5 pr-8 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl shadow-2xs transition-colors cursor-pointer outline-hidden focus:ring-1 focus:ring-[#102E50]"
              >
                {periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.status})
                  </option>
                ))}
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          )}

          {/* Toggle Period Status (HR / Admin Only) */}
          {!isManager && activePeriod && (
            <button
              type="button"
              onClick={handleToggleStatus}
              disabled={isTogglingStatus}
              title={isOpen ? "Tutup Pengisian Periode" : "Buka Kembali Periode"}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl shadow-2xs transition-colors disabled:opacity-50"
            >
              {isTogglingStatus ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-500" />
              ) : isOpen ? (
                <>
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                  <span className="hidden sm:inline">Tutup Periode</span>
                </>
              ) : (
                <>
                  <Unlock className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Buka Periode</span>
                </>
              )}
            </button>
          )}

          {/* Export Report Dropdown (Excel & CSV) */}
          {activePeriod && (
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                disabled={isExporting}
                aria-expanded={isExportMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl shadow-2xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isExporting ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-500" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-slate-600" />
                )}
                <span>Ekspor Rekap</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
                    isExportMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isExportMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 rounded-2xl bg-white border border-slate-200 shadow-xl p-1.5 z-40 animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Pilih Format Laporan
                    </span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleExport("xlsx")}
                    className="w-full text-left flex items-start gap-2.5 p-2 rounded-xl hover:bg-emerald-50/70 text-slate-700 hover:text-[#102E50] transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">Ekspor Excel (.xlsx)</div>
                      <div className="text-[11px] text-slate-500 leading-snug">
                        Rekap nilai berformat PSPK &amp; ringkasan predikat
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleExport("csv")}
                    className="w-full text-left flex items-start gap-2.5 p-2 rounded-xl hover:bg-slate-50 text-slate-700 hover:text-[#102E50] transition-colors cursor-pointer mt-0.5"
                  >
                    <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0 mt-0.5">
                      <Download className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">Ekspor CSV (.csv)</div>
                      <div className="text-[11px] text-slate-500 leading-snug">
                        Data terstruktur UTF-8 aman untuk spreadsheet
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Create New Period (HR / Admin Only) */}
          {!isManager && (
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#102E50] hover:bg-[#1a4473] text-white text-xs font-semibold rounded-xl shadow-xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-[#F2AF3E]" />
              <span>Buat Periode</span>
            </button>
          )}
        </div>
      </div>

      {/* Detail Rentang Tanggal Periode Aktif */}
      {activePeriod && (
        <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 bg-slate-50/80 px-3.5 py-2 rounded-xl border border-slate-200/60">
          <div className="flex items-center gap-1.5 font-medium text-slate-700">
            <Calendar className="w-3.5 h-3.5 text-slate-400" />
            <span>
              Rentang Evaluasi:{" "}
              <strong className="text-slate-900 font-semibold">{activePeriod.startDate}</strong> s.d.{" "}
              <strong className="text-slate-900 font-semibold">{activePeriod.endDate}</strong>
            </span>
          </div>
          <span className="text-slate-300 hidden sm:inline">•</span>
          <div className="flex items-center gap-1.5 text-slate-600">
            <Layers className="w-3.5 h-3.5 text-slate-400" />
            <span>Fokus: Riset Kebijakan, Advokasi Daerah & Tata Kelola PSPK</span>
          </div>
        </div>
      )}

      {/* Modal */}
      <PerformancePeriodModal isOpen={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
}
