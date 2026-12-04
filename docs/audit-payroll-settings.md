# Laporan Audit Teknis Sistem Payroll PSPK HRIS

Dokumen ini merupakan hasil audit hanya-baca (*read-only*) terhadap implementasi sistem penggajian (*payroll*) dan pengaturannya di repositori `hris_system_management`. Seluruh temuan merujuk langsung pada berkas kode sumber, skema Prisma, konfigurasi deployment, dan hasil eksekusi unit test pada saat audit dilakukan. Tidak ada perubahan kode, skema, maupun penulisan ke database.

---

## Ringkasan Eksekutif (15 Poin Kunci)

1. **Arsitektur & Stack:** Monorepo Turborepo + pnpm dengan dua aplikasi Next.js `16.3.5` / React `19.2.8` (`apps/hris` port 3001 dan `apps/sysmgmt` port 3002), Prisma `5.22.0` (`multiSchema`), Better Auth `1.2.9`, Zod `3.25.76`, Tailwind CSS v4, tanpa `react-hook-form`. Keduanya berbagi satu database PostgreSQL 17 dalam 3 skema (`core`, `hris`, `sysmgmt`).
2. **Pembagian Penyimpanan Pengaturan:** Saat ini aturan payroll terpecah di tiga lapis: tabel `StatutoryRate` dan `SalaryComponent` serta `PayrollSetting` di DB (`hris`), kode tabel pajak TER/PTKP/Pasal 17/Biaya Jabatan yang di-*hardcode* di `ter-tables.ts` dan `pph21-calculator.ts`, serta properti ikatan kerja (`appliesBpjs`) di `EmploymentTypeMaster`.
3. **Pemilihan Tarif BPJS Berversi:** `resolveActiveStatutoryRate` memilih baris aktif berdasarkan rentang tanggal periode dan mengambil `effectiveFrom` terbaru jika ada beberapa kandidat, tetapi jika tidak ada tarif aktif, `computeBpjsContribution` diam-diam mengembalikan `0` tanpa galat (*silent zero*).
4. **Celah Validasi Tumpang Tindih Tarif:** `createStatutoryRateAction` dan `updateStatutoryRateAction` hanya menolak baris dengan kombinasi persis sama (`program + party + riskClass + effectiveFrom`), bukan tumpang tindih rentang tanggal. Jika `autoClosePrevious` tidak dicentang atau saat edit, rentang tanggal bisa tumpang tindih.
5. **Empat Pemanggil Logika Kompensasi dengan Hasil Tidak Sepenuhnya Konsisten:** Terdapat `calculatePeriodPayroll` (`payroll.service.ts`), `computeCompensationSimulation` (`compensation-simulation.ts`), simulasi profil (`karyawan/[id]/page.tsx:598`), dan PDF profil (`employee-profile-pdf.ts:941`). Simulasi UI tidak menyaring komponen master `isActive: true`, memakai logika fallback `appliesBpjs` yang berbeda dari payroll server, dan PDF profil men-*hardcode* `baseSalary * 0.01` tanpa batas upah maupun komponen tunjangan tetap.
6. **Komponen `NON_TAXABLE` Masuk `taxableGross`:** Terkonfirmasi **BENAR**. `payslip-calculator-core.ts:604-606` menjumlahkan semua baris `EARNING` yang kodenya tidak diawali `ER_` tanpa menyaring `taxTreatment === "NON_TAXABLE"`.
7. **`GROSS_UP` Belum Iteratif:** Terkonfirmasi **BENAR**. `payslip-calculator-core.ts:617-708` menghitung PPh 21 satu kali sebelum menambahkan `ALW_TAX`, lalu menambahkan tunjangan dan potongan pajak sebesar nominal yang sama.
8. **Rekonsiliasi Desember Menghitung Slip THR ke `monthsWorked`:** Terkonfirmasi **BENAR**. `payroll.service.ts:233-240` mengambil semua slip tahun berjalan dengan `month < 12` tanpa filter `kind: "REGULAR"`, sehingga `pastPayslips.length + 1` ikut bertambah oleh slip THR.
9. **Lebih Bayar PPh 21 Desember Dikunci ke Nol:** Terkonfirmasi **BENAR**. `payslip-calculator-core.ts:658` menerapkan `Math.max(0, annualResult.pph21December)` dan tidak membuat baris pengembalian pajak ketika hasil akhir tahun negatif.
10. **Batas Upah JP Rp11.086.300 (Maret 2026+):** Di kode *seed* (`reference-data.ts:593-613`) sudah ada untuk periode mulai `2026-03-01`, namun isi database produksi aktual **BELUM TERVERIFIKASI** dan perlu dicek dengan kueri baca SQL.
11. **Kebijakan THR, Prorata, Lembur, dan Potongan Absensi:** Tidak ada rumus khusus THR 1/12 atau prorata masa kerja (periode `THR` menjalankan mesin bulanan yang sama dengan kelonggaran validasi timesheet per jam). Tidak ada rumus pengali lembur otomatis maupun potongan absensi otomatis.
12. **Snapshot vs Bacaan Live pada Slip:** Angka finansial slip (`grossAmount`, `netAmount`, `pph21Amount`, `terRate`, `PayslipLine`) tersimpan di DB, dan cetak/pratinjau slip membaca `Payslip.snapshot` lebih dulu, namun tabel daftar periode admin, ekspor CSV bank, ekspor Excel ledger, dan sebagian respons `getMyPayslipDetail` masih membaca field pegawai *live* (`bankName`, `bankAccountEnc`, `fullName`, jabatan, PTKP).
13. **Status Terkunci dan Revert:** Periode `LOCKED` tidak bisa dihitung ulang, diubah jamnya, atau di-revert. Namun periode `PUBLISHED` masih bisa dihitung ulang langsung atau di-revert ke `DRAFT` (menghapus semua baris slip dan melepaskan tautan timesheet).
14. **Inkonsistensi Pengecekan RBAC:** Matrix `@pspk/rbac` mendefinisikan `hris.payroll.read:all` dan `hris.payroll.manage:all`, tetapi halaman serta Server Action modul payroll, pengaturan payroll, grade, dan ikatan kerja mengecek `role.key` (`super_admin` atau `admin_hr`) langsung, bukan `assertCan()`. Ditemukan pula satu Server Action kepegawaian tanpa cek sesi (`checkEmployeeNoAvailabilityAction`).
15. **Kesiapan Unit Test:** Seluruh 14 berkas test payroll dan pajak berjalan dengan mock Prisma (tanpa DB asli) dan seluruhnya lulus (**14 berkas test, 98 kasus uji lulus**).

---

## A. Arsitektur

### A.1 Struktur Monorepo dan Versi Paket

Konfigurasi workspace didefinisikan di `pnpm-workspace.yaml` (mencakup `apps/*` dan `packages/*`) dan `turbo.json` (`tasks`: `generate`, `build`, `dev`, `lint`, `typecheck`, `test`). Versi engine utama pada root `package.json`: Node `>=22`, `pnpm@11.25.0`, `turbo ^2.11.13`, `typescript ^5`, `vitest ^5.0.1`.

| Komponen / Lokasi | Nama Paket | Versi Terpasang | Peran Terkait Payroll |
| --- | --- | --- | --- |
| App HRIS | `@pspk/hris` (`apps/hris/package.json`) | Next.js `16.3.5`, React `19.2.8` | Antarmuka payroll, tata kelola HR, profil pegawai, slip gaji, API dokumen |
| App SysMgmt | `@pspk/sysmgmt` (`apps/sysmgmt/package.json`) | Next.js `16.3.5`, React `19.2.8` | Manajemen user, role, audit log terpusat (tidak ada modul hitung payroll) |
| Database | `@pspk/db` (`packages/db/package.json`) | Prisma `^5.22.0`, `@prisma/client ^5.22.0` | Skema multi-schema PostgreSQL, migrasi, `sync-prod`, seed, `writeAudit` |
| Autentikasi | `@pspk/auth` (`packages/db/package.json`) | `better-auth ^1.2.9` | Manajemen sesi DB, `getSession`, `getUserProfile`, `getAuthContext` |
| Otorisasi | `@pspk/rbac` (`packages/rbac/package.json`) | Workspace internal | Definisi permission & role sistem, helper `can()` dan `assertCan()` |
| Utilitas | `@pspk/shared` (`packages/shared/package.json`) | Zod `^3.24.2` | Enkripsi AES-256-GCM, format rupiah/tanggal, sanitasi CSV, tautan regulasi |
| Storage | `@pspk/storage` | Workspace internal | Abstraksi penyimpanan berkas lokal (slip, timesheet, aset branding kop) |
| UI & Brand | `@pspk/ui` (`packages/ui/package.json`) | `lucide-react ^1.47.0`, `motion ^14.5.0` | Token warna/font `brand.css`, komponen umum (`Button`, `Input`, `states`, dll.) |
| Validasi & Form | `apps/hris/package.json` | `zod ^3.25.76` | Validasi input di Server Action; form memakai React controlled state (hasil `grep` memastikan `react-hook-form` **TIDAK DITEMUKAN** di seluruh repo) |
| Styling & Ekspor | `apps/hris/package.json` | `tailwindcss ^4`, `exceljs ^4.4.0`, `pdfkit ^0.20.2`, `xlsx ^0.18.5` | Styling UI, ekspor Excel payroll ledger, PDF profil pegawai |

### A.2 Pola Akses Data

1. **Server Component (`apps/hris/src/app/(app)/**/*.tsx`):** Memeriksa sesi (`getSession`) dan otorisasi awal, lalu memanggil layer query (`*.queries.ts`) secara paralel melalui `Promise.all`, kemudian meneruskan data yang sudah diserialisasi (mengubah `Decimal` ke `number` dan `Date` ke `string`/`Date`) ke Client Component.
2. **Query Layer (`apps/hris/src/server/queries/*.queries.ts`):** Membaca data dari `prisma` (`@pspk/db`) untuk kebutuhan halaman dan ekspor. Khusus `getMyPayslips` dan `getMyPayslipDetail` di `payslip.queries.ts:128,233` memanggil `assertCan(ctx, "hris.payslip.read:own", ...)`.
3. **Server Actions (`apps/hris/src/server/actions/*.actions.ts`):** Menangani seluruh mutasi dari form/modal dengan direktif `"use server"`. Pola umumnya: verifikasi hak akses (`assertHrAdmin()` atau `getActorInfo()`), validasi Zod, panggil service atau Prisma langsung, tulis `writeAudit()`, dan panggil `revalidatePath()`.
4. **Service Layer & Pure Engine:**
   - Orkestrasi mutasi database transaksi berada di `apps/hris/src/server/services/payroll.service.ts` dan `employment-type.service.ts`.
   - Mesin kalkulasi murni yang dapat dijalankan di server maupun browser berada di `apps/hris/src/lib/payroll/payslip-calculator-core.ts` (dibungkus di server oleh `apps/hris/src/server/services/payroll/payslip-calculator.ts`), didukung tabel pajak di `apps/hris/src/server/services/tax/ter-tables.ts` dan `pph21-calculator.ts`.
5. **API Route:** Akses file (unggahan aset branding kop surat, tanda tangan, stempel, lampiran timesheet, dokumen kontrak) dilayani lewat `apps/hris/src/app/api/documents/[...path]/route.ts`.

### A.3 Deployment, Migrasi, dan Database Bersama

- **Deployment:** Konfigurasi Docker produksi (`docker-compose.prod.yml`) menggunakan PostgreSQL 17, reverse proxy Caddy (`docker/caddy/Caddyfile`), serta satu `Dockerfile.next` (`docker/Dockerfile.next`) untuk membangun kedua aplikasi Next.js dengan `output: "standalone"` (`apps/hris/next.config.ts:6`).
- **Migrasi & Sinkronisasi Produksi:** Container `migrate` (`docker/Dockerfile.migrate`) menjalankan `pnpm --filter @pspk/db deploy:prod` (`packages/db/package.json`), yaitu `prisma migrate deploy && tsx prisma/sync-prod.ts`. Skrip `sync-prod.ts` menyinkronkan data referensi produksi secara idempoten (role, permission, default work schedule, default `PayrollSetting`, `SALARY_COMPONENT_SEEDS`, dan `BASE_STATUTORY_RATES`).
- **Database Bersama:** Ya. Kedua aplikasi di repo ini (`apps/hris` dan `apps/sysmgmt`) memakai **satu database PostgreSQL yang sama** dengan tiga skema terpisah: `core`, `hris`, dan `sysmgmt` (`packages/db/prisma/schema/base.prisma`). Model lintas aplikasi (`User`, `Role`, `Permission`, `AuditLog`, `Notification`, `SystemSetting`) berada di skema `core`. Tidak ada aplikasi eksternal lain (seperti Pemantik) yang berbagi database ini di dalam konfigurasi repo (`AGENTS.md` Bagian 1).

---

## B. Database

### B.1 Definisi Model dan Enum Prisma Terkait Payroll

#### Skema `core` (`packages/db/prisma/schema/core.prisma`)

```prisma
// core.prisma:127-147
model AuditLog {
  id          String   @id @default(uuid())
  occurredAt  DateTime @default(now()) @map("occurred_at") @db.Timestamptz(6)
  actorUserId String?  @map("actor_user_id")
  actorEmail  String   @map("actor_email")
  app         String   // hris, sysmgmt, system
  action      String   // CREATE, UPDATE, DELETE, LOGIN, VIEW_SENSITIVE, etc.
  entityType  String   @map("entity_type")
  entityId    String?  @map("entity_id")
  before      Json?
  after       Json?
  ip          String?
  userAgent   String?  @map("user_agent")
  requestId   String?  @map("request_id")

  @@index([occurredAt])
  @@index([actorUserId])
  @@index([entityType, entityId])
  @@map("audit_logs")
  @@schema("core")
}

// core.prisma:168-181
model SystemSetting {
  id          String   @id @default(uuid())
  key         String   @unique
  value       String
  category    String   @default("MODULE")
  description String?
  updatedBy   String?  @map("updated_by")
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)

  @@index([category])
  @@map("system_settings")
  @@schema("core")
}
```

