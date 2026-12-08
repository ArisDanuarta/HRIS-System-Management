import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { getSalaryComponents, getStatutoryRates } from "@/server/queries/payroll.queries";
import { getGrades } from "@/server/queries/grade.queries";
import {
  getEmployeeSalaryMatrix,
  getGradeSalaryTemplateMatrix,
  getPayrollAuditHistory,
  getPayrollHubSummary,
  getPayrollSettings,
} from "@/server/queries/payroll-settings.queries";
import { PayrollHubView } from "@/components/payroll/payroll-hub-view";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pusat Pengaturan Payroll & Pajak - HRIS PSPK",
  description:
    "Pusat konfigurasi komponen gaji, matriks penyesuaian pegawai, tarif BPJS, parameter PPh 21, rekening bank, dan riwayat audit.",
};

export default async function PayrollHubPage() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const authCtx = await getAuthContext(session.user.id);
  const canReadPayroll = Boolean(authCtx && can(authCtx, "hris.payroll.read:all"));

  if (!canReadPayroll) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center max-w-lg mx-auto shadow-sm my-12">
        <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4 border border-rose-200">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 mb-2 font-serif">Akses Dibatasi</h2>
        <p className="text-xs text-slate-500 leading-relaxed mb-6">
          Pusat Pengaturan Payroll & Pajak hanya dapat diakses oleh pengguna dengan hak akses membaca penggajian.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#102E50] text-white text-xs font-semibold rounded-lg hover:bg-[#1a4473] transition-colors"
        >
          Kembali ke Beranda
        </Link>
      </div>
    );
  }

  const [
    summary,
    rawSalaryComponents,
    payrollSettings,
    statutoryRates,
    auditHistory,
    matrixData,
    gradeMatrixData,
    grades,
  ] = await Promise.all([
    getPayrollHubSummary(),
    getSalaryComponents(),
    getPayrollSettings(),
    getStatutoryRates(),
    getPayrollAuditHistory(50),
    getEmployeeSalaryMatrix(),
    getGradeSalaryTemplateMatrix(),
    getGrades(),
  ]);

  const salaryComponents = rawSalaryComponents.map((c) => ({
    ...c,
    defaultValue: c.defaultValue ? Number(c.defaultValue) : 0,
  }));

  const canManagePayroll = Boolean(authCtx && can(authCtx, "hris.payroll.manage:all"));
  const canManageRegulations = Boolean(authCtx && can(authCtx, "hris.payroll.regulation:manage"));

  return (
    <PayrollHubView
      summary={summary}
      salaryComponents={salaryComponents}
      payrollSettings={payrollSettings}
      statutoryRates={statutoryRates}
      auditHistory={auditHistory}
      matrixData={matrixData}
      gradeMatrixData={gradeMatrixData}
      grades={grades}
      canManagePayroll={canManagePayroll}
      canManageRegulations={canManageRegulations}
    />
  );
}
