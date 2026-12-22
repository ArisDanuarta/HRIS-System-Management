import { describe, it, expect, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/server/actions/notification.actions", () => ({
  getNavbarNotificationsAction: vi.fn(),
  markNotificationAsReadAction: vi.fn(),
  markAllNotificationsAsReadAction: vi.fn(),
}));

import {
  NOTIFICATION_REFRESH_EVENT,
  dispatchNotificationRefresh,
  shouldRingNotificationBell,
} from "./notification-bell";

describe("notification-bell.tsx - Deteksi animasi lonceng & refresh event", () => {
  it("beranimasi saat baru masuk/login jika ada notifikasi belum dibaca", () => {
    expect(
      shouldRingNotificationBell({
        isInitialFetch: true,
        prevCount: null,
        prevUnreadIds: new Set(),
        nextCount: 3,
        nextUnreadIds: ["n1", "n2", "n3"],
      }),
    ).toBe(true);
  });

  it("tidak beranimasi saat baru masuk/login atau polling jika unreadCount = 0", () => {
    expect(
      shouldRingNotificationBell({
        isInitialFetch: true,
        prevCount: null,
        prevUnreadIds: new Set(),
        nextCount: 0,
        nextUnreadIds: [],
      }),
    ).toBe(false);

    expect(
      shouldRingNotificationBell({
        isInitialFetch: false,
        prevCount: 2,
        prevUnreadIds: new Set(["n1", "n2"]),
        nextCount: 0,
        nextUnreadIds: [],
      }),
    ).toBe(false);
  });

  it("beranimasi saat jumlah notifikasi belum dibaca bertambah pada pembaruan berikutnya", () => {
    expect(
      shouldRingNotificationBell({
        isInitialFetch: false,
        prevCount: 2,
        prevUnreadIds: new Set(["n1", "n2"]),
        nextCount: 3,
        nextUnreadIds: ["n1", "n2", "n3"],
      }),
    ).toBe(true);
  });

  it("beranimasi saat jumlah sama namun ada ID notifikasi belum dibaca yang baru masuk", () => {
    expect(
      shouldRingNotificationBell({
        isInitialFetch: false,
        prevCount: 2,
        prevUnreadIds: new Set(["n1", "n2"]),
        nextCount: 2,
        nextUnreadIds: ["n2", "n4"],
      }),
    ).toBe(true);
  });

  it("tidak beranimasi ulang saat daftar dan jumlah notifikasi tidak berubah atau berkurang", () => {
    expect(
      shouldRingNotificationBell({
        isInitialFetch: false,
        prevCount: 2,
        prevUnreadIds: new Set(["n1", "n2"]),
        nextCount: 2,
        nextUnreadIds: ["n1", "n2"],
      }),
    ).toBe(false);

    expect(
      shouldRingNotificationBell({
        isInitialFetch: false,
        prevCount: 2,
        prevUnreadIds: new Set(["n1", "n2"]),
        nextCount: 1,
        nextUnreadIds: ["n2"],
      }),
    ).toBe(false);
  });

  it("dispatchNotificationRefresh aman dipanggil di lingkungan non-browser maupun browser", () => {
    expect(() => dispatchNotificationRefresh()).not.toThrow();

    const dispatched: string[] = [];
    const fakeWindow = {
      dispatchEvent: (ev: { type?: string }) => {
        if (ev?.type) dispatched.push(ev.type);
        return true;
      },
    };
    const origWindow = (globalThis as { window?: unknown }).window;
    const origEvent = (globalThis as { Event?: unknown }).Event;

    try {
      (globalThis as { window?: unknown }).window = fakeWindow;
      (globalThis as { Event?: unknown }).Event = class {
        type: string;
        constructor(type: string) {
          this.type = type;
        }
      };

      dispatchNotificationRefresh();
      expect(dispatched).toEqual([NOTIFICATION_REFRESH_EVENT]);
    } finally {
      (globalThis as { window?: unknown }).window = origWindow;
      (globalThis as { Event?: unknown }).Event = origEvent;
    }
  });
});