#### Enum Skema `hris` (`packages/db/prisma/schema/hris.prisma`)

```prisma
// hris.prisma:29-48
enum PtkpStatus {
  TK_0
  TK_1
  TK_2
  TK_3
  K_0
  K_1
  K_2
  K_3

  @@schema("hris")
}

enum TaxMethod {
  GROSS
  GROSS_UP
  NETT

  @@schema("hris")
}

// hris.prisma:111-133
enum EmploymentType {
  PERMANENT
  FIXED_TERM
  PART_TIME_PROJECT

  @@schema("hris")
}

enum WageType {
  MONTHLY
  HOURLY

  @@schema("hris")
}

enum ContractStatus {
  ACTIVE
  EXPIRED
  TERMINATED
  RENEWED

  @@schema("hris")
}

// hris.prisma:165-250
enum PayrollStatus {
  DRAFT
  CALCULATED
  APPROVED
  PUBLISHED
  LOCKED

  @@schema("hris")
}

enum PayrollKind {
  REGULAR
  THR

  @@schema("hris")
}

enum SalaryComponentType {
  EARNING
  DEDUCTION

  @@schema("hris")
}

enum SalaryCalcType {
  FIXED
  PERCENT_OF_BASE
  MANUAL

  @@schema("hris")
}

enum SalaryComponentCategory {
  BASE
  ALLOWANCE_FIXED
  ALLOWANCE_NONFIXED
  EMPLOYER_BENEFIT
  EMPLOYEE_CONTRIBUTION
  TAX
  OTHER

  @@schema("hris")
}

enum SalaryTaxTreatment {
  TAXABLE_CASH
  TAXABLE_NATURA
  NON_TAXABLE
  PENSION_DEDUCTION

  @@schema("hris")
}

enum SalaryValueType {
  AMOUNT
  PERCENT

  @@schema("hris")
}

enum StatutoryProgram {
  BPJS_KES
  JHT
  JP
  JKK
  JKM

  @@schema("hris")
}

enum StatutoryParty {
  EMPLOYER
  EMPLOYEE

  @@schema("hris")
}

enum JkkRiskClass {
  VERY_LOW
  LOW
  MEDIUM
  HIGH
  VERY_HIGH

  @@schema("hris")
}
```

#### Model Skema `hris` (`packages/db/prisma/schema/hris.prisma`)

```prisma
// hris.prisma:397-415
model Grade {
  id          String   @id @default(uuid())
  code        String   @unique
  name        String
  level       Int      @default(0)
  salaryMin   Decimal? @map("salary_min") @db.Decimal(15, 2)
  salaryMid   Decimal? @map("salary_mid") @db.Decimal(15, 2)
  salaryMax   Decimal? @map("salary_max") @db.Decimal(15, 2)
  description String?
  isActive    Boolean  @default(true) @map("is_active")
  createdAt   DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt   DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)

  positions Position[]
  employees Employee[]

  @@map("grades")
  @@schema("hris")
}

// hris.prisma:436-527
model Employee {
  id                    String         @id @default(uuid())
  employeeNo            String         @unique @map("employee_no")
  userId                String?        @unique @map("user_id")
  fullName              String         @map("full_name")
  nickname              String?
  workEmail             String?        @unique @map("work_email")
  personalEmail         String?        @map("personal_email")
  phone                 String?
  birthDate             DateTime?      @map("birth_date") @db.Date
  birthPlace            String?        @map("birth_place")
  gender                Gender?
  maritalStatus         MaritalStatus? @map("marital_status")
  ptkpStatus            PtkpStatus     @default(TK_0) @map("ptkp_status")
  taxMethod             TaxMethod      @default(GROSS) @map("tax_method")
  // Alamat lama (deprecated: gunakan relasi addresses ke EmployeeAddress)
  address                  String?
  religion                 Religion?
  citizenship              Citizenship                @default(WNI)
  bloodType                BloodType?                 @map("blood_type")
  motherName               String?                    @map("mother_name")
  landlinePhone            String?                    @map("landline_phone")
  emergencyContactRelation String?                    @map("emergency_contact_relation")
  passportKitasEnc         String?                    @map("passport_kitas_enc")
  bpjsKesNoEnc             String?                    @map("bpjs_kes_no_enc")
  bpjsTkNoEnc              String?                    @map("bpjs_tk_no_enc")
  probationEndDate         DateTime?                  @map("probation_end_date") @db.Date
  workLocationId           String?                    @map("work_location_id")
  legalEntityId            String?                    @map("legal_entity_id")
  emergencyContactName     String?                    @map("emergency_contact_name")
  emergencyContactPhone String?        @map("emergency_contact_phone")
  nikEnc                String?        @map("nik_enc")
  npwpEnc               String?        @map("npwp_enc")
  bankName              String?        @map("bank_name")
  bankAccountEnc        String?        @map("bank_account_enc")
  bankAccountName       String?        @map("bank_account_name")
  joinDate              DateTime       @map("join_date") @db.Date
  endDate               DateTime?      @map("end_date") @db.Date
  status                EmployeeStatus @default(ACTIVE)
  managerId             String?        @map("manager_id")
  currentPositionId     String?        @map("current_position_id")
  currentDepartmentId   String?        @map("current_department_id")
  gradeOverrideId       String?        @map("grade_override_id")
  photoKey              String?        @map("photo_key")
  deletedAt             DateTime?      @map("deleted_at") @db.Timestamptz(6)
  createdAt             DateTime       @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt             DateTime       @updatedAt @map("updated_at") @db.Timestamptz(6)

  user              User?                      @relation(fields: [userId], references: [id], onDelete: SetNull)
  manager           Employee?                  @relation("ManagerSubordinates", fields: [managerId], references: [id])
  directReports     Employee[]                 @relation("ManagerSubordinates")
  currentPosition   Position?                  @relation(fields: [currentPositionId], references: [id])
  currentDepartment Department?                @relation(fields: [currentDepartmentId], references: [id])
  gradeOverride     Grade?                     @relation(fields: [gradeOverrideId], references: [id], onDelete: SetNull)
  workLocation        WorkLocation?              @relation(fields: [workLocationId], references: [id], onDelete: SetNull)
  legalEntity         LegalEntity?               @relation(fields: [legalEntityId], references: [id], onDelete: SetNull)
  addresses           EmployeeAddress[]
  familyMembers       EmployeeFamilyMember[]
  educations          EmployeeEducation[]
  trainings           EmployeeTraining[]
  workExperiences     EmployeeWorkExperience[]
  contracts           EmploymentContract[]
  histories         EmploymentHistory[]
  attendances       Attendance[]
  leaveBalances     LeaveBalance[]
  leaveRequests     LeaveRequest[]
  salaryComponents  EmployeeSalaryComponent[]
  payslips          Payslip[]
  performanceGoals  PerformanceGoal[]
  reviewsReceived   PerformanceReview[]        @relation("EmployeeReviews")
  reviewsGiven      PerformanceReview[]        @relation("ManagerReviews")
  onboardingTasks     OnboardingTask[]
  assetAssignments    AssetAssignment[]
  managedCredentials  Credential[]
  timesheetsSubmitted TimesheetSubmission[]
  timesheetsAssigned  TimesheetReviewer[]
  timesheetEntries    TimesheetEntry[]
  documents           EmployeeDocument[]
  calendarEvents      CalendarEvent[]
  broadcastsSent      EmailBroadcast[]           @relation("SenderBroadcasts")
  broadcastRecipients EmailBroadcastRecipient[]
  sourceCandidate     Candidate?                 @relation("CandidateToEmployee")

  @@index([status])
  @@index([managerId])
  @@index([currentDepartmentId])
  @@index([gradeOverrideId])
  @@index([workLocationId])
  @@index([legalEntityId])
  @@map("employees")
  @@schema("hris")
}

// hris.prisma:582-625
model EmploymentTypeMaster {
  id                String              @id @default(uuid())
  code              String              @unique
  name              String
  category          EmploymentType      @default(FIXED_TERM)
  wageType          WageType            @default(MONTHLY) @map("wage_type")
  appliesBpjs       Boolean             @default(true) @map("applies_bpjs")
  defaultHourlyRate Decimal?            @map("default_hourly_rate") @db.Decimal(15, 2)
  description       String?
  isActive          Boolean             @default(true) @map("is_active")
  createdAt         DateTime            @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt         DateTime            @updatedAt @map("updated_at") @db.Timestamptz(6)

  contracts         EmploymentContract[]

  @@map("employment_types")
  @@schema("hris")
}

model EmploymentContract {
  id                   String                @id @default(uuid())
  employeeId           String                @map("employee_id")
  contractNo           String?               @map("contract_no")
  type                 EmploymentType
  employmentTypeId     String?               @map("employment_type_id")
  startDate            DateTime              @map("start_date") @db.Date
  endDate              DateTime?             @map("end_date") @db.Date
  baseSalary           Decimal?              @map("base_salary") @db.Decimal(15, 2)
  wageType             WageType              @default(MONTHLY) @map("wage_type")
  hourlyRate           Decimal?              @map("hourly_rate") @db.Decimal(15, 2)
  documentKey          String?               @map("document_key")
  status               ContractStatus        @default(ACTIVE)
  notes                String?
  createdAt            DateTime              @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt            DateTime              @updatedAt @map("updated_at") @db.Timestamptz(6)

  employee             Employee              @relation(fields: [employeeId], references: [id], onDelete: Cascade)
  employmentTypeMaster EmploymentTypeMaster? @relation(fields: [employmentTypeId], references: [id], onDelete: SetNull)

  @@index([employeeId, status])
  @@index([employmentTypeId])
  @@map("employment_contracts")
  @@schema("hris")
}

// hris.prisma:741-922
model PayrollPeriod {
  id         String        @id @default(uuid())
  year       Int
  month      Int
  kind       PayrollKind   @default(REGULAR)
  status     PayrollStatus @default(DRAFT)
  cutoffDate DateTime?     @map("cutoff_date") @db.Date
  lockedAt   DateTime?     @map("locked_at") @db.Timestamptz(6)
  createdAt  DateTime      @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt  DateTime      @updatedAt @map("updated_at") @db.Timestamptz(6)

  payslips             Payslip[]
  timesheetSubmissions TimesheetSubmission[]

  @@unique([year, month, kind])
  @@map("payroll_periods")
  @@schema("hris")
}

model SalaryComponent {
  id           String                  @id @default(uuid())
  code         String                  @unique
  name         String
  type         SalaryComponentType
  calcType     SalaryCalcType          @map("calc_type")
  defaultValue Decimal?                @map("default_value") @db.Decimal(15, 2)
  category     SalaryComponentCategory @default(OTHER)
  taxTreatment SalaryTaxTreatment    @default(TAXABLE_CASH) @map("tax_treatment")
  inBpjsBase   Boolean                 @default(false) @map("in_bpjs_base")
  isPinned     Boolean                 @default(false) @map("is_pinned")
  slotCode     String?                 @map("slot_code")
  sortOrder    Int                     @default(100) @map("sort_order")
  isSystem     Boolean                 @default(false) @map("is_system")
  isActive     Boolean                 @default(true) @map("is_active")
  createdAt    DateTime                @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt    DateTime                @updatedAt @map("updated_at") @db.Timestamptz(6)

  employeeComponents EmployeeSalaryComponent[]
  payslipLines       PayslipLine[]

  @@map("salary_components")
  @@schema("hris")
}

model EmployeeSalaryComponent {
  id            String          @id @default(uuid())
  employeeId    String          @map("employee_id")
  componentId   String          @map("component_id")
  valueType     SalaryValueType @default(AMOUNT) @map("value_type")
  amount        Decimal         @db.Decimal(15, 2)
  effectiveFrom DateTime        @map("effective_from") @db.Date
  effectiveTo   DateTime?       @map("effective_to") @db.Date
  note          String?
  createdAt     DateTime        @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt     DateTime        @updatedAt @map("updated_at") @db.Timestamptz(6)

  employee  Employee        @relation(fields: [employeeId], references: [id], onDelete: Cascade)
  component SalaryComponent @relation(fields: [componentId], references: [id], onDelete: Cascade)

  @@index([employeeId])
  @@map("employee_salary_components")
  @@schema("hris")
}

model StatutoryRate {
  id            String           @id @default(uuid())
  program       StatutoryProgram
  party         StatutoryParty
  riskClass     JkkRiskClass?    @map("risk_class")
  rate          Decimal          @db.Decimal(7, 5)
  wageCap       Decimal?         @map("wage_cap") @db.Decimal(15, 2)
  effectiveFrom DateTime         @map("effective_from") @db.Date
  effectiveTo   DateTime?        @map("effective_to") @db.Date
  note          String?
  sourceRef     String?          @map("source_ref")
  sourceUrl     String?          @map("source_url")
  createdAt     DateTime         @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt     DateTime         @updatedAt @map("updated_at") @db.Timestamptz(6)

  @@index([program, party, effectiveFrom])
  @@map("statutory_rates")
  @@schema("hris")
}

model Payslip {
  id             String        @id @default(uuid())
  periodId       String        @map("period_id")
  employeeId     String        @map("employee_id")
  grossAmount        Decimal       @map("gross_amount") @db.Decimal(15, 2)
  cashEarningsAmount Decimal?      @map("cash_earnings_amount") @db.Decimal(15, 2)
  totalDeduction     Decimal       @map("total_deduction") @db.Decimal(15, 2)
  netAmount          Decimal       @map("net_amount") @db.Decimal(15, 2)
  taxableGross       Decimal?      @map("taxable_gross") @db.Decimal(15, 2)
  pph21Amount        Decimal?      @map("pph21_amount") @db.Decimal(15, 2)
  terCategory        String?       @map("ter_category")
  terRate            Decimal?      @map("ter_rate") @db.Decimal(5, 4)
  snapshot           Json?
  wageType              WageType      @default(MONTHLY) @map("wage_type")
  totalHours            Decimal?      @map("total_hours") @db.Decimal(8, 2)
  hourlyRate            Decimal?      @map("hourly_rate") @db.Decimal(15, 2)
  timesheetKey          String?       @map("timesheet_key")
  timesheetSubmissionId String?       @map("timesheet_submission_id")
  hoursAdjusted         Boolean       @default(false) @map("hours_adjusted")
  originalTotalHours    Decimal?      @map("original_total_hours") @db.Decimal(8, 2)
  hoursAdjustmentNote   String?       @map("hours_adjustment_note")
  status                PayrollStatus @default(DRAFT)
  publishedAt           DateTime?     @map("published_at") @db.Timestamptz(6)
  pdfKey                String?       @map("pdf_key")
  createdAt             DateTime      @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt             DateTime      @updatedAt @map("updated_at") @db.Timestamptz(6)

  period              PayrollPeriod        @relation(fields: [periodId], references: [id], onDelete: Cascade)
  employee            Employee             @relation(fields: [employeeId], references: [id], onDelete: Cascade)
  timesheetSubmission TimesheetSubmission? @relation(fields: [timesheetSubmissionId], references: [id], onDelete: SetNull)
  lines               PayslipLine[]

  @@unique([periodId, employeeId])
  @@index([employeeId, status])
  @@map("payslips")
  @@schema("hris")
}

model PayslipLine {
  id           String              @id @default(uuid())
  payslipId    String              @map("payslip_id")
  componentId  String?             @map("component_id")
  code         String?
  label        String
  type         SalaryComponentType
  section      SalaryComponentType?
  sortOrder    Int                 @default(100) @map("sort_order")
  isPinned     Boolean             @default(false) @map("is_pinned")
  taxTreatment SalaryTaxTreatment? @map("tax_treatment")
  amount       Decimal             @db.Decimal(15, 2)

  payslip   Payslip          @relation(fields: [payslipId], references: [id], onDelete: Cascade)
  component SalaryComponent? @relation(fields: [componentId], references: [id], onDelete: SetNull)

  @@index([payslipId])
  @@map("payslip_lines")
  @@schema("hris")
}

model PayrollSetting {
  id                    String   @id @default(uuid())

  // A. Identitas Lembaga & Kop Dokumen
  institutionName       String   @default("Pusat Studi Pendidikan dan Kebijakan") @map("institution_name")
  subHeader             String   @default("HR & Finance Division • Sistem Penggajian Elektronik") @map("sub_header")
  addressLine           String?  @map("address_line")
  logoKey               String?  @map("logo_key")
  headerBannerKey       String?  @map("header_banner_key")
  borderStyle           String   @default("NAVY_SOLID") @map("border_style")
  disclaimerText        String   @default("Dokumen ini diterbitkan secara elektronik oleh Divisi SDM & Keuangan Pusat Studi Pendidikan dan Kebijakan (PSPK). Sah tanpa tanda tangan basah.") @map("disclaimer_text")

  // B. Rekening Bank Pengirim Penggajian PSPK
  senderBankName        String   @default("Bank Central Asia (BCA)") @map("sender_bank_name")
  senderBankAccountEnc  String?  @map("sender_bank_account_enc")
  senderAccountName     String   @default("Pusat Studi Pendidikan dan Kebijakan") @map("sender_account_name")
  senderBranch          String?  @map("sender_branch")
  payrollTransferNote   String   @default("Payroll Gaji PSPK") @map("payroll_transfer_note")

  // C. Penandatangan Resmi Dokumen & Stempel Lembaga
  authorizedSignerName  String?  @map("authorized_signer_name")
  authorizedSignerTitle String?  @map("authorized_signer_title")
  signatureKey          String?      @map("signature_key")
  stampKey              String?      @map("stamp_key")

  // D. Konfigurasi Aturan & Tampilan Slip Gaji
  jkkRiskClass          JkkRiskClass @default(VERY_LOW) @map("jkk_risk_class")
  showBankInfo          Boolean      @default(true) @map("show_bank_info")
  bpjsFootnoteText      String?      @map("bpjs_footnote_text")
  nettTaxFootnoteText   String?      @map("nett_tax_footnote_text")

  isDefault             Boolean      @default(true) @map("is_default")
  updatedByUserId       String?  @map("updated_by_user_id")
  createdAt             DateTime @default(now())   @map("created_at") @db.Timestamptz(6)
  updatedAt             DateTime @updatedAt        @map("updated_at") @db.Timestamptz(6)

  @@map("payroll_settings")
  @@schema("hris")
}
```

