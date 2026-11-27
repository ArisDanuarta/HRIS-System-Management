import React from "react";
import type { Metadata } from "next";
import { ArrowUpRight, FileQuestion, Lock } from "lucide-react";
import { prisma, getModuleFlags, isModuleActive } from "@pspk/db";
import { PspkLogo } from "@pspk/ui";
import {
  getPublicConsentConfig,
  getPublicJobOpeningBySlug,
} from "@/server/queries/public-job.queries";
import { ApplyForm } from "@/components/public-apply/apply-form";
import { PUBLIC_APPLY_COPY } from "@/components/public-apply/copy";

export const dynamic = "force-dynamic";

interface PublicApplyPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: PublicApplyPageProps): Promise<Metadata> {
  const { slug } = await params;
  const job = await getPublicJobOpeningBySlug(slug);

  if (!job) {
    return {
      title: "Lowongan Tidak Ditemukan - PSPK",
      robots: { index: false, follow: false },
    };
  }

  return {
    title: `Lamar: ${job.title} - PSPK`,
    description: `Formulir lamaran resmi PSPK untuk posisi ${job.title}`,
    robots: { index: false, follow: false },
  };
}

interface StatusCardProps {
  icon: React.ReactNode;
  iconBgClass: string;
  badgeText: string;
  title: string;
  body: string;
}

function PublicStatusCard({ icon, iconBgClass, badgeText, title, body }: StatusCardProps) {
  return (
    <div className="max-w-xl mx-auto my-6 sm:my-12 bg-white rounded-2xl border border-[#e1e6ed] shadow-xs overflow-hidden">
      <div className="relative bg-[#102E50] px-6 py-5 text-white overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -bottom-10 opacity-10"
          style={{ filter: "brightness(0) invert(1)" }}
        >
          <PspkLogo variant="static" size={160} title={null} />
        </div>
        <span className="relative z-10 inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#F2AF3E]/20 text-[#FCD34D] text-[11px] font-semibold">
          {badgeText}
        </span>
      </div>
      <div className="p-7 sm:p-9 text-center space-y-4">
        <div
          className={`w-13 h-13 rounded-2xl border flex items-center justify-center mx-auto ${iconBgClass}`}
        >
          {icon}
        </div>
        <h1 className="text-xl sm:text-2xl font-bold text-[#102E50] font-heading">{title}</h1>
        <p className="text-sm text-[#5b6675] leading-relaxed max-w-md mx-auto">{body}</p>
        <div className="pt-2">
          <a
            href="https://pspk.id"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#f0f4f8] hover:bg-[#d9e2ec] text-[#102E50] text-xs font-semibold transition-colors"
          >
            <span>Kunjungi Situs Resmi PSPK</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </div>
  );
}

export default async function PublicApplyPage({ params }: PublicApplyPageProps) {
  const { slug } = await params;

  const [moduleFlags, job, consentConfig] = await Promise.all([
    getModuleFlags(prisma),
    getPublicJobOpeningBySlug(slug),
    getPublicConsentConfig(),
  ]);

  if (!isModuleActive(moduleFlags, "recruitment")) {
    return (
      <PublicStatusCard
        icon={<Lock className="w-6 h-6" aria-hidden="true" />}
        iconBgClass="bg-amber-50 text-amber-700 border-amber-200"
        badgeText="Status Portal"
        title={PUBLIC_APPLY_COPY.moduleClosedTitle}
        body={PUBLIC_APPLY_COPY.moduleClosedBody}
      />
    );
  }

  if (!job) {
    return (
      <PublicStatusCard
        icon={<FileQuestion className="w-6 h-6" aria-hidden="true" />}
        iconBgClass="bg-slate-100 text-slate-600 border-slate-200"
        badgeText="Tautan Tidak Tersedia"
        title={PUBLIC_APPLY_COPY.notFoundTitle}
        body={PUBLIC_APPLY_COPY.notFoundBody}
      />
    );
  }

  if (job.status === "DRAFT") {
    return (
      <PublicStatusCard
        icon={<Lock className="w-6 h-6" aria-hidden="true" />}
        iconBgClass="bg-amber-50 text-amber-700 border-amber-200"
        badgeText="Segera Dibuka"
        title={job.title}
        body={PUBLIC_APPLY_COPY.draftBody}
      />
    );
  }

  if (job.status !== "OPEN" || job.isExpired) {
    return (
      <PublicStatusCard
        icon={<Lock className="w-6 h-6" aria-hidden="true" />}
        iconBgClass="bg-rose-50 text-[#A8281C] border-rose-200"
        badgeText="Penerimaan Ditutup"
        title={job.title}
        body={PUBLIC_APPLY_COPY.closedBody}
      />
    );
  }

  return <ApplyForm job={job} consentConfig={consentConfig} />;
}
