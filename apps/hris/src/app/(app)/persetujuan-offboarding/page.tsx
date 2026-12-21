import React from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession, getAuthContext } from "@pspk/auth";
import { prisma, getTodayDateStringInTimeZone, diffCalendarDays } from "@pspk/db";
import { ArrowRight, Calendar, ClipboardCheck, ShieldCheck, Users } from "lucide-react";
import {
  getFinalApproverTasks,
  getManagerOffboardingTasks,
} from "@/server/queries/offboarding.queries";
import { formatOffboardingDate } from "@/components/offboarding/offboarding-labels";
import { OffboardingStatusBadge, OffboardingTypeBadge } from "@/components/offboarding/status-badge";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Persetujuan Offboarding - HRIS PSPK",
  description: "Daftar pengajuan offboarding bawahan dan tugas pengesahan akhir",
};

function formatDaysLeftLabel(todayStr: string, lastDate: Date): { text: string; urgent: boolean } {
  const diff = diffCalendarDays(todayStr, lastDate.toISOString().slice(0, 10));
  if (diff < 0) {
    return { text: `Lewat ${Math.abs(diff)} hari`, urgent: true };
  }
  if (diff === 0) {
    return { text: "Hari terakhir hari ini", urgent: true };
  }
  return { text: `Sisa ${diff} hari`, urgent: diff <= 7 };
}

export default async function PersetujuanOffboardingPage() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx || !authCtx.employeeId) {
    redirect("/forbidden");
  }

  const [managerTasks, finalApproverTasks, subordinateCount] = await Promise.all([
    getManagerOffboardingTasks(authCtx.employeeId),
    getFinalApproverTasks(authCtx.employeeId),
    prisma.employee.count({
      where: {
        managerId: authCtx.employeeId,
        deletedAt: null,
        status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] },
      },
    }),
  ]);

  const isPrivilegedRole = authCtx.roles.some((r) =>
    ["manager", "admin_hr", "super_admin"].includes(r),
  );

  // Staf biasa tanpa tugas pengesahan maupun bawahan diarahkan ke forbidden
  if (
    managerTasks.length === 0 &&
    finalApproverTasks.length === 0 &&
    subordinateCount === 0 &&
    !isPrivilegedRole
  ) {
    redirect("/forbidden");
  }

  const todayStr = getTodayDateStringInTimeZone(
    process.env.APP_TIMEZONE?.trim() || "Asia/Jakarta",
  );

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6">
      <header className="space-y-1">
        <h1 className="font-heading text-2xl sm:text-3xl font-bold text-[#102E50] tracking-tight">
          Persetujuan Offboarding
        </h1>
        <p className="text-xs sm:text-sm text-slate-600">
          Tinjau pengajuan offboarding bawahan langsung, verifikasi serah terima, dan selesaikan
          pengesahan akhir yang ditugaskan kepada Anda.
        </p>
      </header>

      {/* Bagian 1: Pengesahan Akhir */}
      <section aria-labelledby="sec-final-approval" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#102E50]" aria-hidden="true" />
            <h2 id="sec-final-approval" className="text-base sm:text-lg font-bold text-[#102E50]">
              Pengesahan ({finalApproverTasks.length})
            </h2>
          </div>
        </div>

        {finalApproverTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-5 text-xs sm:text-sm text-slate-600">
            Tidak ada kasus offboarding yang sedang menunggu pengesahan akhir dari Anda.
          </div>
        ) : (
          <ul className="space-y-3">
            {finalApproverTasks.map((task) => {
              const countdown = formatDaysLeftLabel(todayStr, task.requestedLastDate);
              return (
                <li key={task.id}>
                  <Link
                    href={`/persetujuan-offboarding/${task.id}`}
                    className="group block rounded-2xl border border-[#dee9fc] bg-white p-4 sm:p-5 hover:border-[#102E50]/40 hover:shadow-xs transition-all"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <OffboardingStatusBadge status={task.status} />
                          <OffboardingTypeBadge type={task.type} />
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              countdown.urgent
                                ? "bg-red-50 text-[#A8281C] border border-red-200"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {countdown.text}
                          </span>
                        </div>
                        <p className="text-base font-bold text-slate-900 group-hover:text-[#102E50]">
                          {task.employee.fullName}
                        </p>
                        <p className="text-xs text-slate-600">
                          {task.employee.employeeNo} ·{" "}
                          {task.employee.currentDepartment?.name ?? "-"} ·{" "}
                          {task.employee.currentPosition?.title ?? "-"}
                        </p>
                        <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Tanggal terakhir: {formatOffboardingDate(task.requestedLastDate)}
                          </span>
                        </p>
                      </div>

                      <span className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#102E50] px-4 py-2 text-xs sm:text-sm font-semibold text-white group-hover:bg-[#193d68]">
                        <span>Tinjau & sahkan</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Bagian 2: Pengajuan Bawahan */}
      <section aria-labelledby="sec-manager-tasks" className="space-y-3">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[#102E50]" aria-hidden="true" />
          <h2 id="sec-manager-tasks" className="text-base sm:text-lg font-bold text-[#102E50]">
            Pengajuan Bawahan ({managerTasks.length})
          </h2>
        </div>

        {managerTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-5 text-xs sm:text-sm text-slate-600">
            Saat ini tidak ada proses offboarding aktif untuk bawahan langsung Anda.
          </div>
        ) : (
          <ul className="space-y-3">
            {managerTasks.map((task) => {
              const countdown = formatDaysLeftLabel(todayStr, task.requestedLastDate);
              const pendingVerifyCount = task.handoverItems.filter(
                (h) => h.status === "SUBMITTED",
              ).length;
              return (
                <li key={task.id}>
                  <Link
                    href={`/persetujuan-offboarding/${task.id}`}
                    className="group block rounded-2xl border border-[#dee9fc] bg-white p-4 sm:p-5 hover:border-[#102E50]/40 hover:shadow-xs transition-all"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <OffboardingStatusBadge status={task.status} />
                          <OffboardingTypeBadge type={task.type} />
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              countdown.urgent
                                ? "bg-red-50 text-[#A8281C] border border-red-200"
                                : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {countdown.text}
                          </span>
                          {pendingVerifyCount > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              {pendingVerifyCount} serah terima menunggu verifikasi
                            </span>
                          )}
                        </div>
                        <p className="text-base font-bold text-slate-900 group-hover:text-[#102E50]">
                          {task.employee.fullName}
                        </p>
                        <p className="text-xs text-slate-600">
                          {task.employee.employeeNo} ·{" "}
                          {task.employee.currentDepartment?.name ?? "-"} ·{" "}
                          {task.employee.currentPosition?.title ?? "-"}
                        </p>
                        <p className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Tanggal terakhir: {formatOffboardingDate(task.requestedLastDate)}
                          </span>
                        </p>
                      </div>

                      <span className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#102E50] bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#102E50] group-hover:bg-[#102E50] group-hover:text-white transition-colors">
                        <span>Buka detail</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
