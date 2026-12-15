import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { extractClientIp } from "@pspk/shared";
import {
  submitPublicApplication,
  PublicUploadedFileInput,
} from "../../../../../server/services/public-intake.service";

export const dynamic = "force-dynamic";

const MAX_REQUEST_BYTES = 30 * 1024 * 1024; // 30 MB total payload
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 menit
const RATE_LIMIT_MAX_ATTEMPTS = 10;

const ipAttemptsMap = new Map<string, number[]>();

export function checkPublicSubmitRateLimit(ip: string, nowMs = Date.now()): boolean {
  const windowStart = nowMs - RATE_LIMIT_WINDOW_MS;
  if (ipAttemptsMap.size > 500) {
    for (const [key, timestamps] of ipAttemptsMap.entries()) {
      const fresh = timestamps.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        ipAttemptsMap.delete(key);
      } else {
        ipAttemptsMap.set(key, fresh);
      }
    }
  }
  const attempts = (ipAttemptsMap.get(ip) || []).filter((ts) => ts > windowStart);
  if (attempts.length >= RATE_LIMIT_MAX_ATTEMPTS) {
    ipAttemptsMap.set(ip, attempts);
    return false;
  }
  attempts.push(nowMs);
  ipAttemptsMap.set(ip, attempts);
  return true;
}

export function resetPublicSubmitRateLimitForTest() {
  ipAttemptsMap.clear();
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  try {
    const reqHeaders = await headers();
    const ip = extractClientIp(reqHeaders) || "127.0.0.1";
    const userAgent = reqHeaders.get("user-agent") || "unknown";

    if (!checkPublicSubmitRateLimit(ip)) {
      return Response.json(
        {
          ok: false,
          error: "Terlalu banyak percobaan dalam waktu singkat. Tunggu beberapa menit lalu coba lagi.",
        },
        { status: 429 },
      );
    }

    const rawContentLength = request.headers.get("content-length");
    if (rawContentLength && parseInt(rawContentLength, 10) > MAX_REQUEST_BYTES) {
      return Response.json(
        {
          ok: false,
          error: "Total ukuran berkas terlalu besar. Kurangi ukuran berkas Anda lalu coba lagi.",
        },
        { status: 413 },
      );
    }

    const { slug } = await params;
    const formData = await request.formData();

    // Honeypot check: bot yang mengisi kolom tersembunyi menerima respons sukses palsu tanpa simpan apa pun
    const honeypot = String(formData.get("company_fax") || "").trim();
    if (honeypot.length > 0) {
      return Response.json({
        ok: true,
        message:
          "Terima kasih sudah berminat bergabung dengan PSPK. Tim kami akan menghubungi Anda lewat email bila ada kelanjutan.",
      });
    }

    const rawPayload = formData.get("payload");
    if (typeof rawPayload !== "string") {
      return Response.json(
        { ok: false, error: "Data lamaran tidak lengkap." },
        { status: 400 },
      );
    }

    let parsedFields: Record<string, unknown>;
    try {
      parsedFields = JSON.parse(rawPayload) as Record<string, unknown>;
    } catch {
      return Response.json(
        { ok: false, error: "Format data lamaran tidak valid." },
        { status: 400 },
      );
    }

    const rawFiles = formData.getAll("files") as File[];
    const fileCategories = formData.getAll("fileCategories") as string[];
    const fileTitles = formData.getAll("fileTitles") as string[];

    const MAX_FILES_PER_SUBMIT = 10;
    const MAX_SINGLE_FILE_BYTES = 20 * 1024 * 1024;
    if (rawFiles.length > MAX_FILES_PER_SUBMIT) {
      return Response.json(
        {
          ok: false,
          error: `Maksimal ${MAX_FILES_PER_SUBMIT} berkas yang dapat diunggah sekaligus.`,
        },
        { status: 400 },
      );
    }

    let totalFileBytes = 0;
    for (const f of rawFiles) {
      if (!f || !(f instanceof File) || f.size === 0) continue;
      if (f.size > MAX_SINGLE_FILE_BYTES) {
        return Response.json(
          {
            ok: false,
            error: `Ukuran berkas "${f.name}" melebihi batas maksimal 20 MB.`,
          },
          { status: 413 },
        );
      }
      totalFileBytes += f.size;
      if (totalFileBytes > MAX_REQUEST_BYTES) {
        return Response.json(
          {
            ok: false,
            error: "Total ukuran berkas terlalu besar. Kurangi ukuran berkas Anda lalu coba lagi.",
          },
          { status: 413 },
        );
      }
    }

    const files: PublicUploadedFileInput[] = [];
    for (let i = 0; i < rawFiles.length; i++) {
      const f = rawFiles[i];
      if (!f || !(f instanceof File) || f.size === 0) continue;
      const buffer = Buffer.from(await f.arrayBuffer());
      files.push({
        category: fileCategories[i] || "CV",
        title: fileTitles[i] || f.name,
        fileName: f.name,
        declaredMimeType: f.type,
        buffer,
      });
    }

    const result = await submitPublicApplication({
      slug,
      fields: parsedFields,
      files,
      ip,
      userAgent,
    });

    if (!result.ok) {
      const status =
        result.code === "JOB_NOT_FOUND"
          ? 404
          : result.code === "JOB_CLOSED"
            ? 410
            : 400;
      return Response.json({ ok: false, error: result.message }, { status });
    }

    return Response.json({ ok: true, message: result.message }, { status: 200 });
  } catch (err: unknown) {
    console.error("POST /api/lamar/[slug]/submit error:", err);
    return Response.json(
      {
        ok: false,
        error: "Lamaran belum bisa dikirim. Coba lagi sebentar lagi.",
      },
      { status: 500 },
    );
  }
}
