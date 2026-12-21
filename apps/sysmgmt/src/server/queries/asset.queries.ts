import { prisma, AssetCategory, AssetStatus } from "@pspk/db";
import {
  findHighestAssetTagSequence,
  formatAssetTagWithSequence,
  getAssetTagPrefix,
} from "../../lib/asset-tag";

export interface AssetFilterParams {
  category?: "IT" | "NON_IT" | "ALL";
  status?: AssetStatus | "ALL";
  search?: string;
  page?: number;
  limit?: number;
}

export interface SerializedAssetAssignment {
  id: string;
  assetId: string;
  employeeId: string;
  assignedAt: Date;
  returnedAt: Date | null;
  conditionOut: string | null;
  conditionIn: string | null;
  notes: string | null;
  employee: {
    id: string;
    employeeNo: string;
    fullName: string;
    nickname: string | null;
    workEmail: string | null;
    personalEmail?: string | null;
    departmentName: string | null;
    positionTitle: string | null;
  };
}

export interface SerializedAsset {
  id: string;
  assetTag: string;
  category: AssetCategory;
  type: string;
  name: string;
  brand: string | null;
  model: string | null;
  serialNumber: string | null;
  purchaseDate: Date | null;
  purchasePrice: number | null;
  status: AssetStatus;
  location: string | null;
  notes: string | null;
  imageKey: string | null;
  createdAt: Date;
  updatedAt: Date;
  activeAssignment?: SerializedAssetAssignment | null;
  isRelatedToOffboarding?: boolean;
  assignments?: SerializedAssetAssignment[];
}

export interface AssetStats {
  total: number;
  inStock: number;
  assigned: number;
  maintenance: number;
  retired: number;
  lost: number;
  itTotal: number;
  nonItTotal: number;
}

export interface ActiveEmployeeOption {
  id: string;
  employeeNo: string;
  fullName: string;
  nickname: string | null;
  workEmail: string | null;
  personalEmail?: string | null;
  departmentName: string;
  positionTitle: string;
}

/**
 * Mengambil daftar inventaris aset dengan filter kategori, status, pencarian, dan pagination.
 */
