"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
import {
  buildSidebarSections,
  type SidebarIconKey,
  type SidebarNavItem,
} from "@/lib/sidebar-permissions";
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

const SIDEBAR_ICONS: Record<SidebarIconKey, React.ReactNode> = {
  dashboard: <LayoutDashboard className="w-5 h-5 shrink-0" />,
  calendar_range: <CalendarRange className="w-5 h-5 shrink-0" />,
  users: <Users className="w-5 h-5 shrink-0" />,
  network: <Network className="w-5 h-5 shrink-0" />,
  briefcase: <Briefcase className="w-5 h-5 shrink-0" />,
  folder_search: <FolderSearch className="w-5 h-5 shrink-0" />,
  calendar_check: <CalendarCheck className="w-5 h-5 shrink-0" />,
  check_square: <CheckSquare className="w-5 h-5 shrink-0" />,
  calendar_clock: <CalendarClock className="w-5 h-5 shrink-0" />,
  receipt: <Receipt className="w-5 h-5 shrink-0" />,
  clock: <Clock className="w-5 h-5 shrink-0" />,
  user_minus: <UserMinus className="w-5 h-5 shrink-0" />,
  shield_check: <ShieldCheck className="w-5 h-5 shrink-0" />,
  file_check: <FileCheck2 className="w-5 h-5 shrink-0" />,
  trending_up: <TrendingUp className="w-5 h-5 shrink-0" />,
  line_chart: <LineChart className="w-5 h-5 shrink-0" />,
  mail: <Mail className="w-5 h-5 shrink-0" />,
  sliders: <SlidersHorizontal className="w-5 h-5 shrink-0" />,
  user: <User className="w-5 h-5 shrink-0" />,
  fingerprint: <Fingerprint className="w-5 h-5 shrink-0" />,
  calendar: <Calendar className="w-5 h-5 shrink-0" />,
};

export function AppSidebar({
  currentRole,
  userPermissions = [],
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

  const sections = useMemo(
    () =>
      buildSidebarSections({
        permissions: userPermissions,
        showOrgChart,
        showPerformance,
        showTimesheet,
        showTalentPool,
        showRecruitment,
        isHourlyEmployee,
        pendingOffboardingTasksCount,
      }),
    [
      userPermissions,
      showOrgChart,
      showPerformance,
      showTimesheet,
      showTalentPool,
      showRecruitment,
      isHourlyEmployee,
      pendingOffboardingTasksCount,
    ],
  );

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
  }, [pathname, optimisticHref, currentRole, isCollapsed, sections]);

  const isNavActive = (item: SidebarNavItem) => {
    if (item.matchPaths?.some((p) => pathname.startsWith(p))) {
      return true;
    }

    const href = item.href;
    if (href === "/dashboard") {
      return pathname === "/" || pathname === "/dashboard";
    }
    if (href === "/karyawan" || href === "/karyawan?view=team") {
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

  const renderBadge = (item: SidebarNavItem): React.ReactNode => {
    switch (item.badgeKind) {
      case "employee_count":
        return (
          <span className="bg-[#feba48] text-[#805600] text-[10px] px-2 py-0.5 rounded font-bold">
            {employeeCount}
          </span>
        );
      case "pending_leaves":
        if (pendingLeavesCount <= 0) return undefined;
        if (item.id === "absensi-rekap-hr") {
          return (
            <span className="bg-[#ba1a1a] text-white text-[10px] px-1.5 py-0.2 rounded-full font-bold">
              {pendingLeavesCount}
            </span>
          );
        }
        return (
          <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
            {pendingLeavesCount}
          </span>
        );
      case "pending_timesheets":
        if (pendingTimesheetsCount <= 0) return undefined;
        return (
          <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
            {pendingTimesheetsCount}
          </span>
        );
      case "pending_it_clearance":
        if (pendingItClearanceCount <= 0) return undefined;
        return (
          <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
            {pendingItClearanceCount}
          </span>
        );
      case "pending_offboarding":
        if (pendingOffboardingTasksCount <= 0) return undefined;
        return (
          <span className="bg-[#feba48] text-[#102e50] text-[11px] px-2 py-0.5 rounded-full font-bold shadow-xs">
            {pendingOffboardingTasksCount}
          </span>
        );
      case "remaining_leave":
        return (
          <span className="bg-[#0c233d] text-[#ffddb0] text-[11px] px-2 py-0.5 rounded font-semibold">
            {remainingLeaveDays} Hari
          </span>
        );
      default:
        return undefined;
    }
  };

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
        } ${mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"} ${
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
            <div ref={menuContainerRef} className="relative flex flex-col py-3">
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

              {sections.map((section, idx) => (
                <React.Fragment key={section.id}>
                  {idx > 0 && <div className="my-3 mx-4 border-t border-white/10" />}

                  {!isCollapsed && (
                    <div
                      className={
                        section.roleBadge
                          ? "px-5 py-2 flex items-center justify-between"
                          : "px-5 pb-1"
                      }
                    >
                      <span className="text-[11px] uppercase tracking-wider text-[#adc8f2]/80 font-bold">
                        {section.title}
                      </span>
                      {section.roleBadge && (
                        <span className="bg-[#feba48]/20 text-[#ffddb0] text-[10px] px-1.5 py-0.5 rounded font-bold">
                          {section.roleBadge}
                        </span>
                      )}
                    </div>
                  )}

                  <nav className="flex flex-col gap-1 px-2.5">
                    {section.items.map((item) => (
                      <NavItem
                        key={item.id}
                        href={item.href}
                        label={item.label}
                        icon={SIDEBAR_ICONS[item.icon]}
                        isActive={isNavActive(item)}
                        isCollapsed={isCollapsed}
                        badge={renderBadge(item)}
                      />
                    ))}
                  </nav>
                </React.Fragment>
              ))}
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
