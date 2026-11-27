"use client";

import React, { useState } from "react";
import {
  FileText,
  GraduationCap,
  Briefcase,
  MailCheck,
  Ban,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Users,
  Plus,
  SearchX,
  LayoutList,
  Table2,
  Building2,
  Search,
} from "lucide-react";
import type {
  TalentSearchMatchSource,
  TalentSourceType,
  UnifiedTalentExperiencePreview,
  UnifiedTalentItem,
} from "@/server/queries/talent-pool.queries";
import {
  APPLICATION_STAGE_LABELS,
  CANDIDATE_AVAILABILITY_LABELS,
} from "@/lib/talent-pool-constants";
import { getEducationLevelLabel } from "@/lib/enum-labels";
import { CV_VAULT_COPY } from "./copy";

interface TalentTableProps {
  items: UnifiedTalentItem[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  pageSize: number;
  selectedKeys: Set<string>;
  hasActiveFilters: boolean;
  canManage: boolean;
  onToggleSelect: (item: UnifiedTalentItem) => void;
  onToggleSelectAll: () => void;
  onOpenDetail: (sourceType: TalentSourceType, id: string) => void;
  onPageChange: (nextPage: number) => void;
  onOpenCreate: () => void;
  onResetFilters: () => void;
  isLoading?: boolean;
}

const MATCH_SOURCE_LABELS: Record<TalentSearchMatchSource, string> = {
  WORK_EXPERIENCE: "Riwayat Kerja",
  CV_DOCUMENT: "Isi CV",
  SKILLS_DOMAINS: "Keahlian / Bidang",
  PROFILE: "Profil",
};

export function getSelectionKey(sourceType: TalentSourceType, id: string): string {
  return `${sourceType}:${id}`;
}

function formatExperiencePeriod(exp: UnifiedTalentExperiencePreview): string {
  const startYear = exp.startDate ? exp.startDate.slice(0, 4) : "";
  const endYear = exp.isCurrent ? "Skrg" : exp.endDate ? exp.endDate.slice(0, 4) : "";
  if (startYear && endYear) return `${startYear}–${endYear}`;
  if (startYear) return exp.isCurrent ? `${startYear}–Skrg` : startYear;
  if (endYear) return endYear;
  return "";
}

function resolveCareerSummary(item: UnifiedTalentItem): {
  role: string | null;
  company: string | null;
  isAppliedFallback: boolean;
} {
  if (item.currentRole || item.currentCompany) {
    return {
      role: item.currentRole,
      company: item.currentCompany,
      isAppliedFallback: false,
    };
  }
  const latestExp = item.recentExperiences[0];
  if (latestExp) {
    return {
      role: latestExp.jobTitle !== "-" ? latestExp.jobTitle : null,
      company: latestExp.companyName !== "-" ? latestExp.companyName : null,
      isAppliedFallback: false,
    };
  }
  if (item.headline) {
    return { role: item.headline, company: null, isAppliedFallback: false };
  }
  if (item.appliedOrLastPosition) {
    return {
      role: `Melamar: ${item.appliedOrLastPosition}`,
      company: null,
      isAppliedFallback: true,
    };
  }
  return { role: null, company: null, isAppliedFallback: false };
}

function SourceBadge({ subSource }: { subSource: UnifiedTalentItem["subSource"] }) {
  if (subSource === "EMPLOYEE") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#102E50]/10 text-[#102E50] border border-[#102E50]/20">
        Pegawai
      </span>
    );
  }
  if (subSource === "ALUMNI") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
        Alumni
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-[#805600] border border-amber-200">
      Pelamar
    </span>
  );
}

