"use client";

import React, { useEffect } from "react";
import { ServerErrorView } from "@pspk/ui";

export default function ResignSayaError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("ResignSayaPage error:", error);
  }, [error]);

  return (
    <div className="max-w-3xl mx-auto w-full py-6">
      <ServerErrorView
        error={error}
        reset={reset}
        inShell={true}
        homeUrl="/dashboard"
        title="Halaman Resign Saya Gagal Dimuat"
        message="Terjadi kendala saat mengambil data offboarding Anda. Klik coba lagi atau kembali ke beranda."
      />
    </div>
  );
}
