"use client";

import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Fingerprint,
  CalendarCheck,
  User,
  Plus,
  Clock,
  ShieldCheck,
} from "lucide-react";
import {
  resolveMobileBottomNavPlan,
  type MobileNavItemConfig,
} from "@/lib/sidebar-permissions";
import styles from "./mobile-bottom-nav.module.css";

export interface MobileBottomNavProps {
  userPermissions?: string[];
  pendingLeavesCount?: number;
  pendingTimesheetsCount?: number;
  pendingItClearanceCount?: number;
  isHourlyEmployee?: boolean;
  moduleFlags?: Record<string, boolean>;
}

interface NavTabItem extends MobileNavItemConfig {
  isActive: boolean;
}

const MOBILE_ICONS: Record<
  MobileNavItemConfig["icon"],
  React.ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  dashboard: LayoutDashboard,
  fingerprint: Fingerprint,
  calendar_check: CalendarCheck,
  user: User,
  plus: Plus,
  clock: Clock,
  shield_check: ShieldCheck,
};

// Lekuk cekung 92x64px untuk tombol tengah — dipakai clip-path agar efek kaca reflektif menyatu mulus
const NOTCH_CLIP_PATH =
  "path('M 0 0 C 19 0 20 38 46 38 C 72 38 73 0 92 0 L 92 64 L 0 64 Z')";

function isMobileHrefActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") {
    return pathname === "/" || pathname === "/dashboard";
  }
  if (href === "/cuti/ajukan") {
    return pathname === "/cuti/ajukan";
  }
  if (href === "/cuti/persetujuan") {
    return pathname.startsWith("/cuti/persetujuan");
  }
  if (href === "/cuti") {
    return (
      (pathname === "/cuti" || pathname.startsWith("/cuti/")) &&
      !pathname.startsWith("/cuti/ajukan") &&
      !pathname.startsWith("/cuti/persetujuan") &&
      !pathname.startsWith("/cuti/pengaturan")
    );
  }
  if (href === "/timesheet/persetujuan") {
    return pathname.startsWith("/timesheet/persetujuan");
  }
  if (href === "/timesheet") {
    return (
      pathname === "/timesheet" ||
      (pathname.startsWith("/timesheet/") && !pathname.startsWith("/timesheet/persetujuan"))
    );
  }
  if (href === "/offboarding/tugas-it") {
    return pathname.startsWith("/offboarding/tugas-it");
  }
  return pathname.startsWith(href);
}

