"use client";

import React, { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  AlertCircle,
  Search,
  Pencil,
  RotateCcw,
  X,
  RefreshCw,
} from "lucide-react";
import { formatRupiah } from "@pspk/shared";
import { CurrencyInput } from "@pspk/ui";
import type {
  EmployeeSalaryMatrixRow,
  MatrixTemplateComponent,
} from "@/server/queries/payroll-settings.queries";
import { batchUpsertEmployeeSalaryMatrixAction } from "@/server/actions/payroll.actions";

interface SalaryMatrixPanelProps {
  templateComponents: MatrixTemplateComponent[];
  rows: EmployeeSalaryMatrixRow[];
  canManagePayroll: boolean;
}

export function SalaryMatrixPanel({
  templateComponents,
  rows,
  canManagePayroll,
}: SalaryMatrixPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "OVERRIDE" | "TEMPLATE">("ALL");
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  const [editingTarget, setEditingTarget] = useState<{
    employee: EmployeeSalaryMatrixRow;
    component: MatrixTemplateComponent;
  } | null>(null);
  const [editValueType, setEditValueType] = useState<"AMOUNT" | "PERCENT">("AMOUNT");
  const [editAmount, setEditAmount] = useState("");
  const [editNote, setEditNote] = useState("");

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesSearch =
        !q ||
        row.fullName.toLowerCase().includes(q) ||
        row.employeeNo.toLowerCase().includes(q) ||
        row.departmentName.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (statusFilter === "ALL") return true;
      const hasOverride = Object.values(row.cells).some(
        (c) => c.status === "PENYESUAIAN_KHUSUS",
      );
      return statusFilter === "OVERRIDE" ? hasOverride : !hasOverride;
    });
  }, [rows, search, statusFilter]);

  const openEditor = (employee: EmployeeSalaryMatrixRow, component: MatrixTemplateComponent) => {
    const cell = employee.cells[component.id];
    setEditingTarget({ employee, component });
    setEditValueType(cell?.valueType ?? "AMOUNT");
    setEditAmount(String(cell?.overrideAmount ?? cell?.effectiveAmount ?? 0));
    setEditNote(cell?.note ?? "");
    setStatusMsg(null);
  };

  const handleSaveOverride = () => {
    if (!editingTarget) return;
    const numericAmount = Number(editAmount);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      setStatusMsg({ type: "error", text: "Nominal penyesuaian harus berupa angka >= 0." });
      return;
    }

    startTransition(async () => {
      const res = await batchUpsertEmployeeSalaryMatrixAction({
        items: [
          {
            employeeId: editingTarget.employee.employeeId,
            componentId: editingTarget.component.id,
            mode: "OVERRIDE",
            valueType: editValueType,
            amount: numericAmount,
            note: editNote.trim() || null,
          },
        ],
      });

      if (!res.ok) {
        setStatusMsg({ type: "error", text: res.error });
        return;
      }

      setStatusMsg({ type: "success", text: res.message });
      setEditingTarget(null);
      router.refresh();
    });
  };

  const handleResetToTemplate = (employeeId: string, componentId: string) => {
    setStatusMsg(null);
    startTransition(async () => {
      const res = await batchUpsertEmployeeSalaryMatrixAction({
        items: [
          {
            employeeId,
            componentId,
            mode: "RESET_TO_TEMPLATE",
            valueType: "AMOUNT",
            amount: 0,
          },
        ],
      });

      if (!res.ok) {
        setStatusMsg({ type: "error", text: res.error });
        return;
      }

      setStatusMsg({
        type: "success",
        text: "Komponen pegawai berhasil dikembalikan ke standar template.",
      });
      router.refresh();
    });
  };

  if (templateComponents.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
        Belum ada komponen gaji yayasan yang aktif untuk ditampilkan pada matriks penyesuaian.
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 font-serif">
            Matriks Komponen Gaji Pegawai (Template vs Penyesuaian Khusus)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Pegawai otomatis mengikuti nilai bawaan komponen kecuali diberikan penyesuaian khusus.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama / NIP / divisi..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-[#102E50]/15"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | "OVERRIDE" | "TEMPLATE")}
            className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="ALL">Semua Pegawai ({rows.length})</option>
            <option value="OVERRIDE">Ada Penyesuaian Khusus</option>
            <option value="TEMPLATE">Sepenuhnya Mengikuti Template</option>
          </select>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`mx-4 mt-4 p-3 rounded-xl border text-xs flex items-center gap-2 ${
            statusMsg.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          {statusMsg.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {filteredRows.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">
          Tidak ada pegawai aktif yang sesuai dengan filter pencarian.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="sticky left-0 z-10 bg-slate-50 py-2.5 px-4 font-semibold min-w-[210px] border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                  Pegawai
                </th>
                <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                  Gaji Pokok
                </th>
                {templateComponents.map((comp) => (
                  <th key={comp.id} className="py-2.5 px-3 font-semibold min-w-[170px]">
                    <div className="text-slate-800">{comp.name}</div>
                    <div className="text-[10px] font-normal text-slate-400">
                      Template:{" "}
                      {comp.calcType === "PERCENT_OF_BASE"
                        ? `${comp.defaultValue}%`
                        : comp.calcType === "FIXED"
                          ? formatRupiah(comp.defaultValue)
                          : comp.calcType === "DAILY_ATTENDANCE"
                            ? `${formatRupiah(comp.defaultValue)}/hari`
                            : "Manual"}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => (
                <tr key={row.employeeId} className="group/row hover:bg-slate-50/70">
                  <td className="sticky left-0 z-10 bg-white group-hover/row:bg-slate-50 py-3 px-4 align-top border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.06)]">
                    <div className="font-semibold text-slate-900">{row.fullName}</div>
                    <div className="text-[11px] text-slate-500">
                      {row.employeeNo} • {row.departmentName}
                      {row.gradeCode ? ` • Grade ${row.gradeCode}` : ""}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-slate-700 align-top whitespace-nowrap">
                    {formatRupiah(row.baseSalary)}
                  </td>
                  {templateComponents.map((comp) => {
                    const cell = row.cells[comp.id];
                    const isOverride = cell?.status === "PENYESUAIAN_KHUSUS";
                    const effectiveVal = cell?.effectiveAmount ?? 0;
                    return (
                      <td
                        key={comp.id}
                        className={`group py-2.5 px-3 align-top transition-colors ${
                          isOverride ? "bg-amber-50/60" : ""
                        }`}
                      >
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-1.5">
                            {canManagePayroll ? (
                              <button
                                type="button"
                                onClick={() => openEditor(row, comp)}
                                disabled={isPending}
                                title={
                                  isOverride
                                    ? "Ubah penyesuaian khusus"
                                    : "Klik untuk menyesuaikan nominal khusus"
                                }
                                className={`text-left font-mono cursor-pointer hover:underline ${
                                  isOverride
                                    ? "font-bold text-slate-900"
                                    : effectiveVal === 0
                                      ? "font-medium text-slate-400"
                                      : "font-semibold text-slate-700"
                                }`}
                              >
                                {formatRupiah(effectiveVal)}
                                {comp.calcType === "DAILY_ATTENDANCE" ? "/hari" : ""}
                              </button>
                            ) : (
                              <span
                                className={`font-mono ${
                                  isOverride
                                    ? "font-bold text-slate-900"
                                    : effectiveVal === 0
                                      ? "font-medium text-slate-400"
                                      : "font-semibold text-slate-700"
                                }`}
                              >
                                {formatRupiah(effectiveVal)}
                                {comp.calcType === "DAILY_ATTENDANCE" ? "/hari" : ""}
                              </span>
                            )}

                            {canManagePayroll && (
                              <button
                                type="button"
                                onClick={() => openEditor(row, comp)}
                                disabled={isPending}
                                title="Sesuaikan nominal"
                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#102E50] hover:underline cursor-pointer transition-opacity shrink-0"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {isOverride && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex w-fit px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-100/80 text-amber-900 border border-amber-200">
                                Penyesuaian Khusus
                              </span>
                              {canManagePayroll && (
                                <button
                                  type="button"
                                  onClick={() => handleResetToTemplate(row.employeeId, comp.id)}
                                  disabled={isPending}
                                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  <span>Reset</span>
                                </button>
                              )}
                            </div>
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
      )}

      {editingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900 font-serif">
                  Penyesuaian Khusus Komponen
                </h4>
                <p className="text-xs text-slate-500">
                  {editingTarget.employee.fullName} — {editingTarget.component.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tipe Nilai</label>
                <select
                  value={editValueType}
                  onChange={(e) => setEditValueType(e.target.value as "AMOUNT" | "PERCENT")}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                >
                  <option value="AMOUNT">Nominal Tetap (Rp)</option>
                  <option value="PERCENT">Persentase dari Gaji Pokok (%)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {editValueType === "PERCENT" ? "Persentase (%)" : "Nominal (Rp)"}
                </label>
                {editValueType === "PERCENT" ? (
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono"
                  />
                ) : (
                  <CurrencyInput
                    showPrefix
                    value={editAmount}
                    onValueChange={setEditAmount}
                    placeholder="0"
                    className="w-full rounded-lg border border-slate-200 pr-3 py-2 font-mono"
                  />
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Catatan Penyesuaian (Opsional)
                </label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  placeholder="Contoh: Kesepakatan kontrak tahunan"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingTarget(null)}
                disabled={isPending}
                className="px-3.5 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveOverride}
                disabled={isPending}
                className="px-4 py-2 rounded-lg bg-[#102E50] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isPending && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Penyesuaian</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
