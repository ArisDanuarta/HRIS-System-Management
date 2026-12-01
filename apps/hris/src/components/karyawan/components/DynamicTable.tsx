"use client";

import React from "react";
import { Plus, Trash2, Layers } from "lucide-react";

export interface DynamicColumn {
  key: string;
  label: string;
  width?: string;
  minWidth?: string;
  className?: string;
}

interface DynamicTableProps<T> {
  title: string;
  description?: string;
  columns?: DynamicColumn[];
  items: T[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  renderDesktopRow?: (item: T, index: number) => React.ReactNode;
  renderMobileCard?: (item: T, index: number, onRemove: () => void) => React.ReactNode;
  /** Mode kartu tersusun vertikal (Opsi A) untuk semua ukuran layar. */
  renderItemCard?: (item: T, index: number, onRemove: () => void) => React.ReactNode;
  /** Judul ringkas pada header setiap kartu ketika renderItemCard aktif. */
  getItemTitle?: (item: T, index: number) => string;
  addButtonLabel?: string;
  emptyMessage?: string;
  maxRows?: number;
  disabled?: boolean;
  className?: string;
  tableMinWidth?: string;
}

export function DynamicTable<T>({
  title,
  description,
  columns = [],
  items,
  onAdd,
  onRemove,
  renderDesktopRow,
  renderMobileCard,
  renderItemCard,
  getItemTitle,
  addButtonLabel = "Tambah Baris",
  emptyMessage = "Belum ada data ditambahkan.",
  maxRows,
  disabled = false,
  className = "",
  tableMinWidth = "min-w-[760px]",
}: DynamicTableProps<T>) {
  const canAdd = !disabled && (!maxRows || items.length < maxRows);
  const cleanAddLabel = addButtonLabel.replace(/^\+\s*/, "");

  return (
    <div className={`w-full min-w-0 max-w-full border border-slate-200/90 rounded-xl overflow-hidden bg-white ${className}`}>
      {/* Header bar */}
      <div className="p-3.5 sm:p-4 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-xs font-bold text-slate-800 tracking-tight uppercase">
              {title}
            </h4>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600 whitespace-nowrap">
              {items.length} Data
            </span>
          </div>
          {description && (
            <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
              {description}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={onAdd}
          disabled={!canAdd}
          className={`shrink-0 inline-flex items-center justify-center gap-1.5 min-h-9 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-xs transition-colors ${
            canAdd
              ? "bg-[#102E50] text-white hover:bg-[#102E50]/90 active:scale-[0.98] cursor-pointer"
              : "bg-slate-200 text-slate-400 cursor-not-allowed"
          }`}
        >
          <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{cleanAddLabel}</span>
        </button>
      </div>

      {/* Content */}
      {items.length === 0 ? (
        <div className="p-6 sm:p-8 text-center flex flex-col items-center justify-center gap-2 bg-slate-50/20">
          <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
            <Layers className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="text-xs font-medium text-slate-500">{emptyMessage}</p>
          {canAdd && (
            <button
              type="button"
              onClick={onAdd}
              className="text-xs font-bold text-[#102E50] hover:underline mt-0.5"
            >
              + {cleanAddLabel} Sekarang
            </button>
          )}
        </div>
      ) : renderItemCard ? (
        /* Stacked Editable Cards View (Semua ukuran layar) */
        <div className="p-3.5 sm:p-4 flex flex-col gap-3.5 w-full min-w-0 bg-slate-50/30">
          {items.map((item, index) => {
            const itemTitle = getItemTitle?.(item, index) || `Data #${index + 1}`;
            return (
              <div
                key={index}
                className="w-full min-w-0 p-3.5 sm:p-4 rounded-xl border border-slate-200/90 bg-white shadow-2xs flex flex-col gap-3 transition-colors hover:border-slate-300/90"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-5 h-5 rounded-md bg-[#102E50]/10 text-[#102E50] text-[11px] font-bold flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {itemTitle}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(index)}
                    disabled={disabled}
                    aria-label={`Hapus ${itemTitle}`}
                    className="min-h-8 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                </div>
                {renderItemCard(item, index, () => onRemove(index))}
              </div>
            );
          })}
        </div>
      ) : (
        <>
          {/* Desktop Table View (md and up) */}
          <div className="hidden md:block overflow-x-auto w-full min-w-0">
            <table className={`w-full ${tableMinWidth} text-left text-xs border-collapse`}>
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      style={{
                        width: col.width?.includes("%") || col.width?.includes("px") ? col.width : undefined,
                        minWidth: col.minWidth,
                      }}
                      className={`py-2.5 px-3 ${col.width && !col.width.includes("%") ? col.width : ""} ${
                        col.className || ""
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                  <th className="py-2.5 px-3 w-14 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item, index) => (
                  <tr
                    key={index}
                    className="hover:bg-slate-50/60 transition-colors group align-top"
                  >
                    <td className="py-3 px-3 text-center font-bold text-slate-400 text-xs">
                      {index + 1}
                    </td>
                    {renderDesktopRow?.(item, index)}
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => onRemove(index)}
                        disabled={disabled}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                        title="Hapus Baris"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card Stacking View (< md) */}
          <div className="md:hidden p-3 flex flex-col gap-3 w-full min-w-0">
            {items.map((item, index) => (
              <div
                key={index}
                className="w-full min-w-0 p-3.5 rounded-xl border border-slate-200/90 bg-slate-50/50 shadow-2xs flex flex-col gap-2.5 relative"
              >
                <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#102E50]" />
                    <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                      Data #{index + 1}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(index)}
                    disabled={disabled}
                    className="min-h-[36px] px-2.5 text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
                {renderMobileCard?.(item, index, () => onRemove(index))}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