export function MobileBottomNav({
  userPermissions = [],
  pendingLeavesCount = 0,
  pendingTimesheetsCount = 0,
  pendingItClearanceCount = 0,
  isHourlyEmployee = false,
  moduleFlags = {},
}: MobileBottomNavProps) {
  const pathname = usePathname();
  const timesheetEnabled = moduleFlags.timesheet !== false;

  const plan = useMemo(
    () =>
      resolveMobileBottomNavPlan({
        permissions: userPermissions,
        timesheetEnabled,
        isHourlyEmployee,
        pendingLeavesCount,
        pendingTimesheetsCount,
        pendingItClearanceCount,
      }),
    [
      userPermissions,
      timesheetEnabled,
      isHourlyEmployee,
      pendingLeavesCount,
      pendingTimesheetsCount,
      pendingItClearanceCount,
    ],
  );

  const leftItems: NavTabItem[] = plan.leftItems.map((item) => ({
    ...item,
    isActive: isMobileHrefActive(pathname, item.href),
  }));

  const rightItems: NavTabItem[] = plan.rightItems.map((item) => ({
    ...item,
    isActive: isMobileHrefActive(pathname, item.href),
  }));

  const centerAction: NavTabItem = {
    ...plan.centerAction,
    isActive: isMobileHrefActive(pathname, plan.centerAction.href),
  };

  // Respons taktil instan saat pengguna mengetuk tab sebelum navigasi rute selesai
  const [pendingTab, setPendingTab] = useState<{ href: string; atPathname: string } | null>(null);
  const optimisticHref =
    pendingTab && pendingTab.atPathname === pathname ? pendingTab.href : null;

  const sideItems = [...leftItems, ...rightItems];
  const resolvedSideIndex = optimisticHref
    ? sideItems.findIndex((item) => item.href === optimisticHref)
    : sideItems.findIndex((item) => item.isActive);

  const isCenterVisualActive = optimisticHref
    ? optimisticHref === centerAction.href
    : centerAction.isActive;

  const barRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const hasMeasuredRef = useRef(false);
  const [pillRect, setPillRect] = useState<{ x: number; width: number } | null>(null);
  const [animatePill, setAnimatePill] = useState(false);

  useLayoutEffect(() => {
    const barEl = barRef.current;
    if (!barEl) return;

    const measure = () => {
      if (resolvedSideIndex < 0) {
        if (!hasMeasuredRef.current) {
          hasMeasuredRef.current = true;
          requestAnimationFrame(() => setAnimatePill(true));
        }
        return;
      }

      const activeEl = tabRefs.current[resolvedSideIndex];
      if (!activeEl) return;

      const barBounds = barEl.getBoundingClientRect();
      const tabBounds = activeEl.getBoundingClientRect();
      const horizontalInset = 4;
      const nextX = tabBounds.left - barBounds.left + horizontalInset;
      const nextWidth = Math.max(0, tabBounds.width - horizontalInset * 2);

      setPillRect({ x: nextX, width: nextWidth });

      if (!hasMeasuredRef.current) {
        hasMeasuredRef.current = true;
        requestAnimationFrame(() => setAnimatePill(true));
      }
    };

    const frameId = requestAnimationFrame(measure);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(measure);
      observer.observe(barEl);
    }

    return () => {
      cancelAnimationFrame(frameId);
      observer?.disconnect();
    };
  }, [resolvedSideIndex, leftItems.length, rightItems.length]);

  const CenterIcon = MOBILE_ICONS[centerAction.icon];

  const renderSideItem = (item: NavTabItem, index: number) => {
    const Icon = MOBILE_ICONS[item.icon];
    const isVisualActive = resolvedSideIndex === index;
    const showStaticFallbackPill = !pillRect && isVisualActive;

    return (
      <Link
        key={item.id}
        ref={(el) => {
          tabRefs.current[index] = el;
        }}
        href={item.href}
        aria-current={item.isActive ? "page" : undefined}
        onClick={() => {
          if (!isVisualActive) {
            setPendingTab({ href: item.href, atPathname: pathname });
          }
        }}
        className={`${styles.tabLink} relative z-10 flex flex-col items-center justify-center min-h-[44px] py-1 px-1 rounded-2xl touch-manipulation active:scale-95 ${
          isVisualActive
            ? "text-[#102e50] font-bold"
            : "text-[#2c3e55] hover:text-[#102e50] font-medium"
        }`}
      >
        <div
          className={`relative flex items-center justify-center w-9 h-6 rounded-xl ${
            showStaticFallbackPill ? styles.slidingPill : ""
          }`}
        >
          <Icon
            className={`${styles.tabIconAnimated} w-[19px] h-[19px] shrink-0 ${
              isVisualActive ? "scale-110 -translate-y-0.5 text-[#102e50]" : "scale-100"
            }`}
          />
          {item.badge !== undefined && item.badge > 0 && (
            <span className="absolute -top-1 -right-1.5 bg-[#a8281c] text-white text-[9px] font-bold px-1.5 min-w-[16px] h-4 rounded-full flex items-center justify-center shadow-xs ring-1 ring-white/90">
              {item.badge > 99 ? "99+" : item.badge}
            </span>
          )}
        </div>
        <span
          className={`${styles.tabLabelAnimated} text-[10px] mt-0.5 leading-none tracking-tight truncate max-w-full ${
            isVisualActive ? "text-[#102e50]" : ""
          }`}
        >
          {item.label}
        </span>
      </Link>
    );
  };

  return (
    <nav
      aria-label="Navigasi Bawah Mobile"
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden print:hidden px-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-5 pointer-events-none"
    >
      <div
        ref={barRef}
        className="relative mx-auto max-w-md h-[64px] flex items-stretch pointer-events-auto drop-shadow-[0_14px_30px_rgba(16,46,80,0.20)]"
      >
        {/* Kapsul Aktif Glossy yang Meluncur Halus Antar Tab */}
        {pillRect && (
          <div
            aria-hidden="true"
            style={{
              width: `${pillRect.width}px`,
              transform: `translate3d(${pillRect.x}px, 0, 0) scale(${
                resolvedSideIndex >= 0 ? 1 : 0.85
              })`,
              opacity: resolvedSideIndex >= 0 ? 1 : 0,
            }}
            className={`${styles.slidingPill} ${
              animatePill ? styles.slidingPillAnimated : ""
            } pointer-events-none absolute top-[6px] bottom-[6px] left-0 z-[5] rounded-[18px] flex flex-col items-center justify-end pb-[2px]`}
          >
            {/* Titik Indikator Gold PSPK ikut meluncur bersama kapsul */}
            <span className="w-4 h-[3px] rounded-full bg-[#f2af3e] shadow-[0_0_8px_rgba(242,175,62,0.95)]" />
          </div>
        )}

        {/* Sayap Kiri — Reflective Glossy iPhone Liquid Glass */}
        <div
          className={`${styles.glassSurface} relative flex-1 rounded-l-[24px] border-y border-l border-white/85 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.98),inset_1.5px_0_1px_rgba(255,255,255,0.75),inset_0_-2px_5px_rgba(255,255,255,0.55),inset_0_-1px_0_rgba(16,46,80,0.16)] grid ${
            leftItems.length === 1 ? "grid-cols-1" : "grid-cols-2"
          } items-center pl-2 pr-1`}
        >
          <span
            aria-hidden="true"
            className={`${styles.glassGloss} absolute inset-0 rounded-l-[24px] overflow-hidden pointer-events-none`}
          />
          {leftItems.map((item, idx) => renderSideItem(item, idx))}
        </div>

        {/* Lengkungan Tengah (Notch Glossy Glass + Specular Bevel Rim) */}
        <div className="relative w-[92px] shrink-0 flex flex-col items-center justify-end pb-1.5">
          {/* Lapisan Kaca Refraksi & Kilau Glossy Terpotong Kurva Cekung */}
          <div
            aria-hidden="true"
            style={{
              clipPath: NOTCH_CLIP_PATH,
              WebkitClipPath: NOTCH_CLIP_PATH,
            }}
            className={`${styles.glassSurface} absolute inset-0 pointer-events-none shadow-[inset_0_-2px_5px_rgba(255,255,255,0.55)]`}
          >
            <span className={`${styles.glassGloss} absolute inset-0 pointer-events-none`} />
          </div>

          {/* Garis Kilau Specular & Bevel Kaca Kurva Cekung (iPhone Glass Rim) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 92 64"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <path
              d="M0 1.8 C19 1.8 20 39.8 46 39.8 C72 39.8 73 1.8 92 1.8"
              fill="none"
              stroke="rgba(255, 255, 255, 0.48)"
              strokeWidth="3"
            />
            <path
              d="M0 0.6 C19 0.6 20 38.6 46 38.6 C72 38.6 73 0.6 92 0.6"
              fill="none"
              stroke="rgba(255, 255, 255, 0.98)"
              strokeWidth="1.3"
            />
            <path
              d="M0 2.2 C19 2.2 20 40.2 46 40.2 C72 40.2 73 2.2 92 2.2"
              fill="none"
              stroke="rgba(16, 46, 80, 0.12)"
              strokeWidth="0.75"
            />
            <line
              x1="0"
              y1="62.2"
              x2="92"
              y2="62.2"
              stroke="rgba(255, 255, 255, 0.55)"
              strokeWidth="2"
            />
            <line
              x1="0"
              y1="63.4"
              x2="92"
              y2="63.4"
              stroke="rgba(16, 46, 80, 0.16)"
              strokeWidth="0.9"
            />
          </svg>

          {/* Tombol Tengah Mengambang — Ultra-Glossy Navy Crystal + Emas PSPK */}
          <Link
            href={centerAction.href}
            aria-label={centerAction.ariaLabel || centerAction.label}
            aria-current={centerAction.isActive ? "page" : undefined}
            title={centerAction.ariaLabel || centerAction.label}
            onClick={() => {
              if (!isCenterVisualActive) {
                setPendingTab({ href: centerAction.href, atPathname: pathname });
              }
            }}
            style={{
              background:
                "linear-gradient(155deg, #2b66a8 0%, #102e50 48%, #051120 100%)",
            }}
            className={`${styles.tabLink} ${styles.centerOrbAnimated} group absolute left-1/2 -translate-x-1/2 -top-[24px] z-20 w-[54px] h-[54px] rounded-full flex items-center justify-center touch-manipulation active:scale-95 ${
              isCenterVisualActive
                ? "scale-[1.06] -translate-y-0.5 ring-2 ring-[#f2af3e] ring-offset-2 ring-offset-white/75 shadow-[0_16px_32px_rgba(16,46,80,0.48),0_0_16px_rgba(242,175,62,0.45),inset_0_1.5px_1.5px_rgba(255,255,255,0.85),inset_0_-2px_6px_rgba(0,0,0,0.45)]"
                : "border border-white/60 shadow-[0_14px_28px_rgba(16,46,80,0.46),0_4px_10px_rgba(16,46,80,0.28),inset_0_1.5px_1.5px_rgba(255,255,255,0.82),inset_0_-2px_5px_rgba(0,0,0,0.45)]"
            } text-[#f2af3e]`}
          >
            {/* Lapisan kilau wet-gloss cermin atas & pantulan caustic bawah */}
            <span
              aria-hidden="true"
              className="absolute inset-0 rounded-full overflow-hidden pointer-events-none"
            >
              <span
                className="block mx-1 mt-0.5 h-[25px] rounded-t-full rounded-b-[45%]"
                style={{
                  background:
                    "linear-gradient(180deg, rgba(255, 255, 255, 0.88) 0%, rgba(255, 255, 255, 0.42) 56%, rgba(255, 255, 255, 0.06) 96%, transparent 100%)",
                }}
              />
              <span
                className="absolute inset-x-1 bottom-0.5 h-5 rounded-full"
                style={{
                  background:
                    "radial-gradient(ellipse at 50% 100%, rgba(242, 175, 62, 0.34) 0%, rgba(180, 215, 255, 0.24) 48%, transparent 78%)",
                }}
              />
            </span>
            <CenterIcon
              className="relative z-10 w-6 h-6 drop-shadow-[0_1.5px_3px_rgba(0,0,0,0.45)]"
              strokeWidth={2.5}
            />
            {(centerAction.badge ?? 0) > 0 && (
              <span className="absolute -top-0.5 -right-0.5 z-20 bg-[#a8281c] text-white text-[9px] font-bold px-1.5 min-w-[18px] h-[18px] rounded-full flex items-center justify-center shadow-xs border-2 border-white">
                {(centerAction.badge ?? 0) > 99 ? "99+" : centerAction.badge}
              </span>
            )}
          </Link>

          <span
            className={`${styles.tabLabelAnimated} relative z-10 text-[10px] leading-none tracking-tight ${
              isCenterVisualActive ? "font-bold text-[#102e50]" : "font-semibold text-[#2c3e55]"
            }`}
          >
            {centerAction.label}
          </span>
        </div>

        {/* Sayap Kanan — Reflective Glossy iPhone Liquid Glass */}
        <div
          className={`${styles.glassSurface} relative flex-1 rounded-r-[24px] border-y border-r border-white/85 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.98),inset_-1.5px_0_1px_rgba(255,255,255,0.75),inset_0_-2px_5px_rgba(255,255,255,0.55),inset_0_-1px_0_rgba(16,46,80,0.16)] grid ${
            rightItems.length === 1 ? "grid-cols-1" : "grid-cols-2"
          } items-center pl-1 pr-2`}
        >
          <span
            aria-hidden="true"
            className={`${styles.glassGloss} absolute inset-0 rounded-r-[24px] overflow-hidden pointer-events-none`}
          />
          {rightItems.map((item, idx) => renderSideItem(item, idx + leftItems.length))}
        </div>
      </div>
    </nav>
  );
}
