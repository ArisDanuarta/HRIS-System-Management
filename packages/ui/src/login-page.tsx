"use client";

import React, { useState } from "react";
import {
  Users,
  ShieldCheck,
  HelpCircle,
  AlertCircle,
  X,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { PspkLoader, PspkLogo, PspkLockup } from "./pspk-logo";
import { resolveAppUrl } from "@pspk/shared";

export interface LoginErrorAction {
  label: string;
  switchToPortal?: "hris" | "sysmgmt";
  href?: string;
}

export interface LoginPageProps {
  currentApp: "hris" | "sysmgmt";
  hrisUrl?: string;
  sysmgmtUrl?: string;
  defaultEmail?: string;
  initialMode?: "login" | "forgot";
  onSubmit?: (data: {
    email: string;
    password: string;
    remember: boolean;
  }) => Promise<{ error?: string; action?: LoginErrorAction } | void>;
  onRequestPasswordReset?: (data: {
    email: string;
    redirectTo: string;
  }) => Promise<{ error?: string } | void>;
  onSuccess?: () => void;
  forgotPasswordHref?: string;
  helpHref?: string;
}

type PortalKey = "hris" | "sysmgmt";
type AuthViewMode = "login" | "forgot" | "forgot-sent";

// Warna dari Brand Guideline PSPK: primer #102e50 / #f2af3e, sekunder #0874aa.
// onDark = versi lebih terang dari warna aksen supaya terbaca di atas navy
// (guideline mengizinkan mengubah saturation/kecerahan warna yang sama).
const PORTALS: Record<
  PortalKey,
  {
    tabLabel: string;
    name: string;
    kicker: string;
    description: string;
    blurb: string;
    accent: string;
    onDark: string;
    pillBg: string;
    pillText: string;
  }
> = {
  hris: {
    tabLabel: "Portal HRIS",
    name: "HRIS",
    kicker: "Akses pegawai",
    description: "Gunakan akun email PSPK Anda untuk mengelola kehadiran, cuti, dan data kepegawaian.",
    blurb: "Portal internal pegawai PSPK untuk kehadiran, cuti, dan administrasi kepegawaian.",
    accent: "#f2af3e",
    onDark: "#f2af3e",
    pillBg: "#fef3c7",
    pillText: "#805600",
  },
  sysmgmt: {
    tabLabel: "System Management",
    name: "System Management",
    kicker: "Akses administrator",
    description: "Gunakan akun administrator Anda untuk mengelola pengguna, hak akses, dan aset lembaga.",
    blurb: "Portal administrator PSPK untuk pengguna, hak akses, perangkat, dan audit log.",
    accent: "#0874aa",
    onDark: "#8fd0ee",
    pillBg: "#dbeafe",
    pillText: "#0b4f73",
  },
};

// Judul memakai Lora (guideline). Muat font lewat next/font di layout dan
// sambungkan ke variabel --font-lora. Tanpa itu otomatis jatuh ke serif bawaan.
const HEADING_FONT = 'var(--font-lora, Lora, Georgia, "Times New Roman", serif)';

const RESET_RESEND_COOLDOWN_SEC = 60;

export function LoginPage({
  currentApp = "hris",
  hrisUrl,
  sysmgmtUrl,
  defaultEmail = "",
  initialMode = "login",
  onSubmit,
  onRequestPasswordReset,
  onSuccess,
  forgotPasswordHref = "/bantuan#lupa-password",
  helpHref = "/bantuan",
}: LoginPageProps) {
  const prefersReducedMotion = useReducedMotion();
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const [viewMode, setViewMode] = useState<AuthViewMode>(initialMode);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [forgotEmail, setForgotEmail] = useState(defaultEmail);
  const [forgotState, setForgotState] = useState<"idle" | "loading" | "error">("idle");
  const [forgotError, setForgotError] = useState("");
  const [sentToEmail, setSentToEmail] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  const effectiveHrisUrl = resolveAppUrl("hris", hrisUrl);
  const effectiveSysmgmtUrl = resolveAppUrl("sysmgmt", sysmgmtUrl);

  const getPortalLoginUrl = React.useCallback(
    (target: PortalKey) => {
      const base = target === "hris" ? effectiveHrisUrl : effectiveSysmgmtUrl;
      return `${base.replace(/\/+$/, "")}/login`;
    },
    [effectiveHrisUrl, effectiveSysmgmtUrl],
  );

  // Active portal tab state (enables instant animated sliding indicator)
  const [activeTab, setActiveTab] = useState<PortalKey>(currentApp);
  const [isSwitching, setIsSwitching] = useState(false);
  const [loaderVariant, setLoaderVariant] = useState<"draw" | "loop">("draw");

  const hasNavigatedRef = React.useRef(false);
  const lagTimerRef = React.useRef<NodeJS.Timeout | null>(null);
  const fallbackTimerRef = React.useRef<NodeJS.Timeout | null>(null);
  const holdTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  // Bersihkan semua timer saat unmount
  React.useEffect(() => {
    return () => {
      if (lagTimerRef.current) clearTimeout(lagTimerRef.current);
      if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    };
  }, []);

  React.useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendCooldown]);

  const triggerNavigation = React.useCallback((targetUrl: string) => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;

    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }

    // Eksekusi perpindahan halaman
    window.location.href = targetUrl;

    // Jika jaringan lambat / lag (halaman belum ter-unload setelah 800ms),
    // aktifkan animasi loop agar logo terus bergerak dan pengguna mengetahui sistem sedang menunggu server
    lagTimerRef.current = setTimeout(() => {
      setLoaderVariant("loop");
    }, 800);
  }, []);

  // Form states: "idle" | "loading" | "error"
  const [formState, setFormState] = useState<"idle" | "loading" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [errorAction, setErrorAction] = useState<LoginErrorAction | null>(null);

  const isHris = activeTab === "hris";
  const portal = PORTALS[activeTab];

  const handleSwitchPortal = (target: PortalKey) => {
    if (target === currentApp && !isSwitching) return;
    if (isSwitching) return;

    setActiveTab(target);
    setLoaderVariant("draw");
    setIsSwitching(true);
    hasNavigatedRef.current = false;

    const targetUrl = getPortalLoginUrl(target);

    // Cek preferensi pengguna untuk reduced-motion (animasi statis)
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion) {
      holdTimerRef.current = setTimeout(() => {
        triggerNavigation(targetUrl);
      }, 250);
      return;
    }

    // Fallback pengaman maksimal jika event animasi terhambat (misal tab tidak aktif di background):
    // Durasi draw normal ~1.46s, batas pengaman diset 2400ms
    fallbackTimerRef.current = setTimeout(() => {
      triggerNavigation(targetUrl);
    }, 2400);
  };

  const handleAnimationComplete = () => {
    if (hasNavigatedRef.current) return;

    const targetUrl = getPortalLoginUrl(activeTab);

    // Animasi gambar garis logo telah selesai 100% (keempat bentuk utuh sempurna).
    // Berikan jeda 180ms agar bentuk logo utuh terlihat sejenak sebelum browser berpindah halaman.
    holdTimerRef.current = setTimeout(() => {
      triggerNavigation(targetUrl);
    }, 180);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password || formState === "loading") return;

    setFormState("loading");
    setErrorMessage("");
    setErrorAction(null);

    if (onSubmit) {
      try {
        const result = await onSubmit({ email, password, remember });
        if (result && result.error) {
          setErrorMessage(result.error);
          setErrorAction(result.action ?? null);
          setFormState("error");
        } else {
          setFormState("idle");
          if (onSuccess) onSuccess();
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Gagal masuk ke sistem. Periksa koneksi internet Anda, lalu coba lagi.";
        setErrorMessage(msg);
        setErrorAction(null);
        setFormState("error");
      }
    }
  };

  const switchAuthMode = (target: AuthViewMode, direction: 1 | -1) => {
    setSlideDir(direction);
    if (target === "forgot") {
      setForgotEmail((prev) => (email.trim() ? email.trim() : prev));
      setForgotError("");
      setForgotState("idle");
      setFormState("idle");
    } else if (target === "login") {
      setErrorMessage("");
      setErrorAction(null);
      setFormState("idle");
      setForgotError("");
      setForgotState("idle");
    }
    setViewMode(target);
  };

  const submitForgotRequest = async (targetEmail: string) => {
    if (!onRequestPasswordReset || forgotState === "loading") return;

    const normalized = targetEmail.trim().toLowerCase();
    if (!normalized) {
      setForgotError("Masukkan alamat email akun yang terdaftar.");
      setForgotState("error");
      return;
    }

    setForgotState("loading");
    setForgotError("");

    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : (activeTab === "hris" ? effectiveHrisUrl : effectiveSysmgmtUrl).replace(/\/+$/, "");

    try {
      const result = await onRequestPasswordReset({
        email: normalized,
        redirectTo: `${origin}/reset-kata-sandi`,
      });

      if (result && result.error) {
        setForgotError(result.error);
        setForgotState("error");
        return;
      }

      setSentToEmail(normalized);
      setForgotState("idle");
      setResendCooldown(RESET_RESEND_COOLDOWN_SEC);
      switchAuthMode("forgot-sent", 1);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memproses permintaan atur ulang kata sandi. Periksa koneksi Anda, lalu coba lagi.";
      setForgotError(msg);
      setForgotState("error");
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitForgotRequest(forgotEmail);
  };

  const cardMotionOffset = prefersReducedMotion ? 0 : 18 * slideDir;
  const cardMotionExitOffset = prefersReducedMotion ? 0 : -18 * slideDir;

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex min-h-dvh w-full flex-col bg-[#f8f9ff] text-[#121c2a] antialiased selection:bg-[#f2af3e]/30 lg:h-dvh lg:overflow-hidden lg:flex-row">
      {/* Loading overlay animasi logo PSPK saat pengguna mengeklik tab perpindahan portal */}
      {isSwitching && (
        <PspkLoader
          fullScreen={true}
          variant={loaderVariant}
          onComplete={handleAnimationComplete}
          label={
            isHris ? "Beralih ke Portal HRIS..." : "Beralih ke Portal System Management..."
          }
        />
      )}

      {/* Progress bar tipis saat berpindah portal */}
      <div
        className={`pointer-events-none fixed left-0 right-0 top-0 z-50 h-1 overflow-hidden transition-opacity duration-300 ${
          isSwitching ? "opacity-100" : "opacity-0"
        }`}
        style={{ background: `linear-gradient(90deg, #102e50 0%, ${portal.accent} 100%)` }}
      >
        <div className="animate-shimmer-beam h-full w-full bg-white/40" />
      </div>

      {/* PANEL KIRI: identitas PSPK (hanya layar besar). Navy polos + logogram pudar. */}
      <aside
        className="relative hidden overflow-hidden bg-[#102e50] text-white lg:flex lg:h-full lg:w-[46%] lg:flex-col lg:justify-between lg:p-8 xl:p-10 shrink-0"
        style={{ backgroundColor: "#102e50", color: "#ffffff" }}
      >
        {/* Logogram besar sebagai watermark. Merakit sekali saat halaman dibuka. */}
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

        <div key={`copy-${activeTab}`} className="relative z-10 max-w-md animate-in fade-in duration-500">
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
            Equitable Education for{" "}
            <span style={{ color: "#f2af3e" }}>Every Child</span>
          </h1>
          <p className="text-xs sm:text-sm xl:text-[15px] leading-relaxed text-[#d6e0f0]">{portal.blurb}</p>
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

      {/* PANEL KANAN: area autentikasi */}
      <main className="flex flex-1 flex-col justify-between bg-[#f8f9ff] p-4 sm:p-6 lg:px-8 lg:py-4 xl:px-12 xl:py-5 lg:h-full lg:overflow-y-auto">
        {/* Header: pemilih portal + bantuan */}
        <div className="flex w-full items-center justify-between gap-4 pb-1 shrink-0">
          <div className="relative grid w-72 select-none grid-cols-2 rounded-xl border border-[#c8d8f0] bg-[#e6eeff]/90 p-1 sm:w-[330px]">
            {/* Penanda aktif yang bergeser */}
            <div
              className="pointer-events-none absolute bottom-1 top-1 w-[calc(50%-4px)] rounded-lg bg-[#102e50] shadow-[0_4px_12px_rgba(16,46,80,0.25)] transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
              style={{ left: isHris ? "4px" : "calc(50% + 0px)" }}
            />

            {/* HRIS Tab */}
            <button
              type="button"
              onClick={() => handleSwitchPortal("hris")}
              aria-pressed={isHris}
              className={`relative z-10 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors duration-200 ${
                isHris ? "text-white" : "text-[#43474e] hover:text-[#102e50]"
              }`}
              title="Masuk ke Portal HRIS"
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full bg-[#f2af3e] transition-all duration-300 ${
                  isHris ? "scale-100 opacity-100" : "scale-50 opacity-0"
                }`}
              />
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Portal HRIS</span>
            </button>

            {/* SysMgmt Tab */}
            <button
              type="button"
              onClick={() => handleSwitchPortal("sysmgmt")}
              aria-pressed={!isHris}
              className={`relative z-10 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors duration-200 ${
                !isHris ? "text-white" : "text-[#43474e] hover:text-[#102e50]"
              }`}
              title="Masuk ke System Management"
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full bg-[#8fd0ee] transition-all duration-300 ${
                  !isHris ? "scale-100 opacity-100" : "scale-50 opacity-0"
                }`}
              />
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">System Management</span>
            </button>
          </div>

          <a
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5b6675] transition-colors duration-200 hover:text-[#102e50] hover:underline"
            href={helpHref}
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Bantuan</span>
          </a>
        </div>

        {/* Kartu form */}
        <div className="mx-auto my-auto w-full max-w-md py-6">
          <div className="mb-7 flex justify-center">
            <PspkLockup variant="vertical" tone="color" size={84} />
          </div>

          <div
            className={`relative overflow-hidden rounded-xl border border-[#e6eeff] bg-white p-6 shadow-sm transition-transform duration-300 sm:p-8 ${
              isSwitching ? "scale-[0.985]" : "scale-100"
            }`}
          >
            <AnimatePresence mode="wait" initial={false}>
              {viewMode === "login" && (
                <motion.div
                  key="auth-login"
                  initial={{ opacity: 0, x: cardMotionOffset }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: cardMotionExitOffset }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="mb-6">
                    <span
                      className="mb-3 inline-block rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider transition-colors duration-300"
                      style={{ backgroundColor: portal.pillBg, color: portal.pillText }}
                    >
                      {portal.name}
                    </span>
                    <h2
                      className="mb-1 text-2xl font-bold text-[#102e50] sm:text-[28px]"
                      style={{ fontFamily: HEADING_FONT }}
                    >
                      Masuk ke {portal.name}
                    </h2>
                    <p className="text-sm text-[#43474e]">{portal.description}</p>
                  </div>

                  {/* Banner error */}
                  {formState === "error" && (
                    <div
                      role="alert"
                      className="mb-5 flex animate-in items-start gap-3 rounded bg-[#ffdad6] p-3.5 text-[#93000a] duration-300 fade-in slide-in-from-top-2"
                    >
                      <AlertCircle
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#ba1a1a]"
                        aria-hidden="true"
                      />
                      <div className="flex-1">
                        <p className="text-sm font-bold leading-tight text-[#ba1a1a]">
                          Autentikasi gagal
                        </p>
                        <p className="mt-0.5 text-sm text-[#93000a]">
                          {errorMessage || "Email atau kata sandi yang Anda masukkan tidak sesuai."}
                        </p>
                        {errorAction && (
                          <div className="mt-3">
                            <a
                              href={
                                errorAction.switchToPortal
                                  ? getPortalLoginUrl(errorAction.switchToPortal)
                                  : errorAction.href || getPortalLoginUrl("hris")
                              }
                              onClick={(e) => {
                                if (errorAction.switchToPortal) {
                                  e.preventDefault();
                                  handleSwitchPortal(errorAction.switchToPortal);
                                }
                              }}
                              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#102e50] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#001934] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102e50]"
                            >
                              <span>{errorAction.label}</span>
                              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label="Tutup pesan kesalahan"
                        className="text-[#ba1a1a] transition-opacity hover:opacity-75 cursor-pointer"
                        onClick={() => {
                          setErrorAction(null);
                          setFormState("idle");
                        }}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                    {/* Email */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          className="flex items-center gap-1 text-sm font-medium text-[#121c2a]"
                          htmlFor="email-field"
                        >
                          Alamat email
                          <span className="text-[#ba1a1a]" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <span className="text-[11px] text-[#74777f]">@pspk.id / email terdaftar</span>
                      </div>
                      <div className="relative">
                        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#43474e]">
                          <Mail className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <input
                          id="email-field"
                          name="email"
                          type="email"
                          required
                          autoComplete="username"
                          autoCapitalize="none"
                          spellCheck={false}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="nama@pspk.id atau email akun"
                          className="h-11 w-full rounded border border-[#adc8f2] bg-white pl-11 pr-4 text-sm text-[#121c2a] shadow-xs transition-all duration-200 placeholder:text-[#74777f] focus:outline-none focus:ring-2 focus:ring-[#102e50]"
                        />
                      </div>
                    </div>

                    {/* Kata sandi */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          className="flex items-center gap-1 text-sm font-medium text-[#121c2a]"
                          htmlFor="password-field"
                        >
                          Kata sandi
                          <span className="text-[#ba1a1a]" aria-hidden="true">
                            *
                          </span>
                        </label>
                        {onRequestPasswordReset ? (
                          <button
                            type="button"
                            onClick={() => switchAuthMode("forgot", 1)}
                            className="cursor-pointer rounded text-xs font-semibold text-[#805600] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#102e50]"
                          >
                            Lupa kata sandi?
                          </button>
                        ) : (
                          <a
                            className="text-xs font-semibold text-[#805600] hover:underline"
                            href={forgotPasswordHref}
                          >
                            Lupa kata sandi?
                          </a>
                        )}
                      </div>
                      <div className="relative">
                        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#43474e]">
                          <Lock className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <input
                          id="password-field"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          onKeyDown={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                          onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                          onBlur={() => setCapsLock(false)}
                          aria-describedby={capsLock ? "caps-hint" : undefined}
                          placeholder="Masukkan kata sandi"
                          className="h-11 w-full rounded border border-[#adc8f2] bg-white pl-11 pr-12 text-sm text-[#121c2a] shadow-xs transition-all duration-200 placeholder:text-[#74777f] focus:outline-none focus:ring-2 focus:ring-[#102e50]"
                        />
                        <button
                          id="toggle-password-btn"
                          type="button"
                          aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                          aria-pressed={showPassword}
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-[#43474e] transition-transform duration-150 hover:text-[#121c2a] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#102e50] active:scale-90"
                        >
                          {showPassword ? (
                            <EyeOff className="h-5 w-5" aria-hidden="true" />
                          ) : (
                            <Eye className="h-5 w-5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {capsLock && (
                        <p id="caps-hint" role="status" className="text-xs font-medium text-[#805600]">
                          Caps Lock sedang aktif.
                        </p>
                      )}
                    </div>

                    {/* Ingat saya */}
                    <div className="flex items-center justify-between pt-0.5">
                      <label className="flex cursor-pointer select-none items-center gap-2.5">
                        <input
                          id="remember-me"
                          name="remember"
                          type="checkbox"
                          checked={remember}
                          onChange={(e) => setRemember(e.target.checked)}
                          className="h-4 w-4 cursor-pointer rounded border-gray-300 transition-transform duration-150 focus:ring-[#f2af3e] active:scale-95"
                          style={{ accentColor: "#102e50" }}
                        />
                        <span className="text-sm text-[#121c2a]">Ingat saya di perangkat ini</span>
                      </label>
                      {remember && (
                        <span className="hidden text-[11px] text-[#74777f] sm:inline">Sesi 30 hari</span>
                      )}
                    </div>

                    {/* Tombol utama */}
                    {formState === "loading" ? (
                      <button
                        id="submit-btn-loading"
                        type="button"
                        disabled
                        className="mt-1 flex h-11 w-full cursor-wait items-center justify-center gap-3 rounded bg-[#102e50]/85 px-6 text-sm font-semibold tracking-wide text-white"
                      >
                        <Loader2 className="h-4 w-4 animate-spin text-[#f2af3e]" aria-hidden="true" />
                        <span>Memverifikasi...</span>
                      </button>
                    ) : (
                      <button
                        id="submit-btn-idle"
                        type="submit"
                        className="mt-1 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded bg-[#102e50] px-6 text-sm font-semibold tracking-wide text-white shadow-sm transition-all duration-200 hover:bg-[#001934] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#102e50] focus:ring-offset-2 active:scale-[0.99]"
                      >
                        <span>Masuk ke {portal.name}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </form>
                </motion.div>
              )}

              {viewMode === "forgot" && (
                <motion.div
                  key="auth-forgot"
                  initial={{ opacity: 0, x: cardMotionOffset }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: cardMotionExitOffset }}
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
                      Atur ulang kata sandi
                    </h2>
                    <p className="text-sm text-[#43474e]">
                      Masukkan alamat email akun Anda. Kami akan mengirimkan tautan pemulihan ke email resmi PSPK atau email pribadi yang terdaftar.
                    </p>
                  </div>

                  {forgotState === "error" && (
                    <div
                      role="alert"
                      className="mb-5 flex items-start gap-3 rounded bg-[#ffdad6] p-3.5 text-[#93000a]"
                    >
                      <AlertCircle
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#ba1a1a]"
                        aria-hidden="true"
                      />
                      <div className="flex-1">
                        <p className="text-sm font-bold leading-tight text-[#ba1a1a]">
                          Permintaan belum berhasil
                        </p>
                        <p className="mt-0.5 text-sm text-[#93000a]">{forgotError}</p>
                      </div>
                      <button
                        type="button"
                        aria-label="Tutup pesan kesalahan"
                        className="text-[#ba1a1a] transition-opacity hover:opacity-75 cursor-pointer"
                        onClick={() => setForgotState("idle")}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  <form className="flex flex-col gap-4" onSubmit={handleForgotSubmit}>
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          className="flex items-center gap-1 text-sm font-medium text-[#121c2a]"
                          htmlFor="forgot-email-field"
                        >
                          Alamat email terdaftar
                          <span className="text-[#ba1a1a]" aria-hidden="true">
                            *
                          </span>
                        </label>
                        <span className="text-[11px] text-[#74777f]">@pspk.id / email pribadi</span>
                      </div>
                      <div className="relative">
                        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-[#43474e]">
                          <Mail className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <input
                          id="forgot-email-field"
                          name="forgotEmail"
                          type="email"
                          required
                          autoComplete="email"
                          autoCapitalize="none"
                          spellCheck={false}
                          value={forgotEmail}
                          onChange={(e) => setForgotEmail(e.target.value)}
                          placeholder="nama@pspk.id atau email akun"
                          className="h-11 w-full rounded border border-[#adc8f2] bg-white pl-11 pr-4 text-sm text-[#121c2a] shadow-xs transition-all duration-200 placeholder:text-[#74777f] focus:outline-none focus:ring-2 focus:ring-[#102e50]"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={forgotState === "loading"}
                      className="mt-1 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded bg-[#102e50] px-6 text-sm font-semibold tracking-wide text-white shadow-sm transition-all duration-200 hover:bg-[#001934] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#102e50] focus:ring-offset-2 disabled:cursor-wait disabled:opacity-80 active:scale-[0.99]"
                    >
                      {forgotState === "loading" ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin text-[#f2af3e]" aria-hidden="true" />
                          <span>Mengirim tautan...</span>
                        </>
                      ) : (
                        <>
                          <span>Kirim tautan pemulihan</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={forgotState === "loading"}
                      onClick={() => switchAuthMode("login", -1)}
                      className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded border border-[#c8d8f0] bg-white px-4 text-sm font-semibold text-[#102e50] transition-colors hover:bg-[#f0f4f8] disabled:opacity-60"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Kembali ke halaman masuk</span>
                    </button>
                  </form>
                </motion.div>
              )}

              {viewMode === "forgot-sent" && (
                <motion.div
                  key="auth-forgot-sent"
                  initial={{ opacity: 0, x: cardMotionOffset }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: cardMotionExitOffset }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-5"
                >
                  <motion.div
                    initial={{ scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 280, damping: 22 }}
                    className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200"
                  >
                    <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                  </motion.div>

                  <div className="space-y-2">
                    <h2
                      className="text-2xl font-bold text-[#102e50]"
                      style={{ fontFamily: HEADING_FONT }}
                    >
                      Periksa kotak masuk Anda
                    </h2>
                    <p className="text-sm leading-relaxed text-[#43474e]">
                      Jika alamat <strong className="text-[#121c2a]">{sentToEmail}</strong> terdaftar dan aktif, tautan atur ulang kata sandi telah kami kirimkan. Tautan berlaku selama 60 menit.
                    </p>
                  </div>

                  <div className="rounded-lg border border-[#dee9fc] bg-[#f8f9ff] p-3.5 text-xs leading-relaxed text-[#43474e] space-y-1">
                    <p className="font-semibold text-[#102e50]">Belum menemukan emailnya?</p>
                    <p>
                      Periksa folder spam atau promosi. Jika akun Anda belum terhubung dengan email aktif, hubungi Admin IT melalui halaman Bantuan.
                    </p>
                  </div>

                  {forgotState === "error" && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded bg-[#ffdad6] p-3 text-xs text-[#93000a]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#ba1a1a]" aria-hidden="true" />
                      <span>{forgotError}</span>
                    </div>
                  )}

                  <div className="flex flex-col gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={resendCooldown > 0 || forgotState === "loading"}
                      onClick={() => void submitForgotRequest(sentToEmail)}
                      className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded bg-[#102e50] px-4 text-sm font-semibold text-white transition-all hover:bg-[#001934] disabled:cursor-not-allowed disabled:bg-[#102e50]/55"
                    >
                      {forgotState === "loading" ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin text-[#f2af3e]" aria-hidden="true" />
                          <span>Mengirim ulang...</span>
                        </>
                      ) : (
                        <>
                          <RefreshCw className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {resendCooldown > 0
                              ? `Kirim ulang dalam ${resendCooldown} detik`
                              : "Kirim ulang tautan"}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => switchAuthMode("login", -1)}
                      className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded border border-[#c8d8f0] bg-white px-4 text-sm font-semibold text-[#102e50] transition-colors hover:bg-[#f0f4f8]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      <span>Kembali ke halaman masuk</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Footer */}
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