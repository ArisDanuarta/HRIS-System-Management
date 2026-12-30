import nodemailer from "nodemailer";
import { recordEmailSendLog } from "@pspk/db";

export interface ResetEmailResult {
  success: boolean;
  simulated: boolean;
  message: string;
  error?: string;
}

export interface SendResetPasswordEmailParams {
  to: string;
  fullName: string;
  accountEmail: string;
  resetUrl: string;
}

export interface SendPasswordResetSuccessEmailParams {
  to: string;
  fullName: string;
  accountEmail: string;
  changedAt?: Date;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolveSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const port = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587;
  const user = process.env.SMTP_USER?.trim();
  const rawPass = process.env.SMTP_PASS?.trim();
  const pass = host && host.includes("gmail") && rawPass ? rawPass.replace(/\s+/g, "") : rawPass;
  const from = process.env.SMTP_FROM?.trim() || "PSPK Portal <no-reply@pspk.id>";

  return {
    host,
    port: Number.isNaN(port) ? 587 : port,
    user,
    pass,
    from,
    configured: Boolean(host && user && pass),
  };
}

function formatWibDateTime(date: Date): string {
  return date.toLocaleString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

async function deliverEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  source: "reset_password" | "password_reset_success";
  devSimulationLog: string;
}): Promise<ResetEmailResult> {
  const smtp = resolveSmtpConfig();

  if (smtp.configured && smtp.host && smtp.user && smtp.pass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: {
          user: smtp.user,
          pass: smtp.pass,
        },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });

      // Reset kata sandi (AUTH_CRITICAL) tidak pernah diblokir oleh kuota,
      // namun tetap dicatat ke penghitung rolling 24 jam bersama.
      await transporter.sendMail({
        from: smtp.from,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });

      await recordEmailSendLog({
        category: "AUTH_CRITICAL",
        source: params.source,
        recipientEmail: params.to,
        simulated: false,
      });

      return {
        success: true,
        simulated: false,
        message: "Email berhasil dikirim.",
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Kesalahan pengiriman SMTP";
      console.error("[AUTH EMAIL] Gagal mengirim email melalui SMTP:", errMsg);
      return {
        success: false,
        simulated: false,
        message: "Gagal mengirim email melalui SMTP.",
        error: errMsg,
      };
    }
  }

  if (process.env.NODE_ENV === "production") {
    console.error("[AUTH EMAIL] Konfigurasi SMTP belum lengkap di environment produksi.");
    return {
      success: false,
      simulated: false,
      message: "Layanan email SMTP belum dikonfigurasi di server.",
      error: "SMTP_UNCONFIGURED",
    };
  }

  console.log(params.devSimulationLog);
  return {
    success: true,
    simulated: true,
    message: "Pengiriman email disimulasikan pada log server development.",
  };
}

/**
 * Mengirimkan tautan atur ulang kata sandi (berlaku 1 jam, sekali pakai) ke alamat email pegawai.
 */
