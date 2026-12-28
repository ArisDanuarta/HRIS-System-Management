import { afterEach, describe, expect, it, vi } from "vitest";
import { clearProtectedPwaCache } from "./pwa-cache-cleanup";

describe("clearProtectedPwaCache", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalWindow === undefined) {
      // @ts-expect-error restore node env
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it("menghapus entri /timesheet hanya dari cache pspk-hris-cache-* dan tidak menyentuh cache lain", async () => {
    const deleteMock = vi.fn().mockResolvedValue(true);
    const openMock = vi.fn().mockResolvedValue({ delete: deleteMock });
    const keysMock = vi
      .fn()
      .mockResolvedValue(["pspk-hris-cache-v4", "other-app-cache-v1"]);

    globalThis.window = {
      caches: {
        keys: keysMock,
        open: openMock,
      },
    } as unknown as Window & typeof globalThis;

    await clearProtectedPwaCache();

    expect(keysMock).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(openMock).toHaveBeenCalledWith("pspk-hris-cache-v4");
    expect(deleteMock).toHaveBeenCalledWith("/timesheet", { ignoreSearch: true });
  });

  it("tidak melempar error ketika Cache API tidak tersedia atau gagal diakses", async () => {
    globalThis.window = {
      caches: {
        keys: vi.fn().mockRejectedValue(new Error("SecurityError")),
      },
    } as unknown as Window & typeof globalThis;

    await expect(clearProtectedPwaCache()).resolves.toBeUndefined();
  });
});
