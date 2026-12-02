import React from "react";
import { Lock } from "lucide-react";
import { formatDate, formatRupiah, angkaTerbilang } from "@pspk/shared";
import { PayslipDocumentData, PayslipDocumentRow } from "./payslip-document-types";
import { MONTH_NAMES_ID, PAYSLIP_LABELS } from "./payslip-labels";

interface PayslipDocumentProps {
  data: PayslipDocumentData;
  compact?: boolean;
  className?: string;
}

function getHeaderBorderClass(style: string): string {
  switch (style) {
    case "NAVY_GOLD":
      return "border-b-2 border-[#102E50] pb-3 relative after:content-[''] after:absolute after:bottom-[-4px] after:left-0 after:right-0 after:h-[2px] after:bg-[#F2AF3E]";
    case "DOUBLE_LINE":
      return "border-b-4 border-double border-[#102E50] pb-3";
    case "MINIMALIST":
      return "border-b border-slate-200 pb-3";
    case "NAVY_SOLID":
    default:
      return "border-b-2 border-[#102E50] pb-3";
  }
}

function formatAmountOrDash(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || amount === 0) {
    return "-";
  }
  return formatRupiah(amount);
}

function ComponentTable({
  title,
  rows,
  totalLabel,
  totalAmount,
  minRows = 0,
  compact,
}: {
  title: string;
  rows: PayslipDocumentRow[];
  totalLabel: string;
  totalAmount: number;
  minRows?: number;
  compact?: boolean;
}) {
  const cellPad = compact ? "py-1 px-2" : "py-1.5 px-2.5 print:py-1 print:px-2";
  const textSize = compact ? "text-[10px]" : "text-xs print:text-[10px]";
  const amountColWidth = compact ? "w-28" : "w-32 print:w-28";
  const fillerCount = Math.max(0, minRows - rows.length);

  return (
    <div className="border border-slate-300 bg-white flex flex-col">
      <table className={`w-full border-collapse ${textSize}`}>
        <colgroup>
          <col />
          <col className={amountColWidth} />
        </colgroup>
        <thead>
          <tr className="bg-[#f0f4f8] text-[#102E50] border-b-2 border-[#102E50]">
            <th className={`${cellPad} text-left font-bold tracking-wide border-r border-slate-300`}>
              {title}
            </th>
            <th className={`${cellPad} text-right font-bold tracking-wide whitespace-nowrap`}>
              {PAYSLIP_LABELS.amountColumn}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => {
            const isZero = row.amount === null || row.amount === undefined || row.amount === 0;
            return (
              <tr
                key={`${row.code}-${idx}`}
                className={`border-b border-slate-200 ${row.isSubRow ? "bg-slate-50/60" : "bg-white"}`}
              >
                <td
                  className={`${cellPad} border-r border-slate-300 ${
                    row.isSubRow ? "pl-5 text-slate-600 italic" : "text-slate-800"
                  }`}
                >
                  {row.isSubRow ? `• ${row.label}` : row.label}
                </td>
                <td
                  className={`${cellPad} text-right font-mono tabular-nums whitespace-nowrap ${
                    isZero ? "text-slate-400" : "text-slate-900 font-medium"
                  }`}
                >
                  {formatAmountOrDash(row.amount)}
                </td>
              </tr>
            );
          })}
          {fillerCount > 0 &&
            Array.from({ length: fillerCount }).map((_, idx) => (
              <tr key={`filler-${idx}`} className="border-b border-slate-200 bg-white">
                <td className={`${cellPad} border-r border-slate-300 select-none`}>{"\u00A0"}</td>
                <td className={`${cellPad} select-none`}>{"\u00A0"}</td>
              </tr>
            ))}
        </tbody>
        <tfoot>
          <tr className="bg-[#f8fafc] border-t-2 border-slate-300 font-bold text-[#102E50]">
            <td className={`${cellPad} border-r border-slate-300`}>{totalLabel}</td>
            <td className={`${cellPad} text-right font-mono tabular-nums whitespace-nowrap`}>
              {formatRupiah(totalAmount)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function PayslipDocument({ data, compact = false, className = "" }: PayslipDocumentProps) {
  const monthLabel = MONTH_NAMES_ID[data.month] || `Bulan ${data.month}`;
  const periodLabel = `${monthLabel} ${data.year}`;
  const kindLabel =
    data.kind === "THR" ? PAYSLIP_LABELS.kindThr : PAYSLIP_LABELS.kindRegular;

  const hasEmployerBpjs = data.earningsRows.some(
    (r) => r.code.startsWith("ER_") && r.amount !== null && r.amount > 0,
  );
  const hasAttachment =
    data.timesheetDailySummaries.length > 0 ||
    data.overflowEarnings.length > 0 ||
    data.overflowDeductions.length > 0;

  const basePad = compact ? "p-4 text-[10px] space-y-3" : "p-6 sm:p-8 text-xs space-y-4 print:p-0 print:text-[10px] print:space-y-3";

  return (
    <div className={`bg-white text-[#1b2430] ${className}`}>
      {/* Halaman 1: Dokumen Utama Slip Gaji */}
      <div className={`payslip-page-one ${basePad}`}>
        {/* 1. Kop Surat */}
        {data.institution.headerBannerUrl ? (
          <div className="space-y-2 border-b-2 border-[#102E50] pb-2.5">
            <div className="w-full overflow-hidden border border-slate-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={data.institution.headerBannerUrl}
                alt={data.institution.name}
                className="w-full h-16 sm:h-20 object-cover print:h-16"
              />
            </div>
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-slate-500 font-medium">
                {data.institution.name} • {data.institution.subHeader}
              </span>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#a8281c]/40 text-[#a8281c] font-bold uppercase tracking-wider text-[9px]">
                  <Lock className="w-2.5 h-2.5" />
                  {PAYSLIP_LABELS.confidentialBadge}
                </span>
                <span className="font-mono text-slate-500">
                  {PAYSLIP_LABELS.refPrefix}: #{data.refCode}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div
            className={`flex items-start justify-between gap-4 ${getHeaderBorderClass(
              data.institution.borderStyle,
            )}`}
          >
            <div className="flex items-center gap-3 min-w-0">
              {data.institution.logoUrl && (
                <div className="shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={data.institution.logoUrl}
                    alt={data.institution.name}
                    className={compact ? "h-8 w-auto object-contain" : "h-10 sm:h-11 w-auto object-contain print:h-9"}
                  />
                </div>
              )}
              <div className="min-w-0">
                <h1
                  className={`font-serif font-bold text-[#102E50] uppercase tracking-tight leading-tight ${
                    compact ? "text-xs" : "text-sm sm:text-base print:text-sm"
                  }`}
                >
                  {data.institution.name}
                </h1>
                <p className="text-[10px] text-slate-600 mt-0.5">{data.institution.subHeader}</p>
                {data.institution.addressLine && (
                  <p className="text-[9px] text-slate-400 mt-0.5">{data.institution.addressLine}</p>
                )}
              </div>
            </div>

            <div className="text-right shrink-0 flex flex-col items-end gap-1">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-[#a8281c]/40 text-[#a8281c] font-bold uppercase tracking-wider text-[9px]">
                <Lock className="w-2.5 h-2.5" />
                {PAYSLIP_LABELS.confidentialBadge}
              </span>
              <span className="text-[10px] font-mono text-slate-500">
                {PAYSLIP_LABELS.refPrefix}: #{data.refCode}
              </span>
            </div>
          </div>
        )}

        {/* 2. Judul Slip */}
        <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 border-b border-slate-200 pb-2">
          <div>
            <h2
              className={`font-serif font-bold text-[#102E50] tracking-tight ${
                compact ? "text-sm" : "text-base sm:text-lg print:text-base"
              }`}
            >
              {PAYSLIP_LABELS.documentTitle}
            </h2>
            <p className="text-[11px] text-slate-600 font-medium">
              {PAYSLIP_LABELS.periodPrefix} {periodLabel} • {kindLabel}
            </p>
          </div>
          {data.hoursAdjusted && data.hoursAdjustmentNote && (
            <span className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5">
              Penyesuaian Jam HR: {data.hoursAdjustmentNote}
            </span>
          )}
        </div>

        {/* 3. Blok Identitas (2 Kolom Label-Nilai Bersih) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-x-6 gap-y-1 text-[11px] print:text-[10px] border-b border-slate-200 pb-3">
          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap w-32">
                  {PAYSLIP_LABELS.employeeName}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400 w-2">:</td>
                <td className="py-0.5 font-bold text-[#102E50]">{data.employee.fullName}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap">
                  {PAYSLIP_LABELS.employeeNo}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400">:</td>
                <td className="py-0.5 font-mono text-slate-800">{data.employee.employeeNo}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap">
                  {PAYSLIP_LABELS.position}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400">:</td>
                <td className="py-0.5 text-slate-800">{data.employee.positionTitle}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap">
                  {PAYSLIP_LABELS.grade}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400">:</td>
                <td className="py-0.5 text-slate-800">{data.employee.gradeLabel}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap">
                  {PAYSLIP_LABELS.department}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400">:</td>
                <td className="py-0.5 text-slate-800">{data.employee.departmentName}</td>
              </tr>
            </tbody>
          </table>

          <table className="w-full border-collapse">
            <tbody>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap w-36">
                  {PAYSLIP_LABELS.employmentStatus}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400 w-2">:</td>
                <td className="py-0.5 text-slate-800 font-medium">
                  {data.employee.employmentStatus}
                </td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap">
                  {PAYSLIP_LABELS.ptkpStatus}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400">:</td>
                <td className="py-0.5 text-slate-800 font-medium">{data.employee.ptkpLabel}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap">
                  {PAYSLIP_LABELS.joinDate}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400">:</td>
                <td className="py-0.5 text-slate-800">{formatDate(data.employee.joinDate)}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap">
                  {PAYSLIP_LABELS.tenure}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400">:</td>
                <td className="py-0.5 text-slate-800">{data.employee.tenureLabel}</td>
              </tr>
              <tr>
                <td className="py-0.5 text-slate-500 whitespace-nowrap">
                  {PAYSLIP_LABELS.publishedAt}
                </td>
                <td className="py-0.5 px-1.5 text-slate-400">:</td>
                <td className="py-0.5 text-slate-800">{formatDate(data.publishedAt)}</td>
              </tr>
              {data.institution.showBankInfo && (
                <tr>
                  <td className="py-0.5 text-slate-500 whitespace-nowrap">
                    {PAYSLIP_LABELS.bankAccount}
                  </td>
                  <td className="py-0.5 px-1.5 text-slate-400">:</td>
                  <td className="py-0.5 font-mono text-slate-800">
                    {data.employee.bankName || "-"} ({data.employee.bankAccountMasked})
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 4. Dua Tabel Berdampingan: Pendapatan vs Potongan */}
        {(() => {
          const mainRowCount = Math.max(data.earningsRows.length, data.deductionRows.length);
          return (
            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4 items-stretch">
              <ComponentTable
                title={PAYSLIP_LABELS.earningsTitle}
                rows={data.earningsRows}
                totalLabel={PAYSLIP_LABELS.totalGross}
                totalAmount={data.grossAmount}
                minRows={mainRowCount}
                compact={compact}
              />
              <ComponentTable
                title={PAYSLIP_LABELS.deductionsTitle}
                rows={data.deductionRows}
                totalLabel={PAYSLIP_LABELS.totalDeduction}
                totalAmount={data.totalDeduction}
                minRows={mainRowCount}
                compact={compact}
              />
            </div>
          );
        })()}

        {/* 5. Bar Total Gaji yang Diterima (Take Home Pay) */}
        <div className="border-2 border-[#102E50] bg-white">
          <div className="bg-[#f0f4f8] border-b border-[#102E50] border-l-4 border-l-[#F2AF3E] px-3 py-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#102E50]">
              {PAYSLIP_LABELS.takeHomePayTitle}
            </span>
          </div>
          <table className="w-full border-collapse text-xs print:text-[10px]">
            <tbody>
              <tr className="border-b border-slate-200">
                <td className="py-1.5 px-3 text-slate-600 font-medium w-28 border-r border-slate-200">
                  {PAYSLIP_LABELS.takeHomePayAmount}
                </td>
                <td className="py-1.5 px-3 font-mono tabular-nums font-bold text-base sm:text-lg print:text-sm text-[#102E50]">
                  {formatRupiah(data.netAmount)}
                </td>
              </tr>
              <tr>
                <td className="py-1.5 px-3 text-slate-600 font-medium border-r border-slate-200">
                  {PAYSLIP_LABELS.takeHomePayWords}
                </td>
                <td className="py-1.5 px-3 font-semibold uppercase tracking-wide text-[11px] print:text-[9.5px] text-slate-700 italic">
                  {angkaTerbilang(data.netAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 6. Catatan Kaki & Keterangan Ringkas */}
        <div className="space-y-1 text-[10px] print:text-[9px] text-slate-600 leading-snug">
          {data.employee.taxMethod === "NETT" && (
            <p className="font-medium text-slate-800">
              *) {data.institution.nettTaxFootnoteText || PAYSLIP_LABELS.defaultNettTaxFootnote}
              {data.pph21Amount && data.pph21Amount > 0
                ? ` (Nominal PPh 21 ditanggung: ${formatRupiah(data.pph21Amount)})`
                : ""}
            </p>
          )}
          {hasEmployerBpjs && (
            <p>*) {data.institution.bpjsFootnoteText || PAYSLIP_LABELS.defaultBpjsFootnote}</p>
          )}
          {data.isLegacy && (
            <p className="text-amber-800">*) {PAYSLIP_LABELS.legacyNoticeFootnote}</p>
          )}
          {data.pph21Amount !== null && data.pph21Amount !== undefined && (
            <p className="text-slate-500">
              Info Pajak: PTKP {data.employee.ptkpLabel} • Metode {data.employee.taxMethod}
              {data.terCategory ? ` • ${data.terCategory.replace("_", " ")}` : ""}
              {data.terRate !== null && data.terRate !== undefined
                ? ` (${(data.terRate * 100).toFixed(2).replace(/\.00$/, "")}%)`
                : ""}
            </p>
          )}
        </div>

        {/* 7. Penandatangan Elektronik (Opsional) + Disclaimer */}
        {data.institution.authorizedSignerName && (
          <div className="flex justify-end pt-1">
            <div className="flex flex-col items-center text-center min-w-[140px]">
              <span className="text-[9.5px] text-slate-500 mb-1">
                {PAYSLIP_LABELS.electronicApproval}
              </span>
              <div className="relative min-w-[100px] min-h-[40px] flex items-center justify-center mb-1">
                {data.institution.stampUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={data.institution.stampUrl}
                    alt="Stempel Lembaga"
                    className="w-12 h-12 object-contain opacity-85 absolute -left-3 -top-1 pointer-events-none"
                  />
                )}
                {data.institution.signatureUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={data.institution.signatureUrl}
                    alt="Tanda Tangan"
                    className="w-24 h-10 object-contain relative z-10"
                  />
                ) : !data.institution.stampUrl ? (
                  <div className="px-2 py-1 border border-dashed border-slate-300 text-[9px] font-serif italic text-slate-400">
                    {PAYSLIP_LABELS.digitalValidated}
                  </div>
                ) : null}
              </div>
              <span className="font-bold text-[#102E50] text-[11px]">
                {data.institution.authorizedSignerName}
              </span>
              <span className="text-[9.5px] text-slate-500">
                {data.institution.authorizedSignerTitle || "Divisi SDM & Keuangan"}
              </span>
            </div>
          </div>
        )}

        <div className="border-t border-slate-200 pt-2 text-center space-y-0.5 text-[9.5px] print:text-[8.5px] text-slate-500">
          <p>{data.institution.disclaimerText}</p>
          <p className="text-slate-400">{PAYSLIP_LABELS.confidentialNotice}</p>
        </div>
      </div>

      {/* 8. Lampiran Halaman 2 (Hanya jika ada rincian timesheet harian atau komponen overflow) */}
      {hasAttachment && (
        <div
          className={`payslip-attachment border-t-2 border-dashed border-slate-300 print:border-t-0 break-before-page ${
            compact ? "p-4 text-[10px] space-y-3" : "p-6 sm:p-8 text-xs space-y-4 print:p-0 print:pt-2"
          }`}
        >
          <div className="border-b-2 border-[#102E50] pb-2 flex items-baseline justify-between">
            <h3 className="font-serif font-bold text-[#102E50] text-sm uppercase tracking-wide">
              {PAYSLIP_LABELS.attachmentTitle} — {data.employee.fullName} ({periodLabel})
            </h3>
            <span className="font-mono text-[10px] text-slate-500">
              {PAYSLIP_LABELS.refPrefix}: #{data.refCode}
            </span>
          </div>

          {(data.overflowEarnings.length > 0 || data.overflowDeductions.length > 0) && (() => {
            const overflowRowCount =
              data.overflowEarnings.length > 0 && data.overflowDeductions.length > 0
                ? Math.max(data.overflowEarnings.length, data.overflowDeductions.length)
                : 0;
            return (
              <div className="space-y-2">
                <h4 className="font-bold text-[#102E50] text-xs">
                  {PAYSLIP_LABELS.attachmentOverflowTitle}
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-4">
                  {data.overflowEarnings.length > 0 && (
                    <ComponentTable
                      title="Rincian Pendapatan Tambahan"
                      rows={data.overflowEarnings}
                      totalLabel="Subtotal Tambahan"
                      totalAmount={data.overflowEarnings.reduce((s, r) => s + (r.amount ?? 0), 0)}
                      minRows={overflowRowCount}
                      compact={compact}
                    />
                  )}
                  {data.overflowDeductions.length > 0 && (
                    <ComponentTable
                      title="Rincian Potongan Tambahan"
                      rows={data.overflowDeductions}
                      totalLabel="Subtotal Potongan Tambahan"
                      totalAmount={data.overflowDeductions.reduce((s, r) => s + (r.amount ?? 0), 0)}
                      minRows={overflowRowCount}
                      compact={compact}
                    />
                  )}
                </div>
              </div>
            );
          })()}

          {data.timesheetDailySummaries.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-bold text-[#102E50] text-xs">
                {PAYSLIP_LABELS.attachmentTimesheetTitle} ({data.timesheetDailySummaries.length}{" "}
                catatan)
              </h4>
              <table className="w-full border-collapse border border-slate-300 text-[10px]">
                <thead>
                  <tr className="bg-[#f0f4f8] text-[#102E50] border-b border-[#102E50]">
                    <th className="py-1.5 px-2 text-left border-r border-slate-300">Tanggal</th>
                    <th className="py-1.5 px-2 text-left border-r border-slate-300">Proyek</th>
                    <th className="py-1.5 px-2 text-left border-r border-slate-300">Uraian Pekerjaan</th>
                    <th className="py-1.5 px-2 text-right">Durasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.timesheetDailySummaries.map((entry, idx) => (
                    <tr key={`${entry.workDate}-${idx}`}>
                      <td className="py-1 px-2 font-mono whitespace-nowrap border-r border-slate-200">
                        {entry.workDate}
                      </td>
                      <td className="py-1 px-2 text-slate-600 border-r border-slate-200">
                        {entry.projectTag || "-"}
                      </td>
                      <td className="py-1 px-2 text-slate-800 border-r border-slate-200">
                        {entry.description}
                      </td>
                      <td className="py-1 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {(entry.durationMinutes / 60).toFixed(2).replace(/\.00$/, "")} j
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
