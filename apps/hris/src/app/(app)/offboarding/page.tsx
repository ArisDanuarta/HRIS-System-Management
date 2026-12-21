import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import {
  prisma,
  getTodayDateStringInTimeZone,
  diffCalendarDays,
  type OffboardingStatus,
  type OffboardingType,
} from "@pspk/db";
import { getHrOffboardingList } from "@/server/queries/offboarding.queries";
import { computeMinLastDate } from "@/server/services/offboarding/notice-rule";
import { HrCaseList, type HrCaseListItem } from "@/components/offboarding/hr-case-list";
import type { OffboardingTypeValue } from "@/components/offboarding/offboarding-labels";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manajemen Offboarding - HRIS PSPK",
  description: "Daftar dan pengelolaan proses offboarding karyawan PSPK",
};

const VALID_STATUS_FILTERS = new Set([
  "ACTIVE",
  "ALL",
  "PENDING_MANAGER",
  "PENDING_HR",
  "IN_PROGRESS",
  "PENDING_APPROVAL",
  "APPROVED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
]);

const VALID_TYPE_FILTERS = new Set(["ALL", "RESIGNATION", "CONTRACT_END", "RETIREMENT"]);

function resolveWaitingOn(item: {
  status: string;
  approverManager: { fullName: string } | null;
  finalApprover: { fullName: string } | null;
}): string {
  switch (item.status) {
    case "PENDING_MANAGER":
      return `Atasan (${item.approverManager?.fullName ?? "-"})`;
    case "PENDING_HR":
      return "Admin HR";
    case "IN_PROGRESS":
      return "Karyawan, Atasan, HR & IT";
    case "PENDING_APPROVAL":
      return `Pengesah (${item.finalApprover?.fullName ?? "-"})`;
    case "APPROVED":
      return "Penonaktifan otomatis";
    case "COMPLETED":
      return "Selesai";
    case "CANCELLED":
      return "Dibatalkan";
    default:
      return "-";
  }
}

export default async function HrOffboardingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const authCtx = await getAuthContext(session.user.id);
  if (!authCtx || !can(authCtx, "hris.offboarding.manage:all")) {
    redirect("/forbidden");
  }

  const sp = await searchParams;
  const rawStatus = typeof sp.status === "string" ? sp.status : "ACTIVE";
  const statusFilter = VALID_STATUS_FILTERS.has(rawStatus) ? rawStatus : "ACTIVE";
  const rawType = typeof sp.type === "string" ? sp.type : "ALL";
  const typeFilter = VALID_TYPE_FILTERS.has(rawType) ? rawType : "ALL";
  const search = typeof sp.q === "string" ? sp.q.trim() : "";
  const needsAttentionOnly = sp.perluTindakan === "1";
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : "1") || 1);

  const initialOpenCreate = sp.action === "create";
  const initialEmployeeId = typeof sp.employeeId === "string" ? sp.employeeId : "";
  const initialType: OffboardingTypeValue =
    sp.createType === "CONTRACT_END" || sp.createType === "RETIREMENT"
      ? sp.createType
      : sp.type === "CONTRACT_END" || sp.type === "RETIREMENT"
        ? sp.type
        : "RESIGNATION";

  const [listResult, activeEmployeesRaw] = await Promise.all([
    getHrOffboardingList(
      {
        status: statusFilter as OffboardingStatus | "ACTIVE" | "ALL",
        type: typeFilter as OffboardingType | "ALL",
        search,
        needsAttentionOnly,
      },
      { page, limit: 20 },
    ),
    prisma.employee.findMany({
      where: {
        status: { in: ["ACTIVE", "PROBATION", "ON_LEAVE"] },
        deletedAt: null,
        ...(authCtx.employeeId ? { id: { not: authCtx.employeeId } } : {}),
      },
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        fullName: true,
        employeeNo: true,
        currentDepartment: { select: { name: true } },
      },
    }),
  ]);

  const todayStr = getTodayDateStringInTimeZone(
    process.env.APP_TIMEZONE?.trim() || "Asia/Jakarta",
  );
  const minLastDate = computeMinLastDate(todayStr);

  const items: HrCaseListItem[] = listResult.items.map((row) => {
    const lastDateStr = row.requestedLastDate.toISOString().slice(0, 10);
    const updatedDateStr = row.updatedAt.toISOString().slice(0, 10);
    const daysLeft = diffCalendarDays(todayStr, lastDateStr);
    const waitingDays = Math.max(0, diffCalendarDays(updatedDateStr, todayStr));

    return {
      id: row.id,
      type: row.type,
      status: row.status,
      managerSkipped: row.managerSkipped,
      managerObjectionNote: row.managerObjectionNote,
      requestedLastDate: row.requestedLastDate.toISOString(),
      exitAppliedAt: row.exitAppliedAt?.toISOString() ?? null,
      attentionNotifiedAt: row.attentionNotifiedAt?.toISOString() ?? null,
      daysLeft,
      waitingDays,
      waitingOnLabel: resolveWaitingOn(row),
      employee: {
        id: row.employee.id,
        fullName: row.employee.fullName,
        employeeNo: row.employee.employeeNo,
        departmentName: row.employee.currentDepartment?.name ?? null,
        positionTitle: row.employee.currentPosition?.title ?? null,
      },
    };
  });

  const activeEmployees = activeEmployeesRaw.map((e) => ({
    id: e.id,
    fullName: e.fullName,
    employeeNo: e.employeeNo,
    departmentName: e.currentDepartment?.name ?? null,
  }));

  return (
    <HrCaseList
      items={items}
      total={listResult.total}
      page={listResult.page}
      totalPages={listResult.totalPages}
      filters={{
        status: statusFilter,
        type: typeFilter,
        search,
        needsAttentionOnly,
      }}
      activeEmployees={activeEmployees}
      minLastDate={minLastDate}
      initialOpenCreate={initialOpenCreate}
      initialEmployeeId={initialEmployeeId}
      initialType={initialType}
    />
  );
}
