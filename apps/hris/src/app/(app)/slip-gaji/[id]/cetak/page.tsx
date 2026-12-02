import React from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getAuthContext, getSession } from "@pspk/auth";
import { getMyPayslipDetail } from "@/server/queries/payslip.queries";
import { buildPayslipDocumentData } from "@/lib/payslip-document-builder";
import { PayslipDocument } from "@/components/payslip/payslip-document";
import { PayslipPrintToolbar } from "@/components/payslip/payslip-print-toolbar";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Cetak Slip Gaji - HRIS PSPK",
};

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ auto?: string }>;
}

export default async function SlipGajiCetakPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const resolvedSearch = await searchParams;
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const ctx = await getAuthContext(session.user.id);
  if (!ctx || !ctx.employeeId) {
    redirect("/forbidden");
  }

  const payslip = await getMyPayslipDetail(ctx, id);
  if (!payslip) {
    notFound();
  }

  const docData = buildPayslipDocumentData({
    id: payslip.id,
    year: payslip.year,
    month: payslip.month,
    kind: payslip.kind,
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
      positionTitle: payslip.employee.positionTitle,
      departmentName: payslip.employee.departmentName,
      gradeLabel: payslip.employee.gradeLabel,
      employmentStatus: payslip.employee.employmentStatus,
      ptkpStatus: payslip.employee.ptkpStatus,
      taxMethod: payslip.employee.taxMethod,
      joinDate: payslip.employee.joinDate,
      bankName: payslip.employee.bankName,
      bankAccountMasked: payslip.employee.bankAccountMasked,
    },
    lines: payslip.lines,
    institutionSettings: payslip.institutionSettings,
    timesheetDailySummaries: payslip.timesheetDailySummaries,
  });

  return (
    <div className="payslip-print-root py-4 px-2 sm:px-4 print:p-0">
      <PayslipPrintToolbar
        backHref="/slip-gaji"
        backLabel="Kembali ke Daftar Slip"
        title={`Pratinjau Cetak • ${payslip.employee.fullName}`}
        autoPrint={resolvedSearch.auto === "1"}
      />
      <div className="max-w-[210mm] mx-auto bg-white border border-slate-200 shadow-sm print:border-0 print:shadow-none print:max-w-none">
        <PayslipDocument data={docData} />
      </div>
    </div>
  );
}
