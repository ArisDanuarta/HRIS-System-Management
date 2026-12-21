"use client";

import React, { useEffect } from "react";
import { ServerErrorView } from "@pspk/ui";

export default function PersetujuanOffboardingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("PersetujuanOffboarding error:", error);
  }, [error]);

  return (
    <div className="max-w-3xl mx-auto w-full py-6">
      <ServerErrorView
        error={error}
        reset={reset}
        inShell={true}
        homeUrl="/dashboard"
        title="Halaman Persetujuan Offboarding Gagal Dimuat"
        message="Terjadi kendala saat mengambil daftar persetujuan offboarding. Klik coba lagi atau kembali ke beranda."
      />
    </div>
  );
}
