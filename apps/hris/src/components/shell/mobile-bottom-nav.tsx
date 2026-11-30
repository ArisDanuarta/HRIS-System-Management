"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Fingerprint,
  CalendarCheck,
  User,
  Plus,
  Clock,
} from "lucide-react";

export interface MobileBottomNavProps {
  pendingLeavesCount?: number;
  pendingTimesheetsCount?: number;
  currentRole?: string;
  isHourlyEmployee?: boolean;
  moduleFlags?: Record<string, boolean>;
}

interface NavTabItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isActive: boolean;
  badge?: number;
}

export function MobileBottomNav({
  pendingLeavesCount = 0,
  pendingTimesheetsCount = 0,
  currentRole,
  isHourlyEmployee = false,
  moduleFlags = {},
}: MobileBottomNavProps) {
  const pathname = usePathname();
  const timesheetEnabled = moduleFlags.timesheet !== false;
  const isReviewerRole = currentRole === "manager" || currentRole === "admin_hr";

  const leftItems: NavTabItem[] = [
    {
      href: "/dashboard",
      label: "Beranda",
      icon: LayoutDashboard,
      isActive: pathname === "/" || pathname === "/dashboard",
    },
    {
      href: "/absensi",
      label: "Presensi",
      icon: Fingerprint,
      isActive: pathname.startsWith("/absensi"),
    },
  ];

  const rightItems: NavTabItem[] = [
    {
      href: "/cuti",
      label: "Cuti",
      icon: CalendarCheck,
      isActive: pathname.startsWith("/cuti"),
      badge: currentRole !== "staff" && pendingLeavesCount > 0 ? pendingLeavesCount : undefined,
    },
    {
      href: "/profil",
      label: "Profil",
      icon: User,
      isActive: pathname.startsWith("/profil"),
    },
  ];

  // Aksi cepat utama di tombol tengah:
  // - Pegawai kontrak per jam -> catat timesheet (/timesheet)
  // - Manajer / Admin HR non-per-jam -> tinjau persetujuan timesheet (/timesheet/persetujuan)
  // - Pegawai bulanan lainnya -> ajukan cuti (/cuti/ajukan)
  const centerAction =
    timesheetEnabled && isHourlyEmployee
      ? {
          href: "/timesheet",
          label: "Timesheet",
          ariaLabel: "Tambah Catatan Timesheet",
          icon: Plus,
          isActive: pathname.startsWith("/timesheet"),
          badge: 0,
        }
      : timesheetEnabled && isReviewerRole
        ? {
            href: "/timesheet/persetujuan",
            label: "Timesheet",
            ariaLabel: "Persetujuan Timesheet",
            icon: Clock,
            isActive: pathname.startsWith("/timesheet"),
            badge: pendingTimesheetsCount,
          }
        : {
            href: "/cuti/ajukan",
            label: "Ajukan Cuti",
            ariaLabel: "Ajukan Cuti Baru",
            icon: Plus,
            isActive: pathname === "/cuti/ajukan",
            badge: 0,
          };

  const CenterIcon = centerAction.icon;

  const renderSideItem = (item: NavTabItem) => {
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`flex flex-col items-center justify-center min-h-[44px] py-1 px-1 rounded-xl transition-colors relative touch-manipulation ${
          item.isActive
            ? "text-[#102e50] font-bold"
            : "text-[#7c8594] hover:text-[#102e50] font-medium"
        }`}
      >
        <div className="relative flex items-center justify-center">
          <Icon className="w-5 h-5 shrink-0" />
          {item.badge !== undefined && item.badge > 0 && (
            <span className="absolute -top-1.5 -right-2 bg-[#a8281c] text-white text-[9px] font-bold px-1.5 min-w-[16px] h-4 rounded-full flex items-center justify-center shadow-xs">
              {item.badge > 99 ? "99+" : item.badge}
            </span>
          )}
        </div>
        <span className="text-[10px] mt-0.5 leading-none tracking-tight truncate max-w-full">
          {item.label}
        </span>
        {item.isActive && (
          <span
            aria-hidden="true"
            className="w-1.5 h-1.5 rounded-full bg-[#f2af3e] mt-1"
          />
        )}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Navigasi Bawah Mobile"
      className="fixed bottom-0 left-0 right-0 z-40 md:hidden px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-5 pointer-events-none"
    >
      <div className="relative mx-auto max-w-md h-[62px] flex items-stretch pointer-events-auto drop-shadow-[0_6px_22px_rgba(16,46,80,0.12)]">
        {/* Sayap Kiri */}
        <div className="flex-1 bg-white/97 backdrop-blur-md border-y border-l border-[#dee9fc] rounded-l-[22px] grid grid-cols-2 items-center pl-2 pr-1">
          {leftItems.map(renderSideItem)}
        </div>

        {/* Lengkungan Tengah (Concave Notch + Tombol Aksi Mengambang) */}
        <div className="relative w-[88px] shrink-0 flex flex-col items-center justify-end pb-1.5">
          <svg
            aria-hidden="true"
            viewBox="0 0 88 62"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <path
              d="M0 0 C18 0 19 36 44 36 C69 36 70 0 88 0 L88 62 L0 62 Z"
              fill="rgba(255, 255, 255, 0.97)"
            />
            <path
              d="M0 0.5 C18 0.5 19 36.5 44 36.5 C69 36.5 70 0.5 88 0.5"
              fill="none"
              stroke="#dee9fc"
              strokeWidth="1"
            />
            <line x1="0" y1="61.5" x2="88" y2="61.5" stroke="#dee9fc" strokeWidth="1" />
          </svg>

          <Link
            href={centerAction.href}
            aria-label={centerAction.ariaLabel}
            title={centerAction.ariaLabel}
            className={`absolute left-1/2 -translate-x-1/2 -top-[24px] w-[54px] h-[54px] rounded-full flex items-center justify-center shadow-[0_8px_18px_rgba(16,46,80,0.32)] transition-transform active:scale-95 touch-manipulation ${
              centerAction.isActive
                ? "bg-[#1a4473] ring-2 ring-[#f2af3e]"
                : "bg-[#102e50] hover:bg-[#1a4473]"
            } text-[#f2af3e]`}
          >
            <CenterIcon className="w-6 h-6" strokeWidth={2.5} />
            {centerAction.badge > 0 && (
              <span className="absolute -top-0.5 -right-0.5 bg-[#a8281c] text-white text-[9px] font-bold px-1.5 min-w-[18px] h-[18px] rounded-full flex items-center justify-center shadow-xs border-2 border-white">
                {centerAction.badge > 99 ? "99+" : centerAction.badge}
              </span>
            )}
          </Link>

          <span
            className={`relative z-10 text-[10px] leading-none tracking-tight ${
              centerAction.isActive ? "font-bold text-[#102e50]" : "font-semibold text-[#5b6675]"
            }`}
          >
            {centerAction.label}
          </span>
        </div>

        {/* Sayap Kanan */}
        <div className="flex-1 bg-white/97 backdrop-blur-md border-y border-r border-[#dee9fc] rounded-r-[22px] grid grid-cols-2 items-center pl-1 pr-2">
          {rightItems.map(renderSideItem)}
        </div>
      </div>
    </nav>
  );
}
