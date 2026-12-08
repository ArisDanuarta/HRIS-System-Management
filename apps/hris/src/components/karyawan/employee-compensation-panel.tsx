"use client";

import React, { useState, useTransition } from "react";
import { Plus, Trash2, Award, Calendar, AlertCircle, CheckCircle2 } from "lucide-react";
import { formatRupiah } from "@pspk/shared";
import { CurrencyInput } from "@pspk/ui";
import { GradeItem } from "@/server/queries/grade.queries";
import {
  upsertEmployeeSalaryComponentAction,
  deleteEmployeeSalaryComponentAction,
  updateEmployeeGradeOverrideAction,
} from "@/server/actions/grade.actions";
import { AUTO_SYSTEM_COMPONENT_CATEGORIES } from "@/lib/payroll/payslip-calculator-core";

interface MasterCompOption {
  id: string;
  code: string;
  name: string;
  type: "EARNING" | "DEDUCTION";
  category?: string;
  taxTreatment?: string;
  inBpjsBase?: boolean;
  isSystem?: boolean;
  isActive: boolean;
}

interface EmpCompItem {
  id: string;
  componentId: string;
  code: string;
  name: string;
  type?: "EARNING" | "DEDUCTION";
  valueType?: "AMOUNT" | "PERCENT";
  amount: number;
  effectiveFrom?: string;
  effectiveTo?: string | null;
  note?: string | null;
}

interface EmployeeCompensationPanelProps {
  employeeId: string;
  currentGradeOverrideId: string | null;
  positionGradeLabel: string | null;
  grades: GradeItem[];
  masterComponents: MasterCompOption[];
  employeeComponents: EmpCompItem[];
}

