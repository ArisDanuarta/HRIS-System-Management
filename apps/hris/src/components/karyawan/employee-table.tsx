"use client";

import React, { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { formatDate, resolveEmployeeContactEmail, normalizeOptionalEmail } from "@pspk/shared";
import {
  Eye,
  Edit,
  UserX,
  UserCheck,
  AlertCircle,
  Users,
  ChevronLeft,
  ChevronRight,
  Clock,
  MoreHorizontal,
  ArrowUp,
  ArrowDown,
  ChevronsUpDown,
} from "lucide-react";
import { StatusBadge, ContractTypeBadge } from "./status-badge";
import { EmployeeAvatar } from "./employee-avatar";
import {
  deleteEmployeeAction,
  reactivateEmployeeAction,
} from "@/server/actions/employee.actions";

export interface EmployeeListItem {
  id: string;
  employeeNo: string;
  fullName: string;
  nickname: string | null;
  workEmail: string | null;
  personalEmail?: string | null;
  phone: string | null;
  photoKey: string | null;
  gender?: string | null;
  status: string;
  exitLabel?: string | null;
  activeOffboardingCaseId?: string | null;
  joinDate: Date;
  endDate: Date | null;
  currentDepartment: { id: string; name: string } | null;
  currentPosition: { id: string; title: string } | null;
  manager: { id: string; fullName: string } | null;
  activeContract: {
    id: string;
    type: string;
    startDate: Date;
    endDate: Date | null;
    baseSalary?: number | null;
    employmentTypeMaster?: { id: string; name: string; code: string } | null;
  } | null;
  isExpiringSoon: boolean;
  daysUntilExpiry: number | null;
}

interface EmployeeTableProps {
  items: EmployeeListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  canManageEmployees?: boolean;
}

const PAGE_SIZES = [10, 25, 50];
const isInactive = (status: string) => status === "TERMINATED" || status === "RESIGNED";

/* -------------------------------------------------------------------------- */
/*  URL helper (sort, page, page size semuanya lewat query string)            */
/* -------------------------------------------------------------------------- */
function useQueryNav() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const setParams = (updates: Record<string, string | null>, resetPage = true) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(updates).forEach(([key, value]) => {
      if (!value) params.delete(key);
      else params.set(key, value);
    });
    if (resetPage) params.delete("page");
    startTransition(() => router.push(`${pathname}?${params.toString()}`));
  };

  return { searchParams, setParams, isPending };
}
type Nav = ReturnType<typeof useQueryNav>;

/* -------------------------------------------------------------------------- */
/*  Header kolom yang bisa di-sort (klik: naik → turun → reset)               */
/* -------------------------------------------------------------------------- */
function SortHeader({ label, field, nav }: { label: string; field: string; nav: Nav }) {
  const active = nav.searchParams.get("sort") === field;
  const dir = nav.searchParams.get("dir") === "desc" ? "desc" : "asc";
  const next = !active ? "asc" : dir === "asc" ? "desc" : null;
  const Icon = !active ? ChevronsUpDown : dir === "asc" ? ArrowUp : ArrowDown;

  return (
    <th
      className="py-3 px-4"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={() => nav.setParams({ sort: next ? field : null, dir: next })}
        className={`inline-flex items-center gap-1 uppercase tracking-wider font-bold cursor-pointer hover:text-[#102E50] transition-colors ${
          active ? "text-[#102E50]" : ""
        }`}
      >
        {label}
        <Icon className={`w-3 h-3 ${active ? "" : "opacity-40"}`} />
      </button>
    </th>
  );
}

