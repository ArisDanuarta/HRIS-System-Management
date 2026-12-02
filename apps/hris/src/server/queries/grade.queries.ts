import { prisma } from "@pspk/db";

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
  _count: {
    positions: number;
    employees: number;
  };
}

export async function getGrades(): Promise<GradeItem[]> {
  const grades = await prisma.grade.findMany({
    orderBy: [{ level: "asc" }, { code: "asc" }],
    include: {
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
    _count: g._count,
  }));
}
