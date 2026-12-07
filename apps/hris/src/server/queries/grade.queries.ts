import { prisma } from "@pspk/db";

export interface GradeAllowanceDefaultItem {
  id: string;
  salaryComponentId: string;
  componentCode: string;
  componentName: string;
  componentType: "EARNING" | "DEDUCTION";
  calcType: string;
  valueType: "AMOUNT" | "PERCENT";
  defaultAmount: number;
}

export interface GradeItem {
  id: string;
  code: string;
  name: string;
  level: number;
  salaryMin: number | null;
  salaryMid: number | null;
  salaryMax: number | null;
  description: string | null;
  isActive: boolean;
  allowanceDefaults: GradeAllowanceDefaultItem[];
  _count: {
    positions: number;
    employees: number;
  };
}

export async function getGrades(): Promise<GradeItem[]> {
  const grades = await prisma.grade.findMany({
    orderBy: [{ level: "asc" }, { code: "asc" }],
    include: {
      allowanceDefaults: {
        include: {
          salaryComponent: {
            select: {
              code: true,
              name: true,
              type: true,
              calcType: true,
            },
          },
        },
        orderBy: { salaryComponent: { sortOrder: "asc" } },
      },
      _count: {
        select: {
          positions: true,
          employees: true,
        },
      },
    },
  });

  return grades.map((g) => ({
    id: g.id,
    code: g.code,
    name: g.name,
    level: g.level,
    salaryMin: g.salaryMin ? Number(g.salaryMin) : null,
    salaryMid: g.salaryMid ? Number(g.salaryMid) : null,
    salaryMax: g.salaryMax ? Number(g.salaryMax) : null,
    description: g.description,
    isActive: g.isActive,
    allowanceDefaults: g.allowanceDefaults.map((ad) => ({
      id: ad.id,
      salaryComponentId: ad.salaryComponentId,
      componentCode: ad.salaryComponent.code,
      componentName: ad.salaryComponent.name,
      componentType: ad.salaryComponent.type,
      calcType: ad.salaryComponent.calcType,
      valueType: ad.valueType,
      defaultAmount: Number(ad.defaultAmount),
    })),
    _count: g._count,
  }));
}
