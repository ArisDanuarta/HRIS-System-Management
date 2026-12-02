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
      "Dokumen ini diterbitkan secara elektronik oleh Divisi SDM & Keuangan Pusat Studi Pendidikan dan Kebijakan (PSPK). Sah tanpa tanda tangan basah.",
    authorizedSignerName: settings.authorizedSignerName || null,
    authorizedSignerTitle: settings.authorizedSignerTitle || null,
    signatureUrl: settings.signatureUrl || null,
    stampUrl: settings.stampUrl || null,
    showBankInfo: settings.showBankInfo ?? true,
    bpjsFootnoteText: settings.bpjsFootnoteText ?? null,
    nettTaxFootnoteText: settings.nettTaxFootnoteText ?? null,
  });

  return (
    <div className="sticky top-6 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
          <span className="w-2 h-2 rounded-full bg-emerald-500" />
          <span>Pratinjau Slip Gaji A4</span>
        </div>
        <span className="text-[11px] text-slate-400">Data Contoh Netral • Real-Time</span>
      </div>

      <div className="bg-white rounded-xl border border-slate-300 shadow-md overflow-hidden select-none">
        <PayslipDocument data={sampleData} compact={true} />
      </div>
    </div>
  );
}