### B.2 Nilai Seed & Default Referensi

Sumber utama: `packages/db/src/reference-data.ts`, disinkronkan oleh `packages/db/src/sync-prod.ts:257-331` saat deploy produksi dan juga dipakai oleh `prisma/seed.ts`.

#### 1. `DEFAULT_PAYROLL_SETTING` (`packages/db/src/reference-data.ts:89-101`)
- `institutionName`: `"Pusat Studi Pendidikan & Kebijakan"`
- `subHeader`: `"HR & Finance Division • Sistem Penggajian Elektronik"`
- `addressLine`: `"Gedung Edukasi Lt. 3, Jl. Kebijakan No. 45, Jakarta Selatan"`
- `borderStyle`: `"NAVY_SOLID"`
- `senderBankName`: `"Bank Central Asia (BCA)"`
- `senderAccountName`: `"Pusat Studi Pendidikan dan Kebijakan"`
- `senderBranch`: `"KCU Jakarta Rasuna Said"`
- `payrollTransferNote`: `"Payroll Gaji Pegawai PSPK"`
- `isDefault`: `true` (nilai kolom `jkkRiskClass` memakai bawaan skema `VERY_LOW` dan `showBankInfo` memakai `true`).

#### 2. `DEFAULT_EMPLOYMENT_TYPES` (`packages/db/src/reference-data.ts:20-77`)

| `code` | `name` | `category` | `wageType` | `appliesBpjs` | `defaultHourlyRate` |
| --- | --- | --- | --- | --- | --- |
| `PERMANENT` | Pegawai Tetap (Permanent) | `PERMANENT` | `MONTHLY` | `true` | `null` |
| `PKWT_RISET` | PKWT Riset Kebijakan (Gaji Bulanan) | `FIXED_TERM` | `MONTHLY` | `true` | `null` |
| `PKWT_HOURLY` | PKWT Freelance / Peneliti Lepas (Upah Per Jam) | `FIXED_TERM` | `HOURLY` | `false` | `30000` |
| `PART_TIME_PROJECT` | Paruh Waktu / Proyek Ad-Hoc | `PART_TIME_PROJECT` | `MONTHLY` | `false` | `null` |
| `INTERNSHIP` | Program Magang Riset (Internship) | `PART_TIME_PROJECT` | `MONTHLY` | `false` | `null` |

#### 3. `SALARY_COMPONENT_SEEDS` (`packages/db/src/reference-data.ts:173-477`)

Saat `sync-prod.ts:267-281` berjalan, `upsert` memperbarui atribut struktural (`category`, `taxTreatment`, `inBpjsBase`, `isPinned`, `slotCode`, `sortOrder`, `isSystem`), **tanpa menimpa** perubahan `name` atau `isActive` yang sudah diatur HR.

| `code` | `name` | `type` | `calcType` | `defaultValue` | `category` | `taxTreatment` | `inBpjsBase` | `isPinned` | `slotCode` | `sortOrder` | `isSystem` | `isActive` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `BASE_SALARY` | Gaji Pokok | `EARNING` | `FIXED` | 0 | `BASE` | `TAXABLE_CASH` | `true` | `true` | `BASE_SALARY` | 10 | `true` | `false` |
| `ALLOWANCE_POSITION` | Tunjangan Jabatan | `EARNING` | `MANUAL` | 0 | `ALLOWANCE_FIXED` | `TAXABLE_CASH` | `true` | `true` | `ALW_POSITION` | 20 | `false` | `true` |
| `ALLOWANCE_COMMUNICATION` | Tunjangan Komunikasi | `EARNING` | `MANUAL` | 0 | `ALLOWANCE_FIXED` | `TAXABLE_CASH` | `true` | `true` | `ALW_COMMUNICATION` | 30 | `false` | `true` |
| `ALW_DAILY` | Tunjangan Harian | `EARNING` | `MANUAL` | 0 | `ALLOWANCE_NONFIXED` | `TAXABLE_CASH` | `false` | `true` | `ALW_DAILY` | 40 | `false` | `true` |
| `ALLOWANCE_OTHER` | Tunjangan Lainnya | `EARNING` | `MANUAL` | 0 | `ALLOWANCE_NONFIXED` | `TAXABLE_CASH` | `false` | `true` | `ALW_OTHER` | 50 | `false` | `true` |
| `ALLOWANCE_TRANSPORT` | Tunjangan Transportasi & Mobilitas | `EARNING` | `MANUAL` | 0 | `ALLOWANCE_NONFIXED` | `TAXABLE_CASH` | `false` | `false` | `null` | 55 | `false` | `true` |
| `ER_JKK_EARN` | Tunjangan Premi JKK (Yayasan) | `EARNING` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `TAXABLE_NATURA` | `false` | `true` | `ER_JKK_EARN` | 60 | `true` | `true` |
| `ER_JKM_EARN` | Tunjangan Premi JKM (Yayasan) | `EARNING` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `TAXABLE_NATURA` | `false` | `true` | `ER_JKM_EARN` | 70 | `true` | `true` |
| `ER_JHT_EARN` | Tunjangan Premi JHT (Yayasan) | `EARNING` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `NON_TAXABLE` | `false` | `true` | `ER_JHT_EARN` | 80 | `true` | `true` |
| `ER_JP_EARN` | Tunjangan Premi JP (Yayasan) | `EARNING` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `NON_TAXABLE` | `false` | `true` | `ER_JP_EARN` | 90 | `true` | `true` |
| `ER_KES_EARN` | Tunjangan BPJS Kes (Yayasan) | `EARNING` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `TAXABLE_NATURA` | `false` | `true` | `ER_KES_EARN` | 100 | `true` | `true` |
| `ER_JKK_DED` | Premi JKK (Yayasan) | `DEDUCTION` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `NON_TAXABLE` | `false` | `true` | `ER_JKK_DED` | 210 | `true` | `true` |
| `ER_JKM_DED` | Premi JKM (Yayasan) | `DEDUCTION` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `NON_TAXABLE` | `false` | `true` | `ER_JKM_DED` | 220 | `true` | `true` |
| `ER_JHT_DED` | Premi JHT (Yayasan) | `DEDUCTION` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `NON_TAXABLE` | `false` | `true` | `ER_JHT_DED` | 230 | `true` | `true` |
| `ER_JP_DED` | Premi JP (Yayasan) | `DEDUCTION` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `NON_TAXABLE` | `false` | `true` | `ER_JP_DED` | 240 | `true` | `true` |
| `ER_KES_DED` | Premi BPJS Kes (Yayasan) | `DEDUCTION` | `FIXED` | 0 | `EMPLOYER_BENEFIT` | `NON_TAXABLE` | `false` | `true` | `ER_KES_DED` | 250 | `true` | `true` |
| `DED_BPJS_TK` | Premi JHT (Karyawan) | `DEDUCTION` | `PERCENT_OF_BASE` | 2 | `EMPLOYEE_CONTRIBUTION` | `PENSION_DEDUCTION` | `false` | `true` | `EE_JHT` | 260 | `true` | `true` |
| `EE_JP` | Premi JP (Karyawan) | `DEDUCTION` | `PERCENT_OF_BASE` | 1 | `EMPLOYEE_CONTRIBUTION` | `PENSION_DEDUCTION` | `false` | `true` | `EE_JP` | 270 | `true` | `true` |
| `DED_BPJS_KES` | Premi BPJS Kes (Karyawan) | `DEDUCTION` | `PERCENT_OF_BASE` | 1 | `EMPLOYEE_CONTRIBUTION` | `NON_TAXABLE` | `false` | `true` | `EE_KES` | 280 | `true` | `true` |
| `DED_PPH21` | PPh 21 | `DEDUCTION` | `FIXED` | 0 | `TAX` | `NON_TAXABLE` | `false` | `true` | `PPH21` | 290 | `true` | `false` |

#### 4. `BASE_STATUTORY_RATES` (`packages/db/src/reference-data.ts:491-675`)

`sync-prod.ts:300-328` hanya menyisipkan baris yang belum ada berdasarkan kombinasi `(program, party, riskClass, effectiveFrom)` dan melakukan backfill `sourceUrl` lewat `resolveStatutorySourceUrl` (`packages/shared/src/statutory-links.ts:1-60`) jika `sourceUrl` masih kosong.

