# Rencana Implementasi: Fitur "Alihkan Semua Bawahan" pada Offboarding HRIS

> **Status:** Selesai Diimplementasikan (Task 1–4 lulus verifikasi penuh `typecheck`, `lint`, `vitest`, dan `next build`; belum di-commit)
> **Mode Eksekusi:** 1 Task = 1 Respons (kerjakan berurutan, verifikasi di akhir tiap task, tanpa `git commit`/`git push` otomatis).

**Tujuan:** Memungkinkan Admin HR mengalihkan seluruh atau sebagian bawahan langsung aktif milik pegawai yang sedang offboarding ke satu atasan pengganti dalam sekali proses atomik—termasuk tanggungan tertunda terkait—langsung dari panel Peringatan Dampak Lintas Modul pada detail kasus offboarding.

**Arsitektur:** Logika pencegahan siklus pelaporan (*reporting cycle*) dan transaksi pengalihan lintas modul (`Employee`, `PerformanceReview`, `TimesheetReviewer`, `OffboardingCase`, `OffboardingEvent`, `AuditLog`, `Notification`) dipusatkan pada layanan baru `apps/hris/src/server/services/offboarding/reassign-subordinates.ts`. Data dialog dimuat *lazy* lewat Server Action saat HR membuka modal sehingga tidak membebani halaman detail offboarding, dan seluruh validasi (izin HR, konflik kepentingan, status aktif, anti-siklus) diulang secara deterministik di dalam transaksi database.

**Tech Stack:** Next.js App Router (Server Actions), TypeScript Strict, Prisma (PostgreSQL multi-schema `core` & `hris`), Zod, Tailwind CSS, Vitest.

---

## Keputusan Desain Final (Berorientasi Kemudahan HR & Keamanan RBAC)

| # | Topik | Keputusan Final | Alasan & Dampak untuk HR |
|---|---|---|---|
| 1 | **Role `manager` pada Atasan Baru** | **Prioritaskan kandidat berizin atasan + Helper panduan + Notifikasi otomatis ke Admin IT** (tanpa mengubah `UserRole` dari HR). | Menjaga batas wewenang RBAC (`admin_hr` tidak boleh mengubah role user eksisting). Di dropdown, kandidat yang sudah punya akses atasan (`manager` / `admin_hr` / `super_admin`) muncul di grup atas (*Siap Menyetujui*). Jika HR memilih pegawai non-manager (kasus promosi pengganti), dialog menampilkan banner panduan jelas, pengalihan struktur tetap berjalan, `TimesheetReviewer` tidak dipaksa ke non-reviewer agar tidak macet, dan sistem otomatis mengirim notifikasi `ACTION_REQUIRED` ke `admin_it` agar mengaktifkan peran Manajer. |
| 2 | **Evaluasi Kinerja (`PerformanceReview`)** | Alihkan otomatis untuk status **`DRAFT` dan `SELF_REVIEW`** pada periode **`OPEN`**; pertahankan **`MANAGER_REVIEW`**. | Selaras dengan `updateEmployee()` di `employee.service.ts`. Nilai yang sudah diisi atasan lama (`MANAGER_REVIEW`) tetap menjaga keakuratan rekam jejak penilai dan tinggal difinalisasi HR di `/kinerja`. Dialog menampilkan catatan info bila ada item `MANAGER_REVIEW` agar HR tidak bingung. |
| 3 | **Status `ON_LEAVE` untuk Calon Atasan Baru** | Calon Atasan Baru dibatasi hanya status **`ACTIVE` dan `PROBATION`** (kecualikan `ON_LEAVE`), sedangkan **daftar bawahan yang dipindahkan** tetap mencakup **`ACTIVE`, `PROBATION`, dan `ON_LEAVE`**. | Mencegah HR memindahkan beban persetujuan ke atasan yang sedang cuti panjang, namun memastikan bawahan yang kebetulan sedang cuti tidak tertinggal tanpa atasan. |

---

## Global Constraints (Berlaku di Semua Task)

