import { redirect } from "next/navigation";
import { prisma, getModuleFlags, isModuleActive } from "@pspk/db";

export const dynamic = "force-dynamic";

export default async function OrganisasiPage() {
  const flags = await getModuleFlags(prisma);
  if (!isModuleActive(flags, "organization_structure")) {
    redirect("/karyawan");
  }
  redirect("/tata-kelola?tab=organisasi");
}
