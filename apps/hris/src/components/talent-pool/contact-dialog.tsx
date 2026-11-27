"use client";

import React, { useEffect, useState, useTransition } from "react";
import { X, Send, MessageSquarePlus, AlertCircle } from "lucide-react";
import {
  CONTACT_CHANNEL_LABELS,
  CONTACT_OUTCOME_LABELS,
} from "@/lib/talent-pool-constants";
import {
  logCandidateContactAction,
  sendCandidateEmailAction,
} from "@/server/actions/talent-pool.actions";
import type { TalentEmailReplyMode } from "@/lib/recruitment-constants";
import { TalentEmailReplySelector } from "../shared/talent-email-reply-selector";
import { CV_VAULT_COPY } from "./copy";

interface ContactDialogProps {
  mode: "email" | "log";
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  defaultChannel?: "EMAIL" | "WHATSAPP" | "PHONE" | "OTHER";
  contactEmail?: string;
  currentUserEmail?: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function ContactDialog({
  mode,
  candidateId,
  candidateName,
  candidateEmail,
  defaultChannel = "WHATSAPP",
  contactEmail = "hr@pspk.id",
  currentUserEmail = "",
  onClose,
  onSuccess,
}: ContactDialogProps) {
  const [channel, setChannel] = useState<"EMAIL" | "WHATSAPP" | "PHONE" | "OTHER">(
    defaultChannel,
  );
  const [replyToMode, setReplyToMode] = useState<TalentEmailReplyMode>("ORGANIZATION_HR");
  const [subject, setSubject] = useState(
    mode === "email" ? `Peluang bergabung di PSPK — ${candidateName}` : "",
  );
  const [body, setBody] = useState(
    mode === "email"
      ? `Halo ${candidateName},\n\nKami meninjau kembali profil Anda di arsip pelamar PSPK dan ingin berdiskusi terkait peluang kerja sama yang sedang kami buka.\n\nBila Anda berminat, silakan balas email ini agar kami dapat menjadwalkan obrolan singkat.\n\nSalam,\nTim PSPK`
      : "",
  );
  const [summary, setSummary] = useState("");
  const [outcome, setOutcome] = useState<
    "INTERESTED" | "NOT_INTERESTED" | "NO_RESPONSE" | "FOLLOW_UP"
  >("FOLLOW_UP");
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
      if (mode === "email") {
        const res = await sendCandidateEmailAction({
          candidateId,
          subject,
          body,
          outcome,
          replyToMode,
        });
        if (!res.ok) {
          setErrorMsg(res.error);
          return;
        }
        onSuccess(res.data.message || CV_VAULT_COPY.contact.emailSent);
      } else {
        const res = await logCandidateContactAction({
          candidateId,
          channel,
          subject: subject.trim() || null,
          summary,
          outcome,
        });
        if (!res.ok) {
          setErrorMsg(res.error);
          return;
        }
        onSuccess(CV_VAULT_COPY.contact.logSaved);
      }
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2">
            {mode === "log" && defaultChannel === "WHATSAPP" && (
            <p className="text-[11px] text-[#334e68] bg-[#f0f4f8] border border-[#d9e2ec] rounded-xl px-3 py-2">
              Tab WhatsApp dibuka terpisah. Catat ringkasan hasil komunikasi Anda di sini setelah menghubungi kandidat.
            </p>
          )}

          {mode === "email" ? (
              <Send className="w-4 h-4 text-[#102E50]" />
            ) : (
              <MessageSquarePlus className="w-4 h-4 text-[#102E50]" />
            )}
            <h3 className="text-sm sm:text-base font-bold text-[#102E50] font-heading">
              {mode === "email"
                ? `Kirim Email ke ${candidateName}`
                : CV_VAULT_COPY.contact.dialogTitle}
            </h3>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode === "log" && defaultChannel === "WHATSAPP" && (
            <p className="text-[11px] text-[#334e68] bg-[#f0f4f8] border border-[#d9e2ec] rounded-xl px-3 py-2">
              Tab WhatsApp dibuka terpisah. Catat ringkasan hasil komunikasi Anda di sini setelah menghubungi kandidat.
            </p>
          )}

          {mode === "email" ? (
            <>
              <div className="text-xs text-slate-500">
                Tujuan: <span className="font-semibold text-slate-800">{candidateEmail}</span>
              </div>
              <TalentEmailReplySelector
                value={replyToMode}
                onChange={setReplyToMode}
                hrEmail={contactEmail}
                personalEmail={currentUserEmail}
              />
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Subjek</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm outline-none focus:border-[#102E50]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Isi Pesan
                </label>
                <textarea
                  rows={6}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm outline-none focus:border-[#102E50]"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {CV_VAULT_COPY.contact.channelLabel}
                </label>
                <select
                  value={channel}
                  onChange={(e) =>
                    setChannel(e.target.value as "EMAIL" | "WHATSAPP" | "PHONE" | "OTHER")
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm bg-white outline-none focus:border-[#102E50]"
                >
                  {Object.entries(CONTACT_CHANNEL_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {CV_VAULT_COPY.contact.summaryLabel}
                </label>
                <textarea
                  rows={4}
                  required
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Mis. Menghubungi via WhatsApp untuk menanyakan ketersediaan posisi peneliti..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm outline-none focus:border-[#102E50]"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {CV_VAULT_COPY.contact.outcomeLabel}
            </label>
            <select
              value={outcome}
              onChange={(e) =>
                setOutcome(
                  e.target.value as
                    | "INTERESTED"
                    | "NOT_INTERESTED"
                    | "NO_RESPONSE"
                    | "FOLLOW_UP",
                )
              }
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-base sm:text-sm bg-white outline-none focus:border-[#102E50]"
            >
              {Object.entries(CONTACT_OUTCOME_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2 pb-[env(safe-area-inset-bottom)]">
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
              disabled={isPending}
              className="px-4 py-2 rounded-xl bg-[#102E50] hover:bg-[#0c233d] text-xs font-semibold text-white cursor-pointer min-h-[40px]"
            >
              {isPending
                ? "Memproses..."
                : mode === "email"
                  ? "Kirim Email"
                  : CV_VAULT_COPY.actions.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
