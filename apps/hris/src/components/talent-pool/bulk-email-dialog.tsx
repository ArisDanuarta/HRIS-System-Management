"use client";

import React, { useEffect, useId, useState, useTransition } from "react";
import { X, Mail, AlertTriangle, AlertCircle } from "lucide-react";
import { UnifiedTalentItem } from "@/server/queries/talent-pool.queries";
import { bulkEmailCandidatesAction } from "@/server/actions/talent-pool.actions";
import type { TalentEmailReplyMode } from "@/lib/recruitment-constants";
import { TalentEmailReplySelector } from "../shared/talent-email-reply-selector";
import { CV_VAULT_COPY } from "./copy";

interface BulkEmailDialogProps {
  selectedCandidates: UnifiedTalentItem[];
  contactEmail?: string;
  currentUserEmail?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function BulkEmailDialog({
  selectedCandidates,
  contactEmail = "hr@pspk.id",
  currentUserEmail = "",
  onClose,
  onSuccess,
}: BulkEmailDialogProps) {
  const excludedCount = selectedCandidates.filter((c) => c.doNotContact).length;
  const eligibleCount = selectedCandidates.length - excludedCount;

  const formId = useId();
  const [replyToMode, setReplyToMode] = useState<TalentEmailReplyMode>("ORGANIZATION_HR");
  const [positionLabel, setPositionLabel] = useState("");
  const [subject, setSubject] = useState<string>(CV_VAULT_COPY.bulkEmail.defaultSubject);
  const [body, setBody] = useState<string>(CV_VAULT_COPY.bulkEmail.defaultBody);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    startTransition(async () => {
      const res = await bulkEmailCandidatesAction({
        candidateIds: selectedCandidates.map((c) => c.id),
        subject,
        body,
        positionLabel: positionLabel.trim() || null,
        replyToMode,
      });

      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      onSuccess(
        CV_VAULT_COPY.bulkEmail.success.replace("{sent}", String(res.data.sentCount)),
      );
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 max-h-[92dvh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#102E50]" />
            <h2 className="text-base font-bold text-[#102E50] font-heading">
              {CV_VAULT_COPY.bulkEmail.confirmTitle.replace(
                "{count}",
                String(eligibleCount),
              )}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={CV_VAULT_COPY.actions.close}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form id={formId} onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {excludedCount > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                {CV_VAULT_COPY.bulkEmail.excludedNotice.replace(
                  "{excluded}",
                  String(excludedCount),
                )}
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <TalentEmailReplySelector
            value={replyToMode}
            onChange={setReplyToMode}
            hrEmail={contactEmail}
            personalEmail={currentUserEmail}
          />

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Posisi / Kebutuhan ({`{posisi}`})
            </label>
            <input
              type="text"
              value={positionLabel}
              onChange={(e) => setPositionLabel(e.target.value)}
              placeholder="Mis. Peneliti Kebijakan Kurikulum"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm outline-none focus:border-[#102E50]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subjek Email</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm outline-none focus:border-[#102E50]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Isi Pesan</label>
            <textarea
              rows={7}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm outline-none focus:border-[#102E50]"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              Variabel otomatis: {`{nama}`}, {`{posisi}`}, {`{nama pengirim}`}, {`{kontak}`}.{" "}
              {CV_VAULT_COPY.bulkEmail.auditNotice}
            </p>
          </div>
        </form>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex justify-end gap-2 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 cursor-pointer"
          >
            {CV_VAULT_COPY.actions.cancel}
          </button>
          <button
            type="submit"
            form={formId}
            disabled={isPending || eligibleCount === 0}
            className="px-5 py-2 rounded-xl bg-[#102E50] hover:bg-[#0c233d] disabled:opacity-50 text-xs font-semibold text-white cursor-pointer min-h-[42px]"
          >
            {isPending ? "Mengirim..." : `Kirim ke ${eligibleCount} Orang`}
          </button>
        </div>
      </div>
    </div>
  );
}
