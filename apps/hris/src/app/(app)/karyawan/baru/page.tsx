import React from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession, getUserProfile } from "@pspk/auth";
import type { Metadata } from "next";
import {
  getOrgStructureData,
  getManagersList,
  getAssignableRoles,
  getActiveWorkLocations,
  getActiveLegalEntities,
} from "@/server/queries/employee.queries";
import { getActiveEmploymentTypes } from "@/server/queries/employment-type.queries";
import { getCandidatePrefillForOnboarding } from "@/server/queries/recruitment.queries";
import { getSalaryComponents, getStatutoryRates } from "@/server/queries/payroll.queries";
import { getGrades } from "@/server/queries/grade.queries";
import { getPayrollSettings } from "@/server/queries/payroll-settings.queries";
import { WizardEmployeeForm, InitialEmployeeData } from "@/components/karyawan/wizard-employee-form";
import type { CandidateConversionContext } from "@/components/karyawan/form/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pendaftaran Pegawai Baru | HRIS PSPK",
  description: "Formulir pendaftaran pegawai baru PSPK terpadu",
  robots: { index: false, follow: false },
};

interface TambahKaryawanPageProps {
  searchParams: Promise<{
    fromCandidateId?: string;
    fromApplicationId?: string;
  }>;
}

export default async function TambahKaryawanPage({
  searchParams,
}: TambahKaryawanPageProps) {
  const reqHeaders = await headers();
  const session = await getSession(reqHeaders);
  if (!session?.user) {
    redirect("/login");
  }

  const userProfile = await getUserProfile(session.user.id);
  const roleKeys = userProfile?.roles.map((r) => r.role.key) || [];
  const isHrOrAdmin = roleKeys.includes("super_admin") || roleKeys.includes("admin_hr");

  if (!isHrOrAdmin) {
    redirect("/karyawan");
  }

  const isSuperAdmin = roleKeys.includes("super_admin");
  const sp = await searchParams;
  const fromCandidateId = sp.fromCandidateId?.trim() || "";
  const fromApplicationId = sp.fromApplicationId?.trim() || "";

  const [
    departments,
    managers,
    roles,
    employmentTypes,
    workLocations,
    legalEntities,
    masterSalaryComponents,
    grades,
    statutoryRates,
    payrollSettings,
    candidatePrefill,
  ] = await Promise.all([
    getOrgStructureData(),
    getManagersList(),
    getAssignableRoles(),
    getActiveEmploymentTypes(),
    getActiveWorkLocations(),
    getActiveLegalEntities(),
    getSalaryComponents(),
    getGrades(),
    getStatutoryRates(),
    getPayrollSettings(),
    fromCandidateId
      ? getCandidatePrefillForOnboarding(fromCandidateId, fromApplicationId || null)
      : Promise.resolve(null),
  ]);

  let initialData: InitialEmployeeData | null = null;
  let conversionCandidate: CandidateConversionContext | null = null;

  if (candidatePrefill) {
    const isPersonalEmail = !candidatePrefill.email.toLowerCase().endsWith("@pspk.id");
    initialData = {
      id: "",
      fullName: candidatePrefill.fullName,
      workEmail: "",
      personalEmail: isPersonalEmail ? candidatePrefill.email : "",
      phone: candidatePrefill.phone || "",
      address: "",
      employeeNo: "",
      status: "ACTIVE",
      addresses: candidatePrefill.domicileCity
        ? [
            {
              type: "DOMICILE",
              street: "",
              city: candidatePrefill.domicileCity,
            },
          ]
        : [],
      educations:
        candidatePrefill.highestEducation && candidatePrefill.institution
          ? [
              {
                level: candidatePrefill.highestEducation,
                institution: candidatePrefill.institution,
                major: candidatePrefill.major,
                graduationYear: candidatePrefill.graduationYear,
              },
            ]
          : [],
      workExperiences: candidatePrefill.workExperiences.map((we) => ({
        companyName: we.companyName,
        jobTitle: we.jobTitle,
        startDate: we.startDate,
        endDate: we.endDate,
        isCurrent: we.isCurrent,
        description: we.description,
      })),
    };

    conversionCandidate = {
      candidateId: candidatePrefill.candidateId,
      applicationId: candidatePrefill.applicationId,
      applicationTitle: candidatePrefill.applicationTitle,
      fullName: candidatePrefill.fullName,
      email: candidatePrefill.email,
      whitelistedDocsCount: candidatePrefill.whitelistedDocuments.length,
      whitelistedDocuments: candidatePrefill.whitelistedDocuments.map((d) => ({
        id: d.id,
        category: d.category,
        title: d.title,
        fileName: d.fileName,
      })),
      alreadyLinkedEmployeeId: candidatePrefill.linkedEmployeeId,
    };
  }

  return (
    <WizardEmployeeForm
      mode="create"
      departments={departments}
      managers={managers}
      roles={roles}
      isSuperAdmin={isSuperAdmin}
      initialData={initialData}
      employmentTypes={employmentTypes}
      workLocations={workLocations}
      legalEntities={legalEntities}
      conversionCandidate={conversionCandidate}
      masterSalaryComponents={masterSalaryComponents}
      grades={grades}
      statutoryRates={statutoryRates}
      jkkRiskClass={payrollSettings.jkkRiskClass}
    />
  );
}
