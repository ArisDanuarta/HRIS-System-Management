"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { remindAction } from "@/server/actions/offboarding.actions";
import {
  formatOffboardingDate,
  type OffboardingTypeValue,
} from "./offboarding-labels";
import { OffboardingStatusBadge, OffboardingTypeBadge } from "./status-badge";
import {
  CreateCaseDialog,
  type ActiveEmployeeOption,
} from "./create-case-dialog";

export interface HrCaseListItem {
  id: string;
  type: string;
  status: string;
  managerSkipped: boolean;
  managerObjectionNote: string | null;
  requestedLastDate: string;
  exitAppliedAt: string | null;
  attentionNotifiedAt: string | null;
  daysLeft: number;
  waitingDays: number;
  waitingOnLabel: string;
  employee: {
    id: string;
    fullName: string;
    employeeNo: string;
    departmentName: string | null;
    positionTitle: string | null;
  };
}

export interface HrCaseListProps {
  items: HrCaseListItem[];
  total: number;
  page: number;
  totalPages: number;
  filters: {
    status: string;
    type: string;
    search: string;
    needsAttentionOnly: boolean;
  };
  activeEmployees: ActiveEmployeeOption[];
  minLastDate: string;
  initialOpenCreate?: boolean;
  initialEmployeeId?: string;
  initialType?: OffboardingTypeValue;
}

