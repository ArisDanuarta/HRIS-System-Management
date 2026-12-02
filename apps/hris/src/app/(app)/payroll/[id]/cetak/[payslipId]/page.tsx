import React from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSession, getUserProfile } from "@pspk/auth";
import { getPayslipById } from "@/server/queries/payroll.queries";
import { buildPayslipDocumentData } from "@/lib/payslip-document-builder";
import { PayslipDocument } from "@/components/payslip/payslip-document";
import { PayslipPrintToolbar } from "@/components/payslip/payslip-print-toolbar";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Cetak Slip Gaji Pegawai (Admin) - HRIS PSPK",
};

interface PageProps {
  params: Promise<{ id: string; payslipId: string }>;
  searchParams: Promise<{ auto?: string }>;
}

export default async function AdminPayslipCetakPage({ params, searchParams }: PageProps) {
  const { id: periodId, payslipId } = await params;
  const resolvedSearch = await searchParams;
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const userProfile = await getUserProfile(session.user.id);
  const roleKeys = userProfile?.roles.map((r) => r.role.key) || [];
  if (!roleKeys.includes("super_admin") && !roleKeys.includes("admin_hr")) {
    redirect("/forbidden");
  }

  const payslip = await getPayslipById(payslipId);
  if (!payslip || payslip.periodId !== periodId) {
    notFound();
  }

  const docData = buildPayslipDocumentData({
    id: payslip.id,
    year: payslip.period.year,
    month: payslip.period.month,
    kind: payslip.period.kind,
    status: payslip.status,
    publishedAt: payslip.publishedAt,
    grossAmount: payslip.grossAmount,
    cashEarningsAmount: payslip.cashEarningsAmount,
    totalDeduction: payslip.totalDeduction,
    netAmount: payslip.netAmount,
    pph21Amount: payslip.pph21Amount,
    terCategory: payslip.terCategory,
    terRate: payslip.terRate,
    wageType: payslip.wageType,
    totalHours: payslip.totalHours,
    hourlyRate: payslip.hourlyRate,
    hoursAdjusted: payslip.hoursAdjusted,
    hoursAdjustmentNote: payslip.hoursAdjustmentNote,
    snapshot: payslip.snapshot,
    employee: {
      fullName: payslip.employee.fullName,
      employeeNo: payslip.employee.employeeNo,
      positionTitle: payslip.employee.currentPosition?.title || "Pegawai",
      departmentName: payslip.employee.currentDepartment?.name || "Unit Riset / Staf",
      gradeLabel: payslip.employee.gradeLabel,
      employmentStatus: payslip.employee.employmentStatus,
      ptkpStatus: payslip.employee.ptkpStatus,
      taxMethod: payslip.employee.taxMethod,
      joinDate: payslip.employee.joinDate,
      bankName: payslip.employee.bankName,
      bankAccountMasked: payslip.employee.bankAccountMasked,
    },
    lines: payslip.lines,
    institutionSettings: payslip.institutionSettings ?? undefined,
    timesheetDailySummaries: payslip.timesheetApproval?.entries ?? [],
  });

  return (
    <div className="payslip-print-root py-4 px-2 sm:px-4 print:p-0">
      <PayslipPrintToolbar
        backHref={`/payroll/${periodId}`}
        backLabel="Kembali ke Periode Payroll"
        title={`Cetak Slip (Admin) • ${payslip.employee.fullName}`}
        autoPrint={resolvedSearch.auto === "1"}
      />
      <div className="max-w-[210mm] mx-auto bg-white border border-slate-200 shadow-sm print:border-0 print:shadow-none print:max-w-none">
        <PayslipDocument data={docData} />
      </div>
    </div>
  );
}