1. **Bahasa & Tata Bahasa UI Profesional:** Seluruh teks UI, label, pesan error, dan catatan riwayat menggunakan Bahasa Indonesia kerja yang natural dan baku (tanpa istilah teknis/slang seperti *ACC*, *override*, *blocker*, *snapshot*, *unbound*).
2. **Otorisasi Ganda & Anti-Konflik Kepentingan di Server:** Setiap aksi membaca data dialog maupun mengeksekusi pengalihan wajib memeriksa `hris.offboarding.manage:all` **dan** `hris.employee.write:all`, serta menegakkan `assertNotSelf(caseRow.employeeId, actor.employeeId)`.
3. **Satu Transaksi Atomik:** Seluruh mutasi (`Employee.managerId`, `PerformanceReview.reviewerId`, `TimesheetReviewer`, `OffboardingCase.approverManagerId`, `OffboardingEvent`, `AuditLog`, `Notification`) berjalan dalam satu `prisma.$transaction`.
4. **Deteksi Siklus Dinamis & Rekursif:** Himpunan kandidat terlarang dihitung dinamis berdasarkan bawahan yang sedang dicentang (`selectedSubordinateIds`), sehingga HR dapat melepas centang 1 bawahan senior (mis. B1) untuk mengangkatnya menjadi atasan baru bagi bawahan lainnya (B2–B6), sekaligus menjamin tidak pernah terbentuk siklus 1-level maupun multi-level.
5. **Tanpa Commit Otomatis:** Dilarang menjalankan `git commit` atau `git push` tanpa instruksi eksplisit pengguna.
6. **Verifikasi Wajib per Akhir Task:** Jalankan `pnpm typecheck`, `pnpm lint`, dan `pnpm --filter @pspk/hris test` (plus `pnpm --filter @pspk/hris build` di Task 4).

---

## Review Focus (Skenario Kritis yang Wajib Teruji)

1. **Siklus multi-level (A → B → C):** Memindahkan B di bawah C (cucu dari A) wajib ditolak di UI maupun server di dalam transaksi.
2. **Skenario promosi bawahan (uncheck B1):** A punya bawahan B1 dan B2. HR melepas centang B1, memilih B1 sebagai atasan baru untuk B2 → **harus diizinkan** (graf baru: B2 → B1 → A, bebas siklus).
3. **Duplikasi `TimesheetReviewer` (`@@unique([submissionId, reviewerId])`):** Pengajuan timesheet milik bawahan sudah memiliki 2 penilai sekaligus (Atasan Lama dan Atasan Baru). Mengalihkan ke Atasan Baru tidak boleh memicu error `P2002`; baris milik Atasan Lama dihapus, dan bila penilai tersisa sudah `APPROVED` semua, status pengajuan otomatis naik ke `APPROVED`.
4. **Atasan baru tanpa izin `hris.timesheet.review:team` (role `staff` / `admin_it`):** Pengalihan `Employee.managerId`, `PerformanceReview` (`DRAFT`/`SELF_REVIEW`), dan `OffboardingCase.approverManagerId` tetap berhasil; `TimesheetReviewer` tidak dipindah paksa (dilaporkan di ringkasan hasil) dan notifikasi `ACTION_REQUIRED` dikirim ke `admin_it` aktif.
5. **Race condition / bawahan sudah dipindahkan HR lain:** Jika saat submit salah satu `subordinateIds` tidak lagi memiliki `managerId === oldManagerId` atau sudah tidak aktif, transaksi menolak dengan pesan profesional dan tidak menyisakan perubahan parsial.

---

## Peta Struktur Berkas