export function HrCaseList({
  items,
  total,
  page,
  totalPages,
  filters,
  activeEmployees,
  minLastDate,
  initialOpenCreate = false,
  initialEmployeeId = "",
  initialType = "RESIGNATION",
}: HrCaseListProps) {
  const router = useRouter();
  const [searchInput, setSearchInput] = useState(filters.search);
  const [createOpen, setCreateOpen] = useState(initialOpenCreate);
  const [remindingId, setRemindingId] = useState<string | null>(null);
  const [isReminding, startReminding] = useTransition();
  const [toast, setToast] = useState<{ tone: "success" | "error"; message: string } | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(t);
  }, [toast]);

  const navigateWithFilters = (next: Partial<typeof filters> & { page?: number }) => {
    const merged = {
      status: next.status ?? filters.status,
      type: next.type ?? filters.type,
      search: next.search ?? filters.search,
      needsAttentionOnly: next.needsAttentionOnly ?? filters.needsAttentionOnly,
      page: next.page ?? 1,
    };

    const params = new URLSearchParams();
    if (merged.status && merged.status !== "ACTIVE") params.set("status", merged.status);
    if (merged.type && merged.type !== "ALL") params.set("type", merged.type);
    if (merged.search.trim()) params.set("q", merged.search.trim());
    if (merged.needsAttentionOnly) params.set("perluTindakan", "1");
    if (merged.page > 1) params.set("page", String(merged.page));

    const qs = params.toString();
    router.push(qs ? `/offboarding?${qs}` : "/offboarding");
  };

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    navigateWithFilters({ search: searchInput, page: 1 });
  };

  const handleRemind = (caseId: string, empName: string) => {
    setRemindingId(caseId);
    startReminding(async () => {
      const res = await remindAction({ caseId });
      setRemindingId(null);
      if (!res.success) {
        setToast({ tone: "error", message: res.message || "Gagal mengirim pengingat." });
        return;
      }
      setToast({
        tone: "success",
        message: `Pengingat terkirim untuk kasus offboarding ${empName}.`,
      });
    });
  };

  return (
    <div className="max-w-6xl mx-auto w-full space-y-6">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#102E50] tracking-tight">
            Manajemen Offboarding
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            Pantau pengunduran diri, akhir kontrak, dan pensiun pegawai beserta kelengkapan serah
            terima, aset, dan exit interview.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#102E50] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#193d68] cursor-pointer"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Buat kasus</span>
        </button>
      </header>

      {toast && (
        <div
          role={toast.tone === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            toast.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-[#A8281C]"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {toast.tone === "success" ? (
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            )}
            <p className="font-medium">{toast.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup pemberitahuan"
            className="rounded-lg p-1 hover:bg-black/5 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Bilah Filter & Pencarian */}
      <search className="rounded-2xl border border-[#dee9fc] bg-white p-4 space-y-3">
        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <label htmlFor="hr-off-search" className="sr-only">
              Cari nama atau NIP pegawai
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="hr-off-search"
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Cari nama atau NIP pegawai..."
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-base sm:text-sm text-slate-900"
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="hr-off-status" className="sr-only">
              Filter status
            </label>
            <select
              id="hr-off-status"
              value={filters.status}
              onChange={(e) => navigateWithFilters({ status: e.target.value, page: 1 })}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900"
            >
              <option value="ACTIVE">Semua Kasus Aktif</option>
              <option value="ALL">Semua Status (Termasuk Arsip)</option>
              <option value="PENDING_MANAGER">Menunggu Konfirmasi Atasan</option>
              <option value="PENDING_HR">Menunggu Tinjauan HR</option>
              <option value="IN_PROGRESS">Sedang Diproses</option>
              <option value="PENDING_APPROVAL">Menunggu Pengesahan</option>
              <option value="APPROVED">Disahkan</option>
              <option value="COMPLETED">Selesai</option>
              <option value="CANCELLED">Dibatalkan</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="hr-off-type" className="sr-only">
              Filter jenis offboarding
            </label>
            <select
              id="hr-off-type"
              value={filters.type}
              onChange={(e) => navigateWithFilters({ type: e.target.value, page: 1 })}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900"
            >
              <option value="ALL">Semua Jenis</option>
              <option value="RESIGNATION">Mengundurkan Diri</option>
              <option value="CONTRACT_END">Kontrak Berakhir</option>
              <option value="RETIREMENT">Pensiun</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#102E50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#193d68] cursor-pointer"
            >
              Cari
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={filters.needsAttentionOnly}
              onChange={(e) =>
                navigateWithFilters({ needsAttentionOnly: e.target.checked, page: 1 })
              }
              className="h-4 w-4 rounded border-slate-300 text-[#102E50]"
            />
            <span>Tampilkan hanya kasus yang perlu tindakan segera</span>
          </label>

          <p className="text-xs text-slate-500">
            Menampilkan <strong className="text-slate-800">{items.length}</strong> dari{" "}
            <strong className="text-slate-800">{total}</strong> kasus
          </p>
        </div>
      </search>

      {/* Daftar Kasus */}
      {items.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-2">
          <Users className="h-7 w-7 mx-auto text-slate-400" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-800">Tidak ada kasus offboarding</h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Ubah filter pencarian atau klik Buat kasus untuk memulai offboarding baru.
          </p>
        </section>
      ) : (
        <>
          {/* Kartu Mobile (< md) */}
          <div className="space-y-3 md:hidden">
            {items.map((item) => {
              const isOverdue = item.daysLeft < 0 && item.status !== "COMPLETED" && item.status !== "CANCELLED";
              const canRemind = ["PENDING_MANAGER", "IN_PROGRESS", "PENDING_APPROVAL"].includes(item.status);
              const busy = isReminding && remindingId === item.id;
              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-[#dee9fc] bg-white p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <OffboardingStatusBadge status={item.status} />
                    <OffboardingTypeBadge type={item.type} />
                    {item.exitAppliedAt && item.status !== "COMPLETED" && (
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                        Akses dicabut
                      </span>
                    )}
                    {isOverdue && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 text-[11px] font-semibold text-[#A8281C]">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Lewat {Math.abs(item.daysLeft)} hari
                      </span>
                    )}
                  </div>

                  <div>
                    <Link
                      href={`/offboarding/${item.id}`}
                      className="text-base font-bold text-[#102E50] hover:underline"
                    >
                      {item.employee.fullName}
                    </Link>
                    <p className="text-xs text-slate-600">
                      {item.employee.employeeNo} · {item.employee.departmentName ?? "-"}
                    </p>
                  </div>

                  <div className="text-xs text-slate-600 space-y-1">
                    <p className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-[#102E50]" aria-hidden="true" />
                      Terakhir: <strong>{formatOffboardingDate(item.requestedLastDate)}</strong> (
                      {item.daysLeft < 0
                        ? `lewat ${Math.abs(item.daysLeft)} hari`
                        : item.daysLeft === 0
                          ? "hari ini"
                          : `sisa ${item.daysLeft} hari`}
                      )
                    </p>
                    <p>
                      Menunggu: <strong>{item.waitingOnLabel}</strong> ({item.waitingDays} hari)
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    {canRemind && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRemind(item.id, item.employee.fullName)}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>Ingatkan</span>
                      </button>
                    )}
                    <Link
                      href={`/offboarding/${item.id}`}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-xs font-semibold text-white hover:bg-[#193d68]"
                    >
                      <span>Buka kasus</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Tabel Desktop (md+) */}
          <div className="hidden md:block overflow-x-auto rounded-2xl border border-[#dee9fc] bg-white">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-[#f8faff] text-xs font-bold uppercase tracking-wider text-slate-600">
                  <th className="px-4 py-3">Pegawai</th>
                  <th className="px-4 py-3">Jenis & Status</th>
                  <th className="px-4 py-3">Tanggal Terakhir</th>
                  <th className="px-4 py-3">Menunggu</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const isOverdue =
                    item.daysLeft < 0 && item.status !== "COMPLETED" && item.status !== "CANCELLED";
                  const canRemind = [
                    "PENDING_MANAGER",
                    "IN_PROGRESS",
                    "PENDING_APPROVAL",
                  ].includes(item.status);
                  const busy = isReminding && remindingId === item.id;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/offboarding/${item.id}`}
                          className="font-bold text-[#102E50] hover:underline"
                        >
                          {item.employee.fullName}
                        </Link>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {item.employee.employeeNo} · {item.employee.departmentName ?? "-"}
                        </p>
                        {item.managerObjectionNote && (
                          <span className="mt-1 inline-block rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                            Ada catatan keberatan atasan
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 space-y-1.5">
                        <div className="flex flex-wrap gap-1.5">
                          <OffboardingStatusBadge status={item.status} />
                          <OffboardingTypeBadge type={item.type} />
                        </div>
                        {item.exitAppliedAt && item.status !== "COMPLETED" && (
                          <p className="text-[11px] font-semibold text-amber-800">
                            Akses dicabut, menunggu kelengkapan
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">
                          {formatOffboardingDate(item.requestedLastDate)}
                        </p>
                        <p
                          className={`text-xs mt-0.5 font-medium ${
                            isOverdue
                              ? "text-[#A8281C]"
                              : item.daysLeft <= 7
                                ? "text-amber-700"
                                : "text-slate-500"
                          }`}
                        >
                          {item.daysLeft < 0
                            ? `Lewat ${Math.abs(item.daysLeft)} hari`
                            : item.daysLeft === 0
                              ? "Hari terakhir hari ini"
                              : `Sisa ${item.daysLeft} hari`}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-xs sm:text-sm font-medium text-slate-800">
                          {item.waitingOnLabel}
                        </p>
                        <p className="text-xs text-slate-500">{item.waitingDays} hari</p>
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {canRemind && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRemind(item.id, item.employee.fullName)}
                              className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                            >
                              {busy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>Ingatkan</span>
                            </button>
                          )}
                          <Link
                            href={`/offboarding/${item.id}`}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#102E50] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#193d68]"
                          >
                            <span>Detail</span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Paginasi */}
          {totalPages > 1 && (
            <nav
              aria-label="Navigasi halaman daftar offboarding"
              className="flex items-center justify-between gap-2 pt-2"
            >
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => navigateWithFilters({ page: page - 1 })}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Sebelumnya</span>
              </button>
              <span className="text-xs sm:text-sm font-medium text-slate-600">
                Halaman {page} dari {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => navigateWithFilters({ page: page + 1 })}
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              >
                <span>Berikutnya</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </nav>
          )}
        </>
      )}

      <CreateCaseDialog
        open={createOpen}
        employees={activeEmployees}
        minLastDate={minLastDate}
        initialEmployeeId={initialEmployeeId}
        initialType={initialType}
        onClose={() => setCreateOpen(false)}
      />
    </div>
  );
}
