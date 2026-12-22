# Lupa Kata Sandi & Atur Ulang Kata Sandi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan **task-by-task (1 Task = 1 Respons)**, disertai pemeriksaan wajib `quality-guard.md` di setiap akhir Task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menyediakan alur mandiri Lupa Kata Sandi dan Atur Ulang Kata Sandi via tautan email (*reset link*) yang aman, sinkron untuk Portal HRIS (`:3001`) maupun System Management (`:3002`), dilengkapi transisi dan animasi mulus yang senada dengan halaman masuk PSPK.

**Architecture:** Menggunakan endpoint resmi Better Auth v1.7.5 (`/request-password-reset`, `/reset-password/:token`, `/reset-password`) di `@pspk/auth` dengan pengecekan `User.isActive`, pencabutan seluruh sesi saat reset (`revokeSessionsOnPasswordReset: true`), pencatatan audit log, serta pengiriman email tautan reset dan email konfirmasi berhasil via Nodemailer. Penentuan alamat tujuan memakai `resolveEmployeeDeliveryEmail` dari `@pspk/shared` (prioritas ke email resmi `@pspk.id` bila pegawai memilikinya, atau ke email pribadi bila hanya memiliki email pribadi). Di sisi antarmuka (`@pspk/ui`), `LoginPage` mendukung transisi mulus (`motion/react` `AnimatePresence`) antar mode Masuk, Lupa Kata Sandi, dan Konfirmasi Terkirim, dilengkapi komponen bersama `ResetPasswordPage` untuk rute `/reset-kata-sandi` (serta `/lupa-kata-sandi`) pada kedua portal.

**Tech Stack:** Next.js 16 App Router, TypeScript strict, Better Auth 1.7.5, Prisma (`@pspk/db`), Shared Email Helper (`@pspk/shared`), Nodemailer 10, Motion (`motion/react` v14.5.0), Tailwind CSS, Vitest.

**Design Read:** Halaman autentikasi internal organisasi untuk pegawai dan administrator PSPK, dengan bahasa visual tenang dan tepercaya yang menyatu penuh bersama `LoginPage` (panel kiri navy `#102e50` berwatermark logogram, panel kanan `#f8f9ff`, kartu putih `rounded-xl border-[#e6eeff]`, heading `Lora`, body `Rubik`, aksen gold `#f2af3e` untuk HRIS dan biru `#0874aa` untuk System Management).

## Keputusan Mekanisme: Tautan Reset (*Reset Link*) vs OTP Email

- **Pilihan yang dipakai: Kirim Tautan Reset (*Reset Link*)** (tanpa OTP):
  1. Didukung bawaan oleh Better Auth `1.7.5` (`sendResetPassword` + `core.verifications`), memakai token acak kriptografis 24 karakter yang jauh lebih tahan brute-force dibanding kode 6 digit, masa berlaku 1 jam, dan sekali pakai.
  2. Lebih praktis bagi staf PSPK di web browser: klik tombol di email langsung menuju `/reset-kata-sandi?token=...` di portal asal tanpa perlu menyalin atau mengetik kode 6 digit.
  3. Tidak menambah plugin/dependensi auth baru atau langkah verifikasi ekstra yang memperumit antarmuka.

## Global Constraints

- **Keamanan & Akses:**
  - Tidak pernah membocorkan apakah email terdaftar/nonaktif (*anti user-enumeration*).
  - Akun nonaktif (`User.isActive === false`, termasuk mantan karyawan offboarding) **dilarang** menerima email tautan reset maupun menyelesaikan reset kata sandi.
  - Token reset berlaku 1 jam (`3600` detik), sekali pakai (*single-use* di `core.verifications`), dan tidak boleh dicatat ke log produksi.
  - Tujuan pengiriman email tautan reset maupun email konfirmasi keberhasilan mengikuti aturan `resolveEmployeeDeliveryEmail`: ke akun `@pspk.id` bila pegawai memiliki `workEmail`, atau ke `personalEmail` bila hanya memiliki email pribadi (fallback `User.email`).
  - Setelah reset kata sandi berhasil: wajib mencabut seluruh sesi aktif (`revokeSessionsOnPasswordReset: true`), menyetel `mustChangePassword = false` dan `passwordChangedAt = new Date()`, mencatat ke `core.audit_logs` (`PASSWORD_RESET`), serta mengirim email konfirmasi bahwa kata sandi berhasil diubah.
  - Rate limit ketat pada endpoint `/request-password-reset` (`3` permintaan / `60` detik) dan `/reset-password` (`5` permintaan / `60` detik).