export async function getAssetsDirectory(params?: AssetFilterParams) {
  const page = Math.max(1, params?.page || 1);
  const limit = Math.min(100, Math.max(1, params?.limit || 50));
  const skip = (page - 1) * limit;

  const whereClause: Record<string, unknown> = {};

  if (params?.category && params.category !== "ALL") {
    whereClause.category = params.category as AssetCategory;
  }

  if (params?.status && params.status !== "ALL") {
    whereClause.status = params.status as AssetStatus;
  }

  if (params?.search && params.search.trim().length > 0) {
    const q = params.search.trim();
    whereClause.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { assetTag: { contains: q, mode: "insensitive" } },
      { serialNumber: { contains: q, mode: "insensitive" } },
      { brand: { contains: q, mode: "insensitive" } },
      { model: { contains: q, mode: "insensitive" } },
      { location: { contains: q, mode: "insensitive" } },
      { type: { contains: q, mode: "insensitive" } },
    ];
  }

  const [totalCount, rawAssets] = await Promise.all([
    prisma.asset.count({ where: whereClause }),
    prisma.asset.findMany({
      where: whereClause,
      skip,
      take: limit,
      orderBy: { createdAt: "desc" },
      include: {
        assignments: {
          where: { returnedAt: null },
          take: 1,
          include: {
            employee: {
              select: {
                id: true,
                employeeNo: true,
                fullName: true,
                nickname: true,
                workEmail: true,
                personalEmail: true,
                currentDepartment: { select: { name: true } },
                currentPosition: { select: { title: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  const holderEmployeeIds = Array.from(
    new Set(
      rawAssets
        .map((item) => item.assignments?.[0]?.employeeId)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  const activeOffboardingCases =
    holderEmployeeIds.length > 0
      ? await prisma.offboardingCase.findMany({
          where: {
            employeeId: { in: holderEmployeeIds },
            status: {
              in: [
                "PENDING_MANAGER",
                "PENDING_HR",
                "IN_PROGRESS",
                "PENDING_APPROVAL",
                "APPROVED",
              ],
            },
          },
          select: { employeeId: true },
        })
      : [];
  const offboardingHolderSet = new Set(activeOffboardingCases.map((c) => c.employeeId));

  const assets: SerializedAsset[] = rawAssets.map((item) => {
    const activeAss = item.assignments?.[0];
    const serializedActiveAss: SerializedAssetAssignment | null = activeAss
      ? {
          id: activeAss.id,
          assetId: activeAss.assetId,
          employeeId: activeAss.employeeId,
          assignedAt: activeAss.assignedAt,
          returnedAt: activeAss.returnedAt,
          conditionOut: activeAss.conditionOut,
          conditionIn: activeAss.conditionIn,
          notes: activeAss.notes,
          employee: {
            id: activeAss.employee.id,
            employeeNo: activeAss.employee.employeeNo,
            fullName: activeAss.employee.fullName,
            nickname: activeAss.employee.nickname,
            workEmail: activeAss.employee.workEmail,
            personalEmail: activeAss.employee.personalEmail,
            departmentName: activeAss.employee.currentDepartment?.name ?? null,
            positionTitle: activeAss.employee.currentPosition?.title ?? null,
          },
        }
      : null;

    return {
      id: item.id,
      assetTag: item.assetTag,
      category: item.category,
      type: item.type,
      name: item.name,
      brand: item.brand,
      model: item.model,
      serialNumber: item.serialNumber,
      purchaseDate: item.purchaseDate,
      purchasePrice: item.purchasePrice ? Number(item.purchasePrice) : null,
      status: item.status,
      location: item.location,
      notes: item.notes,
      imageKey: item.imageKey ?? null,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      activeAssignment: serializedActiveAss,
      isRelatedToOffboarding: serializedActiveAss
        ? offboardingHolderSet.has(serializedActiveAss.employeeId)
        : false,
    };
  });

  return {
    assets,
    pagination: {
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    },
  };
}

/**
 * Mengambil detail aset tunggal berdasarkan ID beserta riwayat penugasan lengkap.
 */
export async function getAssetById(id: string): Promise<SerializedAsset | null> {
  const item = await prisma.asset.findUnique({
    where: { id },
    include: {
      assignments: {
        orderBy: { assignedAt: "desc" },
        include: {
          employee: {
            select: {
              id: true,
              employeeNo: true,
              fullName: true,
              nickname: true,
              workEmail: true,
              personalEmail: true,
              currentDepartment: { select: { name: true } },
              currentPosition: { select: { title: true } },
            },
          },
        },
      },
    },
  });

  if (!item) return null;

  const serializedAssignments: SerializedAssetAssignment[] = item.assignments.map((ass) => ({
    id: ass.id,
    assetId: ass.assetId,
    employeeId: ass.employeeId,
    assignedAt: ass.assignedAt,
    returnedAt: ass.returnedAt,
    conditionOut: ass.conditionOut,
    conditionIn: ass.conditionIn,
    notes: ass.notes,
    employee: {
      id: ass.employee.id,
      employeeNo: ass.employee.employeeNo,
      fullName: ass.employee.fullName,
      nickname: ass.employee.nickname,
      workEmail: ass.employee.workEmail,
      personalEmail: ass.employee.personalEmail,
      departmentName: ass.employee.currentDepartment?.name ?? null,
      positionTitle: ass.employee.currentPosition?.title ?? null,
    },
  }));

  const activeAssignment = serializedAssignments.find((a) => a.returnedAt === null) || null;

  return {
    id: item.id,
    assetTag: item.assetTag,
    category: item.category,
    type: item.type,
    name: item.name,
    brand: item.brand,
    model: item.model,
    serialNumber: item.serialNumber,
    purchaseDate: item.purchaseDate,
    purchasePrice: item.purchasePrice ? Number(item.purchasePrice) : null,
    status: item.status,
    location: item.location,
    notes: item.notes,
    imageKey: item.imageKey ?? null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    activeAssignment,
    assignments: serializedAssignments,
  };
}

/**
 * Mengambil ringkasan metrik statistik inventaris aset.
 * Memanfaatkan agregasi basis data groupBy untuk efisiensi kueri (2 kueri alih-alih 8 count).
 */
export async function getAssetStats(): Promise<AssetStats> {
  const [statusGroups, categoryGroups] = await Promise.all([
    prisma.asset.groupBy({
      by: ["status"],
      _count: { id: true },
    }),
    prisma.asset.groupBy({
      by: ["category"],
      _count: { id: true },
    }),
  ]);

  const statusMap = new Map<AssetStatus, number>();
  let total = 0;
  for (const group of statusGroups) {
    statusMap.set(group.status, group._count.id);
    total += group._count.id;
  }

  const categoryMap = new Map<AssetCategory, number>();
  for (const group of categoryGroups) {
    categoryMap.set(group.category, group._count.id);
  }

  return {
    total,
    inStock: statusMap.get("IN_STOCK") ?? 0,
    assigned: statusMap.get("ASSIGNED") ?? 0,
    maintenance: statusMap.get("MAINTENANCE") ?? 0,
    retired: statusMap.get("RETIRED") ?? 0,
    lost: statusMap.get("LOST") ?? 0,
    itTotal: categoryMap.get("IT") ?? 0,
    nonItTotal: categoryMap.get("NON_IT") ?? 0,
  };
}

/**
 * Generator tag aset otomatis terstandarisasi PSPK:
 * Format: PSPK-IT-YYYY-XXXX atau PSPK-NONIT-YYYY-XXXX
 */
export async function getNextAssetTag(category: "IT" | "NON_IT"): Promise<string> {
  const prefix = getAssetTagPrefix(category);

  // Ambil seluruh tag dengan prefix tahun & kategori ini agar pengurutan numerik akurat (> 9999 tetap urut)
  const existingAssets = await prisma.asset.findMany({
    where: {
      assetTag: { startsWith: prefix },
    },
    select: { assetTag: true },
  });

  const highestSeq = findHighestAssetTagSequence(
    existingAssets.map((a) => a.assetTag),
    prefix,
  );

  return formatAssetTagWithSequence(prefix, highestSeq + 1);
}

/**
 * Mengambil daftar staf aktif untuk keperluan dropdown serah terima aset.
 */
export async function getActiveEmployeesForAssignment() {
  const employees = await prisma.employee.findMany({
    where: {
      status: "ACTIVE",
      deletedAt: null,
    },
    orderBy: { fullName: "asc" },
    select: {
      id: true,
      employeeNo: true,
      fullName: true,
      nickname: true,
      workEmail: true,
      personalEmail: true,
      currentDepartment: { select: { id: true, name: true } },
      currentPosition: { select: { id: true, title: true } },
    },
  });

  return employees.map((emp) => ({
    id: emp.id,
    employeeNo: emp.employeeNo,
    fullName: emp.fullName,
    nickname: emp.nickname,
    workEmail: emp.workEmail,
    personalEmail: emp.personalEmail,
    departmentName: emp.currentDepartment?.name ?? "-",
    positionTitle: emp.currentPosition?.title ?? "-",
  }));
}
