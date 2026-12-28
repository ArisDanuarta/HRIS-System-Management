"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createTimesheetEntryAction } from "@/server/actions/timesheet.actions";
import {
  enqueueOfflineEntry,
  listOfflineEntries,
  removeOfflineEntry,
  syncOfflineQueue,
  updateOfflineEntryStatus,
  type OfflineTimesheetQueueItem,
} from "@/lib/timesheet-offline-db";

interface UseTimesheetOfflineSyncOptions {
  employeeId: string;
  onSynced?: () => void;
}

function subscribeOnlineStatus(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

function getOnlineSnapshot(): boolean {
  return typeof navigator !== "undefined" ? navigator.onLine : true;
}

function getServerOnlineSnapshot(): boolean {
  return true;
}

export function useTimesheetOfflineSync({
  employeeId,
  onSynced,
}: UseTimesheetOfflineSyncOptions) {
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerOnlineSnapshot,
  );
  const [queuedEntries, setQueuedEntries] = useState<OfflineTimesheetQueueItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncMessage, setLastSyncMessage] = useState<string | null>(null);
  const syncingRef = useRef(false);

  const reloadQueue = useCallback(async () => {
    try {
      const items = await listOfflineEntries(employeeId);
      setQueuedEntries(items);
      return items;
    } catch {
      return [];
    }
  }, [employeeId]);

  const syncNow = useCallback(async () => {
    if (syncingRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const currentItems = await reloadQueue();
    if (currentItems.length === 0) return;

    syncingRef.current = true;
    setIsSyncing(true);
    setLastSyncMessage(null);

    try {
      const summary = await syncOfflineQueue(currentItems, {
        createEntry: async (item) =>
          createTimesheetEntryAction({
            workDate: item.workDate,
            mode: item.mode,
            startMinute: item.startMinute,
            endMinute: item.endMinute,
            durationMinutes: item.durationMinutes,
            description: item.description,
            projectTag: item.projectTag,
            lateReason: item.lateReason,
            clientId: item.clientId,
            clientTimeZone: item.clientTimeZone,
            links: item.links,
          }),
        uploadAttachment: async (entryId, att) => {
          const fd = new FormData();
          fd.append("entryId", entryId);
          fd.append(
            "file",
            new File([att.blob], att.fileName, {
              type: att.mimeType || "application/octet-stream",
            }),
          );
          const upRes = await fetch("/api/timesheet/attachments", {
            method: "POST",
            body: fd,
          });
          if (!upRes.ok) {
            const errJson = (await upRes.json().catch(() => ({}))) as { error?: string };
            throw new Error(errJson.error || `Gagal mengunggah ${att.fileName}.`);
          }
        },
        updateItem: async (clientId, patch) => {
          await updateOfflineEntryStatus(clientId, patch);
        },
        removeItem: async (clientId) => {
          await removeOfflineEntry(clientId);
        },
      });

      await reloadQueue();

      if (summary.syncedCount > 0) {
        setLastSyncMessage(`${summary.syncedCount} catatan kerja berhasil disinkronkan.`);
        onSynced?.();
      }
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
    }
  }, [onSynced, reloadQueue]);

  useEffect(() => {
    let active = true;
    listOfflineEntries(employeeId)
      .then((items) => {
        if (!active) return;
        setQueuedEntries(items);
        if (items.length > 0 && typeof navigator !== "undefined" && navigator.onLine) {
          void syncNow();
        }
      })
      .catch(() => {});

    const handleOnline = () => {
      void syncNow();
    };
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === "TIMESHEET_SYNC_REQUEST") {
        void syncNow();
      }
    };

    window.addEventListener("online", handleOnline);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSwMessage);
    }

    return () => {
      active = false;
      window.removeEventListener("online", handleOnline);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      }
    };
  }, [employeeId, syncNow]);

  const enqueueEntry = useCallback(
    async (item: OfflineTimesheetQueueItem) => {
      await enqueueOfflineEntry({ ...item, ownerEmployeeId: employeeId });
      await reloadQueue();

      if ("serviceWorker" in navigator) {
        try {
          const reg = await navigator.serviceWorker.ready;
          const syncManager = (reg as ServiceWorkerRegistration & {
            sync?: { register: (tag: string) => Promise<void> };
          }).sync;
          if (syncManager) {
            await syncManager.register("pspk-timesheet-sync");
          }
        } catch {
          // Background Sync opsional, browser tetap sinkron saat event online berjalan
        }
      }
    },
    [employeeId, reloadQueue],
  );

  const discardItem = useCallback(
    async (clientId: string) => {
      await removeOfflineEntry(clientId);
      await reloadQueue();
    },
    [employeeId, reloadQueue],
  );

  return {
    isOnline,
    queuedEntries,
    isSyncing,
    lastSyncMessage,
    enqueueEntry,
    syncNow,
    discardItem,
  };
}
