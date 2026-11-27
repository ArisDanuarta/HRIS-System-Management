"use client";

import React, { useEffect, useState } from "react";
import {
  X,
  Download,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  Sparkles,
  Image as ImageIcon,
  Globe,
} from "lucide-react";
import { resolveClientPublicApplyUrl } from "@/lib/public-url";
import {
  generateBrandedQrDataUrl,
  generateRecruitmentPosterDataUrl,
} from "@/lib/qr-poster";

interface JobQrModalProps {
  title: string;
  slug: string;
  baseOrigin: string;
  departmentName?: string | null;
  employmentType?: string | null;
  location?: string | null;
  closesAt?: Date | string | null;
  onClose: () => void;
}

type QrMode = "poster" | "qr_only";

export function JobQrModal({
  title,
  slug,
  baseOrigin,
  departmentName,
  employmentType,
  location,
  closesAt,
  onClose,
}: JobQrModalProps) {
  const [mode, setMode] = useState<QrMode>("poster");
  const [posterDataUrl, setPosterDataUrl] = useState<string | null>(null);
  const [qrOnlyDataUrl, setQrOnlyDataUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedImage, setCopiedImage] = useState(false);
  const [imageCopyError, setImageCopyError] = useState<string | null>(null);

  const applyUrl = resolveClientPublicApplyUrl(slug, baseOrigin);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    Promise.all([
      generateRecruitmentPosterDataUrl({
        applyUrl,
        title,
        departmentName,
        employmentType,
        location,
        closesAt,
      }),
      generateBrandedQrDataUrl(applyUrl, 1024),
    ])
      .then(([posterUrl, qrUrl]) => {
        if (!active) return;
        setPosterDataUrl(posterUrl);
        setQrOnlyDataUrl(qrUrl);
      })
      .catch(() => {
        if (!active) return;
        setPosterDataUrl(null);
        setQrOnlyDataUrl(null);
      });

    return () => {
      active = false;
    };
  }, [applyUrl, title, departmentName, employmentType, location, closesAt]);

  const activeDataUrl = mode === "poster" ? posterDataUrl : qrOnlyDataUrl;
  const activeDownloadName =
    mode === "poster" ? `poster-lowongan-${slug}.png` : `qr-lowongan-${slug}.png`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(applyUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyImage = async () => {
    if (!activeDataUrl) return;
    setImageCopyError(null);
    try {
      if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) {
        setImageCopyError("Browser belum mendukung salin gambar langsung. Silakan gunakan Unduh PNG.");
        return;
      }
      const res = await fetch(activeDataUrl);
      const blob = await res.blob();
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopiedImage(true);
      setTimeout(() => setCopiedImage(false), 2000);
    } catch {
      setImageCopyError("Gagal menyalin gambar ke clipboard. Gunakan tombol Unduh PNG.");
    }
  };

  let activeHostLabel = applyUrl;
  try {
    activeHostLabel = new URL(applyUrl).host;
  } catch {
    // keep raw string
  }

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`QR Code & Poster Lowongan ${title}`}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[94dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold text-[#102E50] font-heading truncate">
              QR Code &amp; Poster Lowongan
            </h3>
            <p className="text-xs text-slate-500 truncate mt-0.5">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-3.5 pb-1 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode("poster")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                mode === "poster"
                  ? "bg-[#102E50] text-white shadow-xs"
                  : "text-slate-600 hover:text-[#102E50]"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Poster Siap Sebar</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("qr_only")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                mode === "qr_only"
                  ? "bg-[#102E50] text-white shadow-xs"
                  : "text-slate-600 hover:text-[#102E50]"
              }`}
            >
              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
              <span>QR Bermerek Saja</span>
            </button>
          </div>

          <span
            title="Link menyesuaikan domain hosting aktif secara otomatis"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800"
          >
            <Globe className="w-3 h-3" aria-hidden="true" />
            <span>{activeHostLabel}</span>
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Preview Area */}
          <div className="rounded-2xl bg-[#f5f7fa] border border-[#e1e6ed] p-4 flex items-center justify-center">
            {activeDataUrl ? (
              mode === "poster" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeDataUrl}
                  alt={`Poster Rekrutmen PSPK - ${title}`}
                  className="w-full max-w-[330px] aspect-[4/5] object-contain rounded-xl shadow-md"
                />
              ) : (
                <div className="bg-white p-4 rounded-2xl border border-[#e1e6ed] shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={activeDataUrl}
                    alt={`QR Code PSPK - ${title}`}
                    className="w-60 h-60 object-contain"
                  />
                </div>
              )
            ) : (
              <div className="w-64 h-72 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                <div className="w-8 h-8 rounded-full border-2 border-[#102E50]/20 border-t-[#102E50] animate-spin" />
                <span>Menyiapkan desain QR PSPK...</span>
              </div>
            )}
          </div>

          {/* Dynamic URL Box */}
          <div className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Tautan Publik Dinamis
              </p>
              <p className="text-xs text-[#102E50] font-mono break-all select-all mt-0.5">
                {applyUrl}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-[#102E50] cursor-pointer shrink-0"
            >
              {copiedLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Salin Link</span>
                </>
              )}
            </button>
          </div>

          {imageCopyError && (
            <p className="text-[11px] text-[#A8281C] bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {imageCopyError}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))]">
          <a
            href={applyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#102E50] hover:underline px-2 py-2"
          >
            <span>Buka Form</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {activeDataUrl && (
              <>
                <button
                  type="button"
                  onClick={handleCopyImage}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  {copiedImage ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                      <span>Gambar Tersalin</span>
                    </>
                  ) : (
                    <>
                      <ImageIcon className="w-4 h-4 text-[#102E50]" aria-hidden="true" />
                      <span>Salin Gambar</span>
                    </>
                  )}
                </button>
                <a
                  href={activeDataUrl}
                  download={activeDownloadName}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] shadow-xs"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>{mode === "poster" ? "Unduh Poster PNG" : "Unduh QR PNG"}</span>
                </a>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