| `program` | `party` | `riskClass` | `rate` (desimal) | `wageCap` (Rp) | `effectiveFrom` | `effectiveTo` | `sourceRef` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `BPJS_KES` | `EMPLOYER` | `null` | `0.04` (4%) | `12000000` | `2020-01-01` | `null` | Perpres 64/2020 |
| `BPJS_KES` | `EMPLOYEE` | `null` | `0.01` (1%) | `12000000` | `2020-01-01` | `null` | Perpres 64/2020 |
| `JHT` | `EMPLOYER` | `null` | `0.037` (3,7%) | `null` | `2015-07-01` | `null` | PP 46/2015 |
| `JHT` | `EMPLOYEE` | `null` | `0.02` (2%) | `null` | `2015-07-01` | `null` | PP 46/2015 |
| `JP` | `EMPLOYER` | `null` | `0.02` (2%) | `9559600` | `2023-03-01` | `2024-02-29` | PP 45/2015 |
| `JP` | `EMPLOYEE` | `null` | `0.01` (1%) | `9559600` | `2023-03-01` | `2024-02-29` | PP 45/2015 |
| `JP` | `EMPLOYER` | `null` | `0.02` (2%) | `10042300` | `2024-03-01` | `2025-02-28` | PP 45/2015 |
| `JP` | `EMPLOYEE` | `null` | `0.01` (1%) | `10042300` | `2024-03-01` | `2025-02-28` | PP 45/2015 |
| `JP` | `EMPLOYER` | `null` | `0.02` (2%) | `10547400` | `2025-03-01` | `2026-02-28` | PP 45/2015 |
| `JP` | `EMPLOYEE` | `null` | `0.01` (1%) | `10547400` | `2025-03-01` | `2026-02-28` | PP 45/2015 |
| `JP` | `EMPLOYER` | `null` | `0.02` (2%) | `11086300` | `2026-03-01` | `null` | Surat BPJS TK B/1226/022026 |
| `JP` | `EMPLOYEE` | `null` | `0.01` (1%) | `11086300` | `2026-03-01` | `null` | Surat BPJS TK B/1226/022026 |
| `JKK` | `EMPLOYER` | `VERY_LOW` | `0.0024` (0,24%) | `null` | `2015-07-01` | `null` | PP 44/2015 |
| `JKK` | `EMPLOYER` | `LOW` | `0.0054` (0,54%) | `null` | `2015-07-01` | `null` | PP 44/2015 |
| `JKK` | `EMPLOYER` | `MEDIUM` | `0.0089` (0,89%) | `null` | `2015-07-01` | `null` | PP 44/2015 |
| `JKK` | `EMPLOYER` | `HIGH` | `0.0127` (1,27%) | `null` | `2015-07-01` | `null` | PP 44/2015 |
| `JKK` | `EMPLOYER` | `VERY_HIGH` | `0.0174` (1,74%) | `null` | `2015-07-01` | `null` | PP 44/2015 |
| `JKM` | `EMPLOYER` | `null` | `0.003` (0,3%) | `null` | `2015-07-01` | `null` | PP 44/2015 |

---

## C. Peta Nilai Hardcode vs Database

### C.1 Tabel Nilai dan Aturan

| Nama nilai | Nilai saat ini | Lokasi (`file:baris`) | Hardcode atau DB | Bisa diedit lewat UI? | Dipakai oleh siapa |
| --- | --- | --- | --- | --- | --- |
| Tarif & batas upah BPJS Kes (Yayasan & Pegawai) | 4% & 1%, batas Rp12.000.000 | `packages/db/src/reference-data.ts:493-510`; tabel `hris.statutory_rates` | DB (`StatutoryRate`) | Ya (`/tata-kelola?tab=payroll-tarif`) | `calculateEmployeePayslipPure` (`payslip-calculator-core.ts:399-412,461,465`), form simulasi, profil pegawai |
| Iuran BPJS Kes PDF Profil | `Math.round(baseSalary * 0.01)` | `apps/hris/src/lib/pdf/employee-profile-pdf.ts:941` | Hardcode | Tidak | Ekspor PDF Profil Pegawai |
| Tarif & batas upah JHT (Yayasan & Pegawai) | 3,7% & 2%, `wageCap: null` | `packages/db/src/reference-data.ts:512-529`; tabel `hris.statutory_rates` | DB (`StatutoryRate`) | Ya (`/tata-kelola?tab=payroll-tarif`) | `calculateEmployeePayslipPure` (`payslip-calculator-core.ts:413-426,459,463`) |
| Tarif & batas upah JP berversi | 2% & 1%; batas Rp9.559.600 (Mar 2023), Rp10.042.300 (Mar 2024), Rp10.547.400 (Mar 2025), Rp11.086.300 (Mar 2026+) | `packages/db/src/reference-data.ts:530-613`; tabel `hris.statutory_rates` | DB (`StatutoryRate`) | Ya (`/tata-kelola?tab=payroll-tarif`) | `calculateEmployeePayslipPure` (`payslip-calculator-core.ts:427-440,460,464`) |
| Tarif 5 kelas risiko JKK | `VERY_LOW` 0,24%, `LOW` 0,54%, `MEDIUM` 0,89%, `HIGH` 1,27%, `VERY_HIGH` 1,74%, tanpa batas upah | `packages/db/src/reference-data.ts:614-664`; tabel `hris.statutory_rates` | DB (`StatutoryRate`) | Ya (`/tata-kelola?tab=payroll-tarif`) | `calculateEmployeePayslipPure` (`payslip-calculator-core.ts:441-448,457`) |
| Pilihan kelas risiko JKK lembaga | `VERY_LOW` (bawaan) | `hris.prisma:910`; `payroll.service.ts:39-40` | DB (`PayrollSetting.jkkRiskClass`) | Ya (`/tata-kelola?tab=payroll-tarif`) | `loadPayrollConfigContext`, simulasi form pegawai, profil pegawai |
| Tarif JKM (Yayasan) | 0,3% (`0.003`), `wageCap: null` | `packages/db/src/reference-data.ts:665-674` | DB (`StatutoryRate`) | Ya (`/tata-kelola?tab=payroll-tarif`) | `calculateEmployeePayslipPure` (`payslip-calculator-core.ts:449-455,458`) |
| Tabel TER A, TER B, TER C | TER A (44 lapis: 0% s.d. 34%, batas 0% <= Rp5,4 jt), TER B (40 lapis: 0% s.d. 34%, batas 0% <= Rp6,2 jt), TER C (41 lapis: 0% s.d. 34%, batas 0% <= Rp6,6 jt) | `apps/hris/src/server/services/tax/ter-tables.ts:16-150` | Hardcode | Tidak | `calculateMonthlyPph21Ter` (`pph21-calculator.ts:98-113`), teks info UI di `tax-explanation.ts:30-135` |
| Pemetaan PTKP ke Kategori TER | `TK_0/TK_1/K_0 -> TER_A`; `TK_2/TK_3/K_1/K_2 -> TER_B`; `K_3 -> TER_C` | `apps/hris/src/server/services/tax/ter-tables.ts:156-165` | Hardcode | Tidak | `getPtkpCategory` (`pph21-calculator.ts:46-48`), penjelasan UI di `tax-explanation.ts` |
| Nominal PTKP Setahun | `TK_0` 54 jt; `TK_1/K_0` 58,5 jt; `TK_2/K_1` 63 jt; `TK_3/K_2` 67,5 jt; `K_3` 72 jt | `apps/hris/src/server/services/tax/ter-tables.ts:171-180` | Hardcode | Tidak | `calculateAnnualPph21Pasal17` (`pph21-calculator.ts:180`) |
| Lapisan Tarif Pasal 17 UU HPP | 5% (<=60 jt), 15% (s.d. 250 jt), 25% (s.d. 500 jt), 30% (s.d. 5 M), 35% (>5 M) | `apps/hris/src/server/services/tax/ter-tables.ts:190-196` | Hardcode | Tidak | `calculatePasal17Tax` (`pph21-calculator.ts:118-145`) |
| Biaya Jabatan | `5%`, maks Rp500.000/bulan, maks Rp6.000.000/tahun | `apps/hris/src/server/services/tax/ter-tables.ts:199-201` | Hardcode | Tidak | `calculateAnnualPph21Pasal17` (`pph21-calculator.ts:167-174`) |
| Aturan pembulatan & batas bawah | `Math.round()` untuk gaji, iuran, pajak bulanan & Pasal 17; `Math.floor(rawPkp / 1000) * 1000` untuk PKP; `Math.max(0, net)` untuk THP; `Math.max(0, decTax)` di Desember | `pph21-calculator.ts:102,105,144,184`; `payslip-calculator-core.ts:242,280,296,658,728` | Hardcode | Tidak | Seluruh perhitungan slip gaji & PPh 21 |
| Kebijakan / rumus khusus THR | `PayrollKind.THR` tidak punya rumus 1/12 maupun prorata; hanya mengecualikan blokir validasi timesheet per jam | `payroll.service.ts:111-125,465-486,516-537`; `timesheet-payroll-validation.test.ts` | Hardcode | Tidak (hanya jenis periode saat buat periode) | `calculatePeriodPayroll`, `approvePeriodPayroll`, `publishPeriodPayroll`, `lockPeriodPayroll` |
| Prorata (masuk/keluar tengah bulan) | **TIDAK DITEMUKAN** rumus prorata di mesin hitung maupun service payroll | Diperiksa lewat `grep` pada `apps/hris/src/server/services/` & `apps/hris/src/lib/payroll/` | Tidak ada | Tidak | Tidak tersedia di sistem |
| Lembur (perhitungan pengali jam) | **TIDAK DITEMUKAN** rumus pengali lembur (mis. 1,5x/2x); upah per jam dihitung linier `hours * hourlyRate` atau `(totalMinutes / 60) * hourlyRate` | `payslip-calculator-core.ts:280`; `payroll.service.ts:342,800-940` | Hardcode linier (nominal tarif di `EmploymentContract` atau koreksi HR) | Ya untuk jam/tarif per jam lewat `TimesheetInputModal` | `calculatePeriodPayroll`, `updatePayslipTimesheet` |
| Potongan absensi / telat / cuti | **TIDAK DITEMUKAN** potongan otomatis dari data `Attendance` atau `LeaveRequest` | Diperiksa lewat `grep` pada `apps/hris/src/server/services/` & `apps/hris/src/lib/payroll/` | Tidak ada (manual via komponen pegawai bila diperlukan) | Manual per pegawai (`EmployeeSalaryComponent`) | Tidak tersedia otomatis |
| Daftar kode komponen otomatis & sistem | 25 kode `STATUTORY_COMPONENT_CODES` (`BASE_SALARY`, `WAGE_HOURLY`, `ALW_TAX`, `PPH21`, `DED_PPH21`, `POT_PPH21`, `PPH_21`, `EE_*`, `DED_BPJS_*`, `POT_BPJS_*`, `ER_*`) & 4 kategori `AUTO_SYSTEM_COMPONENT_CATEGORIES` (`BASE`, `EMPLOYER_BENEFIT`, `EMPLOYEE_CONTRIBUTION`, `TAX`) | `payslip-calculator-core.ts:137-170` | Hardcode (selain baris master di DB `SalaryComponent`) | Kategori/kode tidak bisa dihapus jika `isSystem: true` (`payroll.actions.ts:575`) | `calculateEmployeePayslipPure` (melewati komponen manual jika cocok, dan menerbitkan baris otomatis) |
| Label & urutan baris otomatis | Nama label & `sortOrder` (`10`, `58`, `60..100`, `210..290`) komponen BPJS, Gaji Pokok, Upah Per Jam, Tunjangan Pajak, PPh 21 | `payslip-calculator-core.ts:283-312,477-598,668-708`; `payslip-document-builder.ts:10-34,219-270,301-335` | Hardcode | Sebagian besar label cetak di-override teks tetap di builder/engine, mengabaikan rename nama `SalaryComponent` sistem | `calculateEmployeePayslipPure`, `buildPayslipDocumentData` |
| Kepesertaan BPJS per ikatan kerja | `appliesBpjs` di `EmploymentTypeMaster` (bawaan `true` untuk `PERMANENT` & `PKWT_RISET`, `false` untuk `PKWT_HOURLY`, `PART_TIME_PROJECT`, `INTERNSHIP`) | DB `EmploymentTypeMaster.appliesBpjs`; fallback di `payroll.service.ts:345-348` dan `karyawan/[id]/page.tsx:594-596` | DB + fallback hardcode | Ya (`/tata-kelola?tab=ikatan-kerja`) | `calculatePeriodPayroll`, wizard pegawai, profil pegawai |
| Tarif per jam bawaan kontrak freelance | `defaultHourlyRate: 30000` untuk `PKWT_HOURLY` | `packages/db/src/reference-data.ts:55`; tabel `hris.employment_types` | Seed -> DB (`EmploymentTypeMaster`) | Ya (`/tata-kelola?tab=ikatan-kerja`) | Form tambah/edit kontrak pegawai & fallback di `payroll.service.ts:276-282` |
| Contoh slip pratinjau | `terRate: 0.0175`, gaji pokok 5.000.000, tunjangan 1.000.000 + 400.000, BPJS contoh | `apps/hris/src/lib/payslip-document-builder.ts:470-523` | Hardcode | Tidak | Pratinjau dokumen di `/tata-kelola?tab=kop-dokumen` |

### C.2 Angka, Logika, dan Konfigurasi yang Duplikat di Lebih dari Satu Tempat

1. **Tarif BPJS Kes 1% / JHT 2% / JP 1%:**
   - Nilai sebenarnya diambil runtime dari tabel `StatutoryRate`.
   - Namun `SALARY_COMPONENT_SEEDS` (`reference-data.ts:422,437,452`) tetap menyimpan `defaultValue: 2`, `1`, `1` pada master komponen sistem `DED_BPJS_TK`, `EE_JP`, `DED_BPJS_KES`.
   - `employee-profile-pdf.ts:941` men-*hardcode* `Math.round(baseSalary * 0.01)` dengan label `"Iuran BPJS Kes (1%)"`, terpisah sama sekali dari `StatutoryRate` dan batas upah Rp12.000.000.
