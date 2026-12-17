"use client";

import React, { useState } from "react";
import { SerializedAuditLog } from "@/server/queries/audit.queries";
import { formatDateTime } from "@pspk/shared";
import { summarizeAuditLog } from "@/lib/audit-humanizer";
import {
  X,
  History,
  Copy,
  Check,
  ShieldCheck,
  Globe,
  User,
  Layers,
  ArrowRight,
  Maximize2,
  Minimize2,
  FileText,
  FileCode,
} from "lucide-react";

interface AuditDiffModalProps {
  isOpen: boolean;
  onClose: () => void;
  log: SerializedAuditLog | null;
}

export function AuditDiffModal({ isOpen, onClose, log }: AuditDiffModalProps) {
  const [isCopied, setIsCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<"readable" | "json">("readable");

  if (!isOpen || !log) return null;

  const summary = summarizeAuditLog(log);

  const handleCopyJson = () => {
    const payload = JSON.stringify(
      {
        id: log.id,
        occurredAt: log.occurredAt,
        actorEmail: log.actorEmail,
        app: log.app,
        action: log.action,
        entityType: log.entityType,
        entityId: log.entityId,
        before: log.before,
        after: log.after,
        ip: log.ip,
        userAgent: log.userAgent,
      },
      null,
      2,
    );

    navigator.clipboard.writeText(payload);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const hasBefore = log.before !== null && log.before !== undefined;
  const hasAfter = log.after !== null && log.after !== undefined;

  const renderJsonBlock = (title: string, data: unknown, colorClass: string) => {
    return (
      <div className="flex-1 flex flex-col min-w-0">
        <div className={`px-3 py-1.5 text-xs font-bold rounded-t-lg border-b ${colorClass} flex items-center justify-between`}>
          <span>{title}</span>
          <span className="text-[10px] font-mono opacity-70">JSON Payload</span>
        </div>
        <pre className="p-3 bg-slate-950 text-slate-100 font-mono text-[11px] leading-relaxed overflow-x-auto rounded-b-lg border border-slate-800 max-h-80 select-all">
          {data ? JSON.stringify(data, null, 2) : "null"}
        </pre>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className={`bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col transition-all duration-200 ${
          isExpanded ? "w-[95vw] h-[92vh]" : "max-w-4xl w-full max-h-[90vh]"
        }`}
      >
        {/* Header Modal */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#102E50]/10 text-[#102E50] flex items-center justify-center shrink-0">
              <History className="w-5 h-5 text-[#102E50]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900 font-serif">
                  Detail Aktivitas Audit
                </h3>
                <span
                  title={`Kode aksi sistem: ${log.action}`}
                  className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200"
                >
                  {summary.actionLabel}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    log.app === "sysmgmt"
                      ? "bg-[#102E50]/10 text-[#102E50]"
                      : "bg-teal-50 text-teal-700 border border-teal-200"
                  }`}
                >
                  {summary.appLabel}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {formatDateTime(log.occurredAt)} •{" "}
                <span className="font-mono text-[11px] text-slate-400">ID: {log.id}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
              title="Salin seluruh JSON log ke clipboard"
            >
              {isCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                  <span>Salin JSON</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setIsExpanded(!isExpanded)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              title={isExpanded ? "Perkecil tampilan" : "Perbesar tampilan"}
            >
              {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Isi Modal */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Ringkasan Kejadian Bahasa Indonesia */}
          <div className="p-4 rounded-xl bg-[#102E50]/5 border border-[#102E50]/15 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#102E50]/70">
              Ringkasan Kejadian
            </span>
            <p className="text-sm font-bold text-slate-900 leading-snug">
              {summary.headline}
            </p>
            {summary.detailHint && (
              <p className="text-xs text-slate-600">
                {summary.detailHint}
              </p>
            )}
          </div>

          {/* Metadata Transaksi Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-xs">
            {/* Aktor */}
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <User className="w-3 h-3" /> Dilakukan Oleh
              </span>
              <p className="font-semibold text-slate-900 truncate" title={log.actorEmail}>
                {log.actorEmail}
              </p>
              <p className="text-[11px] font-mono text-slate-500 truncate">
                UID: {log.actorUserId || "-"}
              </p>
            </div>

            {/* Entitas */}
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Layers className="w-3 h-3" /> Bagian / Data
              </span>
              <p className="font-semibold text-slate-900">
                {summary.entityLabel}
              </p>
              <p className="text-[11px] font-mono text-slate-500 truncate" title={log.entityId || ""}>
                {log.entityType} {log.entityId ? `• #${log.entityId}` : ""}
              </p>
            </div>

            {/* Jaringan & Klien */}
            <div className="space-y-1">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <Globe className="w-3 h-3" /> Sumber Akses
              </span>
              <p className="font-mono text-slate-900">
                IP: {log.ip || "-"}
              </p>
              <p className="text-[11px] text-slate-500 truncate" title={log.userAgent || ""}>
                {log.userAgent || "-"}
              </p>
            </div>
          </div>

          {/* Banner Informasi Perlindungan Data */}
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 text-amber-900 text-xs flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Perlindungan Data Sensitif:</strong> Seluruh kata sandi, token autentikasi, kunci enkripsi, dan data pribadi yang terekam telah disamarkan secara otomatis menjadi <code className="px-1 py-0.5 rounded bg-amber-100 font-mono text-[11px]">[disembunyikan]</code>.
            </span>
          </div>

          {/* Rincian Perubahan Data */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                Rincian Perubahan Data
              </h4>

              {(hasBefore || hasAfter) && summary.changes.length > 0 && (
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setViewMode("readable")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors ${
                      viewMode === "readable"
                        ? "bg-white text-[#102E50] shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    <span>Ringkasan Mudah Dibaca</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("json")}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors ${
                      viewMode === "json"
                        ? "bg-white text-[#102E50] shadow-2xs"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <FileCode className="w-3 h-3" />
                    <span>Data Teknis (JSON)</span>
                  </button>
                </div>
              )}
            </div>

            {!hasBefore && !hasAfter ? (
              <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500">
                Tidak ada rincian perubahan data tambahan pada aktivitas ini (misalnya aktivitas masuk atau melihat halaman).
              </div>
            ) : viewMode === "readable" && summary.changes.length > 0 ? (
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                        <th className="py-2.5 px-3.5">Informasi</th>
                        {hasBefore && (
                          <th className="py-2.5 px-3.5">
                            {hasAfter ? "Nilai Sebelumnya" : "Data Sebelum Dihapus"}
                          </th>
                        )}
                        {hasAfter && (
                          <th className="py-2.5 px-3.5">
                            {hasBefore ? "Nilai Sesudah" : "Nilai Tercatat"}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summary.changes.map((row) => (
                        <tr
                          key={row.fieldKey}
                          className={row.changed ? "bg-amber-50/40" : "bg-white"}
                        >
                          <td className="py-2.5 px-3.5 font-semibold text-slate-800 align-top">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{row.fieldLabel}</span>
                              {row.changed && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                                  Berubah
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono text-slate-400">
                              {row.fieldKey}
                            </span>
                          </td>
                          {hasBefore && (
                            <td className="py-2.5 px-3.5 text-slate-600 align-top break-words max-w-xs">
                              <span className={row.changed ? "line-through text-rose-700/80" : ""}>
                                {row.beforeDisplay}
                              </span>
                            </td>
                          )}
                          {hasAfter && (
                            <td className="py-2.5 px-3.5 text-slate-900 font-medium align-top break-words max-w-xs">
                              <span className={row.changed ? "text-emerald-800 font-semibold" : ""}>
                                {row.afterDisplay}
                              </span>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : hasBefore && hasAfter ? (
              <div className="flex flex-col md:flex-row gap-3">
                {renderJsonBlock("Data Sebelum (Before)", log.before, "bg-rose-900/10 text-rose-800 border-rose-200")}
                <div className="hidden md:flex items-center justify-center shrink-0">
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </div>
                {renderJsonBlock("Data Sesudah (After)", log.after, "bg-emerald-900/10 text-emerald-800 border-emerald-200")}
              </div>
            ) : hasAfter ? (
              renderJsonBlock("Data Baru Dibuat (After)", log.after, "bg-emerald-900/10 text-emerald-800 border-emerald-200")
            ) : (
              renderJsonBlock("Data Terakhir Sebelum Dihapus (Before)", log.before, "bg-rose-900/10 text-rose-800 border-rose-200")
            )}
          </div>
        </div>

        {/* Footer Modal */}
        <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50 flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