- **UI, Animasi & Bahasa (`bahasa-website` + `quality-guard.md`):**
  - Gunakan `motion/react` yang sudah terpasang di `@pspk/ui` dengan `MotionConfig reducedMotion="user"` / `useReducedMotion()`.
  - Seluruh tombol/tautan interaktif minimal tinggi sentuh `44px` (`min-h-[44px]` / `h-11`), responsif di `360px` sampai `1366px+`, mencegah *double submit*, dan mempertahankan input saat terjadi error.
  - Teks antarmuka memakai Bahasa Indonesia baku yang ringkas, konsisten ("Masuk", "Kata sandi", "Anda"), tanpa tanda pisah gaya (`—`), dan pesan galat selalu menyertakan langkah perbaikan.
- **Izin Perubahan Auth & Dependensi:** Penambahan `nodemailer` (`^10.0.10`, sama dengan `apps/hris`) ke `packages/auth` dan pembaruan konfigurasi `betterAuth` memerlukan persetujuan pengguna sebelum eksekusi.

## Review Focus

1. **Mantan karyawan (`isActive = false`) meminta reset kata sandi:** `sendResetPassword` tidak mengirim email ke akun nonaktif namun tetap mengembalikan respons generik sukses agar status akun tidak terbocor.
2. **Pemilihan alamat email konfirmasi & tautan reset:** Pegawai yang hanya punya email pribadi (`workEmail = null`) menerima tautan & konfirmasi di email pribadinya; pegawai dengan email `@pspk.id` menerima tautan & konfirmasi di akun `@pspk.id`.
3. **Permintaan reset dari Portal System Management (`:3002`) maupun HRIS (`:3001`):** `redirectTo` menunjuk ke origin portal asal (`/reset-kata-sandi`), diterima `trustedOrigins` Better Auth, dan berhasil menyimpan kata sandi baru.
4. **Token kedaluwarsa, rusak, atau sudah terpakai:** Redirect `?error=INVALID_TOKEN` atau gagal saat submit langsung menampilkan kartu pemulihan dengan tombol **"Minta tautan baru"** yang mulus tanpa crash.
5. **Pengguna dengan `prefers-reduced-motion: reduce`:** Seluruh animasi transisi kartu dan ikon di `LoginPage` dan `ResetPasswordPage` otomatis mematuhi preferensi sistem.

---

## Jadwal Eksekusi (4 Task — 1 Task per Respons + Quality Guard)

### Task 1: Backend Auth, Email Tautan & Konfirmasi Reset (`@pspk/auth`)
**Files:**
- Modify: `packages/auth/package.json`
- Create: `packages/auth/src/reset-password-email.ts`
- Create: `packages/auth/src/reset-password-email.test.ts`
- Modify: `packages/auth/src/index.ts`
- Modify: `packages/auth/src/client.ts`
- Modify: `packages/auth/src/index.test.ts`

**Interfaces:**
- Consumes: `prisma`, `writeAudit` (`@pspk/db`), `resolveEmployeeDeliveryEmail` (`@pspk/shared`).
- Produces: `sendResetPasswordEmail`, `sendResetPasswordSuccessEmail`, ekspor client `requestPasswordReset` & `resetPassword`, konfigurasi `sendResetPassword`, `onPasswordReset`, `revokeSessionsOnPasswordReset: true`, `resetPasswordTokenExpiresIn: 3600`, dan rate limit reset kata sandi.

