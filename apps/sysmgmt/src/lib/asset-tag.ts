/**
 * Helper murni untuk format dan penentuan urutan numerik Tag Aset PSPK
 * Format standar: PSPK-IT-YYYY-XXXX atau PSPK-NONIT-YYYY-XXXX
 */

export function getAssetTagPrefix(category: "IT" | "NON_IT", year = new Date().getFullYear()): string {
  const categoryCode = category === "IT" ? "IT" : "NONIT";
  return `PSPK-${categoryCode}-${year}-`;
}

export function findHighestAssetTagSequence(tags: string[], prefix: string): number {
  let maxSeq = 0;
  const upperPrefix = prefix.toUpperCase();

  for (const rawTag of tags) {
    const trimmed = rawTag.trim().toUpperCase();
    if (!trimmed.startsWith(upperPrefix)) {
      continue;
    }

    const suffix = trimmed.slice(upperPrefix.length);
    if (!/^\d+$/.test(suffix)) {
      continue;
    }

    const parsed = parseInt(suffix, 10);
    if (Number.isFinite(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  }

  return maxSeq;
}

export function formatAssetTagWithSequence(prefix: string, sequence: number): string {
  const safeSeq = Math.max(1, Math.floor(sequence));
  return `${prefix}${String(safeSeq).padStart(4, "0")}`;
}
