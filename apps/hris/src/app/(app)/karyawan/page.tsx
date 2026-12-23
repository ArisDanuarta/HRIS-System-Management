import React from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Plus, Upload, Users, UserCheck, UserX, Clock, Building2, Briefcase, Network } from "lucide-react";
import { getSession, getUserProfile, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, getModuleFlags, isModuleActive } from "@pspk/db";
import {
  getEmployeesDirectory,
  getOrgStructureData,
  getManagerTeamInfo,
} from "@/server/queries/employee.queries";
import { EmployeeTable } from "@/components/karyawan/employee-table";
import { EmployeeFilterBar } from "@/components/karyawan/employee-filter-bar";
import { ExpiringContractAlert } from "@/components/karyawan/expiring-contract-alert";
import { StatCard } from "@/components/karyawan/stat-card";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Direktori Karyawan - HRIS PSPK",
  description: "Daftar dan direktori profil pegawai di lingkungan PSPK",
};

interface KaryawanPageProps {
  searchParams: Promise<{
    search?: string;
    dept?: string;
    status?: string;
    type?: string;
    expiring?: string;
    page?: string;
    view?: string;
    size?: string;
    sort?: string;
    dir?: string;
  }>;
}

export default async function KaryawanPage({ searchParams }: KaryawanPageProps) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session || !session.user) {
    redirect("/login");
  }

  const [userProfile, authCtx] = await Promise.all([
    getUserProfile(session.user.id),
    getAuthContext(session.user.id),
  ]);
  if (!authCtx) {
    redirect("/login");
  }

  const canViewFullDirectory =
    can(authCtx, "hris.employee.write:all") ||
    can(authCtx, "hris.contract.read:all") ||
    can(authCtx, "hris.org.manage:all");
  // Cek eksak :team agar admin_it (yang memiliki hris.employee.read:all untuk SysMgmt) tidak terbaca sebagai manajer tim
  const canViewTeam = authCtx.permissions.has("hris.employee.read:team");
  const canManageEmployees = can(authCtx, "hris.employee.write:all");
  const canImportEmployees = can(authCtx, "hris.employee.import:all");

  // Proteksi Akses: Staf biasa / akun tanpa izin direktori dialihkan ke beranda
  if (!canViewFullDirectory && !canViewTeam) {
    redirect("/dashboard");
  }

  const resolvedParams = await searchParams;
  // Mode tim aktif jika pengguna mengakses lewat ?view=team atau hanya memiliki izin tim tanpa direktori penuh
  const isTeamView = resolvedParams.view === "team" || (canViewTeam && !canViewFullDirectory);

  const page = parseInt(resolvedParams.page || "1", 10);
  const search = resolvedParams.search || "";
  const departmentId = resolvedParams.dept || "ALL";
  const status = resolvedParams.status || "ALL";
  const type = resolvedParams.type || "ALL";
  const expiringSoonOnly = resolvedParams.expiring === "true";

  const PAGE_SIZES = [10, 25, 50];
  const sizeParam = Number(resolvedParams.size);
  const pageSize = PAGE_SIZES.includes(sizeParam) ? sizeParam : 10;
  const sort = resolvedParams.sort;
  const dir = resolvedParams.dir === "desc" ? "desc" : "asc";

  const currentEmployee = userProfile?.employee || null;

  // Jika mode tim, ambil data divisi & supervisi manajer
  const managerTeamInfo =
    isTeamView && currentEmployee ? await getManagerTeamInfo(currentEmployee.id) : null;

  // Parallel data fetching via Server Component
  const [directoryData, departments, moduleFlags] = await Promise.all([
    getEmployeesDirectory({
      search,
      departmentId: isTeamView ? "ALL" : departmentId,
      status,
      type,
      expiringSoonOnly,
      page,
      pageSize,
      sort,
      dir,
      teamManagerId: isTeamView && currentEmployee ? currentEmployee.id : undefined,
      managerDepartmentId:
        isTeamView && managerTeamInfo?.currentDepartmentId
          ? managerTeamInfo.currentDepartmentId
          : undefined,
      excludeEmployeeId: isTeamView && currentEmployee ? currentEmployee.id : undefined,
    }),
    getOrgStructureData(),
    getModuleFlags(prisma),
  ]);

  return (
    <div className="flex flex-col gap-6 w-full min-w-0 max-w-[1400px] mx-auto pb-12">
      {/* Header & Page Title */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-slate-200 w-full min-w-0">
        <div className="flex flex-col min-w-0 w-full sm:w-auto">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#102E50] font-heading tracking-tight">
              {isTeamView ? "Anggota Tim Saya" : "Direktori Pegawai"}
            </h1>
            {isTeamView ? (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#102E50]/10 text-[#102E50] border border-[#102E50]/20 flex items-center gap-1.5 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F2AF3E]"></span>
                {managerTeamInfo?.currentDepartment?.name || "Divisi Saya"}
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#feba48]/20 text-[#805600] border border-[#feba48]/30 shrink-0">
                Admin HR
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 break-words">
            {isTeamView
              ? `Daftar pegawai di bawah supervisi ${managerTeamInfo?.fullName || "Anda"} pada ${managerTeamInfo?.currentDepartment?.name || "divisi kerja"}.`
              : "Kelola data induk karyawan, penempatan tim riset, kontrak kerja, dan hierarki organisasi PSPK."}
          </p>
        </div>

        {/* Action Buttons: Responsif Mobile & Desktop */}
        {/* 1. Mobile Action Section (Khusus Layar Ponsel < 640px) */}
        <div className="flex flex-col gap-2.5 w-full min-w-0 max-w-full sm:hidden">
          {/* Tombol Utama Tambah Pegawai (Full Width, Ramah Sentuhan Jempol) */}
          {canManageEmployees && !isTeamView && (
            <Link
              href="/karyawan/baru"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#102E50] text-white hover:bg-[#0c233d] transition-all cursor-pointer active:scale-[0.98] shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Pegawai Baru</span>
            </Link>
          )}

          {/* Deretan Tombol Navigasi Sekunder Horizontal Scroll (Anti Terpotong) */}
          <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1 w-full min-w-0 max-w-full [overscroll-behavior-x:contain]">
            {isModuleActive(moduleFlags, "org_chart") && (
              <Link
                href="/karyawan/struktur"
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#eff4ff] text-[#102E50] border border-[#dee9fc] hover:bg-[#dee9fc] transition-all cursor-pointer active:scale-[0.98] shadow-xs"
              >
                <Network className="w-3.5 h-3.5 text-[#102E50]" />
                <span>Bagan Organisasi ↗</span>
              </Link>
            )}

            {isModuleActive(moduleFlags, "organization_structure") && (
              <Link
                href="/karyawan/organisasi"
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-all cursor-pointer active:scale-[0.98] shadow-xs"
              >
                <Building2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Struktur Organisasi</span>
              </Link>
            )}

            <Link
              href="/karyawan/ikatan-kerja"
              className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-all cursor-pointer active:scale-[0.98] shadow-xs"
            >
              <Briefcase className="w-3.5 h-3.5 text-slate-500" />
              <span>Status Kepegawaian</span>
            </Link>

            {canImportEmployees && !isTeamView && (
              <Link
                href="/karyawan/impor"
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-all cursor-pointer active:scale-[0.98] shadow-xs"
              >
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                <span>Impor Excel</span>
              </Link>
            )}

            {canViewFullDirectory && isTeamView && (
              <Link
                href="/karyawan"
                className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-all cursor-pointer active:scale-[0.98]"
              >
                <span>Lihat Semua Direktori HR</span>
              </Link>
            )}
          </div>
        </div>

        {/* 2. Desktop Action Buttons (Layar Lebar >= 640px) */}
        <div className="hidden sm:flex sm:items-center sm:gap-2.5 sm:flex-wrap xl:flex-nowrap xl:shrink-0">
          {isModuleActive(moduleFlags, "org_chart") && (
            <Link
              href="/karyawan/struktur"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#eff4ff] text-[#102E50] border border-[#dee9fc] hover:bg-[#dee9fc] transition-all cursor-pointer active:scale-[0.98] shadow-xs"
            >
              <Network className="w-4 h-4 text-[#102E50]" />
              <span>Bagan Organisasi ↗</span>
            </Link>
          )}

          {isModuleActive(moduleFlags, "organization_structure") && (
            <Link
              href="/karyawan/organisasi"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-all cursor-pointer active:scale-[0.98] shadow-xs"
            >
              <Building2 className="w-4 h-4 text-slate-500" />
              <span>Struktur Organisasi</span>
            </Link>
          )}

          <Link
            href="/karyawan/ikatan-kerja"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-all cursor-pointer active:scale-[0.98] shadow-xs"
          >
            <Briefcase className="w-4 h-4 text-slate-500" />
            <span>Status Kepegawaian</span>
          </Link>

          {/* Tombol aksi eksklusif pengelola pegawai: hanya muncul jika bukan mode tim */}
          {!isTeamView && (canImportEmployees || canManageEmployees) && (
            <>
              {canImportEmployees && (
                <Link
                  href="/karyawan/impor"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-all cursor-pointer active:scale-[0.98] shadow-xs"
                >
                  <Upload className="w-4 h-4 text-slate-500" />
                  <span>Impor Excel</span>
                </Link>
              )}

              {canManageEmployees && (
                <Link
                  href="/karyawan/baru"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#102E50] text-white hover:bg-[#0c233d] transition-all cursor-pointer active:scale-[0.98] shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Pegawai</span>
                </Link>
              )}
            </>
          )}

          {/* Quick link untuk pengelola direktori penuh yang sedang meninjau mode tim */}
          {canViewFullDirectory && isTeamView && (
            <Link
              href="/karyawan"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition-all cursor-pointer active:scale-[0.98]"
            >
              <span>Lihat Semua Direktori HR</span>
            </Link>
          )}
        </div>
      </div>

      {/* Metric Cards Banner */}
      {(() => {
        const base = isTeamView ? "/karyawan?view=team&" : "/karyawan?";
        const s = directoryData.stats;
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 w-full min-w-0">
            <StatCard
              label={isTeamView ? "Anggota Tim Aktif" : "Pegawai Aktif"}
              value={s.totalActive}
              hint={`dari ${s.totalAll} terdaftar`}
              href={`${base}status=CURRENT`}
              active={status === "CURRENT"}
              tone="green"
              icon={UserCheck}
            />
            <StatCard
              label="Masa Percobaan"
              value={s.totalProbation}
              hint={isTeamView ? "Anggota tim evaluasi" : "Evaluasi kinerja berjalan"}
              href={`${base}status=PROBATION`}
              active={status === "PROBATION"}
              tone="amber"
              icon={Users}
            />
            <StatCard
              label="Kontrak Habis ≤ 30 Hari"
              value={s.totalContractsExpiring}
              hint={isTeamView ? "Perlu rekomendasi atasan" : "Perlu tinjauan perpanjangan"}
              href={`${base}expiring=true`}
              active={expiringSoonOnly}
              tone="red"
              icon={Clock}
            />
            <StatCard
              label={isTeamView ? "Tim Nonaktif" : "Pegawai Nonaktif"}
              value={s.totalInactive}
              hint="Mengundurkan diri & berhenti"
              href={`${base}status=INACTIVE`}
              active={status === "INACTIVE"}
              tone="slate"
              icon={UserX}
            />
          </div>
        );
      })()}

      {/* Expiring PKWT Alert Banner */}
      <ExpiringContractAlert count={directoryData.stats.totalContractsExpiring} />

      {/* Filter Bar */}
      <EmployeeFilterBar
        departments={departments}
        currentSearch={search}
        currentDepartmentId={departmentId}
        currentStatus={status}
        currentType={type}
        isTeamView={isTeamView}
        departmentName={managerTeamInfo?.currentDepartment?.name}
      />

      {/* Employee Data Table */}
      <EmployeeTable
        items={directoryData.items}
        total={directoryData.total}
        page={directoryData.page}
        pageSize={directoryData.pageSize}
        totalPages={directoryData.totalPages}
        canManageEmployees={canManageEmployees && !isTeamView}
      />
    </div>
  );
}
