import { prisma } from "@pspk/db";
import { formatIpAddress } from "@pspk/shared";

export interface UserSessionItem {
  id: string;
  token: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

export interface UserProfileData {
  id: string;
  name: string;
  email: string;
  image: string | null;
  isActive: boolean;
  createdAt: string;
  roles: Array<{
    key: string;
    name: string;
  }>;
  employee: {
    id: string;
    employeeNo: string;
    fullName: string;
    nickname: string | null;
    workEmail: string | null;
    personalEmail?: string | null;
    phone: string | null;
    avatarUrl: string | null;
    employmentType: string | null;
    status: string;
    joinDate: string | null;
    department: string | null;
    position: string | null;
    manager: {
      id: string;
      fullName: string;
      employeeNo: string;
      position: string | null;
    } | null;
    documents: Array<{
      id: string;
      category: string;
      title: string;
      fileName: string;
      fileKey: string;
      fileSize: number;
      mimeType: string;
      uploadedById: string | null;
      createdAt: string;
    }>;
    assignedAssets: Array<{
      id: string;
      assetTag: string;
      name: string;
      type: string;
      category: string;
      brand: string | null;
      model: string | null;
      serialNumber: string | null;
      assignedAt: string;
      conditionOut: string | null;
      notes: string | null;
    }>;
  } | null;
  sessions: UserSessionItem[];
}

/**
 * Mengambil profil lengkap user saat ini beserta data kepegawaian dan sesi aktif
 */
export async function getCurrentUserProfile(
  userId: string,
  currentToken?: string,
): Promise<UserProfileData | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      roles: {
        include: {
          role: {
            select: {
              key: true,
              name: true,
            },
          },
        },
      },
      employee: {
        include: {
          currentDepartment: {
            select: { name: true },
          },
          currentPosition: {
            select: { title: true },
          },
          manager: {
            select: {
              id: true,
              fullName: true,
              employeeNo: true,
              currentPosition: {
                select: { title: true },
              },
            },
          },
          contracts: {
            where: { status: "ACTIVE" },
            take: 1,
            include: {
              employmentTypeMaster: {
                select: { name: true },
              },
            },
          },
          documents: {
            orderBy: {
              createdAt: "desc",
            },
          },
          assetAssignments: {
            where: {
              returnedAt: null,
            },
            include: {
              asset: true,
            },
            orderBy: {
              assignedAt: "desc",
            },
          },
        },
      },
      sessions: {
        where: {
          expiresAt: {
            gt: new Date(),
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        take: 10,
      },
    },
  });

  if (!user) return null;

  const activeContract = user.employee?.contracts?.[0];
  const employmentType = activeContract?.employmentTypeMaster?.name || activeContract?.type || null;

  const employeeAvatar = user.employee?.photoKey
    ? `/api/documents/${user.employee.photoKey}`
    : null;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image || employeeAvatar,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    roles: user.roles.map((r) => ({
      key: r.role.key,
      name: r.role.name,
    })),
    employee: user.employee
      ? {
          id: user.employee.id,
          employeeNo: user.employee.employeeNo,
          fullName: user.employee.fullName,
          nickname: user.employee.nickname,
          workEmail: user.employee.workEmail,
          personalEmail: user.employee.personalEmail,
          phone: user.employee.phone,
          avatarUrl: employeeAvatar || user.image,
          employmentType,
          status: user.employee.status,
          joinDate: user.employee.joinDate ? user.employee.joinDate.toISOString() : null,
          department: user.employee.currentDepartment?.name ?? null,
          position: user.employee.currentPosition?.title ?? null,
          manager: user.employee.manager
            ? {
                id: user.employee.manager.id,
                fullName: user.employee.manager.fullName,
                employeeNo: user.employee.manager.employeeNo,
                position: user.employee.manager.currentPosition?.title ?? "Manajer",
              }
            : null,
          documents: (user.employee.documents || []).map((d) => ({
            id: d.id,
            category: d.category,
            title: d.title,
            fileName: d.fileName,
            fileKey: d.fileKey,
            fileSize: d.fileSize,
            mimeType: d.mimeType,
            uploadedById: d.uploadedById,
            createdAt: d.createdAt.toISOString(),
          })),
          assignedAssets: (user.employee.assetAssignments || []).map((aa) => ({
            id: aa.id,
            assetTag: aa.asset.assetTag,
            name: aa.asset.name,
            type: aa.asset.type,
            category: aa.asset.category,
            brand: aa.asset.brand,
            model: aa.asset.model,
            serialNumber: aa.asset.serialNumber,
            assignedAt: aa.assignedAt.toISOString(),
            conditionOut: aa.conditionOut,
            notes: aa.notes,
          })),
        }
      : null,
    sessions: user.sessions.map((s) => ({
      id: s.id,
      token: s.token,
      userAgent: s.userAgent,
      ipAddress: formatIpAddress(s.ipAddress),
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      isCurrent: currentToken ? s.token === currentToken : false,
    })),
  };
}
