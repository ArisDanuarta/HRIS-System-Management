import type { Metadata } from "next";
import { sanitizeNextPath } from "@/lib/safe-redirect";
import { LoginPageClient } from "./login-client";

export const metadata: Metadata = {
  title: "Masuk - HRIS PSPK",
  description: "Halaman login Sistem Informasi SDM PSPK",
  robots: { index: false, follow: false },
};

export default async function HrisLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string; next?: string }>;
}) {
  const sp = await searchParams;
  const initialMode = sp.mode === "forgot" ? "forgot" : "login";
  const nextPath = sanitizeNextPath(sp.next, "/");
  return <LoginPageClient initialMode={initialMode} nextPath={nextPath} />;
}
