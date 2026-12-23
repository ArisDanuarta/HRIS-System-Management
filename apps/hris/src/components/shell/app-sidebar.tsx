"use client";

import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  Receipt,
  TrendingUp,
  CheckSquare,
  CalendarClock,
  LineChart,
  User,
  Fingerprint,
  Calendar,
  PanelLeftClose,
  PanelLeftOpen,
  Clock,
  Network,
  CalendarRange,
  Mail,
  SlidersHorizontal,
  X,
  FolderSearch,
  Briefcase,
  UserMinus,
  FileCheck2,
  ShieldCheck,
} from "lucide-react";
import { ModuleFlags, isModuleActive } from "@pspk/db";
import styles from "./app-sidebar.module.css";

interface SidebarNavContextValue {
  optimisticHref: string | null;
  hasMeasuredPill: boolean;
  onSelectItem: (href: string) => void;
}

const SidebarNavContext = createContext<SidebarNavContextValue>({
  optimisticHref: null,
  hasMeasuredPill: false,
  onSelectItem: () => {},
});

export type RoleViewType = "admin_hr" | "manager" | "staff";

export interface AppSidebarProps {
  currentRole: RoleViewType;
  userPermissions?: string[];
  hasLinkedEmployee?: boolean;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  employeeCount?: number;
  pendingLeavesCount?: number;
  remainingLeaveDays?: number;
  pendingTimesheetsCount?: number;
  pendingOffboardingTasksCount?: number;
  pendingItClearanceCount?: number;
  isHourlyEmployee?: boolean;
  moduleFlags?: ModuleFlags;
  canAccessTalentPool?: boolean;
  canAccessRecruitment?: boolean;
  canAccessPayroll?: boolean;
  canAccessTataKelola?: boolean;
  canAccessOffboardingHr?: boolean;
  canAccessOffboardingIt?: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  isMounted?: boolean;
}

