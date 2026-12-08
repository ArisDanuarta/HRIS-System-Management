"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Receipt,
  CreditCard,
  Calculator,
  HeartPulse,
  Plus,
  Trash2,
  Award,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";
import { CurrencyInput } from "@pspk/ui";
import { useEmployeeForm } from "../employee-form.context";
import { FormSection } from "../../components/FormSection";
import { DocumentUploadCard } from "../../components/DocumentUploadCard";
import { formatRupiah, toDateString } from "@pspk/shared";
import { getPtkpExplanation } from "@/lib/tax-explanation";
import { PtkpStatus, TaxMethod } from "@pspk/db";
import {
  buildFormCompensationPreview,
  filterEmployeeAssignableComponents,
} from "../compensation-simulation";
import { resolveComponentTemplateAmount } from "@/lib/payroll/payslip-calculator-core";

interface Step4CompensationProps {
  /** Menampilkan seluruh bagian (wizard tambah) atau bagian spesifik di form edit. */
  section?: "all" | "kompensasi" | "pajak_bank";
}

export function Step4Compensation({ section = "all" }: Step4CompensationProps) {
  const showCompensation = section === "all" || section === "kompensasi";
  const showTaxAndBank = section === "all" || section === "pajak_bank";
  const {
    mode,
    initialData,
    formData,
    updateField,
    departments,
    employmentTypesList,
    masterSalaryComponents,
    grades,
    statutoryRates,
    jkkRiskClass,
    dynamicSalaryComponents,
    setPinnedComponentAmount,
    resetPinnedComponentToTemplate,
    addDynamicSalaryComponentRow,
    updateDynamicSalaryComponentRow,
    removeDynamicSalaryComponentRow,
    docNpwp,
    setDocNpwp,
    docBankBook,
    setDocBankBook,
    docBpjsKes,
    setDocBpjsKes,
    docBpjsTk,
    setDocBpjsTk,
  } = useEmployeeForm();

  const [simulatedHours, setSimulatedHours] = useState<string>("80");

  // Komponen yang boleh diinput ke pegawai (berdasarkan kategori non-otomatis)
  const assignableComponents = useMemo(
    () => filterEmployeeAssignableComponents(masterSalaryComponents),
    [masterSalaryComponents],
  );
  const pinnedComponents = useMemo(
    () => assignableComponents.filter((c) => c.isPinned),
    [assignableComponents],
  );
  const pinnedIdSet = useMemo(
    () => new Set(pinnedComponents.map((c) => c.id)),
    [pinnedComponents],
  );
  const compById = useMemo(
    () => new Map(assignableComponents.map((c) => [c.id, c])),
    [assignableComponents],
  );

  // Indeks baris pada dynamicSalaryComponents yang dikelola di daftar dinamis (non-pinned, persen, atau bertanggal/multi-baris)
  const pinnedRowCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of dynamicSalaryComponents) {
      counts.set(r.componentId, (counts.get(r.componentId) || 0) + 1);
    }
    return counts;
  }, [dynamicSalaryComponents]);

  const extraRowEntries = useMemo(
    () =>
      dynamicSalaryComponents
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => {
          if (!pinnedIdSet.has(row.componentId)) return true;
          const count = pinnedRowCounts.get(row.componentId) || 0;
          return count > 1 || row.valueType === "PERCENT" || Boolean(row.effectiveTo);
        }),
    [dynamicSalaryComponents, pinnedIdSet, pinnedRowCounts],
  );

  const nonPinnedAssignable = useMemo(
    () => assignableComponents.filter((c) => !c.isPinned),
    [assignableComponents],
  );

  // Resolusi Jabatan -> Grade & Ikatan Kerja -> Status BPJS
  const selectedDept = departments.find((d) => d.id === formData.currentDepartmentId);
  const selectedPosition = selectedDept?.positions.find((p) => p.id === formData.currentPositionId);
  const positionGrade = selectedPosition?.grade ?? null;
  const resolvedGradeId = formData.gradeOverrideId || positionGrade?.id || "";
  const activeGradeFromCatalog = resolvedGradeId
    ? grades.find((g) => g.id === resolvedGradeId) ?? null
    : null;
  const activeGrade = activeGradeFromCatalog || positionGrade;

  const activeGradeDefaults = useMemo(
    () =>
      (activeGradeFromCatalog?.allowanceDefaults ?? []).map((ad) => ({
        componentId: ad.salaryComponentId,
        valueType: ad.valueType,
        defaultAmount: ad.defaultAmount,
      })),
    [activeGradeFromCatalog],
  );
  const gradeDefaultByCompId = useMemo(
    () => new Map(activeGradeDefaults.map((gd) => [gd.componentId, gd])),
    [activeGradeDefaults],
  );
  const templateLabel = activeGrade ? `Grade ${activeGrade.code}` : "Template";

  const selectedEmploymentType = employmentTypesList.find(
    (t) => t.id === formData.employmentTypeId,
  );
  const appliesBpjs =
    selectedEmploymentType?.appliesBpjs ?? formData.employmentType !== "PART_TIME_PROJECT";

  const baseSalaryNum =
    formData.wageType === "HOURLY" ? 0 : Number(formData.baseSalary) || 0;

  const activeNonPinnedTemplates = useMemo(() => {
    const overriddenIds = new Set(dynamicSalaryComponents.map((r) => r.componentId));
    return nonPinnedAssignable
      .filter((c) => !overriddenIds.has(c.id))
      .map((c) => {
        const gradeDefault = gradeDefaultByCompId.get(c.id) ?? null;
        const templateAmount = resolveComponentTemplateAmount({
          calcType: c.calcType,
          defaultValue: c.defaultValue,
          baseSalary: baseSalaryNum,
          wageType: formData.wageType,
          gradeDefault,
        });
        return { component: c, gradeDefault, templateAmount };
      })
      .filter((item) => item.templateAmount > 0);
  }, [
    nonPinnedAssignable,
    dynamicSalaryComponents,
    gradeDefaultByCompId,
    baseSalaryNum,
    formData.wageType,
  ]);

  // Simulasi sinkron dengan engine kalkulasi slip gaji
  const preview = useMemo(
    () =>
      buildFormCompensationPreview({
        wageType: formData.wageType,
        baseSalary: baseSalaryNum,
        hourlyRate: Number(formData.hourlyRate) || 0,
        simulatedHours: Number(simulatedHours) || 0,
        appliesBpjs,
        ptkpStatus: formData.ptkpStatus,
        taxMethod: formData.taxMethod,
        dynamicSalaryComponents,
        masterSalaryComponents,
        statutoryRates,
        jkkRiskClass,
        gradeDefaults: activeGradeDefaults,
      }),
    [
      formData.wageType,
      baseSalaryNum,
      formData.hourlyRate,
      simulatedHours,
      appliesBpjs,
      formData.ptkpStatus,
      formData.taxMethod,
      dynamicSalaryComponents,
      masterSalaryComponents,
      statutoryRates,
      jkkRiskClass,
      activeGradeDefaults,
    ],
  );

  const ptkpInfo = getPtkpExplanation(formData.ptkpStatus);

  const handleAddExtraComponent = () => {
    const defaultComp = nonPinnedAssignable[0] || assignableComponents[0];
    if (!defaultComp) return;
    addDynamicSalaryComponentRow({
      componentId: defaultComp.id,
      valueType: defaultComp.calcType === "PERCENT_OF_BASE" ? "PERCENT" : "AMOUNT",
      amount: defaultComp.defaultValue > 0 ? defaultComp.defaultValue : "",
      effectiveFrom: formData.contractStartDate || toDateString(new Date()),
      effectiveTo: "",
      note: "",
    });
  };

  return (
    <div className="w-full flex flex-col gap-6 animate-in fade-in duration-200">
      {/* 4.1 Remunerasi, Grade, Komponen Dinamis & Simulasi THP */}
      {showCompensation && (
        <FormSection
          id="seksi-kompensasi"
          title="4.1 Remunerasi, Tunjangan & Simulasi Gaji"
          subtitle="Gaji pokok, grade, tunjangan/potongan dari katalog lembaga, serta estimasi rincian slip gaji"
          icon={Receipt}
          defaultOpen={true}
        >
          <div className="flex flex-col gap-5">
            {/* Strip Keterhubungan Otomatis: Grade Jabatan & Status BPJS */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#102E50]">
                    <Award className="w-4 h-4 text-[#F2AF3E]" />
                    Grade Pegawai
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    Bawaan Jabatan:{" "}
                    <strong>
                      {positionGrade ? `${positionGrade.code} - ${positionGrade.name}` : "Belum diatur"}
                    </strong>
                  </span>
                </div>
                <select
                  aria-label="Penyesuaian Grade Pegawai"
                  value={formData.gradeOverrideId}
                  onChange={(e) => updateField("gradeOverrideId", e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                >
                  <option value="">
                    Ikuti Grade Jabatan ({positionGrade ? positionGrade.code : "Belum ada"})
                  </option>
                  {grades
                    .filter((g) => g.isActive)
                    .map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.code} - {g.name}
                      </option>
                    ))}
                </select>
                {activeGrade && (activeGrade.salaryMin || activeGrade.salaryMax) && (
                  <p className="text-[10.5px] text-slate-500">
                    Rentang acuan Grade: {activeGrade.salaryMin ? formatRupiah(activeGrade.salaryMin) : "—"} s.d.{" "}
                    {activeGrade.salaryMax ? formatRupiah(activeGrade.salaryMax) : "—"}
                  </p>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[#102E50]">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Status BPJS Otomatis
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      appliesBpjs
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-slate-200 text-slate-700 border-slate-300"
                    }`}
                  >
                    {appliesBpjs ? "Ikut BPJS Otomatis" : "Non-BPJS"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Mengikuti pengaturan ikatan kerja{" "}
                  <strong>{selectedEmploymentType?.name || formData.employmentType}</strong>.
                  {appliesBpjs
                    ? " Iuran BPJS Kesehatan, JHT, JP, JKK, dan JKM dihitung otomatis saat penggajian dari tarif aktif lembaga."
                    : " Pegawai ini tidak dikenai potongan maupun premi BPJS otomatis saat penggajian."}
                </p>
              </div>
            </div>

            {/* Upah Pokok + Komponen Pinned Utama */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              {formData.wageType === "HOURLY" ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="hourlyRate" className="font-bold text-slate-700">
                      Tarif Upah Per Jam (Rp) <span className="text-[#A8281C]">*</span>
                    </label>
                    <CurrencyInput
                      id="hourlyRate"
                      showPrefix
                      value={formData.hourlyRate}
                      onValueChange={(digits) => updateField("hourlyRate", digits)}
                      placeholder="30.000"
                      className="w-full h-10 pr-3 rounded-lg border border-slate-200 bg-white font-mono font-bold focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="simulatedHours" className="font-bold text-slate-600">
                      Simulasi Jam Kerja/Bulan (Preview)
                    </label>
                    <input
                      id="simulatedHours"
                      type="number"
                      min={0}
                      value={simulatedHours}
                      onChange={(e) => setSimulatedHours(e.target.value)}
                      className="h-10 px-3 rounded-lg border border-slate-200 bg-slate-50 font-mono focus:outline-none focus:ring-2 focus:ring-[#102E50]/20"
                    />
                  </div>
                </>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="baseSalary" className="font-bold text-slate-700">
                    Gaji Pokok Bulanan (Rp) <span className="text-[#A8281C]">*</span>
                  </label>
                  <CurrencyInput
                    id="baseSalary"
                    showPrefix
                    value={formData.baseSalary}
                    onValueChange={(digits) => updateField("baseSalary", digits)}
                    placeholder="8.000.000"
                    className="w-full h-10 pr-3 rounded-lg border border-slate-200 bg-white font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                  />
                </div>
              )}

              {/* Render Tunjangan Pokok dari Master (Tunjangan Jabatan, Komunikasi, Harian, Lainnya) */}
              {pinnedComponents.map((comp) => {
                const matchingRows = dynamicSalaryComponents.filter(
                  (r) => r.componentId === comp.id,
                );
                const firstRow = matchingRows[0];
                const isComplexInExtraList =
                  matchingRows.length > 1 ||
                  firstRow?.valueType === "PERCENT" ||
                  Boolean(firstRow?.effectiveTo);
                const hasOverride = Boolean(firstRow && firstRow.amount !== "");
                const baseNum = Number(formData.baseSalary) || 0;
                const templateAmount = resolveComponentTemplateAmount({
                  calcType: comp.calcType,
                  defaultValue: comp.defaultValue,
                  baseSalary: baseNum,
                  wageType: formData.wageType,
                  gradeDefault: gradeDefaultByCompId.get(comp.id) ?? null,
                });

                return (
                  <div key={comp.id} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-1 flex-wrap">
                      <label htmlFor={`comp-${comp.id}`} className="font-bold text-slate-700 truncate">
                        {comp.name} ({comp.calcType === "DAILY_ATTENDANCE" ? "Rp/hari" : "Rp"})
                      </label>
                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className={`text-[9.5px] font-semibold px-1.5 py-0.5 rounded border ${
                            hasOverride
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {hasOverride ? "Penyesuaian Khusus" : `Mengikuti ${templateLabel}`}
                        </span>
                        {comp.inBpjsBase && (
                          <span className="text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            Dasar BPJS
                          </span>
                        )}
                      </div>
                    </div>
                    {isComplexInExtraList ? (
                      <div className="h-10 px-3 rounded-lg border border-amber-200 bg-amber-50 flex items-center text-[11px] font-medium text-amber-800">
                        Diatur di daftar komponen dinamis di bawah
                      </div>
                    ) : (
                      <>
                        <CurrencyInput
                          id={`comp-${comp.id}`}
                          value={firstRow?.amount ?? ""}
                          onValueChange={(digits) => setPinnedComponentAmount(comp.id, digits)}
                          placeholder={
                            templateAmount > 0
                              ? `${templateLabel}: ${formatRupiah(templateAmount)}${
                                  comp.calcType === "DAILY_ATTENDANCE" ? "/hari" : ""
                                }`
                              : "0"
                          }
                          className="h-10 px-3 rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                        />
                        {hasOverride ? (
                          <button
                            type="button"
                            onClick={() => resetPinnedComponentToTemplate(comp.id)}
                            className="text-[10.5px] font-semibold text-rose-600 hover:underline w-fit cursor-pointer"
                          >
                            Kembalikan ke {templateLabel} ({formatRupiah(templateAmount)}
                            {comp.calcType === "DAILY_ATTENDANCE" ? "/hari" : ""})
                          </button>
                        ) : (
                          <span className="text-[10.5px] text-slate-600">
                            Nominal aktif ({templateLabel}):{" "}
                            <strong className="font-mono text-[#102E50]">
                              {formatRupiah(templateAmount)}
                              {comp.calcType === "DAILY_ATTENDANCE" ? "/hari" : ""}
                            </strong>
                          </span>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Komponen Tambahan & Potongan Dinamis dari Katalog Master */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-[#102E50]">
                    Tunjangan & Potongan Tambahan (Katalog Master)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Tambahkan tunjangan atau potongan lain dari Master Komponen (mis. Transportasi, Bonus, atau Potongan Koperasi).
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href="/tata-kelola/payroll?tab=komponen"
                    target="_blank"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-600 hover:text-[#102E50] hover:bg-slate-50"
                  >
                    <span>Kelola Katalog</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                  <button
                    type="button"
                    disabled={assignableComponents.length === 0}
                    onClick={handleAddExtraComponent}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#102E50] text-white text-[11px] font-semibold hover:bg-[#0c233d] cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#F2AF3E]" />
                    <span>Tambah Komponen</span>
                  </button>
                </div>
              </div>

              {activeNonPinnedTemplates.length > 0 && (
                <div className="rounded-lg border border-sky-200/80 bg-sky-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#102E50]">
                      Komponen Template Aktif Lainnya (Otomatis Berlaku)
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Klik &ldquo;Sesuaikan&rdquo; untuk mengubah nominal atau menyetel Rp 0
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeNonPinnedTemplates.map(({ component, gradeDefault, templateAmount }) => (
                      <div
                        key={component.id}
                        className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 truncate">
                            {component.name}
                          </div>
                          <div className="text-[10.5px] text-slate-500 font-mono">
                            {component.type === "DEDUCTION" ? "-" : "+"}{" "}
                            {formatRupiah(templateAmount)}
                            {component.calcType === "DAILY_ATTENDANCE" ? "/hari" : ""}
                            <span className="ml-1.5 font-sans text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              Mengikuti {templateLabel}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            addDynamicSalaryComponentRow({
                              componentId: component.id,
                              valueType:
                                gradeDefault?.valueType === "PERCENT" ||
                                (!gradeDefault && component.calcType === "PERCENT_OF_BASE")
                                  ? "PERCENT"
                                  : "AMOUNT",
                              amount: gradeDefault
                                ? Number(gradeDefault.defaultAmount)
                                : component.calcType === "PERCENT_OF_BASE"
                                  ? component.defaultValue
                                  : templateAmount,
                              effectiveFrom: formData.contractStartDate || toDateString(new Date()),
                              effectiveTo: "",
                              note: "",
                            })
                          }
                          className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-[#102E50] shrink-0 cursor-pointer"
                        >
                          Sesuaikan
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {extraRowEntries.length === 0 ? (
                <p className="text-[11px] text-slate-400 italic py-1">
                  Belum ada komponen tambahan atau potongan khusus. Klik &ldquo;Tambah Komponen&rdquo; bila diperlukan.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {extraRowEntries.map(({ row, index }) => {
                    const compInfo = compById.get(row.componentId);
                    return (
                      <div
                        key={row.id || `extra-${index}`}
                        className="bg-white border border-slate-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center text-xs"
                      >
                        <div className="sm:col-span-4">
                          <select
                            aria-label="Pilih komponen gaji"
                            value={row.componentId}
                            onChange={(e) =>
                              updateDynamicSalaryComponentRow(index, {
                                componentId: e.target.value,
                              })
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-medium text-slate-800"
                          >
                            {assignableComponents.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name} ({c.type === "EARNING" ? "Pendapatan +" : "Potongan -"})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <select
                            aria-label="Jenis nilai komponen"
                            value={row.valueType}
                            onChange={(e) =>
                              updateDynamicSalaryComponentRow(index, {
                                valueType: e.target.value as "AMOUNT" | "PERCENT",
                              })
                            }
                            className="w-full h-9 px-2 rounded-lg border border-slate-200 bg-white"
                          >
                            <option value="AMOUNT">Nominal (Rp)</option>
                            <option value="PERCENT">Persen (%)</option>
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          {row.valueType === "PERCENT" ? (
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label="Persentase komponen"
                              value={row.amount}
                              onChange={(e) =>
                                updateDynamicSalaryComponentRow(index, {
                                  amount: e.target.value === "" ? "" : Number(e.target.value),
                                })
                              }
                              placeholder="Persen"
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                            />
                          ) : (
                            <CurrencyInput
                              aria-label="Nominal komponen"
                              value={row.amount}
                              onValueChange={(digits) =>
                                updateDynamicSalaryComponentRow(index, {
                                  amount: digits === "" ? "" : Number(digits),
                                })
                              }
                              placeholder="Nominal Rp"
                              className="w-full h-9 px-2.5 rounded-lg border border-slate-200 font-mono"
                            />
                          )}
                        </div>
                        <div className="sm:col-span-2">
                          <input
                            type="date"
                            title="Berlaku Mulai"
                            value={row.effectiveFrom}
                            onChange={(e) =>
                              updateDynamicSalaryComponentRow(index, {
                                effectiveFrom: e.target.value,
                              })
                            }
                            className="w-full h-9 px-2 rounded-lg border border-slate-200 font-mono text-[11px]"
                          />
                        </div>
                        <div className="sm:col-span-2 flex items-center gap-1.5">
                          <input
                            type="date"
                            title="Berlaku Sampai (kosongkan jika berulang)"
                            value={row.effectiveTo}
                            onChange={(e) =>
                              updateDynamicSalaryComponentRow(index, {
                                effectiveTo: e.target.value,
                              })
                            }
                            className="w-full h-9 px-2 rounded-lg border border-slate-200 font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => removeDynamicSalaryComponentRow(index)}
                            className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"
                            title="Hapus baris komponen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="sm:col-span-12 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <input
                            type="text"
                            value={row.note}
                            onChange={(e) =>
                              updateDynamicSalaryComponentRow(index, { note: e.target.value })
                            }
                            placeholder="Catatan komponen (opsional, mis. Tunjangan proyek atau Cicilan ke-1)"
                            className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 text-[11px]"
                          />
                          {compInfo && (
                            <span className="text-[10.5px] text-slate-500 shrink-0">
                              {compInfo.type === "EARNING" ? "Menambah pendapatan" : "Memotong gaji"} •{" "}
                              {compInfo.taxTreatment === "TAXABLE_CASH"
                                ? "Kena PPh 21"
                                : "Tidak kena pajak"}
                              {compInfo.inBpjsBase ? " • Masuk dasar BPJS" : ""}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Simulasi Rincian Slip Gaji Real-Time (Sama persis dengan kalkulator slip) */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              {preview.error && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  {preview.error}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Penghasilan Tunai
                  </span>
                  <span className="text-base font-bold font-mono text-[#102E50]">
                    {formatRupiah(preview.cashEarnings)}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Upah pokok + {formatRupiah(preview.allowancesAndExtras)} tunjangan
                  </span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                    Potongan BPJS & Lainnya
                  </span>
                  <span className="text-base font-bold font-mono text-rose-600">
                    - {formatRupiah(preview.employeeBpjsTotal + preview.otherDeductionsTotal)}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {appliesBpjs
                      ? `BPJS Pegawai ${formatRupiah(preview.employeeBpjsTotal)} (Dasar ${formatRupiah(preview.bpjsBaseWage)})`
                      : "Non-BPJS"}
                    {preview.otherDeductionsTotal > 0
                      ? ` • Potongan lain ${formatRupiah(preview.otherDeductionsTotal)}`
                      : ""}
                  </span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
                    Estimasi PPh 21 ({formData.taxMethod})
                  </span>
                  <span className="text-base font-bold font-mono text-amber-800">
                    {formData.taxMethod === "NETT"
                      ? "Rp 0"
                      : `- ${formatRupiah(preview.pph21Deducted)}`}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {preview.terCategory ? `${preview.terCategory.replace("_", " ")}` : "TER"}
                    {preview.terRate !== null
                      ? ` (${(preview.terRate * 100).toFixed(2).replace(/\.00$/, "")}%)`
                      : ""}
                    {formData.taxMethod === "NETT" && preview.pph21Computed > 0
                      ? ` • Ditanggung Yayasan ${formatRupiah(preview.pph21Computed)}`
                      : ""}
                  </span>
                </div>

                <div className="flex flex-col gap-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    Estimasi Take Home Pay
                  </span>
                  <span className="text-base font-bold font-mono text-emerald-700">
                    {formatRupiah(preview.estimatedTakeHomePay)}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Dihitung sesuai aturan TER & tarif aktif DB
                  </span>
                </div>
              </div>

              {appliesBpjs && preview.employerBpjsTotal > 0 && (
                <p className="text-[10.5px] text-slate-500 pt-2 border-t border-slate-200/80">
                  Info BPJS Porsi Yayasan: estimasi premi ditanggung lembaga sebesar{" "}
                  <strong className="font-mono text-slate-700">
                    {formatRupiah(preview.employerBpjsTotal)}
                  </strong>{" "}
                  (akan tampil berpasangan di slip tanpa memotong gaji bersih).
                </p>
              )}
            </div>
          </div>
        </FormSection>
      )}

      {/* 4.2 Identitas Perpajakan (PPh 21) & NPWP */}
      {showTaxAndBank && (
        <>
          <FormSection
            id="seksi-pajak-pph21"
            title="4.2 Identitas Perpajakan (PPh 21) & Berkas NPWP"
            subtitle="Nomor NPWP, status PTKP PP 58/2023, metode pemotongan pajak, serta unggahan kartu NPWP resmi"
            icon={Calculator}
            defaultOpen={true}
          >
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
                {/* Status PTKP */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="ptkpStatus" className="font-bold text-slate-700">
                      Status PTKP
                    </label>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                      {ptkpInfo?.terCategory || "TER A"}
                    </span>
                  </div>
                  <select
                    id="ptkpStatus"
                    value={formData.ptkpStatus}
                    onChange={(e) => updateField("ptkpStatus", e.target.value as PtkpStatus)}
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                  >
                    <option value="TK_0">TK/0 - Tidak Kawin, 0 Tanggungan (TER A)</option>
                    <option value="TK_1">TK/1 - Tidak Kawin, 1 Tanggungan (TER A)</option>
                    <option value="TK_2">TK/2 - Tidak Kawin, 2 Tanggungan (TER B)</option>
                    <option value="TK_3">TK/3 - Tidak Kawin, 3 Tanggungan (TER B)</option>
                    <option value="K_0">K/0 - Kawin, 0 Tanggungan (TER A)</option>
                    <option value="K_1">K/1 - Kawin, 1 Tanggungan (TER B)</option>
                    <option value="K_2">K/2 - Kawin, 2 Tanggungan (TER B)</option>
                    <option value="K_3">K/3 - Kawin, 3 Tanggungan (TER C)</option>
                  </select>
                </div>

                {/* Metode Pajak */}
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="taxMethod" className="font-bold text-slate-700">
                    Metode Perhitungan Pajak
                  </label>
                  <select
                    id="taxMethod"
                    value={formData.taxMethod}
                    onChange={(e) => updateField("taxMethod", e.target.value as TaxMethod)}
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                  >
                    <option value="GROSS">GROSS (Pajak Ditanggung Pegawai)</option>
                    <option value="GROSS_UP">GROSS UP (Tunjangan Pajak Lembaga)</option>
                    <option value="NETT">NETT (Pajak Ditanggung Yayasan)</option>
                  </select>
                </div>

                {/* NPWP */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="npwp" className="font-bold text-slate-700">
                      Nomor Pokok Wajib Pajak (NPWP)
                    </label>
                    {mode === "edit" && initialData?.hasNpwp && (
                      <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        Tersimpan ({initialData.npwpMasked || "Terenkripsi"})
                      </span>
                    )}
                  </div>
                  <input
                    id="npwp"
                    type="text"
                    value={formData.npwp}
                    onChange={(e) => updateField("npwp", e.target.value)}
                    placeholder={
                      mode === "edit" && initialData?.hasNpwp
                        ? "Kosongkan bila tidak ingin mengubah"
                        : "16 digit format baru (atau NIK)"
                    }
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                  />
                </div>
              </div>

              {/* Upload Kartu NPWP */}
              <div className="pt-2 border-t border-slate-100">
                <DocumentUploadCard
                  label="Kartu NPWP Resmi"
                  description="Salinan kartu NPWP fisik atau bukti cetak resmi DJP Online (Format PDF / Gambar, maks. 5MB)"
                  value={docNpwp}
                  onChange={setDocNpwp}
                />
              </div>
            </div>
          </FormSection>

          {/* 4.3 Kepesertaan Jaminan Sosial (BPJS) */}
          <FormSection
            id="seksi-jaminan-sosial"
            title="4.3 Kepesertaan Jaminan Sosial (BPJS)"
            subtitle="Nomor kepesertaan BPJS Kesehatan dan BPJS Ketenagakerjaan beserta salinan kartu resmi"
            icon={HeartPulse}
            defaultOpen={true}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              {/* BPJS Kesehatan */}
              <div className="flex flex-col gap-3 p-4 rounded-xl bg-slate-50/70 border border-slate-200">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="bpjsKesehatanNo" className="font-bold text-slate-700">
                      Nomor Kartu BPJS Kesehatan
                    </label>
                    {mode === "edit" && initialData?.hasBpjsKes && (
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        Sudah tersimpan
                      </span>
                    )}
                  </div>
                  <input
                    id="bpjsKesehatanNo"
                    type="text"
                    value={formData.bpjsKesehatanNo}
                    onChange={(e) => updateField("bpjsKesehatanNo", e.target.value)}
                    placeholder={
                      mode === "edit" && initialData?.hasBpjsKes
                        ? "Kosongkan bila tidak ingin mengubah"
                        : "13 digit nomor kartu BPJS Kesehatan"
                    }
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                  />
                </div>
                <DocumentUploadCard
                  label="Kartu BPJS Kesehatan"
                  description="Kartu fisik atau tangkapan layar kartu digital dari aplikasi JKN Mobile"
                  value={docBpjsKes}
                  onChange={setDocBpjsKes}
                />
              </div>

              {/* BPJS Ketenagakerjaan */}
              <div className="flex flex-col gap-3 p-4 rounded-xl bg-slate-50/70 border border-slate-200">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="bpjsKetenagakerjaanNo" className="font-bold text-slate-700">
                      Nomor BPJS Ketenagakerjaan (KPJ)
                    </label>
                    {mode === "edit" && initialData?.hasBpjsTk && (
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        Sudah tersimpan
                      </span>
                    )}
                  </div>
                  <input
                    id="bpjsKetenagakerjaanNo"
                    type="text"
                    value={formData.bpjsKetenagakerjaanNo}
                    onChange={(e) => updateField("bpjsKetenagakerjaanNo", e.target.value)}
                    placeholder={
                      mode === "edit" && initialData?.hasBpjsTk
                        ? "Kosongkan bila tidak ingin mengubah"
                        : "11 digit nomor kartu peserta (KPJ)"
                    }
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                  />
                </div>
                <DocumentUploadCard
                  label="Kartu BPJS Ketenagakerjaan (KPJ)"
                  description="Kartu BPJS Ketenagakerjaan fisik atau kartu digital dari aplikasi JMO"
                  value={docBpjsTk}
                  onChange={setDocBpjsTk}
                />
              </div>
            </div>
          </FormSection>

          {/* 4.4 Rekening Bank Penyaluran Gaji (Payroll) */}
          <FormSection
            id="seksi-rekening-bank"
            title="4.4 Rekening Bank Penyaluran Gaji (Payroll)"
            subtitle="Rekening bank terdaftar untuk transfer penggajian bulanan dan unggahan buku tabungan"
            icon={CreditCard}
            defaultOpen={true}
          >
            <div className="flex flex-col gap-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="bankName" className="font-bold text-slate-700">
                    Nama Bank Payroll
                  </label>
                  <input
                    id="bankName"
                    type="text"
                    value={formData.bankName}
                    onChange={(e) => updateField("bankName", e.target.value)}
                    placeholder="Contoh: Bank Mandiri (Utama PSPK)"
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="bankAccount" className="font-bold text-slate-700">
                      Nomor Rekening Bank
                    </label>
                    {mode === "edit" && initialData?.hasBankAccount && (
                      <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                        {initialData.bankAccountMasked || "Tersimpan"}
                      </span>
                    )}
                  </div>
                  <input
                    id="bankAccount"
                    type="text"
                    value={formData.bankAccount}
                    onChange={(e) => updateField("bankAccount", e.target.value)}
                    placeholder={
                      mode === "edit" && initialData?.hasBankAccount
                        ? "Kosongkan bila tidak ingin mengubah"
                        : "Nomor rekening tanpa spasi/tanda hubung"
                    }
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="bankAccountName" className="font-bold text-slate-700">
                    Nama Pemilik Rekening (Sesuai Buku Tabungan)
                  </label>
                  <input
                    id="bankAccountName"
                    type="text"
                    value={formData.bankAccountName}
                    onChange={(e) => updateField("bankAccountName", e.target.value)}
                    placeholder="Nama pemilik buku tabungan"
                    className="h-10 px-3 rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 focus:border-[#102E50]"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <DocumentUploadCard
                  label="Buku Tabungan / Informasi Rekening Payroll"
                  description="Halaman depan buku tabungan atau screenshot m-banking yang memuat nama bank, nomor rekening, dan nama pemilik rekening"
                  value={docBankBook}
                  onChange={setDocBankBook}
                />
              </div>
            </div>
          </FormSection>
        </>
      )}
    </div>
  );
}