| Berkas | Aksi | Tanggung Jawab |
|---|---|---|
| `apps/hris/src/server/schemas/offboarding.schema.ts` | Modify | Tambah `reassignSubordinatesSchema` dan tipe `ReassignSubordinatesInput`. |
| `apps/hris/src/server/services/offboarding/reassign-subordinates.ts` | Create | Helper murni graf anti-siklus (`computeBlockedManagerIds`, `wouldCreateReportingCycle`) + mesin transaksional `reassignSubordinatesInTx()`. |
| `apps/hris/src/server/services/offboarding/reassign-subordinates.test.ts` | Create | Unit test lengkap untuk deteksi siklus, promosi bawahan, transaksi, `TimesheetReviewer` duplikat, non-manager + notif IT, dan race condition. |
| `apps/hris/src/server/queries/offboarding.queries.ts` | Modify | Tambah `getSubordinateReassignmentData(caseId)` untuk menyuplai data bawahan, ringkasan tanggungan, kandidat atasan baru, dan peta hierarki ringkas. |
| `apps/hris/src/server/actions/offboarding.actions.ts` | Modify | Tambah `getSubordinateReassignmentDataAction(caseId)` dan `reassignSubordinatesAction(input)` dengan cek izin ganda, `assertNotSelf`, dan `revalidatePath` lintas modul. |
| `apps/hris/src/server/actions/offboarding.actions.test.ts` | Modify | Tambah unit test otorisasi, konflik kepentingan, sukses, dan error untuk kedua Server Action baru. |
| `apps/hris/src/components/offboarding/offboarding-labels.ts` | Modify | Tambah label `REASSIGN_SUBORDINATES` pada `eventActionLabel()`. |
| `apps/hris/src/components/offboarding/reassign-subordinates-dialog.tsx` | Create | Modal 2 langkah (Pilih Bawahan + Combobox Searchable Atasan Baru ber-grup + Helper Kontekstual → Langkah Konfirmasi Rinci). |
| `apps/hris/src/components/offboarding/readiness-panel.tsx` | Modify | Tambah prop `onReassignSubordinates` dan tombol **"Alihkan semua bawahan"** pada peringatan `key === "direct_reports"`. |
| `apps/hris/src/components/offboarding/hr-case-detail.tsx` | Modify | Integrasikan state buka/tutup `ReassignSubordinatesDialog`, toast feedback sukses/peringatan, dan `router.refresh()`. |
| `apps/hris/src/server/services/offboarding/impact.ts` & `impact.test.ts` | Modify | Selaraskan hitungan `timesheet_reviewer` agar mencakup status `PENDING` & `IN_REVIEW` pada pengajuan aktif (`PENDING`/`IN_REVIEW`) sehingga konsisten saat angka peringatan diperbarui pasca-pengalihan. |

---

## Rincian Task Pengerjaan (1 Task = 1 Respons)

### Task 1: Skema Validasi & Mesin Transaksi Anti-Siklus

**Files:**
- Modify: `apps/hris/src/server/schemas/offboarding.schema.ts`
- Create: `apps/hris/src/server/services/offboarding/reassign-subordinates.ts`
- Create: `apps/hris/src/server/services/offboarding/reassign-subordinates.test.ts`

**Interfaces:**
- Produces (`offboarding.schema.ts`):
  - `reassignSubordinatesSchema`: `{ caseId: string, subordinateIds: string[] (min 1, deduplikasi), newManagerId: string }`
  - `type ReassignSubordinatesInput`
- Produces (`reassign-subordinates.ts`):
  - `export interface HierarchyEdge { id: string; managerId: string | null }`
  - `export function computeBlockedManagerIds(params: { oldManagerId: string; selectedSubordinateIds: readonly string[]; hierarchy: readonly HierarchyEdge[] }): Set<string>`
  - `export function wouldCreateReportingCycle(params: { newManagerId: string; oldManagerId: string; selectedSubordinateIds: readonly string[]; hierarchy: readonly HierarchyEdge[] }): boolean`
  - `export interface ReassignSubordinatesTxParams { caseId: string; subordinateIds: string[]; newManagerId: string; actor: { userId: string; userEmail: string; userName: string; ip?: string | null; userAgent?: string | null } }`
  - `export interface ReassignSubordinatesTxResult { oldManagerName: string; newManagerName: string; reassignedCount: number; reassignedNames: string[]; performanceReviewsMoved: number; performanceReviewsKeptManagerReview: number; timesheetReviewsMoved: number; timesheetReviewsDeduplicated: number; timesheetReviewsSkippedNoPermission: number; offboardingCasesMoved: number; newManagerNeedsManagerRole: boolean; itNotifiedForRoleActivation: boolean }`
  - `export async function reassignSubordinatesInTx(tx: Prisma.TransactionClient, params: ReassignSubordinatesTxParams): Promise<ReassignSubordinatesTxResult>`

