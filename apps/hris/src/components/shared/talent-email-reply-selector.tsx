"use client";

import React from "react";
import { Building2, Mail, Reply, ShieldAlert } from "lucide-react";
import type { TalentEmailReplyMode } from "@/lib/recruitment-constants";

interface TalentEmailReplySelectorProps {
  value: TalentEmailReplyMode;
  onChange: (mode: TalentEmailReplyMode) => void;
  hrEmail: string;
  personalEmail?: string;
}

export function TalentEmailReplySelector({
  value,
  onChange,
  hrEmail,
  personalEmail,
}: TalentEmailReplySelectorProps) {
  const effectiveHr = hrEmail.trim() || "hr@pspk.id";
  const hasPersonal = Boolean(personalEmail && personalEmail.includes("@"));

  const activeReplyAddress =
    value === "ORGANIZATION_HR"
      ? effectiveHr
      : value === "SENDER_PERSONAL" && hasPersonal
        ? personalEmail!
        : "no-reply@pspk.id (Satu arah)";

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#102E50]">
          <Reply className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Tujuan Balasan Pelamar (Reply-To)</span>
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <label
          className={`flex items-start gap-2 rounded-lg border p-2.5 cursor-pointer text-xs transition-colors ${
            value === "ORGANIZATION_HR"
              ? "border-[#102E50] bg-[#f0f4f8] text-[#102E50] font-semibold"
              : "border-slate-200 hover:bg-slate-50 text-slate-700"
          }`}
        >
          <input
            type="radio"
            name="talentReplyToMode"
            checked={value === "ORGANIZATION_HR"}
            onChange={() => onChange("ORGANIZATION_HR")}
            className="mt-0.5 accent-[#102E50]"
          />
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 block">
              <Building2 className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Email Tim HR</span>
            </span>
            <span className="block text-[11px] text-slate-500 font-normal truncate">
              {effectiveHr}
            </span>
          </div>
        </label>

        {hasPersonal && (
          <label
            className={`flex items-start gap-2 rounded-lg border p-2.5 cursor-pointer text-xs transition-colors ${
              value === "SENDER_PERSONAL"
                ? "border-[#102E50] bg-[#f0f4f8] text-[#102E50] font-semibold"
                : "border-slate-200 hover:bg-slate-50 text-slate-700"
            }`}
          >
            <input
              type="radio"
              name="talentReplyToMode"
              checked={value === "SENDER_PERSONAL"}
              onChange={() => onChange("SENDER_PERSONAL")}
              className="mt-0.5 accent-[#102E50]"
            />
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 block">
                <Mail className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Email Saya</span>
              </span>
              <span
                className="block text-[11px] text-slate-500 font-normal truncate"
                title={personalEmail}
              >
                {personalEmail}
              </span>
            </div>
          </label>
        )}

        <label
          className={`flex items-start gap-2 rounded-lg border p-2.5 cursor-pointer text-xs transition-colors ${
            value === "NO_REPLY"
              ? "border-[#102E50] bg-[#f0f4f8] text-[#102E50] font-semibold"
              : "border-slate-200 hover:bg-slate-50 text-slate-700"
          }`}
        >
          <input
            type="radio"
            name="talentReplyToMode"
            checked={value === "NO_REPLY"}
            onChange={() => onChange("NO_REPLY")}
            className="mt-0.5 accent-[#102E50]"
          />
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 block">
              <ShieldAlert className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>No-Reply</span>
            </span>
            <span className="block text-[11px] text-slate-500 font-normal truncate">
              no-reply@pspk.id
            </span>
          </div>
        </label>
      </div>

      <p className="text-[11px] text-slate-500 leading-relaxed">
        Dikirim via server SMTP <span className="font-mono text-slate-700">no-reply@pspk.id</span>{" "}
        • Balasan diarahkan ke:{" "}
        <strong className="text-[#102E50]">{activeReplyAddress}</strong>
      </p>
    </div>
  );
}
