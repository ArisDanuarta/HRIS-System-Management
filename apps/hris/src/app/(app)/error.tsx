"use client";

import React, { useEffect } from "react";
import { ServerErrorView } from "@pspk/ui";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log client error to console in development
    console.error("HRIS Application Error Boundary caught:", error);
  }, [error]);

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <ServerErrorView
        error={error}
        reset={reset}
        inShell={true}
        homeUrl="/dashboard"
        title="Halaman Gagal Dimuat"
        message="Muat ulang halaman ini atau kembali ke beranda."
      />
    </div>
  );
}
