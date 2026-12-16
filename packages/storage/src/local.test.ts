import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { LocalDiskStorage } from "./local";

const TEST_DIR = path.resolve("./.data/test_uploads");

describe("LocalDiskStorage", () => {
  let storage: LocalDiskStorage;

  beforeEach(async () => {
    storage = new LocalDiskStorage(TEST_DIR);
    await fs.mkdir(TEST_DIR, { recursive: true });
  });

  afterEach(async () => {
    await fs.rm(TEST_DIR, { recursive: true, force: true });
  });

  it("stores and retrieves files properly", async () => {
    const key = "hris/contracts/emp-1/doc-1.txt";
    const content = Buffer.from("Kontrak Kerja PSPK", "utf-8");

    const result = await storage.put(key, content, { contentType: "text/plain" });
    expect(result.key).toBe(key);
    expect(result.size).toBe(content.length);
    expect(result.sha256).toBeDefined();

    const exists = await storage.exists(key);
    expect(exists).toBe(true);

    const got = await storage.get(key);
    expect(got.size).toBe(content.length);
    expect(got.contentType).toBe("text/plain");

    // Read full stream content
    const chunks: Buffer[] = [];
    for await (const chunk of got.stream) {
      chunks.push(Buffer.from(chunk));
    }
    const retrieved = Buffer.concat(chunks).toString("utf-8");
    expect(retrieved).toBe("Kontrak Kerja PSPK");

    // Test getBuffer
    const directBuffer = await storage.getBuffer(key);
    expect(directBuffer.toString("utf-8")).toBe("Kontrak Kerja PSPK");

    await storage.delete(key);
    expect(await storage.exists(key)).toBe(false);
  });

  it("allows valid filenames containing consecutive dots in the name", async () => {
    const validKey = "contracts/temp_1794899369977_Journal_of_Research..pdf";
    const content = Buffer.from("%PDF-1.4 sample content", "utf-8");

    const result = await storage.put(validKey, content, { contentType: "application/pdf" });
    expect(result.key).toBe(validKey);

    const exists = await storage.exists(validKey);
    expect(exists).toBe(true);

    await storage.delete(validKey);
  });

  it("strictly blocks path traversal attempts", async () => {
    const dangerousKeys = [
      "../outside.txt",
      "hris/../../etc/passwd",
      "/etc/passwd",
      "hris/../../../secret.env",
      "hris/\0malicious.txt",
    ];

    for (const key of dangerousKeys) {
      await expect(
        storage.put(key, Buffer.from("malicious"), { contentType: "text/plain" }),
      ).rejects.toThrow();
      await expect(storage.get(key)).rejects.toThrow();
      await expect(storage.getBuffer(key)).rejects.toThrow();
      await expect(storage.delete(key)).rejects.toThrow();
      await expect(storage.exists(key)).rejects.toThrow();
    }
  });

  it("does not allow delete() to fall back to legacy apps/hris/.data/uploads directory", async () => {
    const legacyDir = path.resolve("./apps/hris/.data/uploads");
    const legacyTestFile = path.join(legacyDir, "__vitest_legacy_guard__.txt");
    const createdLegacyDir = !existsSync(legacyDir);

    await fs.mkdir(legacyDir, { recursive: true });
    await fs.writeFile(legacyTestFile, "legacy-content", "utf-8");

    try {
      const originalStorageDir = process.env.STORAGE_LOCAL_DIR;
      process.env.STORAGE_LOCAL_DIR = TEST_DIR;
      try {
        const defaultStorage = new LocalDiskStorage();
        // Read fallback works for legacy files
        expect(await defaultStorage.exists("__vitest_legacy_guard__.txt")).toBe(true);
        // Delete must NOT touch the legacy file
        await defaultStorage.delete("__vitest_legacy_guard__.txt");
        expect(existsSync(legacyTestFile)).toBe(true);
      } finally {
        if (originalStorageDir === undefined) {
          delete process.env.STORAGE_LOCAL_DIR;
        } else {
          process.env.STORAGE_LOCAL_DIR = originalStorageDir;
        }
      }
    } finally {
      await fs.rm(legacyTestFile, { force: true });
      if (createdLegacyDir) {
        await fs.rm(legacyDir, { recursive: true, force: true });
      }
    }
  });
});
