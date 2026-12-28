export type OfflineSyncStatus = "QUEUED" | "SYNCING" | "FAILED";

export interface OfflineQueuedAttachment {
  tempId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
}

export interface OfflineTimesheetQueueItem {
  clientId: string;
  /** ID pegawai pemilik draft untuk isolasi antrean antar akun pada perangkat bersama. */
  ownerEmployeeId?: string;
  workDate: string;
  mode: "RANGE" | "DURATION";
  startMinute: number | null;
  endMinute: number | null;
  durationMinutes: number;
  description: string;
  projectTag: string | null;
  lateReason: string | null;
  clientTimeZone: string;
  links?: Array<{ url: string; label?: string }>;
  attachments: OfflineQueuedAttachment[];
  syncStatus: OfflineSyncStatus;
  errorMessage: string | null;
  retryCount: number;
  createdAt: string;
}

const DB_NAME = "pspk_hris_timesheet_offline";
const DB_VERSION = 1;
const STORE_NAME = "entry_queue";

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error("IndexedDB tidak tersedia pada lingkungan ini."));
      return;
    }

    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "clientId" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Gagal membuka penyimpanan offline."));
  });
}

export async function enqueueOfflineEntry(item: OfflineTimesheetQueueItem): Promise<void> {
  const db = await openOfflineDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Gagal menyimpan ke antrean offline."));
    });
  } finally {
    db.close();
  }
}

/**
 * Menyaring antrean offline agar hanya mengembalikan item milik pegawai aktif.
 * Item lama tanpa `ownerEmployeeId` sengaja diabaikan untuk mencegah sinkronisasi ke akun yang salah.
 */
export function filterQueueByOwner(
  items: OfflineTimesheetQueueItem[],
  ownerEmployeeId: string,
): OfflineTimesheetQueueItem[] {
  const normalizedOwner = ownerEmployeeId.trim();
  if (!normalizedOwner) return [];
  return items.filter((item) => item.ownerEmployeeId === normalizedOwner);
}

export async function listOfflineEntries(
  ownerEmployeeId?: string,
): Promise<OfflineTimesheetQueueItem[]> {
  if (!hasIndexedDb()) return [];
  const db = await openOfflineDb();
  try {
    return await new Promise<OfflineTimesheetQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rawRows = (req.result as OfflineTimesheetQueueItem[] | undefined) ?? [];
        const rows =
          ownerEmployeeId !== undefined
            ? filterQueueByOwner(rawRows, ownerEmployeeId)
            : rawRows;
        rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(rows);
      };
      req.onerror = () => reject(req.error ?? new Error("Gagal membaca antrean offline."));
    });
  } finally {
    db.close();
  }
}

export async function updateOfflineEntryStatus(
  clientId: string,
  patch: Partial<Pick<OfflineTimesheetQueueItem, "syncStatus" | "errorMessage" | "retryCount" | "attachments">>,
): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(clientId);
      getReq.onsuccess = () => {
        const existing = getReq.result as OfflineTimesheetQueueItem | undefined;
        if (existing) {
          store.put({ ...existing, ...patch });
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Gagal memperbarui status sinkronisasi."));
    });
  } finally {
    db.close();
  }
}

export async function removeOfflineEntry(clientId: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openOfflineDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(clientId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Gagal menghapus item antrean offline."));
    });
  } finally {
    db.close();
  }
}

export interface OfflineSyncRunnerDeps {
  createEntry: (item: OfflineTimesheetQueueItem) => Promise<
    { ok: true; data: { id: string } } | { ok: false; error: string }
  >;
  uploadAttachment: (entryId: string, att: OfflineQueuedAttachment) => Promise<void>;
  updateItem: (
    clientId: string,
    patch: Partial<
      Pick<OfflineTimesheetQueueItem, "syncStatus" | "errorMessage" | "retryCount" | "attachments">
    >,
  ) => Promise<void>;
  removeItem: (clientId: string) => Promise<void>;
}

export interface OfflineSyncSummary {
  syncedCount: number;
  failedCount: number;
}

/**
 * Pure queue synchronization runner (shared between hook & unit tests).
 * Preserves failed items with explicit Indonesian errors while remaining idempotent via clientId.
 */
export async function syncOfflineQueue(
  items: OfflineTimesheetQueueItem[],
  deps: OfflineSyncRunnerDeps,
): Promise<OfflineSyncSummary> {
  let syncedCount = 0;
  let failedCount = 0;

  for (const item of items) {
    await deps.updateItem(item.clientId, {
      syncStatus: "SYNCING",
      errorMessage: null,
    });

    try {
      const createRes = await deps.createEntry(item);
      if (!createRes.ok) {
        failedCount++;
        await deps.updateItem(item.clientId, {
          syncStatus: "FAILED",
          errorMessage: createRes.error,
          retryCount: item.retryCount + 1,
        });
        continue;
      }

      const remainingAttachments: OfflineQueuedAttachment[] = [];
      let attachmentFailureMessage: string | null = null;

      for (const att of item.attachments) {
        if (attachmentFailureMessage) {
          remainingAttachments.push(att);
          continue;
        }
        try {
          await deps.uploadAttachment(createRes.data.id, att);
        } catch (err) {
          remainingAttachments.push(att);
          attachmentFailureMessage =
            err instanceof Error
              ? err.message
              : `Lampiran ${att.fileName} gagal diunggah saat sinkronisasi.`;
        }
      }

      if (attachmentFailureMessage) {
        failedCount++;
        await deps.updateItem(item.clientId, {
          syncStatus: "FAILED",
          attachments: remainingAttachments,
          errorMessage: `Catatan kerja sudah tersimpan, tetapi sebagian lampiran gagal diunggah: ${attachmentFailureMessage}`,
          retryCount: item.retryCount + 1,
        });
        continue;
      }

      await deps.removeItem(item.clientId);
      syncedCount++;
    } catch (err) {
      failedCount++;
      await deps.updateItem(item.clientId, {
        syncStatus: "FAILED",
        errorMessage:
          err instanceof Error
            ? err.message
            : "Koneksi terputus saat menyinkronkan catatan kerja.",
        retryCount: item.retryCount + 1,
      });
    }
  }

  return { syncedCount, failedCount };
}