- [x] Tambahkan `"nodemailer": "^10.0.10"` & `"@types/nodemailer": "^8.0.2"` ke `packages/auth/package.json` dan jalankan `pnpm install`.
- [x] Buat `packages/auth/src/reset-password-email.ts` berisi:
  - `sendResetPasswordEmail`: template HTML PSPK berisi tautan reset (berlaku 1 jam), mode SMTP nyata atau simulasi aman non-produksi tanpa membocorkan token di log produksi.
  - `sendResetPasswordSuccessEmail`: template HTML PSPK konfirmasi bahwa kata sandi berhasil diubah & seluruh sesi lain dicabut.
- [x] Buat unit test `packages/auth/src/reset-password-email.test.ts` (simulasi dev tanpa SMTP, blokir log token di production tanpa SMTP, pembersihan spasi Gmail App Password).
- [x] Perbarui `packages/auth/src/index.ts`:
  - `resetPasswordTokenExpiresIn: 3600`, `revokeSessionsOnPasswordReset: true`.
  - `sendResetPassword`: cek `prisma.user.findUnique` (`isActive`, `email`, `name`, `employee: { select: { workEmail, personalEmail, fullName } }`). Tolak kirim jika `!dbUser || !dbUser.isActive`; tentukan email tujuan via `resolveEmployeeDeliveryEmail` dengan fallback `dbUser.email`.
  - `onPasswordReset`: perbarui `mustChangePassword: false` & `passwordChangedAt: new Date()`, tulis `AuditLog` (`PASSWORD_RESET`), dan kirim email konfirmasi berhasil ke alamat tujuan yang sama (`workEmail` bila ada, atau `personalEmail`).
  - Tambahkan rate limit `"/request-password-reset": { window: 60, max: 3 }` dan `"/reset-password": { window: 60, max: 5 }`.
- [x] Perbarui `packages/auth/src/client.ts` untuk mengekspor `requestPasswordReset` dan `resetPassword`.
- [x] Perbarui `packages/auth/src/index.test.ts` untuk memverifikasi konfigurasi reset password & rate limit.
- [x] Verifikasi Quality Guard: `pnpm --filter @pspk/auth typecheck`, `pnpm exec vitest run packages/auth/`.

---

### Task 2: Komponen UI Bersama, Validasi Sandi, & Animasi Mulus (`@pspk/ui`)
**Files:**
- Create: `packages/ui/src/password-strength.ts`
- Create: `packages/ui/src/password-strength.test.ts`
- Modify: `packages/ui/src/login-page.tsx`
- Create: `packages/ui/src/reset-password-page.tsx`
- Modify: `packages/ui/src/index.ts`

**Interfaces:**
- Consumes: `AnimatePresence`, `motion`, `MotionConfig` (`motion/react`), `PspkLogo`, `PspkLockup`, `resolveAppUrl` (`@pspk/shared`).
- Produces: `evaluatePasswordStrength`, `LoginPage` (dengan mode `login` / `forgot` / `forgot-sent`), `ResetPasswordPage`.

- [x] Buat helper murni `password-strength.ts` + unit test `password-strength.test.ts` (minimal 8 karakter, huruf besar & kecil, angka, konfirmasi cocok, skor 0–4).
- [x] Perbarui `LoginPage` (`packages/ui/src/login-page.tsx`):
  - Tambah props `initialMode?: "login" | "forgot"` dan `onRequestPasswordReset?: (data: { email: string; redirectTo: string }) => Promise<{ error?: string } | void>`.
  - Gunakan `<MotionConfig reducedMotion="user">` dan `<AnimatePresence mode="wait" initial={false}>` untuk transisi halus antara mode `"login"`, `"forgot"`, dan `"forgot-sent"`.
  - Prefill input email dari form login saat berpindah ke `"forgot"`; tombol kirim dengan loading & cegah double submit; layar `"forgot-sent"` dengan animasi ikon halus, pesan aman *anti user-enumeration*, hitung mundur 60 detik sebelum kirim ulang, dan tombol kembali ke masuk.
