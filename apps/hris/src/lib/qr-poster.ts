"use client";

import QRCode from "qrcode";
import { PSPK_LOGO_SHAPES, PSPK_WORDMARK_PATHS } from "@pspk/ui";

export interface RecruitmentQrPosterOptions {
  applyUrl: string;
  title: string;
  departmentName?: string | null;
  employmentType?: string | null;
  location?: string | null;
  closesAt?: Date | string | null;
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawPspkMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  whiteMode = false,
) {
  ctx.save();
  ctx.translate(x, y);
  const scale = size / 1000;
  ctx.scale(scale, scale);
  ctx.lineWidth = 42;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const shape of PSPK_LOGO_SHAPES) {
    ctx.strokeStyle = whiteMode ? "#FFFFFF" : shape.stroke;
    ctx.stroke(new Path2D(shape.d));
  }
  ctx.restore();
}

function drawPspkHorizontalLockup(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  markSize: number,
  whiteMode = true,
) {
  const INK_H = 0.692;
  const INK_LEFT = 0.121;
  const INK_RIGHT_PAD = 0.129;
  const INK_CENTER_SHIFT = 0.05;

  const inkHeight = INK_H * markSize;
  const textHeight = 0.74 * inkHeight;
  const gap = 0.22 * inkHeight;

  const markX = x - INK_LEFT * markSize;
  drawPspkMark(ctx, markX, y, markSize, whiteMode);

  const wordmarkX = markX + markSize + (gap - INK_RIGHT_PAD * markSize);
  const wordmarkY = y + (markSize - textHeight) / 2 - INK_CENTER_SHIFT * markSize;
  const scale = textHeight / 172.8;

  ctx.save();
  ctx.translate(wordmarkX, wordmarkY + 71.2 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = whiteMode ? "#FFFFFF" : "#102C4C";
  ctx.fill(new Path2D(PSPK_WORDMARK_PATHS.horizontal.d));
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  } else if (current && lines.length === maxLines) {
    let last = lines[maxLines - 1] || "";
    while (last.length > 3 && ctx.measureText(`${last}...`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[maxLines - 1] = `${last}...`;
  }

  return lines;
}

function formatDeadlineId(closesAt?: Date | string | null): string | null {
  if (!closesAt) return null;
  const d = new Date(closesAt);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

function getFontFamily(kind: "heading" | "body" | "mono"): string {
  if (kind === "heading") {
    return '"Lora", Georgia, "Times New Roman", serif';
  }
  if (kind === "mono") {
    return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  }
  return '"Rubik", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
}

/**
 * Membuat QR Code bermerek PSPK resolusi tinggi (PNG data URL)
 * dengan modul Navy #102E50 dan emblem 4-warna resmi di tengah (Error Correction H).
 */
export async function generateBrandedQrDataUrl(
  applyUrl: string,
  size = 1024,
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  await QRCode.toCanvas(canvas, applyUrl, {
    width: size,
    margin: 2,
    errorCorrectionLevel: "H",
    color: {
      dark: "#102E50",
      light: "#FFFFFF",
    },
  });

  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas.toDataURL("image/png");

  // Emblem PSPK di pusat QR (proporsi ~19% lebar agar tetap 100% aman dipindai dengan EC Level H)
  const badgeSize = Math.round(size * 0.195);
  const badgeX = Math.round((size - badgeSize) / 2);
  const badgeY = Math.round((size - badgeSize) / 2);
  const badgeRadius = Math.round(badgeSize * 0.22);

  ctx.save();
  ctx.shadowColor = "rgba(16, 46, 80, 0.12)";
  ctx.shadowBlur = Math.round(size * 0.015);
  ctx.shadowOffsetY = Math.round(size * 0.004);
  roundedRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, badgeRadius);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, badgeRadius);
  ctx.strokeStyle = "#E1E6ED";
  ctx.lineWidth = Math.max(2, Math.round(size * 0.004));
  ctx.stroke();
  ctx.restore();

  const logoSize = Math.round(badgeSize * 0.84);
  const logoOffset = Math.round((badgeSize - logoSize) / 2);
  drawPspkMark(ctx, badgeX + logoOffset, badgeY + logoOffset, logoSize, false);

  return canvas.toDataURL("image/png");
}

/**
 * Membuat Poster Rekrutmen PSPK siap sebar beresolusi tinggi (1080×1350 PNG)
 * dengan header brand resmi, detail posisi, QR bermerek, dan URL dinamis.
 */
export async function generateRecruitmentPosterDataUrl(
  options: RecruitmentQrPosterOptions,
): Promise<string> {
  if (typeof document !== "undefined" && "fonts" in document) {
    try {
      await document.fonts.ready;
    } catch {
      // Abaikan jika browser gagal memuat font sebelum render
    }
  }

  const W = 1080;
  const H = 1350;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return generateBrandedQrDataUrl(options.applyUrl, 1024);
  }

  // 1. Latar luar soft neutral
  ctx.fillStyle = "#EEF3F8";
  ctx.fillRect(0, 0, W, H);

  // 2. Kartu utama poster
  const pad = 42;
  const cardX = pad;
  const cardY = pad;
  const cardW = W - pad * 2;
  const cardH = H - pad * 2;
  const cardR = 36;

  ctx.save();
  ctx.shadowColor = "rgba(16, 46, 80, 0.14)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 14;
  roundedRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.clip();

  // 3. Top tri-color brand strip (10px)
  const stripH = 10;
  ctx.fillStyle = "#102E50";
  ctx.fillRect(cardX, cardY, cardW * 0.56, stripH);
  ctx.fillStyle = "#F2AF3E";
  ctx.fillRect(cardX + cardW * 0.56, cardY, cardW * 0.28, stripH);
  ctx.fillStyle = "#A8281C";
  ctx.fillRect(cardX + cardW * 0.84, cardY, cardW * 0.16 + 2, stripH);

  // 4. Navy Hero Header
  const headerY = cardY + stripH;
  const headerH = 216;
  ctx.fillStyle = "#102E50";
  ctx.fillRect(cardX, headerY, cardW, headerH);

  // Watermark logo PSPK di kanan header
  ctx.save();
  ctx.beginPath();
  ctx.rect(cardX, headerY, cardW, headerH);
  ctx.clip();
  ctx.globalAlpha = 0.085;
  drawPspkMark(ctx, cardX + cardW - 250, headerY - 30, 320, true);
  ctx.restore();

  // Lockup horizontal putih di kiri header
  drawPspkHorizontalLockup(ctx, cardX + 54, headerY + 48, 86, true);

  ctx.font = `500 20px ${getFontFamily("body")}`;
  ctx.fillStyle = "#ADC8F2";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText("Portal Karier & Rekrutmen Resmi", cardX + 54, headerY + 148);

  // Lencana "LOWONGAN KERJA" di kanan atas header
  const badgeText = "LOWONGAN KERJA";
  ctx.font = `700 18px ${getFontFamily("body")}`;
  const pillW = ctx.measureText(badgeText).width + 40;
  const pillH = 42;
  const pillX = cardX + cardW - 54 - pillW;
  const pillY = headerY + 62;
  roundedRectPath(ctx, pillX, pillY, pillW, pillH, 999);
  ctx.fillStyle = "#F2AF3E";
  ctx.fill();
  ctx.fillStyle = "#102E50";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badgeText, pillX + pillW / 2, pillY + pillH / 2 + 1);

  // 5. Konten Info Posisi
  let cursorY = headerY + headerH + 46;
  const centerX = W / 2;

  if (options.departmentName) {
    const deptText = options.departmentName.trim();
    ctx.font = `600 21px ${getFontFamily("body")}`;
    const deptW = Math.min(cardW - 120, ctx.measureText(deptText).width + 44);
    const deptH = 42;
    roundedRectPath(ctx, centerX - deptW / 2, cursorY, deptW, deptH, 999);
    ctx.fillStyle = "#F0F4F8";
    ctx.fill();
    ctx.strokeStyle = "#D9E2EC";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#102E50";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(deptText, centerX, cursorY + deptH / 2 + 1, deptW - 28);
    cursorY += deptH + 26;
  }

  // Judul Posisi (Lora Bold)
  const titleFontSize = options.title.length > 48 ? 38 : 44;
  ctx.font = `700 ${titleFontSize}px ${getFontFamily("heading")}`;
  ctx.fillStyle = "#102E50";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const titleLines = wrapTextLines(ctx, options.title, cardW - 128, 3);
  const lineHeight = Math.round(titleFontSize * 1.24);
  for (const line of titleLines) {
    ctx.fillText(line, centerX, cursorY);
    cursorY += lineHeight;
  }

  // Metadata ringkas (Tipe, Lokasi, Batas)
  const metaParts: string[] = [];
  if (options.employmentType) metaParts.push(options.employmentType);
  if (options.location) metaParts.push(options.location);
  const deadlineLabel = formatDeadlineId(options.closesAt);
  if (deadlineLabel) metaParts.push(`Batas: ${deadlineLabel}`);

  if (metaParts.length > 0) {
    cursorY += 12;
    ctx.font = `500 21px ${getFontFamily("body")}`;
    ctx.fillStyle = "#486581";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(metaParts.join("   •   "), centerX, cursorY, cardW - 110);
    cursorY += 34;
  }

  // 6. Zona QR Code Bermerek
  const footerH = 112;
  const footerY = cardY + cardH - footerH;
  const availableSpace = footerY - cursorY;
  const qrFrameSize = Math.min(500, Math.max(380, availableSpace - 110));
  const qrFrameX = Math.round(centerX - qrFrameSize / 2);
  const qrFrameY = Math.round(cursorY + (availableSpace - qrFrameSize - 68) / 2);

  // Kotak latar QR
  ctx.save();
  ctx.shadowColor = "rgba(16, 46, 80, 0.08)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  roundedRectPath(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 28);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();

  roundedRectPath(ctx, qrFrameX, qrFrameY, qrFrameSize, qrFrameSize, 28);
  ctx.strokeStyle = "#D9E2EC";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Siku aksen Gold di 4 sudut kotak QR
  const bracketLen = 30;
  const bPad = 14;
  ctx.strokeStyle = "#F2AF3E";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  // Kiri atas
  ctx.beginPath();
  ctx.moveTo(qrFrameX + bPad, qrFrameY + bPad + bracketLen);
  ctx.lineTo(qrFrameX + bPad, qrFrameY + bPad);
  ctx.lineTo(qrFrameX + bPad + bracketLen, qrFrameY + bPad);
  ctx.stroke();
  // Kanan atas
  ctx.beginPath();
  ctx.moveTo(qrFrameX + qrFrameSize - bPad - bracketLen, qrFrameY + bPad);
  ctx.lineTo(qrFrameX + qrFrameSize - bPad, qrFrameY + bPad);
  ctx.lineTo(qrFrameX + qrFrameSize - bPad, qrFrameY + bPad + bracketLen);
  ctx.stroke();
  // Kiri bawah
  ctx.beginPath();
  ctx.moveTo(qrFrameX + bPad, qrFrameY + qrFrameSize - bPad - bracketLen);
  ctx.lineTo(qrFrameX + bPad, qrFrameY + qrFrameSize - bPad);
  ctx.lineTo(qrFrameX + bPad + bracketLen, qrFrameY + qrFrameSize - bPad);
  ctx.stroke();
  // Kanan bawah
  ctx.beginPath();
  ctx.moveTo(qrFrameX + qrFrameSize - bPad - bracketLen, qrFrameY + qrFrameSize - bPad);
  ctx.lineTo(qrFrameX + qrFrameSize - bPad, qrFrameY + qrFrameSize - bPad);
  ctx.lineTo(qrFrameX + qrFrameSize - bPad, qrFrameY + qrFrameSize - bPad - bracketLen);
  ctx.stroke();

  // Gambar QR Bermerek ke dalam frame
  const qrDrawSize = qrFrameSize - 44;
  const qrDataUrl = await generateBrandedQrDataUrl(options.applyUrl, qrDrawSize);
  const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = qrDataUrl;
  });
  ctx.drawImage(qrImg, qrFrameX + 22, qrFrameY + 22, qrDrawSize, qrDrawSize);

  // Kapsul CTA di bawah QR
  const ctaText = "PINDAI QR CODE UNTUK MELAMAR";
  ctx.font = `700 20px ${getFontFamily("body")}`;
  const ctaW = ctx.measureText(ctaText).width + 64;
  const ctaH = 48;
  const ctaX = centerX - ctaW / 2;
  const ctaY = qrFrameY + qrFrameSize + 20;
  roundedRectPath(ctx, ctaX, ctaY, ctaW, ctaH, 999);
  ctx.fillStyle = "#102E50";
  ctx.fill();

  // Titik aksen emas di kiri teks CTA
  ctx.beginPath();
  ctx.arc(ctaX + 24, ctaY + ctaH / 2, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#F2AF3E";
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ctaText, centerX + 6, ctaY + ctaH / 2 + 1);

  // 7. Footer Strip (URL Dinamis & Tagline)
  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(cardX, footerY, cardW, footerH);
  ctx.fillStyle = "#E1E6ED";
  ctx.fillRect(cardX, footerY, cardW, 1.5);

  ctx.font = `600 19px ${getFontFamily("mono")}`;
  ctx.fillStyle = "#102E50";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(options.applyUrl, centerX, footerY + 40, cardW - 88);

  ctx.font = `500 17px ${getFontFamily("body")}`;
  ctx.fillStyle = "#627D98";
  ctx.fillText("#BerpihakKepadaAnak  •  pspk.id", centerX, footerY + 78);

  ctx.restore();

  // Garis tepi luar kartu utama
  ctx.save();
  roundedRectPath(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.strokeStyle = "#D9E2EC";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  return canvas.toDataURL("image/png");
}
