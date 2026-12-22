"use client";

import { ResetPasswordPage } from "@pspk/ui";
import { resetPassword } from "@pspk/auth/client";

export function ResetPasswordClient({
  token,
  tokenError,
}: {
  token?: string | null;
  tokenError?: string | null;
}) {
  return (
    <ResetPasswordPage
      currentApp="sysmgmt"
      token={token}
      tokenError={tokenError}
      onSubmitNewPassword={async ({ token: resetToken, newPassword }) => {
        const res = await resetPassword({
          token: resetToken,
          newPassword,
        });

        if (res.error) {
          const raw = (res.error.message || "").toLowerCase();
          if (raw.includes("invalid") || raw.includes("token") || raw.includes("expired")) {
            return {
              error:
                "Tautan atur ulang kata sandi tidak berlaku atau sudah kedaluwarsa. Minta tautan baru melalui halaman masuk.",
            };
          }
          if (res.error.status === 429) {
            return {
              error:
                "Terlalu banyak percobaan dalam waktu singkat. Tunggu sekitar 1 menit sebelum mencoba kembali.",
            };
          }
          return {
            error:
              res.error.message ||
              "Gagal menyimpan kata sandi baru. Pastikan kriteria kata sandi terpenuhi lalu coba lagi.",
          };
        }
      }}
    />
  );
}