**Langkah:**
- [ ] **Step 1: Tulis failing unit test** di `apps/hris/src/server/services/offboarding/reassign-subordinates.test.ts` mencakup:
  - `computeBlockedManagerIds` memblokir `oldManagerId`, setiap anggota `selectedSubordinateIds`, dan seluruh keturunan 2–3 level di bawah mereka; tetapi **tidak** memblokir bawahan A yang tidak dicentang (skenario promosi B1 untuk B2–B6).
  - `wouldCreateReportingCycle` mengembalikan `true` untuk siklus langsung, siklus cucu/cicit, `newManagerId === oldManagerId`, serta tahan terhadap data eksisting yang korup (tidak infinite loop).
  - `reassignSubordinatesInTx` sukses mengalihkan `Employee.managerId`, `PerformanceReview.reviewerId` (`DRAFT`/`SELF_REVIEW` periode `OPEN`), `TimesheetReviewer` (`PENDING`/`IN_REVIEW` pada submission `PENDING`/`IN_REVIEW`), `OffboardingCase.approverManagerId` (status aktif, bukan milik `newManagerId`), mencatat `OffboardingEvent` (`REASSIGN_SUBORDINATES`), `AuditLog`, 1 notifikasi per bawahan, dan 1 notifikasi ringkasan ke atasan baru.
  - Kasus `TimesheetReviewer` duplikat: bila `newManagerId` sudah terdaftar sebagai penilai di `submissionId` yang sama, baris `oldManagerId` dihapus tanpa crash; bila seluruh penilai tersisa sudah `APPROVED`, status submission naik ke `APPROVED` dengan `approvedAt`.
  - Kasus atasan baru non-manager (`staff`): `Employee.managerId` & `PerformanceReview` & `OffboardingCase` tetap pindah, `TimesheetReviewer` tidak dipindah (`timesheetReviewsSkippedNoPermission > 0`), `newManagerNeedsManagerRole: true`, dan notifikasi `ACTION_REQUIRED` dikirim ke semua `admin_it` aktif.
  - Kasus penolakan validasi: kasus tidak ditemukan/sudah ditutup, atasan baru sedang offboarding aktif atau berstatus `ON_LEAVE`/`RESIGNED`, salah satu `subordinateIds` bukan bawahan aktif `oldManagerId` lagi (race condition), atau membentuk siklus.
- [ ] **Step 2: Jalankan test untuk memastikan gagal**
  - Run: `pnpm --filter @pspk/hris exec vitest run src/server/services/offboarding/reassign-subordinates.test.ts`
