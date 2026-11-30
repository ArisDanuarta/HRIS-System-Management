"use client";

import React, { useState, useId } from "react";
import {
  Clock,
  Save,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  X,
} from "lucide-react";
import {
  createTimesheetEntryAction,
  updateTimesheetEntryAction,
} from "@/server/actions/timesheet.actions";
import type { TimesheetEntryItem } from "@/server/queries/timesheet.queries";
import {
  AttachmentInput,
  type PendingAttachmentFile,
  type PendingAttachmentLink,
} from "./attachment-input";
import { WorkTimer, type TimerApplyPayload } from "./work-timer";
import type { OfflineTimesheetQueueItem } from "@/lib/timesheet-offline-db";

export function minutesToTimeInput(mins: number | null | undefined): string {
  if (mins === null || mins === undefined) return "";
  const clamped = Math.max(0, Math.min(1440, mins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function timeInputToMinutes(val: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(val.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

function getLocalTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function diffIsoDays(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split("-").map(Number);
  const [ty, tm, td] = toIso.split("-").map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000,
  );
}

interface EntryFormProps {
  defaultWorkDate: string;
  backdateDays: number;
  maxAttachments: number;
  maxAttachmentMb: number;
  existingSameDayEntries?: TimesheetEntryItem[];
  editingEntry?: TimesheetEntryItem | null;
  isOnline?: boolean;
  projectTagSuggestions?: string[];
  onQueueOffline?: (item: OfflineTimesheetQueueItem) => Promise<void>;
  onOptimisticAdd?: (draft: {
    workDate: string;
    startMinute: number | null;
    endMinute: number | null;
    durationMinutes: number;
    description: string;
    projectTag: string | null;
    isLate: boolean;
  }) => void;
  onSaved: () => void;
  onCancelEdit?: () => void;
}

export function EntryForm({
  defaultWorkDate,
  backdateDays,
  maxAttachments,
  maxAttachmentMb,
  existingSameDayEntries = [],
  editingEntry = null,
  isOnline = true,
  projectTagSuggestions = [],
  onQueueOffline,
  onOptimisticAdd,
  onSaved,
  onCancelEdit,
}: EntryFormProps) {
  const formId = useId();
  const isEditing = Boolean(editingEntry);

  const [workDate, setWorkDate] = useState<string>(editingEntry?.workDate || defaultWorkDate);
  const [mode, setMode] = useState<"RANGE" | "DURATION">(
    editingEntry
      ? editingEntry.startMinute !== null && editingEntry.endMinute !== null
        ? "RANGE"
        : "DURATION"
      : "RANGE",
  );
  const [startTime, setStartTime] = useState<string>(
    editingEntry ? minutesToTimeInput(editingEntry.startMinute) : "09:00",
  );
  const [endTime, setEndTime] = useState<string>(
    editingEntry ? minutesToTimeInput(editingEntry.endMinute) : "12:00",
  );
  const [durationHours, setDurationHours] = useState<string>(
    editingEntry ? String(Math.floor(editingEntry.durationMinutes / 60)) : "2",
  );
  const [durationMins, setDurationMins] = useState<string>(
    editingEntry ? String(editingEntry.durationMinutes % 60) : "0",
  );
  const [projectTag, setProjectTag] = useState<string>(editingEntry?.projectTag || "");
  const [description, setDescription] = useState<string>(editingEntry?.description || "");
  const [lateReason, setLateReason] = useState<string>(editingEntry?.lateReason || "");
  const [pendingFiles, setPendingFiles] = useState<PendingAttachmentFile[]>([]);
  const [pendingLinks, setPendingLinks] = useState<PendingAttachmentLink[]>([]);

  // Field-level touched/inline errors (hanya muncul setelah interaksi sesuai modern-web-guidance)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const localToday = getLocalTodayIso();
  const daysAgo = diffIsoDays(workDate, localToday);
  const isFutureDate = daysAgo < 0;
  const requiresLateReason = daysAgo > backdateDays;

  const computeTimeSummary = () => {
    if (mode === "RANGE") {
      const start = timeInputToMinutes(startTime);
      const end = timeInputToMinutes(endTime);
      return {
        startMinute: start,
        endMinute: end,
        durationMinutes: start !== null && end !== null && end > start ? end - start : 0,
      };
    }
    const h = Math.max(0, Number.parseInt(durationHours || "0", 10) || 0);
    const m = Math.max(0, Number.parseInt(durationMins || "0", 10) || 0);
    return {
      startMinute: null,
      endMinute: null,
      durationMinutes: h * 60 + m,
    };
  };

  const validateFields = (): boolean => {
    const errors: Record<string, string> = {};
    const { startMinute, endMinute, durationMinutes } = computeTimeSummary();

    if (isFutureDate) {
      errors.workDate = "Tanggal kerja tidak boleh melebihi hari ini.";
    }

    if (mode === "RANGE") {
      if (startMinute === null || endMinute === null) {
        errors.time = "Isi jam mulai dan jam selesai dengan format JJ:MM.";
      } else if (endMinute <= startMinute) {
        errors.time =
          "Jam selesai harus lebih besar dari jam mulai (pisahkan menjadi dua catatan jika melewati tengah malam).";
      } else {
        const overlapping = existingSameDayEntries.some(
          (e) =>
            e.id !== editingEntry?.id &&
            e.workDate === workDate &&
            e.startMinute !== null &&
            e.endMinute !== null &&
            startMinute < e.endMinute &&
            endMinute > e.startMinute,
        );
        if (overlapping) {
          errors.time = "Rentang jam bertabrakan dengan catatan lain pada tanggal yang sama.";
        }
      }
    } else if (durationMinutes <= 0 || durationMinutes > 1440) {
      errors.time = "Durasi kerja harus antara 1 menit hingga 24 jam (1440 menit).";
    }

    const otherMinutes = existingSameDayEntries
      .filter((e) => e.id !== editingEntry?.id && e.workDate === workDate)
      .reduce((acc, cur) => acc + cur.durationMinutes, 0);
    if (durationMinutes > 0 && otherMinutes + durationMinutes > 1440) {
      errors.time = `Total jam pada tanggal ini melebihi 24 jam (sisa ${Math.max(0, 1440 - otherMinutes)} menit).`;
    }

    if (description.trim().length < 5) {
      errors.description = "Deskripsi pekerjaan minimal 5 karakter.";
    }

    if (requiresLateReason && lateReason.trim().length < 5) {
      errors.lateReason = `Pengisian mundur lebih dari ${backdateDays} hari wajib alasan minimal 5 karakter.`;
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const resetCreateFormFields = () => {
    setDescription("");
    setProjectTag("");
    setLateReason("");
    setPendingFiles([]);
    setPendingLinks([]);
    setFieldErrors({});
  };

  const handleApplyTimer = (payload: TimerApplyPayload) => {
    setWorkDate(payload.workDate);
    setMode(payload.mode);
    if (payload.mode === "RANGE" && payload.startMinute !== null && payload.endMinute !== null) {
      setStartTime(minutesToTimeInput(payload.startMinute));
      setEndTime(minutesToTimeInput(payload.endMinute));
    } else {
      setDurationHours(String(Math.floor(payload.durationMinutes / 60)));
      setDurationMins(String(payload.durationMinutes % 60));
    }
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.time;
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    if (!validateFields()) return;

    const { startMinute, endMinute, durationMinutes } = computeTimeSummary();
    const clientTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const generatedClientId = isEditing ? undefined : crypto.randomUUID();
    const payload = {
      workDate,
      mode,
      startMinute,
      endMinute,
      durationMinutes,
      description: description.trim(),
      projectTag: projectTag.trim() || null,
      lateReason: requiresLateReason ? lateReason.trim() : null,
      clientId: generatedClientId,
      clientTimeZone,
      links: !isEditing && pendingLinks.length > 0
        ? pendingLinks.map((l) => ({ url: l.url, label: l.label }))
        : undefined,
    };

    const queueItemOffline = async () => {
      if (!onQueueOffline || !generatedClientId) return false;
      await onQueueOffline({
        clientId: generatedClientId,
        workDate: payload.workDate,
        mode: payload.mode,
        startMinute: payload.startMinute,
        endMinute: payload.endMinute,
        durationMinutes: payload.durationMinutes,
        description: payload.description,
        projectTag: payload.projectTag,
        lateReason: payload.lateReason,
        clientTimeZone: payload.clientTimeZone || "Asia/Jakarta",
        links: payload.links,
        attachments: pendingFiles.map((pf) => ({
          tempId: pf.tempId,
          fileName: pf.file.name,
          mimeType: pf.file.type || "application/octet-stream",
          sizeBytes: pf.file.size,
          blob: pf.file,
        })),
        syncStatus: "QUEUED",
        errorMessage: null,
        retryCount: 0,
        createdAt: new Date().toISOString(),
      });
      resetCreateFormFields();
      setSubmitSuccess(
        "Koneksi terputus. Catatan kerja disimpan di perangkat dan akan dikirim otomatis saat terhubung kembali.",
      );
      return true;
    };

    // Jika perangkat sedang luring (offline), simpan langsung ke antrean IndexedDB
    if (!isEditing && !isOnline && onQueueOffline) {
      setIsSubmitting(true);
      try {
        await queueItemOffline();
      } catch (err) {
        setSubmitError(
          err instanceof Error ? err.message : "Gagal menyimpan catatan ke antrean perangkat.",
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!isEditing && onOptimisticAdd && workDate === defaultWorkDate) {
      onOptimisticAdd({
        workDate,
        startMinute,
        endMinute,
        durationMinutes,
        description: payload.description,
        projectTag: payload.projectTag,
        isLate: requiresLateReason,
      });
    }

    setIsSubmitting(true);
    try {
      const res = isEditing && editingEntry
        ? await updateTimesheetEntryAction(editingEntry.id, payload)
        : await createTimesheetEntryAction(payload);

      if (!res.ok) {
        setSubmitError(res.error || "Gagal menyimpan catatan jam kerja.");
        return;
      }

      // Unggah lampiran file jika ada (khusus create mode; edit mode langsung upload via AttachmentInput)
      if (!isEditing && res.data?.id && pendingFiles.length > 0) {
        for (const pf of pendingFiles) {
          const fd = new FormData();
          fd.append("entryId", res.data.id);
          fd.append("file", pf.file);
          const upRes = await fetch("/api/timesheet/attachments", { method: "POST", body: fd });
          if (!upRes.ok) {
            const errJson = (await upRes.json().catch(() => ({}))) as { error?: string };
            setSubmitError(
              errJson.error ||
                "Catatan kerja tersimpan, namun sebagian berkas lampiran gagal diunggah.",
            );
          }
        }
      }

      if (!isEditing) {
        resetCreateFormFields();
      }

      setSubmitSuccess(isEditing ? "Catatan kerja diperbarui." : "Catatan kerja tersimpan.");
      onSaved();
    } catch (err) {
      // Apabila gagal karena jaringan putus mendadak saat mengirim, alihkan ke antrean luring
      const isNetworkOffline = typeof navigator !== "undefined" && !navigator.onLine;
      if (!isEditing && isNetworkOffline && (await queueItemOffline())) {
        return;
      }
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Catatan kerja gagal disimpan. Coba lagi atau simpan sementara di perangkat.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#102E50] text-[#F2AF3E] flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {isEditing ? "Ubah Catatan Kerja" : "Catat Jam Kerja"}
            </h2>
            <p className="text-[11px] text-slate-500">
              {isEditing
                ? "Perbarui rincian jam kerja atau unggah lampiran bukti."
                : "Input cepat aktivitas kerja harian Anda."}
            </p>
          </div>
        </div>

        {isEditing && onCancelEdit && (
          <button
            type="button"
            onClick={onCancelEdit}
            aria-label="Batal ubah"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {!isEditing && <WorkTimer onApplyToForm={handleApplyTimer} />}

      {submitError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{submitError}</span>
        </div>
      )}

      {submitSuccess && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{submitSuccess}</span>
        </div>
      )}

      {/* Baris 1: Tanggal & Mode Input */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label
            htmlFor={`${formId}-date`}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Tanggal Kerja <span className="text-rose-500">*</span>
          </label>
          <input
            id={`${formId}-date`}
            type="date"
            max={localToday}
            value={workDate}
            onChange={(e) => setWorkDate(e.target.value)}
            onBlur={() => validateFields()}
            aria-invalid={fieldErrors.workDate ? "true" : "false"}
            aria-describedby={fieldErrors.workDate ? `${formId}-date-err` : undefined}
            className="w-full min-h-[44px] px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]"
          />
          {fieldErrors.workDate && (
            <p id={`${formId}-date-err`} className="text-[11px] font-medium text-rose-600 mt-1">
              {fieldErrors.workDate}
            </p>
          )}
        </div>

        <div>
          <span className="block text-xs font-semibold text-slate-700 mb-1">Mode Input Waktu</span>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl min-h-[44px]">
            <button
              type="button"
              onClick={() => setMode("RANGE")}
              className={`rounded-lg text-xs font-semibold transition-colors cursor-pointer touch-manipulation ${
                mode === "RANGE"
                  ? "bg-[#102E50] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Mulai – Selesai
            </button>
            <button
              type="button"
              onClick={() => setMode("DURATION")}
              className={`rounded-lg text-xs font-semibold transition-colors cursor-pointer touch-manipulation ${
                mode === "DURATION"
                  ? "bg-[#102E50] text-white shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Durasi Saja
            </button>
          </div>
        </div>
      </div>

      {/* Baris 2: Waktu / Durasi & Tag Proyek */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          {mode === "RANGE" ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor={`${formId}-start`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Jam Mulai <span className="text-rose-500">*</span>
                </label>
                <input
                  id={`${formId}-start`}
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  onBlur={() => validateFields()}
                  aria-invalid={fieldErrors.time ? "true" : "false"}
                  className="w-full min-h-[44px] px-3 py-2 text-xs font-mono font-semibold rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]"
                />
              </div>
              <div>
                <label
                  htmlFor={`${formId}-end`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Jam Selesai <span className="text-rose-500">*</span>
                </label>
                <input
                  id={`${formId}-end`}
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  onBlur={() => validateFields()}
                  aria-invalid={fieldErrors.time ? "true" : "false"}
                  className="w-full min-h-[44px] px-3 py-2 text-xs font-mono font-semibold rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor={`${formId}-dur-h`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Jam <span className="text-rose-500">*</span>
                </label>
                <input
                  id={`${formId}-dur-h`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={24}
                  value={durationHours}
                  onChange={(e) => setDurationHours(e.target.value)}
                  onBlur={() => validateFields()}
                  className="w-full min-h-[44px] px-3 py-2 text-xs font-mono font-semibold rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]"
                />
              </div>
              <div>
                <label
                  htmlFor={`${formId}-dur-m`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Menit
                </label>
                <input
                  id={`${formId}-dur-m`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={59}
                  step={5}
                  value={durationMins}
                  onChange={(e) => setDurationMins(e.target.value)}
                  onBlur={() => validateFields()}
                  className="w-full min-h-[44px] px-3 py-2 text-xs font-mono font-semibold rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]"
                />
              </div>
            </div>
          )}
          {fieldErrors.time && (
            <p className="text-[11px] font-medium text-rose-600 mt-1">{fieldErrors.time}</p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${formId}-tag`}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Kategori / Proyek <span className="font-normal text-slate-400">(Opsional)</span>
          </label>
          <input
            id={`${formId}-tag`}
            type="text"
            maxLength={80}
            list={projectTagSuggestions.length > 0 ? `${formId}-tag-list` : undefined}
            value={projectTag}
            onChange={(e) => setProjectTag(e.target.value)}
            placeholder="Misal: Riset Kurikulum / Pemantik"
            className="w-full min-h-[44px] px-3.5 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50]"
          />
          {projectTagSuggestions.length > 0 && (
            <datalist id={`${formId}-tag-list`}>
              {projectTagSuggestions.map((tag) => (
                <option key={tag} value={tag} />
              ))}
            </datalist>
          )}
        </div>
      </div>

      {/* Baris 3: Deskripsi pekerjaan */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <label
            htmlFor={`${formId}-desc`}
            className="block text-xs font-semibold text-slate-700"
          >
            Rincian Pekerjaan <span className="text-rose-500">*</span>
          </label>
          <span className="text-[10px] text-slate-400">Minimal 5 karakter</span>
        </div>
        <textarea
          id={`${formId}-desc`}
          rows={2}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => validateFields()}
          aria-invalid={fieldErrors.description ? "true" : "false"}
          aria-describedby={fieldErrors.description ? `${formId}-desc-err` : undefined}
          placeholder="Contoh: Mengolah data survei guru daerah Jawa Tengah dan menyusun ringkasan temuan..."
          className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#102E50] resize-y"
        />
        {fieldErrors.description && (
          <p id={`${formId}-desc-err`} className="text-[11px] font-medium text-rose-600 mt-1">
            {fieldErrors.description}
          </p>
        )}
      </div>

      {/* Baris 4: Alasan Terlambat jika > backdateDays */}
      {requiresLateReason && (
        <div className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-200 space-y-1.5">
          <label
            htmlFor={`${formId}-late`}
            className="block text-xs font-bold text-amber-950"
          >
            Alasan Pengisian Terlambat (&gt; H-{backdateDays}){" "}
            <span className="text-rose-600">*</span>
          </label>
          <p className="text-[11px] text-amber-800">
            Catatan ini melewati batas H-{backdateDays} dan akan diberi penanda terlambat untuk
            atasan penilai.
          </p>
          <input
            id={`${formId}-late`}
            type="text"
            maxLength={500}
            value={lateReason}
            onChange={(e) => setLateReason(e.target.value)}
            onBlur={() => validateFields()}
            aria-invalid={fieldErrors.lateReason ? "true" : "false"}
            placeholder="Contoh: Baru kembali dari wilayah dinas tanpa akses internet..."
            className="w-full min-h-[44px] px-3 py-2 text-xs rounded-xl border border-amber-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
          />
          {fieldErrors.lateReason && (
            <p className="text-[11px] font-medium text-rose-600">{fieldErrors.lateReason}</p>
          )}
        </div>
      )}

      {/* Lampiran */}
      <AttachmentInput
        entryId={editingEntry?.id}
        existingAttachments={editingEntry?.attachments}
        pendingFiles={pendingFiles}
        pendingLinks={pendingLinks}
        maxAttachments={maxAttachments}
        maxAttachmentMb={maxAttachmentMb}
        disabled={isSubmitting}
        onAddPendingFiles={(files) =>
          setPendingFiles((prev) => [
            ...prev,
            ...files.map((file) => ({ tempId: crypto.randomUUID(), file })),
          ])
        }
        onRemovePendingFile={(id) =>
          setPendingFiles((prev) => prev.filter((p) => p.tempId !== id))
        }
        onAddPendingLink={(link) => setPendingLinks((prev) => [...prev, link])}
        onRemovePendingLink={(id) =>
          setPendingLinks((prev) => prev.filter((l) => l.tempId !== id))
        }
        onExistingChanged={onSaved}
      />

      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
        {isEditing && onCancelEdit && (
          <button
            type="button"
            onClick={onCancelEdit}
            disabled={isSubmitting}
            className="min-h-[44px] px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
          >
            Batal
          </button>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="min-h-[44px] px-5 py-2.5 bg-[#102E50] hover:bg-[#1a4473] text-white text-xs font-bold rounded-xl shadow-xs inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 touch-manipulation"
        >
          {isSubmitting ? (
            <Loader2 className="w-4 h-4 animate-spin text-[#F2AF3E]" />
          ) : (
            <Save className="w-4 h-4 text-[#F2AF3E]" />
          )}
          <span>
            {isSubmitting
              ? "Menyimpan..."
              : isEditing
                ? "Simpan Perubahan"
                : "Simpan Catatan"}
          </span>
        </button>
      </div>
    </form>
  );
}
