# Laporan Analisis Menyeluruh Fitur Timesheet (Struktur, Alur, Kode Terhubung, & Database)

**Tanggal Analisis:** 30 November 2026  
**Ruang Lingkup:** Monorepo `hris_system_management` (`packages/db`, `packages/rbac`, `apps/hris`, `apps/sysmgmt`)  
**Metode:** Inspeksi statis menyeluruh terhadap skema Prisma, migrasi SQL, RBAC, server actions, server queries, services, API route, komponen UI, dan seed data (**tanpa modifikasi kode**).

---

## 1. Ringkasan Eksekutif & Konsep Bisnis

Fitur **Timesheet** di platform PSPK dirancang khusus untuk mengelola pencatatan dan persetujuan jam kerja **pegawai lepas / kontrak paruh waktu berbasis per jam (`WageType.HOURLY`, contoh: `PKWT_HOURLY`)** dengan prinsip kompensasi **"No Work, No Pay"**.

Berbeda dengan pengisian log jam harian di dalam database aplikasi, arsitektur timesheet PSPK menerapkan pola **Spreadsheet-Link & Multi-Lead Approval**:
1. Staf mencatat rincian jam kerja harian pada **Google Spreadsheet** eksternal.
2. Setiap periode bulan/tahun, staf mengirimkan pengajuan (`TimesheetSubmission`) berisi tautan Google Spreadsheet, total akumulasi jam kerja, deskripsi capaian, dan memilih **satu atau lebih atasan penilai (`TimesheetReviewer`)** (mendukung kasus staf yang bekerja lintas proyek/lead).
3. Atasan penilai memeriksa spreadsheet, menandai status peninjauan (`IN_REVIEW`), lalu memberikan keputusan (`APPROVED` atau `REJECTED`). Pengajuan dinyatakan **disetujui penuh (`APPROVED`)** hanya jika **seluruh** penilai yang dipilih menyetujui.
4. Status persetujuan timesheet menjadi **gerbang pemblokir (*blocker*)** pada alur **Payroll** (kalkulasi massal, persetujuan, publikasi, dan penguncian periode). Jika ada pegawai aktif bertipe `HOURLY` yang belum memiliki timesheet berstatus `APPROVED` pada bulan & tahun periode payroll, proses payroll ditahan.

---

## 2. Arsitektur Database & Skema Prisma

