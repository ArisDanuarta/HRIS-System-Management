"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Award, CheckCircle2, AlertCircle, Save, RotateCcw, X } from "lucide-react";
import { formatRupiah, formatThousandsId } from "@pspk/shared";
import { CurrencyInput } from "@pspk/ui";
import type { GradeMatrixColumn, GradeMatrixRow } from "@/server/queries/payroll-settings.queries";
import { batchUpsertGradeSalaryTemplateAction } from "@/server/actions/grade.actions";

interface GradeTemplateMatrixPanelProps {
  grades: GradeMatrixColumn[];
  rows: GradeMatrixRow[];
  canManagePayroll: boolean;
}

interface DraftCellState {
  valueType: "AMOUNT" | "PERCENT";
  amountStr: string;
}

function buildInitialDrafts(
  grades: GradeMatrixColumn[],
  rows: GradeMatrixRow[],
): Record<string, DraftCellState> {
  const map: Record<string, DraftCellState> = {};
  for (const row of rows) {
    for (const g of grades) {
      const cell = row.cells[g.id];
      map[`${row.componentId}:${g.id}`] = {
        valueType: cell?.valueType ?? (row.calcType === "PERCENT_OF_BASE" ? "PERCENT" : "AMOUNT"),
        amountStr:
          cell?.defaultAmount !== null && cell?.defaultAmount !== undefined
            ? String(cell.defaultAmount)
            : "",
      };
    }
  }
  return map;
}