export function EmployeeCompensationPanel({
  employeeId,
  currentGradeOverrideId,
  positionGradeLabel,
  grades,
  masterComponents,
  employeeComponents,
}: EmployeeCompensationPanelProps) {
  const selectableComps = masterComponents.filter(
    (c) => c.isActive && !AUTO_SYSTEM_COMPONENT_CATEGORIES.has(c.category ?? "OTHER"),
  );
  const [gradeId, setGradeId] = useState<string>(currentGradeOverrideId || "");
  const [componentId, setComponentId] = useState<string>(selectableComps[0]?.id || "");
  const [valueType, setValueType] = useState<"AMOUNT" | "PERCENT">("AMOUNT");
  const [amount, setAmount] = useState<string>("");
  const today = new Date();
  const monthStart = new Date(Date.UTC(today.getFullYear(), today.getMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const monthEnd = new Date(Date.UTC(today.getFullYear(), today.getMonth() + 1, 0))
    .toISOString()
    .slice(0, 10);

  const [effectiveFrom, setEffectiveFrom] = useState<string>(monthStart);
  const [effectiveTo, setEffectiveTo] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const handleSaveGradeOverride = () => {
    setFeedback(null);
    startTransition(async () => {
      const res = await updateEmployeeGradeOverrideAction(employeeId, gradeId || null);
      if (res.ok) setFeedback({ type: "success", text: res.message });
      else setFeedback({ type: "error", text: res.error });
    });
  };

  const handleAddComponent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!componentId || !amount) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertEmployeeSalaryComponentAction({
        employeeId,
        componentId,
        valueType,
        amount: Number(amount) || 0,
        effectiveFrom,
        effectiveTo: effectiveTo || null,
        note: note || null,
      });
      if (res.ok) {
        setFeedback({ type: "success", text: res.message });
        setAmount("");
        setNote("");
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const handleDelete = (id: string) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteEmployeeSalaryComponentAction(id, employeeId);
      if (res.ok) setFeedback({ type: "success", text: res.message });
      else setFeedback({ type: "error", text: res.error });
    });
  };

  return (
    <div className="space-y-4 pt-4 border-t border-slate-200">
      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-700"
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

      {/* Penyesuaian Grade Pegawai */}
      <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs">
          <Award className="w-4 h-4 text-[#102E50] shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-[#102E50] block">Penyesuaian Grade Pegawai</span>
            <span className="text-[11px] text-slate-500">
              Grade bawaan jabatan: <strong>{positionGradeLabel || "Belum diatur"}</strong>
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={gradeId}
            onChange={(e) => setGradeId(e.target.value)}
            className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
          >
            <option value="">Ikuti Grade Jabatan</option>
            {grades
              .filter((g) => g.isActive)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.code} - {g.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={isPending}
            onClick={handleSaveGradeOverride}
            className="px-3 py-1.5 rounded-lg bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] cursor-pointer disabled:opacity-50"
          >
            Simpan
          </button>
        </div>
      </div>

      {/* Input Komponen Gaji Dinamis */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-[#102E50]">
              Kelola Komponen Tunjangan & Potongan Pegawai
            </h4>
            <p className="text-[11px] text-slate-500">
              Tambahkan tunjangan khusus, tunjangan harian, bonus, atau potongan kasbon per rentang tanggal.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEffectiveFrom(monthStart);
              setEffectiveTo(monthEnd);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer shrink-0"
          >
            <Calendar className="w-3 h-3" />
            <span>Sekali Bayar (Bulan Ini)</span>
          </button>
        </div>

        <form onSubmit={handleAddComponent} className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
          <select
            value={componentId}
            onChange={(e) => setComponentId(e.target.value)}
            className="sm:col-span-2 border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
          >
            {selectableComps.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.type === "EARNING" ? "+" : "-"})
              </option>
            ))}
          </select>
          <select
            value={valueType}
            onChange={(e) => setValueType(e.target.value as "AMOUNT" | "PERCENT")}
            className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
          >
            <option value="AMOUNT">Nominal (Rp)</option>
            <option value="PERCENT">Persen (%)</option>
          </select>
          {valueType === "PERCENT" ? (
            <input
              type="number"
              required
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Persen"
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono"
            />
          ) : (
            <CurrencyInput
              required
              value={amount}
              onValueChange={setAmount}
              placeholder="Nominal Rp"
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 font-mono"
            />
          )}
          <input
            type="date"
            required
            value={effectiveFrom}
            onChange={(e) => setEffectiveFrom(e.target.value)}
            title="Berlaku Mulai"
            className="border border-slate-200 rounded-lg px-2 py-1.5 font-mono"
          />
          <div className="flex gap-1.5">
            <input
              type="date"
              value={effectiveTo}
              onChange={(e) => setEffectiveTo(e.target.value)}
              title="Berlaku Sampai (kosongkan jika permanen)"
              className="w-full border border-slate-200 rounded-lg px-2 py-1.5 font-mono"
            />
            <button
              type="submit"
              disabled={isPending || selectableComps.length === 0}
              className="px-3 py-1.5 rounded-lg bg-[#102E50] text-white font-semibold hover:bg-[#0c233d] cursor-pointer shrink-0 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Catatan (opsional, mis. Bonus Riset Oktober)"
            className="sm:col-span-6 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px]"
          />
        </form>

        {employeeComponents.length > 0 && (
          <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
            {employeeComponents.map((ec) => (
              <div key={ec.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-semibold text-slate-800">{ec.name}</span>
                  <span className="ml-2 text-[10px] font-mono text-slate-400">
                    {ec.effectiveFrom || "-"} {ec.effectiveTo ? `s/d ${ec.effectiveTo}` : "— aktif"}
                  </span>
                  {ec.note && <p className="text-[10px] text-slate-500">{ec.note}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`font-mono font-bold ${
                      ec.type === "DEDUCTION" ? "text-rose-700" : "text-emerald-700"
                    }`}
                  >
                    {ec.valueType === "PERCENT" ? `${ec.amount}%` : formatRupiah(ec.amount)}
                  </span>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleDelete(ec.id)}
                    className="p-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                    title="Hapus komponen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
