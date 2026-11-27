import React from "react";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { PspkLockup } from "@pspk/ui";
import { PUBLIC_APPLY_COPY } from "@/components/public-apply/copy";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh flex flex-col bg-[#f5f7fa] text-[#1b2430] selection:bg-[#f2af3e]/30">
      {/* Top PSPK Brand Accent Bar (Navy, Gold, Maroon) */}
      <div className="h-1 w-full bg-gradient-to-r from-[#102E50] via-[#F2AF3E] to-[#A8281C]" aria-hidden="true" />

      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#e1e6ed]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="https://pspk.id"
              target="_blank"
              rel="noreferrer"
              aria-label="Pusat Studi Pendidikan dan Kebijakan (PSPK)"
              className="inline-flex items-center shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#102E50]"
            >
              <PspkLockup
                variant="horizontal"
                tone="color"
                size={36}
              />
            </a>
            <span className="hidden md:inline-block h-5 w-px bg-[#e1e6ed]" aria-hidden="true" />
            <span className="hidden md:inline-flex items-center px-2.5 py-1 rounded-full bg-[#f0f4f8] text-[#102E50] text-xs font-semibold tracking-tight">
              {PUBLIC_APPLY_COPY.brandTagline}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="inline-flex md:hidden items-center px-2.5 py-1 rounded-full bg-[#f0f4f8] text-[#102E50] text-[11px] font-semibold">
              {PUBLIC_APPLY_COPY.mobilePortalBadge}
            </span>
            <a
              href="https://pspk.id"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#334e68] hover:text-[#102E50] hover:bg-[#f0f4f8] transition-colors whitespace-nowrap"
            >
              <span>Tentang PSPK</span>
              <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        {children}
      </main>

      <footer className="border-t border-[#e1e6ed] bg-white py-6 px-4 sm:px-6 lg:px-8">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5b6675]">
          <div className="flex items-center gap-2 text-center sm:text-left">
            <ShieldCheck className="w-4 h-4 text-[#102E50] shrink-0 hidden sm:block" aria-hidden="true" />
            <p>
              &copy; {new Date().getFullYear()} {PUBLIC_APPLY_COPY.brandTitle}. Seluruh data pelamar
              dikelola sesuai ketentuan UU Pelindungan Data Pribadi.
            </p>
          </div>
          <div className="flex items-center gap-4 shrink-0 text-[11px] font-medium text-[#486581]">
            <span>#BerpihakKepadaAnak</span>
            <a
              href="https://pspk.id"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#102E50] underline underline-offset-4 transition-colors"
            >
              pspk.id
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