function StatusChip({ statusBadge }: { statusBadge: string }) {
  const label =
    CANDIDATE_AVAILABILITY_LABELS[statusBadge] ||
    (statusBadge === "ACTIVE"
      ? "Aktif"
      : statusBadge === "PROBATION"
        ? "Probation"
        : statusBadge === "RESIGNED"
          ? "Resign"
          : statusBadge);

  const colorMap: Record<string, string> = {
    AVAILABLE: "bg-emerald-50 text-emerald-700 border-emerald-200",
    SHORTLISTED: "bg-amber-50 text-amber-800 border-amber-200",
    HIRED: "bg-blue-50 text-blue-700 border-blue-200",
    NOT_AVAILABLE: "bg-slate-100 text-slate-600 border-slate-200",
    ARCHIVED: "bg-rose-50 text-rose-700 border-rose-200",
    ACTIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
    RESIGNED: "bg-slate-100 text-slate-600 border-slate-200",
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
        colorMap[statusBadge] || "bg-slate-50 text-slate-600 border-slate-200"
      }`}
    >
      {label}
    </span>
  );
}

function DocumentBadges({ item }: { item: UnifiedTalentItem }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1 items-center">
        {item.hasCv && (
          <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-bold">
            CV
          </span>
        )}
        {item.hasExperienceLetter && (
          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
            Paklaring
          </span>
        )}
        {item.hasDiploma && (
          <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">
            Ijazah
          </span>
        )}
        {item.hasCertificate && (
          <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold">
            Sertifikat
          </span>
        )}
        {!item.hasCv &&
          !item.hasExperienceLetter &&
          !item.hasDiploma &&
          !item.hasCertificate && (
            <span className="text-[11px] text-slate-400">{item.documentCount} berkas</span>
          )}
      </div>
      {item.textUnreadableCount > 0 && (
        <span
          title={CV_VAULT_COPY.drawer.unreadableBadge}
          className="inline-flex items-center gap-1 text-[10px] text-amber-700"
        >
          <AlertCircle className="w-3 h-3 shrink-0" aria-hidden="true" />
          <span>PDF pindaian</span>
        </span>
      )}
    </div>
  );
}

function ContactIndicator({ contactStatus }: { contactStatus: UnifiedTalentItem["contactStatus"] }) {
  if (contactStatus === "DO_NOT_CONTACT") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A8281C]">
        <Ban className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Jangan dihubungi</span>
      </span>
    );
  }
  if (contactStatus === "CONTACTED") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
        <MailCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Sudah dihubungi</span>
      </span>
    );
  }
  return <span className="text-[11px] text-slate-400">Belum dihubungi</span>;
}

function SearchMatchHighlight({ item }: { item: UnifiedTalentItem }) {
  if (item.matchedIn.length === 0 && !item.matchSnippet) return null;
  return (
    <div className="mt-2 rounded-xl bg-amber-50/70 border border-amber-200/80 px-2.5 py-2 space-y-1">
      {item.matchedIn.length > 0 && (
        <div className="flex items-center gap-1 flex-wrap text-[10px]">
          <Search className="w-3 h-3 text-[#805600] shrink-0" aria-hidden="true" />
          <span className="font-semibold text-[#805600]">Cocok di:</span>
          {item.matchedIn.map((src) => (
            <span
              key={src}
              className="px-1.5 py-0.5 rounded bg-white border border-amber-200/90 text-[#805600] font-semibold"
            >
              {MATCH_SOURCE_LABELS[src]}
            </span>
          ))}
        </div>
      )}
      {item.matchSnippet && (
        <p className="text-[11px] text-slate-700 leading-snug line-clamp-2 italic">
          &ldquo;{item.matchSnippet}&rdquo;
        </p>
      )}
    </div>
  );
}

export function TalentTable({
  items,
  totalCount,
  currentPage,
  totalPages,
  pageSize,
  selectedKeys,
  hasActiveFilters,
  canManage,
  onToggleSelect,
  onToggleSelectAll,
  onOpenDetail,
  onPageChange,
  onOpenCreate,
  onResetFilters,
  isLoading = false,
}: TalentTableProps) {
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  const allOnPageSelected =
    items.length > 0 && items.every((i) => selectedKeys.has(getSelectionKey(i.sourceType, i.id)));

  if (items.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 sm:p-12 text-center shadow-xs">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-[#102E50] flex items-center justify-center mx-auto mb-3">
          {hasActiveFilters ? (
            <SearchX className="w-6 h-6" aria-hidden="true" />
          ) : (
            <Users className="w-6 h-6" aria-hidden="true" />
          )}
        </div>
        <h3 className="text-base font-bold text-[#102E50] font-heading">
          {hasActiveFilters ? CV_VAULT_COPY.empty.searchTitle : CV_VAULT_COPY.empty.totalTitle}
        </h3>
        <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md mx-auto">
          {hasActiveFilters ? CV_VAULT_COPY.empty.searchBody : CV_VAULT_COPY.empty.totalBody}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onResetFilters}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer transition-colors"
            >
              {CV_VAULT_COPY.actions.resetFilter}
            </button>
          ) : (
            canManage && (
              <button
                type="button"
                onClick={onOpenCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#102E50] hover:bg-[#0c233d] text-xs font-semibold text-white cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>{CV_VAULT_COPY.actions.addCandidate}</span>
              </button>
            )
          )}
        </div>
      </div>
    );
  }

  const from = (currentPage - 1) * pageSize + 1;
  const to = Math.min(totalCount, currentPage * pageSize);

  return (
    <div
      aria-busy={isLoading}
      className={`bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden transition-opacity duration-200 ${
        isLoading ? "opacity-65" : "opacity-100"
      }`}
    >
      {/* Bar Header Hasil & Switcher Tampilan */}
      <div className="px-4 py-3 border-b border-slate-200/80 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={allOnPageSelected}
              onChange={onToggleSelectAll}
              aria-label="Pilih semua pada halaman ini"
              className="w-4 h-4 rounded border-slate-300 text-[#102E50] accent-[#102E50] cursor-pointer"
            />
            <span>Pilih semua</span>
          </label>
          <span className="text-slate-300 hidden sm:inline">|</span>
          <p className="text-xs text-slate-500">
            {CV_VAULT_COPY.filters.showingRange
              .replace("{from}", String(from))
              .replace("{to}", String(to))
              .replace("{total}", totalCount.toLocaleString("id-ID"))}
          </p>
        </div>

        <div className="hidden md:flex items-center gap-1 bg-slate-200/70 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            aria-pressed={viewMode === "cards"}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              viewMode === "cards"
                ? "bg-white text-[#102E50] shadow-xs"
                : "text-slate-600 hover:text-[#102E50]"
            }`}
          >
            <LayoutList className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{CV_VAULT_COPY.view.careerCards}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            aria-pressed={viewMode === "table"}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              viewMode === "table"
                ? "bg-white text-[#102E50] shadow-xs"
                : "text-slate-600 hover:text-[#102E50]"
            }`}
          >
            <Table2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{CV_VAULT_COPY.view.table}</span>
          </button>
        </div>
      </div>

      {/* Mode 1: Kartu Karir (Default di Desktop & Selalu di Mobile) */}
      <div
        className={`${
          viewMode === "cards" ? "block" : "block md:hidden"
        } divide-y divide-slate-100`}
      >
        {items.map((item) => {
          const selKey = getSelectionKey(item.sourceType, item.id);
          const isSelected = selectedKeys.has(selKey);
          const career = resolveCareerSummary(item);
          const tags = Array.from(new Set([...item.domains, ...item.skills]));
          const actionLabel =
            item.hasCv || item.documentCount > 0
              ? CV_VAULT_COPY.actions.viewCv
              : CV_VAULT_COPY.actions.viewProfile;

          return (
            <div
              key={selKey}
              onClick={() => onOpenDetail(item.sourceType, item.id)}
              className={`p-4 sm:p-5 hover:bg-slate-50/80 transition-colors cursor-pointer ${
                isSelected ? "bg-[#102E50]/[0.03]" : ""
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className="pt-1 shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect(item)}
                    aria-label={`Pilih ${item.fullName}`}
                    className="w-4 h-4 rounded border-slate-300 text-[#102E50] accent-[#102E50] cursor-pointer"
                  />
                </div>

                <div className="flex-1 min-w-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* Zona Kiri: Identitas & Jejak Karir */}
                  <div className="lg:col-span-5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-bold text-[#102E50] text-sm sm:text-base font-heading">
                        {item.fullName}
                      </h3>
                      <SourceBadge subSource={item.subSource} />
                      <StatusChip statusBadge={item.statusBadge} />
                    </div>

                    {(career.role || career.company) && (
                      <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-800 flex-wrap">
                        <Briefcase
                          className="w-3.5 h-3.5 text-[#102E50]/70 shrink-0"
                          aria-hidden="true"
                        />
                        {career.role && (
                          <span
                            className={`font-semibold ${
                              career.isAppliedFallback ? "text-slate-600" : "text-[#102E50]"
                            }`}
                          >
                            {career.role}
                          </span>
                        )}
                        {career.company && (
                          <span className="inline-flex items-center gap-1 text-slate-600">
                            <span className="text-slate-300">•</span>
                            <Building2 className="w-3 h-3 text-slate-400" aria-hidden="true" />
                            <span>{career.company}</span>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Mini Timeline Pengalaman Kerja */}
                    {item.recentExperiences.length > 0 ? (
                      <ul className="mt-2.5 space-y-1.5 pl-2 border-l-2 border-slate-200">
                        {item.recentExperiences.slice(0, 3).map((exp, idx) => {
                          const period = formatExperiencePeriod(exp);
                          return (
                            <li
                              key={`${exp.companyName}-${exp.jobTitle}-${idx}`}
                              className="text-[11px] text-slate-600 flex items-baseline justify-between gap-2 pl-2"
                            >
                              <span className="min-w-0 truncate">
                                <strong className="font-semibold text-slate-800">
                                  {exp.jobTitle}
                                </strong>
                                <span className="text-slate-400"> di </span>
                                <span>{exp.companyName}</span>
                              </span>
                              {period && (
                                <span className="text-[10px] font-medium text-slate-400 shrink-0 tabular-nums">
                                  {period}
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className="mt-1.5 text-[11px] text-slate-400 truncate">{item.email}</p>
                    )}

                    <SearchMatchHighlight item={item} />
                  </div>

                  {/* Zona Tengah: Kualifikasi, Pendidikan & Keahlian */}
                  <div className="lg:col-span-4 min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {item.yearsOfExperience !== null && item.yearsOfExperience !== undefined && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f0f4f8] text-[#102E50] font-bold text-[11px] tabular-nums">
                          <Briefcase className="w-3 h-3" aria-hidden="true" />
                          {item.yearsOfExperience} tahun pengalaman
                        </span>
                      )}
                      {item.highestEducation && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-700 font-medium">
                          <GraduationCap className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          <span>
                            <strong>{getEducationLevelLabel(item.highestEducation)}</strong>
                            {item.institution ? ` • ${item.institution}` : ""}
                          </span>
                        </span>
                      )}
                    </div>

                    {item.appliedOrLastPosition && !career.isAppliedFallback && (
                      <p className="text-[11px] text-slate-500 truncate">
                        Lamaran PSPK:{" "}
                        <span className="font-medium text-slate-700">
                          {item.appliedOrLastPosition}
                        </span>
                        {item.lastApplicationResult
                          ? ` (${
                              APPLICATION_STAGE_LABELS[item.lastApplicationResult] ||
                              item.lastApplicationResult
                            })`
                          : ""}
                      </p>
                    )}

                    {tags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {tags.slice(0, 4).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-medium"
                          >
                            {tag}
                          </span>
                        ))}
                        {tags.length > 4 && (
                          <span className="text-[10px] text-slate-400 font-semibold px-1">
                            +{tags.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Zona Kanan: Berkas CV & Kontak */}
                  <div
                    className="lg:col-span-3 flex flex-col sm:flex-row lg:flex-col items-start lg:items-end justify-between gap-2.5"
                    onClick={(e) => {
                      e.stopPropagation();
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDetail(item.sourceType, item.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#102E50] hover:bg-[#0c233d] text-white text-xs font-semibold cursor-pointer transition-colors min-h-[38px] w-full sm:w-auto lg:w-auto"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#F2AF3E]" aria-hidden="true" />
                      <span>{actionLabel}</span>
                    </button>

                    <div className="flex flex-col items-start lg:items-end gap-1">
                      <DocumentBadges item={item} />
                      <ContactIndicator contactStatus={item.contactStatus} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Mode 2: Tabel Padat Desktop (Opsional via Toggle) */}
      {viewMode === "table" && (
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    checked={allOnPageSelected}
                    onChange={onToggleSelectAll}
                    aria-label="Pilih semua pada halaman ini"
                    className="w-4 h-4 rounded border-slate-300 text-[#102E50] accent-[#102E50] cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3">Profil</th>
                <th className="py-3 px-3">Karir &amp; Pengalaman Kerja</th>
                <th className="py-3 px-3">Pendidikan &amp; Keahlian</th>
                <th className="py-3 px-3">Berkas</th>
                <th className="py-3 px-3">Status &amp; Kontak</th>
                <th className="py-3 pl-2 pr-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {items.map((item) => {
                const selKey = getSelectionKey(item.sourceType, item.id);
                const isSelected = selectedKeys.has(selKey);
                const career = resolveCareerSummary(item);
                const latestExp = item.recentExperiences[0];
                const tags = Array.from(new Set([...item.domains, ...item.skills]));

                return (
                  <tr
                    key={selKey}
                    onClick={() => onOpenDetail(item.sourceType, item.id)}
                    className={`hover:bg-slate-50/90 transition-colors cursor-pointer ${
                      isSelected ? "bg-[#102E50]/[0.03]" : ""
                    }`}
                  >
                    <td
                      className="p-0 align-top"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <label className="flex items-start justify-center py-4 pl-4 pr-2.5 cursor-pointer h-full">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => onToggleSelect(item)}
                          aria-label={`Pilih ${item.fullName}`}
                          className="w-4 h-4 rounded border-slate-300 text-[#102E50] accent-[#102E50] cursor-pointer mt-0.5"
                        />
                      </label>
                    </td>

                    <td className="py-3.5 px-3 align-top">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#102E50] text-sm">{item.fullName}</span>
                        <SourceBadge subSource={item.subSource} />
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[210px]">
                        {item.email}
                      </p>
                    </td>

                    <td className="py-3.5 px-3 align-top max-w-[290px]">
                      <p className="font-semibold text-slate-800 line-clamp-1">
                        {career.role || "-"}
                        {career.company ? ` • ${career.company}` : ""}
                      </p>
                      <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500 mt-0.5">
                        {item.yearsOfExperience !== null &&
                          item.yearsOfExperience !== undefined && (
                            <span className="font-semibold text-[#102E50] tabular-nums">
                              {item.yearsOfExperience} thn
                            </span>
                          )}
                        {latestExp && (
                          <span className="truncate max-w-[200px]">
                            • {latestExp.jobTitle} di {latestExp.companyName}
                          </span>
                        )}
                      </div>
                      {item.matchedIn.length > 0 && (
                        <p className="text-[10px] font-semibold text-[#805600] mt-1">
                          Cocok di:{" "}
                          {item.matchedIn.map((s) => MATCH_SOURCE_LABELS[s]).join(", ")}
                        </p>
                      )}
                    </td>

                    <td className="py-3.5 px-3 align-top max-w-[230px]">
                      {item.highestEducation ? (
                        <p className="text-slate-700 line-clamp-1">
                          <strong>{getEducationLevelLabel(item.highestEducation)}</strong>
                          {item.institution ? ` • ${item.institution}` : ""}
                        </p>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                      {tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {tags.slice(0, 3).map((t) => (
                            <span
                              key={t}
                              className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-medium"
                            >
                              {t}
                            </span>
                          ))}
                          {tags.length > 3 && (
                            <span className="text-[10px] text-slate-400 font-semibold">
                              +{tags.length - 3}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-3 align-top">
                      <DocumentBadges item={item} />
                    </td>

                    <td className="py-3.5 px-3 align-top">
                      <div className="flex flex-col gap-1 items-start">
                        <StatusChip statusBadge={item.statusBadge} />
                        <ContactIndicator contactStatus={item.contactStatus} />
                      </div>
                    </td>

                    <td
                      className="py-3.5 pl-2 pr-4 align-top text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenDetail(item.sourceType, item.id)}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-semibold text-[#102E50] cursor-pointer transition-colors"
                      >
                        {item.hasCv || item.documentCount > 0
                          ? CV_VAULT_COPY.actions.viewCv
                          : "Lihat"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer Paginasi */}
      <div className="px-4 py-3 border-t border-slate-200/80 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {CV_VAULT_COPY.filters.showingRange
            .replace("{from}", String(from))
            .replace("{to}", String(to))
            .replace("{total}", totalCount.toLocaleString("id-ID"))}
        </p>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentPage <= 1 || isLoading}
            onClick={() => onPageChange(currentPage - 1)}
            aria-label="Halaman sebelumnya"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <span className="text-xs font-semibold text-slate-700 px-2 tabular-nums">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages || isLoading}
            onClick={() => onPageChange(currentPage + 1)}
            aria-label="Halaman berikutnya"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
