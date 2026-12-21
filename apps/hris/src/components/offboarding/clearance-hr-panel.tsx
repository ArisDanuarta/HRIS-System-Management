"use client";

import React, { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Laptop,
  Loader2,
  MinusCircle,
  PackageCheck,
  Plus,
  Shield,
} from "lucide-react";
import {
  addManualClearanceItemAction,
  confirmClearanceAction,
  markClearanceNotApplicableAction,
  returnAssetClearanceAction,
} from "@/server/actions/offboarding.actions";
import {
  clearanceSourceLabel,
  clearanceStatusLabel,
  formatOffboardingDateTime,
} from "./offboarding-labels";
import type { ClearanceItemRow } from "./clearance-list";

export interface ClearanceHrPanelProps {
  caseId: string;
  items: ClearanceItemRow[];
  canManage: boolean;
  onNotify: (tone: "success" | "error", message: string) => void;
}

export function ClearanceHrPanel({
  caseId,
  items,
  canManage,
  onNotify,
}: ClearanceHrPanelProps) {
  const router = useRouter();
  const dialogId = useId();

  // Tambah item manual
  const [showAddForm, setShowAddForm] = useState(false);
  const [manualTitle, setManualTitle] = useState("");
  const [manualDetail, setManualDetail] = useState("");
  const [manualResponsible, setManualResponsible] = useState<"HR" | "IT">("HR");
  const [manualError, setManualError] = useState<string | null>(null);

  // Dialog pengembalian aset (Opsi B)
  const [assetItem, setAssetItem] = useState<ClearanceItemRow | null>(null);
  const [conditionIn, setConditionIn] = useState("Baik, lengkap");
  const [nextStatus, setNextStatus] = useState<"IN_STOCK" | "MAINTENANCE" | "LOST">("IN_STOCK");
  const [assetNote, setAssetNote] = useState("");
  const [assetError, setAssetError] = useState<string | null>(null);

  // Dialog tidak berlaku (N/A) dengan alasan
  const [naItem, setNaItem] = useState<ClearanceItemRow | null>(null);
  const [naReason, setNaReason] = useState("");
  const [naError, setNaError] = useState<string | null>(null);

  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!assetItem && !naItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isPending) {
        setAssetItem(null);
        setNaItem(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [assetItem, naItem, isPending]);

  const handleConfirmHrItem = (itemId: string) => {
    setBusyItemId(itemId);
    startTransition(async () => {
      const res = await confirmClearanceAction({ itemId, status: "DONE" });
      setBusyItemId(null);
      if (!res.success) {
        onNotify("error", res.message || "Gagal memperbarui status item fasilitas.");
        return;
      }
      onNotify("success", "Item fasilitas ditandai selesai.");
      router.refresh();
    });
  };

  const handleSubmitAssetReturn = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!assetItem) return;
    setAssetError(null);
    if (conditionIn.trim().length < 2) {
      setAssetError("Tuliskan kondisi aset saat dikembalikan.");
      return;
    }

    setBusyItemId(assetItem.id);
    startTransition(async () => {
      const res = await returnAssetClearanceAction({
        itemId: assetItem.id,
        conditionIn: conditionIn.trim(),
        nextStatus,
        note: assetNote.trim() || undefined,
      });
      setBusyItemId(null);
      if (!res.success) {
        setAssetError(res.message || "Pengembalian aset gagal diproses.");
        return;
      }
      setAssetItem(null);
      setAssetNote("");
      onNotify("success", res.message || "Pengembalian aset berhasil dikonfirmasi.");
      router.refresh();
    });
  };

  const handleSubmitNa = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!naItem) return;
    setNaError(null);
    if (naReason.trim().length < 5) {
      setNaError("Tuliskan alasan minimal 5 karakter.");
      return;
    }

    setBusyItemId(naItem.id);
    startTransition(async () => {
      const res = await markClearanceNotApplicableAction({
        itemId: naItem.id,
        reason: naReason.trim(),
      });
      setBusyItemId(null);
      if (!res.success) {
        setNaError(res.message || "Gagal menandai item tidak berlaku.");
        return;
      }
      setNaItem(null);
      setNaReason("");
      onNotify("success", "Item fasilitas ditandai tidak berlaku dan dicatat di riwayat.");
      router.refresh();
    });
  };

  const handleAddManual = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setManualError(null);
    if (manualTitle.trim().length < 2) {
      setManualError("Judul item fasilitas minimal 2 karakter.");
      return;
    }

    startTransition(async () => {
      const res = await addManualClearanceItemAction({
        caseId,
        title: manualTitle.trim(),
        detail: manualDetail.trim() || undefined,
        responsible: manualResponsible,
      });
      if (!res.success) {
        setManualError(res.message || "Gagal menambahkan item fasilitas.");
        return;
      }
      setManualTitle("");
      setManualDetail("");
      setManualResponsible("HR");
      setShowAddForm(false);
      onNotify("success", "Item fasilitas tambahan berhasil dibuat.");
      router.refresh();
    });
  };

  const doneCount = items.filter((i) => i.status === "DONE" || i.status === "NOT_APPLICABLE").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#102E50]">
            Checklist Fasilitas & Akun ({doneCount}/{items.length} selesai)
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            HR mengonfirmasi pengembalian aset dan item HR. Item bertanda Admin IT dikonfirmasi
            melalui halaman Tugas IT oleh Admin IT (HR dapat menandai tidak berlaku dengan alasan
            bila diperlukan).
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setManualError(null);
              setShowAddForm((v) => !v);
            }}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#102E50] bg-white px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#102E50] hover:bg-[#f0f5ff] cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah item manual</span>
          </button>
        )}
      </div>

      {/* Form Item Manual */}
      {canManage && showAddForm && (
        <form
          onSubmit={handleAddManual}
          className="rounded-2xl border border-[#102E50]/25 bg-[#f8faff] p-4 space-y-3"
        >
          <h4 className="text-sm font-bold text-[#102E50]">Tambah Item Fasilitas Manual</h4>
          {manualError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-[#A8281C]"
            >
              {manualError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor={`${dialogId}-m-title`} className="block text-xs font-semibold text-slate-800">
                Judul Item (mis. Lisensi perangkat lunak / Kartu akses) *
              </label>
              <input
                id={`${dialogId}-m-title`}
                type="text"
                required
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="Contoh: Lisensi Figma & Kartu Akses Gedung"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${dialogId}-m-resp`} className="block text-xs font-semibold text-slate-800">
                Penanggung Jawab
              </label>
              <select
                id={`${dialogId}-m-resp`}
                value={manualResponsible}
                onChange={(e) => setManualResponsible(e.target.value as "HR" | "IT")}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
              >
                <option value="HR">Admin HR</option>
                <option value="IT">Tugas IT (Admin IT)</option>
              </select>
            </div>
            <div className="sm:col-span-3 space-y-1">
              <label htmlFor={`${dialogId}-m-detail`} className="block text-xs font-semibold text-slate-800">
                Keterangan Tambahan (Opsional)
              </label>
              <input
                id={`${dialogId}-m-detail`}
                type="text"
                value={manualDetail}
                onChange={(e) => setManualDetail(e.target.value)}
                placeholder="Detail lokasi atau catatan pencabutan"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-xs font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Tambahkan</span>
            </button>
          </div>
        </form>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <Laptop className="h-6 w-6 mx-auto text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-700">
            Checklist fasilitas belum terbentuk
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Setujui pengajuan pada tab Ringkasan untuk membentuk daftar aset, kredensial, dan akun
            secara otomatis.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const isPendingStatus = item.status === "PENDING";
            const isIt = item.responsible === "IT";
            const isAsset = item.source === "ASSET";
            const busy = isPending && busyItemId === item.id;

            return (
              <li
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{item.title}</span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {clearanceSourceLabel(item.source)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        isIt
                          ? "bg-indigo-50 text-indigo-800"
                          : "bg-[#102E50]/10 text-[#102E50]"
                      }`}
                    >
                      <Shield className="h-3 w-3" aria-hidden="true" />
                      {isIt ? "Admin IT" : "HR"}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                        item.status === "DONE"
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : item.status === "NOT_APPLICABLE"
                            ? "bg-slate-100 text-slate-700 border-slate-300"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {item.status === "DONE" ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : item.status === "NOT_APPLICABLE" ? (
                        <MinusCircle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Clock className="h-3 w-3" aria-hidden="true" />
                      )}
                      {isPendingStatus && isIt
                        ? "Menunggu Admin IT"
                        : clearanceStatusLabel(item.status)}
                    </span>
                  </div>

                  {item.detail && <p className="text-xs text-slate-600">{item.detail}</p>}
                  {item.note && (
                    <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg px-2.5 py-1.5">
                      Catatan: {item.note}
                    </p>
                  )}
                  {item.doneAt && (
                    <p className="text-[11px] text-slate-500">
                      Diperbarui pada {formatOffboardingDateTime(item.doneAt)}
                    </p>
                  )}
                </div>

                {canManage && isPendingStatus && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isIt && isAsset && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setAssetError(null);
                          setConditionIn("Baik, lengkap");
                          setNextStatus("IN_STOCK");
                          setAssetNote("");
                          setAssetItem(item);
                        }}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#102E50] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
                      >
                        <PackageCheck className="h-4 w-4" aria-hidden="true" />
                        <span>Konfirmasi pengembalian aset</span>
                      </button>
                    )}

                    {!isIt && !isAsset && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleConfirmHrItem(item.id)}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                      >
                        {busy ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>Tandai selesai</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setNaError(null);
                        setNaReason("");
                        setNaItem(item);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                    >
                      <MinusCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Tandai tidak berlaku</span>
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Dialog Pengembalian Aset (Opsi B) */}
      {assetItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isPending) setAssetItem(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${dialogId}-asset-title`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="space-y-1">
              <h2
                id={`${dialogId}-asset-title`}
                className="font-heading text-lg font-bold text-[#102E50]"
              >
                Konfirmasi Pengembalian Aset
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Aset: <strong className="text-slate-900">{assetItem.title}</strong>. Status aset di
                System Management akan diperbarui otomatis.
              </p>
            </div>

            <form onSubmit={handleSubmitAssetReturn} className="space-y-4">
              {assetError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#A8281C]"
                >
                  {assetError}
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor={`${dialogId}-cond`} className="block text-sm font-semibold text-slate-800">
                  Kondisi Saat Dikembalikan <span className="text-[#A8281C]" aria-hidden="true">*</span>
                </label>
                <input
                  id={`${dialogId}-cond`}
                  type="text"
                  required
                  value={conditionIn}
                  onChange={(e) => setConditionIn(e.target.value)}
                  placeholder="Contoh: Baik, charger dan tas lengkap"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor={`${dialogId}-next-status`} className="block text-sm font-semibold text-slate-800">
                  Status Aset Selanjutnya
                </label>
                <select
                  id={`${dialogId}-next-status`}
                  value={nextStatus}
                  onChange={(e) =>
                    setNextStatus(e.target.value as "IN_STOCK" | "MAINTENANCE" | "LOST")
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm"
                >
                  <option value="IN_STOCK">Tersedia di Gudang (IN_STOCK)</option>
                  <option value="MAINTENANCE">Perlu Perbaikan (MAINTENANCE)</option>
                  <option value="LOST">Hilang (LOST)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor={`${dialogId}-anote`} className="block text-sm font-semibold text-slate-800">
                  Catatan Tambahan (Opsional)
                </label>
                <textarea
                  id={`${dialogId}-anote`}
                  rows={2}
                  value={assetNote}
                  onChange={(e) => setAssetNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-base sm:text-sm"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setAssetItem(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
                >
                  {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Simpan pengembalian</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dialog Tandai Tidak Berlaku */}
      {naItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isPending) setNaItem(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${dialogId}-na-title`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4"
          >
            <div className="space-y-1">
              <h2
                id={`${dialogId}-na-title`}
                className="font-heading text-lg font-bold text-[#102E50]"
              >
                Tandai Item Tidak Berlaku?
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Item: <strong className="text-slate-900">{naItem.title}</strong>. Alasan tertulis
                akan dicatat di riwayat kasus.
              </p>
            </div>

            <form onSubmit={handleSubmitNa} className="space-y-4">
              {naError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#A8281C]"
                >
                  {naError}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor={`${dialogId}-na-reason`} className="block text-sm font-semibold text-slate-800">
                  Alasan <span className="text-[#A8281C]" aria-hidden="true">*</span>
                </label>
                <textarea
                  id={`${dialogId}-na-reason`}
                  rows={3}
                  required
                  value={naReason}
                  onChange={(e) => setNaReason(e.target.value)}
                  placeholder="Contoh: Karyawan tidak menggunakan perangkat komputer kantor."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-base sm:text-sm"
                />
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => setNaItem(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-sm font-semibold text-white hover:bg-[#193d68] disabled:opacity-60 cursor-pointer"
                >
                  {isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Tandai tidak berlaku</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
