"use client";

import React from "react";
import { Download, FileText } from "lucide-react";

export interface OffboardingDocumentPreviewProps {
  fileKey: string;
  fileName: string;
  mimeType: string;
  status: string;
  approvedDateLabel?: string | null;
}

function getWatermarkMeta(status: string, approvedDateLabel?: string | null): {
  text: string;
  colorClass: string;
} {
  if (status === "APPROVED" || status === "COMPLETED") {
    return {
      text: approvedDateLabel ? `DISETUJUI, ${approvedDateLabel}` : "DISETUJUI",
      colorClass: "text-emerald-700/20",
    };
  }
  if (status === "REJECTED") {
    return {
      text: "DITOLAK",
      colorClass: "text-red-700/20",
    };
  }
  if (status === "CANCELLED") {
    return {
      text: "DIBATALKAN",
      colorClass: "text-slate-600/25",
    };
  }
  return {
    text: "MENUNGGU PERSETUJUAN",
    colorClass: "text-amber-700/20",
  };
}

/**
 * Menampilkan pratinjau dokumen offboarding (PDF/gambar) dengan lapisan watermark status CSS
 * (miring, semi-transparan ~20%, pointer-events-none). Berkas asli dan hasil unduhan tetap utuh tanpa watermark.
 */
export function OffboardingDocumentPreview({
  fileKey,
  fileName,
  mimeType,
  status,
  approvedDateLabel,
}: OffboardingDocumentPreviewProps) {
  const inlineUrl = `/api/documents/${fileKey}`;
  const downloadUrl = `/api/documents/${fileKey}?download=true&filename=${encodeURIComponent(fileName)}`;
  const watermark = getWatermarkMeta(status, approvedDateLabel);
  const isImage = mimeType.startsWith("image/");
  const isPdf = mimeType === "application/pdf";

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="h-4 w-4 shrink-0 text-[#102E50]" aria-hidden="true" />
          <span className="truncate text-sm font-medium text-slate-800">{fileName}</span>
        </div>
        <a
          href={downloadUrl}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#102E50]/30 transition-colors"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Unduh Berkas Asli
        </a>
      </div>

      <div className="relative min-h-[320px] w-full bg-slate-100 flex items-center justify-center overflow-hidden">
        {isImage && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={inlineUrl}
            alt={`Pratinjau ${fileName}`}
            className="max-h-[520px] w-auto max-w-full object-contain"
          />
        )}

        {isPdf && (
          <iframe
            src={inlineUrl}
            title={`Pratinjau ${fileName}`}
            className="h-[480px] w-full border-0 bg-white"
          />
        )}

        {!isImage && !isPdf && (
          <p className="p-6 text-sm text-slate-600">
            Pratinjau tidak tersedia untuk format ini. Gunakan tombol Unduh Berkas Asli.
          </p>
        )}

        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
        >
          <span
            className={`-rotate-30 whitespace-nowrap text-center text-2xl sm:text-4xl font-extrabold tracking-widest uppercase ${watermark.colorClass}`}
          >
            {watermark.text}
          </span>
        </div>
      </div>

      <p className="border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-500">
        Penanda status hanya tampil pada pratinjau layar. Berkas asli yang diunduh tidak dimodifikasi.
      </p>
    </div>
  );
}
