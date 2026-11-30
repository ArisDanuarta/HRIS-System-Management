"use client";

import React, { useRef, useState } from "react";
import {
  Camera,
  Paperclip,
  Link2,
  Trash2,
  FileText,
  Image as ImageIcon,
  ExternalLink,
  Plus,
  Loader2,
} from "lucide-react";
import { compressImageIfNeeded } from "@/lib/image-compress";
import type { TimesheetEntryAttachmentItem } from "@/server/queries/timesheet.queries";

export interface PendingAttachmentLink {
  tempId: string;
  url: string;
  label?: string;
}

export interface PendingAttachmentFile {
  tempId: string;
  file: File;
}

interface AttachmentInputProps {
  entryId?: string; // Ada jika mode edit entri tersimpan
  existingAttachments?: TimesheetEntryAttachmentItem[];
  pendingFiles: PendingAttachmentFile[];
  pendingLinks: PendingAttachmentLink[];
  maxAttachments: number;
  maxAttachmentMb: number;
  disabled?: boolean;
  onAddPendingFiles: (files: File[]) => void;
  onRemovePendingFile: (tempId: string) => void;
  onAddPendingLink: (link: PendingAttachmentLink) => void;
  onRemovePendingLink: (tempId: string) => void;
  onExistingChanged?: () => void;
}

