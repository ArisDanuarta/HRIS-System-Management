"use client";

import { LoginPage } from "@pspk/ui";
import { requestPasswordReset, signIn } from "@pspk/auth/client";

export function LoginPageClient({
  initialMode = "login",
}: {
  initialMode?: "login" | "forgot";
}) {
  return (
    <LoginPage
      currentApp="sysmgmt"
      initialMode={initialMode}
      hrisUrl={process.env.NEXT_PUBLIC_HRIS_URL || "http://localhost:3001"}
      sysmgmtUrl={process.env.NEXT_PUBLIC_SYSMGMT_URL || "http://localhost:3002"}
      onSubmit={async ({ email, password, remember }) => {
        const res = await signIn.email({
          email,
          password,
          rememberMe: remember,
        });

        if (res.error) {
          const errCode = "code" in res.error ? res.error.code : undefined;
          const isAccessDenied =
            errCode === "SYSMGMT_ACCESS_DENIED" ||
            res.error.message?.includes("portal System Management");

          if (isAccessDenied) {
            return {
              error:
                "Akun tidak ditemukan atau tidak memiliki akses ke portal System Management.",
              action: {
                label: "Masuk ke Portal HRIS",
                switchToPortal: "hris",
              },
            };
          }

          return {
            error:
              res.error.message ||
              "Email atau kata sandi salah. Pastikan alamat email akun dan kata sandi diketik dengan benar.",
          };
        }

        // Prioritaskan pengarahan langsung jika akun diwajibkan ganti password saat login pertama kali
        const userObj =
          res.data && typeof res.data === "object" && "user" in res.data
            ? (res.data.user as { mustChangePassword?: boolean })
            : null;

        const targetPath = userObj?.mustChangePassword ? "/ganti-password-wajib" : "/";
        // Menggunakan hard navigation pasca login agar sesi dan cookie Better Auth sinkron sempurna
        window.location.href = targetPath;
      }}
      onRequestPasswordReset={async ({ email, redirectTo }) => {
        const res = await requestPasswordReset({
          email,
          redirectTo,
        });

        if (res.error) {
          if (res.error.status === 429) {
            return {
              error:
                "Terlalu banyak permintaan dalam waktu singkat. Tunggu sekitar 1 menit sebelum mencoba kembali.",
            };
          }
          return {
            error:
              res.error.message ||
              "Gagal memproses permintaan atur ulang kata sandi. Periksa alamat email Anda lalu coba lagi.",
          };
        }
      }}
    />
  );
}
