"use client";

import React, { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Plus, Search } from "lucide-react";
import { createCaseForEmployeeAction } from "@/server/actions/offboarding.actions";
import { formatOffboardingDate, type OffboardingTypeValue } from "./offboarding-labels";

export interface ActiveEmployeeOption {
  id: string;
  fullName: string;
  employeeNo: string;
  departmentName: string | null;
}

export interface CreateCaseDialogProps {
  open: boolean;
  employees: ActiveEmployeeOption[];
  minLastDate: string;
  initialEmployeeId?: string;
  initialType?: OffboardingTypeValue;
  onClose: () => void;
  onCreated?: (caseId: string) => void;
}

export function CreateCaseDialog({
  open,
  employees,
  minLastDate,
  initialEmployeeId = "",
  initialType = "RESIGNATION",
  onClose,
  onCreated,
}: CreateCaseDialogProps) {
  const router = useRouter();
  const dialogId = useId();

  const [search, setSearch] = useState("");
  const [employeeId, setEmployeeId] = useState(initialEmployeeId);
  const [type, setType] = useState<OffboardingTypeValue>(initialType);
  const [requestedLastDate, setRequestedLastDate] = useState(minLastDate);
  const [reasonNote, setReasonNote] = useState("");
  const [hasServiceBond, setHasServiceBond] = useState(false);
  const [waiverReason, setWaiverReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, isPending, onClose]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.fullName.toLowerCase().includes(q) ||
        e.employeeNo.toLowerCase().includes(q) ||
        (e.departmentName ?? "").toLowerCase().includes(q),
    );
  }, [employees, search]);

  if (!open) return null;

  const needsWaiver = type === "RESIGNATION" && Boolean(requestedLastDate) && requestedLastDate < minLastDate;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!employeeId) {
      setError("Pilih pegawai terlebih dahulu.");
      return;
    }
    if (!requestedLastDate) {
      setError("Tentukan tanggal terakhir bekerja.");
      return;
    }
    if (reasonNote.trim().length < 5) {
      setError("Tuliskan alasan singkat minimal 5 karakter.");
      return;
    }
    if (needsWaiver && waiverReason.trim().length < 5) {
      setError("Tanggal kurang dari 30 hari: tuliskan alasan pengecualian minimal 5 karakter.");
      return;
    }

    startTransition(async () => {
      const res = await createCaseForEmployeeAction({
        employeeId,
        type,
        requestedLastDate,
        reasonNote: reasonNote.trim(),
        hasServiceBond,
        waiverReason: needsWaiver ? waiverReason.trim() : undefined,
      });

      if (!res.success || !res.data?.id) {
        setError(res.message || "Gagal membuat kasus offboarding. Periksa kembali data.");
        return;
      }

      onClose();
      if (onCreated) {
        onCreated(res.data.id);
      } else {
        router.push(`/offboarding/${res.data.id}`);
        router.refresh();
      }
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={() => {
        if (!isPending) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${dialogId}-title`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
      >
        <div className="space-y-1">
          <h2 id={`${dialogId}-title`} className="font-heading text-lg font-bold text-[#102E50]">
            Buat Kasus Offboarding
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Mulai proses offboarding atas nama karyawan untuk pengunduran diri, kontrak berakhir,
            atau pensiun.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#A8281C]"
            >
              {error}
            </div>
          )}

          {/* Pilih Pegawai */}
          <div className="space-y-2">
            <div className="relative">
              <label htmlFor={`${dialogId}-search`} className="sr-only">
                Cari pegawai
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                id={`${dialogId}-search`}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama atau NIP pegawai..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-base sm:text-sm text-slate-900"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${dialogId}-emp`} className="block text-sm font-semibold text-slate-800">
                Pegawai <span className="text-[#A8281C]" aria-hidden="true">*</span>
              </label>
              <select
                id={`${dialogId}-emp`}
                required
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900"
              >
                <option value="">Pilih pegawai aktif</option>
                {filteredEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName} ({emp.employeeNo}){emp.departmentName ? ` - ${emp.departmentName}` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Jenis & Tanggal */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor={`${dialogId}-type`} className="block text-sm font-semibold text-slate-800">
                Jenis Offboarding <span className="text-[#A8281C]" aria-hidden="true">*</span>
              </label>
              <select
                id={`${dialogId}-type`}
                value={type}
                onChange={(e) => setType(e.target.value as OffboardingTypeValue)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900"
              >
                <option value="RESIGNATION">Mengundurkan Diri</option>
                <option value="CONTRACT_END">Kontrak Berakhir</option>
                <option value="RETIREMENT">Pensiun</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor={`${dialogId}-date`} className="block text-sm font-semibold text-slate-800">
                Tanggal Terakhir Bekerja <span className="text-[#A8281C]" aria-hidden="true">*</span>
              </label>
              <input
                id={`${dialogId}-date`}
                type="date"
                required
                value={requestedLastDate}
                onChange={(e) => setRequestedLastDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900"
              />
            </div>
          </div>

          {needsWaiver && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-950">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                <p>
                  Tanggal yang dipilih lebih cepat dari batas 30 hari ({formatOffboardingDate(minLastDate)}).
                  Sertakan alasan pengecualian tertulis dari HR; atasan akan menerima notifikasi.
                </p>
              </div>
              <label htmlFor={`${dialogId}-waiver`} className="block text-xs font-semibold text-amber-950">
                Alasan Pengecualian 30 Hari <span className="text-[#A8281C]" aria-hidden="true">*</span>
              </label>
              <textarea
                id={`${dialogId}-waiver`}
                rows={2}
                required
                value={waiverReason}
                onChange={(e) => setWaiverReason(e.target.value)}
                placeholder="Contoh: Disepakati bersama pimpinan karena kondisi kesehatan mendesak."
                className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900"
              />
            </div>
          )}

          {/* Alasan Singkat */}
          <div className="space-y-1">
            <label htmlFor={`${dialogId}-reason`} className="block text-sm font-semibold text-slate-800">
              Alasan / Keterangan Singkat <span className="text-[#A8281C]" aria-hidden="true">*</span>
            </label>
            <textarea
              id={`${dialogId}-reason`}
              rows={3}
              required
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              placeholder="Contoh: PKWT berakhir pada akhir bulan dan tidak diperpanjang."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base sm:text-sm text-slate-900"
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={hasServiceBond}
              onChange={(e) => setHasServiceBond(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-[#102E50]"
            />
            <span>Pegawai memiliki ikatan dinas yang perlu diperiksa</span>
          </label>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isPending}
              onClick={onClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Buat kasus</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