export function AppSidebar({
  currentRole,
  userPermissions = [],
  hasLinkedEmployee = false,
  isCollapsed,
  onToggleCollapse,
  employeeCount = 0,
  pendingLeavesCount = 0,
  remainingLeaveDays = 0,
  pendingTimesheetsCount = 0,
  pendingOffboardingTasksCount = 0,
  pendingItClearanceCount = 0,
  isHourlyEmployee = false,
  moduleFlags,
  canAccessTalentPool = false,
  canAccessRecruitment = false,
  canAccessPayroll = true,
  canAccessTataKelola = true,
  canAccessOffboardingHr = false,
  canAccessOffboardingIt = false,
  mobileOpen = false,
  onCloseMobile,
  isMounted = true,
}: AppSidebarProps) {
  const pathname = usePathname();

  const prevPathnameRef = useRef(pathname);

  // Tutup sidebar mobile secara otomatis HANYA ketika rute halaman benar-benar berpindah
  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      if (mobileOpen && onCloseMobile) {
        onCloseMobile();
      }
    }
  }, [pathname, mobileOpen, onCloseMobile]);

  // Tutup saat menekan tombol Escape di keyboard
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && mobileOpen && onCloseMobile) {
        onCloseMobile();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  // Kunci scroll body saat drawer sidebar mobile terbuka
  useEffect(() => {
    if (mobileOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [mobileOpen]);

  // Visibilitas Modul Dinamis Berdasarkan Konfigurasi Sistem
  const showOrgChart = isModuleActive(moduleFlags || {}, "org_chart");
  const showPerformance = isModuleActive(moduleFlags || {}, "performance");
  const showTimesheet = isModuleActive(moduleFlags || {}, "timesheet");
  const showTalentPool = isModuleActive(moduleFlags || {}, "talent_pool") && canAccessTalentPool;
  const showRecruitment = isModuleActive(moduleFlags || {}, "recruitment") && canAccessRecruitment;

  const [pendingNav, setPendingNav] = useState<{ href: string; atPathname: string } | null>(null);
  const optimisticHref =
    pendingNav && pendingNav.atPathname === pathname ? pendingNav.href : null;

  const menuContainerRef = useRef<HTMLDivElement>(null);
  const hasMeasuredRef = useRef(false);
  const [pillRect, setPillRect] = useState<{ y: number; height: number } | null>(null);
  const [pillVisible, setPillVisible] = useState(false);
  const [animatePill, setAnimatePill] = useState(false);

  useLayoutEffect(() => {
    const containerEl = menuContainerRef.current;
    if (!containerEl) return;

    const measure = () => {
      const activeEl = containerEl.querySelector<HTMLElement>('[data-nav-active="true"]');
      if (!activeEl) {
        setPillVisible(false);
        if (!hasMeasuredRef.current) {
          hasMeasuredRef.current = true;
          requestAnimationFrame(() => setAnimatePill(true));
        }
        return;
      }

      const containerBounds = containerEl.getBoundingClientRect();
      const activeBounds = activeEl.getBoundingClientRect();
      setPillRect({
        y: activeBounds.top - containerBounds.top,
        height: activeBounds.height,
      });
      setPillVisible(true);

      if (!hasMeasuredRef.current) {
        hasMeasuredRef.current = true;
        requestAnimationFrame(() => setAnimatePill(true));
      }
    };

    const frameId = requestAnimationFrame(measure);
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(measure);
      observer.observe(containerEl);
    }

    return () => {
      cancelAnimationFrame(frameId);
      observer?.disconnect();
    };
  }, [
    pathname,
    optimisticHref,
    currentRole,
    isCollapsed,
    showOrgChart,
    showPerformance,
    showTimesheet,
    showTalentPool,
    showRecruitment,
    pendingOffboardingTasksCount,
    pendingItClearanceCount,
    canAccessOffboardingHr,
    canAccessOffboardingIt,
  ]);

  const isNavActive = (href: string) => {
    if (href === "/dashboard") {
      return pathname === "/" || pathname === "/dashboard";
    }
    if (href === "/karyawan") {
      return (
        pathname === "/karyawan" ||
        (pathname.startsWith("/karyawan/") &&
          !pathname.startsWith("/karyawan/organisasi") &&
          !pathname.startsWith("/karyawan/ikatan-kerja") &&
          !pathname.startsWith("/karyawan/struktur"))
      );
    }
    if (href === "/karyawan/struktur") {
      return pathname.startsWith("/karyawan/struktur");
    }
    if (href === "/karyawan/organisasi") {
      return pathname.startsWith("/karyawan/organisasi");
    }
    if (href === "/karyawan/ikatan-kerja") {
      return pathname.startsWith("/karyawan/ikatan-kerja");
    }
    if (href === "/absensi/rekap") {
      return pathname.startsWith("/absensi/rekap") || pathname.startsWith("/cuti/pengaturan");
    }
    if (href === "/absensi") {
      return (
        pathname === "/absensi" ||
        (pathname.startsWith("/absensi/") && !pathname.startsWith("/absensi/rekap"))
      );
    }
    if (href === "/cuti/persetujuan") {
      return pathname.startsWith("/cuti/persetujuan");
    }
    if (href === "/cuti") {
      return (
        (pathname === "/cuti" || pathname.startsWith("/cuti/")) &&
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
    if (href === "/kalender") {
      return pathname.startsWith("/kalender");
    }
    if (href === "/offboarding/tugas-it") {
      return pathname.startsWith("/offboarding/tugas-it");
    }
    if (href === "/offboarding") {
      return (
        pathname === "/offboarding" ||
        (pathname.startsWith("/offboarding/") && !pathname.startsWith("/offboarding/tugas-it"))
      );
    }
    if (href === "/tata-kelola") {
      return (
        pathname.startsWith("/tata-kelola") ||
        pathname.startsWith("/karyawan/organisasi") ||
        pathname.startsWith("/karyawan/ikatan-kerja") ||
        pathname.startsWith("/cuti/pengaturan") ||
        pathname.startsWith("/payroll/pengaturan") ||
        pathname.startsWith("/payroll/komponen")
      );
    }
    return pathname.startsWith(href);
  };

  const renderPersonalSection = (includeKinerja = false) => (
    <>
      <div className="my-3 mx-4 border-t border-white/10" />

      {!isCollapsed && (
        <div className="px-5 pb-1">
          <span className="text-[11px] uppercase tracking-wider text-[#adc8f2]/80 font-bold">
            Layanan Mandiri
          </span>
        </div>
      )}
      <nav className="flex flex-col gap-1 px-2.5">
        <NavItem
          href="/profil"
          label="Profil Saya"
          icon={<User className="w-5 h-5 shrink-0" />}
          isActive={isNavActive("/profil")}
          isCollapsed={isCollapsed}
        />
        <NavItem
          href="/absensi"
          label="Presensi Saya"
          icon={<Fingerprint className="w-5 h-5 shrink-0" />}
          isActive={isNavActive("/absensi")}
          isCollapsed={isCollapsed}
        />
        <NavItem
          href="/cuti"
          label="Cuti Saya"
          icon={<Calendar className="w-5 h-5 shrink-0" />}
          isActive={isNavActive("/cuti")}
          isCollapsed={isCollapsed}
          badge={
            <span className="bg-[#0c233d] text-[#ffddb0] text-[11px] px-2 py-0.5 rounded font-semibold">
              {remainingLeaveDays} Hari
            </span>
          }
        />
        <NavItem
          href="/slip-gaji"
          label="Slip Gaji"
          icon={<Receipt className="w-5 h-5 shrink-0" />}
          isActive={isNavActive("/slip-gaji")}
          isCollapsed={isCollapsed}
        />
        <NavItem
          href="/panduan-pajak"
          label="Panduan Pajak"
          icon={<CheckSquare className="w-5 h-5 shrink-0" />}
          isActive={isNavActive("/panduan-pajak")}
          isCollapsed={isCollapsed}
        />
        <NavItem
          href="/resign-saya"
          label="Resign Saya"
          icon={<UserMinus className="w-5 h-5 shrink-0" />}
          isActive={isNavActive("/resign-saya")}
          isCollapsed={isCollapsed}
        />
        {isHourlyEmployee && showTimesheet && (
          <NavItem
            href="/timesheet"
            label="Timesheet Saya"
            icon={<Clock className="w-5 h-5 shrink-0" />}
            isActive={isNavActive("/timesheet")}
            isCollapsed={isCollapsed}
          />
        )}
        {includeKinerja && showPerformance && (
          <NavItem
            href="/kinerja"
            label="Kinerja Saya"
            icon={<LineChart className="w-5 h-5 shrink-0" />}
            isActive={isNavActive("/kinerja")}
            isCollapsed={isCollapsed}
          />
        )}
      </nav>
    </>
  );

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 md:hidden print:hidden animate-in fade-in duration-200"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest("a") && mobileOpen && onCloseMobile) {
            onCloseMobile();
          }
        }}
        className={`${styles.sidebarGlass} fixed left-0 top-0 h-full text-white z-50 flex flex-col justify-between select-none print:hidden ${
          isMounted ? styles.asideAnimated : ""
        } ${
          mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } ${
          isCollapsed ? "w-[272px] md:w-20" : "w-[272px] md:w-[264px]"
        }`}
      >
        {/* Brand Header — Dark Glass Bezel */}
        <div
          className={`${styles.sidebarHeaderGlass} h-[calc(4rem+env(safe-area-inset-top,0px))] md:h-16 pt-[env(safe-area-inset-top,0px)] md:pt-0 px-3.5 flex items-center justify-between border-b border-white/15 shrink-0`}
        >
          {isCollapsed ? (
            <div className="w-10 h-10 rounded-xl bg-white/95 p-1.5 shadow-[0_4px_12px_rgba(5,16,30,0.28),inset_0_1px_0_rgba(255,255,255,1)] border border-white/40 flex items-center justify-center shrink-0 mx-auto">
              <Image
                alt="Logo PSPK"
                className="w-full h-full object-contain"
                src="/images/logo_pspk_circle.jpg"
                width={2048}
                height={2048}
                unoptimized
                priority
              />
            </div>
          ) : (
            <div className="h-11 px-3 py-1 bg-white/95 rounded-xl shadow-[0_4px_12px_rgba(5,16,30,0.24),inset_0_1px_0_rgba(255,255,255,1)] border border-white/40 flex items-center justify-between flex-1 transition-all">
              <Image
                alt="Pusat Studi Pendidikan dan Kebijakan"
                className="h-7 w-auto object-contain"
                src="/images/logo_pspk_horizontal.png"
                width={485}
                height={80}
                style={{ width: "auto" }}
                unoptimized
                priority
              />
              <span className="text-[9px] font-bold tracking-wider text-[#805600] bg-[#feba48]/30 px-1.5 py-0.5 rounded uppercase">
                HRIS
              </span>
            </div>
          )}

          {/* Mobile Close Button */}
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-xl text-white/75 hover:text-white hover:bg-white/15 md:hidden ml-2 transition-colors cursor-pointer shrink-0"
            aria-label="Tutup navigasi"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Navigation Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <SidebarNavContext.Provider
            value={{
              optimisticHref,
              hasMeasuredPill: pillRect !== null,
              onSelectItem: (href) => setPendingNav({ href, atPathname: pathname }),
            }}
          >
            <div ref={menuContainerRef} className="relative flex flex-col">
              {/* Kapsul Aktif Dark-Glass Glossy yang Meluncur Halus Antar Menu */}
              {pillRect && (
                <div
                  aria-hidden="true"
                  style={{
                    height: `${pillRect.height}px`,
                    transform: `translate3d(0, ${pillRect.y}px, 0) scale(${
                      pillVisible ? 1 : 0.96
                    })`,
                    opacity: pillVisible ? 1 : 0,
                  }}
                  className={`${styles.slidingPill} ${
                    animatePill ? styles.slidingPillAnimated : ""
                  } pointer-events-none absolute top-0 left-2.5 right-2.5 z-[1] rounded-xl flex items-center`}
                >
                  <span className="w-1 h-5 rounded-full bg-[#f2af3e] ml-0.5 shadow-[0_0_10px_rgba(242,175,62,0.95)]" />
                </div>
              )}

        {/* ADMIN HR VIEW NAVIGATION */}
        {currentRole === "admin_hr" && (
          <div className="py-3">
            {!isCollapsed && (
              <div className="px-5 py-2 flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-[#adc8f2]/80 font-bold">
                  Manajemen Organisasi
                </span>
                <span className="bg-[#feba48]/20 text-[#ffddb0] text-[10px] px-1.5 py-0.5 rounded font-bold">
                  HR ADMIN
                </span>
              </div>
            )}
            <nav className="flex flex-col gap-1 px-2.5">
              <NavItem
                href="/dashboard"
                label="Beranda"
                icon={<LayoutDashboard className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/dashboard")}
                isCollapsed={isCollapsed}
              />
              <NavItem
                href="/kalender"
                label="Kalender Kerja"
                icon={<CalendarRange className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/kalender")}
                isCollapsed={isCollapsed}
              />
              <NavItem
                href="/karyawan"
                label="Direktori Pegawai"
                icon={<Users className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/karyawan")}
                isCollapsed={isCollapsed}
                badge={
                  <span className="bg-[#feba48] text-[#805600] text-[10px] px-2 py-0.5 rounded font-bold">
                    {employeeCount}
                  </span>
                }
              />
              {showOrgChart && (
                <NavItem
                  href="/karyawan/struktur"
                  label="Bagan Organisasi"
                  icon={<Network className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/karyawan/struktur")}
                  isCollapsed={isCollapsed}
                />
              )}
              {showRecruitment && (
                <NavItem
                  href="/rekrutmen"
                  label="Rekrutmen"
                  icon={<Briefcase className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/rekrutmen")}
                  isCollapsed={isCollapsed}
                />
              )}
              {showTalentPool && (
                <NavItem
                  href="/cv-vault"
                  label="Arsip CV"
                  icon={<FolderSearch className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/cv-vault")}
                  isCollapsed={isCollapsed}
                />
              )}
              <NavItem
                href="/absensi/rekap"
                label="Presensi Pegawai"
                icon={<CalendarCheck className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/absensi/rekap") || pathname.startsWith("/cuti/persetujuan")}
                isCollapsed={isCollapsed}
                badge={
                  pendingLeavesCount > 0 ? (
                    <span className="bg-[#ba1a1a] text-white text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                      {pendingLeavesCount}
                    </span>
                  ) : undefined
                }
              />
              {canAccessPayroll && (
                <NavItem
                  href="/payroll"
                  label="Penggajian"
                  icon={<Receipt className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/payroll")}
                  isCollapsed={isCollapsed}
                />
              )}
              {showTimesheet && (
                <NavItem
                  href="/timesheet/persetujuan"
                  label="Persetujuan Timesheet"
                  icon={<Clock className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/timesheet/persetujuan")}
                  isCollapsed={isCollapsed}
                  badge={
                    pendingTimesheetsCount > 0 ? (
                      <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
                        {pendingTimesheetsCount}
                      </span>
                    ) : undefined
                  }
                />
              )}
              {canAccessOffboardingHr && (
                <NavItem
                  href="/offboarding"
                  label="Offboarding"
                  icon={<UserMinus className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/offboarding")}
                  isCollapsed={isCollapsed}
                />
              )}
              {canAccessOffboardingIt && (
                <NavItem
                  href="/offboarding/tugas-it"
                  label="Tugas IT Offboarding"
                  icon={<ShieldCheck className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/offboarding/tugas-it")}
                  isCollapsed={isCollapsed}
                  badge={
                    pendingItClearanceCount > 0 ? (
                      <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
                        {pendingItClearanceCount}
                      </span>
                    ) : undefined
                  }
                />
              )}
              {pendingOffboardingTasksCount > 0 && (
                <NavItem
                  href="/persetujuan-offboarding"
                  label="Persetujuan Offboarding"
                  icon={<FileCheck2 className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/persetujuan-offboarding")}
                  isCollapsed={isCollapsed}
                  badge={
                    <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
                      {pendingOffboardingTasksCount}
                    </span>
                  }
                />
              )}
              {showPerformance && (
                <NavItem
                  href="/kinerja"
                  label="Kinerja Organisasi"
                  icon={<TrendingUp className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/kinerja")}
                  isCollapsed={isCollapsed}
                />
              )}
              <NavItem
                href="/komunikasi/baru"
                label="Pengumuman Email"
                icon={<Mail className="w-5 h-5 shrink-0" />}
                isActive={pathname.startsWith("/komunikasi")}
                isCollapsed={isCollapsed}
              />
              {canAccessTataKelola && (
                <NavItem
                  href="/tata-kelola"
                  label="Tata Kelola HR"
                  icon={<SlidersHorizontal className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/tata-kelola")}
                  isCollapsed={isCollapsed}
                />
              )}
            </nav>

            {renderPersonalSection(false)}
          </div>
        )}

        {/* MANAGER VIEW NAVIGATION */}
        {currentRole === "manager" && (
          <div className="py-3">
            {!isCollapsed && (
              <div className="px-5 py-2 flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-[#adc8f2]/80 font-bold">
                  Manajemen Tim
                </span>
                <span className="bg-[#feba48]/20 text-[#ffddb0] text-[10px] px-1.5 py-0.5 rounded font-bold">
                  MANAJER
                </span>
              </div>
            )}
            <nav className="flex flex-col gap-1 px-2.5">
              <NavItem
                href="/dashboard"
                label="Beranda"
                icon={<LayoutDashboard className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/dashboard")}
                isCollapsed={isCollapsed}
              />
              <NavItem
                href="/kalender"
                label="Kalender Kerja"
                icon={<CalendarRange className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/kalender")}
                isCollapsed={isCollapsed}
              />
              <NavItem
                href="/karyawan?view=team"
                label="Tim Saya"
                icon={<Users className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/karyawan")}
                isCollapsed={isCollapsed}
              />
              {showOrgChart && (
                <NavItem
                  href="/karyawan/struktur"
                  label="Bagan Organisasi"
                  icon={<Network className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/karyawan/struktur")}
                  isCollapsed={isCollapsed}
                />
              )}
              {showRecruitment && (
                <NavItem
                  href="/rekrutmen"
                  label="Rekrutmen"
                  icon={<Briefcase className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/rekrutmen")}
                  isCollapsed={isCollapsed}
                />
              )}
              {showTalentPool && (
                <NavItem
                  href="/cv-vault"
                  label="Arsip CV"
                  icon={<FolderSearch className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/cv-vault")}
                  isCollapsed={isCollapsed}
                />
              )}
              <NavItem
                href="/cuti/persetujuan"
                label="Persetujuan Cuti"
                icon={<CheckSquare className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/cuti/persetujuan")}
                isCollapsed={isCollapsed}
                badge={
                  pendingLeavesCount > 0 ? (
                    <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
                      {pendingLeavesCount}
                    </span>
                  ) : undefined
                }
              />
              <NavItem
                href="/absensi/rekap"
                label="Presensi Tim"
                icon={<CalendarClock className="w-5 h-5 shrink-0" />}
                isActive={pathname.startsWith("/absensi/rekap")}
                isCollapsed={isCollapsed}
              />
              {showTimesheet && (
                <NavItem
                  href="/timesheet/persetujuan"
                  label="Persetujuan Timesheet"
                  icon={<Clock className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/timesheet/persetujuan")}
                  isCollapsed={isCollapsed}
                  badge={
                    pendingTimesheetsCount > 0 ? (
                      <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
                        {pendingTimesheetsCount}
                      </span>
                    ) : undefined
                  }
                />
              )}
              {pendingOffboardingTasksCount > 0 && (
                <NavItem
                  href="/persetujuan-offboarding"
                  label="Persetujuan Offboarding"
                  icon={<FileCheck2 className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/persetujuan-offboarding")}
                  isCollapsed={isCollapsed}
                  badge={
                    <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
                      {pendingOffboardingTasksCount}
                    </span>
                  }
                />
              )}
              {showPerformance && (
                <NavItem
                  href="/kinerja"
                  label="Kinerja Tim"
                  icon={<LineChart className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/kinerja")}
                  isCollapsed={isCollapsed}
                />
              )}
              <NavItem
                href="/komunikasi/baru"
                label="Kirim Email Tim"
                icon={<Mail className="w-5 h-5 shrink-0" />}
                isActive={pathname.startsWith("/komunikasi")}
                isCollapsed={isCollapsed}
              />
            </nav>

            {renderPersonalSection(false)}
          </div>
        )}

        {/* STAFF VIEW NAVIGATION */}
        {currentRole === "staff" && (
          <div className="py-3">
            {!isCollapsed && (
              <div className="px-5 py-2 flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-[#adc8f2]/80 font-bold">
                  Ringkasan
                </span>
                <span className="bg-[#feba48]/20 text-[#ffddb0] text-[10px] px-1.5 py-0.5 rounded font-bold">
                  STAFF
                </span>
              </div>
            )}
            <nav className="flex flex-col gap-1 px-2.5">
              <NavItem
                href="/dashboard"
                label="Beranda"
                icon={<LayoutDashboard className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/dashboard")}
                isCollapsed={isCollapsed}
              />
              <NavItem
                href="/kalender"
                label="Kalender Kerja"
                icon={<CalendarRange className="w-5 h-5 shrink-0" />}
                isActive={isNavActive("/kalender")}
                isCollapsed={isCollapsed}
              />
              {showOrgChart && (
                <NavItem
                  href="/karyawan/struktur"
                  label="Bagan Organisasi"
                  icon={<Network className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/karyawan/struktur")}
                  isCollapsed={isCollapsed}
                />
              )}
              {showRecruitment && (
                <NavItem
                  href="/rekrutmen"
                  label="Rekrutmen"
                  icon={<Briefcase className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/rekrutmen")}
                  isCollapsed={isCollapsed}
                />
              )}
              {showTalentPool && (
                <NavItem
                  href="/cv-vault"
                  label="Arsip CV"
                  icon={<FolderSearch className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/cv-vault")}
                  isCollapsed={isCollapsed}
                />
              )}
              {canAccessOffboardingIt && (
                <NavItem
                  href="/offboarding/tugas-it"
                  label="Tugas IT Offboarding"
                  icon={<ShieldCheck className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/offboarding/tugas-it")}
                  isCollapsed={isCollapsed}
                  badge={
                    pendingItClearanceCount > 0 ? (
                      <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
                        {pendingItClearanceCount}
                      </span>
                    ) : undefined
                  }
                />
              )}
              {pendingOffboardingTasksCount > 0 && (
                <NavItem
                  href="/persetujuan-offboarding"
                  label="Persetujuan Offboarding"
                  icon={<FileCheck2 className="w-5 h-5 shrink-0" />}
                  isActive={isNavActive("/persetujuan-offboarding")}
                  isCollapsed={isCollapsed}
                  badge={
                    <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
                      {pendingOffboardingTasksCount}
                    </span>
                  }
                />
              )}
            </nav>

            {renderPersonalSection(true)}
          </div>
        )}
            </div>
          </SidebarNavContext.Provider>
        </div>

      {/* Sidebar Footer — Dark Glass Bezel */}
      <div
        className={`${styles.sidebarFooterGlass} p-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] md:pb-3 border-t border-white/15 flex items-center justify-between text-[#adc8f2] text-xs shrink-0`}
      >
        {!isCollapsed && (
          <span className="text-[11px] opacity-80 truncate">v1.0.0 • PSPK Internal</span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={isCollapsed ? "Perluas Sidebar" : "Perkecil Sidebar"}
          className="p-1.5 rounded-lg hover:bg-white/12 hover:text-white transition-colors cursor-pointer ml-auto hidden md:inline-flex"
          title={isCollapsed ? "Perluas Sidebar" : "Perkecil Sidebar"}
        >
          {isCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>
      </div>
    </aside>
  </>
  );
}

interface NavItemProps {
  href: string;
  label: string;
  icon: React.ReactNode;
  isActive: boolean;
  isCollapsed: boolean;
  badge?: React.ReactNode;
  onClick?: () => void;
}

function NavItem({ href, label, icon, isActive, isCollapsed, badge, onClick }: NavItemProps) {
  const ctx = useContext(SidebarNavContext);
  const isVisualActive = ctx.optimisticHref ? ctx.optimisticHref === href : isActive;
  const showStaticFallbackPill = !ctx.hasMeasuredPill && isVisualActive;

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      data-nav-active={isVisualActive ? "true" : undefined}
      onClick={() => {
        if (!isVisualActive) {
          ctx.onSelectItem(href);
        }
        onClick?.();
      }}
      className={`${styles.navItemLink} ${styles.navItemAnimated} relative z-10 flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-[13px] group active:scale-[0.98] ${
        showStaticFallbackPill ? styles.slidingPill : ""
      } ${
        isVisualActive
          ? "text-white font-semibold"
          : "text-[#adc8f2] hover:bg-white/[0.08] hover:text-white font-medium"
      }`}
      title={label}
    >
      <div className="flex items-center gap-3 overflow-hidden">
        <span
          className={`${styles.navIconAnimated} shrink-0 ${
            isVisualActive
              ? "text-[#f2af3e] scale-105 drop-shadow-[0_0_8px_rgba(242,175,62,0.45)]"
              : "text-[#adc8f2] group-hover:text-white group-hover:scale-105"
          }`}
        >
          {icon}
        </span>
        {!isCollapsed && <span className="truncate">{label}</span>}
      </div>
      {!isCollapsed && badge && <div className="shrink-0">{badge}</div>}
    </Link>
  );
}
