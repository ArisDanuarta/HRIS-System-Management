export interface HierarchyEdge {
  id: string;
  managerId: string | null;
}

/**
 * Menghitung himpunan ID pegawai yang tidak boleh dipilih sebagai atasan baru:
 * - Atasan lama (`oldManagerId`)
 * - Setiap bawahan yang sedang dipilih untuk dialihkan (`selectedSubordinateIds`)
 * - Seluruh keturunan (bawahan tingkat 2, 3, dst.) di bawah bawahan terpilih
 *
 * Bawahan langsung atasan lama yang TIDAK dicentang tidak diblokir (selama bukan keturunan
 * dari bawahan terpilih), sehingga HR dapat mengangkat salah satu bawahan senior menjadi
 * atasan pengganti bagi rekan-rekannya tanpa membentuk siklus pelaporan.
 */
export function computeBlockedManagerIds(params: {
  oldManagerId: string;
  selectedSubordinateIds: readonly string[];
  hierarchy: readonly HierarchyEdge[];
}): Set<string> {
  const blocked = new Set<string>([params.oldManagerId]);
  const childrenByManager = new Map<string, string[]>();

  for (const edge of params.hierarchy) {
    if (!edge.managerId) continue;
    const list = childrenByManager.get(edge.managerId);
    if (list) {
      list.push(edge.id);
    } else {
      childrenByManager.set(edge.managerId, [edge.id]);
    }
  }

  const queue: string[] = [];
  for (const subId of params.selectedSubordinateIds) {
    if (!blocked.has(subId)) {
      blocked.add(subId);
      queue.push(subId);
    }
  }

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const children = childrenByManager.get(currentId);
    if (!children) continue;
    for (const childId of children) {
      if (!blocked.has(childId)) {
        blocked.add(childId);
        queue.push(childId);
      }
    }
  }

  return blocked;
}

/**
 * Memeriksa apakah menetapkan `newManagerId` sebagai atasan dari seluruh `selectedSubordinateIds`
 * akan membentuk siklus pelaporan (langsung maupun multi-level), atau mengarah kembali ke atasan lama.
 * Menelusuri rantai atasan ke atas dari `newManagerId` dengan penjaga `visited` agar aman pada data korup.
 */
export function wouldCreateReportingCycle(params: {
  newManagerId: string;
  oldManagerId: string;
  selectedSubordinateIds: readonly string[];
  hierarchy: readonly HierarchyEdge[];
}): boolean {
  if (params.newManagerId === params.oldManagerId) {
    return true;
  }

  const selectedSet = new Set(params.selectedSubordinateIds);
  if (selectedSet.has(params.newManagerId)) {
    return true;
  }

  const parentByEmployee = new Map<string, string | null>();
  for (const edge of params.hierarchy) {
    parentByEmployee.set(edge.id, edge.managerId);
  }

  const visited = new Set<string>([params.newManagerId]);
  let cursor = parentByEmployee.get(params.newManagerId) ?? null;

  while (cursor) {
    if (selectedSet.has(cursor)) {
      return true;
    }
    if (visited.has(cursor)) {
      // Data hierarki lama sudah mengandung siklus di cabang lain; hentikan traversal agar tidak hang
      return false;
    }
    visited.add(cursor);
    cursor = parentByEmployee.get(cursor) ?? null;
  }

  return false;
}
