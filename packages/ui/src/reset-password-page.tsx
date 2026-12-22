"use client";

import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Loader2,
  Lock,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { PspkLogo, PspkLockup } from "./pspk-logo";
import { evaluatePasswordStrength } from "./password-strength";

export interface ResetPasswordPageProps {
  currentApp: "hris" | "sysmgmt";
  token?: string | null;
  tokenError?: string | null;
  loginHref?: string;
  forgotPasswordHref?: string;
  helpHref?: string;
  onSubmitNewPassword: (data: {
    token: string;
    newPassword: string;
  }) => Promise<{ error?: string } | void>;
}

const HEADING_FONT = 'var(--font-lora, Lora, Georgia, "Times New Roman", serif)';

const PORTAL_META = {
  hris: {
    name: "HRIS",
    kicker: "Pemulihan akun pegawai",
    blurb: "Atur ulang kata sandi Portal HRIS Anda dengan tautan sekali pakai yang aman.",
    onDark: "#f2af3e",
    pillBg: "#fef3c7",
    pillText: "#805600",
    Icon: Users,
  },
  sysmgmt: {
    name: "System Management",
    kicker: "Pemulihan akun administrator",
    blurb: "Atur ulang kata sandi Portal System Management Anda dengan tautan sekali pakai yang aman.",
    onDark: "#8fd0ee",
    pillBg: "#dbeafe",
    pillText: "#0b4f73",
    Icon: ShieldCheck,
  },
} as const;

type ResetViewState = "invalid-token" | "form" | "success";

