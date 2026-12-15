import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { Readable } from "node:stream";
import * as archiverModule from "archiver";
import { getSession, getAuthContext } from "@pspk/auth";
import { can } from "@pspk/rbac";
import { prisma, writeAudit } from "@pspk/db";
import { getStorageProvider } from "@pspk/storage";
import { extractClientIp } from "@pspk/shared";
import {
  MAX_ZIP_EXPORT_BYTES,
  TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES,
} from "../../../../lib/talent-pool-constants";
import { sanitizeUploadFileName } from "../../../../lib/upload-validation";
import { zipExportRequestSchema } from "../../../../server/schemas/talent-pool.schema";

export const dynamic = "force-dynamic";

interface ZipArchiveStream {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: string, listener: (...args: any[]) => void): this;
  append(source: Buffer | Readable | string, data: { name: string }): this;
  finalize(): Promise<void>;
  abort?(): void;
}

function createZipStreamArchive(): ZipArchiveStream {
  if ("ZipArchive" in archiverModule && typeof archiverModule.ZipArchive === "function") {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return new (archiverModule as any).ZipArchive({ zlib: { level: 6 } });
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fn = (archiverModule as any).default || archiverModule;
  if (typeof fn === "function") {
    return fn("zip", { zlib: { level: 6 } });
  }
  throw new Error("Gagal menginisialisasi pustaka archiver.");
}

function sanitizeFolderName(raw: string): string {
  return (
    raw
      .replace(/[^a-zA-Z0-9.\-_\s]/g, "")
      .replace(/\s+/g, "_")
      .trim()
      .slice(0, 60) || "Profil"
  );
}

export async function POST(req: NextRequest) {
  try {
    const reqHeaders = await headers();
    const session = await getSession(reqHeaders);
    if (!session?.user) {
      return Response.json(
        { error: "Sesi Anda berakhir. Silakan masuk lagi untuk melanjutkan." },
        { status: 401 },
      );
    }

    const authCtx = await getAuthContext(session.user.id);
    if (!authCtx || !can(authCtx, "hris.talent_pool.export:all")) {
      return Response.json(
        { error: "Anda tidak memiliki izin untuk mengunduh paket CV." },
        { status: 403 },
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = zipExportRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Permintaan ekspor tidak valid." },
        { status: 400 },
      );
    }

    const candidateIds = parsed.data.items
      .filter((i) => i.sourceType === "CANDIDATE")
      .map((i) => i.id);
    const employeeIds = parsed.data.items
      .filter((i) => i.sourceType === "EMPLOYEE")
      .map((i) => i.id);

    const [candidates, employees] = await Promise.all([
      candidateIds.length > 0
        ? prisma.candidate.findMany({
            where: { id: { in: candidateIds }, deletedAt: null },
            select: {
              id: true,
              fullName: true,
              documents: {
                select: {
                  id: true,
                  category: true,
                  fileKey: true,
                  fileName: true,
                  fileSize: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      employeeIds.length > 0
        ? prisma.employee.findMany({
            where: { id: { in: employeeIds }, deletedAt: null },
            select: {
              id: true,
              fullName: true,
              status: true,
              documents: {
                where: {
                  category: { in: [...TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES] },
                },
                select: {
                  id: true,
                  category: true,
                  fileKey: true,
                  fileName: true,
                  fileSize: true,
                  sha256: true,
                },
              },
              sourceCandidate: {
                select: {
                  documents: {
                    select: {
                      id: true,
                      category: true,
                      fileKey: true,
                      fileName: true,
                      fileSize: true,
                      sha256: true,
                    },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const entries: Array<{ folder: string; category: string; fileKey: string; fileName: string; fileSize: number }> = [];
    let totalBytes = 0;

    for (const cand of candidates) {
      const folder = `${sanitizeFolderName(cand.fullName)}_Pelamar`;
      for (const doc of cand.documents) {
        totalBytes += doc.fileSize;
        entries.push({
          folder,
          category: doc.category,
          fileKey: doc.fileKey,
          fileName: doc.fileName,
          fileSize: doc.fileSize,
        });
      }
    }

    for (const emp of employees) {
      const label =
        emp.status === "RESIGNED" || emp.status === "TERMINATED" ? "Alumni" : "Pegawai";
      const folder = `${sanitizeFolderName(emp.fullName)}_${label}`;
      const seenHashes = new Set<string>();
      const allDocs = [...emp.documents, ...(emp.sourceCandidate?.documents ?? [])].filter(
        (doc) => {
          if (!doc.sha256) return true;
          if (seenHashes.has(doc.sha256)) return false;
          seenHashes.add(doc.sha256);
          return true;
        },
      );
      for (const doc of allDocs) {
        totalBytes += doc.fileSize;
        entries.push({
          folder,
          category: doc.category,
          fileKey: doc.fileKey,
          fileName: doc.fileName,
          fileSize: doc.fileSize,
        });
      }
    }

    if (totalBytes > MAX_ZIP_EXPORT_BYTES) {
      return Response.json(
        {
          error:
            "Total ukuran berkas melebihi batas 150 MB per paket. Kurangi pilihan atau bagi menjadi beberapa unduhan.",
        },
        { status: 400 },
      );
    }

    if (entries.length === 0) {
      return Response.json(
        { error: "Profil yang dipilih belum memiliki berkas untuk diunduh." },
        { status: 400 },
      );
    }

    const storage = getStorageProvider();
    const archive = createZipStreamArchive();

    const webStream = new ReadableStream({
      start(controller) {
        archive.on("data", (chunk: Buffer) => controller.enqueue(chunk));
        archive.on("end", () => controller.close());
        archive.on("error", (err: unknown) => controller.error(err));

        void (async () => {
          try {
            const usedPaths = new Set<string>();
            for (const item of entries) {
              try {
                const exists = await storage.exists(item.fileKey);
                if (!exists) continue;
                const fileStream = await storage.get(item.fileKey);
                const cleanName = sanitizeUploadFileName(item.fileName);
                let archivePath = `${item.folder}/${item.category}_${cleanName}`;
                let seq = 1;
                while (usedPaths.has(archivePath)) {
                  archivePath = `${item.folder}/${item.category}_${seq}_${cleanName}`;
                  seq++;
                }
                usedPaths.add(archivePath);
                archive.append(fileStream.stream, { name: archivePath });
              } catch (err) {
                console.warn(`Lewati berkas ${item.fileKey} saat ekspor ZIP:`, err);
              }
            }
            await archive.finalize();
          } catch (err) {
            console.error("ZIP archive finalize error:", err);
            archive.abort?.();
            controller.error(err);
          }
        })();
      },
      cancel() {
        archive.abort?.();
      },
    });

    const ip = extractClientIp(reqHeaders);
    const userAgent = reqHeaders.get("user-agent") || "unknown";
    await writeAudit({
      actorUserId: session.user.id,
      actorEmail: session.user.email || "system@pspk.id",
      app: "hris",
      action: "EXPORT",
      entityType: "TalentPoolZip",
      after: {
        candidateCount: candidates.length,
        employeeCount: employees.length,
        fileCount: entries.length,
      },
      ip,
      userAgent,
    });

    const stamp = new Date().toISOString().slice(0, 10);
    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="PSPK_CV_Vault_${stamp}.zip"`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    });
  } catch (err: unknown) {
    console.error("POST /api/talent-pool/export-zip error:", err);
    return Response.json(
      { error: "Paket CV belum bisa dibuat. Coba lagi sebentar lagi." },
      { status: 500 },
    );
  }
}