export function AttachmentInput({
  entryId,
  existingAttachments = [],
  pendingFiles,
  pendingLinks,
  maxAttachments,
  maxAttachmentMb,
  disabled = false,
  onAddPendingFiles,
  onRemovePendingFile,
  onAddPendingLink,
  onRemovePendingLink,
  onExistingChanged,
}: AttachmentInputProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const totalCount =
    existingAttachments.length + pendingFiles.length + pendingLinks.length;
  const remainingSlots = Math.max(0, maxAttachments - totalCount);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setLocalError(null);

    const filesArray = Array.from(fileList);
    if (filesArray.length > remainingSlots) {
      setLocalError(
        `Maksimal ${maxAttachments} lampiran per catatan. Sisa slot tersedia: ${remainingSlots}.`,
      );
      return;
    }

    const processed: File[] = [];
    for (const rawFile of filesArray) {
      const compressed = await compressImageIfNeeded(rawFile, 1600, 0.82);
      if (compressed.size > maxAttachmentMb * 1024 * 1024) {
        setLocalError(`"${rawFile.name}" melebihi batas maksimal ${maxAttachmentMb} MB.`);
        return;
      }
      processed.push(compressed);
    }

    if (entryId) {
      setBusyId("uploading");
      try {
        for (const f of processed) {
          const fd = new FormData();
          fd.append("entryId", entryId);
          fd.append("file", f);
          const res = await fetch("/api/timesheet/attachments", {
            method: "POST",
            body: fd,
          });
          const json = (await res.json()) as { ok?: boolean; error?: string };
          if (!res.ok || !json.ok) {
            setLocalError(json.error || "Gagal mengunggah berkas lampiran.");
            break;
          }
        }
        onExistingChanged?.();
      } catch {
        setLocalError("Koneksi gagal saat mengunggah lampiran.");
      } finally {
        setBusyId(null);
      }
    } else {
      onAddPendingFiles(processed);
    }
  };

  const handleDeleteExisting = async (attId: string) => {
    setLocalError(null);
    setBusyId(attId);
    try {
      const res = await fetch(`/api/timesheet/attachments?id=${encodeURIComponent(attId)}`, {
        method: "DELETE",
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setLocalError(json.error || "Gagal menghapus lampiran.");
        return;
      }
      onExistingChanged?.();
    } catch {
      setLocalError("Gagal menghapus lampiran.");
    } finally {
      setBusyId(null);
    }
  };

  const handleAddLink = () => {
    setLocalError(null);
    const trimmed = linkUrl.trim();
    if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
      setLocalError("Tautan bukti harus diawali https:// atau http://.");
      return;
    }
    if (remainingSlots <= 0) {
      setLocalError(`Maksimal ${maxAttachments} lampiran per catatan.`);
      return;
    }
    onAddPendingLink({
      tempId: crypto.randomUUID(),
      url: trimmed,
      label: linkLabel.trim() || undefined,
    });
    setLinkUrl("");
    setLinkLabel("");
    setShowLinkInput(false);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700">
          Bukti Kerja / Lampiran{" "}
          <span className="font-normal text-slate-400">
            (Opsional • {totalCount}/{maxAttachments})
          </span>
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled || remainingSlots <= 0 || busyId === "uploading"}
            onClick={() => cameraInputRef.current?.click()}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 touch-manipulation"
          >
            <Camera className="w-4 h-4 text-[#102E50]" />
            <span>Foto</span>
          </button>

          <button
            type="button"
            disabled={disabled || remainingSlots <= 0 || busyId === "uploading"}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 touch-manipulation"
          >
            {busyId === "uploading" ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#102E50]" />
            ) : (
              <Paperclip className="w-4 h-4 text-[#102E50]" />
            )}
            <span>Berkas</span>
          </button>

          {!entryId && (
            <button
              type="button"
              disabled={disabled || remainingSlots <= 0}
              onClick={() => setShowLinkInput((v) => !v)}
              className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 touch-manipulation"
            >
              <Link2 className="w-4 h-4 text-[#102E50]" />
              <span>Tautan</span>
            </button>
          )}
        </div>
      </div>

      {/* Hidden inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,.pdf,.xlsx,.docx,.csv"
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />

      {localError && (
        <p role="alert" className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
          {localError}
        </p>
      )}

      {/* Input tautan opsional */}
      {showLinkInput && !entryId && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="url"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder="https://docs.google.com/..."
              className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]"
            />
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Nama dokumen (opsional)"
              className="w-full px-3 py-2.5 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowLinkInput(false)}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-200/60 rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleAddLink}
              className="min-h-[36px] px-3 py-1.5 text-xs font-semibold bg-[#102E50] text-white rounded-lg inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Tautan</span>
            </button>
          </div>
        </div>
      )}

      {/* Daftar lampiran */}
      {(existingAttachments.length > 0 || pendingFiles.length > 0 || pendingLinks.length > 0) && (
        <ul className="flex flex-wrap gap-2">
          {existingAttachments.map((att) => (
            <li
              key={att.id}
              className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-800 max-w-full"
            >
              {att.type === "IMAGE" ? (
                <ImageIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ) : att.type === "LINK" ? (
                <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-[#102E50] shrink-0" />
              )}
              {att.storageKey ? (
                <a
                  href={`/api/documents/${att.storageKey}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="truncate max-w-[160px] font-medium hover:underline inline-flex items-center gap-1"
                >
                  <span className="truncate">{att.fileName || "Berkas"}</span>
                  <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                </a>
              ) : (
                <a
                  href={att.url || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="truncate max-w-[160px] font-medium hover:underline inline-flex items-center gap-1"
                >
                  <span className="truncate">{att.fileName || att.url}</span>
                  <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                </a>
              )}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Hapus lampiran ${att.fileName || ""}`}
                  disabled={busyId === att.id}
                  onClick={() => void handleDeleteExisting(att.id)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  {busyId === att.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </li>
          ))}

          {pendingFiles.map((pf) => (
            <li
              key={pf.tempId}
              className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950"
            >
              <Paperclip className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span className="truncate max-w-[160px] font-medium">{pf.file.name}</span>
              <button
                type="button"
                aria-label={`Hapus file ${pf.file.name}`}
                onClick={() => onRemovePendingFile(pf.tempId)}
                className="p-1.5 rounded-lg text-amber-700 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}

          {pendingLinks.map((pl) => (
            <li
              key={pl.tempId}
              className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-950"
            >
              <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span className="truncate max-w-[160px] font-medium">{pl.label || pl.url}</span>
              <button
                type="button"
                aria-label={`Hapus tautan ${pl.label || pl.url}`}
                onClick={() => onRemovePendingLink(pl.tempId)}
                className="p-1.5 rounded-lg text-blue-700 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
