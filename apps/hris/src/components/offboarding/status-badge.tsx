"use client";

import React from "react";
import {
  CheckCircle2,
  Clock,
  FileClock,
  ShieldCheck,
  XCircle,
  Ban,
  AlertCircle,
} from "lucide-react";
import { offboardingStatusLabel, offboardingTypeLabel } from "./offboarding-labels";

interface StatusStyle {
  classes: string;
  Icon: React.ComponentType<{ className?: string }>;
}

function getStatusStyle(status: string): StatusStyle {
  switch (status) {
    case "PENDING_MANAGER":
    case "PENDING_HR":
      return {
        classes: "bg-amber-50 text-amber-800 border-amber-200",
        Icon: Clock,
      };
    case "IN_PROGRESS":
      return {
        classes: "bg-sky-50 text-[#102E50] border-sky-200",
        Icon: FileClock,
      };
    case "PENDING_APPROVAL":
      return {
        classes: "bg-indigo-50 text-indigo-800 border-indigo-200",
        Icon: ShieldCheck,
      };
    case "APPROVED":
      return {
        classes: "bg-emerald-50 text-emerald-800 border-emerald-200",
        Icon: CheckCircle2,
      };
    case "COMPLETED":
      return {
        classes: "bg-emerald-100/80 text-emerald-900 border-emerald-300",
        Icon: CheckCircle2,
      };
    case "REJECTED":
      return {
        classes: "bg-red-50 text-[#A8281C] border-red-200",
        Icon: XCircle,
      };
    case "CANCELLED":
      return {
        classes: "bg-slate-100 text-slate-700 border-slate-300",
        Icon: Ban,
      };
    default:
      return {
        classes: "bg-slate-100 text-slate-700 border-slate-200",
        Icon: AlertCircle,
      };
  }
}

export function OffboardingStatusBadge({ status }: { status: string }) {
  const { classes, Icon } = getStatusStyle(status);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold whitespace-nowrap ${classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{offboardingStatusLabel(status)}</span>
    </span>
  );
}

export function OffboardingTypeBadge({ type }: { type: string }) {
  const tone =
    type === "RESIGNATION"
      ? "bg-[#102E50]/10 text-[#102E50] border-[#102E50]/20"
      : type === "CONTRACT_END"
        ? "bg-[#F2AF3E]/20 text-[#7A5100] border-[#F2AF3E]/40"
        : "bg-slate-100 text-slate-700 border-slate-200";

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${tone}`}
    >
      {offboardingTypeLabel(type)}
    </span>
  );
}