- [ ] **Step 3: Implementasikan `reassignSubordinatesSchema`** di `apps/hris/src/server/schemas/offboarding.schema.ts` dan ekspor tipenya.
- [ ] **Step 4: Implementasikan `reassign-subordinates.ts`**
  - Implementasikan `computeBlockedManagerIds` (membangun adjacency `managerId -> children[]` lalu BFS/DFS dari `selectedSubordinateIds`, plus memasukkan `oldManagerId`) dan `wouldCreateReportingCycle` (jalan ke atas dari `newManagerId` via `parentMap` dengan `visited` guard).
  - Di dalam `reassignSubordinatesInTx`:
    1. Muat kasus offboarding (`id`, `employeeId`, `status`, `employee.fullName`); tolak jika tidak ada atau berstatus `COMPLETED`/`CANCELLED`/`REJECTED`.
    2. Muat kandidat `newManager` beserta `user.isActive`, `user.roles` (`role.key` & `role.permissions`), dan cek apakah punya kasus offboarding aktif (`ACTIVE_OFFBOARDING_STATUSES`). Tolak jika tidak ditemukan, `deletedAt != null`, status bukan `ACTIVE`/`PROBATION`, atau sedang offboarding aktif.
    3. Muat seluruh bawahan terpilih (`id in uniqueSubordinateIds`, `managerId: oldManagerId`, `deletedAt: null`, `status in ["ACTIVE", "PROBATION", "ON_LEAVE"]`). Jika jumlahnya berbeda dari `uniqueSubordinateIds.length`, lempar error race-condition profesional.
    4. Muat seluruh relasi `{ id, managerId }` pegawai aktif (`deletedAt: null`, `status in ["ACTIVE", "PROBATION", "ON_LEAVE"]`) dan verifikasi `wouldCreateReportingCycle` → tolak jika `true`.
    5. Cek hak akses `newManager`:
       - `hasManagerRole`: punya user aktif DAN salah satu role `["manager", "admin_hr", "super_admin"]` (atau permission `hris.leave.approve:team` / `hris.leave.approve:all`).
       - `canReviewTimesheet`: punya user aktif DAN (`super_admin` atau permission `hris.timesheet.review:team`).
    6. Jalankan update atomik:
       - `tx.employee.updateMany` untuk `managerId = newManagerId`.
       - `tx.performanceReview.updateMany` untuk `employeeId in uniqueSubordinateIds`, `reviewerId: oldManagerId`, `status in ["DRAFT", "SELF_REVIEW"]`, `period: { status: "OPEN" }` → `reviewerId: newManagerId`. Hitung juga jumlah `MANAGER_REVIEW` pada periode `OPEN` yang dipertahankan.
       - `tx.timesheetReviewer`: cari baris milik `reviewerId: oldManagerId`, `status in ["PENDING", "IN_REVIEW"]`, `submission: { employeeId: { in: uniqueSubordinateIds }, status: { in: ["PENDING", "IN_REVIEW"] } }`. Jika `!canReviewTimesheet`, catat ke `timesheetReviewsSkippedNoPermission` tanpa mengubah barisnya. Jika `canReviewTimesheet`: untuk tiap baris, cek apakah `(submissionId, newManagerId)` sudah ada; bila ya hapus baris `oldManagerId` lalu hitung ulang status submission bila seluruh penilai tersisa `APPROVED`; bila tidak, update `reviewerId: newManagerId` dan reset `status: "PENDING", actionAt: null` bila sebelumnya `IN_REVIEW`.
       - `tx.offboardingCase.updateMany` untuk `employeeId in uniqueSubordinateIds`, `approverManagerId: oldManagerId`, `status in ACTIVE_OFFBOARDING_STATUSES` → `approverManagerId: newManagerId`, serta catat `OffboardingEvent` pada tiap kasus bawahan yang terdampak.
    7. Catat `OffboardingEvent` (`action: "REASSIGN_SUBORDINATES"`) pada kasus `caseId` dan `writeAudit` (`entityType: "OffboardingCase"`, `action: "REASSIGN_SUBORDINATES"`, `before`/`after` lengkap tanpa data sensitif).
    8. Buat notifikasi in-app:
       - Per bawahan yang punya `userId` aktif (judul `"Pembaruan Atasan Langsung"`, link `"/profil"`).
       - 1 notifikasi ringkasan untuk `newManager.userId` jika aktif (link `"/karyawan"`).
       - Jika `newManager.userId && newManager.user?.isActive && !hasManagerRole`: kirim notifikasi `ACTION_REQUIRED` ke semua `admin_it` aktif untuk mengaktifkan peran Manajer pada akun `newManager` (link `"/pengguna"` atau `"/karyawan/{newManagerId}"`).
- [ ] **Step 5: Verifikasi Task 1**
  - Run: `pnpm --filter @pspk/hris exec vitest run src/server/services/offboarding/reassign-subordinates.test.ts && pnpm typecheck && pnpm lint`

---

### Task 2: Query Data Dialog, Server Actions, & Label Riwayat

**Files:**
- Modify: `apps/hris/src/server/queries/offboarding.queries.ts`
- Modify: `apps/hris/src/server/actions/offboarding.actions.ts`
- Modify: `apps/hris/src/server/actions/offboarding.actions.test.ts`
- Modify: `apps/hris/src/components/offboarding/offboarding-labels.ts`

