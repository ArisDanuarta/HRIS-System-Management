"use client";

import React, { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, X, Check, ExternalLink } from "lucide-react";
import { formatRupiah, resolveStatutorySourceUrl } from "@pspk/shared";
import {
  createStatutoryRateAction,
  updateStatutoryRateAction,
  deleteStatutoryRateAction,
  previewStatutoryRateImpactAction,
  type StatutoryImpactPreviewResult,
} from "@/server/actions/payroll-settings.actions";
import type { StatutoryRateItem } from "./payroll-settings-view";

const PROGRAM_LABELS: Record<string, string> = {
  BPJS_KES: "BPJS Kesehatan",
  JHT: "JHT (Jaminan Hari Tua)",
  JP: "JP (Jaminan Pensiun)",
  JKK: "JKK (Kecelakaan Kerja)",
  JKM: "JKM (Jaminan Kematian)",
};

const PARTY_LABELS: Record<string, string> = {
  EMPLOYER: "Yayasan",
  EMPLOYEE: "Pegawai",
};

const RISK_CLASS_LABELS: Record<string, string> = {
  VERY_LOW: "Sangat Rendah",
  LOW: "Rendah",
  MEDIUM: "Sedang",
  HIGH: "Tinggi",
  VERY_HIGH: "Sangat Tinggi",
};

type ProgramType = "BPJS_KES" | "JHT" | "JP" | "JKK" | "JKM";
type PartyType = "EMPLOYER" | "EMPLOYEE";
type RiskClassType = "VERY_LOW" | "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH";

function formatRatePercent(rateDecimal: number): string {
  const pct = (rateDecimal * 100).toFixed(3).replace(/\.?0+$/, "");
  return `${pct}%`;
}

interface StatutoryRatesPanelProps {
  statutoryRates: StatutoryRateItem[];
  onStatusMessage: (msg: { type: "success" | "error"; text: string } | null) => void;
  canManageRegulations?: boolean;
}

