"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Clock,
  Edit3,
  Trash2,
  Paperclip,
  ExternalLink,
  Copy,
  Lock,
  Undo2,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import type { TimesheetEntryItem } from "@/server/queries/timesheet.queries";
import {
  copyYesterdayEntriesAction,
  deleteTimesheetEntryAction,
} from "@/server/actions/timesheet.actions";
import { minutesToTimeInput } from "./entry-form";

export function formatDurationLabel(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h > 0 && m > 0) return `${h}j ${m}m`;
  if (h > 0) return `${h}j`;
  return `${m}m`;
}

interface EntryListProps {
  workDate: string;
  entries: TimesheetEntryItem[];
  onEdit: (entry: TimesheetEntryItem) => void;
  onChanged: () => void;
  showCopyYesterday?: boolean;
  readOnly?: boolean;
}

export function EntryList({
  workDate,
  entries,
  onEdit,
  onChanged,
  showCopyYesterday = true,
  readOnly = false,
}: EntryListProps) {
  const [hiddenDeletedIds, setHiddenDeletedIds] = useState<string[]>([]);
  const [undoToast, setUndoToast] = useState<{
    entryId: string;
    label: string;
  } | null>(null);
  const [copying, setCopying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDeleteIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current) {
        clearTimeout(deleteTimerRef.current);
      }
      if (pendingDeleteIdRef.current) {
        void deleteTimesheetEntryAction(pendingDeleteIdRef.current);
      }
    };
  }, []);

  const visibleEntries = entries.filter((e) => !hiddenDeletedIds.includes(e.id));
  const totalMinutes = visibleEntries.reduce((sum, e) => sum + e.durationMinutes, 0);

  const commitDeleteNow = async (entryId: string) => {
    pendingDeleteIdRef.current = null;
    const res = await deleteTimesheetEntryAction(entryId);
    if (!res.ok) {
      setHiddenDeletedIds((prev) => prev.filter((id) => id !== entryId));
      setActionError(res.error || "Gagal menghapus catatan kerja.");
      return;
    }
    onChanged();
  };

  const handleRequestDelete = (entry: TimesheetEntryItem) => {
    setActionError(null);

    // Jika ada penghapusan tertunda sebelumnya, commit segera
    if (deleteTimerRef.current && pendingDeleteIdRef.current) {
      clearTimeout(deleteTimerRef.current);
      void commitDeleteNow(pendingDeleteIdRef.current);
    }

    pendingDeleteIdRef.current = entry.id;
    setHiddenDeletedIds((prev) => [...prev, entry.id]);
    setUndoToast({
      entryId: entry.id,
      label: entry.description.slice(0, 40),
    });

    deleteTimerRef.current = setTimeout(() => {
      setUndoToast(null);
      if (pendingDeleteIdRef.current === entry.id) {
        void commitDeleteNow(entry.id);
      }
    }, 5000);
  };

  const handleUndoDelete = () => {
    if (deleteTimerRef.current) {
      clearTimeout(deleteTimerRef.current);
      deleteTimerRef.current = null;
    }
    const id = pendingDeleteIdRef.current;
    pendingDeleteIdRef.current = null;
    setUndoToast(null);
    if (id) {
      setHiddenDeletedIds((prev) => prev.filter((x) => x !== id));
    }
  };

  const handleCopyYesterday = async () => {
    setActionError(null);
    setCopying(true);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const res = await copyYesterdayEntriesAction(workDate, tz);
      if (!res.ok) {
        setActionError(res.error);
        return;
      }
      onChanged();
    } catch {
      setActionError("Gagal menyalin catatan kerja dari kemarin.");
    } finally {
      setCopying(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Summary Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2" aria-live="polite">
          <span className="text-xs font-semibold text-slate-600">Total tercatat:</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#102E50] text-white text-xs font-bold font-mono">
            <Clock className="w-3.5 h-3.5 text-[#F2AF3E]" />
            {formatDurationLabel(totalMinutes)}
          </span>
        </div>

        {!readOnly && showCopyYesterday && (
          <button
            type="button"
            disabled={copying}
            onClick={() => void handleCopyYesterday()}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 touch-manipulation"
          >
            {copying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#102E50]" />
            )}
            <span>Salin dari Kemarin</span>
          </button>
        )}
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Undo Toast 5 Detik */}
      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="p-3 rounded-xl bg-slate-900 text-white text-xs flex items-center justify-between gap-3 shadow-md"
        >
          <span className="truncate">
            Catatan dihapus: <strong className="text-[#F2AF3E]">{undoToast.label}</strong>
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-[#F2AF3E] text-[#102E50] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>Urungkan</span>
          </button>
        </div>
      )}

      {/* Empty State */}
      {visibleEntries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 text-center space-y-1.5">
          <p className="text-sm font-semibold text-slate-700">Belum ada catatan hari ini</p>
          <p className="text-xs text-slate-500">
            Mulai dengan mencatat pekerjaan pertama Anda pada formulir di atas.
          </p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {visibleEntries.map((entry) => (
            <li
              key={entry.id}
              className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-2.5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-lg bg-[#102E50]/10 text-[#102E50] text-[11px] font-bold font-mono">
                      {entry.startMinute !== null && entry.endMinute !== null
                        ? `${minutesToTimeInput(entry.startMinute)}–${minutesToTimeInput(entry.endMinute)}`
                        : "Durasi"}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-bold font-mono">
                      {formatDurationLabel(entry.durationMinutes)}
                    </span>
                    {entry.projectTag && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-[10px] font-semibold">
                        {entry.projectTag}
                      </span>
                    )}
                    {entry.isLate && (
                      <span
                        title={entry.lateReason || "Pengisian terlambat"}
                        className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold"
                      >
                        Terlambat
                      </span>
                    )}
                    {entry.isLocked && (
                      <span
                        title="Terkunci karena sudah diajukan"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-semibold"
                      >
                        <Lock className="w-3 h-3" />
                        <span>Terkunci</span>
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {entry.description}
                  </p>
                </div>

                {!readOnly && !entry.isLocked && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onEdit(entry)}
                      aria-label="Ubah catatan"
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center cursor-pointer touch-manipulation"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRequestDelete(entry)}
                      aria-label="Hapus catatan"
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center cursor-pointer touch-manipulation"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {entry.attachments.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                  {entry.attachments.map((att) => {
                    const href = att.storageKey
                      ? `/api/documents/${att.storageKey}`
                      : att.url || "#";
                    return (
                      <a
                        key={att.id}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700"
                      >
                        <Paperclip className="w-3 h-3 text-slate-500" />
                        <span className="truncate max-w-[160px]">
                          {att.fileName || att.url || "Lampiran"}
                        </span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                      </a>
                    );
                  })}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