/* -------------------------------------------------------------------------- */
/*  Menu "⋯" (fixed-position supaya tidak terpotong overflow tabel)           */
/* -------------------------------------------------------------------------- */
function RowActionsMenu({
  emp,
  onDeactivate,
  onReactivate,
}: {
  emp: EmployeeListItem;
  onDeactivate: (e: EmployeeListItem) => void;
  onReactivate: (e: EmployeeListItem) => void;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const close = () => setPos(null);

  useEffect(() => {
    if (!pos) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-row-menu]")) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);

  const toggle = () => {
    if (pos) return close();
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
  };

  const itemClass =
    "w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-left transition-colors cursor-pointer";

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        data-row-menu
        onClick={toggle}
        aria-label={`Aksi lainnya untuk ${emp.fullName}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(pos)}
        className="p-1.5 rounded-lg text-slate-500 hover:text-[#102E50] hover:bg-slate-100 transition-colors cursor-pointer"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>

      {pos && (
        <div
          data-row-menu
          role="menu"
          style={{ top: pos.top, right: pos.right }}
          className="fixed z-40 w-48 py-1 bg-white rounded-lg border border-slate-200 shadow-lg animate-in fade-in duration-100"
        >
          <Link
            href={`/karyawan/${emp.id}/ubah`}
            role="menuitem"
            onClick={close}
            className={`${itemClass} text-slate-700 hover:bg-slate-50`}
          >
            <Edit className="w-3.5 h-3.5 text-slate-500" />
            Ubah Data
          </Link>
          <div className="my-1 border-t border-slate-100" />
          {isInactive(emp.status) ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                onReactivate(emp);
              }}
              className={`${itemClass} text-emerald-700 hover:bg-emerald-50`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              Aktifkan Kembali
            </button>
          ) : emp.activeOffboardingCaseId ? (
            <Link
              href={`/offboarding/${emp.activeOffboardingCaseId}`}
              role="menuitem"
              onClick={close}
              className={`${itemClass} text-amber-800 hover:bg-amber-50`}
            >
              <Clock className="w-3.5 h-3.5" />
              Offboarding Berjalan
            </Link>
          ) : (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                onDeactivate(emp);
              }}
              className={`${itemClass} text-[#A8281C] hover:bg-red-50`}
            >
              <UserX className="w-3.5 h-3.5" />
              Nonaktifkan
            </button>
          )}
        </div>
      )}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Sel kontrak: tipe + tanggal berakhir + sisa hari                          */
/* -------------------------------------------------------------------------- */
function ContractCell({ emp }: { emp: EmployeeListItem }) {
  const contract = emp.activeContract;
  if (!contract) {
    return <span className="text-xs text-slate-400 italic">Tidak ada kontrak aktif</span>;
  }
  return (
    <div className="flex flex-col gap-1 items-start">
      <ContractTypeBadge type={contract.type} label={contract.employmentTypeMaster?.name} />
      {contract.endDate ? (
        <span className="text-[11px] text-slate-500">s.d. {formatDate(contract.endDate)}</span>
      ) : (
        <span className="text-[11px] text-slate-400">Tanpa batas waktu</span>
      )}
      {emp.isExpiringSoon && (
        <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-[#805600] border border-amber-300">
          <Clock className="w-3 h-3" />
          <span>Sisa {emp.daysUntilExpiry} hari</span>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Dialog konfirmasi (satu komponen untuk nonaktifkan & aktifkan kembali)    */
/* -------------------------------------------------------------------------- */
const TONES = {
  danger: {
    icon: "bg-red-100 text-[#A8281C]",
    note: "bg-amber-50 border-amber-200 text-amber-900",
    button: "bg-[#A8281C] hover:bg-[#851e14]",
    Icon: AlertCircle,
  },
  success: {
    icon: "bg-emerald-100 text-emerald-600",
    note: "bg-emerald-50 border-emerald-200 text-emerald-900",
    button: "bg-emerald-600 hover:bg-emerald-700",
    Icon: UserCheck,
  },
} as const;

function ConfirmDialog({
  tone,
  title,
  subtitle,
  question,
  note,
  confirmLabel,
  loading,
  onCancel,
  onConfirm,
}: {
  tone: keyof typeof TONES;
  title: string;
  subtitle: string;
  question: React.ReactNode;
  note: React.ReactNode;
  confirmLabel: string;
  loading: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = TONES[tone];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !loading && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loading, onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200"
      onMouseDown={(e) => e.target === e.currentTarget && !loading && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl border border-slate-200 flex flex-col gap-4"
      >
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${t.icon}`}>
            <t.Icon className="w-5 h-5" />
          </div>
          <div className="flex flex-col">
            <h3 className="text-base font-bold text-slate-900 font-heading">{title}</h3>
            <span className="text-xs text-slate-500">{subtitle}</span>
          </div>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">{question}</p>
        <div className={`p-3 border rounded-lg text-xs leading-relaxed ${t.note}`}>{note}</div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 rounded-lg text-xs font-semibold text-white transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50 ${t.button}`}
          >
            {loading ? "Memproses…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Komponen utama                                                            */
/* -------------------------------------------------------------------------- */
export function EmployeeTable({
  items,
  total,
  page,
  pageSize,
  totalPages,
  canManageEmployees = true,
}: EmployeeTableProps) {
  const router = useRouter();
  const nav = useQueryNav();
  const [selectedForDelete, setSelectedForDelete] = useState<EmployeeListItem | null>(null);
  const [selectedForReactivate, setSelectedForReactivate] = useState<EmployeeListItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isReactivating, setIsReactivating] = useState(false);

  const goToPage = (p: number) => {
    if (p < 1 || p > totalPages) return;
    nav.setParams({ page: String(p) }, false);
  };

  const confirmDelete = async () => {
    if (!selectedForDelete) return;
    setIsDeleting(true);
    setActionError(null);
    const res = await deleteEmployeeAction(selectedForDelete.id);
    setIsDeleting(false);
    if (res.ok) {
      setSelectedForDelete(null);
      router.refresh();
    } else {
      setActionError(res.error || "Gagal menonaktifkan pegawai.");
      setSelectedForDelete(null);
    }
  };

  const confirmReactivate = async () => {
    if (!selectedForReactivate) return;
    setIsReactivating(true);
    setActionError(null);
    const res = await reactivateEmployeeAction(selectedForReactivate.id);
    setIsReactivating(false);
    if (res.ok) {
      setSelectedForReactivate(null);
      router.refresh();
    } else {
      setActionError(res.error || "Gagal mengaktifkan kembali pegawai.");
      setSelectedForReactivate(null);
    }
  };

  const startRecord = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endRecord = Math.min(page * pageSize, total);

  // Nomor halaman: 1 … (page-1) page (page+1) … last
  const pageNumbers: (number | "gap")[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 1) {
      const last = pageNumbers[pageNumbers.length - 1];
      if (typeof last === "number" && p - last > 1) pageNumbers.push("gap");
      pageNumbers.push(p);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {actionError && (
        <div
          role="alert"
          className="p-3 bg-red-50 border border-red-200 text-[#A8281C] text-sm rounded-lg flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
        {items.length === 0 ? (
          <div className="py-16 text-center">
            <div className="flex flex-col items-center justify-center gap-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                <Users className="w-6 h-6" />
              </div>
              <div className="flex flex-col gap-1 max-w-sm">
                <span className="font-semibold text-slate-800">Tidak Ada Data Pegawai</span>
                <span className="text-xs text-slate-500">
                  Tidak ditemukan pegawai yang cocok dengan filter atau kata kunci pencarian Anda.
                </span>
              </div>
              <Link
                href="/karyawan"
                className="mt-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#102E50] bg-[#102E50]/5 hover:bg-[#102E50]/10 transition-colors"
              >
                Reset semua filter
              </Link>
            </div>
          </div>
        ) : (
          <div className={`transition-opacity ${nav.isPending ? "opacity-60" : ""}`}>
            {/* ----------------------- Mobile (< 640px) ----------------------- */}
            <div className="md:hidden divide-y divide-slate-100">
              {items.map((emp) => {
                const inactive = isInactive(emp.status);
                return (
                  <div
                    key={emp.id}
                    className={`p-4 flex flex-col gap-3 ${inactive ? "bg-slate-50/60" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className={`flex items-center gap-2.5 min-w-0 ${inactive ? "opacity-60" : ""}`}>
                        <EmployeeAvatar
                          photoKey={emp.photoKey}
                          name={emp.fullName}
                          gender={emp.gender}
                          sizeClassName="w-10 h-10"
                          roundedClassName="rounded-full"
                          textClassName="text-xs"
                        />
                        <div className="flex flex-col min-w-0">
                          <Link
                            href={`/karyawan/${emp.id}`}
                            className="font-bold text-slate-900 hover:text-[#102E50] transition-colors truncate text-sm"
                          >
                            {emp.fullName}
                          </Link>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[11px] text-slate-500 truncate">
                              {resolveEmployeeContactEmail(emp) || "-"}
                            </span>
                            {!normalizeOptionalEmail(emp.workEmail) &&
                              normalizeOptionalEmail(emp.personalEmail) && (
                                <span className="shrink-0 text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                  Pribadi
                                </span>
                              )}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <StatusBadge status={emp.status} labelOverride={emp.exitLabel} size="sm" />
                        {emp.activeOffboardingCaseId && (
                          <Link
                            href={`/offboarding/${emp.activeOffboardingCaseId}`}
                            className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                          >
                            Offboarding berjalan
                          </Link>
                        )}
                      </div>
                    </div>

                    <div
                      className={`grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs ${
                        inactive ? "opacity-60" : ""
                      }`}
                    >
                      <div>
                        <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                          Jabatan & Divisi
                        </span>
                        <span className="font-semibold text-slate-800 block truncate">
                          {emp.currentPosition?.title || "-"}
                        </span>
                        <span className="text-[10px] text-slate-500 block truncate">
                          {emp.currentDepartment?.name || "-"}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-semibold text-slate-400 block">
                          NIP & Masa Kerja
                        </span>
                        <span className="font-mono font-bold text-slate-800 block">{emp.employeeNo}</span>
                        <span className="text-[10px] text-slate-500 block">
                          Mulai {formatDate(emp.joinDate)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-2 flex-wrap">
                      <ContractCell emp={emp} />
                      <span className="text-[11px] text-slate-400">
                        Atasan: {emp.manager ? emp.manager.fullName : "Direksi"}
                      </span>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                      <Link
                        href={`/karyawan/${emp.id}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#102E50] bg-[#102E50]/5 hover:bg-[#102E50]/10 rounded-lg transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Lihat Profil</span>
                      </Link>
                      {canManageEmployees && (
                        <>
                          <Link
                            href={`/karyawan/${emp.id}/ubah`}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            <span>Ubah</span>
                          </Link>
                          {inactive ? (
                            <button
                              type="button"
                              onClick={() => setSelectedForReactivate(emp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Aktifkan</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSelectedForDelete(emp)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              <span>Nonaktifkan</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* ----------------------- Desktop (>= 640px) ----------------------- */}
            <div className="hidden md:block overflow-x-auto min-h-[300px]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600 select-none">
                    <SortHeader label="Pegawai" field="name" nav={nav} />
                    <SortHeader label="NIP & Mulai Kerja" field="joinDate" nav={nav} />
                    <th className="py-3 px-4">Posisi & Divisi</th>
                    <th className="py-3 px-4">Atasan Langsung</th>
                    <SortHeader label="Status" field="status" nav={nav} />
                    <th className="py-3 px-4">Kontrak</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {items.map((emp) => {
                    const inactive = isInactive(emp.status);
                    const dim = inactive ? "opacity-60" : "";
                    return (
                      <tr
                        key={emp.id}
                        className={`transition-colors duration-150 group hover:bg-slate-50/70 ${
                          inactive ? "bg-slate-50/50" : ""
                        }`}
                      >
                        {/* Pegawai (garis amber di kiri jika kontrak hampir habis) */}
                        <td
                          className={`py-3.5 px-4 ${
                            emp.isExpiringSoon ? "shadow-[inset_3px_0_0_0_#F2AF3E]" : ""
                          }`}
                        >
                          <div className={`flex items-center gap-3 ${dim}`}>
                            <EmployeeAvatar
                              photoKey={emp.photoKey}
                              name={emp.fullName}
                              gender={emp.gender}
                              sizeClassName="w-9 h-9"
                              roundedClassName="rounded-full"
                              textClassName="text-xs"
                            />
                            <div className="flex flex-col min-w-0">
                              <Link
                                href={`/karyawan/${emp.id}`}
                                title={emp.fullName}
                                className="font-semibold text-slate-900 hover:text-[#102E50] transition-colors truncate max-w-[220px] group-hover:underline"
                              >
                                {emp.fullName}
                              </Link>
                              <div className="flex items-center gap-1.5 min-w-0 max-w-[240px]">
                                <span
                                  title={resolveEmployeeContactEmail(emp) ?? undefined}
                                  className="text-xs text-slate-500 truncate"
                                >
                                  {resolveEmployeeContactEmail(emp) || "-"}
                                </span>
                                {!normalizeOptionalEmail(emp.workEmail) &&
                                  normalizeOptionalEmail(emp.personalEmail) && (
                                    <span className="shrink-0 text-[9px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                      Pribadi
                                    </span>
                                  )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className={`py-3.5 px-4 font-mono text-xs ${dim}`}>
                          <div className="flex flex-col">
                            <span className="font-bold text-slate-800 tracking-tight">{emp.employeeNo}</span>
                            <span className="text-[11px] text-slate-500">{formatDate(emp.joinDate)}</span>
                          </div>
                        </td>

                        <td className={`py-3.5 px-4 ${dim}`}>
                          <div className="flex flex-col">
                            <span
                              title={emp.currentPosition?.title}
                              className="font-medium text-slate-800 text-xs truncate max-w-[240px]"
                            >
                              {emp.currentPosition?.title || "-"}
                            </span>
                            <span
                              title={emp.currentDepartment?.name}
                              className="text-[11px] text-slate-500 truncate max-w-[240px]"
                            >
                              {emp.currentDepartment?.name || "-"}
                            </span>
                          </div>
                        </td>

                        <td className={`py-3.5 px-4 text-xs text-slate-600 ${dim}`}>
                          {emp.manager ? (
                            <span
                              title={emp.manager.fullName}
                              className="font-medium text-slate-800 truncate block max-w-[150px]"
                            >
                              {emp.manager.fullName}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Direksi / Mandiri</span>
                          )}
                        </td>

                        {/* Status: sengaja tidak di-dim agar tetap jelas */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={emp.status} labelOverride={emp.exitLabel} size="sm" />
                            {emp.activeOffboardingCaseId && (
                              <Link
                                href={`/offboarding/${emp.activeOffboardingCaseId}`}
                                className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100"
                              >
                                Offboarding berjalan
                              </Link>
                            )}
                          </div>
                        </td>

                        <td className={`py-3.5 px-4 ${dim}`}>
                          <ContractCell emp={emp} />
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-1">
                            <Link
                              href={`/karyawan/${emp.id}`}
                              className="p-1.5 rounded-lg text-slate-600 hover:text-[#102E50] hover:bg-slate-100 transition-colors"
                              title="Lihat Detail Profil"
                              aria-label={`Lihat profil ${emp.fullName}`}
                            >
                              <Eye className="w-4 h-4" />
                            </Link>
                            {canManageEmployees && (
                              <RowActionsMenu
                                emp={emp}
                                onDeactivate={setSelectedForDelete}
                                onReactivate={setSelectedForReactivate}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ----------------------------- Pagination ----------------------------- */}
        {total > 0 && (
          <div className="px-4 py-3 bg-slate-50/60 border-t border-slate-200 flex flex-col lg:flex-row items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex items-center gap-4 flex-wrap justify-center">
              <div>
                Menampilkan <span className="font-bold text-slate-800">{startRecord}</span>–
                <span className="font-bold text-slate-800">{endRecord}</span> dari{" "}
                <span className="font-bold text-slate-800">{total}</span> pegawai
              </div>
              <label className="flex items-center gap-1.5">
                <span>Baris:</span>
                <select
                  value={pageSize}
                  onChange={(e) =>
                    nav.setParams({ size: e.target.value === "10" ? null : e.target.value })
                  }
                  className="bg-white border border-slate-300 rounded-md px-1.5 py-1 font-semibold text-slate-800 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#102E50]"
                >
                  {PAGE_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => goToPage(page - 1)}
                disabled={page <= 1 || nav.isPending}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-medium hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sebelumnya</span>
              </button>

              {pageNumbers.map((p, i) =>
                p === "gap" ? (
                  <span key={`gap-${i}`} className="px-1 text-slate-400">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    onClick={() => goToPage(p)}
                    disabled={nav.isPending}
                    aria-current={p === page ? "page" : undefined}
                    className={`min-w-8 px-2 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                      p === page
                        ? "bg-[#102E50] text-white"
                        : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {p}
                  </button>
                ),
              )}

              <button
                type="button"
                onClick={() => goToPage(page + 1)}
                disabled={page >= totalPages || nav.isPending}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-medium hover:bg-slate-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <span className="hidden sm:inline">Berikutnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {selectedForDelete && (
        <ConfirmDialog
          tone="danger"
          title="Konfirmasi Nonaktifkan Pegawai"
          subtitle="Tindakan ini memerlukan perhatian khusus"
          question={
            <>
              Apakah Anda yakin ingin menonaktifkan pegawai{" "}
              <strong className="text-slate-900">{selectedForDelete.fullName}</strong> (
              {selectedForDelete.employeeNo})?
            </>
          }
          note={
            <>
              Status akan diubah menjadi <strong>Nonaktif / Selesai</strong>, seluruh kontrak aktif
              dihentikan, dan akses akun pengguna terkait dinonaktifkan. Seluruh riwayat tetap
              diarsipkan di sistem.
            </>
          }
          confirmLabel="Nonaktifkan Pegawai"
          loading={isDeleting}
          onCancel={() => setSelectedForDelete(null)}
          onConfirm={confirmDelete}
        />
      )}

      {selectedForReactivate && (
        <ConfirmDialog
          tone="success"
          title="Konfirmasi Aktifkan Kembali Pegawai"
          subtitle="Kembalikan status pegawai menjadi aktif"
          question={
            <>
              Apakah Anda yakin ingin mengaktifkan kembali pegawai{" "}
              <strong className="text-slate-900">{selectedForReactivate.fullName}</strong> (
              {selectedForReactivate.employeeNo})?
            </>
          }
          note={
            <>
              Status akan diubah menjadi <strong>Aktif</strong>, status kontrak terakhir dipulihkan,
              dan hak akses login akun pengguna terkait diaktifkan kembali.
            </>
          }
          confirmLabel="Aktifkan Kembali Pegawai"
          loading={isReactivating}
          onCancel={() => setSelectedForReactivate(null)}
          onConfirm={confirmReactivate}
        />
      )}
    </div>
  );
}