2. **Fallback `appliesBpjs` ketika kontrak tidak tertaut `EmploymentTypeMaster`:**
   - `payroll.service.ts:348`: `wageType === "MONTHLY"` (semua pegawai bulanan dianggap ikut BPJS, termasuk `PART_TIME_PROJECT` atau `INTERNSHIP` jika relasi master kosong).
   - `karyawan/[id]/page.tsx:596` (dan `step-4-compensation.tsx:119`): `activeContract?.type !== "PART_TIME_PROJECT"` (kontrak `FIXED_TERM` bertipe `HOURLY` dianggap ikut BPJS jika master kosong).
3. **Nilai Default `PayrollSetting` di Tiga Tempat:**
   - Nilai default kolom di `hris.prisma:888-914` (`"Pusat Studi Pendidikan dan Kebijakan"` memakai "dan").
   - `DEFAULT_PAYROLL_SETTING` di `reference-data.ts:89-101` (`"Pusat Studi Pendidikan & Kebijakan"` memakai "&", alamat lengkap terisi).
   - Fallback object di `payroll-settings.queries.ts:94-108` jika database belum punya baris `PayrollSetting`.
4. **Daftar PTKP & Pemetaan TER di Dua Tempat:**
   - Angka resmi untuk hitung pajak di `ter-tables.ts:156-180`.
   - Deskripsi teks manusia di `tax-explanation.ts:30-135` (menulis ulang string nilai PTKP, batas 0%, dan kategori TER secara statis untuk modal/panel edukasi).
5. **Daftar Kode Komponen Otomatis / Pinned di Tiga Tempat:**
   - `STATUTORY_COMPONENT_CODES` (25 kode) di `payslip-calculator-core.ts:144-170`.
   - `EXCLUDED_FORM_COMPONENT_CODES` di `compensation-simulation.ts:14-35`.
   - `PINNED_EARNING_CODES` & `PINNED_DEDUCTION_CODES` di `payslip-document-builder.ts:10-34`.
   *(Dampak: jika ada kode komponen otomatis baru, daftar pada tiga berkas ini bisa tidak sinkron; misal `ALW_TAX` ada di `STATUTORY_COMPONENT_CODES` dan `EXCLUDED_FORM_COMPONENT_CODES`, tetapi tidak di `PINNED_EARNING_CODES` sehingga tampil sebagai baris tambahan di slip).*
6. **Tautan Regulasi BPJS (`DEFAULT_STATUTORY_SOURCE_URLS`):**
   - Ada di `packages/shared/src/statutory-links.ts:1-60` (dipakai di `sync-prod.ts`, `payroll-settings.actions.ts`, dan `statutory-rates-panel.tsx`), terpisah dari string `sourceRef` di `reference-data.ts`.
7. **Tarif/Komponen Dummy di `seed-dummy.ts`:**
   - `packages/db/prisma/seed-dummy.ts:828,921-923` memiliki perkiraan manual `0.01`, `0.02`, `0.025` untuk data dummy awal (hanya berlaku bila menjalankan skrip dummy, tidak dipakai di produksi).

---

## D. Alur Perhitungan

### D.1 Urutan Lengkap dari Pembuatan Periode sampai Slip Final

```
[1. Buat Periode]
  createPayrollPeriodAction (payroll.actions.ts:53)
  -> createPayrollPeriod (payroll.service.ts:58+)
  -> Membuat PayrollPeriod (status: DRAFT, unik per year+month+kind)

[2. Kalkulasi / Hitung Ulang]
  calculatePayrollAction (payroll.actions.ts:146)
  -> calculatePeriodPayroll (payroll.service.ts:84)
     a. Tolak jika period.status === "LOCKED" (payroll.service.ts:96-98)
     b. Cek validasi timesheet per jam via getTimesheetValidationForPayroll(year, month, kind) (payroll.service.ts:111-125).
        Catatan: kind === "THR" melewati blokir timesheet; jika allowUnapprovedTimesheet tidak diaktifkan dan kind === "REGULAR", throw error jika ada pegawai HOURLY belum disetujui.
     c. loadPayrollConfigContext() (payroll.service.ts:21-71):
        - Ambil SalaryComponent where isActive = true
        - Ambil semua StatutoryRate
        - Ambil PayrollSetting where isDefault = true (jkkRiskClass, kop, bank pengirim masked)
     d. Dalam prisma.$transaction:
        - Ambil semua Employee where deletedAt = null & status = "ACTIVE" + kontrak ACTIVE terbaru + EmployeeSalaryComponent
        - Jika ada payslip dengan hoursAdjusted === true pada periode ini, simpan totalHours/hourlyRate/notes agar tidak tertimpa reset (preserveAdjusted)
        - tx.payslip.deleteMany({ where: { periodId } }) (menghapus semua slip lama periode ini beserta PayslipLine cascade)
        - Jika period.month === 12: query tx.payslip.findMany({ where: { period: { year, month: { lt: 12 } } } }) (TANPA filter kind!) untuk pastPayslipsByEmp (payroll.service.ts:233-256)
        - Loop tiap pegawai -> calculateEmployeePayslip() -> calculateEmployeePayslipPure() (payslip-calculator-core.ts:248-767):
          1) Pendapatan utama: HOURLY -> hourlyPayOverride atau Math.round(totalHours * hourlyRate) (WAGE_HOURLY); MONTHLY -> Math.round(baseSalary) (BASE_SALARY).
          2) Komponen dinamis: filter activeOverrides berdasar isEffectiveInPeriod; loop masterComponents (lewati isSystem, STATUTORY_COMPONENT_CODES, AUTO_SYSTEM_COMPONENT_CATEGORIES, dan komponen non-MANUAL untuk HOURLY; TIDAK memeriksa isActive di sini!). Tambah jumlah komponen EARNING berflag inBpjsBase = true ke bpjsAllowanceBase.
          3) bpjsBaseWage = baseForCalculation + bpjsAllowanceBase.
          4) Jika appliesBpjs && bpjsBaseWage > 0: panggil resolveActiveStatutoryRate() untuk BPJS_KES, JHT, JP, JKK (pakai jkkRiskClass), JKM (ER & EE). Tambahkan 5 pasang ER_*_EARN / ER_*_DED dan 3 potongan EE_JHT / EE_JP / EE_KES.
          5) Hitung cashEarningsBeforeTax = jumlah EARNING dengan !code.startsWith("ER_"). taxableGross = cashEarningsBeforeTax + (employerJkk + employerJkm + employerKes).
          6) Hitung PPh 21:
             - month <= 11: calculateMonthlyPph21Ter(taxableGross, ptkpStatus)
             - month === 12: calculateAnnualPph21Pasal17({ annualTaxableGross: pastTaxableGross + taxableGross, ptkp, annualPensionDeductions: pastPension + currentPension, monthsWorked: Math.min(12, pastPayslips.length + 1), previousPph21Paid: pastPph21Paid }); lalu pph21 = Math.max(0, annualResult.pph21December).
          7) Terapkan TaxMethod: GROSS (tambah baris potongan PPH21), GROSS_UP (tambah baris EARNING ALW_TAX = pph21 dan potongan PPH21 = pph21), NETT (tidak tambah baris; hanya catat pph21Amount).
          8) Sort baris berdasarkan sortOrder.
          9) cashEarningsAmount = EARNING non-ER_; grossAmount = semua EARNING; totalDeduction = semua DEDUCTION; netAmount = Math.max(0, grossAmount - totalDeduction).
         10) Susun JSON snapshot versi 2 (employee, institution, calculationMeta).
        - Simpan Payslip & PayslipLine (status: CALCULATED), update PayrollPeriod.status = "CALCULATED".

[3. Koreksi Manual Jam Kerja / Tarif Pegawai Per Jam (Opsional sebelum LOCKED)]
  updatePayslipTimesheetAction (payroll.actions.ts:760)
  -> updatePayslipTimesheet (payroll.service.ts:800+)
  -> Memanggil calculateEmployeePayslip ulang untuk satu slip tersebut (menimpa PayslipLine dan angka slip, set hoursAdjusted = true jika jam berubah dari originalTotalHours).

[4. Persetujuan HR]
  approvePayrollAction -> approvePeriodPayroll (payroll.service.ts:454)
  -> Hanya dari CALCULATED; memvalidasi ulang timesheet HOURLY untuk REGULAR; ubah period & payslips -> APPROVED.

[5. Publikasi ke Pegawai]
  publishPayrollAction -> publishPeriodPayroll (payroll.service.ts:505)
  -> Hanya dari APPROVED; memvalidasi ulang timesheet; menyegarkan snapshot.institution dengan PayrollSetting terbaru; ubah status -> PUBLISHED + isi publishedAt; membuat Notification DB dan opsional email notifikasi ke pegawai (payroll.actions.ts:272-310).

[6. Kunci Permanen]
  lockPayrollAction -> lockPeriodPayroll (payroll.service.ts:581)
  -> Hanya dari PUBLISHED; memvalidasi ulang timesheet; ubah status -> LOCKED + isi lockedAt.

[7. Kembalikan ke Draf (Revert)]
  revertPayrollAction -> revertPayrollPeriod (payroll.service.ts:621)
  -> Diizinkan untuk CALCULATED, APPROVED, atau PUBLISHED (dilarang untuk LOCKED & DRAFT). Menghapus semua Payslip pada periode itu, melepas timesheetSubmission.payrollPeriodId, mengembalikan status periode -> DRAFT.
```

### D.2 Pemilihan Tarif Aktif Berdasarkan Tanggal

Fungsi `resolveActiveStatutoryRate` (`apps/hris/src/lib/payroll/payslip-calculator-core.ts:208-231`):
- **Rentang Periode:** `getPeriodBounds(year, month)` membentuk `periodStart = UTC(year, month-1, 1 00:00:00)` dan `periodEnd = UTC(year, month, 0 23:59:59.999)`.
- **Aturan Irisan Tanggal (`isEffectiveInPeriod`, baris 178-189):** Sebuah baris tarif dianggap cocok bila `(effectiveFrom === null || effectiveFrom <= periodEnd)` dan `(effectiveTo === null || effectiveTo >= periodStart)`. Artinya, tarif yang berlaku mulai tanggal berapa pun di tengah bulan tersebut sudah ikut lolos filter untuk bulan itu.
- **Jika Periode Tumpang Tindih:** Seluruh kandidat yang lolos filter diurutkan menurun berdasarkan `effectiveFrom.getTime()` (`b.effectiveFrom.getTime() - a.effectiveFrom.getTime()`), lalu sistem langsung mengambil elemen pertama (`candidates[0]`). Tidak ada peringatan atau error bila ada dua baris yang bertumpuk pada rentang yang sama.
- **Jika Tidak Ada Tarif Aktif:** `resolveActiveStatutoryRate` mengembalikan `null`. Di `computeBpjsContribution` (baris 237), `if (!rateInfo || baseWage <= 0) return 0;` sehingga iuran BPJS untuk program/pihak tersebut otomatis bernilai **0 tanpa melempar error atau peringatan**.

### D.3 Semua Pemanggil Mesin Hitung dan Konsistensinya

| Pemanggil | Lokasi (`file:baris`) | Fungsi yang Dipanggil | Filter `masterComponents.isActive` | Fallback `appliesBpjs` | Bulan yang Dipakai | Perilaku & Catatan Konsistensi |
| --- | --- | --- | --- | --- | --- | --- |
| Payroll Periode & Koreksi Timesheet | `apps/hris/src/server/services/payroll.service.ts:357,919` | `calculateEmployeePayslip` -> `calculateEmployeePayslipPure` | **Ya** (`where: { isActive: true }` di baris 28) | `wageType === "MONTHLY"` (baris 348) | `period.month` (1..12) | Mendukung rekonsiliasi Desember (`pastPayslips`), `hourlyPayOverride` berbasis menit timesheet |
| Simulasi Form Tambah / Ubah Pegawai | `apps/hris/src/components/karyawan/form/compensation-simulation.ts:113` | `calculateEmployeePayslipPure` | **Tidak** (menerima semua `masterComponents` yang di-pass UI, padahal engine tidak cek `comp.isActive`) | Menggunakan boolean `params.appliesBpjs` langsung | `Math.min(11, currentMonth)` (baris 90) | Selalu simulasi mode TER bulanan (Jan-Nov). Komponen master `FIXED`/`PERCENT_OF_BASE` yang `isActive: false` masih ikut terhitung bila tidak difilter caller! |
| Simulasi Panel Profil Pegawai | `apps/hris/src/app/(app)/karyawan/[id]/page.tsx:598` | `calculateEmployeePayslipPure` | **Tidak** (`masterSalaryComps` diambil lewat `getSalaryComponents()` yang mengambil semua baris tanpa filter `isActive: true`!) | `activeContract?.type !== "PART_TIME_PROJECT"` (baris 596) | `Math.min(11, currentMonth)` (baris 600) | Mengisi `totalHours: 0` untuk pegawai `HOURLY`, sehingga simulasi upah/pajak profil bagi pekerja per jam selalu menunjukkan Rp0. |
| Ekspor PDF Profil Pegawai | `apps/hris/src/lib/pdf/employee-profile-pdf.ts:941` | **Tidak memanggil mesin hitung** | Tidak relevan | Diabaikan (selalu dihitung) | Tidak ada | **Tidak konsisten:** Men-*hardcode* `Math.round(baseSalary * 0.01)` tanpa batas upah Rp12.000.000 dan mengabaikan tunjangan tetap (`inBpjsBase`) maupun `appliesBpjs`. |