- [x] Buat `ResetPasswordPage` (`packages/ui/src/reset-password-page.tsx`) senada 100% dengan `LoginPage` (shell 2 kolom PSPK, judul `Lora`, badge portal, 3 state bertransisi mulus: token invalid/kedaluwarsa dengan tombol *"Minta tautan baru"*, form sandi baru + kekuatan sandi + Caps Lock, dan konfirmasi sukses dengan tombol *"Masuk sekarang"*).
- [x] Ekspor `ResetPasswordPage` dan `password-strength` di `packages/ui/src/index.ts`.
- [x] Verifikasi Quality Guard: `pnpm exec vitest run packages/ui/`, `pnpm --filter @pspk/ui typecheck`, `pnpm --filter @pspk/hris typecheck`, `pnpm --filter @pspk/sysmgmt typecheck`.

---

### Task 3: Integrasi Halaman Login, Lupa Sandi, & Reset Sandi di `apps/hris` dan `apps/sysmgmt`
**Files:**
- Modify: `apps/hris/src/app/login/page.tsx` & `apps/hris/src/app/login/login-client.tsx`
- Modify: `apps/sysmgmt/src/app/login/page.tsx` & `apps/sysmgmt/src/app/login/login-client.tsx`
- Create: `apps/hris/src/app/reset-kata-sandi/page.tsx` & `apps/hris/src/app/reset-kata-sandi/reset-password-client.tsx`
- Create: `apps/sysmgmt/src/app/reset-kata-sandi/page.tsx` & `apps/sysmgmt/src/app/reset-kata-sandi/reset-password-client.tsx`
- Create: `apps/hris/src/app/lupa-kata-sandi/page.tsx` & `apps/sysmgmt/src/app/lupa-kata-sandi/page.tsx`

**Interfaces:**
- Consumes: `LoginPage`, `ResetPasswordPage` (`@pspk/ui`), `requestPasswordReset`, `resetPassword` (`@pspk/auth/client`).

- [x] Perbarui halaman `/login` dan `LoginPageClient` pada HRIS & SysMgmt: baca `searchParams.mode === "forgot"` untuk `initialMode`, serta sambungkan `onRequestPasswordReset` ke `requestPasswordReset({ email, redirectTo: `${window.location.origin}/reset-kata-sandi` })`.
- [x] Buat `/reset-kata-sandi` (`page.tsx` + `reset-password-client.tsx`) pada HRIS & SysMgmt: baca `searchParams.token` & `searchParams.error`, teruskan ke `ResetPasswordPage`, dan panggil `resetPassword({ newPassword, token })`.
- [x] Buat rute `/lupa-kata-sandi/page.tsx` pada HRIS & SysMgmt yang mengarahkan mulus ke `/login?mode=forgot`.
- [x] Verifikasi Quality Guard: `pnpm typecheck`, `pnpm lint`, dan cek referensi rute.

---

### Task 4: Verifikasi Penuh, Uji Live E2E, Build, & Dokumentasi
**Files:**
- Modify: `docs/PROGRESS.md` & `docs/OPEN_QUESTIONS.md`

- [x] Jalankan seluruh unit/integrasi test (`pnpm test`), `pnpm typecheck`, `pnpm lint`, dan `pnpm build`.
- [x] Jalankan uji E2E live pada dev server HRIS (`:3001`) dan SysMgmt (`:3002`) dengan akun uji sementara:
  - Permintaan reset kata sandi dari kedua portal (termasuk skenario pegawai hanya email pribadi vs pegawai dengan `@pspk.id`).
  - Akun nonaktif (`isActive = false`) tidak mendapat token/email reset.
  - Konsumsi token sekali pakai di `core.verifications`, verifikasi `mustChangePassword = false`, sesi lama tercabut, audit `PASSWORD_RESET` tercatat, dan berhasil login memakai kata sandi baru (bersihkan akun uji setelahnya).
- [ ] Periksa responsivitas 360px dan 1366px serta transisi animasi di UI (terhambat Chrome DevTools `DevToolsActivePort` tidak aktif; perlu cek manual di browser).
- [x] Perbarui `docs/PROGRESS.md` & `docs/OPEN_QUESTIONS.md` (#8 soal SMTP).
- [x] Susun Laporan Akhir Quality Guard lengkap.