export function StatutoryRatesPanel({
  statutoryRates,
  onStatusMessage,
  canManageRegulations = true,
}: StatutoryRatesPanelProps) {
  const router = useRouter();
  const formRef = useRef<HTMLDivElement>(null);
  const [isPending, startTransition] = useTransition();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [impactPreview, setImpactPreview] = useState<StatutoryImpactPreviewResult | null>(null);

  const [program, setProgram] = useState<ProgramType>("JP");
  const [party, setParty] = useState<PartyType>("EMPLOYEE");
  const [riskClass, setRiskClass] = useState<RiskClassType>("VERY_LOW");
  const [ratePercent, setRatePercent] = useState<string>("1");
  const [wageCap, setWageCap] = useState<string>("");
  const [effectiveFrom, setEffectiveFrom] = useState<string>("2026-03-01");
  const [effectiveTo, setEffectiveTo] = useState<string>("");
  const [sourceRef, setSourceRef] = useState<string>("");
  const [sourceUrl, setSourceUrl] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [autoClosePrevious, setAutoClosePrevious] = useState<boolean>(true);

  const isEmployerOnlyProgram = program === "JKK" || program === "JKM";

  const resetForm = () => {
    setEditingId(null);
    setProgram("JP");
    setParty("EMPLOYEE");
    setRiskClass("VERY_LOW");
    setRatePercent("1");
    setWageCap("");
    setEffectiveFrom("2026-03-01");
    setEffectiveTo("");
    setSourceRef("");
    setSourceUrl("");
    setNote("");
    setAutoClosePrevious(true);
  };

  const handleProgramChange = (nextProgram: ProgramType) => {
    setProgram(nextProgram);
    if (nextProgram === "JKK" || nextProgram === "JKM") {
      setParty("EMPLOYER");
    }
  };

  const startEdit = (item: StatutoryRateItem) => {
    onStatusMessage(null);
    setConfirmDeleteId(null);
    setEditingId(item.id);
    setProgram(item.program as ProgramType);
    setParty(item.party as PartyType);
    setRiskClass((item.riskClass as RiskClassType) || "VERY_LOW");
    setRatePercent((item.rate * 100).toFixed(3).replace(/\.?0+$/, ""));
    setWageCap(item.wageCap !== null ? String(item.wageCap) : "");
    setEffectiveFrom(item.effectiveFrom);
    setEffectiveTo(item.effectiveTo || "");
    setSourceRef(item.sourceRef || "");
    setSourceUrl(item.sourceUrl || "");
    setNote(item.note || "");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const handleSubmit = () => {
    onStatusMessage(null);
    const parsedRate = Number(ratePercent);
    if (Number.isNaN(parsedRate) || parsedRate < 0) {
      onStatusMessage({ type: "error", text: "Tarif persentase harus berupa angka valid (>= 0)." });
      return;
    }

    const effectiveParty: PartyType = isEmployerOnlyProgram ? "EMPLOYER" : party;

    startTransition(async () => {
      const payload = {
        program,
        party: effectiveParty,
        riskClass: program === "JKK" ? riskClass : null,
        ratePercent: parsedRate,
        wageCap: wageCap.trim() ? Number(wageCap) : null,
        effectiveFrom,
        effectiveTo: effectiveTo.trim() || null,
        sourceRef: sourceRef.trim() || null,
        sourceUrl: sourceUrl.trim() || null,
        note: note.trim() || null,
      };

      const res = editingId
        ? await updateStatutoryRateAction({ id: editingId, ...payload })
        : await createStatutoryRateAction({ ...payload, autoClosePrevious });

      if (res.ok) {
        onStatusMessage({ type: "success", text: res.message });
        resetForm();
        router.refresh();
      } else {
        onStatusMessage({ type: "error", text: res.error });
      }
    });
  };

  const handleDelete = (id: string) => {
    onStatusMessage(null);
    startTransition(async () => {
      const res = await deleteStatutoryRateAction(id);
      if (res.ok) {
        setConfirmDeleteId(null);
        if (editingId === id) resetForm();
        onStatusMessage({ type: "success", text: res.message });
        router.refresh();
      } else {
        onStatusMessage({ type: "error", text: res.error });
      }
    });
  };

  return (
    <div className="space-y-4 pt-4 border-t border-slate-100">
      <div>
        <h4 className="text-xs font-bold text-[#102E50]">
          Daftar Tarif & Batas Upah BPJS Berversi
        </h4>
        <p className="text-[11px] text-slate-500 mt-0.5">
          Perubahan batas upah berkala (misalnya batas upah Jaminan Pensiun setiap Maret) dapat ditambahkan sebagai baris versi baru atau ditutup masa berlakunya tanpa menimpa riwayat periode lama.
        </p>
      </div>

      {statutoryRates.length > 0 ? (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Program</th>
                <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Ditanggung</th>
                <th className="py-2.5 px-3.5 font-semibold text-right whitespace-nowrap">Tarif</th>
                <th className="py-2.5 px-3.5 font-semibold text-right whitespace-nowrap">
                  Batas Upah
                </th>
                <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">Masa Berlaku</th>
                <th className="py-2.5 px-3.5 font-semibold whitespace-nowrap">
                  Dasar Hukum / Catatan
                </th>
                <th className="py-2.5 px-3.5 font-semibold text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {statutoryRates.map((r) => {
                const isEditingRow = editingId === r.id;
                const isDeletingRow = confirmDeleteId === r.id;
                return (
                  <tr
                    key={r.id}
                    className={isEditingRow ? "bg-amber-50/60" : "hover:bg-slate-50/60"}
                  >
                    <td className="py-2.5 px-3.5 font-semibold text-[#102E50] whitespace-nowrap">
                      {PROGRAM_LABELS[r.program] ?? r.program}
                      {r.riskClass
                        ? ` (${RISK_CLASS_LABELS[r.riskClass] ?? r.riskClass})`
                        : ""}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-700 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          r.party === "EMPLOYER"
                            ? "bg-blue-50 text-blue-700"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {PARTY_LABELS[r.party] ?? r.party}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-800">
                      {formatRatePercent(r.rate)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums whitespace-nowrap text-slate-800">
                      {r.wageCap ? `Rp ${r.wageCap.toLocaleString("id-ID")}` : "Tanpa batas"}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600 font-mono tabular-nums whitespace-nowrap">
                      {r.effectiveFrom}
                      {r.effectiveTo ? ` s/d ${r.effectiveTo}` : " — kini"}
                    </td>
                    <td className="py-2.5 px-3.5 text-slate-600 min-w-[200px]">
                      {(() => {
                        const resolvedUrl = resolveStatutorySourceUrl(r.sourceUrl, r.sourceRef);
                        return resolvedUrl ? (
                          <a
                            href={resolvedUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#102E50] hover:text-blue-700 hover:underline text-[11px]"
                            title={`Buka dokumen referensi: ${resolvedUrl}`}
                          >
                            <span>{r.sourceRef || "Buka Dokumen Referensi"}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : r.sourceRef ? (
                          <div className="font-semibold text-slate-700 text-[11px]">
                            {r.sourceRef}
                          </div>
                        ) : null;
                      })()}
                      {r.note ? (
                        <div className="text-[11px] text-slate-500 line-clamp-1" title={r.note}>
                          {r.note}
                        </div>
                      ) : !r.sourceRef && !r.sourceUrl ? (
                        <span className="text-slate-400">—</span>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                      {isDeletingRow ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] text-rose-700 font-semibold">
                            Hapus?
                          </span>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDelete(r.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                            title="Konfirmasi hapus baris tarif"
                          >
                            <Check className="w-3 h-3" />
                            <span>Ya</span>
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setConfirmDeleteId(null)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-200 text-slate-700 text-[11px] font-semibold hover:bg-slate-300 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>Batal</span>
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[#102E50] text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                            title="Ubah atau tutup masa berlaku tarif"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Ubah</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(r.id);
                              onStatusMessage(null);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 bg-white text-rose-600 text-[11px] font-semibold hover:bg-rose-50 cursor-pointer"
                            title="Hapus baris tarif"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
          Belum ada baris tarif BPJS tercatat. Tambahkan tarif di bawah.
        </p>
      )}

      {/* Form Tambah / Ubah Tarif */}
      <div
        ref={formRef}
        className={`p-4 rounded-xl border space-y-4 ${
          editingId ? "bg-amber-50/40 border-amber-300" : "bg-slate-50 border-slate-200"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-[#102E50]">
              {editingId
                ? "Ubah Tarif / Tutup Masa Berlaku BPJS"
                : "Tambah Versi Tarif / Batas Upah Baru"}
            </div>
            <p className="text-[11px] text-slate-500">
              {editingId
                ? "Perbarui rincian tarif atau isi tanggal Berlaku Sampai untuk menutup masa berlaku versi ini."
                : "Tambahkan versi tarif baru sesuai perubahan regulasi atau penyesuaian batas upah tahunan."}
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Batal Ubah</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 block">Program BPJS</label>
            <select
              value={program}
              onChange={(e) => handleProgramChange(e.target.value as ProgramType)}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
            >
              <option value="JP">JP (Jaminan Pensiun)</option>
              <option value="BPJS_KES">BPJS Kesehatan</option>
              <option value="JHT">JHT (Jaminan Hari Tua)</option>
              <option value="JKK">JKK (Kecelakaan Kerja)</option>
              <option value="JKM">JKM (Jaminan Kematian)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 block">
              Ditanggung Oleh
            </label>
            <select
              value={isEmployerOnlyProgram ? "EMPLOYER" : party}
              disabled={isEmployerOnlyProgram}
              onChange={(e) => setParty(e.target.value as PartyType)}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100 disabled:text-slate-600 focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
            >
              <option value="EMPLOYEE">Pegawai</option>
              <option value="EMPLOYER">Yayasan</option>
            </select>
            {isEmployerOnlyProgram && (
              <p className="text-[10px] text-slate-500">
                Sesuai PP 44/2015, {program} ditanggung 100% oleh Yayasan.
              </p>
            )}
          </div>

          {program === "JKK" ? (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 block">
                Kelas Risiko JKK
              </label>
              <select
                value={riskClass}
                onChange={(e) => setRiskClass(e.target.value as RiskClassType)}
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
              >
                <option value="VERY_LOW">Sangat Rendah (0,24%)</option>
                <option value="LOW">Rendah (0,54%)</option>
                <option value="MEDIUM">Sedang (0,89%)</option>
                <option value="HIGH">Tinggi (1,27%)</option>
                <option value="VERY_HIGH">Sangat Tinggi (1,74%)</option>
              </select>
            </div>
          ) : (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 block">Tarif (%)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={ratePercent}
                onChange={(e) => setRatePercent(e.target.value)}
                placeholder="1"
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
              />
            </div>
          )}

          {program === "JKK" && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 block">Tarif (%)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={ratePercent}
                onChange={(e) => setRatePercent(e.target.value)}
                placeholder="0.24"
                className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 block">
              Batas Upah (Rp, opsional)
            </label>
            <input
              type="number"
              min="0"
              value={wageCap}
              onChange={(e) => setWageCap(e.target.value)}
              placeholder="Kosongkan jika tanpa batas"
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 block">
              Berlaku Mulai
            </label>
            <input
              type="date"
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
            />
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 block">
              Berlaku Sampai (Opsional)
            </label>
            <input
              type="date"
              value={effectiveTo}
              onChange={(e) => setEffectiveTo(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 block">
              Referensi Aturan / Dasar Hukum (Opsional)
            </label>
            <input
              type="text"
              value={sourceRef}
              onChange={(e) => setSourceRef(e.target.value)}
              placeholder="Contoh: Surat BPJS TK B/1226/022026"
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 block">
              Tautan Dokumen Referensi (URL, Opsional)
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://peraturan.bpk.go.id/..."
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 block">
              Catatan (Opsional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Contoh: Penyesuaian batas upah JP Maret 2026"
              className="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          {!editingId ? (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoClosePrevious}
                onChange={(e) => setAutoClosePrevious(e.target.checked)}
                disabled={!canManageRegulations}
                className="w-4 h-4 rounded text-[#102E50] border-slate-300"
              />
              <span>Tutup otomatis masa berlaku versi sebelumnya (H-1)</span>
            </label>
          ) : (
            <span className="text-[11px] text-amber-800">
              Kosongkan <strong>Berlaku Sampai</strong> bila versi tarif ini masih aktif hingga kini.
            </span>
          )}

          {canManageRegulations ? (
            <div className="flex flex-wrap items-center gap-2">
              {!editingId && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => {
                    onStatusMessage(null);
                    const pct = Number(ratePercent);
                    if (!Number.isFinite(pct) || pct < 0) {
                      onStatusMessage({
                        type: "error",
                        text: "Isi persentase tarif yang valid untuk pratinjau dampak.",
                      });
                      return;
                    }
                    startTransition(async () => {
                      const res = await previewStatutoryRateImpactAction({
                        program,
                        party,
                        riskClass: program === "JKK" ? riskClass : null,
                        ratePercent: pct,
                        wageCap: wageCap.trim() ? Number(wageCap) : null,
                        effectiveFrom,
                        effectiveTo: effectiveTo.trim() || null,
                        autoClosePrevious,
                      });
                      if (!res.ok) {
                        onStatusMessage({ type: "error", text: res.error });
                        setImpactPreview(null);
                      } else {
                        setImpactPreview(res.data);
                      }
                    });
                  }}
                  className="px-3.5 py-2 rounded-lg border border-[#102E50]/30 bg-white text-[#102E50] text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  Pratinjau Dampak Gaji
                </button>
              )}

              <button
                type="button"
                disabled={isPending}
                onClick={handleSubmit}
                className="px-4 py-2 rounded-lg bg-[#102E50] text-white text-xs font-bold hover:bg-[#0c233d] cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {isPending
                  ? "Menyimpan..."
                  : editingId
                    ? "Simpan Perubahan Tarif"
                    : "+ Tambah Tarif Baru"}
              </button>
            </div>
          ) : (
            <span className="text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
              Perubahan tarif regulasi hanya dapat dilakukan oleh pemilik izin Super Admin.
            </span>
          )}
        </div>

        {impactPreview && (
          <div className="mt-3 p-3.5 rounded-xl bg-white border border-slate-200 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#102E50]">
                Pratinjau Dampak Periode {impactPreview.targetYear}-
                {String(impactPreview.targetMonth).padStart(2, "0")}
              </span>
              <button
                type="button"
                onClick={() => setImpactPreview(null)}
                className="text-[11px] text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                Tutup
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
              <div className="p-2 rounded-lg bg-slate-50">
                <div className="text-slate-500">Pegawai Terdampak</div>
                <div className="font-bold text-slate-900">
                  {impactPreview.affectedEmployeesCount} orang
                </div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50">
                <div className="text-slate-500">Selisih Iuran Yayasan</div>
                <div className="font-bold font-mono text-slate-900">
                  {formatRupiah(impactPreview.totalEmployerDelta)}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50">
                <div className="text-slate-500">Selisih Potongan Pegawai</div>
                <div className="font-bold font-mono text-slate-900">
                  {formatRupiah(impactPreview.totalEmployeeDelta)}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