**Interfaces:**
- Consumes: `reassignSubordinatesSchema`, `reassignSubordinatesInTx`, `HierarchyEdge` (Task 1)
- Produces (`offboarding.queries.ts`):
  - `export interface ReassignSubordinateItem { id: string; employeeNo: string; fullName: string; departmentName: string | null; positionTitle: string | null; status: string; pendingLeavesCount: number; openPerformanceReviewsCount: number; keptManagerReviewsCount: number; pendingTimesheetsCount: number; hasActiveOffboarding: boolean }`
  - `export interface ReassignManagerCandidate { id: string; employeeNo: string; fullName: string; departmentName: string | null; positionTitle: string | null; status: string; hasActiveAccount: boolean; hasManagerAccess: boolean; canReviewTimesheet: boolean; roleLabels: string[] }`
  - `export interface SubordinateReassignmentData { caseId: string; oldManager: { id: string; fullName: string; employeeNo: string }; subordinates: ReassignSubordinateItem[]; candidates: ReassignManagerCandidate[]; hierarchy: HierarchyEdge[] }`
  - `export async function getSubordinateReassignmentData(caseId: string): Promise<SubordinateReassignmentData>`
- Produces (`offboarding.actions.ts`):
  - `export async function getSubordinateReassignmentDataAction(caseId: string)` → `{ success: true, data: SubordinateReassignmentData } | { success: false, message: string }`
  - `export async function reassignSubordinatesAction(input: ReassignSubordinatesInput)` → `{ success: true, message: string, data: ReassignSubordinatesTxResult } | { success: false, message: string }`

**Langkah:**
- [ ] **Step 1: Tulis failing unit test** di `apps/hris/src/server/actions/offboarding.actions.test.ts` untuk `getSubordinateReassignmentDataAction` dan `reassignSubordinatesAction`:
  - Menolak pengguna tanpa izin `hris.offboarding.manage:all` atau tanpa `hris.employee.write:all`.
  - Menolak jika HR mencoba memproses kasus miliknya sendiri (`assertNotSelf`).
  - Memvalidasi payload kosong (`subordinateIds: []`) dan mengembalikan `{ success: false, message }`.
  - Saat berhasil: menjalankan `reassignSubordinatesInTx` di dalam `prisma.$transaction`, memanggil `revalidatePath` untuk `/offboarding/${caseId}`, `/karyawan`, `/cuti/persetujuan`, `/timesheet/persetujuan`, `/kinerja`, `/persetujuan-offboarding`, `/dashboard`, dan mengembalikan ringkasan data.
- [ ] **Step 2: Jalankan test untuk memastikan gagal**
  - Run: `pnpm --filter @pspk/hris exec vitest run src/server/actions/offboarding.actions.test.ts`
- [ ] **Step 3: Implementasikan `getSubordinateReassignmentData`** di `apps/hris/src/server/queries/offboarding.queries.ts`:
  - Muat kasus offboarding + data atasan lama (`oldManager`).
  - Dalam `Promise.all` (hindari N+1):
    - Ambil seluruh bawahan aktif (`managerId: oldManagerId`, `deletedAt: null`, `status in ["ACTIVE", "PROBATION", "ON_LEAVE"]`).
    - Ambil seluruh pegawai ber-kasus offboarding aktif (`ACTIVE_OFFBOARDING_STATUSES`) sebagai `activeOffboardingEmpIds`.
    - Ambil seluruh calon atasan baru (`id !== oldManagerId`, `deletedAt: null`, `status in ["ACTIVE", "PROBATION"]`, `id notIn activeOffboardingEmpIds`) beserta `user.isActive` & `user.roles` (`role.key`, `role.name`, `role.permissions`), lalu urutkan: `hasManagerAccess` true lebih dulu, lalu abjad Indonesia (`localeCompare("id")`).
    - Ambil seluruh `{ id, managerId }` pegawai aktif (`deletedAt: null`, `status in ["ACTIVE", "PROBATION", "ON_LEAVE"]`) sebagai `hierarchy`.
    - Hitung per-bawahan secara teragregasi (`groupBy` / `findMany` sekali per tabel): `leaveRequest` (`PENDING`), `performanceReview` (`DRAFT`/`SELF_REVIEW` dan `MANAGER_REVIEW` pada periode `OPEN`), `timesheetReviewer` (`reviewerId: oldManagerId`, `status in ["PENDING", "IN_REVIEW"]`, `submission.status in ["PENDING", "IN_REVIEW"]`).