export async function sendResetPasswordEmail(
  params: SendResetPasswordEmailParams,
): Promise<ResetEmailResult> {
  const safeName = escapeHtml(params.fullName || "Rekan PSPK");
  const safeAccountEmail = escapeHtml(params.accountEmail);
  const safeUrl = escapeHtml(params.resetUrl);
  const safeTo = escapeHtml(params.to);

  const subject = "[PSPK Portal] Permintaan Atur Ulang Kata Sandi";

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Atur Ulang Kata Sandi PSPK</title>
</head>
<body style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;background-color:#f5f7fa;color:#1b2430;margin:0;padding:24px;line-height:1.6;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e1e6ed;overflow:hidden;">
    <div style="background-color:#102E50;padding:28px 24px;text-align:center;border-bottom:4px solid #F2AF3E;">
      <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">Pusat Studi Pendidikan dan Kebijakan</h1>
      <p style="margin:6px 0 0;color:#d6e0f0;font-size:12px;letter-spacing:0.6px;text-transform:uppercase;">Portal HRIS &amp; System Management</p>
    </div>
    <div style="padding:32px 28px;">
      <p style="font-size:16px;font-weight:600;color:#102E50;margin:0 0 12px;">Halo ${safeName},</p>
      <p style="font-size:14px;color:#334155;margin:0 0 18px;">
        Kami menerima permintaan untuk mengatur ulang kata sandi akun portal PSPK Anda (<strong>${safeAccountEmail}</strong>).
      </p>
      <div style="text-align:center;margin:26px 0;">
        <a href="${safeUrl}" style="display:inline-block;background-color:#102E50;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-weight:600;font-size:14px;">
          Atur Ulang Kata Sandi
        </a>
      </div>
      <p style="font-size:13px;color:#475569;margin:0 0 12px;">
        Tautan ini berlaku selama <strong>60 menit</strong> dan hanya dapat digunakan satu kali. Apabila tombol di atas tidak berfungsi, salin tautan berikut ke peramban Anda:
      </p>
      <p style="font-size:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px 12px;word-break:break-all;color:#102E50;margin:0 0 20px;">
        ${safeUrl}
      </p>
      <div style="background-color:#fffbeb;border-left:4px solid #F2AF3E;padding:12px 14px;border-radius:4px;font-size:13px;color:#78350f;">
        Jika Anda tidak merasa meminta pengaturan ulang kata sandi, abaikan email ini. Kata sandi akun Anda tidak berubah selama tautan di atas tidak dibuka.
      </div>
    </div>
    <div style="background-color:#f1f5f9;padding:18px 24px;text-align:center;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
      Dikirim otomatis ke ${safeTo} &bull; &copy; ${new Date().getFullYear()} Yayasan Pusat Studi Pendidikan dan Kebijakan (PSPK)
    </div>
  </div>
</body>
</html>`;

  const text = [
    `Halo ${params.fullName || "Rekan PSPK"},`,
    "",
    `Kami menerima permintaan atur ulang kata sandi untuk akun ${params.accountEmail}.`,
    "Buka tautan berikut dalam 60 menit ke depan (berlaku satu kali):",
    params.resetUrl,
    "",
    "Jika Anda tidak meminta pengaturan ulang kata sandi, abaikan email ini.",
  ].join("\n");

  const devSimulationLog = [
    "",
    "=== [SIMULASI EMAIL RESET KATA SANDI (SMTP BELUM DIKONFIGURASI)] ===",
    `Tujuan     : ${params.to}`,
    `Akun       : ${params.accountEmail}`,
    `Tautan     : ${params.resetUrl}`,
    "=====================================================================",
  ].join("\n");

  return deliverEmail({
    to: params.to,
    subject,
    html,
    text,
    source: "reset_password",
    devSimulationLog,
  });
}

/**
 * Mengirimkan email konfirmasi setelah kata sandi akun berhasil diatur ulang.
 */
export async function sendPasswordResetSuccessEmail(
  params: SendPasswordResetSuccessEmailParams,
): Promise<ResetEmailResult> {
  const changedAt = params.changedAt ?? new Date();
  const timeFormatted = formatWibDateTime(changedAt);
  const safeName = escapeHtml(params.fullName || "Rekan PSPK");
  const safeAccountEmail = escapeHtml(params.accountEmail);
  const safeTo = escapeHtml(params.to);

  const subject = "[PSPK Portal] Konfirmasi: Kata Sandi Anda Berhasil Diperbarui";

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Kata Sandi Diperbarui - PSPK</title>
</head>
<body style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;background-color:#f5f7fa;color:#1b2430;margin:0;padding:24px;line-height:1.6;">
  <div style="max-width:580px;margin:0 auto;background:#ffffff;border-radius:12px;border:1px solid #e1e6ed;overflow:hidden;">
    <div style="background-color:#102E50;padding:28px 24px;text-align:center;border-bottom:4px solid #10b981;">
      <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;">Pusat Studi Pendidikan dan Kebijakan</h1>
      <p style="margin:6px 0 0;color:#d6e0f0;font-size:12px;letter-spacing:0.6px;text-transform:uppercase;">Notifikasi Keamanan Akun Portal</p>
    </div>
    <div style="padding:32px 28px;">
      <p style="font-size:16px;font-weight:600;color:#102E50;margin:0 0 12px;">Halo ${safeName},</p>
      <p style="font-size:14px;color:#334155;margin:0 0 16px;">
        Kata sandi untuk akun portal PSPK Anda (<strong>${safeAccountEmail}</strong>) telah berhasil diatur ulang pada <strong>${escapeHtml(timeFormatted)} WIB</strong>. Seluruh sesi masuk pada perangkat lain telah dihentikan demi keamanan.
      </p>
      <div style="background-color:#fffbeb;border-left:4px solid #F2AF3E;padding:12px 14px;border-radius:4px;font-size:13px;color:#78350f;">
        Jika Anda tidak merasa melakukan perubahan ini, segera hubungi Administrator IT PSPK melalui <a href="mailto:it@pspk.id" style="color:#102E50;font-weight:700;">it@pspk.id</a>.
      </div>
    </div>
    <div style="background-color:#f1f5f9;padding:18px 24px;text-align:center;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
      Dikirim otomatis ke ${safeTo} &bull; &copy; ${new Date().getFullYear()} Yayasan Pusat Studi Pendidikan dan Kebijakan (PSPK)
    </div>
  </div>
</body>
</html>`;

  const text = [
    `Halo ${params.fullName || "Rekan PSPK"},`,
    "",
    `Kata sandi akun portal PSPK Anda (${params.accountEmail}) berhasil diperbarui pada ${timeFormatted} WIB.`,
    "Seluruh sesi aktif pada perangkat lain telah dicabut.",
    "",
    "Jika Anda tidak melakukan perubahan ini, segera hubungi it@pspk.id.",
  ].join("\n");

  const devSimulationLog = [
    "",
    "=== [SIMULASI EMAIL KONFIRMASI RESET KATA SANDI] ===",
    `Tujuan : ${params.to}`,
    `Akun   : ${params.accountEmail}`,
    `Waktu  : ${timeFormatted} WIB`,
    "===================================================",
  ].join("\n");

  return deliverEmail({
    to: params.to,
    subject,
    html,
    text,
    source: "password_reset_success",
    devSimulationLog,
  });
}
