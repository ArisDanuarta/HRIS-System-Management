import React from "react";

export default function OffboardingLoading() {
  return (
    <div className="max-w-6xl mx-auto w-full space-y-6 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-2">
          <div className="h-8 w-64 rounded-lg bg-slate-200" />
          <div className="h-4 w-96 max-w-full rounded-md bg-slate-200/80" />
        </div>
        <div className="h-11 w-36 rounded-xl bg-slate-200" />
      </div>

      <div className="h-24 rounded-2xl border border-[#dee9fc] bg-white" />
      <div className="h-64 rounded-2xl border border-[#dee9fc] bg-white" />
    </div>
  );
}
