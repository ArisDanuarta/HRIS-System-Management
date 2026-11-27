"use client";

import React from "react";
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
} from "lucide-react";
import { UnifiedTalentItem, TalentSourceType } from "@/server/queries/talent-pool.queries";
import {
  CANDIDATE_AVAILABILITY_LABELS,
  APPLICATION_STAGE_LABELS,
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

export function getSelectionKey(sourceType: TalentSourceType, id: string): string {
  return `${sourceType}:${id}`;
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
  const allOnPageSelected =
    items.length > 0 && items.every((i) => selectedKeys.has(getSelectionKey(i.sourceType, i.id)));

  if (items.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 sm:p-12 text-center shadow-xs">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-[#102E50] flex items-center justify-center mx-auto mb-3">
          {hasActiveFilters ? <SearchX className="w-6 h-6" /> : <Users className="w-6 h-6" />}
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
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              {CV_VAULT_COPY.actions.resetFilter}
            </button>
          ) : (
            canManage && (
              <button
                type="button"
                onClick={onOpenCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#102E50] hover:bg-[#0c233d] text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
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
      className={`bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden transition-opacity ${
        isLoading ? "opacity-60" : "opacity-100"
      }`}
    >
      {/* Tampilan Desktop: Tabel Padat Informasi */}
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
              <th className="py-3 px-3">Nama &amp; Sumber</th>
              <th className="py-3 px-3">Posisi / Keahlian</th>
              <th className="py-3 px-3">Pendidikan</th>
              <th className="py-3 px-3">Pengalaman</th>
              <th className="py-3 px-3">Berkas</th>
              <th className="py-3 px-3">Hasil / Status</th>
              <th className="py-3 px-3">Dihubungi</th>
              <th className="py-3 pl-2 pr-4 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {items.map((item) => {
              const selKey = getSelectionKey(item.sourceType, item.id);
              const isSelected = selectedKeys.has(selKey);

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
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[240px]">
                      {item.email}
                    </p>
                    {item.headline && (
                      <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-1 max-w-[260px]">
                        {item.headline}
                      </p>
                    )}
                  </td>

                  <td className="py-3.5 px-3 align-top max-w-[240px]">
                    <p className="font-medium text-slate-800 line-clamp-1">
                      {item.appliedOrLastPosition || "-"}
                    </p>
                    {item.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {item.skills.slice(0, 3).map((s) => (
                          <span
                            key={s}
                            className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-medium"
                          >
                            {s}
                          </span>
                        ))}
                        {item.skills.length > 3 && (
                          <span className="text-[10px] text-slate-400 font-semibold">
                            +{item.skills.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  <td className="py-3.5 px-3 align-top">
                    {item.highestEducation ? (
                      <div>
                        <span className="font-semibold text-slate-800">
                          {getEducationLevelLabel(item.highestEducation)}
                        </span>
                        {item.institution && (
                          <p className="text-[11px] text-slate-500 line-clamp-1 max-w-[180px]">
                            {item.institution}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>

                  <td className="py-3.5 px-3 align-top whitespace-nowrap">
                    {item.yearsOfExperience !== null && item.yearsOfExperience !== undefined ? (
                      <span className="font-semibold text-slate-800">
                        {item.yearsOfExperience} tahun
                      </span>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>

                  <td className="py-3.5 px-3 align-top">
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
                      {!item.hasCv && !item.hasExperienceLetter && !item.hasDiploma && (
                        <span className="text-[11px] text-slate-400">
                          {item.documentCount} berkas
                        </span>
                      )}
                    </div>
                    {item.textUnreadableCount > 0 && (
                      <span
                        title={CV_VAULT_COPY.drawer.unreadableBadge}
                        className="inline-flex items-center gap-1 text-[10px] text-amber-700 mt-1"
                      >
                        <AlertCircle className="w-3 h-3" />
                        <span>PDF pindaian</span>
                      </span>
                    )}
                  </td>

                  <td className="py-3.5 px-3 align-top">
                    <div className="flex flex-col gap-1 items-start">
                      <StatusChip statusBadge={item.statusBadge} />
                      {item.lastApplicationResult && (
                        <span className="text-[10px] text-slate-500">
                          Lamaran: {APPLICATION_STAGE_LABELS[item.lastApplicationResult] || item.lastApplicationResult}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="py-3.5 px-3 align-top whitespace-nowrap">
                    {item.contactStatus === "DO_NOT_CONTACT" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#A8281C]">
                        <Ban className="w-3.5 h-3.5" />
                        <span>Jangan dihubungi</span>
                      </span>
                    ) : item.contactStatus === "CONTACTED" ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <MailCheck className="w-3.5 h-3.5" />
                        <span>Sudah dihubungi</span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Belum pernah</span>
                    )}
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
                      Lihat
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Tampilan Mobile: Kartu Responsif Ramah Sentuhan */}
      <div className="md:hidden divide-y divide-slate-100">
        {items.map((item) => {
          const selKey = getSelectionKey(item.sourceType, item.id);
          const isSelected = selectedKeys.has(selKey);

          return (
            <div
              key={selKey}
              onClick={() => onOpenDetail(item.sourceType, item.id)}
              className={`p-4 active:bg-slate-50 transition-colors cursor-pointer ${
                isSelected ? "bg-[#102E50]/[0.03]" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => onToggleSelect(item)}
                    aria-label={`Pilih ${item.fullName}`}
                    className="w-5 h-5 rounded border-slate-300 text-[#102E50] accent-[#102E50] mt-0.5 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-sm text-[#102E50]">{item.fullName}</span>
                      <SourceBadge subSource={item.subSource} />
                    </div>
                    <p className="text-xs text-slate-500 truncate">{item.email}</p>
                  </div>
                </div>
                <StatusChip statusBadge={item.statusBadge} />
              </div>

              {item.headline && (
                <p className="text-xs text-slate-700 mt-2 line-clamp-2">{item.headline}</p>
              )}

              <div className="flex flex-wrap items-center gap-3 mt-2.5 text-[11px] text-slate-600">
                {item.highestEducation && (
                  <span className="inline-flex items-center gap-1">
                    <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                    {getEducationLevelLabel(item.highestEducation)}
                  </span>
                )}
                {item.yearsOfExperience !== null && (
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                    {item.yearsOfExperience} thn
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                  {item.documentCount} berkas
                </span>
              </div>

              {item.skills.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {item.skills.slice(0, 3).map((s) => (
                    <span
                      key={s}
                      className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-medium"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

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
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-semibold text-slate-700 px-2">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages || isLoading}
            onClick={() => onPageChange(currentPage + 1)}
            aria-label="Halaman berikutnya"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
