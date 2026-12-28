"use client";

import React, { useEffect, useRef, useState } from "react";
import { PspkLockup, PspkLoader } from "@pspk/ui";
import { WifiOff, RotateCcw, ArrowLeft, AlertCircle, CheckCircle2 } from "lucide-react";

export default function OfflinePage() {
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryStatus, setRetryStatus] = useState<"idle" | "checking" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const timeoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (timeoutTimerRef.current) clearTimeout(timeoutTimerRef.current);
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const handleRetry = async () => {
    if (isRetrying) return;
    setIsRetrying(true);
    setRetryStatus("checking");
    setErrorMessage(null);

    try {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      timeoutTimerRef.current = setTimeout(() => controller.abort(), 3500);

      const res = await fetch(`/api/health?t=${Date.now()}`, {
        cache: "no-store",
        signal: controller.signal,
      });

      if (timeoutTimerRef.current) {
        clearTimeout(timeoutTimerRef.current);
        timeoutTimerRef.current = null;
      }

      if (res.ok) {
        setRetryStatus("success");
        redirectTimerRef.current = setTimeout(() => {
          if (typeof window !== "undefined") {
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination
            window.location.href = "/";
          }
        }, 600);
        return;
      }

      setRetryStatus("error");
      setErrorMessage("Server belum merespons. Tunggu sebentar, lalu coba lagi.");
      setIsRetrying(false);
    } catch {
      if (timeoutTimerRef.current) {
        clearTimeout(timeoutTimerRef.current);
        timeoutTimerRef.current = null;
      }
      setRetryStatus("error");
      setErrorMessage(
        "Belum dapat terhubung ke server. Periksa Wi-Fi atau data seluler Anda, lalu coba lagi.",
      );
      setIsRetrying(false);
    }
  };

  const handleGoHome = () => {
    if (typeof window !== "undefined") {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/";
    }
  };

  return (
    <main className="min-h-screen bg-[#f8f9ff] flex flex-col items-center justify-center px-4 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-[max(1rem,env(safe-area-inset-bottom,0px))] text-[#121c2a] selection:bg-[#f2af3e]/30 relative">
      {isRetrying && (
        <PspkLoader
          fullScreen={true}
          variant="loop"
          background="rgba(248, 249, 255, 0.92)"
          className="backdrop-blur-sm z-50 motion-safe:animate-in motion-safe:fade-in duration-200"
          label={
            retryStatus === "success"
              ? "Terhubung kembali. Mengalihkan ke beranda…"
              : "Memeriksa koneksi internet dan server PSPK…"
          }
        />
      )}

      <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200/90 shadow-xl p-6 sm:p-8 flex flex-col items-center text-center motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 duration-200">
        {/* Brand Header */}
        <div className="h-11 px-3.5 py-1.5 bg-white border border-slate-200 rounded-xl shadow-2xs flex items-center justify-center mb-6">
          <PspkLockup variant="horizontal" size={26} animate={false} />
        </div>

        {/* Offline Icon Illustration */}
        <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mb-5 shadow-xs">
          <WifiOff className="w-8 h-8" aria-hidden="true" />
        </div>

        {/* Text Details */}
        <h1
          className="text-xl sm:text-2xl font-bold text-[#102e50] tracking-tight mb-2"
          style={{ fontFamily: "var(--font-lora, Lora, Georgia, serif)" }}
        >
          Koneksi Internet Terputus
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mb-6 leading-relaxed">
          HRIS PSPK membutuhkan koneksi internet aktif agar presensi dan pengajuan cuti Anda
          tersimpan dengan benar.
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full">
          <button
            type="button"
            onClick={handleRetry}
            disabled={isRetrying}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#102e50] text-white text-xs sm:text-sm font-semibold hover:bg-[#0c233d] transition-colors shadow-xs cursor-pointer active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102e50]"
          >
            <RotateCcw
              className={`w-4 h-4 ${isRetrying ? "motion-safe:animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{isRetrying ? "Memeriksa koneksi…" : "Coba lagi"}</span>
          </button>
          <button
            type="button"
            onClick={handleGoHome}
            disabled={isRetrying}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102e50]"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Ke beranda</span>
          </button>
        </div>

        {/* Umpan Balik Status Pengecekan Jaringan */}
        {retryStatus === "error" && errorMessage && (
          <div
            role="alert"
            className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200/90 text-xs text-amber-800 flex items-start sm:items-center gap-2 w-full text-left sm:text-center motion-safe:animate-in motion-safe:fade-in duration-200"
          >
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <span className="flex-1">{errorMessage}</span>
          </div>
        )}

        {retryStatus === "success" && (
          <div
            role="status"
            aria-live="polite"
            className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center justify-center gap-2 w-full motion-safe:animate-in motion-safe:fade-in duration-200"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>Terhubung kembali. Mengalihkan ke beranda…</span>
          </div>
        )}

        {/* Status Hint */}
        <div className="mt-6 pt-4 border-t border-slate-100 w-full text-[11px] text-slate-500">
          Periksa koneksi Wi-Fi atau paket data seluler pada perangkat Anda.
        </div>
      </div>
    </main>
  );
}
