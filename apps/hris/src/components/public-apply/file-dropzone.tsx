"use client";

import React from "react";
import { Upload, FileText, Trash2 } from "lucide-react";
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

const ACCEPTED_EXT = ".pdf,.doc,.docx,.jpg,.jpeg,.png";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
  const maxBytes = maxFileSizeMb * 1024 * 1024;

  const handleSelectForCategory = (category: string, fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onError(null);

    const incoming = Array.from(fileList);
    if (selectedFiles.length + incoming.length > maxFilesCount) {
      onError(`Maksimal ${maxFilesCount} berkas dalam satu lamaran.`);
      return;
    }

    const added: SelectedPublicFile[] = [];
    for (const file of incoming) {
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
        id: `${category}-${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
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
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>Format: PDF, DOC, DOCX, JPG, PNG (maks {maxFileSizeMb} MB per berkas)</span>
        <span>
          Terlampir: <strong className="text-[#102E50]">{selectedFiles.length}</strong> /{" "}
          {maxFilesCount}
        </span>
      </div>

      <div className="space-y-2.5">
        {enabledCategories.map((category) => {
          const isRequired = requiredCategories.includes(category);
          const categoryFiles = selectedFiles.filter((f) => f.category === category);
          const label =
            (CANDIDATE_DOC_CATEGORY_LABELS as Record<string, string>)[category] || category;

          return (
            <div
              key={category}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#102E50]">
                    {label} {isRequired ? <span className="text-[#A8281C]">*</span> : "(Opsional)"}
                  </p>
                </div>

                <label className="min-h-[44px] sm:min-h-[36px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#102E50] hover:bg-slate-100 cursor-pointer shrink-0">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{categoryFiles.length > 0 ? "Tambah Berkas" : `Pilih ${label}`}</span>
                  <input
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
                <ul className="space-y-1.5 pt-1">
                  {categoryFiles.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-[#102E50] shrink-0" />
                        <span className="font-medium text-slate-800 truncate">
                          {item.file.name}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          ({formatFileSize(item.file.size)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        aria-label={`Hapus ${item.file.name}`}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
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
