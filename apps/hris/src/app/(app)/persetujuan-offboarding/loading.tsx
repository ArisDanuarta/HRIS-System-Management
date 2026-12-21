import React from "react";

export default function PersetujuanOffboardingLoading() {
  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-pulse">
      <div className="space-y-2">
        <div className="h-8 w-64 rounded-lg bg-slate-200" />
        <div className="h-4 w-96 max-w-full rounded-md bg-slate-200/80" />
      </div>

      <div className="space-y-3">
        <div className="h-6 w-40 rounded-md bg-slate-200" />
        <div className="h-28 rounded-2xl border border-[#dee9fc] bg-white" />
      </div>

      <div className="space-y-3">
        <div className="h-6 w-48 rounded-md bg-slate-200" />
        <div className="h-28 rounded-2xl border border-[#dee9fc] bg-white" />
        <div className="h-28 rounded-2xl border border-[#dee9fc] bg-white" />
      </div>
    </div>
  );
}
