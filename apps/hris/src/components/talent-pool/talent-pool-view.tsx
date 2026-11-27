"use client";

import React, { useState, useEffect, useTransition, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { useRouter, usePathname } from "next/navigation";
import {
  Plus,
  Download,
  Mail,
  CheckCircle2,
  AlertCircle,
  X,
  FolderSearch,
} from "lucide-react";
import {
  UnifiedTalentItem,
  TalentPoolDirectoryResult,
  TalentPoolStats,
  TalentFilterOptions,
  TalentDetailResult,
  TalentSourceType,
} from "@/server/queries/talent-pool.queries";
import { TalentPoolFilterInput } from "@/server/schemas/talent-pool.schema";
import {
  fetchTalentPoolListAction,
  fetchTalentDetailAction,
} from "@/server/actions/talent-pool.actions";
import { MAX_ZIP_EXPORT_PROFILES, MAX_BULK_EMAIL_RECIPIENTS } from "@/lib/talent-pool-constants";
import { TalentStatsCards } from "./talent-stats-cards";
import { TalentFilterToolbar } from "./talent-filter-toolbar";
import { TalentTable, getSelectionKey } from "./talent-table";
import { CV_VAULT_COPY } from "./copy";

// Lazy-load modal & drawer berat untuk menjaga First Load JS tetap ramping
const CandidateFormModal = dynamic(
  () => import("./candidate-form-modal").then((m) => m.CandidateFormModal),
  { ssr: false },
);
const BulkEmailDialog = dynamic(
  () => import("./bulk-email-dialog").then((m) => m.BulkEmailDialog),
  { ssr: false },
);
const TalentDetailDrawer = dynamic(
  () => import("./talent-detail-drawer").then((m) => m.TalentDetailDrawer),
  { ssr: false },
);

interface TalentPoolViewProps {
  initialDirectory: TalentPoolDirectoryResult;
  initialStats: TalentPoolStats;
  filterOptions: TalentFilterOptions;
  initialFilters: TalentPoolFilterInput;
  canManage: boolean;
  canContact: boolean;
  canExport: boolean;
  contactEmail?: string;
  currentUserEmail?: string;
  currentUserName?: string;
}

export function TalentPoolView({
  initialDirectory,
  initialStats,
  filterOptions,
  initialFilters,
  canManage,
  canContact,
  canExport,
  contactEmail = "hr@pspk.id",
  currentUserEmail = "",
}: TalentPoolViewProps) {
  const router = useRouter();
  const pathname = usePathname();

  const [directory, setDirectory] = useState<TalentPoolDirectoryResult>(initialDirectory);
  const [filters, setFilters] = useState<TalentPoolFilterInput>(initialFilters);
  const [searchInput, setSearchInput] = useState<string>(initialFilters.q || "");

  // Sync jika server props diperbarui (mis. setelah revalidatePath)
  const [prevInitialDir, setPrevInitialDir] = useState(initialDirectory);
  if (initialDirectory !== prevInitialDir) {
    setPrevInitialDir(initialDirectory);
    setDirectory(initialDirectory);
  }

  // Pilihan massal (ZIP / Email)
  const [selectedMap, setSelectedMap] = useState<Map<string, UnifiedTalentItem>>(new Map());

  // Drawer Detail
  const [activeTarget, setActiveTarget] = useState<{
    sourceType: TalentSourceType;
    id: string;
  } | null>(null);
  const [drawerDetail, setDrawerDetail] = useState<TalentDetailResult | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  // Modals
  const [formModalState, setFormModalState] = useState<{
    open: boolean;
    mode: "create" | "edit";
    data?: TalentDetailResult | null;
  }>({ open: false, mode: "create" });
  const [showBulkEmailModal, setShowBulkEmailModal] = useState(false);
  const [showZipConfirmModal, setShowZipConfirmModal] = useState(false);
  const [isExportingZip, setIsExportingZip] = useState(false);

  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isPending, startTransition] = useTransition();

  const notify = useCallback((type: "success" | "error", text: string) => {
    setFeedback({ type, text });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setFeedback((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showZipConfirmModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowZipConfirmModal(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showZipConfirmModal]);

  const syncUrlParams = useCallback(
    (next: TalentPoolFilterInput) => {
      const sp = new URLSearchParams();
      if (next.q) sp.set("q", next.q);
      if (next.source !== "ALL") sp.set("source", next.source);
      if (next.education !== "ALL") sp.set("education", next.education);
      if (next.experienceBucket !== "ALL") sp.set("exp", next.experienceBucket);
      if (next.status !== "ALL") sp.set("status", next.status);
      if (next.contactStatus !== "ALL") sp.set("contact", next.contactStatus);
      if (next.retentionFilter !== "ALL") sp.set("retention", next.retentionFilter);
      if (next.lastApplicationResult !== "ALL") sp.set("appResult", next.lastApplicationResult);
      if (next.appliedEver !== "ALL") sp.set("applied", next.appliedEver);
      if (next.skills.length > 0) sp.set("skills", next.skills.join(","));
      if (next.domains.length > 0) sp.set("domains", next.domains.join(","));
      if (next.docCategories.length > 0) sp.set("docs", next.docCategories.join(","));
      if (next.sortBy !== "RECENT") sp.set("sort", next.sortBy);
      if (next.page > 1) sp.set("page", String(next.page));

      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const loadDirectory = useCallback(
    (nextFilters: TalentPoolFilterInput) => {
      syncUrlParams(nextFilters);
      startTransition(async () => {
        const res = await fetchTalentPoolListAction(nextFilters);
        if (res.ok) {
          setDirectory(res.data);
        } else {
          notify("error", res.error || CV_VAULT_COPY.errors.loadFailed);
        }
      });
    },
    [notify, syncUrlParams],
  );

  // Debounce pencarian teks 350ms
  useEffect(() => {
    if (searchInput === filters.q) return;
    const timer = setTimeout(() => {
      const next = { ...filters, q: searchInput, page: 1 };
      setFilters(next);
      loadDirectory(next);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput, filters, loadDirectory]);

  const handleFilterChange = (patch: Partial<TalentPoolFilterInput>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    loadDirectory(next);
  };

  const handleResetFilters = () => {
    const reset: TalentPoolFilterInput = {
      q: "",
      source: "ALL",
      education: "ALL",
      experienceBucket: "ALL",
      skills: [],
      domains: [],
      docCategories: [],
      status: "ALL",
      contactStatus: "ALL",
      retentionFilter: "ALL",
      lastApplicationResult: "ALL",
      appliedEver: "ALL",
      sortBy: "RECENT",
      page: 1,
      pageSize: 20,
    };
    setSearchInput("");
    setFilters(reset);
    loadDirectory(reset);
  };

  const openDetail = useCallback(
    async (sourceType: TalentSourceType, id: string) => {
      setActiveTarget({ sourceType, id });
      setDrawerDetail(null);
      setIsLoadingDetail(true);

      const res = await fetchTalentDetailAction(sourceType, id);
      setIsLoadingDetail(false);
      if (res.ok) {
        setDrawerDetail(res.data);
      } else {
        notify("error", res.error);
        setActiveTarget(null);
      }
    },
    [notify],
  );

  const refreshActiveDetailAndList = useCallback(() => {
    loadDirectory(filters);
    router.refresh();
    if (activeTarget) {
      void openDetail(activeTarget.sourceType, activeTarget.id);
    }
  }, [activeTarget, filters, loadDirectory, openDetail, router]);

  const toggleSelectItem = (item: UnifiedTalentItem) => {
    const key = getSelectionKey(item.sourceType, item.id);
    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, item);
      return next;
    });
  };

  const toggleSelectAllOnPage = () => {
    const allSelected =
      directory.items.length > 0 &&
      directory.items.every((i) => selectedMap.has(getSelectionKey(i.sourceType, i.id)));

    setSelectedMap((prev) => {
      const next = new Map(prev);
      if (allSelected) {
        for (const item of directory.items) {
          next.delete(getSelectionKey(item.sourceType, item.id));
        }
      } else {
        for (const item of directory.items) {
          next.set(getSelectionKey(item.sourceType, item.id), item);
        }
      }
      return next;
    });
  };

  const selectedItems = Array.from(selectedMap.values());
  const selectedCandidates = selectedItems.filter((i) => i.sourceType === "CANDIDATE");

  const handleTriggerBulkEmail = () => {
    if (selectedItems.length === 0) {
      notify("error", CV_VAULT_COPY.bulkEmail.noneSelected);
      return;
    }
    if (selectedCandidates.length === 0) {
      notify("error", CV_VAULT_COPY.bulkEmail.noCandidateSelected);
      return;
    }
    if (selectedCandidates.length > MAX_BULK_EMAIL_RECIPIENTS) {
      notify(
        "error",
        CV_VAULT_COPY.bulkEmail.overLimit.replace("{max}", String(MAX_BULK_EMAIL_RECIPIENTS)),
      );
      return;
    }
    setShowBulkEmailModal(true);
  };

  const handleTriggerZip = () => {
    if (selectedItems.length === 0) {
      notify("error", CV_VAULT_COPY.zip.noneSelected);
      return;
    }
    if (selectedItems.length > MAX_ZIP_EXPORT_PROFILES) {
      notify(
        "error",
        CV_VAULT_COPY.zip.overLimit.replace("{max}", String(MAX_ZIP_EXPORT_PROFILES)),
      );
      return;
    }
    setShowZipConfirmModal(true);
  };

  const executeZipDownload = async () => {
    try {
      setIsExportingZip(true);
      setShowZipConfirmModal(false);
      notify("success", CV_VAULT_COPY.zip.preparing);

      const res = await fetch("/api/talent-pool/export-zip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: selectedItems.map((i) => ({ sourceType: i.sourceType, id: i.id })),
        }),
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        notify("error", errJson?.error || "Paket CV belum bisa dibuat.");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `PSPK_CV_Vault_${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      notify("error", "Paket CV belum bisa dibuat. Coba lagi sebentar lagi.");
    } finally {
      setIsExportingZip(false);
    }
  };

  const hasActiveFilters =
    filters.q.trim() !== "" ||
    filters.source !== "ALL" ||
    filters.education !== "ALL" ||
    filters.experienceBucket !== "ALL" ||
    filters.skills.length > 0 ||
    filters.domains.length > 0 ||
    filters.docCategories.length > 0 ||
    filters.status !== "ALL" ||
    filters.contactStatus !== "ALL" ||
    filters.retentionFilter !== "ALL" ||
    filters.lastApplicationResult !== "ALL" ||
    filters.appliedEver !== "ALL";

  return (
    <div className="flex flex-col gap-5 w-full min-w-0 max-w-[1400px] mx-auto pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#102E50] text-[#F2AF3E] flex items-center justify-center shrink-0">
              <FolderSearch className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#102E50] font-heading tracking-tight">
                {CV_VAULT_COPY.pageTitle}
              </h1>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">{CV_VAULT_COPY.pageSubtitle}</p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {canContact && (
            <button
              type="button"
              onClick={handleTriggerBulkEmail}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer min-h-[42px]"
            >
              <Mail className="w-4 h-4 text-[#102E50]" />
              <span>{CV_VAULT_COPY.actions.sendEmailMenu}</span>
              {selectedCandidates.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#102E50]/10 text-[#102E50] text-[10px] font-bold">
                  {selectedCandidates.length}
                </span>
              )}
            </button>
          )}

          {canExport && (
            <button
              type="button"
              disabled={isExportingZip}
              onClick={handleTriggerZip}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-xs font-semibold text-slate-700 cursor-pointer min-h-[42px]"
            >
              <Download className="w-4 h-4 text-[#102E50]" />
              <span>{CV_VAULT_COPY.actions.downloadZip}</span>
              {selectedItems.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#F2AF3E]/25 text-[#805600] text-[10px] font-bold">
                  {selectedItems.length}
                </span>
              )}
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => setFormModalState({ open: true, mode: "create" })}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#102E50] hover:bg-[#0c233d] text-xs font-semibold text-white cursor-pointer shadow-xs min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              <span>{CV_VAULT_COPY.actions.addCandidate}</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
              : "bg-rose-50 text-rose-900 border border-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-[#A8281C] shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label={CV_VAULT_COPY.actions.close}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4 Kartu Ringkasan */}
      <TalentStatsCards stats={initialStats} />

      {/* Toolbar Pencarian & Filter */}
      <TalentFilterToolbar
        filters={filters}
        searchInput={searchInput}
        filterOptions={filterOptions}
        onSearchChange={setSearchInput}
        onFilterChange={handleFilterChange}
        onReset={handleResetFilters}
        isLoading={isPending}
      />

      {/* Info Pilihan Terpilih */}
      {selectedItems.length > 0 && (
        <div className="px-4 py-2.5 rounded-xl bg-[#102E50] text-white text-xs flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>{selectedItems.length}</strong> profil dipilih ({selectedCandidates.length}{" "}
            pelamar).
          </span>
          <button
            type="button"
            onClick={() => setSelectedMap(new Map())}
            className="text-[#F2AF3E] font-semibold hover:underline cursor-pointer"
          >
            Batalkan pilihan
          </button>
        </div>
      )}

      {/* Tabel / Kartu Talenta */}
      <TalentTable
        items={directory.items}
        totalCount={directory.totalCount}
        currentPage={directory.currentPage}
        totalPages={directory.totalPages}
        pageSize={directory.pageSize}
        selectedKeys={new Set(selectedMap.keys())}
        hasActiveFilters={hasActiveFilters}
        canManage={canManage}
        onToggleSelect={toggleSelectItem}
        onToggleSelectAll={toggleSelectAllOnPage}
        onOpenDetail={openDetail}
        onPageChange={(page) => handleFilterChange({ page })}
        onOpenCreate={() => setFormModalState({ open: true, mode: "create" })}
        onResetFilters={handleResetFilters}
        isLoading={isPending}
      />

      {/* Modal Tambah / Edit Pelamar */}
      {formModalState.open && (
        <CandidateFormModal
          mode={formModalState.mode}
          initialData={formModalState.data}
          onClose={() => setFormModalState({ open: false, mode: "create" })}
          onSuccess={(msg) => {
            setFormModalState({ open: false, mode: "create" });
            notify("success", msg);
            refreshActiveDetailAndList();
          }}
        />
      )}

      {/* Modal Kirim Email Massal */}
      {showBulkEmailModal && (
        <BulkEmailDialog
          selectedCandidates={selectedCandidates}
          contactEmail={contactEmail}
          currentUserEmail={currentUserEmail}
          onClose={() => setShowBulkEmailModal(false)}
          onSuccess={(msg) => {
            setShowBulkEmailModal(false);
            setSelectedMap(new Map());
            notify("success", msg);
            refreshActiveDetailAndList();
          }}
        />
      )}

      {/* Drawer Detail Profil */}
      {activeTarget && (
        <TalentDetailDrawer
          detail={drawerDetail}
          isLoading={isLoadingDetail}
          contactEmail={contactEmail}
          currentUserEmail={currentUserEmail}
          onClose={() => {
            setActiveTarget(null);
            setDrawerDetail(null);
          }}
          onRefresh={refreshActiveDetailAndList}
          onOpenEdit={(detail) =>
            setFormModalState({ open: true, mode: "edit", data: detail })
          }
          onNotify={notify}
        />
      )}

      {/* Modal Konfirmasi Unduh ZIP */}
      {showZipConfirmModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowZipConfirmModal(false);
          }}
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="text-base font-bold text-[#102E50] font-heading">
              {CV_VAULT_COPY.zip.confirmTitle.replace(
                "{count}",
                String(selectedItems.length),
              )}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {CV_VAULT_COPY.zip.confirmBody}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowZipConfirmModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
              >
                {CV_VAULT_COPY.actions.cancel}
              </button>
              <button
                type="button"
                onClick={executeZipDownload}
                className="px-4 py-2 rounded-xl bg-[#102E50] hover:bg-[#0c233d] text-xs font-semibold text-white cursor-pointer"
              >
                {CV_VAULT_COPY.actions.downloadZip}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
