import { prisma } from "@pspk/db";
import { AuthContext } from "@pspk/rbac";
import { auth } from "./index";
import { OFFBOARDED_EMPLOYEE_STATUSES, isUserAccountEligible } from "./account-guard";

/**
 * Retrieves the active Better Auth session using standard Web Headers.
 * Fail-closed: returns null if the linked user is inactive or the linked employee has exited.
 */
export async function getSession(headers: Headers) {
  const session = await auth.api.getSession({ headers });
  if (!session?.user?.id) {
    return null;
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      isActive: true,
      employee: {
        select: { status: true, deletedAt: true },
      },
    },
  });

  if (!isUserAccountEligible(dbUser)) {
    return null;
  }

  return session;
}

/**
 * Loads the user's role keys, permissions set, and linked employeeId from database.
 * Used to construct the AuthContext for RBAC checks in server operations.
 */
export async function getAuthContext(userId: string): Promise<AuthContext | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      employee: {
        select: { id: true, status: true, deletedAt: true },
      },
      roles: {
        include: {
          role: {
            include: {
              permissions: {
                include: {
                  permission: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!user || !isUserAccountEligible(user)) {
    return null;
  }

  let employeeId = user.employee && !user.employee.deletedAt ? user.employee.id : null;

  // Auto-heal link jika employeeId belum terhubung tapi ada data pegawai aktif dengan email yang cocok
  if (!employeeId && user.email) {
    try {
      const matchedEmp = await prisma.employee.findFirst({
        where: {
          deletedAt: null,
          status: { notIn: [...OFFBOARDED_EMPLOYEE_STATUSES] },
          OR: [
            { workEmail: user.email },
            { personalEmail: user.email },
          ],
        },
        select: { id: true, userId: true },
      });

      if (matchedEmp) {
        employeeId = matchedEmp.id;
        if (!matchedEmp.userId) {
          await prisma.employee.update({
            where: { id: matchedEmp.id },
            data: { userId: user.id },
          });
        }
      }
    } catch {
      // Abaikan jika error konkurensi database
    }
  }

  const roleKeys: string[] = [];
  const permissionsSet = new Set<string>();

  for (const userRole of user.roles) {
    roleKeys.push(userRole.role.key);
    for (const rp of userRole.role.permissions) {
      permissionsSet.add(rp.permission.key);
    }
  }

  return {
    userId: user.id,
    employeeId,
    roles: roleKeys,
    permissions: permissionsSet,
  };
}

/**
 * Loads full user profile with roles and linked employee details for UI shell.
 */
export async function getUserProfile(userId: string) {
  const profile = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      isActive: true,
      mustChangePassword: true,
      passwordChangedAt: true,
      roles: {
        select: {
          role: {
            select: {
              key: true,
              name: true,
            },
          },
        },
      },
      employee: {
        select: {
          id: true,
          employeeNo: true,
          fullName: true,
          nickname: true,
          workEmail: true,
          deletedAt: true,
          currentDepartmentId: true,
          currentPosition: {
            select: { title: true },
          },
          currentDepartment: {
            select: { name: true },
          },
        },
      },
    },
  });

  if (!profile) {
    return null;
  }

  const activeLinkedEmployee =
    profile.employee && !profile.employee.deletedAt
      ? {
          id: profile.employee.id,
          employeeNo: profile.employee.employeeNo,
          fullName: profile.employee.fullName,
          nickname: profile.employee.nickname,
          workEmail: profile.employee.workEmail,
          currentDepartmentId: profile.employee.currentDepartmentId,
          currentPosition: profile.employee.currentPosition,
          currentDepartment: profile.employee.currentDepartment,
        }
      : null;

  if (profile.isActive && !activeLinkedEmployee && profile.email) {
    try {
      const matchedEmp = await prisma.employee.findFirst({
        where: {
          deletedAt: null,
          status: { notIn: [...OFFBOARDED_EMPLOYEE_STATUSES] },
          OR: [
            { workEmail: profile.email },
            { personalEmail: profile.email },
          ],
        },
        select: {
          id: true,
          employeeNo: true,
          fullName: true,
          nickname: true,
          workEmail: true,
          userId: true,
          currentDepartmentId: true,
          currentPosition: {
            select: { title: true },
          },
          currentDepartment: {
            select: { name: true },
          },
        },
      });

      if (matchedEmp) {
        if (!matchedEmp.userId) {
          await prisma.employee.update({
            where: { id: matchedEmp.id },
            data: { userId: profile.id },
          });
        }
        return {
          ...profile,
          employee: {
            id: matchedEmp.id,
            employeeNo: matchedEmp.employeeNo,
            fullName: matchedEmp.fullName,
            nickname: matchedEmp.nickname,
            workEmail: matchedEmp.workEmail,
            currentDepartmentId: matchedEmp.currentDepartmentId,
            currentPosition: matchedEmp.currentPosition,
            currentDepartment: matchedEmp.currentDepartment,
          },
        };
      }
    } catch {
      // Abaikan jika error pencocokan email
    }
  }

  return {
    ...profile,
    employee: activeLinkedEmployee,
  };
}

export type UserProfile = NonNullable<Awaited<ReturnType<typeof getUserProfile>>>;
