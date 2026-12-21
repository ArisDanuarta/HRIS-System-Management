import React from "react";

export default function ResignSayaLoading() {
  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-pulse">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-2">
          <div className="h-8 w-44 rounded-lg bg-slate-200" />
          <div className="h-4 w-80 max-w-full rounded-md bg-slate-200/80" />
        </div>
        <div className="h-11 w-48 rounded-xl bg-slate-200" />
      </div>

      <div className="rounded-2xl border border-[#dee9fc] bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-14 rounded-xl bg-slate-100" />
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-[#dee9fc] bg-white p-6 space-y-4">
        <div className="h-6 w-56 rounded-md bg-slate-200" />
        <div className="h-24 rounded-xl bg-slate-100" />
        <div className="h-24 rounded-xl bg-slate-100" />
      </div>
    </div>
  );
}
