"use client";

import React from "react";
import { PayrollSettingsInput } from "@/server/actions/payroll-settings.actions";
import { buildSamplePayslipDocumentData } from "@/lib/payslip-document-builder";
import { PayslipDocument } from "@/components/payslip/payslip-document";

interface PayrollDocumentPreviewProps {
  settings: PayrollSettingsInput & {
    logoUrl?: string | null;
    headerBannerUrl?: string | null;
    signatureUrl?: string | null;
    stampUrl?: string | null;
    senderAccountMasked?: string;
    showBankInfo?: boolean;
    bpjsFootnoteText?: string | null;
    nettTaxFootnoteText?: string | null;
  };
}

export function PayrollDocumentPreview({ settings }: PayrollDocumentPreviewProps) {
  const sampleData = buildSamplePayslipDocumentData({
    institutionName: settings.institutionName || "Pusat Studi Pendidikan & Kebijakan",
    subHeader: settings.subHeader || "Divisi SDM & Keuangan",
    addressLine: settings.addressLine || null,
    logoUrl: settings.logoUrl || null,
    headerBannerUrl: settings.headerBannerUrl || null,
    borderStyle: settings.borderStyle || "NAVY_SOLID",
    disclaimerText:
      settings.disclaimerText ||
      "Dokumen ini diterbitkan secara elektronik oleh Divisi SDM & Keuangan Pusat Studi Pendidikan dan Kebijakan (PSPK). Sah tanpa tanda tangan basah maupun stempel.",
    authorizedSignerName: null,
    authorizedSignerTitle: null,
    signatureUrl: null,
    stampUrl: null,
    showBankInfo: settings.showBankInfo ?? true,
    bpjsFootnoteText: settings.bpjsFootnoteText ?? null,
    nettTaxFootnoteText: settings.nettTaxFootnoteText ?? null,
  });

  return (
    <div id="pratinjau-slip-a4" className="flex flex-col gap-3 w-full">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#102E50] uppercase tracking-wider">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>Pratinjau Slip Gaji (A4)</span>
        </div>
        <span className="text-[11px] text-slate-500">
          Data Contoh Netral • Pembaruan Real-Time
        </span>
      </div>

      <div className="w-full overflow-x-auto rounded-2xl border border-slate-200 bg-slate-100/80 p-3 sm:p-5">
        <div className="min-w-[660px] max-w-[780px] mx-auto bg-white border border-slate-300 shadow-sm">
          <PayslipDocument data={sampleData} compact={false} />
        </div>
      </div>
    </div>
  );
}