---

## E. Riwayat dan Keamanan Perubahan

### E.1 Siklus Status dan Penguncian

Status didefinisikan pada enum `PayrollStatus`: `DRAFT`, `CALCULATED`, `APPROVED`, `PUBLISHED`, `LOCKED`.

- **Kapan data dikunci:** Hanya status `LOCKED` yang memblokir mutasi kalkulasi (`calculatePeriodPayroll` di `payroll.service.ts:96`), blokir koreksi jam/tarif per jam (`updatePayslipTimesheet` di baris 807), dan blokir pengembalian ke draf (`revertPayrollPeriod` di baris 627).
- **Apakah bisa dihitung ulang setelah final/terbit:**
  - Status `CALCULATED` dan `APPROVED`: bisa langsung dihitung ulang (`calculatePeriodPayroll`) atau diubah jamnya (`updatePayslipTimesheet`) atau di-revert ke `DRAFT`.
  - Status `PUBLISHED` (sudah terbit ke pegawai): masih bisa langsung dihitung ulang oleh admin lewat `calculatePeriodPayroll` (tidak diblokir!), masih bisa diubah jamnya (`updatePayslipTimesheet`), dan masih bisa dikembalikan ke `DRAFT` lewat `revertPayrollPeriod` (yang akan menghapus seluruh slip gaji periode tersebut).

### E.2 Snapshot vs Bacaan Live pada Slip Gaji

Saat kalkulasi dijalankan, `calculateEmployeePayslipPure` menyimpan:
1. Nilai angka hasil hitung di kolom tabel `Payslip` (`grossAmount`, `cashEarningsAmount`, `totalDeduction`, `netAmount`, `taxableGross`, `pph21Amount`, `terCategory`, `terRate`, `wageType`, `totalHours`, `hourlyRate`) dan baris detail di `PayslipLine` (`code`, `label`, `type`, `section`, `taxTreatment`, `amount`).
2. Objek JSON `Payslip.snapshot` versi 2 (`payslip-calculator-core.ts:730-752`) berisi:
   - `snapshot.employee`: `fullName`, `employeeNo`, `positionTitle`, `departmentName`, `gradeCode`, `gradeName`, `employmentType`, `ptkpStatus`, `taxMethod`, `joinDate`, `bankName`, `bankAccountMasked`.
   - `snapshot.institution`: salinan `PayrollSetting` lembaga + `jkkRiskClass`. Saat `publishPeriodPayroll` dijalankan (`payroll.service.ts:543-563`), `snapshot.institution` diperbarui ulang mengikuti pengaturan lembaga terbaru saat tanggal terbit.
   - `snapshot.calculationMeta`: `appliesBpjs`, `jkkRiskClass`, `bpjsBaseWage`.

**Ketidakkonsistenan pembacaan saat ditampilkan atau diekspor:**

- **Halaman Cetak & Pratinjau Dokumen Slip (`buildPayslipDocumentData`, `apps/hris/src/lib/payslip-document-builder.ts`):** Memprioritaskan `snapshot.employee` dan `snapshot.institution`, tetapi tetap menyediakan fallback ke data live jika kunci di `snapshot` kosong.
- **Tabel Periode HR (`getPayrollPeriodById`, `payroll.queries.ts:250-310`), Daftar Slip Pegawai (`getMyPayslips`), dan Detail Slip Pegawai sebelum builder (`getMyPayslipDetail`, `payslip.queries.ts:362-414`):** Query mengambil dan memetakan langsung data *live* pegawai (`p.employee.fullName`, `bankName`, `bankAccountEnc`, `currentDepartment`, `currentPosition`, `gradeOverride`, `ptkpStatus`, `taxMethod`).
- **Ekspor CSV Bank (`generatePayrollBankExport`, `payroll.service.ts:708-735`) & Ekspor Excel Ledger (`generatePayrollExcelExport`, `payroll-export.ts:199-233`):** Membaca langsung dari relasi `p.employee` *live* (termasuk nomor rekening terenkripsi, nama bank, nama pemilik rekening, divisi, dan jabatan terkini) serta membaca `PayrollSetting` *live*. Akibatnya, jika pegawai berganti rekening atau jabatan setelah periode dikunci, hasil ekspor CSV/Excel untuk periode lama akan mengikuti data baru, sementara dokumen PDF/cetak slip mengikuti `snapshot`.

### E.3 Dampak Perubahan Komponen / Tarif terhadap Periode Lama

- Selama admin **tidak** menjalankan hitung ulang (`calculatePeriodPayroll`), penyesuaian jam (`updatePayslipTimesheet`), atau `revertPayrollPeriod`, perubahan `StatutoryRate`, `SalaryComponent`, atau `PayrollSetting.jkkRiskClass` **tidak** mengubah angka nominal, baris `PayslipLine`, maupun pajak periode lama yang sudah dihitung.
- Pengecualian untuk `PayrollSetting`:
  - Jika periode lama belum `LOCKED` dan lalu dipublikasikan ulang (`publishPeriodPayroll`), `snapshot.institution` ikut diperbarui.
  - Ekspor Excel/CSV dan tampilan yang membaca `PayrollSetting` *live* akan menampilkan info bank pengirim / kop terbaru.

### E.4 Riwayat Perubahan (Audit Log)

Seluruh log memakai `writeAudit()` (`packages/db/src/audit.ts`) yang menulis ke `core.audit_logs` (`actorUserId`, `actorEmail`, `occurredAt`, `action`, `entityType`, `entityId`, `before`, `after`, `ip`, `userAgent`). Berikut cakupan audit pada entitas terkait payroll:

| Entitas / Aksi | Ada Audit? | Mencatat `before`? | Mencatat `after`? | Celah yang Ditemukan (`file:baris`) |
| --- | --- | --- | --- | --- |
| `StatutoryRate` (Create / Update / Delete) | Ya | Ya (Update & Delete lengkap via `serializeStatutoryRateAudit`) | Ya (Create & Update lengkap) | Lengkap dan aman (`payroll-settings.actions.ts:490,575,623`) |
| `SalaryComponent` (Create / Update / Delete) | Ya | Hanya Delete (`code`, `name`, `type`). **Update tidak mencatat `before`!** | Create (`code`, `name`); Update (`name`, `isActive`) | Saat `UPDATE`, perubahan `calcType`, `defaultValue`, `taxTreatment`, `inBpjsBase`, `sortOrder` tidak tercatat di `before` maupun `after` (`payroll.actions.ts:506-516`) |
| `PayrollSetting` (`updatePayrollSettingsAction`) | Ya | Parsial (`institutionName`, `borderStyle`, `senderBankName`, `senderAccountName`) | Parsial (sama + `hasCustomLogo/Banner`) | Field `jkkRiskClass`, `showBankInfo`, `bpjsFootnoteText`, `nettTaxFootnoteText`, penandatangan, dan alamat **tidak tercatat** di `before`/`after` (`payroll-settings.actions.ts:148-171`). `deletePayrollBrandingAction` (`baris 253-286`) dan `uploadPayrollBrandingAction` (`baris 194+`) **tidak memanggil `writeAudit` sama sekali** |
| `PayrollPeriod` (`CREATE`, `CALCULATE`, `APPROVE`, `PUBLISH`, `LOCK`, `REVERT`) | Ya | Tidak mencatat `before` | Ringkasan hasil / status tujuan | Tidak ada pencatatan status `before` saat transisi (`payroll.actions.ts:104-390`) |
| `EmployeeSalaryComponent` (Upsert / Delete) | Ya | **Tidak ada `before` saat Delete maupun Update** | Hanya `employeeId`, `componentId`, `amount`, `valueType` | Tanggal `effectiveFrom`/`effectiveTo` dan nilai lama tidak tercatat (`grade.actions.ts:195-240`) |
| `Grade` (Create / Update / Delete) | Ya | Hanya Delete | Hanya `code`, `name`, `level` | Rentang gaji `salaryMin`/`Mid`/`Max` dan nilai `before` saat Update tidak tercatat (`grade.actions.ts:68-145`) |
| `EmploymentTypeMaster` (Create / Update / Delete / Toggle) | Ya | Ya saat Update, Delete, Toggle | Ya | Kolom `appliesBpjs` tidak disertakan di objek `before`/`after` saat Create & Update di `employment-type.service.ts:77-83,127-140` |

---

## F. Hak Akses

### F.1 Daftar Role Sistem dan Permission Payroll

Role bawaan sistem (`packages/rbac/src/roles.ts:11-173`):
1. `super_admin`: Seluruh permission di `PERMISSIONS` (`permissions.ts`).
2. `admin_hr`: Penuh modul HRIS termasuk `hris.payroll.read:all`, `hris.payroll.manage:all`, `hris.payslip.read:own`, `hris.org.manage:all`, `hris.employee.*`, `hris.contract.*`.
3. `admin_it`: Manajemen user, role, aset, lisensi, kredensial, dokumen, audit log, settings sysmgmt (`sysmgmt.*`); **tidak memiliki** permission payroll organisasi.
4. `manager`: Cuti/presensi/kinerja/timesheet tim + data pribadi termasuk `hris.payslip.read:own`.
5. `staff`: Akses mandiri (*self-service*) termasuk `hris.payslip.read:own`.

### F.2 Cara Pengecekan di UI dan Server (Temuan Ketidaksesuaian RBAC)

Di `@pspk/rbac`, pemeriksaan standar adalah `can()` dan `assertCan(authCtx, permission)` (`packages/rbac/src/can.ts`). Namun hasil audit menunjukkan pola pengecekan **tidak seragam**:

- **Hanya memeriksa `hris.payslip.read:own` via `assertCan`:** Halaman `/slip-gaji` (`slip-gaji/page.tsx:30-39`), query `getMyPayslips` & `getMyPayslipDetail` (`payslip.queries.ts:128,233`), dan action `getMyPayslipDetailAction` (`payslip.actions.ts`).
- **Mengabaikan `@pspk/rbac` dan mengecek `role.key` langsung (`super_admin` atau `admin_hr`):**
  - Halaman `/payroll` (`payroll/page.tsx`), `/payroll/[id]`, `/tata-kelola` (`tata-kelola/page.tsx:38-45`).
  - Seluruh Server Action di `payroll.actions.ts` (`getActorInfo`), `payroll-settings.actions.ts:40-56` (`assertHrAdmin`), `grade.actions.ts:9-20` (`assertHrAdmin`), dan `employment-type.actions.ts` (`assertAdminHr`).
  - **Dampak:** Jika Admin IT membuat peran kustom (*custom role*) di SysMgmt dan memberinya permission `hris.payroll.manage:all` atau `hris.payroll.read:all`, pengguna dengan peran kustom tersebut tetap akan **ditolak** oleh UI dan seluruh Server Action payroll/tata-kelola. Selain itu, tidak ada pemisahan hak antara hanya-baca (`hris.payroll.read:all`) dan ubah (`hris.payroll.manage:all`), serta tidak ada pembatasan khusus untuk pengubahan tarif regulasi (`StatutoryRate`) dibanding kebijakan lembaga.

### F.3 Matriks Akses Modul Penggajian Saat Ini

| Objek | Lihat (UI & Query) | Tambah / Ubah / Hapus (Server Action) |
| --- | --- | --- |
| Tarif BPJS (`StatutoryRate`) | `super_admin`, `admin_hr` (di `/tata-kelola?tab=payroll-tarif`) | `super_admin`, `admin_hr` (`create/update/deleteStatutoryRateAction` via `assertHrAdmin`) |
| Komponen Gaji (`SalaryComponent`) | `super_admin`, `admin_hr` (di `/tata-kelola?tab=payroll-komponen`) | `super_admin`, `admin_hr` (`createOrUpdate/deleteSalaryComponentAction` via `getActorInfo`). Komponen `isSystem: true` tidak bisa dihapus. |
| Pengaturan Payroll & JKK (`PayrollSetting`) | `super_admin`, `admin_hr` (di `/tata-kelola?tab=bank-pengirim`, `kop-dokumen`, `payroll-tarif`) | `super_admin`, `admin_hr` (`updatePayrollSettingsAction`, `uploadPayrollBrandingAction`, `deletePayrollBrandingAction`) |
| Ikatan Kerja (`EmploymentTypeMaster`) & `Grade` | `super_admin`, `admin_hr` | `super_admin`, `admin_hr` |
| Periode Payroll, Ekspor Bank/Excel, Koreksi Jam | `super_admin`, `admin_hr` | `super_admin`, `admin_hr` |
| Slip Gaji Pribadi (`PUBLISHED`/`LOCKED`) | Pemilik slip (`hris.payslip.read:own`) | Read-only bagi pegawai |

### F.4 Aksi Server / Endpoint tanpa Pengecekan Permission Standar

1. **`checkEmployeeNoAvailabilityAction` (`apps/hris/src/server/actions/employee.actions.ts:99-132`):** Tidak memeriksa sesi (`getSession`) maupun permission sama sekali; menerima string `employeeNo` dan mengembalikan status ketersediaan beserta `existingName` pegawai.
2. **Route `/api/documents/[...path]/route.ts`:**
   - Prefix `branding/*`, `avatars/*`, `broadcast-images/*` diizinkan tanpa autentikasi (`route.ts:328-331`) agar gambar kop surat, logo, tanda tangan, dan stempel dapat dimuat di PDF/cetak.
   - Prefix `timesheets/*` mengizinkan `super_admin`, `admin_hr`, pemilik berkas, atau user dengan role `isFinance` (`route.ts:171`).