- [ ] **Step 4: Implementasikan `getSubordinateReassignmentDataAction` & `reassignSubordinatesAction`** di `apps/hris/src/server/actions/offboarding.actions.ts` dan tambahkan `case "REASSIGN_SUBORDINATES": return "Bawahan langsung dialihkan ke atasan baru";` di `offboarding-labels.ts`.
- [ ] **Step 5: Verifikasi Task 2**
  - Run: `pnpm --filter @pspk/hris exec vitest run src/server/actions/offboarding.actions.test.ts src/components/offboarding/offboarding-labels.test.ts && pnpm typecheck && pnpm lint`

---

### Task 3: Komponen Dialog "Alihkan Semua Bawahan" (UI/UX 2 Langkah + Combobox Searchable)

**Files:**
- Create: `apps/hris/src/components/offboarding/reassign-subordinates-dialog.tsx`

**Interfaces:**
- Consumes: `getSubordinateReassignmentDataAction`, `reassignSubordinatesAction` (Task 2), `computeBlockedManagerIds` (Task 1), `SubordinateReassignmentData` (Task 2)
- Produces (`reassign-subordinates-dialog.tsx`):
  - `export interface ReassignSubordinatesDialogProps { open: boolean; caseId: string; oldManagerName: string; onClose: () => void; onSuccess: (message: string) => void }`
  - `export function ReassignSubordinatesDialog(props: ReassignSubordinatesDialogProps)`

