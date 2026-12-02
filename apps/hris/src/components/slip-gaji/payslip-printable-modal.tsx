"use client";

import React, { useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X, Printer, FileText } from "lucide-react";
import { MyPayslipDetail } from "@/server/queries/payslip.queries";
import { buildPayslipDocumentData } from "@/lib/payslip-document-builder";
import { PayslipDocument } from "@/components/payslip/payslip-document";
import { MONTH_NAMES_ID } from "@/components/payslip/payslip-labels";

const emptySubscribe = () => () => {};

interface PayslipPrintableModalProps {
  isOpen: boolean;
  onClose: () => void;
  payslip: MyPayslipDetail | null;
}

export function PayslipPrintableModal({ isOpen, onClose, payslip }: PayslipPrintableModalProps) {
  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !payslip || !isMounted) return null;

  const monthLabel = MONTH_NAMES_ID[payslip.month] || `Bulan ${payslip.month}`;
  const periodTitle = `${monthLabel} ${payslip.year}`;
  const kindLabel = payslip.kind === "THR" ? "Tunjangan Hari Raya (THR)" : "Gaji Bulanan Reguler";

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

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative bg-white rounded-2xl max-w-3xl w-full shadow-2xl border border-slate-200 flex flex-col overflow-hidden z-10 animate-in zoom-in-95 duration-200 my-6">
        {/* Top Action Bar */}
        <div className="px-5 py-3.5 bg-[#102E50] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center text-[#F2AF3E]">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-serif text-sm sm:text-base font-bold tracking-tight text-white">
                Pratinjau Slip Gaji
              </h3>
              <p className="text-[11px] text-[#adc8f2]">
                Periode {periodTitle} • {kindLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/slip-gaji/${payslip.id}/cetak?auto=1`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F2AF3E] text-[#102E50] text-xs font-bold hover:bg-[#e09e2e] transition-colors shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak / PDF</span>
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Document Body */}
        <div className="overflow-y-auto max-h-[calc(90vh-120px)] bg-slate-100/70 p-3 sm:p-5">
          <div className="bg-white border border-slate-200 shadow-xs">
            <PayslipDocument data={docData} />
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <p className="text-xs text-slate-500">
            Tekan{" "}
            <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] font-mono">
              ESC
            </kbd>{" "}
            untuk menutup
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Tutup
            </button>
            <Link
              href={`/slip-gaji/${payslip.id}/cetak?auto=1`}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-semibold bg-[#102E50] text-white hover:bg-[#0c233d] transition-all shadow-xs"
            >
              <Printer className="w-3.5 h-3.5 text-[#F2AF3E]" />
              <span>Buka Halaman Cetak</span>
            </Link>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
