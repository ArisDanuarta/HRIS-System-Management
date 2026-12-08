"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, ShieldCheck, Menu } from "lucide-react";
import { AppSwitcher } from "@pspk/ui";
import { UserNav } from "./user-nav";
import { NotificationBell } from "./notification-bell";
import { RoleViewType } from "./app-sidebar";
import { resolveAppUrl } from "@pspk/shared";

export interface AppTopbarProps {
  user: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    roleName?: string;
  };
  currentRole?: RoleViewType;
  isCollapsed: boolean;
  isSuperAdmin?: boolean;
  canAccessSysmgmt?: boolean;
  sysmgmtUrl?: string;
  onRoleChange?: (role: RoleViewType) => void;
  onToggleMobile?: () => void;
  isMounted?: boolean;
}

export function AppTopbar({
  user,
  currentRole = "admin_hr",
  isCollapsed,
  isSuperAdmin = false,
  canAccessSysmgmt = false,
  sysmgmtUrl,
  onRoleChange,
  onToggleMobile,
  isMounted = true,
}: AppTopbarProps) {
  const pathname = usePathname();
  const effectiveSysmgmtUrl = resolveAppUrl("sysmgmt", sysmgmtUrl);

  // Derive breadcrumb page title from pathname
  const getPageTitle = () => {
    if (pathname === "/" || pathname === "/dashboard") return "Beranda";
    if (pathname.startsWith("/kalender")) return "Kalender Kerja";
    if (pathname.startsWith("/rekrutmen")) return "Rekrutmen";
    if (pathname.startsWith("/cv-vault")) return "Arsip CV";
    if (pathname.startsWith("/notifikasi")) return "Pusat Notifikasi";
    if (pathname.startsWith("/komunikasi")) return "Komunikasi & Pengumuman";
    if (pathname.startsWith("/karyawan/struktur")) return "Bagan Struktur Organisasi";
    if (pathname.startsWith("/karyawan/ikatan-kerja")) return "Status Kepegawaian";
    if (pathname.startsWith("/karyawan/organisasi")) return "Struktur Organisasi";
    if (pathname.startsWith("/karyawan")) {
      return currentRole === "manager" ? "Tim Saya" : "Direktori Pegawai";
    }
    if (pathname.startsWith("/cuti/persetujuan")) return "Permohonan Cuti";
    if (pathname.startsWith("/absensi/rekap")) {
      return currentRole === "manager" ? "Presensi Tim" : "Presensi Pegawai";
    }
    if (pathname.startsWith("/cuti")) return "Cuti Saya";
    if (pathname.startsWith("/absensi")) return "Presensi Saya";
    if (pathname.startsWith("/timesheet/persetujuan")) {
      return "Persetujuan Timesheet";
    }
    if (pathname.startsWith("/timesheet")) return "Timesheet Saya";
    if (pathname.startsWith("/tata-kelola/payroll")) return "Pengaturan Payroll & Pajak";
    if (pathname.startsWith("/tata-kelola")) return "Tata Kelola HR";
    if (pathname.startsWith("/payroll")) return "Penggajian";
    if (pathname.startsWith("/slip-gaji")) return "Slip Gaji";
    if (pathname.startsWith("/kinerja")) {
      return currentRole === "staff"
        ? "Kinerja Saya"
        : currentRole === "manager"
          ? "Kinerja Tim"
          : "Kinerja Organisasi";
    }
    if (pathname.startsWith("/profil")) return "Profil Saya";
    return "Portal HRIS";
  };

  return (
    <header
      className={`fixed top-0 right-0 h-[calc(4rem+env(safe-area-inset-top,0px))] md:h-16 pt-[env(safe-area-inset-top,0px)] md:pt-0 bg-gradient-to-b from-white/78 via-white/58 to-[#eef4ff]/65 backdrop-blur-xl saturate-[195%] z-40 flex items-center justify-between px-3 sm:px-6 lg:px-8 border-b border-white/85 shadow-[0_6px_22px_rgba(16,46,80,0.07),inset_0_1px_0_rgba(255,255,255,0.96),inset_0_-1px_0_rgba(16,46,80,0.06)] print:hidden ${
        isMounted ? "motion-safe:transition-[left] motion-safe:duration-[340ms] motion-safe:ease-[cubic-bezier(0.22,1,0.36,1)]" : ""
      } left-0 ${
        isCollapsed ? "md:left-20" : "left-0 md:left-[264px]"
      }`}
    >
      {/* Left: Hamburger Button & Breadcrumbs */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {/* Hamburger Button for Mobile */}
        <button
          type="button"
          onClick={onToggleMobile}
          className="p-2 -ml-1 rounded-xl text-slate-600 hover:text-[#102e50] hover:bg-slate-100/80 md:hidden transition-colors cursor-pointer shrink-0"
          aria-label="Buka menu navigasi"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Breadcrumb Path */}
        <div className="flex items-center gap-1.5 text-xs text-[#5b6675] min-w-0">
          <span className="text-[#5b6675]/80 hover:text-[#102e50] transition-colors hidden sm:inline shrink-0">
            Portal HRIS
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-[#c4c6cf] hidden sm:inline shrink-0" />
          {pathname.startsWith("/tata-kelola/payroll") && (
            <>
              <Link
                href="/tata-kelola"
                className="text-[#5b6675]/80 hover:text-[#102e50] transition-colors hidden sm:inline shrink-0"
              >
                Tata Kelola HR
              </Link>
              <ChevronRight className="w-3.5 h-3.5 text-[#c4c6cf] hidden sm:inline shrink-0" />
            </>
          )}
          <span className="text-[#102e50] font-bold text-xs sm:text-sm truncate">
            {getPageTitle()}
          </span>
        </div>
      </div>

      {/* Center: Super Admin Perspective Switcher (disembunyikan di layar < lg agar tablet 768px tetap lega) */}
      {isSuperAdmin && onRoleChange && (
        <div className="hidden lg:flex items-center gap-1.5 bg-amber-50/90 border border-amber-300/80 px-2.5 py-1 rounded-lg shadow-xs">
          <div className="flex items-center gap-1 text-[11px] font-bold text-amber-900 mr-1 hidden lg:flex">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
            <span>Mode Pratinjau:</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onRoleChange("admin_hr")}
              title="Pratinjau modul & menu Admin HR"
              className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                currentRole === "admin_hr"
                  ? "bg-[#102e50] text-white shadow-xs"
                  : "text-slate-600 hover:text-[#102e50] hover:bg-amber-200/50"
              }`}
            >
              Admin HR
            </button>
            <button
              type="button"
              onClick={() => onRoleChange("manager")}
              title="Pratinjau modul & menu Manajer"
              className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                currentRole === "manager"
                  ? "bg-[#102e50] text-white shadow-xs"
                  : "text-slate-600 hover:text-[#102e50] hover:bg-amber-200/50"
              }`}
            >
              Manajer
            </button>
            <button
              type="button"
              onClick={() => onRoleChange("staff")}
              title="Pratinjau menu & halaman Staf"
              className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                currentRole === "staff"
                  ? "bg-[#102e50] text-white shadow-xs"
                  : "text-slate-600 hover:text-[#102e50] hover:bg-amber-200/50"
              }`}
            >
              Staf
            </button>
          </div>
        </div>
      )}

      {/* Right: AppSwitcher, Notifications & UserNav */}
      <div className="flex items-center gap-2 sm:gap-3">
        {/* App Switcher (HRIS <-> SysMgmt) - Hanya tampil jika akun memiliki hak akses ke Sysmgmt */}
        {canAccessSysmgmt && (
          <>
            <AppSwitcher
              currentApp="hris"
              sysmgmtUrl={effectiveSysmgmtUrl}
              canAccessSysmgmt={canAccessSysmgmt}
              userRoleName={user.roleName}
            />
            {/* Divider */}
            <div className="h-6 w-px bg-[#dee9fc] hidden sm:block" />
          </>
        )}

        {/* Notification Bell Live Dropdown */}
        <NotificationBell />

        {/* Divider */}
        <div className="h-6 w-px bg-[#dee9fc] hidden sm:block" />

        {/* User Navigation Dropdown */}
        <UserNav
          user={user}
          canAccessSysmgmt={canAccessSysmgmt}
          sysmgmtUrl={effectiveSysmgmtUrl}
        />
      </div>
    </header>
  );
}
