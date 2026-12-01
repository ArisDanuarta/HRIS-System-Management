"use client";

import React, { useTransition } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Search, RotateCcw, Filter, Building2 } from "lucide-react";

interface DepartmentOption {
  id: string;
  name: string;
}

interface EmployeeFilterBarProps {
  departments: DepartmentOption[];
  currentSearch?: string;
  currentDepartmentId?: string;
  currentStatus?: string;
  currentType?: string;
  isTeamView?: boolean;
  departmentName?: string;
}

export function EmployeeFilterBar({
  departments,
  currentSearch = "",
  currentDepartmentId = "ALL",
  currentStatus = "ALL",
  currentType = "ALL",
  isTeamView = false,
  departmentName,
}: EmployeeFilterBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [searchTerm, setSearchTerm] = React.useState(currentSearch);
  const skipDebounce = React.useRef(false);

  const applyFilters = (updates: Record<string, string | null>) => {
    const params = new URLSearchParams(searchParams.toString());

    Object.entries(updates).forEach(([key, value]) => {
      if (!value || value === "ALL") {
        params.delete(key);
      } else {
        params.set(key, value);
      }
    });

    // Reset to page 1 when filtering
    params.delete("page");

    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  React.useEffect(() => {
    if (skipDebounce.current) {
      skipDebounce.current = false;
      return;
    }
    if (searchTerm.trim() === currentSearch) return;
    const t = setTimeout(() => applyFilters({ search: searchTerm.trim() }), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyFilters({ search: searchTerm.trim() });
  };

  const handleReset = () => {
    if (searchTerm !== "") skipDebounce.current = true;
    setSearchTerm("");
    const params = new URLSearchParams();
    if (searchParams.get("view")) {
      params.set("view", searchParams.get("view")!);
    }
    const query = params.toString() ? `?${params.toString()}` : "";
    startTransition(() => {
      router.push(`${pathname}${query}`);
    });
  };

  const hasActiveFilters =
    Boolean(searchParams.get("search")) ||
    Boolean(searchParams.get("dept")) ||
    Boolean(searchParams.get("status")) ||
    Boolean(searchParams.get("type")) ||
    Boolean(searchParams.get("expiring"));

  return (
    <div className="bg-white rounded-xl border border-slate-200/80 p-3.5 shadow-xs flex flex-col gap-3 w-full min-w-0 max-w-full">
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 w-full min-w-0">
        {/* Search Bar */}
        <form onSubmit={handleSearchSubmit} className="relative flex-1 min-w-0 lg:min-w-[280px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              isTeamView
                ? "Cari anggota tim berdasarkan nama, NIP, atau email..."
                : "Cari berdasarkan nama, NIP, atau email pegawai..."
            }
            className="w-full pl-10 pr-20 py-2 text-sm bg-slate-50/70 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#102E50] focus:border-transparent transition-all"
          />
          <button
            type="submit"
            disabled={isPending}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3 py-1 bg-[#102E50] text-white text-xs font-semibold rounded-md hover:bg-[#0c233d] transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50"
          >
            {isPending ? "Mencari..." : "Cari"}
          </button>
        </form>

        {/* Filter Dropdowns */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-semibold pl-1 pr-1 shrink-0">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span>Filter:</span>
          </div>

          {/* Department Filter: Tampilkan badge terkunci pada mode tim */}
          {isTeamView ? (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-[#102E50]/5 border border-[#102E50]/15 text-xs text-[#102E50] font-semibold max-w-full min-w-0">
              <Building2 className="w-3.5 h-3.5 text-[#F2AF3E] shrink-0" />
              <span className="truncate">{departmentName || "Divisi Saya"}</span>
            </div>
          ) : (
            <select
              value={currentDepartmentId || "ALL"}
              onChange={(e) => applyFilters({ dept: e.target.value })}
              className="w-full sm:w-auto sm:max-w-[260px] text-xs bg-slate-50/70 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50] font-medium max-w-full truncate cursor-pointer"
            >
              <option value="ALL">Semua Divisi / Departemen</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          )}

          {/* Status Filter */}
          <select
            value={currentStatus || "ALL"}
            onChange={(e) => applyFilters({ status: e.target.value })}
            className="flex-1 sm:flex-none text-xs bg-slate-50/70 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50] font-medium max-w-full truncate cursor-pointer"
          >
            <option value="ALL">Semua Status</option>
            <option value="CURRENT">Masih Bekerja (Aktif + Percobaan + Cuti)</option>
            <option value="ACTIVE">Aktif</option>
            <option value="PROBATION">Masa Percobaan</option>
            <option value="ON_LEAVE">Sedang Cuti</option>
            <option value="RESIGNED">Mengundurkan Diri</option>
            <option value="TERMINATED">Nonaktif / Berhenti</option>
            <option value="INACTIVE">Semua Nonaktif (Resign + Berhenti)</option>
          </select>

          {/* Contract Type Filter */}
          <select
            value={currentType || "ALL"}
            onChange={(e) => applyFilters({ type: e.target.value })}
            className="flex-1 sm:flex-none text-xs bg-slate-50/70 border border-slate-200 rounded-lg px-2.5 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50] font-medium max-w-full truncate cursor-pointer"
          >
            <option value="ALL">Semua Tipe Kontrak</option>
            <option value="PERMANENT">Pegawai Tetap</option>
            <option value="FIXED_TERM">PKWT Riset</option>
            <option value="PART_TIME_PROJECT">Proyek / Paruh Waktu</option>
          </select>

          {/* Reset Filters */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-[#A8281C] hover:bg-red-50 rounded-lg transition-colors cursor-pointer shrink-0"
              title="Reset semua filter"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
