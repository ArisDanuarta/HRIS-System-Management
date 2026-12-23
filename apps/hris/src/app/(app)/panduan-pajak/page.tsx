import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { TaxGuideView } from "@/components/tax/tax-guide-view";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Panduan Perhitungan PPh 21 - HRIS PSPK",
  description:
    "Penjelasan transparan perhitungan PPh 21 TER, PTKP, dan rekonsiliasi Pasal 17 bagi pegawai PSPK",
};

export default async function PanduanPajakPage() {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);

  if (!session?.user) {
    redirect("/login");
  }

  const ctx = await getAuthContext(session.user.id);
  if (!ctx || !can(ctx, "hris.payslip.read:own")) {
    redirect("/forbidden");
  }

  return <TaxGuideView />;
}
