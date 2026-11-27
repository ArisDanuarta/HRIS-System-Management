"use client";

import React, { useState } from "react";
import {
  Search,
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  X,
  FileCheck2,
  ArrowUpDown,
} from "lucide-react";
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

const DOC_FILTER_OPTIONS = [
  { key: "EXPERIENCE_LETTER", label: "Ada Paklaring" },
  { key: "DIPLOMA", label: "Ada Ijazah" },
  { key: "CERTIFICATE", label: "Ada Sertifikat" },
] as const;

export function TalentFilterToolbar({
  filters,
  searchInput,
  filterOptions,
  onSearchChange,
  onFilterChange,
  onReset,
  isLoading = false,
}: TalentFilterToolbarProps) {
  const nonCvDocFilters = filters.docCategories.filter((c) => c !== "CV");
  const onlyWithCv = filters.docCategories.includes("CV");

  const advancedCount =
    (filters.contactStatus !== "ALL" ? 1 : 0) +
    (filters.retentionFilter !== "ALL" ? 1 : 0) +
    (filters.lastApplicationResult !== "ALL" ? 1 : 0) +
    (filters.appliedEver !== "ALL" ? 1 : 0) +
    nonCvDocFilters.length +
    filters.skills.length +
    (filters.domains.length > 1 ? filters.domains.length - 1 : 0);

  const [showAdvanced, setShowAdvanced] = useState(advancedCount > 0);

  const hasActiveFilter =
    searchInput.trim() !== "" ||
    filters.source !== "ALL" ||
    filters.education !== "ALL" ||
    filters.experienceBucket !== "ALL" ||
    filters.status !== "ALL" ||
    filters.domains.length > 0 ||
    onlyWithCv ||
    filters.sortBy !== "RECENT" ||
    advancedCount > 0;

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

  const toggleDomain = (domain: string) => {
    const exists = filters.domains.includes(domain);
    const next = exists
      ? filters.domains.filter((d) => d !== domain)
      : [...filters.domains, domain];
    onFilterChange({ domains: next, page: 1 });
  };

  const activeAdvancedChips: Array<{ id: string; label: string; onClear: () => void }> = [
    ...(filters.contactStatus !== "ALL"
      ? [
          {
            id: "contact",
            label: `Dihubungi: ${
              filters.contactStatus === "NEVER"
                ? "Belum pernah"
                : filters.contactStatus === "CONTACTED"
                  ? "Sudah dihubungi"
                  : "Jangan dihubungi"
            }`,
            onClear: () => onFilterChange({ contactStatus: "ALL", page: 1 }),
          },
        ]
      : []),
    ...(filters.retentionFilter !== "ALL"
      ? [
          {
            id: "retention",
            label:
              filters.retentionFilter === "EXPIRING_30D"
                ? "Masa simpan: <= 30 hari"
                : "Masa simpan: Kedaluwarsa",
            onClear: () => onFilterChange({ retentionFilter: "ALL", page: 1 }),
          },
        ]
      : []),
    ...(filters.lastApplicationResult !== "ALL"
      ? [
          {
            id: "appResult",
            label: `Hasil lamaran: ${filters.lastApplicationResult}`,
            onClear: () => onFilterChange({ lastApplicationResult: "ALL", page: 1 }),
          },
        ]
      : []),
    ...(filters.appliedEver !== "ALL"
      ? [
          {
            id: "applied",
            label:
              filters.appliedEver === "YES" ? "Pernah melamar via form" : "Belum pernah melamar",
            onClear: () => onFilterChange({ appliedEver: "ALL", page: 1 }),
          },
        ]
      : []),
    ...nonCvDocFilters.map((cat) => ({
      id: `doc-${cat}`,
      label: DOC_FILTER_OPTIONS.find((d) => d.key === cat)?.label || cat,
      onClear: () => toggleDocCategory(cat),
    })),
    ...filters.domains.map((domain) => ({
      id: `domain-${domain}`,
      label: `Bidang: ${domain}`,
      onClear: () => toggleDomain(domain),
    })),
    ...filters.skills.map((skill) => ({
      id: `skill-${skill}`,
      label: `Keahlian: ${skill}`,
      onClear: () => toggleSkill(skill),
    })),
  ];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-3.5">
      {/* Baris 1: Search Bar Fokus Karir, Urutan, & Source Tabs */}
      <div className="flex flex-col xl:flex-row gap-3 xl:items-center justify-between">
        <div className="relative flex-1 min-w-0">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={CV_VAULT_COPY.filters.searchPlaceholder}
            aria-label={CV_VAULT_COPY.filters.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-[#102E50] focus:ring-2 focus:ring-[#102E50]/10 outline-none text-base sm:text-sm text-slate-900 placeholder:text-slate-400 transition-all"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Urutkan */}
          <div className="relative inline-flex items-center">
            <ArrowUpDown
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none"
              aria-hidden="true"
            />
            <select
              aria-label={CV_VAULT_COPY.filters.sortBy}
              value={filters.sortBy}
              onChange={(e) =>
                onFilterChange({
                  sortBy: e.target.value as TalentPoolFilterInput["sortBy"],
                  page: 1,
                })
              }
              className="pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-xs font-semibold text-slate-700 focus:border-[#102E50] outline-none cursor-pointer"
            >
              <option value="RECENT">{CV_VAULT_COPY.filters.sortOptions.RECENT}</option>
              <option value="EXPERIENCE_DESC">
                {CV_VAULT_COPY.filters.sortOptions.EXPERIENCE_DESC}
              </option>
              <option value="RELEVANCE">{CV_VAULT_COPY.filters.sortOptions.RELEVANCE}</option>
            </select>
          </div>

          {/* Segmented Source Filter */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto no-scrollbar">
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
      </div>

      {/* Baris 2: Filter Inti Karir & CV + Tombol Filter Lanjutan */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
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

        {filterOptions.domains.length > 0 && (
          <select
            aria-label={CV_VAULT_COPY.filters.domains}
            value={filters.domains[0] ?? "ALL"}
            onChange={(e) => {
              const val = e.target.value;
              onFilterChange({ domains: val === "ALL" ? [] : [val], page: 1 });
            }}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white text-base sm:text-xs font-medium text-slate-700 focus:border-[#102E50] outline-none cursor-pointer max-w-[200px]"
          >
            <option value="ALL">Bidang: Semua</option>
            {filterOptions.domains.map((domain) => (
              <option key={domain} value={domain}>
                {domain}
              </option>
            ))}
          </select>
        )}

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

        <button
          type="button"
          onClick={() => toggleDocCategory("CV")}
          aria-pressed={onlyWithCv}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
            onlyWithCv
              ? "bg-teal-50 border-teal-300 text-teal-800"
              : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          <FileCheck2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{CV_VAULT_COPY.filters.onlyWithCv}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          aria-expanded={showAdvanced}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
            showAdvanced || advancedCount > 0
              ? "border-[#102E50]/30 bg-[#f0f4f8] text-[#102E50]"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Filter Lanjutan</span>
          {advancedCount > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-[#102E50] text-white text-[10px] font-bold tabular-nums">
              {advancedCount}
            </span>
          )}
          {showAdvanced ? (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={onReset}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#A8281C] bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors cursor-pointer ml-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{CV_VAULT_COPY.actions.resetFilter}</span>
          </button>
        )}
      </div>

      {/* Ringkasan Chip Filter Lanjutan saat Panel Dilipat */}
      {!showAdvanced && activeAdvancedChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          <span className="text-[11px] font-semibold text-slate-400 mr-1">Filter aktif:</span>
          {activeAdvancedChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={chip.onClear}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#f0f4f8] text-[#102E50] text-[11px] font-semibold hover:bg-[#d9e2ec] cursor-pointer"
            >
              <span>{chip.label}</span>
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {/* Panel Filter Lanjutan (Dapat Dilipat) */}
      {showAdvanced && (
        <div className="pt-3 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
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

            <div className="flex flex-wrap items-center gap-1.5">
              {DOC_FILTER_OPTIONS.map((docOpt) => {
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
          </div>

          {filterOptions.domains.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[11px] font-semibold text-slate-400 mr-1">Bidang:</span>
              {filterOptions.domains.slice(0, 14).map((domain) => {
                const active = filters.domains.includes(domain);
                return (
                  <button
                    key={domain}
                    type="button"
                    onClick={() => toggleDomain(domain)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? "bg-[#102E50] text-white border-[#102E50]"
                        : "bg-white text-slate-600 border-slate-200 hover:border-[#102E50]/40"
                    }`}
                  >
                    {domain}
                  </button>
                );
              })}
            </div>
          )}

          {filterOptions.skills.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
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
      )}
    </div>
  );
}
