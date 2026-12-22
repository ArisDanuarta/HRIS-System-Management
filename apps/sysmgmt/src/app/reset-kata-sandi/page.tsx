import type { Metadata } from "next";
import { ResetPasswordClient } from "./reset-password-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Atur Ulang Kata Sandi - System Management PSPK",
  description: "Pemulihan dan pembaruan kata sandi akun Portal System Management PSPK",
  robots: { index: false, follow: false },
};

export default async function SysmgmtResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const sp = await searchParams;
  return <ResetPasswordClient token={sp.token ?? null} tokenError={sp.error ?? null} />;
}
