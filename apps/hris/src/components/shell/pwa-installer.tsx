"use client";

import React, { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import { Download, X, WifiOff, CheckCircle2 } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISSED_UNTIL_KEY = "pspk_pwa_install_dismissed_until";

function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone;
  return window.matchMedia("(display-mode: standalone)").matches || iosStandalone === true;
}

function readDismissedUntil(): number {
  try {
    const raw = window.localStorage.getItem(DISMISSED_UNTIL_KEY);
    return raw ? Number(raw) : 0;
  } catch {
    return 0;
  }
}

function writeDismissedUntil(timestamp: number): void {
  try {
    window.localStorage.setItem(DISMISSED_UNTIL_KEY, String(timestamp));
  } catch {
    // Abaikan bila penyimpanan lokal diblokir (mis. mode privat)
  }
}

function clearDismissedUntil(): void {
  try {
    window.localStorage.removeItem(DISMISSED_UNTIL_KEY);
  } catch {
    // Abaikan bila penyimpanan lokal diblokir
  }
}

export function PwaInstaller() {
  const pathname = usePathname();
  const hideInstallBannerRoute = pathname.startsWith("/lamar") || pathname === "/offline";
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [showOnlineAlert, setShowOnlineAlert] = useState(false);

  const isStandalone = useSyncExternalStore(
    () => () => {},
    () => isRunningStandalone(),
    () => false,
  );

  const isOnline = useSyncExternalStore(
    (callback) => {
      if (typeof window === "undefined") return () => {};
      window.addEventListener("online", callback);
      window.addEventListener("offline", callback);
      return () => {
        window.removeEventListener("online", callback);
        window.removeEventListener("offline", callback);
      };
    },
    () => (typeof navigator !== "undefined" ? navigator.onLine : true),
    () => true,
  );

  const prevOnlineRef = useRef(isOnline);

  // Tampilkan toast "Terhubung kembali" hanya saat transisi dari offline ke online
  useEffect(() => {
    const wasOffline = !prevOnlineRef.current;
    prevOnlineRef.current = isOnline;

    if (wasOffline && isOnline) {
      setShowOnlineAlert(true);
      const timer = setTimeout(() => setShowOnlineAlert(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [isOnline]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. Registrasi Service Worker (hanya di produksi, non-localhost)
    const isDev =
      process.env.NODE_ENV === "development" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";

    if ("serviceWorker" in navigator) {
      if (isDev) {
        navigator.serviceWorker.getRegistrations().then((registrations) => {
          for (const registration of registrations) {
            registration.unregister();
          }
        });
        if ("caches" in window) {
          caches.keys().then((keys) => {
            for (const key of keys) {
              caches.delete(key);
            }
          });
        }
      } else {
        navigator.serviceWorker
          .register("/sw.js")
          .then((reg) => {
            if (reg.installing) {
              console.log("[PWA] Service worker sedang dipasang...");
            }
          })
          .catch((err) => {
            console.warn("[PWA] Registrasi service worker gagal:", err);
          });
      }
    }

    // 2. Deteksi dukungan instalasi PWA (beforeinstallprompt)
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);

      if (isRunningStandalone()) return;

      const dismissedUntil = readDismissedUntil();
      if (!dismissedUntil || Date.now() > dismissedUntil) {
        setShowInstallBanner(true);
      }
    };

    const handleAppInstalled = () => {
      setShowInstallBanner(false);
      setDeferredPrompt(null);
      clearDismissedUntil();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    setShowInstallBanner(false);
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
    }
  };

  const handleDismissBanner = () => {
    setShowInstallBanner(false);
    const sevenDaysLater = Date.now() + 7 * 24 * 60 * 60 * 1000;
    writeDismissedUntil(sevenDaysLater);
  };

  return (
    <>
      {/* Offline Warning Bar (dengan safe-area untuk notch / Dynamic Island iOS) */}
      {!isOnline && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed top-0 left-0 right-0 z-50 bg-[#a8281c] text-white text-[11px] sm:text-xs font-semibold pt-[max(0.375rem,env(safe-area-inset-top,0px))] pb-1.5 px-4 text-center shadow-md flex items-center justify-center gap-2 print:hidden motion-safe:animate-in motion-safe:slide-in-from-top duration-200"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Koneksi terputus. Fitur presensi dan pengajuan membutuhkan internet aktif.</span>
        </aside>
      )}

      {/* Online Restored Bar (muncul sesaat saat koneksi pulih) */}
      {isOnline && showOnlineAlert && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed top-0 left-0 right-0 z-50 bg-[#1e7e34] text-white text-[11px] sm:text-xs font-semibold pt-[max(0.375rem,env(safe-area-inset-top,0px))] pb-1.5 px-4 text-center shadow-md flex items-center justify-center gap-2 print:hidden motion-safe:animate-in motion-safe:slide-in-from-top duration-200"
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Terhubung kembali ke internet.</span>
        </aside>
      )}

      {/* In-App Install Prompt Banner
          - Di mobile berada di atas MobileBottomNav + safe-area home bar
          - Di desktop berada di pojok kanan bawah agar independen dari lebar sidebar maupun halaman auth
      */}
      {showInstallBanner && deferredPrompt && !isStandalone && !hideInstallBannerRoute && (
        <aside
          aria-label="Pemasangan aplikasi HRIS PSPK"
          className="fixed bottom-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:bottom-6 left-4 right-4 md:left-auto md:right-6 md:w-full md:max-w-md z-40 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl shadow-2xl p-4 print:hidden motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 duration-300"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#102e50] text-[#f2af3e] flex items-center justify-center shrink-0 shadow-xs">
              <Download className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-[#102e50]">
                Pasang HRIS PSPK
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-600 mt-0.5 leading-snug">
                Tambahkan ke layar utama agar presensi dan pengajuan cuti lebih cepat dibuka.
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="min-h-[44px] px-4 py-2 rounded-lg bg-[#102e50] text-white text-xs font-bold hover:bg-[#0c233d] transition-colors shadow-xs cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102e50]"
                >
                  Pasang
                </button>
                <button
                  type="button"
                  onClick={handleDismissBanner}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102e50]"
                >
                  Nanti saja
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismissBanner}
              className="min-h-[44px] min-w-[44px] -mt-1.5 -mr-1.5 flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102e50]"
              aria-label="Tutup pemberitahuan pemasangan"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </aside>
      )}
    </>
  );
}
