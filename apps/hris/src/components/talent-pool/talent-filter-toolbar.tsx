"use client";

import React from "react";
import { Search, RotateCcw, SlidersHorizontal } from "lucide-react";
import { TalentPoolFilterInput } from "@/server/schemas/talent-pool.schema";
import { TalentFilterOptions } from "@/server/queries/talent-pool.queries";
import { CV_VAULT_COPY } from "./copy";

interface TalentFilterToolbarProps {
  filters: TalentPoolFilterInput;
  searchInput: string;
  filterOptions: TalentFilterOptions;
  onSearchChange: (val: string) => void;
  onFilterChange: (patch: Partial<TalentPoolFilterInput>) => void;
  onReset: () => void;
  isLoading?: boolean;
}

export function TalentFilterToolbar({
  filters,
  searchInput,
  filterOptions,
  onSearchChange,
  onFilterChange,
  onReset,
  isLoading = false,
}: TalentFilterToolbarProps) {
  const hasActiveFilter =
    searchInput.trim() !== "" ||
    filters.source !== "ALL" ||
    filters.education !== "ALL" ||
    filters.experienceBucket !== "ALL" ||
    filters.skills.length > 0 ||
    filters.docCategories.length > 0 ||
    filters.status !== "ALL" ||
    filters.contactStatus !== "ALL" ||
    filters.retentionFilter !== "ALL" ||
    filters.lastApplicationResult !== "ALL" ||
    filters.appliedEver !== "ALL";

  const sourceTabs: Array<{ key: TalentPoolFilterInput["source"]; label: string }> = [
    { key: "ALL", label: CV_VAULT_COPY.filters.sources.ALL },
    { key: "CANDIDATE", label: CV_VAULT_COPY.filters.sources.CANDIDATE },
    { key: "EMPLOYEE", label: CV_VAULT_COPY.filters.sources.EMPLOYEE },
    { key: "ALUMNI", label: CV_VAULT_COPY.filters.sources.ALUMNI },
  ];

  const toggleDocCategory = (cat: string) => {
    const exists = filters.docCategories.includes(cat);
    const next = exists
      ? filters.docCategories.filter((c) => c !== cat)
      : [...filters.docCategories, cat];
    onFilterChange({ docCategories: next, page: 1 });
  };

  const toggleSkill = (skill: string) => {
    const exists = filters.skills.includes(skill);
    const next = exists ? filters.skills.filter((s) => s !== skill) : [...filters.skills, skill];
    onFilterChange({ skills: next, page: 1 });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-4">
      {/* Baris 1: Search Bar & Source Tabs */}
      <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={CV_VAULT_COPY.filters.searchPlaceholder}
            aria-label={CV_VAULT_COPY.filters.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#102E50] focus:ring-2 focus:ring-[#102E50]/10 outline-none text-base sm:text-sm text-slate-900 placeholder:text-slate-400 transition-all"
          />
        </div>

        {/* Segmented Source Filter */}
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto scrollbar-none shrink-0">
          {sourceTabs.map((tab) => {
            const active = filters.source === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onFilterChange({ source: tab.key, status: "ALL", page: 1 })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer min-h-[36px] ${
                  active
                    ? "bg-[#102E50] text-white shadow-xs"
                    : "text-slate-600 hover:text-[#102E50] hover:bg-white/60"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Baris 2: Filter Multi-Kriteria */}
      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 mr-1">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Filter:</span>
        </div>

        {/* Pendidikan Minimal */}
        <select
          aria-label={CV_VAULT_COPY.filters.education}
          value={filters.education}
          onChange={(e) =>
            onFilterChange({
              education: e.target.value as TalentPoolFilterInput["education"],
              page: 1,
            })
          }
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-xs font-medium text-slate-700 focus:border-[#102E50] outline-none cursor-pointer"
        >
          <option value="ALL">Pendidikan: Semua</option>
          <option value="D3">Minimal D3</option>
          <option value="D4">Minimal D4</option>
          <option value="S1">Minimal S1</option>
          <option value="S2">Minimal S2</option>
          <option value="S3">Minimal S3</option>
        </select>

        {/* Pengalaman */}
        <select
          aria-label={CV_VAULT_COPY.filters.experience}
          value={filters.experienceBucket}
          onChange={(e) =>
            onFilterChange({
              experienceBucket: e.target.value as TalentPoolFilterInput["experienceBucket"],
              page: 1,
            })
          }
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-xs font-medium text-slate-700 focus:border-[#102E50] outline-none cursor-pointer"
        >
          <option value="ALL">Pengalaman: Semua</option>
          <option value="LT1">&lt; 1 tahun</option>
          <option value="1_3">1 – 3 tahun</option>
          <option value="3_5">3 – 5 tahun</option>
          <option value="GT5">&gt; 5 tahun</option>
        </select>

        {/* Status Ketersediaan */}
        <select
          aria-label={CV_VAULT_COPY.filters.status}
          value={filters.status}
          onChange={(e) => onFilterChange({ status: e.target.value, page: 1 })}
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-xs font-medium text-slate-700 focus:border-[#102E50] outline-none cursor-pointer"
        >
          <option value="ALL">Status: Semua Aktif</option>
          <option value="AVAILABLE">Tersedia</option>
          <option value="SHORTLISTED">Masuk Shortlist</option>
          <option value="HIRED">Sudah Bergabung</option>
          <option value="NOT_AVAILABLE">Tidak Tersedia</option>
          <option value="ARCHIVED">Diarsipkan</option>
          <option value="ACTIVE">Pegawai Aktif</option>
          <option value="RESIGNED">Alumni (Resign)</option>
        </select>

        {/* Status Dihubungi */}
        <select
          aria-label={CV_VAULT_COPY.filters.contactStatus}
          value={filters.contactStatus}
          onChange={(e) =>
            onFilterChange({
              contactStatus: e.target.value as TalentPoolFilterInput["contactStatus"],
              page: 1,
            })
          }
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-xs font-medium text-slate-700 focus:border-[#102E50] outline-none cursor-pointer"
        >
          <option value="ALL">Dihubungi: Semua</option>
          <option value="NEVER">Belum pernah</option>
          <option value="CONTACTED">Sudah dihubungi</option>
          <option value="DO_NOT_CONTACT">Tidak untuk dihubungi</option>
        </select>

        {/* Masa Simpan */}
        <select
          aria-label={CV_VAULT_COPY.filters.retention}
          value={filters.retentionFilter}
          onChange={(e) =>
            onFilterChange({
              retentionFilter: e.target.value as TalentPoolFilterInput["retentionFilter"],
              page: 1,
            })
          }
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-xs font-medium text-slate-700 focus:border-[#102E50] outline-none cursor-pointer"
        >
          <option value="ALL">Masa simpan: Semua</option>
          <option value="EXPIRING_30D">Mendekati kedaluwarsa (30 hari)</option>
          <option value="EXPIRED">Sudah lewat masa simpan</option>
        </select>

        {/* Hasil Lamaran Terakhir */}
        <select
          aria-label="Hasil lamaran terakhir"
          value={filters.lastApplicationResult}
          onChange={(e) =>
            onFilterChange({
              lastApplicationResult: e.target.value as TalentPoolFilterInput["lastApplicationResult"],
              page: 1,
            })
          }
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-xs font-medium text-slate-700 focus:border-[#102E50] outline-none cursor-pointer"
        >
          <option value="ALL">Hasil lamaran: Semua</option>
          <option value="APPLIED">Baru Masuk</option>
          <option value="SCREENING">Diseleksi</option>
          <option value="INTERVIEW">Wawancara</option>
          <option value="OFFER">Penawaran</option>
          <option value="HIRED">Diterima</option>
          <option value="REJECTED">Tidak Lanjut</option>
        </select>

        {/* Pernah Melamar */}
        <select
          aria-label="Pernah melamar"
          value={filters.appliedEver}
          onChange={(e) =>
            onFilterChange({
              appliedEver: e.target.value as TalentPoolFilterInput["appliedEver"],
              page: 1,
            })
          }
          className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-xs font-medium text-slate-700 focus:border-[#102E50] outline-none cursor-pointer"
        >
          <option value="ALL">Riwayat lamar: Semua</option>
          <option value="YES">Pernah melamar via form</option>
          <option value="NO">Belum pernah melamar</option>
        </select>

        {/* Berkas Wajib Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { key: "CV", label: "Ada CV" },
            { key: "EXPERIENCE_LETTER", label: "Ada Paklaring" },
            { key: "DIPLOMA", label: "Ada Ijazah" },
            { key: "CERTIFICATE", label: "Ada Sertifikat" },
          ].map((docOpt) => {
            const active = filters.docCategories.includes(docOpt.key);
            return (
              <button
                key={docOpt.key}
                type="button"
                onClick={() => toggleDocCategory(docOpt.key)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  active
                    ? "bg-[#F2AF3E]/20 border-[#F2AF3E] text-[#805600]"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {docOpt.label}
              </button>
            );
          })}
        </div>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={onReset}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#A8281C] bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer ml-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{CV_VAULT_COPY.actions.resetFilter}</span>
          </button>
        )}
      </div>

      {/* Baris 3 (jika ada tag keahlian tersedia): Chip Filter Keahlian */}
      {filterOptions.skills.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-100">
          <span className="text-[11px] font-semibold text-slate-400 mr-1">Keahlian:</span>
          {filterOptions.skills.slice(0, 14).map((skill) => {
            const active = filters.skills.includes(skill);
            return (
              <button
                key={skill}
                type="button"
                onClick={() => toggleSkill(skill)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? "bg-[#102E50] text-white border-[#102E50]"
                    : "bg-white text-slate-600 border-slate-200 hover:border-[#102E50]/40"
                }`}
              >
                {skill}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
