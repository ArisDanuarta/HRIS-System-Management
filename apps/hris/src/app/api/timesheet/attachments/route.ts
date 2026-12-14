import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma, writeAudit } from "@pspk/db";
import { getStorageProvider } from "@pspk/storage";
import { requireTimesheetContext } from "@/server/services/timesheet-guard";
import { validateTimesheetEvidenceBuffer } from "@/lib/timesheet-upload";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
      requireTimesheetAccess: true,
    });

    const formData = await request.formData();
    const entryId = formData.get("entryId");
    const file = formData.get("file");

    if (typeof entryId !== "string" || !entryId.trim()) {
      return NextResponse.json({ ok: false, error: "ID entri wajib disertakan." }, { status: 400 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "Berkas lampiran wajib dipilih." }, { status: 400 });
    }

    const entry = await prisma.timesheetEntry.findUnique({
      where: { id: entryId },
      include: {
        submission: { select: { id: true, status: true } },
        _count: { select: { attachments: true } },
      },
    });

    if (!entry || entry.employeeId !== actor.employeeId) {
      return NextResponse.json(
        { ok: false, error: "Entri timesheet tidak ditemukan atau bukan milik Anda." },
        { status: 404 },
      );
    }

    if (entry.submissionId && entry.submission?.status !== "REVISION_REQUESTED") {
      return NextResponse.json(
        { ok: false, error: "Lampiran tidak dapat diubah karena entri sudah terkunci dalam pengajuan." },
        { status: 409 },
      );
    }

    if (entry._count.attachments >= actor.config.maxAttachmentsPerEntry) {
      return NextResponse.json(
        {
          ok: false,
          error: `Maksimal ${actor.config.maxAttachmentsPerEntry} lampiran per entri harian.`,
        },
        { status: 400 },
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const validated = validateTimesheetEvidenceBuffer({
      fileName: file.name,
      declaredMimeType: file.type,
      buffer,
      maxSizeBytes: actor.config.maxAttachmentMb * 1024 * 1024,
    });

    if (!validated.ok) {
      return NextResponse.json({ ok: false, error: validated.message }, { status: 400 });
    }

    const storageKey = `timesheet-evidence/${actor.employeeId}/${entry.id}/${crypto.randomUUID()}_${validated.data.safeFileName}`;
    const storage = getStorageProvider();
    await storage.put(storageKey, buffer, { contentType: validated.data.mimeType });

    const created = await prisma.timesheetEntryAttachment.create({
      data: {
        entryId: entry.id,
        type: validated.data.attachmentType,
        storageKey,
        fileName: validated.data.safeFileName,
        mimeType: validated.data.mimeType,
        sizeBytes: validated.data.sizeBytes,
        sha256: validated.data.sha256,
      },
    });

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "CREATE",
      entityType: "TimesheetEntryAttachment",
      entityId: created.id,
      after: {
        entryId: entry.id,
        type: created.type,
        fileName: created.fileName,
        sizeBytes: created.sizeBytes,
      },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    return NextResponse.json({ ok: true, data: created }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal mengunggah lampiran timesheet.";
    const status = message.includes("kedaluwarsa") ? 401 : message.includes("dinonaktifkan") ? 403 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const actor = await requireTimesheetContext({
      permission: "hris.timesheet.create:own",
      requireTimesheetAccess: true,
    });

    const attachmentId = new URL(request.url).searchParams.get("id");
    if (!attachmentId) {
      return NextResponse.json({ ok: false, error: "ID lampiran wajib diisi." }, { status: 400 });
    }

    const attachment = await prisma.timesheetEntryAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        entry: {
          include: {
            submission: { select: { id: true, status: true } },
          },
        },
      },
    });

    if (!attachment || attachment.entry.employeeId !== actor.employeeId) {
      return NextResponse.json(
        { ok: false, error: "Lampiran tidak ditemukan atau bukan milik Anda." },
        { status: 404 },
      );
    }

    if (
      attachment.entry.submissionId &&
      attachment.entry.submission?.status !== "REVISION_REQUESTED"
    ) {
      return NextResponse.json(
        { ok: false, error: "Lampiran terkunci karena entri sudah masuk pengajuan." },
        { status: 409 },
      );
    }

    await prisma.timesheetEntryAttachment.delete({ where: { id: attachment.id } });

    if (attachment.storageKey) {
      try {
        await getStorageProvider().delete(attachment.storageKey);
      } catch (storageErr) {
        console.warn("Gagal menghapus file storage lampiran timesheet:", storageErr);
      }
    }

    await writeAudit({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      app: "hris",
      action: "DELETE",
      entityType: "TimesheetEntryAttachment",
      entityId: attachment.id,
      before: {
        entryId: attachment.entryId,
        fileName: attachment.fileName,
        storageKey: attachment.storageKey,
      },
      ip: actor.ip,
      userAgent: actor.userAgent,
    });

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Gagal menghapus lampiran timesheet.";
    const status = message.includes("kedaluwarsa") ? 401 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
