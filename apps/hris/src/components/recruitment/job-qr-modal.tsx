"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { X, Download, Copy, Check, ExternalLink } from "lucide-react";

interface JobQrModalProps {
  title: string;
  slug: string;
  baseOrigin: string;
  onClose: () => void;
}

export function JobQrModal({ title, slug, baseOrigin, onClose }: JobQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : baseOrigin;
  const applyUrl = `${origin.replace(/\/+$/, "")}/lamar/${slug}`;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(applyUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: "#102E50",
        light: "#FFFFFF",
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [applyUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(applyUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`QR Code Lowongan ${title}`}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[#102E50] font-heading truncate">
              QR Code Form Lamaran
            </h3>
            <p className="text-xs text-slate-500 truncate mt-0.5">{title}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex flex-col items-center gap-4">
          <div className="w-64 h-64 rounded-2xl border border-slate-200 bg-white flex items-center justify-center p-3 shadow-xs">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`QR Code ${title}`}
                className="w-full h-full object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">Membuat QR Code...</span>
            )}
          </div>

          <div className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
              Link Form Publik
            </p>
            <p className="text-xs text-[#102E50] font-mono break-all select-all">{applyUrl}</p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 w-full">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>Link Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Salin Link</span>
                </>
              )}
            </button>

            {qrDataUrl && (
              <a
                href={qrDataUrl}
                download={`qr-${slug}.png`}
                className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d]"
              >
                <Download className="w-4 h-4" />
                <span>Unduh PNG</span>
              </a>
            )}
          </div>

          <a
            href={`/lamar/${slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#102E50] hover:underline"
          >
            <span>Buka Halaman Lamaran</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
