"use client";

import React, { useState } from "react";
import { Upload, FileText, Trash2, CheckCircle2, CloudUpload } from "lucide-react";
import { CANDIDATE_DOC_CATEGORY_LABELS } from "@/lib/talent-pool-constants";

export interface SelectedPublicFile {
  id: string;
  category: string;
  title: string;
  file: File;
}

interface FileDropzoneProps {
  enabledCategories: string[];
  requiredCategories: string[];
  maxFileSizeMb: number;
  maxFilesCount: number;
  selectedFiles: SelectedPublicFile[];
  onChange: (next: SelectedPublicFile[]) => void;
  onError: (msg: string | null) => void;
}

const ACCEPTED_EXT = ".pdf,.jpg,.jpeg,.png,.webp";
const ACCEPTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const ACCEPTED_EXT_REGEX = /\.(pdf|jpe?g|png|webp)$/i;

let fileSequence = 0;

function createSelectedFileId(category: string, fileName: string): string {
  fileSequence += 1;
  return `${category}-${fileName}-${fileSequence}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileBadge(fileName: string): string {
  const ext = fileName.split(".").pop()?.toUpperCase();
  if (!ext || ext.length > 4) return "FILE";
  return ext === "JPEG" ? "JPG" : ext;
}

export function FileDropzone({
  enabledCategories,
  requiredCategories,
  maxFileSizeMb,
  maxFilesCount,
  selectedFiles,
  onChange,
  onError,
}: FileDropzoneProps) {
  const [draggingCategory, setDraggingCategory] = useState<string | null>(null);
  const maxBytes = maxFileSizeMb * 1024 * 1024;

  const handleSelectForCategory = (category: string, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onError(null);

    const incoming = Array.from(fileList);
    if (category === "CV" && incoming.length > 1) {
      onError("Unggah 1 berkas utama untuk kategori CV / Resume.");
      return;
    }

    if (selectedFiles.length + incoming.length > maxFilesCount) {
      onError(`Maksimal ${maxFilesCount} berkas dalam satu lamaran.`);
      return;
    }

    const added: SelectedPublicFile[] = [];
    for (const file of incoming) {
      const validType =
        (file.type && ACCEPTED_MIME_TYPES.has(file.type)) ||
        ACCEPTED_EXT_REGEX.test(file.name);
      if (!validType) {
        onError(
          `Format berkas "${file.name}" belum didukung. Gunakan PDF, JPG, PNG, atau WebP.`,
        );
        return;
      }
      if (file.size <= 0) {
        onError(`Berkas "${file.name}" kosong.`);
        return;
      }
      if (file.size > maxBytes) {
        onError(
          `Ukuran berkas "${file.name}" melebihi batas maksimal ${maxFileSizeMb} MB.`,
        );
        return;
      }
      added.push({
        id: createSelectedFileId(category, file.name),
        category,
        title: (CANDIDATE_DOC_CATEGORY_LABELS as Record<string, string>)[category] || file.name,
        file,
      });
    }

    onChange([...selectedFiles, ...added]);
  };

  const handleRemove = (id: string) => {
    onError(null);
    onChange(selectedFiles.filter((f) => f.id !== id));
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5b6675] bg-[#f5f7fa] border border-[#e1e6ed] rounded-xl px-3.5 py-2.5">
        <span>Format: PDF, JPG, PNG, atau WebP (maks. {maxFileSizeMb} MB per berkas)</span>
        <span className="tabular-nums shrink-0 font-medium">
          Terlampir: <strong className="text-[#102E50]">{selectedFiles.length}</strong> /{" "}
          {maxFilesCount}
        </span>
      </div>

      <div className="space-y-3">
        {enabledCategories.map((category) => {
          const isRequired = requiredCategories.includes(category);
          const categoryFiles = selectedFiles.filter((f) => f.category === category);
          const isDragging = draggingCategory === category;
          const isFulfilled = categoryFiles.length > 0;
          const label =
            (CANDIDATE_DOC_CATEGORY_LABELS as Record<string, string>)[category] || category;
          const inputId = `upload-${category.toLowerCase()}`;

          return (
            <div
              key={category}
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDraggingCategory(category);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (draggingCategory !== category) setDraggingCategory(category);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDraggingCategory(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDraggingCategory(null);
                handleSelectForCategory(category, e.dataTransfer.files);
              }}
              className={`rounded-xl border-2 border-dashed p-4 transition-all duration-150 space-y-3 ${
                isDragging
                  ? "border-[#102E50] bg-[#f0f4f8] shadow-xs"
                  : isFulfilled
                    ? "border-emerald-300 bg-emerald-50/35"
                    : "border-[#cbd5e1] bg-[#fafbfd] hover:border-[#9fb3c8]"
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                      isFulfilled
                        ? "bg-emerald-100 text-emerald-700 border-emerald-200"
                        : isDragging
                          ? "bg-[#102E50] text-white border-[#102E50]"
                          : "bg-white text-[#102E50] border-[#e1e6ed]"
                    }`}
                  >
                    {isFulfilled ? (
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="w-4 h-4" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs sm:text-sm font-bold text-[#102E50]">
                        {label}
                      </p>
                      {isFulfilled ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                          Terlampir ({categoryFiles.length})
                        </span>
                      ) : isRequired ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#A8281C]/10 text-[#A8281C]">
                          Wajib
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-200/70 text-[#5b6675]">
                          Opsional
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#5b6675] mt-0.5">
                      {isDragging
                        ? `Lepaskan berkas di sini untuk mengunggah ${label}`
                        : "Seret berkas ke area ini atau klik tombol pilih berkas"}
                    </p>
                  </div>
                </div>

                <label
                  htmlFor={inputId}
                  className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-[#cbd5e1] bg-white text-xs font-semibold text-[#102E50] hover:bg-[#f0f4f8] hover:border-[#102E50]/40 focus-within:ring-2 focus-within:ring-[#102E50] cursor-pointer shrink-0 transition-colors shadow-2xs"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{categoryFiles.length > 0 ? "Tambah Berkas" : "Pilih Berkas"}</span>
                  <input
                    id={inputId}
                    type="file"
                    accept={ACCEPTED_EXT}
                    multiple={category !== "CV"}
                    className="sr-only"
                    onChange={(e) => {
                      handleSelectForCategory(category, e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>

              {categoryFiles.length > 0 && (
                <ul className="space-y-2 pt-1">
                  {categoryFiles.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2.5 rounded-xl border border-[#e1e6ed] bg-white px-3 py-2 text-xs shadow-2xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md bg-[#f0f4f8] text-[#102E50] text-[10px] font-bold shrink-0">
                          {getFileBadge(item.file.name)}
                        </span>
                        <FileText className="w-3.5 h-3.5 text-[#486581] shrink-0" aria-hidden="true" />
                        <span className="font-medium text-[#1b2430] truncate">
                          {item.file.name}
                        </span>
                        <span className="text-[11px] text-[#5b6675] shrink-0 tabular-nums">
                          ({formatFileSize(item.file.size)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        aria-label={`Hapus ${item.file.name}`}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center text-[#A8281C] hover:bg-rose-50 rounded-lg cursor-pointer shrink-0 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
