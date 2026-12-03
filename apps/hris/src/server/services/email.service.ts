import nodemailer from "nodemailer";
import { formatDateTime } from "@pspk/shared";
import type { TalentEmailReplyMode } from "../../lib/recruitment-constants";

export interface SendCredentialsEmailParams {
  to: string;
  fullName: string;
  workEmail: string;
  temporaryPassword: string;
  roleName: string;
  loginUrl?: string;
}

export interface EmailSendResult {
  success: boolean;
  simulated: boolean;
  message: string;
  error?: string;
}

/**
 * Mengirimkan informasi akun & kredensial login pertama ke email pribadi karyawan baru.
 * Jika variabel environment SMTP belum dikonfigurasi, pengiriman akan disimulasikan dan dicatat di server log.
 */
export async function sendEmployeeCredentialsEmail(
  params: SendCredentialsEmailParams,
): Promise<EmailSendResult> {
  const { to, fullName, workEmail, temporaryPassword, roleName } = params;
  const baseHrisUrl =
    process.env.HRIS_URL ||
    process.env.NEXT_PUBLIC_HRIS_URL ||
    (process.env.NODE_ENV === "production"
      ? "https://hris.pspk.id"
      : "http://localhost:3001");
  const loginUrl =
    params.loginUrl || `${baseHrisUrl.replace(/\/+$/, "")}/login`;

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPort = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587;
  const smtpUser = process.env.SMTP_USER?.trim();
  const rawSmtpPass = process.env.SMTP_PASS?.trim();
  // Khusus Gmail App Password: jika terdapat spasi pemisah per 4 huruf, hilangkan spasi agar aman
  const smtpPass =
    smtpHost && smtpHost.includes("gmail") && rawSmtpPass
      ? rawSmtpPass.replace(/\s+/g, "")
      : rawSmtpPass;
  const smtpFrom = process.env.SMTP_FROM?.trim() || "PSPK Notification <no-reply@pspk.id>";

  const emailSubject = `[PSPK HRIS] Informasi Akun & Kredensial Akses Portal Pegawai - ${fullName}`;

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Kredensial Akun Portal PSPK</title>
      <style>
        body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; line-height: 1.6; }
        .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
        .header { background-color: #102E50; padding: 28px 24px; text-align: center; border-bottom: 4px solid #F2AF3E; }
        .header h1 { margin: 0; color: #ffffff; font-size: 20px; font-weight: 700; letter-spacing: 0.5px; }
        .header p { margin: 6px 0 0 0; color: #94a3b8; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; }
        .content { padding: 32px 28px; }
        .greeting { font-size: 16px; font-weight: 600; color: #102E50; margin-bottom: 12px; }
        .card { background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 20px; margin: 20px 0; }
        .card-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 14px; }
        .card-row:last-child { border-bottom: none; }
        .card-label { font-weight: 600; color: #475569; width: 40%; }
        .card-value { font-family: 'SFMono-Regular', Consolas, Monaco, monospace; color: #0f172a; font-weight: 600; width: 60%; word-break: break-all; }
        .password-badge { display: inline-block; background-color: #fef3c7; color: #92400e; padding: 3px 8px; border-radius: 4px; font-size: 14px; border: 1px solid #fde68a; }
        .btn-wrapper { text-align: center; margin: 28px 0; }
        .btn { display: inline-block; background-color: #102E50; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 6px; font-weight: 600; font-size: 14px; box-shadow: 0 2px 4px rgba(16,46,80,0.2); }
        .warning { background-color: #fffbeb; border-left: 4px solid #f59e0b; padding: 12px 16px; border-radius: 4px; font-size: 13px; color: #78350f; margin-top: 20px; }
        .footer { background-color: #f1f5f9; padding: 20px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Pusat Studi Pendidikan dan Kebijakan</h1>
          <p>Portal Sistem HRIS & Manajemen Organisasi</p>
        </div>
        <div class="content">
          <div class="greeting">Halo ${fullName},</div>
          <p style="font-size: 14px; color: #334155; margin: 0 0 16px 0;">
            Selamat bergabung di tim PSPK! Akun akses resmi Anda ke dalam <strong>Portal HRIS PSPK</strong> telah berhasil dibuat oleh Administrator HR.
          </p>

          <div class="card">
            <div style="font-size: 13px; font-weight: 700; color: #102E50; margin-bottom: 12px; text-transform: uppercase; letter-spacing: 0.5px;">
              Informasi Kredensial Login
            </div>
            <div class="card-row">
              <span class="card-label">Email Login Kantor</span>
              <span class="card-value">${workEmail}</span>
            </div>
            <div class="card-row">
              <span class="card-label">Kata Sandi Sementara</span>
              <span class="card-value"><span class="password-badge">${temporaryPassword}</span></span>
            </div>
            <div class="card-row">
              <span class="card-label">Hak Akses (Role)</span>
              <span class="card-value">${roleName}</span>
            </div>
            <div class="card-row">
              <span class="card-label">Halaman Masuk</span>
              <span class="card-value"><a href="${loginUrl}" style="color: #102E50;">${loginUrl}</a></span>
            </div>
          </div>

          <div class="btn-wrapper">
            <a href="${loginUrl}" class="btn" target="_blank">Masuk ke Portal HRIS</a>
          </div>

          <div class="warning">
            <strong>Penting &amp; Wajib:</strong> Kata sandi di atas bersifat sementara. Demi keamanan data dan akun Anda, saat pertama kali masuk ke sistem, Anda akan otomatis diarahkan untuk mengganti kata sandi sementara ini dengan kata sandi baru pilihan Anda sebelum dapat mengakses dashboard. Jangan membagikan kata sandi ini kepada pihak lain.
          </div>
        </div>
        <div class="footer">
          <p style="margin: 0 0 4px 0;">Email ini dikirim secara otomatis oleh Sistem HRIS PSPK.</p>
          <p style="margin: 0;">&copy; ${new Date().getFullYear()} Yayasan Pusat Studi Pendidikan dan Kebijakan (PSPK).</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const textContent = `
Halo ${fullName},

Selamat bergabung di tim PSPK! Akun akses resmi Anda ke dalam Portal HRIS PSPK telah berhasil dibuat.

Kredensial Login Anda:
- Email Login Portal: ${workEmail}
- Kata Sandi Sementara: ${temporaryPassword}
- Hak Akses (Role): ${roleName}
- Tautan Masuk: ${loginUrl}

Penting & Wajib: Kata sandi di atas bersifat sementara. Demi keamanan data dan akun Anda, saat pertama kali masuk ke sistem, Anda akan otomatis diarahkan untuk membuat kata sandi baru pribadi sebelum dapat mengakses dashboard.

---
Sistem HRIS PSPK
Pusat Studi Pendidikan dan Kebijakan
  `.trim();

  // Jika SMTP dikonfigurasi, kirim email sungguhan
  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: smtpFrom,
        to,
        subject: emailSubject,
        text: textContent,
        html: htmlContent,
        headers: {
          "Auto-Submitted": "auto-generated",
          "X-Auto-Response-Suppress": "OOF, AutoReply",
          "X-Mailer": "PSPK-HRIS-Mailer",
        },
      });

      return {
        success: true,
        simulated: false,
        message: `Email kredensial berhasil dikirim ke ${to}`,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Kesalahan pengiriman SMTP";
      console.error("[EMAIL SERVICE] Gagal mengirim email kredensial via SMTP:", err);
      return {
        success: false,
        simulated: false,
        message: `Gagal mengirim email via SMTP: ${errorMsg}`,
        error: errorMsg,
      };
    }
  }

  // Fallback simulasi jika SMTP belum dikonfigurasi
  console.log(`
================================================================================
📧 [SIMULASI PENGIRIMAN EMAIL KREDENSIAL HRIS PSPK]
--------------------------------------------------------------------------------
Kepada (Email Pribadi) : ${to}
Nama Pegawai           : ${fullName}
Email Login Portal     : ${workEmail}
Kata Sandi Sementara   : ${temporaryPassword}
Peran Sistem (Role)    : ${roleName}
Tautan Login           : ${loginUrl}
Catatan                : SMTP_HOST belum dikonfigurasi di file .env.
                         Email ini disimulasikan dan kredensial tampil di layar Admin HR.
================================================================================
  `);

  return {
    success: true,
    simulated: true,
    message: `Informasi akun disimulasikan ke log server (SMTP belum dikonfigurasi di server).`,
  };
}

export interface SendPasswordChangedNotificationParams {
  to: string; // Email pribadi pegawai
  fullName: string;
  workEmail: string;
  changedAt?: Date;
}

/**
 * Mengirimkan email konfirmasi keamanan ke surel pribadi setelah kata sandi berhasil diperbarui.
 */
export async function sendPasswordChangedConfirmationEmail(
  params: SendPasswordChangedNotificationParams,
): Promise<EmailSendResult> {
  const { to, fullName, workEmail } = params;
  const changedAt = params.changedAt || new Date();
  const timeFormatted = formatDateTime(changedAt);

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPort = process.env.SMTP_PORT ? parseInt(process.env.SMTP_PORT, 10) : 587;
  const smtpUser = process.env.SMTP_USER?.trim();
  const rawSmtpPass = process.env.SMTP_PASS?.trim();
  const smtpPass =
    smtpHost && smtpHost.includes("gmail") && rawSmtpPass
      ? rawSmtpPass.replace(/\s+/g, "")
      : rawSmtpPass;
  const smtpFrom = process.env.SMTP_FROM?.trim() || "PSPK HRIS <noreply@pspk.id>";

  const emailSubject = `[PSPK HRIS] Keamanan Akun: Kata Sandi Anda Berhasil Diperbarui - ${fullName}`;

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Keamanan Akun PSPK</title>
      <style>
        body { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; line-height: 1.6; }
        .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05); }
        .header { background-color: #102E50; padding: 28px 24px; text-align: center; border-bottom: 4px solid #10b981; }
        .header h1 { margin: 0; color: #ffffff; font-size: 20px; font-weight: 700; letter-spacing: 0.5px; }
        .header p { margin: 6px 0 0 0; color: #94a3b8; font-size: 12px; text-transform: uppercase; letter-spacing: 1px; }
        .content { padding: 32px 28px; }
        .greeting { font-size: 16px; font-weight: 600; color: #102E50; margin-bottom: 12px; }
        .badge-success { display: inline-block; background-color: #d1fae5; color: #065f46; font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 6px; text-transform: uppercase; margin-bottom: 12px; }
        .card { background-color: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 20px; margin: 20px 0; }
        .card-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #e2e8f0; font-size: 14px; }
        .card-row:last-child { border-bottom: none; }
        .card-label { font-weight: 600; color: #475569; width: 40%; }
        .card-value { font-family: 'SFMono-Regular', Consolas, Monaco, monospace; color: #0f172a; font-weight: 600; width: 60%; word-break: break-all; }
        .warning { background-color: #fffbeb; border-left: 4px solid #f59e0b; padding: 14px 16px; border-radius: 4px; font-size: 13px; color: #78350f; margin-top: 24px; }
        .footer { background-color: #f1f5f9; padding: 20px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>Pusat Studi Pendidikan dan Kebijakan</h1>
          <p>Notifikasi Keamanan Akun Portal PSPK</p>
        </div>
        <div class="content">
          <span class="badge-success">Kata Sandi Berhasil Diperbarui</span>
          <div class="greeting">Halo ${fullName},</div>
          <p style="font-size: 14px; color: #334155; margin: 0 0 16px 0;">
            Pemberitahuan keamanan: Kata sandi untuk akun Portal HRIS resmi Anda telah berhasil diubah dan diperbarui. Akun Anda kini telah aktif dengan kata sandi baru pilihan Anda.
          </p>

          <div class="card">
            <div style="font-size: 13px; font-weight: 700; color: #102E50; margin-bottom: 12px; text-transform: uppercase; letter-spacing: 0.5px;">
              Rincian Aktivitas Akun
            </div>
            <div class="card-row">
              <span class="card-label">Email Akun Kantor</span>
              <span class="card-value">${workEmail}</span>
            </div>
            <div class="card-row">
              <span class="card-label">Waktu Perubahan</span>
              <span class="card-value">${timeFormatted} WIB</span>
            </div>
            <div class="card-row">
              <span class="card-label">Tujuan Notifikasi</span>
              <span class="card-value">${to}</span>
            </div>
          </div>

          <div class="warning">
            <strong>Keamanan Akun:</strong> Jika Anda yang melakukan perubahan ini, Anda dapat mengabaikan email ini. Namun, jika Anda <strong>merasa tidak pernah melakukan perubahan kata sandi ini</strong>, segera amankan akun Anda atau hubungi Administrator IT PSPK melalui surel <a href="mailto:it@pspk.id" style="color: #102E50; font-weight: bold;">it@pspk.id</a>.
          </div>
        </div>
        <div class="footer">
          <p style="margin: 0 0 4px 0;">Email notifikasi ini dikirimkan otomatis ke surel pribadi pegawai untuk tujuan verifikasi keamanan.</p>
          <p style="margin: 0;">&copy; ${new Date().getFullYear()} Yayasan Pusat Studi Pendidikan dan Kebijakan (PSPK).</p>
        </div>
      </div>
    </body>
    </html>
  `;

  const textContent = `
Halo ${fullName},

Pemberitahuan keamanan: Kata sandi untuk akun Portal HRIS resmi Anda (${workEmail}) telah berhasil diperbarui pada ${timeFormatted} WIB.

Rincian:
- Akun Portal HRIS: ${workEmail}
- Waktu: ${timeFormatted} WIB
- Dikirimkan ke: ${to} (Email Pribadi)

Penting: Jika Anda yang melakukan perubahan ini, Anda dapat mengabaikan email ini. Namun, jika Anda TIDAK merasa melakukan perubahan kata sandi ini, segera hubungi Administrator IT PSPK melalui surel it@pspk.id.

---
Sistem HRIS PSPK
Pusat Studi Pendidikan dan Kebijakan
  `.trim();

  // Jika SMTP dikonfigurasi, kirim email sungguhan
  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: smtpFrom,
        to,
        subject: emailSubject,
        text: textContent,
        html: htmlContent,
        headers: {
          "Auto-Submitted": "auto-generated",
          "X-Auto-Response-Suppress": "OOF, AutoReply",
          "X-Mailer": "PSPK-HRIS-Mailer",
        },
      });

      return {
        success: true,
        simulated: false,
        message: `Email konfirmasi kata sandi berhasil dikirim ke email pribadi: ${to}`,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Kesalahan pengiriman SMTP";
      console.error("[EMAIL SERVICE] Gagal mengirim konfirmasi kata sandi via SMTP:", err);
      return {
        success: false,
        simulated: false,
        message: `Gagal mengirim email via SMTP: ${errorMsg}`,
        error: errorMsg,
      };
    }
  }

  // Fallback simulasi jika SMTP belum dikonfigurasi
  console.log(`
================================================================================
📧 [SIMULASI PENGIRIMAN KONFIRMASI GANTI PASSWORD HRIS PSPK]
--------------------------------------------------------------------------------
Kepada (Email Pribadi) : ${to}
Nama Pegawai           : ${fullName}
Email Akun Portal      : ${workEmail}
Waktu Perubahan        : ${timeFormatted} WIB
Catatan                : SMTP_HOST belum dikonfigurasi di file .env.
                         Email ini disimulasikan ke log server.
================================================================================
  `);

  return {
    success: true,
    simulated: true,
    message: `Konfirmasi ganti kata sandi disimulasikan ke log server (SMTP belum dikonfigurasi).`,
  };
}

export interface SendTalentOutreachEmailParams {
  to: string;
  candidateName: string;
  subject: string;
  bodyText: string;
  replyToMode?: TalentEmailReplyMode;
  replyTo?: string;
  senderName?: string;
}

function escapeHtmlBasic(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractEmailAddress(headerOrEmail: string): string {
  const match = headerOrEmail.match(/<([^>]+)>/);
  return (match?.[1] || headerOrEmail).trim();
}

/**
 * Mengirimkan email komunikasi rekrutmen / CV Vault ke pelamar.
 * Menggunakan akun SMTP standar (no-reply@pspk.id) atau SMTP HR khusus bila dikonfigurasi,
 * serta mengatur header Reply-To dan kotak informasi balasan sesuai mode pilihan HR.
 */
export async function sendTalentOutreachEmail(
  params: SendTalentOutreachEmailParams,
): Promise<EmailSendResult> {
  const {
    to,
    candidateName,
    subject,
    bodyText,
    replyToMode = "SENDER_PERSONAL",
    replyTo,
    senderName,
  } = params;

  const useDedicatedHrSmtp =
    replyToMode === "ORGANIZATION_HR" &&
    Boolean(process.env.SMTP_HR_HOST?.trim() || process.env.SMTP_HOST?.trim()) &&
    Boolean(process.env.SMTP_HR_USER?.trim()) &&
    Boolean(process.env.SMTP_HR_PASS?.trim());

  const smtpHost = useDedicatedHrSmtp
    ? (process.env.SMTP_HR_HOST?.trim() || process.env.SMTP_HOST?.trim())
    : process.env.SMTP_HOST?.trim();
  const smtpPort = useDedicatedHrSmtp && process.env.SMTP_HR_PORT
    ? parseInt(process.env.SMTP_HR_PORT, 10)
    : process.env.SMTP_PORT
      ? parseInt(process.env.SMTP_PORT, 10)
      : 587;
  const smtpUser = useDedicatedHrSmtp
    ? process.env.SMTP_HR_USER?.trim()
    : process.env.SMTP_USER?.trim();
  const rawSmtpPass = useDedicatedHrSmtp
    ? process.env.SMTP_HR_PASS?.trim()
    : process.env.SMTP_PASS?.trim();
  const smtpPass =
    smtpHost && smtpHost.includes("gmail") && rawSmtpPass
      ? rawSmtpPass.replace(/\s+/g, "")
      : rawSmtpPass;

  const baseFrom = useDedicatedHrSmtp
    ? process.env.SMTP_HR_FROM?.trim() ||
      `Tim HR PSPK <${smtpUser || "hr@pspk.id"}>`
    : process.env.SMTP_FROM?.trim() || "PSPK HRIS Notification <no-reply@pspk.id>";

  const fromEmailAddr = extractEmailAddress(baseFrom) || "no-reply@pspk.id";
  const cleanDisplayName = (
    replyToMode === "ORGANIZATION_HR"
      ? "Tim Rekrutmen & HR PSPK"
      : replyToMode === "NO_REPLY"
        ? "PSPK Rekrutmen"
        : senderName
          ? `${senderName.replace(/[\r\n"\\<>]/g, "").trim()} - PSPK`
          : "Tim HR PSPK"
  ).trim();
  const fromHeader = `"${cleanDisplayName}" <${fromEmailAddr}>`;

  const cleanReplyEmail = replyTo?.trim();
  let effectiveReplyToHeader: string | undefined;
  let replyNoticeHtml = "";
  let replyNoticeText = "";

  if (replyToMode === "NO_REPLY") {
    effectiveReplyToHeader = `"PSPK Rekrutmen (No Reply)" <${fromEmailAddr}>`;
    replyNoticeHtml = `
      <div style="margin-top:22px;padding:12px 14px;border-radius:8px;background-color:#f8fafc;border:1px solid #cbd5e1;font-size:12.5px;color:#475569;line-height:1.5;">
        <strong>Pemberitahuan:</strong> Email ini dikirimkan satu arah oleh sistem resmi PSPK (${escapeHtmlBasic(fromEmailAddr)}). Mohon tidak membalas langsung ke alamat email ini.
      </div>
    `;
    replyNoticeText = `\n\nPemberitahuan: Email ini bersifat satu arah (${fromEmailAddr}). Mohon tidak membalas langsung ke alamat ini.`;
  } else if (replyToMode === "ORGANIZATION_HR") {
    const hrEmail = cleanReplyEmail || "hr@pspk.id";
    effectiveReplyToHeader = `"Tim People & Culture (HR) PSPK" <${hrEmail}>`;
    replyNoticeHtml = `
      <div style="margin-top:22px;padding:12px 14px;border-radius:8px;background-color:#f0fdf4;border:1px solid #bbf7d0;font-size:12.5px;color:#166534;line-height:1.5;">
        <strong>Balasan &amp; Pertanyaan:</strong> Silakan balas langsung (<em>Reply</em>) email ini untuk terhubung dengan <strong>Tim HR PSPK</strong> (${escapeHtmlBasic(hrEmail)}).
      </div>
    `;
    replyNoticeText = `\n\nBalasan & Pertanyaan: Silakan balas langsung email ini untuk terhubung dengan Tim HR PSPK (${hrEmail}).`;
  } else if (cleanReplyEmail) {
    effectiveReplyToHeader = `"${cleanDisplayName}" <${cleanReplyEmail}>`;
    replyNoticeHtml = `
      <div style="margin-top:22px;padding:12px 14px;border-radius:8px;background-color:#f0fdf4;border:1px solid #bbf7d0;font-size:12.5px;color:#166534;line-height:1.5;">
        <strong>Balasan &amp; Pertanyaan:</strong> Silakan balas langsung (<em>Reply</em>) email ini untuk terhubung dengan <strong>${escapeHtmlBasic(senderName || "Tim PSPK")}</strong> (${escapeHtmlBasic(cleanReplyEmail)}).
      </div>
    `;
    replyNoticeText = `\n\nBalasan & Pertanyaan: Silakan balas langsung email ini untuk terhubung dengan ${senderName || "Tim PSPK"} (${cleanReplyEmail}).`;
  }

  const paragraphsHtml = bodyText
    .split(/\n{2,}/)
    .map(
      (block) =>
        `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.65;color:#1e293b;">${escapeHtmlBasic(block).replace(/\n/g, "<br/>")}</p>`,
    )
    .join("");

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${escapeHtmlBasic(subject)}</title>
    </head>
    <body style="font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;background-color:#f8fafc;color:#1e293b;margin:0;padding:20px;">
      <div style="max-width:600px;margin:0 auto;background-color:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
        <div style="background-color:#102E50;padding:22px 24px;border-bottom:4px solid #F2AF3E;">
          <div style="color:#ffffff;font-size:17px;font-weight:700;margin:0;">Pusat Studi Pendidikan dan Kebijakan (PSPK)</div>
          <div style="color:#cbd5e1;font-size:12px;margin-top:4px;">Tim Rekrutmen &amp; Operasional SDM</div>
        </div>
        <div style="padding:28px 24px;">
          ${paragraphsHtml}
          ${replyNoticeHtml}
        </div>
        <div style="background-color:#f1f5f9;padding:16px 24px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;">
          Email ini dikirim kepada ${escapeHtmlBasic(candidateName)} oleh Sistem Rekrutmen PSPK (${escapeHtmlBasic(fromEmailAddr)}).
        </div>
      </div>
    </body>
    </html>
  `;

  const finalPlainText = `${bodyText}${replyNoticeText}`;

  if (smtpHost && smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: fromHeader,
        to,
        ...(effectiveReplyToHeader ? { replyTo: effectiveReplyToHeader } : {}),
        subject,
        text: finalPlainText,
        html: htmlContent,
        headers: {
          "X-Mailer": "PSPK-HRIS-TalentMailer",
          ...(replyToMode === "NO_REPLY"
            ? {
                "Auto-Submitted": "auto-generated",
                "X-Auto-Response-Suppress": "OOF, AutoReply",
              }
            : {}),
        },
      });

      return {
        success: true,
        simulated: false,
        message: `Email berhasil dikirim ke ${to}.`,
      };
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Kesalahan pengiriman SMTP";
      console.error("[EMAIL SERVICE] Gagal mengirim email ke pelamar via SMTP:", err);
      return {
        success: false,
        simulated: false,
        message: `Gagal mengirim email via SMTP: ${errorMsg}`,
        error: errorMsg,
      };
    }
  }

  console.log(`
================================================================================
📧 [SIMULASI EMAIL CV VAULT / REKRUTMEN PSPK]
--------------------------------------------------------------------------------
Dari     : ${fromHeader}
Balas Ke : ${effectiveReplyToHeader || "-"} (Mode: ${replyToMode})
Kepada   : ${candidateName} <${to}>
Subjek   : ${subject}
Isi      :
${finalPlainText}
================================================================================
  `);

  return {
    success: true,
    simulated: true,
    message: "Email disimulasikan ke log server (SMTP belum dikonfigurasi).",
  };
}