3. Seluruh Server Action di `payroll.actions.ts`, `payroll-settings.actions.ts`, `grade.actions.ts`, `employment-type.actions.ts`, dan `payslip.actions.ts` memiliki pengecekan autentikasi dan peran di server (tidak ditemukan action payroll yang terbuka tanpa autentikasi).

---

## G. UI yang Sudah Ada

### G.1 Daftar Halaman, Tab, dan Modal Terkait Payroll

| Route / Tab | Komponen Utama (`file:baris`) | Fungsi UI |
| --- | --- | --- |
| `/tata-kelola` (`tab=payroll-komponen`) | `TataKelolaView` (`tata-kelola-view.tsx:548`), `SalaryComponentsTable` (`salary-components-table.tsx`), `SalaryComponentModal` (`salary-component-modal.tsx`) | Daftar & filter master komponen gaji (sistem & kustom), tambah/ubah/hapus komponen |
| `/tata-kelola` (`tab=payroll-tarif`) | `TataKelolaView` (`tata-kelola-view.tsx:555`), `PayrollSettingsView` (`activeSubTab="rates"`), `StatutoryRatesPanel` (`statutory-rates-panel.tsx`) | Pilihan `jkkRiskClass` lembaga + CRUD daftar tarif & batas upah BPJS berversi (BPJS Kes, JHT, JP, JKK, JKM) + referensi regulasi & URL |
| `/tata-kelola` (`tab=bank-pengirim`) | `PayrollSettingsView` (`activeSubTab="bank"`, `payroll-settings-view.tsx:463`) | Rekening bank pengirim gaji lembaga (terenkripsi AES-256-GCM) & catatan transfer |
| `/tata-kelola` (`tab=kop-dokumen`) | `PayrollSettingsView` (`activeSubTab="document"`, `payroll-settings-view.tsx:600`), `PayrollDocumentPreview` | Gaya border kop surat, unggah logo/banner/ttd/stempel, `showBankInfo`, catatan kaki BPJS & pajak NETT, pratinjau langsung (`terRate` dummy) |
| `/tata-kelola` (`tab=grade` & `tab=ikatan-kerja`) | `GradeManagement` (`grade-management.tsx`), `EmploymentTypeManagement` (`employment-type-management.tsx`) | Master golongan (`salaryMin`/`Mid`/`Max`) & tipe ikatan kerja (`wageType`, `appliesBpjs`, `defaultHourlyRate`) |
| `/payroll/pengaturan` & `/payroll/komponen` | `next.config.ts:45-53` & `app/(app)/payroll/pengaturan/page.tsx` & `komponen/page.tsx` | Route redirect permanen UI lama ke `/tata-kelola?tab=bank-pengirim` dan `/tata-kelola?tab=payroll-komponen` |
| `/payroll` | `app/(app)/payroll/page.tsx`, `PayrollPeriodTable`, `CreatePeriodModal` | KPI beban gaji, daftar periode penggajian, buat periode (`REGULAR`/`THR`, bulan, tahun, tanggal cut-off) |
| `/payroll/[id]` | `app/(app)/payroll/[id]/page.tsx`, `PayrollDetailView`, `PayslipDetailModal`, `TimesheetInputModal` | Stepper 5 status, banner blokir timesheet `HOURLY`, tombol Hitung/Setujui/Publikasi/Kunci/Revert/Ekspor Excel & CSV Bank, koreksi jam kerja & tarif per jam |
| `/payroll/[id]/cetak/[payslipId]` | `app/(app)/payroll/[id]/cetak/[payslipId]/page.tsx`, `PayslipDocument` | Halaman cetak slip gaji (admin) |
| `/slip-gaji` & `/slip-gaji/[id]/cetak` | `app/(app)/slip-gaji/page.tsx`, `PayslipListView`, `PayslipDocument` | Arsip & cetak slip gaji pribadi pegawai berstatus `PUBLISHED`/`LOCKED` |
| `/karyawan/baru`, `/karyawan/[id]/ubah`, `/karyawan/[id]` | `Step4Compensation` (`step-4-compensation.tsx`), `EmployeeCompensationPanel`, `karyawan/[id]/page.tsx` | Input gaji pokok/per jam, PTKP, metode pajak, komponen per pegawai (`EmployeeSalaryComponent`), simulasi gaji real-time, penjelasan metode pajak & PTKP |

Catatan alias tab di `tata-kelola-view.tsx:97-98`: `?tab=komponen` diarahkan ke `"payroll-komponen"`, sedangkan `?tab=payroll-settings` dan `?tab=tarif-bpjs` diarahkan ke `"payroll-tarif"`.

### G.2 Field Form, Validasi, dan Server Action

1. **Form Tarif BPJS (`StatutoryRatesPanel`, `statutory-rates-panel.tsx:138,154`):**
   - Field: `program` (`BPJS_KES|JHT|JP|JKK|JKM`), `party` (`EMPLOYER|EMPLOYEE`; dikunci `EMPLOYER` jika JKK/JKM), `riskClass` (khusus `JKK`), `ratePercent` (min 0), `wageCap` (opsional, min 0), `effectiveFrom` (`date`), `effectiveTo` (`date`, opsional), `autoClosePrevious` (checkbox bawaan `true` saat tambah baru), `sourceRef`, `sourceUrl`, `note`.
   - Validasi server (`payroll-settings.actions.ts:295-377`): `ratePercent` 0..100 (dikonversi ke desimal 5 angka belakang koma), `effectiveFrom`/`effectiveTo` regex `YYYY-MM-DD`, `effectiveTo >= effectiveFrom`, URL referensi harus `http://` atau `https://`, tolak duplikat kombinasi persis `(program, party, riskClass, effectiveFrom)`.
   - Aksi: `createStatutoryRateAction`, `updateStatutoryRateAction`, `deleteStatutoryRateAction`.
2. **Modal Komponen Gaji (`SalaryComponentModal`, `salary-component-modal.tsx`):**
   - Field: `type` (`EARNING|DEDUCTION`), `code` (uppercase, dikunci saat edit), `name`, `calcType` (`FIXED|PERCENT_OF_BASE|MANUAL`), `defaultValue`, `sortOrder`, `category` (dikunci jika `isSystem`), `taxTreatment` (dikunci jika `isSystem`), `inBpjsBase` (hanya muncul bila `EARNING && !isSystem`; UI otomatis menyetel `true` saat pilih `ALLOWANCE_FIXED`), `isActive`.
   - Validasi server (`payroll.actions.ts:405-615`): cek unik `code` saat create; saat delete menolak `isSystem: true`, menolak jika `payslipLines > 0` atau `employeeComponents > 0`. Belum memakai skema Zod eksplisit di `createOrUpdateSalaryComponentAction`.
   - Aksi: `createOrUpdateSalaryComponentAction`, `deleteSalaryComponentAction`.
3. **Form Bank, Kop Dokumen & JKK (`PayrollSettingsView`, `payroll-settings-view.tsx:272`):**
   - Field: `senderBankName` (+ `customBankName`), `senderBankAccount` (toggle mask/lihat digit asli), `senderAccountName`, `senderBranch`, `payrollTransferNote`, `borderStyle`, upload `logoKey`/`headerBannerKey`/`signatureKey`/`stampKey` (maks 2 MB PNG/JPG/WEBP), `institutionName`, `subHeader`, `addressLine`, `showBankInfo`, `bpjsFootnoteText`, `nettTaxFootnoteText`, `disclaimerText`, `authorizedSignerName`, `authorizedSignerTitle`, `jkkRiskClass`.
   - Validasi server: `payrollSettingsSchema` (`payroll-settings.actions.ts:12-33`).
   - Aksi: `updatePayrollSettingsAction`, `uploadPayrollBrandingAction`, `deletePayrollBrandingAction`.
4. **Modal Buat Periode (`CreatePeriodModal`, `create-period-modal.tsx`):**
   - Field: `kind` (`REGULAR|THR`), `month` (1..12), `year`, `cutoffDate` (opsional).
   - Aksi: `createPayrollPeriodAction`.
5. **Modal Koreksi Jam Timesheet (`TimesheetInputModal`, `timesheet-input-modal.tsx`):**
   - Field: `totalHours` (min 0, max 744), `hourlyRate` (min 1000), `timesheetKey`/file, `hoursAdjustmentNote` (wajib bila berubah dari `originalTotalHours`).
   - Aksi: `updatePayslipTimesheetAction`.

### G.3 Komponen UI Bersama, Design Token, dan Pola Layout/Responsif

- **Design Token (`packages/ui/src/brand.css:1-66`, `apps/hris/src/app/globals.css:1-58`):**
  - Warna utama: `--color-navy: #102e50`, `--color-gold: #f2af3e`, `--color-maroon: #a8281c`, latar halaman `--bg-page: #f5f7fa`, permukaan `--surface: #ffffff`, teks utama `#1b2430`, teks redup `#5b6675`, border `#e1e6ed`.
  - Tipografi: Heading (`h1..h6`, class `font-serif`/`font-heading`) memakai **Lora**; body (`font-sans`) memakai **Rubik**; angka moneter/kode memakai `font-mono`.
