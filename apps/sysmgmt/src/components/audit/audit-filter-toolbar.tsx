"use client";

import React, { useState, useRef, useEffect } from "react";
import { AuditFilterOptions } from "@/server/queries/audit.queries";
import {
  formatAuditActionLabel,
  formatAuditAppLabel,
  formatAuditEntityLabel,
} from "@/lib/audit-humanizer";
import {
  Search,
  RotateCcw,
  Download,
  FileSpreadsheet,
  ChevronDown,
} from "lucide-react";

interface AuditFilterToolbarProps {
  filterOptions: AuditFilterOptions;
  currentFilters: {
    q: string;
    app: string;
    action: string;
    entityType: string;
    startDate: string;
    endDate: string;
  };
  onApplyFilters: (newFilters: {
    q: string;
    app: string;
    action: string;
    entityType: string;
    startDate: string;
    endDate: string;
  }) => void;
  onResetFilters: () => void;
  isFiltered: boolean;
  canExport: boolean;
}

export function AuditFilterToolbar({
  filterOptions,
  currentFilters,
  onApplyFilters,
  onResetFilters,
  isFiltered,
  canExport,
}: AuditFilterToolbarProps) {
  const [searchInput, setSearchInput] = useState(currentFilters.q);
  const [app, setApp] = useState(currentFilters.app);
  const [action, setAction] = useState(currentFilters.action);
  const [entityType, setEntityType] = useState(currentFilters.entityType);
  const [startDate, setStartDate] = useState(currentFilters.startDate);
  const [endDate, setEndDate] = useState(currentFilters.endDate);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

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

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApplyFilters({
      q: searchInput,
      app,
      action,
      entityType,
      startDate,
      endDate,
    });
  };

  const handleSelectChange = (
    field: "app" | "action" | "entityType" | "startDate" | "endDate",
    value: string,
  ) => {
    const next = {
      q: searchInput,
      app: field === "app" ? value : app,
      action: field === "action" ? value : action,
      entityType: field === "entityType" ? value : entityType,
      startDate: field === "startDate" ? value : startDate,
      endDate: field === "endDate" ? value : endDate,
    };

    if (field === "app") setApp(value);
    if (field === "action") setAction(value);
    if (field === "entityType") setEntityType(value);
    if (field === "startDate") setStartDate(value);
    if (field === "endDate") setEndDate(value);

    onApplyFilters(next);
  };

  const handleExport = (format: "csv" | "xlsx") => {
    const params = new URLSearchParams();
    if (currentFilters.q) params.set("q", currentFilters.q);
    if (currentFilters.app && currentFilters.app !== "ALL") params.set("app", currentFilters.app);
    if (currentFilters.action && currentFilters.action !== "ALL") params.set("action", currentFilters.action);
    if (currentFilters.entityType && currentFilters.entityType !== "ALL")
      params.set("entityType", currentFilters.entityType);
    if (currentFilters.startDate) params.set("startDate", currentFilters.startDate);
    if (currentFilters.endDate) params.set("endDate", currentFilters.endDate);
    params.set("format", format);

    setIsExportMenuOpen(false);
    window.open(`/api/audit/export?${params.toString()}`, "_blank");
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
      {/* Baris 1: Search Bar & Tombol Aksi */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Form Cari */}
        <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Cari email aktor, IP, entitas, atau ID..."
            className="w-full pl-9 pr-20 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
          />
          <button
            type="submit"
            className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-[#102E50] text-white text-[11px] font-semibold rounded-lg hover:bg-[#1a4473] transition-colors"
          >
            Cari
          </button>
        </form>

        {/* Tombol Reset & Ekspor */}
        <div className="flex items-center gap-2 self-end md:self-auto shrink-0">
          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                setSearchInput("");
                setApp("ALL");
                setAction("ALL");
                setEntityType("ALL");
                setStartDate("");
                setEndDate("");
                onResetFilters();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100/80 border border-rose-200 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filter</span>
            </button>
          )}

          {canExport && (
            <div className="relative" ref={exportMenuRef}>
              <button
                type="button"
                onClick={() => setIsExportMenuOpen((prev) => !prev)}
                aria-expanded={isExportMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 border border-slate-200 transition-colors shadow-2xs cursor-pointer"
                title="Pilih format ekspor buku besar audit log"
              >
                <Download className="w-3.5 h-3.5 text-slate-600" />
                <span>Ekspor Log</span>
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
                      Pilih Format Ekspor
                    </span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleExport("xlsx")}
                    className="w-full text-left flex items-start gap-2.5 p-2 rounded-xl hover:bg-emerald-50/70 text-slate-700 hover:text-[#102E50] transition-colors cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-800">Ekspor Excel (.xlsx)</div>
                      <div className="text-[11px] text-slate-500 leading-snug">
                        Laporan berformat PSPK &amp; ringkasan aktivitas
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleExport("csv")}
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
        </div>
      </div>

      {/* Baris 2: Dropdown Filter Multi-Dimensi */}
      <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 text-xs">
        {/* Filter Portal */}
        <div>
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
            Portal Aplikasi
          </label>
          <select
            value={app}
            onChange={(e) => handleSelectChange("app", e.target.value)}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#102E50]"
          >
            <option value="ALL">Semua Portal</option>
            {filterOptions.apps.map((a) => (
              <option key={a} value={a}>
                {formatAuditAppLabel(a)}
              </option>
            ))}
          </select>
        </div>

        {/* Filter Aksi */}
        <div>
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
            Tipe Aksi
          </label>
          <select
            value={action}
            onChange={(e) => handleSelectChange("action", e.target.value)}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#102E50]"
          >
            <option value="ALL">Semua Aksi</option>
            {filterOptions.actions.map((act) => (
              <option key={act} value={act}>
                {formatAuditActionLabel(act)}
              </option>
            ))}
          </select>
        </div>

        {/* Filter Entitas */}
        <div>
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
            Bagian / Data
          </label>
          <select
            value={entityType}
            onChange={(e) => handleSelectChange("entityType", e.target.value)}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#102E50]"
          >
            <option value="ALL">Semua Data</option>
            {filterOptions.entityTypes.map((ent) => (
              <option key={ent} value={ent}>
                {formatAuditEntityLabel(ent)}
              </option>
            ))}
          </select>
        </div>

        {/* Filter Tanggal Mulai */}
        <div>
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
            Dari Tanggal
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => handleSelectChange("startDate", e.target.value)}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#102E50]"
          />
        </div>

        {/* Filter Tanggal Akhir */}
        <div>
          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
            Sampai Tanggal
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => handleSelectChange("endDate", e.target.value)}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 font-medium focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#102E50]"
          />
        </div>
      </div>
    </div>
  );
}