export function GradeTemplateMatrixPanel({
  grades,
  rows,
  canManagePayroll,
}: GradeTemplateMatrixPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [drafts, setDrafts] = useState<Record<string, DraftCellState>>(() =>
    buildInitialDrafts(grades, rows),
  );
  const [prevKey, setPrevKey] = useState(() => JSON.stringify({ grades, rows }));
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  const serverKey = JSON.stringify({ grades, rows });
  if (serverKey !== prevKey) {
    setPrevKey(serverKey);
    setDrafts(buildInitialDrafts(grades, rows));
  }

  const initialDrafts = useMemo(() => buildInitialDrafts(grades, rows), [grades, rows]);

  const dirtyItems = useMemo(() => {
    const changed: Array<{
      gradeId: string;
      salaryComponentId: string;
      valueType: "AMOUNT" | "PERCENT";
      defaultAmount: number | null;
    }> = [];

    for (const row of rows) {
      for (const g of grades) {
        const key = `${row.componentId}:${g.id}`;
        const curr = drafts[key];
        const orig = initialDrafts[key];
        if (!curr || !orig) continue;
        if (curr.amountStr !== orig.amountStr || curr.valueType !== orig.valueType) {
          const parsedAmt = curr.amountStr.trim() === "" ? null : Number(curr.amountStr);
          if (parsedAmt !== null && (!Number.isFinite(parsedAmt) || parsedAmt < 0)) {
            continue;
          }
          changed.push({
            gradeId: g.id,
            salaryComponentId: row.componentId,
            valueType: curr.valueType,
            defaultAmount: parsedAmt,
          });
        }
      }
    }
    return changed;
  }, [drafts, initialDrafts, rows, grades]);

  const affectedEmployeeCount = useMemo(() => {
    const dirtyGradeIds = new Set(dirtyItems.map((i) => i.gradeId));
    return grades
      .filter((g) => dirtyGradeIds.has(g.id))
      .reduce((sum, g) => sum + g.activeEmployeesCount, 0);
  }, [dirtyItems, grades]);

  const updateCell = (
    componentId: string,
    gradeId: string,
    patch: Partial<DraftCellState>,
  ) => {
    setFeedback(null);
    const key = `${componentId}:${gradeId}`;
    setDrafts((prev) => {
      const current = prev[key] ?? { valueType: "AMOUNT", amountStr: "" };
      return {
        ...prev,
        [key]: { ...current, ...patch },
      };
    });
  };

  const handleResetDrafts = () => {
    setDrafts(initialDrafts);
    setFeedback(null);
  };

  const handleSave = () => {
    if (dirtyItems.length === 0) return;

    // Validasi angka negatif/NaN sebelum kirim
    for (const row of rows) {
      for (const g of grades) {
        const curr = drafts[`${row.componentId}:${g.id}`];
        if (curr && curr.amountStr.trim() !== "") {
          const n = Number(curr.amountStr);
          if (!Number.isFinite(n) || n < 0) {
            setFeedback({
              type: "error",
              text: `Nilai '${row.name}' pada Grade ${g.code} harus berupa angka >= 0.`,
            });
            return;
          }
        }
      }
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await batchUpsertGradeSalaryTemplateAction({ items: dirtyItems });
      if (!res.ok) {
        setFeedback({ type: "error", text: res.error });
        return;
      }
      setFeedback({ type: "success", text: res.message });
      router.refresh();
    });
  };

  if (grades.length === 0 || rows.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
        {grades.length === 0
          ? "Belum ada Grade aktif. Tambahkan Grade terlebih dahulu di Tata Kelola Organisasi."
          : "Belum ada komponen gaji aktif untuk diatur pada template per Grade."}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[#F2AF3E] shrink-0" />
            <h3 className="text-sm font-bold text-slate-900 font-serif">
              Matriks Template Paket Gaji per Grade
            </h3>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Atur nominal bawaan tiap variabel gaji untuk setiap Grade (P1–P5) dalam satu tabel.
            Kosongkan jika tidak ada standar nominal untuk Grade ini (akan diisi manual per pegawai).
          </p>
        </div>

        {canManagePayroll && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {dirtyItems.length > 0 && (
              <button
                type="button"
                onClick={handleResetDrafts}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Batalkan ({dirtyItems.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={isPending || dirtyItems.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5 text-[#F2AF3E]" />
              <span>
                {isPending
                  ? "Menyimpan..."
                  : dirtyItems.length > 0
                    ? `Simpan Template Grade (${dirtyItems.length} sel)`
                    : "Simpan Template Grade"}
              </span>
            </button>
          </div>
        )}
      </div>

      {dirtyItems.length > 0 && affectedEmployeeCount > 0 && (
        <div className="mx-4 mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          Perubahan pada Grade yang dipilih akan otomatis berlaku untuk{" "}
          <strong>{affectedEmployeeCount} pegawai aktif</strong> pada Grade terkait (kecuali pegawai
          yang sudah memiliki penyesuaian khusus) pada perhitungan slip berikutnya.
        </div>
      )}

      {feedback && (
        <div
          className={`mx-4 mt-4 p-3 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="overflow-x-auto mt-2">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-y border-slate-200 text-slate-700">
              <th className="py-3 px-4 font-semibold min-w-[220px]">
                Variabel Komponen Gaji
              </th>
              {grades.map((g) => (
                <th key={g.id} className="py-3 px-3 font-semibold min-w-[165px]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[#102E50] font-bold">
                      {g.code} ({g.name})
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-200/70 text-[10px] font-medium text-slate-700">
                      {g.activeEmployeesCount} org
                    </span>
                  </div>
                  <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                    {g.salaryMin !== null || g.salaryMax !== null
                      ? `Pokok: ${g.salaryMin ? formatRupiah(g.salaryMin) : "—"} – ${
                          g.salaryMax ? formatRupiah(g.salaryMax) : "—"
                        }`
                      : "Rentang pokok belum diatur"}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={row.componentId} className="hover:bg-slate-50/60">
                <td className="py-3 px-4 align-top">
                  <div className="font-semibold text-slate-900">{row.name}</div>
                  <div className="flex flex-wrap items-center gap-1 mt-1">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        row.type === "EARNING"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {row.type === "EARNING" ? "Pendapatan +" : "Potongan -"}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                      {row.calcType === "DAILY_ATTENDANCE"
                        ? "Harian (Rp/hari)"
                        : row.calcType === "PERCENT_OF_BASE"
                          ? "% Gaji Pokok"
                          : row.calcType === "MANUAL"
                            ? "Input Manual"
                            : "Nominal Tetap"}
                    </span>
                  </div>
                  {row.defaultValue > 0 && (
                    <div className="text-[10px] text-slate-400 mt-1">
                      Cadangan global:{" "}
                      {row.calcType === "PERCENT_OF_BASE"
                        ? `${row.defaultValue}%`
                        : `${formatRupiah(row.defaultValue)}${
                            row.calcType === "DAILY_ATTENDANCE" ? "/hari" : ""
                          }`}
                    </div>
                  )}
                </td>

                {grades.map((g) => {
                  const key = `${row.componentId}:${g.id}`;
                  const cell = drafts[key] ?? { valueType: "AMOUNT", amountStr: "" };
                  const orig = initialDrafts[key];
                  const isDirty =
                    orig &&
                    (cell.amountStr !== orig.amountStr || cell.valueType !== orig.valueType);
                  const hasGradeValue = cell.amountStr.trim() !== "";

                  return (
                    <td key={g.id} className="py-2.5 px-3 align-top">
                      <div className="flex items-center gap-1">
                        {cell.valueType === "PERCENT" ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            disabled={!canManagePayroll || isPending}
                            aria-label={`${row.name} untuk Grade ${g.code}`}
                            value={cell.amountStr}
                            onChange={(e) => {
                              const cleaned = e.target.value
                                .replace(/[^0-9.]/g, "")
                                .replace(/(\..*)\./g, "$1");
                              updateCell(row.componentId, g.id, { amountStr: cleaned });
                            }}
                            placeholder={
                              row.defaultValue > 0 ? `Global: ${row.defaultValue}%` : "Kosong"
                            }
                            className={`w-full h-8 px-2 rounded-lg border font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 disabled:bg-slate-100 ${
                              isDirty
                                ? "border-amber-400 bg-amber-50/50"
                                : hasGradeValue
                                  ? "border-slate-300 bg-white font-semibold text-slate-900"
                                  : "border-slate-200 bg-slate-50/60 text-slate-600"
                            }`}
                          />
                        ) : (
                          <CurrencyInput
                            disabled={!canManagePayroll || isPending}
                            aria-label={`${row.name} untuk Grade ${g.code}`}
                            value={cell.amountStr}
                            onValueChange={(digits) =>
                              updateCell(row.componentId, g.id, { amountStr: digits })
                            }
                            placeholder={
                              row.defaultValue > 0
                                ? `Global: ${formatThousandsId(String(Math.round(row.defaultValue)))}`
                                : "Kosong"
                            }
                            className={`w-full h-8 px-2 rounded-lg border font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#102E50]/20 disabled:bg-slate-100 ${
                              isDirty
                                ? "border-amber-400 bg-amber-50/50"
                                : hasGradeValue
                                  ? "border-slate-300 bg-white font-semibold text-slate-900"
                                  : "border-slate-200 bg-slate-50/60 text-slate-600"
                            }`}
                          />
                        )}
                        {row.calcType === "PERCENT_OF_BASE" ? (
                          <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                            %
                          </span>
                        ) : row.calcType === "DAILY_ATTENDANCE" ? (
                          <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                            /hr
                          </span>
                        ) : null}
                        {canManagePayroll && hasGradeValue && (
                          <button
                            type="button"
                            title="Kosongkan nilai Grade"
                            disabled={isPending}
                            onClick={() =>
                              updateCell(row.componentId, g.id, { amountStr: "" })
                            }
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