### 2.1 Enum Terkait
Didefinisikan di [packages/db/prisma/schema/hris.prisma](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/hris.prisma#L119-L223) pada schema PostgreSQL `hris`:

| Enum | Nilai | Keterangan |
| :--- | :--- | :--- |
| `WageType` | `MONTHLY`, `HOURLY` | Membedakan pegawai gaji bulanan tetap dengan pegawai upah per jam berbasis timesheet. |
| `TimesheetStatus` | `PENDING`, `IN_REVIEW`, `APPROVED`, `REVISION_REQUESTED`, `REJECTED` | Status konsolidasi pengajuan di tabel `timesheet_submissions`. |
| `ReviewerStatus` | `PENDING`, `IN_REVIEW`, `APPROVED`, `REJECTED` | Status peninjauan per masing-masing atasan di tabel `timesheet_reviewers`. |

### 2.2 Tabel Inti Timesheet

#### A. `hris.timesheet_submissions` (`TimesheetSubmission`)
Dibuat melalui migrasi [20261001050248_add_timesheet_models/migration.sql](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/migrations/20261001050248_add_timesheet_models/migration.sql#L8-L25) dan didefinisikan pada [hris.prisma](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/hris.prisma#L1025-L1049):

| Kolom DB | Field Prisma | Tipe Data | Constraint / Default | Fungsi |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `id` | `TEXT` (UUID) | `PRIMARY KEY` | Identitas unik pengajuan |
| `employee_id` | `employeeId` | `TEXT` | `NOT NULL`, FK → `hris.employees(id)` (`ON DELETE CASCADE`) | Pegawai pengaju timesheet |
| `period_month` | `periodMonth` | `INTEGER` | `NOT NULL` | Bulan periode (1–12) |
| `period_year` | `periodYear` | `INTEGER` | `NOT NULL` | Tahun periode |
| `title` | `title` | `TEXT` | `NOT NULL` | Judul tugas/proyek pengajuan |
| `spreadsheet_url` | `spreadsheetUrl` | `TEXT` | `NOT NULL` | Tautan URL Google Spreadsheet |
| `total_hours` | `totalHours` | `DECIMAL(8,2)` | `NOT NULL` | Total akumulasi jam kerja |
| `description` | `description` | `TEXT` | Nullable | Catatan/ringkasan capaian staf |
| `status` | `status` | `hris.TimesheetStatus` | `DEFAULT 'PENDING'` | Status agregat pengajuan |
| `submitted_at` | `submittedAt` | `TIMESTAMPTZ(6)` | `DEFAULT CURRENT_TIMESTAMP` | Waktu pengajuan dikirim |
| `approved_at` | `approvedAt` | `TIMESTAMPTZ(6)` | Nullable | Waktu seluruh reviewer ACC |
| `payroll_period_id` | `payrollPeriodId` | `TEXT` | Nullable, FK → `hris.payroll_periods(id)` (`ON DELETE SET NULL`) | Tautan ke periode payroll yang memproses |
| `created_at` | `createdAt` | `TIMESTAMPTZ(6)` | `DEFAULT CURRENT_TIMESTAMP` | Audit timestamp |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ(6)` | `@updatedAt` | Audit timestamp |

**Indeks:**
- `timesheet_submissions_employee_id_period_year_period_month_idx` (`employee_id`, `period_year`, `period_month`)
- `timesheet_submissions_status_idx` (`status`)
- *Catatan:* Tidak ada constraint `UNIQUE` pada `(employee_id, period_year, period_month)`.

#### B. `hris.timesheet_reviewers` (`TimesheetReviewer`)
Didefinisikan pada [hris.prisma](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/hris.prisma#L1051-L1069):

| Kolom DB | Field Prisma | Tipe Data | Constraint / Default | Fungsi |
| :--- | :--- | :--- | :--- | :--- |
| `id` | `id` | `TEXT` (UUID) | `PRIMARY KEY` | Identitas unik record reviewer |
| `submission_id` | `submissionId` | `TEXT` | `NOT NULL`, FK → `hris.timesheet_submissions(id)` (`ON DELETE CASCADE`) | Relasi ke pengajuan induk |
| `reviewer_id` | `reviewerId` | `TEXT` | `NOT NULL`, FK → `hris.employees(id)` (`ON DELETE CASCADE`) | Pegawai atasan/lead penilai |
| `status` | `status` | `hris.ReviewerStatus` | `DEFAULT 'PENDING'` | Status review individu penilai |
| `notes` | `notes` | `TEXT` | Nullable | Catatan evaluasi / alasan penolakan |
| `reviewed_at` | `reviewedAt` | `TIMESTAMPTZ(6)` | Nullable | Waktu keputusan ACC/Tolak |
| `action_at` | `actionAt` | `TIMESTAMPTZ(6)` | Nullable | Waktu aksi terakhir (`IN_REVIEW` atau keputusan) |
| `created_at` | `createdAt` | `TIMESTAMPTZ(6)` | `DEFAULT CURRENT_TIMESTAMP` | Audit timestamp |
| `updated_at` | `updatedAt` | `TIMESTAMPTZ(6)` | `@updatedAt` | Audit timestamp |

**Indeks & Constraint:**
- `@@unique([submissionId, reviewerId])` — satu penilai hanya boleh ditugaskan sekali per pengajuan.
- `timesheet_reviewers_reviewer_id_status_idx` (`reviewer_id`, `status`).

### 2.3 Tabel Terhubung Lainnya

1. **`hris.employment_types` (`EmploymentTypeMaster`)**: menyimpan master `wageType` (`MONTHLY`/`HOURLY`) dan `defaultHourlyRate` (`Decimal(15,2)`).
2. **`hris.employment_contracts` (`EmploymentContract`)**: menyimpan `wageType` (`MONTHLY`/`HOURLY`, default `MONTHLY`) dan `hourlyRate` (`Decimal(15,2)`) per kontrak pegawai (ditambahkan pada migrasi [20260923055629_add_hourly_timesheet_payroll/migration.sql](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/migrations/20260923055629_add_hourly_timesheet_payroll/migration.sql)).
3. **`hris.payslips` (`Payslip`)**: menyimpan snapshot hasil perhitungan payroll berupa `wageType`, `totalHours` (`Decimal(8,2)`), `hourlyRate` (`Decimal(15,2)`), dan `timesheetKey` (`TEXT` — dapat berisi URL Google Spreadsheet dari `TimesheetSubmission.spreadsheetUrl` atau storage key lokal `timesheets/{payslipId}_{timestamp}_{safeFileName}` hasil unggahan manual HR).
4. **`hris.payroll_periods` (`PayrollPeriod`)**: terhubung secara satu-ke-banyak ke `TimesheetSubmission` melalui `payrollPeriodId`.
5. **`core.system_settings` (`SystemSetting`)**: menyimpan flag aktivasi modul dengan key `module.timesheet.enabled` (kategori `MODULE`).
6. **`core.audit_logs` & `core.notifications`**: menerima log aktivitas mutasi (`TimesheetSubmission`, `TimesheetReviewer`, `PayslipTimesheet`) serta notifikasi in-app (`ACTION_REQUIRED`, `INFO`, `SUCCESS`, `WARNING`).

### 2.4 Diagram Relasi Entitas (ERD)

```mermaid
erDiagram
    EmploymentTypeMaster ||--o{ EmploymentContract : "mengatur template"
    Employee ||--o{ EmploymentContract : "memiliki kontrak (wageType, hourlyRate)"
    Employee ||--o{ TimesheetSubmission : "mengajukan"
    Employee ||--o{ TimesheetReviewer : "ditugaskan menilai"
    TimesheetSubmission ||--|{ TimesheetReviewer : "dinilai oleh (1..N)"
    PayrollPeriod ||--o{ TimesheetSubmission : "menautkan saat kalkulasi"
    PayrollPeriod ||--o{ Payslip : "memiliki slip"
    Employee ||--o{ Payslip : "menerima slip"
    Payslip ||--|{ PayslipLine : "rincian upah & PPh21"
```

---

## 3. Tata Kelola Modul, RBAC, & Navigasi

### 3.1 Feature Flag Modul (`@pspk/db` & `apps/sysmgmt`)
- Definisi modul terdaftar di [packages/db/src/modules.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/src/modules.ts#L58-L73):
  - `key`: `"module.timesheet.enabled"`
  - `moduleKey`: `"timesheet"`
  - `defaultEnabled`: `true`
  - `affectedRoutes`: `["/timesheet", "/timesheet/persetujuan"]`
- Pengaturan dapat diaktifkan/dinonaktifkan dari aplikasi **System Management** ([module-governance-view.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/components/modules/module-governance-view.tsx)).
- Jika dinonaktifkan, rute `/timesheet` dan `/timesheet/persetujuan` otomatis melakukan `redirect("/dashboard")`, dan item menu di sidebar disembunyikan.

### 3.2 Matriks Permission RBAC (`@pspk/rbac`)
Didefinisikan di [packages/rbac/src/permissions.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac/src/permissions.ts#L134-L154) dan dipetakan di [packages/rbac/src/roles.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/rbac/src/roles.ts):

| Permission Key | Super Admin | Admin HR | Admin IT | Manajer (`manager`) | Karyawan (`staff`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `hris.timesheet.read:own` | ✅ | ✅ | ❌ | ✅ | ✅ |
| `hris.timesheet.create:own` | ✅ | ✅ | ❌ | ✅ | ✅ |
| `hris.timesheet.review:team` | ✅ | ✅ | ❌ | ✅ | ❌ |
| `hris.timesheet.read:all` | ✅ | ✅ | ❌ | ❌ | ❌ |

Modul ini juga terdaftar di matriks peran System Management pada [apps/sysmgmt/src/server/queries/role.queries.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/sysmgmt/src/server/queries/role.queries.ts#L19) (`timesheet: { label: "Timesheet Pegawai Lepas", app: "hris", order: 9 }`).

### 3.3 Visibilitas Navigasi & Routing Guard (`apps/hris`)
1. **Layout Shell** ([apps/hris/src/app/(app)/layout.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/layout.tsx#L68-L127)):
   - Mengecek kontrak aktif `status: "ACTIVE"` milik user; menetapkan `isHourlyEmployee = activeContract?.wageType === "HOURLY"`.
   - Menghitung badge `pendingTimesheetsCount`:
     - Jika mode tampilan `manager`: menghitung `prisma.timesheetReviewer.count({ where: { reviewerId, status: { in: ["PENDING", "IN_REVIEW"] } } })`.
     - Jika mode tampilan `admin_hr`: menghitung `prisma.timesheetSubmission.count({ where: { status: { in: ["PENDING", "IN_REVIEW"] } } })` (seluruh organisasi).
2. **Sidebar** ([apps/hris/src/components/shell/app-sidebar.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-sidebar.tsx)):
   - Bagian *Layanan Mandiri*: menampilkan **"Timesheet Saya"** (`/timesheet`) hanya jika `isHourlyEmployee && showTimesheet`.
   - Bagian *Admin HR*: menampilkan **"Timesheet Freelance"** (`/timesheet/persetujuan`) dengan badge `pendingTimesheetsCount`.
   - Bagian *Manajer*: menampilkan **"Persetujuan Timesheet"** (`/timesheet/persetujuan`) dengan badge `pendingTimesheetsCount`.
3. **Topbar** ([apps/hris/src/components/shell/app-topbar.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/shell/app-topbar.tsx#L64-L67)): menentukan judul halaman dinamis berdasarkan pathname (`/timesheet` vs `/timesheet/persetujuan`).

---

## 4. Alur End-to-End Fitur Timesheet

```mermaid
flowchart TD
    A[Kontrak Aktif Pegawai: wageType = HOURLY] --> B[Staf buka /timesheet]
    B --> C[Isi TimesheetSubmissionModal:<br/>Judul, Bulan/Tahun, URL Google Sheet, Total Jam, Pilih 1..N Reviewer]
    C --> D[submitTimesheetAction]
    D --> E[(DB: TimesheetSubmission = PENDING<br/>+ N x TimesheetReviewer = PENDING)]
    D --> F[Audit Log CREATE + Notifikasi ACTION_REQUIRED ke tiap Reviewer]

    F --> G[Atasan buka /timesheet/persetujuan atau via ?submissionId=...]
    G --> H{Klik Buka Spreadsheet / Mulai Review}
    H --> I[startTimesheetReviewAction:<br/>Reviewer = IN_REVIEW, Submission = IN_REVIEW]
    I --> J{Keputusan di TimesheetApprovalModal}

    J -->|APPROVE| K[Reviewer = APPROVED]
    J -->|REJECT + catatan min 5 char| L[Reviewer = REJECTED]

    K --> M{Evaluasi Semua Reviewer}
    L --> M
    M -->|Ada >= 1 REJECTED| N[Submission = REJECTED]
    M -->|Semua APPROVED| O[Submission = APPROVED + approvedAt = now]
    M -->|Sebagian APPROVED, belum ada REJECTED| P[Submission = IN_REVIEW]

    O --> Q[Validasi Payroll Lolos: getTimesheetValidationForPayroll]
    N --> R[Payroll Terblokir: PENDING_APPROVAL]
    P --> R
    E --> R
    A -->|Belum ada submission di bulan tsb| S[Payroll Terblokir: MISSING_TIMESHEET]

    Q --> T[calculatePeriodPayroll:<br/>Ambil totalHours & spreadsheetUrl -> Payslip<br/>Tautkan payrollPeriodId]
    T --> U[Slip Gaji & Ekspor Bank/Excel & Tab Presensi 360]
```

### 4.1 Tahap 1: Penetapan Skema Pegawai (`HOURLY`)
- Admin HR mengelola master tipe ikatan kerja di [employment-type-management.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/employment-type-management.tsx) (`WageType`: `MONTHLY` / `HOURLY`).
- Saat menambah/mengubah penempatan pegawai di [step-3-placement.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/form/steps/step-3-placement.tsx), kontrak kerja disimpan dengan `wageType: "HOURLY"` dan `hourlyRate`.

### 4.2 Tahap 2: Portal Pengajuan Staf (`/timesheet`)
- **Route:** [apps/hris/src/app/(app)/timesheet/page.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/timesheet/page.tsx)
  - Jika pegawai bukan `HOURLY` namun memiliki hak review (`canReview`), diarahkan ke `/timesheet/persetujuan`.
  - Jika pegawai bukan `HOURLY` dan bukan reviewer (staf bulanan), ditampilkan halaman informasi bahwa portal hanya untuk tenaga riset/PKWT per jam dan diarahkan ke `/absensi`.
  - Jika pegawai `HOURLY`, memuat `getTimesheetSubmissionsByEmployee(ctx.employeeId)` dan `getEligibleReviewers(ctx.employeeId)`.
- **UI:**
  - [timesheet-view.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-view.tsx): Header + tombol *"Ajukan Timesheet Baru"*.
  - [timesheet-stats-cards.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-stats-cards.tsx): 4 kartu metrik (Jam Disetujui, Menunggu Review, Total Pengajuan, Estimasi Upah Disetujui = `totalHoursApproved * hourlyRate`).
  - [timesheet-table.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-table.tsx): Pencarian judul/penilai, filter status, tampilan responsif kartu mobile & tabel desktop, tautan ke Google Spreadsheet, pill status masing-masing reviewer, tombol Detail ([timesheet-detail-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-detail-modal.tsx)), dan tombol Batalkan (khusus status `PENDING`, `REVISION_REQUESTED`, atau `REJECTED`).
  - [timesheet-submission-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-submission-modal.tsx): Form pengajuan baru.
- **Server Actions ([timesheet.actions.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/timesheet.actions.ts)):**
  - `submitTimesheetAction`: Validasi Zod (`SubmitTimesheetSchema` — `title` 3–150 char, `periodMonth` 1–12, `periodYear` 2020–2035, `spreadsheetUrl` valid http/https, `totalHours` > 0 s/d 720, `reviewerIds` min 1, `description` opsional maks 1000 char). Mencegah memilih diri sendiri, mencegah duplikasi jika sudah ada submission `APPROVED` pada `(employeeId, periodYear, periodMonth)`, memvalidasi reviewer berstatus `ACTIVE`, menyimpan `TimesheetSubmission` + `TimesheetReviewer` dalam transaksi, menulis audit log (`CREATE`), dan mengirim notifikasi `ACTION_REQUIRED` (`category: "ATTENDANCE"`) ke semua reviewer.
  - `cancelTimesheetSubmissionAction`: Memastikan pemilik pengajuan dan status masih `PENDING`, `REVISION_REQUESTED`, atau `REJECTED`, lalu melakukan **hard delete** (`tx.timesheetSubmission.delete`) yang men-cascade `timesheet_reviewers`, serta mencatat audit log (`DELETE`).

### 4.3 Tahap 3: Peninjauan & Persetujuan Multi-Lead (`/timesheet/persetujuan`)
- **Dashboard Manajer:** [manager-dashboard.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/dashboard/manager-dashboard.ts#L202-L262) dan [manager-dashboard.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/dashboard/manager-dashboard.tsx#L224-L359) menampilkan stat card *"Antrean timesheet"* dan panel *"Timesheet freelance menunggu ACC"* (maksimal 5 item) dengan peringatan *"Menahan payroll"*.
- **Route:** [apps/hris/src/app/(app)/timesheet/persetujuan/page.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/timesheet/persetujuan/page.tsx) memanggil `getTimesheetSubmissionsForReviewer(ctx.employeeId)` dan mendukung `?submissionId=...` untuk membuka modal secara langsung.
- **UI:** [timesheet-approval-view.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/approval/timesheet-approval-view.tsx), [timesheet-approval-table.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/approval/timesheet-approval-table.tsx) (tab *Butuh Review*, *Sudah Disetujui (ACC)*, *Ditolak*, *Semua*, paginasi 10 item), dan [timesheet-approval-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/approval/timesheet-approval-modal.tsx).
- **Server Actions ([timesheet.actions.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/timesheet.actions.ts#L263-L550)):**
  - `startTimesheetReviewAction`: Dipicu saat klik *"Mulai Review"* atau otomatis saat klik *"Buka Spreadsheet"* bila reviewer masih `PENDING`. Mengubah reviewer ke `IN_REVIEW` (mengisi `actionAt`) dan parent submission ke `IN_REVIEW` (jika sebelumnya `PENDING`), menulis audit log (`TimesheetReviewer`), dan mengirim notifikasi ke pegawai pengaju (`category: "PAYROLL"`).
  - `submitReviewDecisionAction`: Memvalidasi `APPROVE` / `REJECT` (jika `REJECT`, wajib `notes` >= 5 karakter). Mengupdate `TimesheetReviewer` (`status`, `notes`, `reviewedAt`, `actionAt`), lalu mengevaluasi semua reviewer pada `submissionId`:
    - Jika ada minimal 1 reviewer `REJECTED` → parent `status = "REJECTED"`, `approvedAt = null`.
    - Else jika semua reviewer `APPROVED` → parent `status = "APPROVED"`, `approvedAt = now`.
    - Else → parent `status = "IN_REVIEW"`, `approvedAt = null`.
    - Menulis audit log (`TimesheetSubmission`), mengirim notifikasi hasil ke pegawai, dan memanggil `revalidatePath` untuk `/timesheet/persetujuan`, `/timesheet`, dan `/payroll`.

### 4.4 Tahap 4: Integrasi ke Payroll, Slip Gaji, Ekspor, Storage, & Profil Karyawan

1. **Validasi Blocker Payroll ([getTimesheetValidationForPayroll](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/timesheet.queries.ts#L416-L513)):**
   - Mengambil seluruh `Employee` aktif (`status: "ACTIVE"`) yang memiliki kontrak aktif dengan `wageType: "HOURLY"`.
   - Mencocokkan dengan `TimesheetSubmission` pada `(year, month)`:
     - Tidak ada pengajuan → blocker `MISSING_TIMESHEET`.
     - Status selain `APPROVED` → blocker `PENDING_APPROVAL` beserta daftar nama reviewer yang belum `APPROVED`.
   - Dipanggil oleh:
     - `getPayrollPeriodById` ([payroll.queries.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/payroll.queries.ts#L238)) → ditampilkan sebagai banner widget & pengunci tombol aksi di [payroll-detail-view.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/payroll-detail-view.tsx#L614-L695).
     - `calculatePeriodPayroll` (kecuali opsi `allowUnapprovedTimesheet: true`), `approvePeriodPayroll`, `publishPeriodPayroll`, dan `lockPeriodPayroll` di [payroll.service.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/payroll.service.ts).

2. **Kalkulasi Payroll Massal ([calculatePeriodPayroll](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/payroll.service.ts#L21-L490)):**
   - Mengambil `TimesheetSubmission` berstatus `APPROVED` pada `(period.year, period.month)`.
   - Untuk pegawai `HOURLY`:
     - `totalHours` diambil dari `approvedTs.totalHours` (fallback ke `existingPayslip.totalHours` bila ada).
     - `effectiveHourlyRate` diambil dari `activeContract.hourlyRate` (fallback ke `existingPayslip.hourlyRate`).
     - `timesheetKey` diisi `approvedTs.spreadsheetUrl` (fallback ke `existingPayslip.timesheetKey`).
     - Menautkan `timesheetSubmission.payrollPeriodId = period.id`.
     - Menghitung `hourlyPay = Math.round(totalHours * effectiveHourlyRate)` dengan baris pendapatan `"Upah Jam Kerja Timesheet (... jam @ Rp ...)"`.
     - **Aturan Komponen & Pajak:** Melewati `BASE_SALARY`, komponen `FIXED`, komponen `PERCENT_OF_BASE`, dan premi asuransi BPJS porsi lembaga (`companyTaxBenefit = 0`); hanya memproses komponen bertipe `MANUAL` jika di-override untuk pegawai tersebut, lalu menghitung PPh 21 (TER PP 58/2023 untuk bulan 1–11, Pasal 17 untuk bulan 12).

3. **Rekonsiliasi Manual HR di Payroll ([timesheet-input-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/timesheet-input-modal.tsx), [updatePayslipTimesheetAction](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/payroll.actions.ts#L729-L818), [updatePayslipTimesheet](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/payroll.service.ts#L768-L1080)):**
   - Pada halaman detail payroll (selama periode belum `LOCKED`), Admin HR / Super Admin dapat mengklik *"Input Timesheet"* / *"Ubah Timesheet"* untuk menyesuaikan `totalHours`, `hourlyRate`, serta mengunggah file bukti (`.pdf`, `.xlsx`, `.xls`, `.csv`, maks 15 MB).
   - File disimpan via `StorageProvider` pada key `timesheets/{payslipId}_{timestamp}_{safeFileName}`.
   - Mengupdate `Payslip` & `PayslipLine` (menghitung ulang bruto, potongan, PPh 21, netto) dan mencatat audit log (`entityType: "PayslipTimesheet"`).

4. **Akses Berkas Dokumen Storage ([api/documents/[...path]/route.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/api/documents/[...path]/route.ts#L169-L187)):**
   - File dengan prefix `timesheets/` hanya dapat diunduh oleh Admin HR / Super Admin (`isFinance`), atau oleh pegawai pemilik `payslipId` yang diekstrak dari nama file.

5. **Tampilan Slip Gaji & Ekspor:**
   - [payslip-detail-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/payslip-detail-modal.tsx#L200-L272) (untuk HR di payroll) & [payslip-printable-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/slip-gaji/payslip-printable-modal.tsx#L341-L433) (untuk cetak slip gaji oleh staf di `/slip-gaji`, data dari [payslip.queries.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/payslip.queries.ts)): menampilkan `totalHours`, `hourlyRate`, callout dasar perhitungan timesheet, status ACC reviewer, serta tautan Google Spreadsheet atau unduhan berkas `timesheets/...`.
   - [payroll-export.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/lib/payroll-export.ts#L216-L219): membedakan label skema `Per Jam (PKWT)`, catatan transfer bank `Upah Timesheet PSPK ...`, rincian jam & tarif per jam di ledger Excel, serta ringkasan jumlah karyawan per jam.

6. **Tab Presensi di Profil Karyawan 360:**
   - [attendance.queries.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/attendance.queries.ts#L415-L530) menjumlahkan `totalHours` dari seluruh `TimesheetSubmission` berstatus `APPROVED` pada bulan & tahun terpilih ke `stats.timesheetTotalHours`, yang dirender di [employee-attendance-tab.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/karyawan/tabs/employee-attendance-tab.tsx#L265-L281).

---

## 5. Inventaris Lengkap Kode yang Terhubung

| Lapisan | File | Peran dalam Fitur Timesheet |
| :--- | :--- | :--- |
| **Database Schema** | `packages/db/prisma/schema/hris.prisma` | Model `TimesheetSubmission`, `TimesheetReviewer`, enum `WageType`, `TimesheetStatus`, `ReviewerStatus`, serta kolom timesheet di `EmploymentContract` & `Payslip`. |
| **Migrations** | `packages/db/prisma/migrations/20260923055629_add_hourly_timesheet_payroll/migration.sql` | Menambah enum `WageType` dan kolom `hourly_rate`, `timesheet_key`, `total_hours`, `wage_type`. |
| **Migrations** | `packages/db/prisma/migrations/20261001050248_add_timesheet_models/migration.sql` | Membuat tabel `timesheet_submissions` & `timesheet_reviewers` beserta indeks & FK. |
| **Module Governance** | `packages/db/src/modules.ts` | Definisi feature flag `module.timesheet.enabled` (`timesheet`). |
| **RBAC** | `packages/rbac/src/permissions.ts`, `packages/rbac/src/roles.ts` | Definisi 4 permission `hris.timesheet.*` dan mapping ke role sistem. |
| **Seed** | `packages/db/prisma/seed.ts`, `packages/db/prisma/seed-dummy.ts` | Master tipe `PKWT_HOURLY` (tarif default Rp 30.000) dan 8 dummy `TimesheetSubmission` (tertulis komentar 12 di log, array berisi 8 entri) + `TimesheetReviewer`. |
| **App Shell & Layout** | `apps/hris/src/app/(app)/layout.tsx`, `app-sidebar.tsx`, `app-topbar.tsx` | Deteksi `isHourlyEmployee`, hitung `pendingTimesheetsCount`, kontrol visibilitas menu & judul header. |
| **Halaman Portal Staf** | `apps/hris/src/app/(app)/timesheet/page.tsx` | Guard modul & kontrak `HOURLY`, redirect reviewer non-hourly, render `TimesheetView`. |
| **Halaman Approval** | `apps/hris/src/app/(app)/timesheet/persetujuan/page.tsx` | Guard modul & otorisasi reviewer, dukungan `?submissionId=`, render `TimesheetApprovalView`. |
| **Server Queries** | `apps/hris/src/server/queries/timesheet.queries.ts` | `getTimesheetSubmissionsByEmployee`, `getTimesheetSubmissionsForReviewer`, `getTimesheetSubmissionDetail`, `getEligibleReviewers`, `getTimesheetValidationForPayroll`. |
| **Server Actions** | `apps/hris/src/server/actions/timesheet.actions.ts` | `submitTimesheetAction`, `cancelTimesheetSubmissionAction`, `startTimesheetReviewAction`, `submitReviewDecisionAction`. |
| **UI Pengajuan Staf** | `apps/hris/src/components/timesheet/{timesheet-view,timesheet-stats-cards,timesheet-table,timesheet-submission-modal,timesheet-detail-modal}.tsx` | Antarmuka pengajuan, metrik jam & estimasi upah, tabel riwayat, pembatalan, dan detail status penilai. |
| **UI Approval** | `apps/hris/src/components/timesheet/approval/{timesheet-approval-view,timesheet-approval-table,timesheet-approval-modal}.tsx` | Antarmuka antrean review, filter tab, salin/buka link spreadsheet, dan keputusan ACC/Tolak. |
| **Dashboard Manajer** | `apps/hris/src/server/queries/dashboard/manager-dashboard.ts`, `apps/hris/src/components/dashboard/manager-dashboard.tsx` | Widget metrik & daftar antrean timesheet yang menunggu ACC manajer. |
| **Payroll & Slip Gaji** | `apps/hris/src/server/services/payroll.service.ts`, `payroll.actions.ts`, `payroll.queries.ts`, `payslip.queries.ts`, `payroll-export.ts` | Validasi blocker, kalkulasi upah per jam & PPh 21, rekonsiliasi manual, pengaitan `payrollPeriodId`, & ekspor Excel/CSV. |
| **UI Payroll & Slip** | `apps/hris/src/components/payroll/{payroll-detail-view,timesheet-input-modal,payslip-detail-modal}.tsx`, `apps/hris/src/components/slip-gaji/payslip-printable-modal.tsx` | Widget blocker payroll, modal rekonsiliasi jam/upload bukti, dan tampilan rincian jam kerja di slip gaji. |
| **Storage API** | `apps/hris/src/app/api/documents/[...path]/route.ts` | Otorisasi & unduhan berkas lampiran `timesheets/...`. |
| **Profil 360 & Master** | `apps/hris/src/server/queries/attendance.queries.ts`, `employee-attendance-tab.tsx`, `step-3-placement.tsx`, `employment-type-management.tsx`, `organization-page-view.tsx` | Integrasi statistik jam timesheet pada tab presensi serta pengaturan tipe upah `HOURLY`. |
| **SysMgmt** | `apps/sysmgmt/src/server/queries/role.queries.ts`, `role-matrix-view.tsx`, `module-governance-view.tsx` | Matriks RBAC & toggle modul timesheet di System Management. |
| **Pengujian** | `apps/hris/src/server/services/{payroll.service.test,payroll-calculation-bpjs.test,payroll-revert.test}.ts` | Mock `timesheetSubmission` pada pengujian kalkulasi & revert payroll. |

---

## 6. Temuan Audit Teknis, Inkonsistensi, & Celah Logika

Berikut adalah temuan objektif hasil penelusuran seluruh kode (belum ada yang diubah; menunggu keputusan pengguna):

### Temuan Kritis / Tinggi (P1)

1. **TS-01 — Ketidaksinkronan Badge & Query Halaman `/timesheet/persetujuan` untuk Admin HR**
   - **Lokasi:** [app/(app)/layout.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/layout.tsx#L120-L126), [app/(app)/timesheet/persetujuan/page.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/timesheet/persetujuan/page.tsx#L56), [timesheet.queries.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/timesheet.queries.ts#L145-L166)
   - **Masalah:** Pada `layout.tsx`, Admin HR (`admin_hr` / `super_admin`) mendapat angka badge `pendingTimesheetsCount` dari **seluruh** `TimesheetSubmission` berstatus `PENDING`/`IN_REVIEW` se-organisasi. Namun saat membuka `/timesheet/persetujuan`, halaman memanggil `getTimesheetSubmissionsForReviewer(ctx.employeeId)` yang hanya memfilter `reviewers: { some: { reviewerId: ctx.employeeId } }`. Permission `hris.timesheet.read:all` yang dimiliki `admin_hr` tidak pernah digunakan di query mana pun.
   - **Dampak:** Badge sidebar Admin HR menampilkan angka antrean organisasi (misal `4`), tetapi saat menu *"Timesheet Freelance"* dibuka, tabelnya kosong apabila Admin HR tidak dipilih secara eksplisit sebagai reviewer. Admin HR juga tidak memiliki tampilan monitoring seluruh pengajuan timesheet organisasi selain dari widget blocker di halaman Payroll.
   - **Rekomendasi:** Sediakan mode/query khusus untuk pengguna dengan `hris.timesheet.read:all` (Admin HR / Super Admin) di `/timesheet/persetujuan` (misalnya tab/tampilan *"Monitoring Organisasi"* seluruh `TimesheetSubmission` + tetap menampilkan bagian *"Tugas Review Anda"* jika ikut ditunjuk sebagai reviewer).

2. **TS-02 — Penanganan Multi-Submission per Bulan Tidak Konsisten & Rentan Salah Blokir Payroll**
   - **Lokasi:** [timesheet.actions.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/timesheet.actions.ts#L81-L95), [timesheet.queries.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/timesheet.queries.ts#L468-L505), [payroll.service.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/payroll.service.ts#L109-L116), [payroll.queries.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/payroll.queries.ts#L150-L170)
   - **Masalah:** Tabel `timesheet_submissions` mengizinkan lebih dari satu pengajuan per `(employeeId, periodYear, periodMonth)` (misal pengajuan pertama `REJECTED`, lalu pegawai mengajukan ulang tanpa menghapus pengajuan lama). Namun di `getTimesheetValidationForPayroll`, `findMany` tidak memakai `orderBy` dan langsung dimasukkan ke `submissionMap.set(s.employeeId, s)` yang menimpa entry secara acak. Jika record `APPROVED` tertimpa record `REJECTED`/`PENDING` lama, validasi menganggap pegawai belum ACC. Sebaliknya, `attendance.queries.ts` menjumlahkan seluruh `APPROVED` submissions di bulan tersebut, sedangkan `payroll.service.ts` hanya mengambil satu record via `Map`.
   - **Dampak:** Payroll dapat terblokir secara keliru meskipun pegawai sudah memiliki pengajuan `APPROVED`, atau jika nantinya diizinkan multi-proyek dalam satu bulan, hanya satu pengajuan yang terbaca ke slip gaji.
   - **Rekomendasi:** Tentukan aturan bisnis yang tegas: (a) bila 1 pegawai = 1 timesheet per bulan, jadikan pengajuan ulang meng-update record yang ditolak atau abaikan record `REJECTED` pada validasi payroll dengan `orderBy` yang deterministik; (b) bila 1 pegawai boleh beberapa pengajuan per bulan (per proyek), hapus batasan `existingApproved` di `submitTimesheetAction` dan agregasikan (`sum`) seluruh `APPROVED` submissions saat kalkulasi payroll.

3. **TS-03 — `getEligibleReviewers` Memuat Seluruh Pegawai Aktif (Termasuk Staf Biasa yang Tidak Punya Akses Review)**
   - **Lokasi:** [timesheet.queries.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/timesheet.queries.ts#L346-L400), [app/(app)/timesheet/persetujuan/page.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/app/(app)/timesheet/persetujuan/page.tsx#L46-L54)
   - **Masalah:** `getEligibleReviewers` mengambil seluruh pegawai `ACTIVE` tanpa memfilter role/permission `hris.timesheet.review:team` (`manager`, `admin_hr`, `super_admin`), lalu hanya memberi label visual `isLeadOrManager`. Sementara halaman `/timesheet/persetujuan` me-redirect pengguna tanpa `canReview` kembali ke `/timesheet`.
   - **Dampak:** Jika staf freelance memilih rekan kerja ber-role `staff` sebagai penilai, penilai tersebut tidak akan pernah bisa membuka `/timesheet/persetujuan` untuk memberi ACC, sehingga timesheet tersangkut permanen dan memblokir payroll.
   - **Rekomendasi:** Filter `getEligibleReviewers` di server (serta validasi di `submitTimesheetAction`) agar hanya pegawai yang memiliki permission `hris.timesheet.review:team` (atau role `manager`/`admin_hr`/`super_admin`) yang dapat dipilih sebagai reviewer.

4. **TS-04 — Celah Otorisasi RBAC, Status Modul, & Immutability Guard di Server Actions**
   - **Lokasi:** [timesheet.actions.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/timesheet.actions.ts#L39-L550)
   - **Masalah:**
     - Tidak ada pemanggilan `assertCan(ctx, ...)` (`hris.timesheet.create:own`, `hris.timesheet.review:team`) ataupun pengecekan `isModuleActive(moduleFlags, "timesheet")` di keempat server action.
     - `submitTimesheetAction` tidak memverifikasi di server bahwa pengaju memiliki kontrak aktif `wageType === "HOURLY"`.
     - `submitReviewDecisionAction` tidak menolak perubahan keputusan apabila `submission.status` sudah `APPROVED` atau sudah tertaut ke `PayrollPeriod` berstatus `PUBLISHED`/`LOCKED` (`if (reviewerRecord.status === "APPROVED" || reviewerRecord.status === "REJECTED")`), serta tidak mengunci periode yang sudah `LOCKED`.
   - **Dampak:** Pengguna non-HOURLY atau reviewer setelah periode payroll dikunci secara teknis masih dapat memanggil server action secara langsung untuk mengubah status pengajuan yang sudah final.
   - **Rekomendasi:** Tambahkan pemeriksaan `isModuleActive`, `assertCan`, verifikasi kontrak `HOURLY` saat submit, dan guard status final/locked pada `submitReviewDecisionAction` & `startTimesheetReviewAction`.

---

### Temuan Sedang (P2)

5. **TS-05 — Dead Enum `REVISION_REQUESTED` & Ketidakcocokan Opsi Filter Status di UI Staf**
   - **Lokasi:** [hris.prisma](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/packages/db/prisma/schema/hris.prisma#L206-L223), [timesheet.actions.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/timesheet.actions.ts#L425-L463), [timesheet-table.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-table.tsx#L152-L157)
   - **Masalah:** `submitReviewDecisionAction` hanya menghasilkan `REJECTED` (tidak pernah `REVISION_REQUESTED`). Namun dropdown filter di `TimesheetTable` hanya menyediakan `<option value="REVISION_REQUESTED">Perlu Revisi</option>` tanpa opsi `"REJECTED"`.
   - **Dampak:** Saat staf memfilter status *"Perlu Revisi"*, timesheet yang ditolak oleh atasan (`status === "REJECTED"`) justru hilang dari hasil filter (kecuali data dummy dari `seed-dummy.ts`).
   - **Rekomendasi:** Sinkronkan enum dan UI: gunakan `REVISION_REQUESTED` atau `REJECTED` secara konsisten di action & filter, atau tangani keduanya pada dropdown filter.

6. **TS-06 — Tidak Ada Alur Edit & Ajukan Ulang (*Resubmit*) Setelah Ditolak**
   - **Lokasi:** [timesheet.actions.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/timesheet.actions.ts), [timesheet-table.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-table.tsx)
   - **Masalah:** Tidak ada action atau modal untuk memperbaiki pengajuan berstatus `REJECTED` / `REVISION_REQUESTED`. Staf terpaksa melakukan hard-delete (`cancelTimesheetSubmissionAction`) yang menghapus riwayat catatan penolakan reviewer, atau membuat record baru yang memicu Temuan TS-02.
   - **Rekomendasi:** Tambahkan action `resubmitTimesheetAction` yang mengedit `spreadsheetUrl`, `totalHours`, `title`, `description`, me-reset status submission & reviewer ke `PENDING` (atau hanya reviewer yang menolak), sambil mempertahankan jejak audit.

7. **TS-07 — Potensi Konflik Data antara Rekonsiliasi Manual HR (`updatePayslipTimesheetAction`) dan Kalkulasi Ulang Payroll**
   - **Lokasi:** [payroll.service.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/payroll.service.ts#L175-L190), [payroll.actions.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/actions/payroll.actions.ts#L729-L818), [timesheet-input-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/payroll/timesheet-input-modal.tsx#L63-L68)
   - **Masalah:**
     - Perubahan jam kerja/lampiran file melalui `TimesheetInputModal` hanya mengubah `Payslip`, tidak memperbarui `TimesheetSubmission`. Jika HR menekan *"Hitung Ulang"* (`calculatePeriodPayroll`), `totalHours` dan `timesheetKey` akan ditimpa kembali oleh nilai dari `TimesheetSubmission` yang `APPROVED`, sehingga koreksi/lampiran file manual HR hilang dari `Payslip`.
     - Pada UI (`TimesheetInputModal`, `PayslipDetailModal`, `PayrollDetailView`), terdapat fallback tarif per jam hard-coded `30000` jika `hourlyRate` kosong, sedangkan di `payroll.service.ts` nilainya `0`.
   - **Rekomendasi:** Dokumentasikan/tegaskan apakah koreksi HR harus ikut memperbarui `TimesheetSubmission` (atau memberi penanda override pada `Payslip`), dan ambil fallback tarif dari `EmploymentTypeMaster.defaultHourlyRate` alih-alih hard-code `30000` di komponen UI.

8. **TS-08 — Validasi Blocker Timesheet Tidak Membedakan `PayrollKind` (`REGULAR` vs `THR`)**
   - **Lokasi:** [payroll.service.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/services/payroll.service.ts#L38-L55), [payroll.queries.ts](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/server/queries/payroll.queries.ts#L238)
   - **Masalah:** `getTimesheetValidationForPayroll(period.year, period.month)` dijalankan tanpa memeriksa `period.kind`. Periode payroll bertipe `THR` di bulan yang sama tetap terblokir oleh kewajiban timesheet bulanan reguler dan akan ikut mengaitkan `payrollPeriodId` ke periode `THR`.
   - **Rekomendasi:** Pertimbangkan pengecualian atau aturan khusus apabila `period.kind === "THR"`.

---

### Temuan Ringan / Kualitas Kode (P3)

9. **TS-09 — Duplikasi Kolom Timestamp (`reviewedAt` vs `actionAt`) & Ketiadaan Unit Test Modul Timesheet**
   - `TimesheetReviewer` memiliki kolom `reviewedAt` dan `actionAt`; `startTimesheetReviewAction` hanya mengisi `actionAt`, sedangkan UI hanya membaca `actionAt` sehingga `reviewedAt` tidak terpakai di UI.
   - Belum ada file pengujian (`*.test.ts`) khusus untuk `timesheet.actions.ts` dan `timesheet.queries.ts`; pengujian hanya berupa mock di test service payroll.

10. **TS-10 — Minor UI State & Aksesibilitas pada Modal Timesheet**
    - Di [timesheet-submission-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-submission-modal.tsx#L123-L131), reset form hanya berjalan di dalam `setTimeout` setelah submit sukses; menutup modal secara manual setelah error tidak membersihkan state error/form.
    - Di [timesheet-approval-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/approval/timesheet-approval-modal.tsx#L89-L95), state `notes`, `actionError`, `actionSuccess`, dan `showRejectConfirm` tidak di-reset saat prop `submission.id` berganti tanpa menutup modal terlebih dahulu.
    - Di [timesheet-table.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-table.tsx#L100) dan [timesheet-detail-modal.tsx](file:///Users/imadearisdanuarta/Documents/KERJAAN/system_hris-system_management/hris_system_management/apps/hris/src/components/timesheet/timesheet-detail-modal.tsx#L52), ikon `<Clock className="... animate-spin" />` digunakan sebagai indikator `IN_REVIEW` (ikon jam berputar).