export function ResetPasswordPage({
  currentApp = "hris",
  token,
  tokenError,
  loginHref = "/login",
  forgotPasswordHref = "/login?mode=forgot",
  helpHref = "/bantuan",
  onSubmitNewPassword,
}: ResetPasswordPageProps) {
  const prefersReducedMotion = useReducedMotion();
  const portal = PORTAL_META[currentApp];
  const PortalIcon = portal.Icon;

  const cleanToken = typeof token === "string" ? token.trim() : "";
  const initialInvalid = !cleanToken || Boolean(tokenError);

  const [viewState, setViewState] = useState<ResetViewState>(
    initialInvalid ? "invalid-token" : "form",
  );
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const evaluation = useMemo(
    () => evaluatePasswordStrength({ newPassword, confirmPassword }),
    [newPassword, confirmPassword],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evaluation.isValid || isSubmitting || !cleanToken) return;

    setIsSubmitting(true);
    setErrorMessage("");

    try {
      const result = await onSubmitNewPassword({
        token: cleanToken,
        newPassword,
      });

      if (result && result.error) {
        setErrorMessage(result.error);
        setIsSubmitting(false);
        return;
      }

      setIsSubmitting(false);
      setViewState("success");
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Tautan atur ulang kata sandi tidak valid atau gagal diproses. Minta tautan baru untuk melanjutkan.";
      setErrorMessage(msg);
      setIsSubmitting(false);
    }
  };

  const slideOffset = prefersReducedMotion ? 0 : 18;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh w-full flex-col bg-[#f8f9ff] text-[#121c2a] antialiased selection:bg-[#f2af3e]/30 lg:h-dvh lg:overflow-hidden lg:flex-row">
        {/* PANEL KIRI: identitas PSPK (senada LoginPage) */}
        <aside
          className="relative hidden overflow-hidden bg-[#102e50] text-white lg:flex lg:h-full lg:w-[46%] lg:flex-col lg:justify-between lg:p-8 xl:p-10 shrink-0"
          style={{ backgroundColor: "#102e50", color: "#ffffff" }}
        >
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-24 -right-28 select-none"
            style={{ opacity: 0.08, filter: "brightness(0) invert(1)" }}
          >
            <PspkLogo variant="assemble" size={640} title={null} className="overflow-visible" />
          </div>

          <div className="relative z-10">
            <PspkLockup variant="horizontal" tone="white" size={54} />
          </div>

          <div className="relative z-10 max-w-md animate-in fade-in duration-500">
            <p
              className="mb-3 text-xs font-bold uppercase tracking-[0.18em]"
              style={{ color: portal.onDark }}
            >
              {portal.kicker}
            </p>
            <h1
              className="mb-3 text-3xl xl:text-[38px] font-bold leading-[1.15] text-white"
              style={{ fontFamily: HEADING_FONT }}
            >
              Equitable Education for <span style={{ color: "#f2af3e" }}>Every Child</span>
            </h1>
            <p className="text-xs sm:text-sm xl:text-[15px] leading-relaxed text-[#d6e0f0]">
              {portal.blurb}
            </p>
          </div>

          <div className="relative z-10 flex items-center justify-between text-xs text-[#aebdd6]">
            <span>#BerpihakKepadaAnak</span>
            <a
              href="https://pspk.id"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-white"
            >
              pspk.id
            </a>
          </div>
        </aside>

        {/* PANEL KANAN */}
        <main className="flex flex-1 flex-col justify-between bg-[#f8f9ff] p-4 sm:p-6 lg:px-8 lg:py-4 xl:px-12 xl:py-5 lg:h-full lg:overflow-y-auto">
          <div className="flex w-full items-center justify-between gap-4 pb-1 shrink-0">
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#c8d8f0] bg-[#e6eeff]/90 px-3 py-1.5 text-xs font-semibold text-[#102e50]">
              <PortalIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{portal.name}</span>
            </div>

            <a
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5b6675] transition-colors duration-200 hover:text-[#102e50] hover:underline"
              href={helpHref}
            >
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Bantuan</span>
            </a>
          </div>

          <div className="mx-auto my-auto w-full max-w-md py-6">
            <div className="mb-7 flex justify-center">
              <PspkLockup variant="vertical" tone="color" size={84} />
            </div>

            <div className="relative overflow-hidden rounded-xl border border-[#e6eeff] bg-white p-6 shadow-sm sm:p-8">
              <AnimatePresence mode="wait" initial={false}>
                {viewState === "invalid-token" && (
                  <motion.div
                    key="reset-invalid"
                    initial={{ opacity: 0, y: slideOffset }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -slideOffset }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-5"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#ffdad6] bg-[#ffdad6]/55 text-[#a8281c]">
                      <AlertCircle className="h-6 w-6" aria-hidden="true" />
                    </div>

                    <div className="space-y-2">
                      <span
                        className="inline-block rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
                        style={{ backgroundColor: portal.pillBg, color: portal.pillText }}
                      >
                        Pemulihan Akses • {portal.name}
                      </span>
                      <h2
                        className="text-2xl font-bold text-[#102e50]"
                        style={{ fontFamily: HEADING_FONT }}
                      >
                        Tautan tidak berlaku atau kedaluwarsa
                      </h2>
                      <p className="text-sm leading-relaxed text-[#43474e]">
                        Tautan atur ulang kata sandi hanya berlaku selama 60 menit untuk satu kali pemakaian. Minta tautan baru untuk melanjutkan.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2.5 pt-1">
                      <a
                        href={forgotPasswordHref}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded bg-[#102e50] px-6 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#001934]"
                      >
                        <span>Minta tautan baru</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </a>
                      <a
                        href={loginHref}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded border border-[#c8d8f0] bg-white px-4 text-sm font-semibold text-[#102e50] transition-colors hover:bg-[#f0f4f8]"
                      >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Kembali ke halaman masuk</span>
                      </a>
                    </div>
                  </motion.div>
                )}

                {viewState === "form" && (
                  <motion.div
                    key="reset-form"
                    initial={{ opacity: 0, x: slideOffset }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -slideOffset }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="mb-6">
                      <span
                        className="mb-3 inline-block rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
                        style={{ backgroundColor: portal.pillBg, color: portal.pillText }}
                      >
                        Pemulihan Akses • {portal.name}
                      </span>
                      <h2
                        className="mb-1 text-2xl font-bold text-[#102e50] sm:text-[26px]"
                        style={{ fontFamily: HEADING_FONT }}
                      >
                        Buat kata sandi baru
                      </h2>
                      <p className="text-sm text-[#43474e]">
                        Gunakan kata sandi baru minimal 8 karakter dengan kombinasi huruf besar, huruf kecil, dan angka.
                      </p>
                    </div>

                    {errorMessage && (
                      <div
                        role="alert"
                        className="mb-5 flex items-start gap-3 rounded bg-[#ffdad6] p-3.5 text-[#93000a]"
                      >
                        <AlertCircle
                          className="mt-0.5 h-5 w-5 shrink-0 text-[#ba1a1a]"
                          aria-hidden="true"
                        />
                        <div className="flex-1 text-sm">
                          <p className="font-bold leading-tight text-[#ba1a1a]">
                            Gagal memperbarui kata sandi
                          </p>
                          <p className="mt-0.5 text-[#93000a]">{errorMessage}</p>
                        </div>
                        <button
                          type="button"
                          aria-label="Tutup pesan kesalahan"
                          onClick={() => setErrorMessage("")}
                          className="text-[#ba1a1a] hover:opacity-75 cursor-pointer"
                        >
                          <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="new-password-field"
                          className="flex items-center gap-1 text-sm font-medium text-[#121c2a]"
                        >
                          Kata sandi baru
                          <span className="text-[#ba1a1a]" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <div className="relative">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#43474e]">
                            <KeyRound className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <input
                            id="new-password-field"
                            name="newPassword"
                            type={showNew ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            onKeyDown={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                            onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                            onBlur={() => setCapsLock(false)}
                            placeholder="Minimal 8 karakter kombinasi"
                            className="h-11 w-full rounded border border-[#adc8f2] bg-white pl-11 pr-12 text-sm text-[#121c2a] shadow-xs transition-all duration-200 placeholder:text-[#74777f] focus:outline-none focus:ring-2 focus:ring-[#102e50]"
                          />
                          <button
                            type="button"
                            aria-label={
                              showNew ? "Sembunyikan kata sandi baru" : "Tampilkan kata sandi baru"
                            }
                            aria-pressed={showNew}
                            onClick={() => setShowNew((prev) => !prev)}
                            className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-[#43474e] hover:text-[#121c2a] cursor-pointer"
                          >
                            {showNew ? (
                              <EyeOff className="h-5 w-5" aria-hidden="true" />
                            ) : (
                              <Eye className="h-5 w-5" aria-hidden="true" />
                            )}
                          </button>
                        </div>

                        {newPassword.length > 0 && (
                          <div className="pt-1 space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-[#5b6675]">Kekuatan kata sandi</span>
                              <span className={`font-semibold ${evaluation.strength.textClass}`}>
                                {evaluation.strength.label}
                              </span>
                            </div>
                            <div className="flex h-1.5 w-full gap-1 overflow-hidden rounded-full bg-slate-100">
                              {[1, 2, 3, 4].map((step) => (
                                <div
                                  key={step}
                                  className={`h-full w-1/4 transition-all duration-300 ${
                                    evaluation.strength.score >= step
                                      ? evaluation.strength.barClass
                                      : "bg-transparent"
                                  }`}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label
                          htmlFor="confirm-password-field"
                          className="flex items-center gap-1 text-sm font-medium text-[#121c2a]"
                        >
                          Konfirmasi kata sandi baru
                          <span className="text-[#ba1a1a]" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <div className="relative">
                          <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#43474e]">
                            <Lock className="h-5 w-5" aria-hidden="true" />
                          </div>
                          <input
                            id="confirm-password-field"
                            name="confirmPassword"
                            type={showConfirm ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Ketik ulang kata sandi baru"
                            className="h-11 w-full rounded border border-[#adc8f2] bg-white pl-11 pr-12 text-sm text-[#121c2a] shadow-xs transition-all duration-200 placeholder:text-[#74777f] focus:outline-none focus:ring-2 focus:ring-[#102e50]"
                          />
                          <button
                            type="button"
                            aria-label={
                              showConfirm
                                ? "Sembunyikan konfirmasi kata sandi"
                                : "Tampilkan konfirmasi kata sandi"
                            }
                            aria-pressed={showConfirm}
                            onClick={() => setShowConfirm((prev) => !prev)}
                            className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-[#43474e] hover:text-[#121c2a] cursor-pointer"
                          >
                            {showConfirm ? (
                              <EyeOff className="h-5 w-5" aria-hidden="true" />
                            ) : (
                              <Eye className="h-5 w-5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                        {capsLock && (
                          <p role="status" className="text-xs font-medium text-[#805600]">
                            Caps Lock sedang aktif.
                          </p>
                        )}
                      </div>

                      <div className="rounded-lg border border-[#e1e6ed] bg-[#f8f9ff] p-3 text-xs space-y-1.5">
                        <p className="font-semibold text-[#102e50]">Kriteria keamanan:</p>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {[
                            { ok: evaluation.criteria.minLength, label: "Minimal 8 karakter" },
                            { ok: evaluation.criteria.hasUpperLower, label: "Huruf besar & kecil" },
                            { ok: evaluation.criteria.hasNumber, label: "Mengandung angka" },
                            { ok: evaluation.criteria.matchConfirm, label: "Konfirmasi cocok" },
                          ].map((item) => (
                            <div
                              key={item.label}
                              className={`flex items-center gap-1.5 transition-colors ${
                                item.ok ? "font-medium text-emerald-700" : "text-[#5b6675]"
                              }`}
                            >
                              <Check
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  item.ok ? "text-emerald-600" : "text-slate-300"
                                }`}
                                aria-hidden="true"
                              />
                              <span>{item.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={!evaluation.isValid || isSubmitting}
                        className="mt-1 flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded bg-[#102e50] px-6 text-sm font-semibold tracking-wide text-white shadow-sm transition-all duration-200 hover:bg-[#001934] disabled:cursor-not-allowed disabled:bg-[#102e50]/50 active:scale-[0.99]"
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2
                              className="h-4 w-4 animate-spin text-[#f2af3e]"
                              aria-hidden="true"
                            />
                            <span>Menyimpan kata sandi...</span>
                          </>
                        ) : (
                          <>
                            <span>Simpan kata sandi baru</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </>
                        )}
                      </button>

                      <a
                        href={loginHref}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded border border-[#c8d8f0] bg-white px-4 text-sm font-semibold text-[#102e50] transition-colors hover:bg-[#f0f4f8]"
                      >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                        <span>Kembali ke halaman masuk</span>
                      </a>
                    </form>
                  </motion.div>
                )}

                {viewState === "success" && (
                  <motion.div
                    key="reset-success"
                    initial={{ opacity: 0, x: slideOffset }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -slideOffset }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="space-y-5"
                  >
                    <motion.div
                      initial={{ scale: 0.85, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 280, damping: 22 }}
                      className="flex h-12 w-12 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700"
                    >
                      <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                    </motion.div>

                    <div className="space-y-2">
                      <h2
                        className="text-2xl font-bold text-[#102e50]"
                        style={{ fontFamily: HEADING_FONT }}
                      >
                        Kata sandi berhasil diperbarui
                      </h2>
                      <p className="text-sm leading-relaxed text-[#43474e]">
                        Kata sandi baru Anda sudah aktif, email konfirmasi telah dikirimkan, dan seluruh sesi lama di perangkat lain telah dihentikan demi keamanan.
                      </p>
                    </div>

                    <a
                      href={loginHref}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded bg-[#102e50] px-6 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[#001934]"
                    >
                      <span>Masuk sekarang</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </a>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <footer className="flex w-full flex-col items-center justify-between gap-3 border-t border-[#dee9fc] pt-3 text-xs text-[#43474e] sm:flex-row">
            <div className="text-center text-[#5b6675] sm:text-left">
              © PSPK • Pusat Studi Pendidikan dan Kebijakan
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
              <a className="transition-colors duration-150 hover:text-[#001934]" href="/bantuan#keamanan">
                Kebijakan privasi
              </a>
              <span className="text-[#c4c6cf]" aria-hidden="true">
                •
              </span>
              <a className="transition-colors duration-150 hover:text-[#001934]" href="/bantuan#keamanan">
                Protokol keamanan
              </a>
              <span className="text-[#c4c6cf]" aria-hidden="true">
                •
              </span>
              <a className="transition-colors duration-150 hover:text-[#001934]" href="/bantuan#kontak">
                Bantuan IT
              </a>
            </div>
          </footer>
        </main>
      </div>
    </MotionConfig>
  );
}
