"use client";

import React from "react";
import {
  User,
  GraduationCap,
  Briefcase,
  FileText,
  Receipt,
  FolderArchive,
  KeyRound,
} from "lucide-react";
import { useEmployeeForm } from "../employee-form.context";
import { EditCategoryKey } from "../types";

interface CategoryItem {
  key: EditCategoryKey;
  label: string;
  icon: React.ElementType;
}

const CATEGORIES: CategoryItem[] = [
  { key: "identitas", label: "Identitas & Kontak", icon: User },
  { key: "riwayat", label: "Keluarga & Riwayat", icon: GraduationCap },
  { key: "penempatan", label: "Penempatan & Kontrak", icon: Briefcase },
  { key: "kompensasi", label: "Kompensasi & Tunjangan", icon: Receipt },
  { key: "pajak_bank", label: "Pajak, BPJS & Bank", icon: FileText },
  { key: "berkas", label: "Dokumen Pegawai", icon: FolderArchive },
  { key: "akun", label: "Akun Pengguna Sistem", icon: KeyRound },
];

export function EditCategorySidebar() {
  const { activeCategory, setActiveCategory, dirtyCategories } = useEmployeeForm();

  return (
    <div className="w-full bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden flex flex-col">
      {/* Brand Accent Top Strip */}
      <div className="h-1.5 bg-gradient-to-r from-[#102E50] via-[#102E50]/90 to-[#F2AF3E]" />

      {/* Mobile Horizontal Scroll Pills (< 768px) */}
      <div className="md:hidden w-full overflow-x-auto scrollbar-none p-2 [overscroll-behavior-x:contain]">
        <div className="flex items-center gap-1.5 w-max">
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const isActive = activeCategory === cat.key;
            const isDirty = dirtyCategories.has(cat.key);

            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActiveCategory(cat.key)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? "bg-[#102E50] text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${isActive ? "text-[#F2AF3E]" : "text-slate-400"}`}
                />
                <span>{cat.label}</span>
                {isDirty && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isActive ? "bg-[#F2AF3E]" : "bg-amber-500 animate-pulse"
                    }`}
                    title="Ada perubahan belum disimpan"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tablet & Desktop Top Horizontal Tab Bar (>= 768px) */}
      <nav
        aria-label="Kategori Data Pegawai"
        className="hidden md:grid md:grid-cols-4 xl:grid-cols-7 p-2.5 gap-2 bg-slate-50/60"
      >
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const isActive = activeCategory === cat.key;
          const isDirty = dirtyCategories.has(cat.key);

          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => setActiveCategory(cat.key)}
              className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                isActive
                  ? "bg-[#102E50] text-white border-[#102E50] shadow-xs ring-2 ring-[#102E50]/10"
                  : "bg-white border-slate-200/80 text-slate-600 hover:border-slate-300 hover:text-slate-900 hover:bg-slate-50"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? "text-[#F2AF3E]" : "text-slate-400"}`}
                />
                <span className="text-xs font-semibold leading-snug truncate">{cat.label}</span>
              </div>

              {isDirty && (
                <span
                  className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                    isActive
                      ? "bg-amber-400/20 text-amber-200 border border-amber-300/30"
                      : "bg-amber-100 text-amber-800 border border-amber-200"
                  }`}
                >
                  Diubah
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
