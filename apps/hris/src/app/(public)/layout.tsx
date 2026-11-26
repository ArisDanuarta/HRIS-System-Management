import React from "react";
import { PUBLIC_APPLY_COPY } from "@/components/public-apply/copy";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#f6f8fb] text-slate-900">
      <header className="bg-[#102E50] text-white border-b border-white/10">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#F2AF3E] text-[#102E50] font-bold flex items-center justify-center shrink-0 font-heading text-sm shadow-xs">
              P
            </div>
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold leading-tight truncate font-heading">
                {PUBLIC_APPLY_COPY.brandTitle}
              </p>
              <p className="text-[11px] text-[#adc8f2] truncate">
                {PUBLIC_APPLY_COPY.brandTagline}
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white/80 py-5 text-center text-[11px] text-slate-500 px-4">
        &copy; {new Date().getFullYear()} Pusat Studi Pendidikan dan Kebijakan (PSPK). Seluruh data
        pelamar dikelola sesuai ketentuan UU Pelindungan Data Pribadi.
      </footer>
    </div>
  );
}