**Langkah:**
- [ ] **Step 1: Buat `reassign-subordinates-dialog.tsx`** dengan standar kualitas & UX HR berikut:
  - **Lifecycle & State Lengkap:**
    - Saat `open` berubah menjadi `true`, panggil `getSubordinateReassignmentDataAction(caseId)` (dengan *cancellation flag* agar tidak update state bila modal ditutup).
    - Tangani seluruh state: **loading** (skeleton/spinner rapi), **error** (pesan jelas + tombol *Coba lagi*), **empty** (bila ternyata bawahan sudah 0, beri tombol tutup + refresh), **form**, **konfirmasi**, **submitting** (tombol disabled anti double-submit).
    - Tutup dengan tombol `Escape` (kecuali saat sedang submit) atau klik backdrop.
  - **Langkah 1 — Pilih Bawahan & Atasan Baru:**
    - **Daftar Bawahan (semua tercentang secara default):**
      - Header dengan penghitung (`6 dari 6 pegawai dipilih`) serta tombol cepat *"Pilih semua"* / *"Kosongkan"*.
      - Setiap baris menampilkan checkbox (target sentuh ≥ 44px), nama lengkap, NIP, jabatan/divisi, status jika `ON_LEAVE`/`PROBATION`, dan chip ringkas tanggungan tertunda (cuti/kinerja/timesheet/offboarding) bila > 0.
      - **Helper tips ringkas** untuk HR: *"Ingin mengangkat salah satu bawahan di atas sebagai atasan pengganti? Lepas centang pada namanya agar muncul di pilihan Atasan Baru."*
    - **Combobox Atasan Baru (Searchable Dropdown):**
      - Input pencarian (nama, NIP, divisi, atau jabatan) yang memfilter daftar secara *real-time*.
      - Filter dinamis memakai `computeBlockedManagerIds({ oldManagerId, selectedSubordinateIds, hierarchy })` sehingga kandidat yang menyebabkan rantai berputar otomatis tersembunyi (dan jika `selectedManagerId` sebelumnya ikut terblokir karena perubahan centang, otomatis di-reset dengan pemberitahuan singkat).
      - Daftar terbagi 2 grup yang jelas: **"Siap Menyetujui (Sudah Punya Akses Atasan)"** dan **"Perlu Aktivasi Akses Atasan"** dengan badge visual kontras yang mudah dibaca.
      - Jika kandidat terpilih belum punya akses atasan (`!hasManagerAccess`), tampilkan **banner peringatan informatif** berwarna amber yang menjelaskan bahwa struktur tetap bisa dialihkan dan sistem otomatis mengirim permintaan aktivasi peran Manajer ke Admin IT (serta info bila ada timesheet tertunda yang belum bisa dialihkan sebelum izin aktif).
  - **Langkah 2 — Layar Konfirmasi:**
    - Kalimat utama tegas sesuai spesifikasi: **`"{N} pegawai akan dialihkan dari {A} ke {B}"`**.
    - Daftar ringkas nama pegawai terpilih (kolaps/scrollable bila banyak).
    - Kotak **Ringkasan Dampak Otomatis** yang dihitung dari bawahan terpilih:
      - Cuti menunggu (otomatis ikut pindah ke atasan baru)
      - Evaluasi kinerja terbuka (`DRAFT`/`SELF_REVIEW` ikut dialihkan; jika ada `MANAGER_REVIEW`, tampilkan catatan bahwa nilai atasan lama tetap dipertahankan)
      - Peninjauan timesheet tertunda (ikut dialihkan jika atasan baru berizin, atau ditandai menunggu aktivasi peran)
      - Kasus offboarding aktif milik bawahan (ikut dialihkan bila ada)
      - Catatan otomatis ke Admin IT bila atasan baru belum memiliki peran Manajer.
    - Tombol **"Kembali"** dan **"Ya, Alihkan Sekarang"** (brand navy `#102E50`, spinner saat proses).
  - **Aksesibilitas & Responsif:**
    - `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, label form eksplisit, navigasi keyboard pada listbox/combobox, responsif dari 360px (mobile) hingga desktop tanpa overflow horizontal.
- [ ] **Step 2: Verifikasi Task 3**
  - Run: `pnpm typecheck && pnpm lint`

---

### Task 4: Integrasi ke Panel Peringatan Offboarding, Sinkronisasi `impact.ts`, & Verifikasi Penuh

**Files:**
- Modify: `apps/hris/src/components/offboarding/readiness-panel.tsx`
- Modify: `apps/hris/src/components/offboarding/hr-case-detail.tsx`
- Modify: `apps/hris/src/server/services/offboarding/impact.ts`
- Modify: `apps/hris/src/server/services/offboarding/impact.test.ts`

**Interfaces:**
- Consumes: `ReassignSubordinatesDialog` (Task 3)
- Produces (`readiness-panel.tsx`):
  - Tambah prop opsional `onReassignSubordinates?: () => void` pada `ReadinessPanelProps` (tetap backward-compatible bagi pemanggil lain).

**Langkah:**
- [ ] **Step 1: Tulis/perbarui failing test di `impact.test.ts`**
  - Pastikan kueri `timesheetReviewer.count` di `impact.ts` menghitung `status: { in: ["PENDING", "IN_REVIEW"] }` pada `submission: { status: { in: ["PENDING", "IN_REVIEW"] } }` agar sinkron dengan pengalihan timesheet.
- [ ] **Step 2: Perbarui `impact.ts`** sesuai langkah 1 (tanpa mengubah kunci atau format `ReadinessItem`).
- [ ] **Step 3: Perbarui `readiness-panel.tsx`**
  - Pada item peringatan dengan `w.key === "direct_reports"`, jika `onReassignSubordinates` diberikan, tampilkan tombol utama **"Alihkan semua bawahan"** (min-height 40–44px, gaya tombol aksi jelas dengan ikon `Users`/`ArrowRightLeft`) berdampingan rapi dengan tautan *"Tinjau"* (responsif menumpuk rapi di layar sempit).
- [ ] **Step 4: Integrasikan ke `hr-case-detail.tsx`**
  - Tambahkan state `reassignOpen` (`boolean`).
  - Teruskan `onReassignSubordinates={() => setReassignOpen(true)}` ke `<ReadinessPanel />`.
  - Render `<ReassignSubordinatesDialog open={reassignOpen} caseId={caseData.id} oldManagerName={caseData.employee.fullName} onClose={() => setReassignOpen(false)} onSuccess={(msg) => { showToast("success", msg); dispatchNotificationRefresh(); router.refresh(); }} />`.
- [ ] **Step 5: Verifikasi Menyeluruh & Audit Akhir**
  - Periksa seluruh diff (`git diff --stat`), pastikan tidak ada import mati, log debug, atau efek samping pada fitur lain.
  - Jalankan seluruh pemeriksaan wajib:
    - `pnpm typecheck`
    - `pnpm lint`
    - `pnpm --filter @pspk/hris test`
    - `pnpm --filter @pspk/hris build`
  - Catat keputusan desain pada `docs/DECISIONS.md` bila relevan (dan jangan lakukan `git commit` otomatis).
