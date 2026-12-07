"use client";

import React, { useState, useTransition } from "react";
import { Plus, Edit2, Trash2, Award, AlertCircle, CheckCircle2, Sliders, X } from "lucide-react";
import { formatRupiah } from "@pspk/shared";
import { GradeItem } from "@/server/queries/grade.queries";
import {
  createOrUpdateGradeAction,
  deleteGradeAction,
  upsertGradeAllowanceDefaultsAction,
} from "@/server/actions/grade.actions";

interface GradeComponentOption {
  id: string;
  code: string;
  name: string;
  type: string;
  calcType: string;
  isSystem?: boolean;
  isActive?: boolean;
}

interface GradeManagementProps {
  grades: GradeItem[];
  salaryComponents?: GradeComponentOption[];
}

export function GradeManagement({ grades, salaryComponents = [] }: GradeManagementProps) {
  const [editing, setEditing] = useState<GradeItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [level, setLevel] = useState("1");
  const [salaryMin, setSalaryMin] = useState("");
  const [salaryMid, setSalaryMid] = useState("");
  const [salaryMax, setSalaryMax] = useState("");
  const [description, setDescription] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const [defaultsGrade, setDefaultsGrade] = useState<GradeItem | null>(null);
  const [defaultRows, setDefaultRows] = useState<
    Array<{ salaryComponentId: string; valueType: "AMOUNT" | "PERCENT"; defaultAmount: string }>
  >([]);

  const assignableForGrade = salaryComponents.filter((c) => c.isActive !== false && !c.isSystem);

  const openDefaultsModal = (g: GradeItem) => {
    setDefaultsGrade(g);
    setDefaultRows(
      g.allowanceDefaults.map((ad) => ({
        salaryComponentId: ad.salaryComponentId,
        valueType: ad.valueType,
        defaultAmount: String(ad.defaultAmount),
      })),
    );
    setFeedback(null);
  };

  const handleSaveDefaults = () => {
    if (!defaultsGrade) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertGradeAllowanceDefaultsAction({
        gradeId: defaultsGrade.id,
        items: defaultRows
          .filter((r) => r.salaryComponentId)
          .map((r) => ({
            salaryComponentId: r.salaryComponentId,
            valueType: r.valueType,
            defaultAmount: Math.max(0, Number(r.defaultAmount) || 0),
          })),
      });
      if (res.ok) {
        setFeedback({ type: "success", text: res.message });
        setDefaultsGrade(null);
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const openCreate = () => {
    setEditing(null);
    setCode("");
    setName("");
    setLevel(String(grades.length + 1));
    setSalaryMin("");
    setSalaryMid("");
    setSalaryMax("");
    setDescription("");
    setIsActive(true);
    setFeedback(null);
    setIsModalOpen(true);
  };

  const openEdit = (g: GradeItem) => {
    setEditing(g);
    setCode(g.code);
    setName(g.name);
    setLevel(String(g.level));
    setSalaryMin(g.salaryMin !== null ? String(g.salaryMin) : "");
    setSalaryMid(g.salaryMid !== null ? String(g.salaryMid) : "");
    setSalaryMax(g.salaryMax !== null ? String(g.salaryMax) : "");
    setDescription(g.description || "");
    setIsActive(g.isActive);
    setFeedback(null);
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await createOrUpdateGradeAction({
        id: editing?.id,
        code,
        name,
        level: Number(level) || 0,
        salaryMin: salaryMin ? Number(salaryMin) : null,
        salaryMid: salaryMid ? Number(salaryMid) : null,
        salaryMax: salaryMax ? Number(salaryMax) : null,
        description: description || null,
        isActive,
      });

      if (res.ok) {
        setFeedback({ type: "success", text: res.message });
        setIsModalOpen(false);
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const handleDelete = (g: GradeItem) => {
    setFeedback(null);
    startTransition(async () => {
      const res = await deleteGradeAction(g.id);
      if (res.ok) {
        setFeedback({ type: "success", text: res.message });
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#102E50] text-[#F2AF3E] flex items-center justify-center shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#102E50] font-serif">
              Master Grade & Skala Upah
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Golongan jabatan yang terhubung ke Master Jabatan (dapat di-override per pegawai) dan tampil pada slip gaji.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4 text-[#F2AF3E]" />
          <span>Tambah Grade</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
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

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {grades.length === 0 ? (
          <div className="py-12 px-6 text-center text-xs text-slate-500">
            Belum ada data grade terdaftar. Tambahkan grade melalui tombol <strong>Tambah Grade</strong> di atas.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                <tr>
                  <th className="py-3 px-4">Level</th>
                  <th className="py-3 px-4">Kode</th>
                  <th className="py-3 px-4">Nama Grade</th>
                  <th className="py-3 px-4 text-right">Rentang Gaji (Min – Max)</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grades.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-slate-500">{g.level}</td>
                    <td className="py-3 px-4 font-mono font-bold text-[#102E50]">{g.code}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{g.name}</div>
                      {g.description && (
                        <div className="text-[11px] text-slate-400">{g.description}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-slate-700">
                      {g.salaryMin !== null || g.salaryMax !== null
                        ? `${g.salaryMin !== null ? formatRupiah(g.salaryMin) : "-"} – ${
                            g.salaryMax !== null ? formatRupiah(g.salaryMax) : "-"
                          }`
                        : "-"}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          g.isActive
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-slate-100 text-slate-500 border border-slate-200"
                        }`}
                      >
                        {g.isActive ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                        <button
                          type="button"
                          onClick={() => openDefaultsModal(g)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50/60 text-[#102E50] hover:bg-blue-100/70 cursor-pointer"
                        >
                          <Sliders className="w-3 h-3" />
                          <span>Default Tunjangan ({g.allowanceDefaults?.length ?? 0})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(g)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Ubah</span>
                        </button>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleDelete(g)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Hapus</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <h3 className="font-bold text-slate-900 text-base">
                {editing ? "Ubah Grade" : "Tambah Grade Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Kode *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editing)}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="G1"
                    className="w-full font-mono border border-slate-200 rounded-lg px-3 py-2 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Level</label>
                  <input
                    type="number"
                    value={level}
                    onChange={(e) => setLevel(e.target.value)}
                    className="w-full font-mono border border-slate-200 rounded-lg px-3 py-2"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-1.5 cursor-pointer font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="w-4 h-4 rounded"
                    />
                    <span>Aktif</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Nama Grade *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Peneliti Muda"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Gaji Min</label>
                  <input
                    type="number"
                    value={salaryMin}
                    onChange={(e) => setSalaryMin(e.target.value)}
                    placeholder="Opsional"
                    className="w-full font-mono border border-slate-200 rounded-lg px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Gaji Tengah</label>
                  <input
                    type="number"
                    value={salaryMid}
                    onChange={(e) => setSalaryMid(e.target.value)}
                    placeholder="Opsional"
                    className="w-full font-mono border border-slate-200 rounded-lg px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Gaji Maks</label>
                  <input
                    type="number"
                    value={salaryMax}
                    onChange={(e) => setSalaryMax(e.target.value)}
                    placeholder="Opsional"
                    className="w-full font-mono border border-slate-200 rounded-lg px-2.5 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Keterangan</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Opsional"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-4 py-2 rounded-lg bg-[#102E50] text-white font-semibold hover:bg-[#0c233d] disabled:opacity-50"
                >
                  {isPending ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
