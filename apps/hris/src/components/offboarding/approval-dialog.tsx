"use client";

import React, { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Search, ShieldCheck } from "lucide-react";
import { submitApprovalAction } from "@/server/actions/offboarding.actions";
import type { FinalApproverCandidate } from "@/server/queries/offboarding.queries";

export interface ApprovalDialogProps {
  open: boolean;
  caseId: string;
  employeeName: string;
  candidates: FinalApproverCandidate[];
  defaultApproverId: string | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const TIER_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: "Pimpinan & Tata Kelola (Rekomendasi Utama)",
  2: "Pimpinan Unit Tertinggi",
  3: "Kepala Unit / Divisi",
  4: "Pegawai Aktif Lainnya",
};

export function ApprovalDialog({
  open,
  caseId,
  employeeName,
  candidates,
  defaultApproverId,
  onClose,
  onSuccess,
}: ApprovalDialogProps) {
  const router = useRouter();
  const dialogId = useId();

  const initialApprover =
    defaultApproverId && candidates.some((c) => c.id === defaultApproverId)
      ? defaultApproverId
      : (candidates[0]?.id ?? "");

  const [mode, setMode] = useState<"DELEGATED" | "HR_DIRECT">("DELEGATED");
  const [finalApproverId, setFinalApproverId] = useState<string>(initialApprover);
  const [notifyEmployeeId, setNotifyEmployeeId] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [note, setNote] = useState("");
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

  const filteredCandidates = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.employeeNo.toLowerCase().includes(q) ||
        (c.departmentName ?? "").toLowerCase().includes(q) ||
        (c.positionTitle ?? "").toLowerCase().includes(q),
    );
  }, [candidates, searchTerm]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (mode === "DELEGATED" && !finalApproverId) {
      setError("Pilih pejabat atau pegawai yang ditunjuk sebagai pengesah akhir.");
      return;
    }

    startTransition(async () => {
      const payload =
        mode === "DELEGATED"
          ? {
              caseId,
              mode: "DELEGATED" as const,
              finalApproverId,
              note: note.trim() || undefined,
            }
          : {
              caseId,
              mode: "HR_DIRECT" as const,
              note: note.trim() || undefined,
              notifyEmployeeId: notifyEmployeeId || null,
            };

      const res = await submitApprovalAction(payload);
      if (!res.success) {
        setError(res.message || "Gagal memproses pengesahan. Periksa kembali kesiapan kasus.");
        return;
      }

      onSuccess(
        mode === "DELEGATED"
          ? "Kasus dikirim kepada pengesah akhir yang ditunjuk."
          : "Kasus offboarding telah disahkan langsung oleh HR.",
      );
      onClose();
      router.refresh();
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
            Pengesahan Offboarding
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Pilih metode pengesahan untuk kasus <strong className="text-slate-900">{employeeName}</strong>.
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

          {/* Mode Radio */}
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Cara Pengesahan
            </legend>

            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                mode === "DELEGATED"
                  ? "border-[#102E50] bg-[#f8faff]"
                  : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <input
                type="radio"
                name="approvalMode"
                value="DELEGATED"
                checked={mode === "DELEGATED"}
                onChange={() => setMode("DELEGATED")}
                className="mt-1 h-4 w-4 text-[#102E50]"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Minta pengesahan pimpinan / pejabat (Disarankan)
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Menu Persetujuan Offboarding akan tampil otomatis di akun orang yang Anda pilih.
                </p>
              </div>
            </label>

            <label
              className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                mode === "HR_DIRECT"
                  ? "border-[#102E50] bg-[#f8faff]"
                  : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <input
                type="radio"
                name="approvalMode"
                value="HR_DIRECT"
                checked={mode === "HR_DIRECT"}
                onChange={() => setMode("HR_DIRECT")}
                className="mt-1 h-4 w-4 text-[#102E50]"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900">Sahkan langsung oleh HR</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Kasus langsung berstatus Disahkan tanpa menunggu persetujuan tambahan.
                </p>
              </div>
            </label>
          </fieldset>

          {mode === "DELEGATED" ? (
            <div className="space-y-2.5">
              <div className="relative">
                <label htmlFor={`${dialogId}-search`} className="sr-only">
                  Cari kandidat pengesah
                </label>
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id={`${dialogId}-search`}
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari nama, NIP, atau jabatan pengesah..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${dialogId}-approver`}
                  className="block text-sm font-semibold text-slate-800"
                >
                  Pilih Pengesah Akhir <span className="text-[#A8281C]" aria-hidden="true">*</span>
                </label>
                <select
                  id={`${dialogId}-approver`}
                  required
                  value={finalApproverId}
                  onChange={(e) => setFinalApproverId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900"
                >
                  <option value="">Pilih pegawai pengesah</option>
                  {([1, 2, 3, 4] as const).map((tier) => {
                    const group = filteredCandidates.filter((c) => c.recommendationTier === tier);
                    if (group.length === 0) return null;
                    return (
                      <optgroup key={tier} label={TIER_LABELS[tier]}>
                        {group.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.fullName} ({c.positionTitle ?? c.departmentName ?? c.employeeNo})
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
                <p>
                  Pengesahan langsung oleh HR akan tercatat sebagai{" "}
                  <strong>Disahkan langsung oleh HR</strong> dan tidak memuat tanda tangan pimpinan
                  pada formulir Exit Clearance.
                </p>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={`${dialogId}-notify`}
                  className="block text-sm font-semibold text-slate-800"
                >
                  Beri Tahu Pimpinan / Pegawai (Opsional)
                </label>
                <select
                  id={`${dialogId}-notify`}
                  value={notifyEmployeeId}
                  onChange={(e) => setNotifyEmployeeId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm text-slate-900"
                >
                  <option value="">Tidak perlu mengirim pemberitahuan tambahan</option>
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.positionTitle ?? c.employeeNo})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor={`${dialogId}-note`} className="block text-sm font-semibold text-slate-800">
              Catatan (Opsional)
            </label>
            <textarea
              id={`${dialogId}-note`}
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Catatan singkat untuk riwayat pengesahan."
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30"
            />
          </div>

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
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {mode === "DELEGATED" ? "Kirim ke pengesah" : "Sahkan langsung"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