- **Pola Layout & Responsivitas:**
  - Kontainer halaman maksimal `max-w-[1440px] mx-auto` dengan `min-w-0 w-full` agar tabel/grid tidak meluber secara horizontal.
  - `TataKelolaView`: pada desktop (`lg:grid-cols-[260px_1fr]`) menggunakan bilah samping vertikal (*sidebar tab*) berkelompok, sedangkan pada mobile/tablet menggunakan dropdown `<select id="tata-kelola-mobile-select">` (`tata-kelola-view.tsx:348-375`).
  - Form dan kartu KPI memakai grid responsif (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`, tombol full-width `w-full sm:w-auto` di mobile). Modal menggunakan `fixed inset-0` dengan area konten `overflow-y-auto` dan tombol tutup/aksi tetap di footer.

### G.4 Tautan Antarhalaman yang Terdampak Jika Pengaturan Dipindah

Jika tab atau URL `/tata-kelola?tab=payroll-komponen`, `payroll-tarif`, `bank-pengirim`, atau `kop-dokumen` dipindah atau digabung menjadi satu halaman khusus, tautan dan `revalidatePath` berikut akan terdampak:

- **Redirect di `apps/hris/next.config.ts:45-53`** dan halaman redirect `apps/hris/src/app/(app)/payroll/komponen/page.tsx:4` serta `apps/hris/src/app/(app)/payroll/pengaturan/page.tsx:4` -> mengarah ke `/tata-kelola?tab=payroll-komponen` dan `/tata-kelola?tab=bank-pengirim`.
- **Header `/payroll` (`apps/hris/src/app/(app)/payroll/page.tsx:81-94`):** Tautan ke `/tata-kelola?tab=payroll-komponen` ("Master Komponen Gaji") dan `/tata-kelola?tab=bank-pengirim` ("Kop Dokumen & Rekening Bank").
- **Step 4 Form Karyawan (`apps/hris/src/components/karyawan/form/steps/step-4-compensation.tsx:355-362`):** Tautan `"Kelola Master Komponen"` ke `/tata-kelola?tab=payroll-komponen`.
- **Tabel Komponen Gaji (`apps/hris/src/components/payroll/salary-components-table.tsx:482-487`):** Banner sistem yang menautkan langsung ke `/tata-kelola?tab=payroll-tarif`.
- **Komponen `TataKelolaView` (`apps/hris/src/components/tata-kelola/tata-kelola-view.tsx:54-140,210-220`):** Penanganan alias tab (`komponen`, `payroll-settings`, `tarif-bpjs`) dan navigasi query param `?tab=`.
- **Cache Invalidation (`revalidatePath`):** `payroll-settings.actions.ts:173-176,279-282,400-410` dan `payroll.actions.ts:482-483,518-519,615` memanggil `revalidatePath("/tata-kelola")`, `"/payroll/pengaturan"`, `"/payroll/komponen"`.

---

## H. Verifikasi Dugaan Masalah

| No | Dugaan | Status | Bukti Kode Aktual (`file:baris`) |
| --- | --- | --- | --- |
| 1 | Komponen `NON_TAXABLE` tetap masuk `taxableGross` | **BENAR** | `apps/hris/src/lib/payroll/payslip-calculator-core.ts:604-610`. Baris 604-606 menghitung `cashEarningsBeforeTax = lines.filter((l) => l.type === "EARNING" && !l.code?.startsWith("ER_")).reduce(...)`, lalu `taxableGross = cashEarningsBeforeTax + employerTaxableNatura`. Tidak ada pemeriksaan `l.taxTreatment !== "NON_TAXABLE"` di filter tersebut, sehingga komponen `EARNING` milik pegawai yang bertanda `NON_TAXABLE` tetap masuk ke DPP PPh 21 (`taxableGross`). (Begitu pula komponen `EARNING` custom yang ditandai `TAXABLE_NATURA` jika kodenya tidak diawali `ER_` akan terhitung sebagai `cashEarningsAmount` sekaligus `taxableGross`). |
| 2 | `GROSS_UP` hanya satu tahap (tidak iteratif) | **BENAR** | `apps/hris/src/lib/payroll/payslip-calculator-core.ts:617-708`. Sistem menghitung `pph21` satu kali (baris 618 untuk Jan-Nov atau 650-658 untuk Des) berdasarkan `taxableGross` sebelum tunjangan pajak, lalu pada blok `else if (taxMethod === "GROSS_UP")` (baris 685-708) langsung menyisipkan baris `ALW_TAX` sebesar `pph21` dan baris potongan `PPH21` sebesar `pph21` yang sama, tanpa menghitung ulang pajak setelah penambahan `ALW_TAX`. |
| 3 | Slip THR ikut menambah `monthsWorked` pada rekonsiliasi Desember | **BENAR** | `apps/hris/src/server/services/payroll.service.ts:233-240` dan `payslip-calculator-core.ts:654`. Saat `period.month === 12`, query `tx.payslip.findMany` hanya memfilter `period: { year: period.year, month: { lt: 12 } }` tanpa memfilter `kind: "REGULAR"`. Kemudian di baris 654 `payslip-calculator-core.ts`, nilai `monthsWorked` diisi `Math.min(12, pastPayslips.length + 1)`. Jika ada slip `THR` di bulan sebelum Desember, `pastPayslips.length` bertambah 1 (berdampak bila pegawai baru bekerja < 12 bulan sehingga batas maks Biaya Jabatan `500_000 * validMonths` ikut naik satu bulan). |
| 4 | Lebih bayar PPh 21 di Desember dijadikan 0 tanpa baris pengembalian | **BENAR** | `apps/hris/src/lib/payroll/payslip-calculator-core.ts:658,667`. Di `calculateAnnualPph21Pasal17`, `pph21December = annualPph21Payable - Math.round(previousPph21Paid)` bisa bernilai negatif, tetapi `calculateEmployeePayslipPure` langsung membatasinya dengan `pph21 = Math.max(0, annualResult.pph21December)` (baris 658) dan hanya membuat baris slip jika `pph21 > 0` (baris 667). Tidak ada baris penerimaan/pengembalian lebih bayar. |
| 5 | Batas upah JP aktif sudah/belum Rp11.086.300 untuk periode mulai Maret 2026 | **BENAR di kode/seed; BELUM TERVERIFIKASI di database produksi** | Di kode seed (`packages/db/src/reference-data.ts:593-613`), dua baris `JP` (`EMPLOYER` 2% dan `EMPLOYEE` 1%) dengan `wageCap: 11086300`, `effectiveFrom: new Date("2026-03-01")`, `effectiveTo: null`, dan `sourceRef: "Surat BPJS TK B/1226/022026"` sudah terdefinisi dan akan disisipkan oleh `sync-prod.ts:300-328` jika tabel `statutory_rates` belum memiliki baris dengan `effectiveFrom` tersebut. Karena audit ini bersifat read-only terhadap kode dan tidak mengakses database produksi secara langsung, kondisi baris di DB produksi **BELUM TERVERIFIKASI**. |

**Query SQL hanya-baca untuk memverifikasi butir 5 di database produksi:**

```sql
SELECT
  id,
  program,
  party,
  risk_class,
  rate,
  wage_cap,
  effective_from,
  effective_to,
  source_ref,
  updated_at
FROM hris.statutory_rates
WHERE program = 'JP'
ORDER BY effective_from DESC, party ASC;
```

Pastikan pada hasil kueri terdapat baris `EMPLOYER` dan `EMPLOYEE` dengan `wage_cap = 11086300.00`, `effective_from = 2026-03-01`, `effective_to IS NULL`, serta pastikan baris JP periode sebelumnya (`2025-03-01`) memiliki `effective_to = 2026-02-28` dan tidak ada duplikat tumpang tindih.

---

## I. Test dan Risiko

### I.1 Daftar Unit Test Payroll & Hasil Eksekusi (Mock DB)

Seluruh unit test terkait payroll dan pajak menggunakan mock Vitest atas Prisma (tidak menyentuh database asli). Eksekusi langsung `pnpm vitest run` terhadap seluruh 14 berkas test payroll/pajak menunjukkan **Test Files: 14 passed (14), Tests: 98 passed (98)** dalam `458ms`.

| Berkas Test | Jumlah Kasus | Cakupan Utama | Status Run |
| --- | --- | --- | --- |
| `apps/hris/src/server/services/tax/pph21-calculator.test.ts` | 33 | Matriks TER A/B/C, pembulatan PKP ke bawah ribuan, lapisan Pasal 17, Biaya Jabatan | Lulus |
| `apps/hris/src/server/services/payroll/payslip-calculator.test.ts` | 7 | Gaji pokok, per jam, premi ER cermin, perubahan batas upah JP Feb vs Mar 2026 | Lulus |
| `apps/hris/src/server/services/payroll.service.test.ts` | 13 | Orkestrasi `calculatePeriodPayroll`, `GROSS`/`GROSS_UP`/`NETT`, THR vs timesheet, penyesuaian jam | Lulus |
| `apps/hris/src/server/services/payroll-calculation-bpjs.test.ts` | 2 | Kalkulasi BPJS berversi dan komponen tunjangan/potongan | Lulus |
| `apps/hris/src/server/services/payroll-revert.test.ts` | 4 | Guard `revertPayrollPeriod` untuk `DRAFT`, `CALCULATED`, `PUBLISHED`, `LOCKED` | Lulus |
| `apps/hris/src/server/services/payroll-bank-export.test.ts` | 3 | Format CSV transfer bank, dekripsi rekening, sanitasi CSV | Lulus |
| `apps/hris/src/server/actions/payroll-settings.actions.test.ts` | 6 | Auth & validasi CRUD `StatutoryRate` (termasuk `wageCap: 11086300`) | Lulus |
| `apps/hris/src/server/actions/payroll-export.actions.test.ts` | 4 | Otorisasi & pemanggilan ekspor bank CSV & Excel | Lulus |
| `apps/hris/src/server/queries/timesheet-payroll-validation.test.ts` | 3 | Blocker timesheet pegawai per jam dan pengecualian periode `THR` | Lulus |
| `apps/hris/src/server/services/employee-compensation-sync.test.ts` | 3 | Sinkronisasi komponen kompensasi per pegawai | Lulus |
| `apps/hris/src/lib/payroll-export.test.ts` | 3 | Struktur sheet ExcelJS rekap transfer dan payroll ledger | Lulus |
| `apps/hris/src/components/payslip/payslip-document.test.ts` | 10 | Render slip gaji, penanganan snapshot vs fallback, tanda tangan/catatan kaki | Lulus |
| `apps/hris/src/components/karyawan/form/compensation-simulation.test.ts` | 3 | Simulasi pratinjau gaji pada wizard pegawai | Lulus |
| `packages/shared/src/payroll.test.ts` | 4 | Helper bersama perhitungan/format payroll | Lulus |

**Catatan cakupan test yang belum ada:** Belum ditemukan test E2E Playwright yang menguji alur UI `/tata-kelola` sampai `/payroll` secara terintegrasi ke PostgreSQL asli.

### I.2 Modul yang Terdampak Jika Pengaturan Payroll Diubah

1. **Kalkulasi Payroll Bulanan & THR (`payroll.service.ts`):** Mengubah `StatutoryRate`, `SalaryComponent`, atau `PayrollSetting.jkkRiskClass` langsung memengaruhi perhitungan baru atau periode berstatus selain `LOCKED` jika dihitung ulang.
2. **Wizard & Profil Pegawai (`step-4-compensation.tsx`, `compensation-simulation.ts`, `karyawan/[id]/page.tsx`, `employee-profile-pdf.ts`):** Bergantung pada `SalaryComponent`, `StatutoryRate`, `PayrollSetting.jkkRiskClass`, dan `EmploymentTypeMaster.appliesBpjs`.
3. **Timesheet & Approval (`timesheet.queries.ts`, `PayrollDetailView`):** Bergantung pada `WageType` di `EmploymentTypeMaster` dan `EmploymentContract` untuk menentukan siapa yang menjadi blocker periode `REGULAR`.
4. **Arsip Slip Pegawai & Cetak (`payslip.queries.ts`, `payslip-document-builder.ts`):** Bergantung pada pengaturan kop, tanda tangan, stempel, catatan kaki BPJS/NETT, dan `showBankInfo`.
5. **Ekspor Perbankan & Ledger (`payroll.service.ts`, `payroll-export.ts`):** Bergantung pada `PayrollSetting` rekening pengirim serta kode `SalaryComponent` / `slotCode` untuk pemetaan kolom.
6. **Sistem Navigasi & Invalidation Cache:** Semua tautan lintas halaman ke `/tata-kelola?tab=payroll-*` dan `revalidatePath`.

### I.3 Temuan Penting Lain yang Perlu Diperhatikan

1. **Penghapusan atau Penonaktifan `SalaryComponent` Sistem vs Peta Kode:** Walaupun UI menyembunyikan tombol hapus komponen `isSystem: true` dan `calculateEmployeePayslipPure` men-*generate* baris BPJS secara terprogram, `compBySlot` tetap mencari `id` master `SalaryComponent` (`payslip-calculator-core.ts:393-397`). Jika komponen sistem dinonaktifkan oleh HR di UI, `loadPayrollConfigContext` (yang menyaring `isActive: true`) tidak mengirimkannya sehingga `PayslipLine.componentId` menjadi `null` pada slip baru, sementara komponen sistem tersebut tidak lagi muncul di `compBySlot`.
2. **Label `SalaryComponent` Sistem Diabaikan Saat Hitung:** Jika admin mengubah kolom `name` pada komponen master sistem seperti `DED_BPJS_KES`, mesin hitung (`payslip-calculator-core.ts:478-598`) dan builder dokumen (`payslip-document-builder.ts:220-335`) tetap memakai string *hardcode*, sehingga perubahan nama dari UI tidak berefek pada slip gaji.
3. **Skema `SystemSetting` Tidak Terpakai di Payroll:** Tabel `core.system_settings` saat ini hanya menyimpan preferensi umum (`system.*`) dan pengaturan timesheet (`timesheet.*`, `reference-data.ts:103-155`), belum menyimpan parameter payroll apa pun.
4. **Cek `resolveActiveStatutoryRate` untuk Perubahan Tengah Bulan:** Karena kondisi irisan `effectiveFrom <= periodEnd`, bila ada aturan baru mulai tanggal 15 suatu bulan sementara aturan lama berlaku sampai tanggal 14, mesin akan memilih aturan baru untuk seluruh sebulan penuh karena pengurutan `effectiveFrom DESC`. Tidak ada mekanisme prorata tarif BPJS dalam satu bulan.

---

## Daftar Pertanyaan untuk Pengguna / Admin HR

1. **Kebijakan Komponen `NON_TAXABLE`:** Komponen `EARNING` apa saja di PSPK yang seharusnya dikecualikan dari Dasar Pengenaan Pajak (`taxableGross`)? Apakah sistem perlu menghormati penuh nilai `SalaryTaxTreatment.NON_TAXABLE` agar tidak masuk perhitungan TER dan Pasal 17?
2. **Metode `GROSS_UP`:** Apakah yayasan menginginkan perhitungan `GROSS_UP` iteratif (*gross-up* penuh sehingga nilai `ALW_TAX` juga diperhitungkan ulang ke dalam DPP hingga konvergen), atau memang sengaja disepakati satu tahap saja?
3. **Perhitungan THR (`PayrollKind.THR`):** Bagaimana kebijakan resmi PSPK untuk THR: apakah dihitung otomatis dari gaji pokok/tunjangan tetap (dengan prorata masa kerja `< 12` bulan), atau memang sengaja diinput manual per periode/pegawai?
4. **Rekonsiliasi Pajak Desember (Butir H.3 & H.4):**
   - Apakah slip `THR` boleh menambah jumlah bulan kerja (`monthsWorked`) pada perhitungan batas maksimal Biaya Jabatan di Desember untuk pegawai yang baru bergabung di tahun berjalan?
   - Jika akumulasi potongan TER Jan-Nov ternyata lebih besar dari pajak terutang setahun (lebih bayar) di Desember, apakah kelebihannya dikembalikan ke karyawan melalui baris penerimaan pada slip Desember, atau hanya dinolkan lalu diurus terpisah di luar slip?
5. **Keterkaitan Presensi, Lembur, dan Prorata:** Apakah PSPK berencana mengaitkan keterlambatan/alpha absensi atau lembur resmi dan prorata masuk/keluar tengah bulan ke rumus payroll otomatis, atau tetap dikelola lewat komponen manual per pegawai?
6. **Hak Akses Hibrid (Regulasi vs Kebijakan Yayasan):** Di Pusat Pengaturan Payroll baru nanti, peran mana yang boleh mengedit nilai regulasi negara (BPJS, TER, PTKP, Pasal 17, Biaya Jabatan) dan peran mana yang boleh mengubah kebijakan yayasan (komponen gaji, kelas risiko JKK, rekening bank, kop)? Apakah hanya `super_admin` untuk regulasi dan `admin_hr` untuk kebijakan yayasan?
7. **Status `PUBLISHED`:** Apakah periode yang sudah berstatus `PUBLISHED` masih boleh di-revert atau dihitung ulang oleh HR, atau seharusnya pembatalan dan hitung ulang hanya diizinkan sebelum `PUBLISHED`?
8. **Konsistensi Data Historis Ekspor:** Apakah ekspor CSV bank dan Excel ledger periode lama harus membaca data pegawai *live* (misal jika pegawai ganti rekening bank setelah slip terbit dan perlu transfer susulan), atau harus mengikuti snapshot saat periode dikalkulasi?
9. **Komponen Nonaktif & Simulasi Profil:** Apakah profil pegawai dan simulasi form wajib menyembunyikan/mengabaikan master komponen berstatus nonaktif (`isActive = false`) agar konsisten dengan mesin hitung payroll?
10. **Toleransi Perubahan Tarif di Tengah Bulan:** Jika regulasi baru (misal perubahan batas upah JP per tanggal selain tanggal 1) berlaku di tengah bulan, apakah untuk bulan tersebut mengikuti tarif baru sebulan penuh (perilaku saat ini) atau aturan hari efektif?
