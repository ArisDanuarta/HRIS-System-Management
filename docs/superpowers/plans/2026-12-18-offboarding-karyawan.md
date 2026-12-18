# Rencana Implementasi Fitur Offboarding Karyawan

> **Status:** Rencana siap dieksekusi. Belum ada kode diubah.
> **Untuk agent:** gunakan `superpowers:executing-plans` (atau `subagent-driven-development`). Langkah memakai kotak centang `- [ ]`.
> **Alur kerja:** **1 task = 1 respons.** Setiap akhir task wajib menjalankan **Gerbang Quality Guard** (di bawah) dan menulis laporan akhir sesuai `quality-guard.md` bagian 5. Berhenti dan tunggu persetujuan pengguna sebelum task berikutnya.
> **Dilarang** menjalankan `git commit` atau `git push` tanpa instruksi eksplisit pengguna.

**Tujuan:** Menyediakan alur offboarding karyawan lengkap (pengajuan, persetujuan, serah terima, fasilitas, exit interview, pengesahan, penonaktifan otomatis) di HRIS dan pengembalian aset oleh HR di System Management.

**Arsitektur:** Satu sumber data `OffboardingCase` (skema `hris`). Hak akses lewat relasi data per kasus ditambah 3 permission baru, tanpa role baru. Satu mesin penonaktifan bersama `applyEmployeeExit` dipakai jalur offboarding dan jalur Nonaktifkan lama. Logika check-in aset dipindah ke fungsi bersama di `@pspk/db`. Cron harian menyelesaikan kasus dan mengirim pengingat kontrak.

**Tech Stack:** Next.js (App Router, Server Actions), Prisma multi-schema, Better Auth, Zod, `@pspk/rbac`, `@pspk/storage`, `pdfkit`, Vitest.

**Spec:** [docs/rancangan-offboarding-pspk-hris.md](../../rancangan-offboarding-pspk-hris.md) (v1.3). Executor wajib membaca spec dan rencana ini.

**Skill yang dipakai:** `writing-plans` (format), `executing-plans` (eksekusi), `test-driven-development` (tiap task logika), `systematic-debugging` (jika tes gagal), `verification-before-completion` (sebelum menyatakan selesai), `ui-ux-pro-max` dan `design-taste-frontend` (task UI), `bahasa-skills` (semua teks UI, pesan error, notifikasi), `ui-styling` (komponen), `firebase`/Stitch tidak dipakai.

---

## Global Constraints

1. Teks UI, pesan error, notifikasi, dan commit message memakai Bahasa Indonesia baku profesional. Hindari istilah slang: "ACC", "unbound", "snapshot", "blocker", "legacy", "override". Pakai "Disetujui", "Kendala", "Arsip Lama", "Penyesuaian HR", "Tinjau". Kode, nama variabel, tabel, dan kolom memakai Bahasa Inggris.
2. Tanpa Vercel dan Supabase. Tidak ada dependensi baru. Watermark file, `pdf-lib`, dan `sharp` **tidak** dipasang.
3. Perubahan skema hanya lewat Prisma migration aditif. **Sebelum** menjalankan migrasi, periksa `DATABASE_URL` di `.env` mengarah ke database lokal, bukan produksi. Migration yang sudah dibuat tidak diedit.
4. Perintah destruktif (`migrate reset`, `DROP`, `TRUNCATE`, `docker compose down -v`) butuh konfirmasi manusia.
5. Otorisasi selalu di server. Sebelum menulis kode Next.js, baca panduan di `node_modules/next/dist/docs/` (lihat `apps/hris/AGENTS.md`).
6. Data sensitif (password, NIK, gaji) tidak masuk log dan tidak masuk URL. `passwordEnc` tidak boleh ikut di query offboarding.
7. Tugas UI tidak boleh mengubah backend. Jika UI butuh perubahan backend, berhenti dan laporkan.
8. Notifikasi tidak memuat alasan resign atau jawaban wawancara.
9. Zona waktu proses tanggal: `Asia/Jakarta` **[ASUMSI]**, lewat helper tanggal yang sudah ada di `@pspk/db` (`getTodayDateStringInTimeZone`).
10. Aksi server mengikuti pola `leave.actions.ts`: `getAuthenticatedUser()`, `assertCan` atau `can`, validasi Zod, balikan `{ success, message, data? }`, notifikasi dibungkus try/catch, lalu `revalidatePath`.

## Gerbang Quality Guard (wajib di akhir setiap task)

Baca ulang `/Users/imadearisdanuarta/.gemini/config/rules/quality-guard.md` dan file yang diubah dari disk (jangan mengandalkan ingatan). Lalu:

- [ ] **Impact map:** cari ulang di seluruh repo semua pemanggil, import, dan turunan dari simbol yang diubah. Catat hasilnya.
- [ ] **Baca ulang diff:** tidak ada import mati, log debug, TODO tertinggal, `any`, `@ts-ignore`, catch kosong.
- [ ] `pnpm typecheck` lulus.
- [ ] `pnpm lint` lulus.
- [ ] `pnpm --filter <paket terdampak> test` lulus. Ditambah suite terkait yang disebut di task.
- [ ] Alur terdampak diuji: normal, input kosong atau salah, data null, tanpa izin.
- [ ] Task UI: cek 360px, 768px, 1366px; state loading, kosong, error, sukses, disabled; cegah klik ganda; fokus dan label form.
- [ ] Task terakhir saja: `pnpm build` dan `pnpm test` seluruh monorepo.
- [ ] Jika error: cari akar masalah (`systematic-debugging`), perbaiki, ulang. Setelah dua percobaan gagal, berhenti dan jelaskan.
- [ ] **Laporan akhir** format: Perubahan, File diubah, Dampak yang dicek, Verifikasi (perintah dan hasil), Kualitas, Risiko dan belum diverifikasi, Saran di luar lingkup.

## Review Focus

Kondisi yang tidak disebut eksplisit di spec tetapi mungkin terjadi, beserta task pemilik tes:

1. Dua orang memproses kasus yang sama bersamaan → hanya satu berhasil (Task 4, 5).
2. Karyawan tanpa atasan atau atasan tanpa akun → langsung `PENDING_HR` dengan penanda (Task 5).
3. HR yang resign mencoba menyetujui atau mengesahkan kasus sendiri → ditolak (Task 4, 6).
4. Cron berjalan dua kali pada hari yang sama → tidak ada efek ganda (Task 9).
5. Aset sudah dikembalikan lewat sysmgmt sebelum dikonfirmasi di checklist → item tidak mengembalikan dua kali (Task 7).
6. Karyawan menolak mengisi, menghilang, atau tidak punya serah terima → akses tetap dicabut setelah tanggal terakhir, dan HR bisa melewati syarat dengan alasan (Task 4, 7, 9).
7. Admin IT mengonfirmasi item milik HR atau kasus lain → ditolak (Task 7).

---

## Peta Struktur Berkas

| Berkas | Aksi | Tanggung jawab |
|---|---|---|
| `docs/audit-offboarding.md` | Create | Hasil audit Task 0 |
| `packages/rbac/src/permissions.ts`, `roles.ts`, `can.test.ts` | Modify | 3 permission baru dan pemetaan role |
| `packages/db/prisma/schema/hris.prisma` | Modify | Model dan enum offboarding, relasi di `Employee` |
| `packages/db/prisma/migrations/<ts>_add_offboarding/migration.sql` | Create | Migrasi aditif + indeks unik parsial |
| `packages/db/src/assets.ts` | Create | `returnAssetAssignment` bersama |
| `apps/sysmgmt/src/server/actions/asset.actions.ts` | Modify | `checkinAssetAction` memakai fungsi bersama |
| `apps/hris/src/server/services/employee.service.ts` | Modify | `applyEmployeeExit`, penjaga `updateEmployee` dan `deleteEmployee` |
| `apps/hris/src/server/services/offboarding/*.ts` | Create | `transitions.ts`, `access.ts`, `notice-rule.ts`, `readiness.ts`, `impact.ts`, `checklist.ts`, `exit.service.ts`, `notify.ts` |
| `apps/hris/src/server/schemas/offboarding.schema.ts` | Create | Skema Zod |
| `apps/hris/src/server/queries/offboarding.queries.ts` | Create | Query terpisah per peran |
| `apps/hris/src/server/actions/offboarding.actions.ts` | Create | Server action |
| `apps/hris/src/app/api/cron/offboarding-daily/route.ts` | Create | Cron penyelesaian dan pengingat kontrak |
| `apps/hris/src/app/api/documents/[...path]/route.ts` | Modify | Akses `offboarding/*` |
| `apps/hris/src/lib/pdf/offboarding-pdf.ts` | Create | PDF Exit Clearance dan Exit Interview |
| `apps/hris/src/app/(app)/resign-saya/**`, `persetujuan-offboarding/**`, `offboarding/**` | Create | Halaman |
| `apps/hris/src/components/offboarding/**` | Create | Komponen UI dan helper |
| `apps/hris/src/components/shell/app-sidebar.tsx`, `mobile-bottom-nav.tsx` | Modify | Menu |
| `apps/hris/src/components/karyawan/**`, `queries/org-chart.queries.ts`, dll | Modify | Penjaga, label, filter aktif (Task 13) |
| `docs/PROGRESS.md`, `DECISIONS.md`, `OPEN_QUESTIONS.md` | Modify | Catatan |

---

### Task 0: Audit dan pencatatan keputusan (tanpa ubah kode)

**Files:**
- Create: `docs/audit-offboarding.md`
- Modify: `docs/DECISIONS.md`, `docs/OPEN_QUESTIONS.md`

**Interfaces:** Produces: daftar lengkap lokasi pemakaian `Employee.status`, daftar halaman yang perlu filter karyawan aktif, dan versi Prisma/Next terpasang.

- [ ] **Step 1:** Jalankan `grep -rn "status" apps/hris/src/server/queries apps/hris/src/server/services | grep -i "employee"` dan telusuri semua query yang memfilter `Employee.status` atau `deletedAt`. Daftar di `audit-offboarding.md`: file, baris, perilaku sekarang untuk `RESIGNED`/`TERMINATED`.
- [ ] **Step 2:** Audit dropdown atau pencarian karyawan di cuti, timesheet, kinerja, kalender, broadcast, rekrutmen: apakah mantan karyawan masih muncul. Catat tanpa mengubah.
- [ ] **Step 3:** Catat versi `next`, `prisma`, `better-auth` dari `package.json` dan temukan panduan relevan di `node_modules/next/dist/docs/` (server actions, route handlers, `forbidden`).
- [ ] **Step 4:** Baca `packages/db/src/audit.ts` (`writeAudit`), `packages/storage/src`, `packages/auth/src/session.ts`, dan `checkinAssetAction` (`asset.actions.ts` 491-589). Catat signature persisnya di dokumen audit.
- [ ] **Step 5:** Tambahkan keputusan v1.2 ke `docs/DECISIONS.md` dan pertanyaan terbuka bagian 15 spec ke `docs/OPEN_QUESTIONS.md`. Gerbang Quality Guard (hanya dokumen: periksa tidak ada file kode berubah dengan `git status`).

---

### Task 1: Permission dan role (RBAC)

**Files:**
- Modify: `packages/rbac/src/permissions.ts`, `packages/rbac/src/roles.ts`
- Test: `packages/rbac/src/can.test.ts`

**Interfaces:** Produces: permission key `hris.offboarding.request:own`, `hris.offboarding.manage:all`, `sysmgmt.asset.return:all`, `hris.offboarding.clearance_it:all`.

- [ ] **Step 1: Tes gagal.** Di `can.test.ts` tambah tes: `staff`, `manager`, `admin_it` memiliki `request:own` tetapi tidak `manage:all`; `admin_hr` memiliki ketiganya; `admin_it` tidak memiliki `sysmgmt.asset.return:all`; `super_admin` memiliki semuanya; hanya `admin_it` dan `super_admin` memiliki `hris.offboarding.clearance_it:all` (`admin_hr` tidak).
- [ ] **Step 2:** Jalankan `pnpm --filter @pspk/rbac test`, harapkan gagal.
- [ ] **Step 3:** Tambahkan tiga entri `PERMISSIONS` (modul, deskripsi Bahasa Indonesia) dan petakan ke `SYSTEM_ROLES` sesuai spec bagian 3. `super_admin` otomatis lewat `PERMISSIONS.map`.
- [ ] **Step 4:** Periksa seed (`packages/db/prisma/seed.ts`) dan `sync-prod.ts` apakah role dan permission disinkronkan dari `SYSTEM_ROLES`. Jika ya, tidak perlu ubah. Jika tidak, tambahkan sinkronisasi. Catat hasil.
- [ ] **Step 5:** Tes lulus, lalu Gerbang Quality Guard. Periksa juga halaman manajemen role di sysmgmt menampilkan permission baru tanpa error.

---

### Task 2: Skema database dan migrasi

**Files:**
- Modify: `packages/db/prisma/schema/hris.prisma`
- Create: `packages/db/prisma/migrations/<timestamp>_add_offboarding/migration.sql`

**Interfaces:** Produces: model `OffboardingCase`, `HandoverItem`, `ClearanceItem`, `ExitInterview`, `OffboardingDocument`, `OffboardingEvent` dan enum sesuai spec bagian 9; relasi balik di `Employee`. Kolom v1.3: `exitAppliedAt`, `managerObjectionNote`, kolom `*SkippedReason/ById/At` untuk umpan balik, exit interview, dan serah terima, `finalApprovalNotifyEmployeeId`; `ClearanceItem.responsible` (enum `ClearanceResponsible`: `HR` | `IT`).

- [ ] **Step 1:** Tambahkan enum dan model sesuai spec bagian 9 (pola `@@schema("hris")`, `@map` snake_case, `@db.Timestamptz(6)`). `Employee` mendapat relasi: `offboardingCases` (`EmployeeOffboarding`), `offboardingManagerOf` (`OffboardingManager`), `offboardingFinalApprovals` (`OffboardingFinalApprover`), `handoversReceived`, `exitInterviewsHeld`.
- [ ] **Step 2:** `pnpm --filter @pspk/db exec prisma validate` harus lulus.
- [ ] **Step 3:** Periksa `DATABASE_URL` mengarah ke lokal. Buat migrasi dengan `migrate dev --create-only`, tambahkan indeks unik parsial `offboarding_one_active_case` di akhir `migration.sql` (SQL di spec bagian 9), lalu terapkan.
- [ ] **Step 4:** `pnpm db:generate`. Tulis tes integrasi singkat (atau skrip verifikasi) yang memastikan membuat dua kasus aktif untuk satu karyawan gagal dan kasus `COMPLETED` tidak menghalangi kasus baru.
- [ ] **Step 5:** Pastikan migrasi hanya `CREATE`, tidak ada `ALTER`/`DROP` pada tabel lama (`grep` isi `migration.sql`). Gerbang Quality Guard, termasuk `pnpm typecheck` seluruh monorepo karena Prisma Client berubah.

---

### Task 3: Mesin penonaktifan bersama dan penjaga fitur lama

**Files:**
- Modify: `apps/hris/src/server/services/employee.service.ts` (`updateEmployee` ~960, `deleteEmployee` ~1578)
- Create: `apps/hris/src/server/services/offboarding/exit.service.ts`
- Test: `apps/hris/src/server/services/offboarding/exit.service.test.ts`, `apps/hris/src/server/services/employee-lifecycle.service.test.ts`

**Interfaces:**
- Produces: `applyEmployeeExit(tx: Prisma.TransactionClient, p: { employeeId: string; status: "RESIGNED" | "TERMINATED"; lastWorkingDate: Date; contractOutcome: "TERMINATED" | "EXPIRED"; actor: { id: string; email: string } | "SYSTEM"; caseId?: string; reasonLabel?: string }): Promise<void>`
- Produces: `assertNoActiveOffboardingCase(tx, employeeId): Promise<void>` (melempar `Error("Ada proses offboarding berjalan...")`).
- Produces: `assertHistoricalExitAllowed(p: { lastWorkingDate: Date | null; isHr: boolean; today: string }): void`.

- [ ] **Step 1: Tes gagal** untuk `applyEmployeeExit`: mengisi `Employee.status`, `endDate = lastWorkingDate`, kontrak ACTIVE menjadi `TERMINATED` atau `EXPIRED` dengan `endDate` sama, riwayat jabatan aktif diberi `endDate`, `User.isActive=false`, sesi terhapus, notifikasi Admin IT, audit (pelaku "Sistem" bila `SYSTEM`). Tes `assertHistoricalExitAllowed`: bukan HR ditolak; tanggal kosong, hari ini, atau masa depan ditolak; tanggal lampau diterima.
- [ ] **Step 2:** Jalankan tes, harapkan gagal.
- [ ] **Step 3:** Ekstrak logika penonaktifan yang sudah ada (akun, sesi, kontrak, `notifyAdminItOnEmployeeOffboarding`, `writeAudit`) menjadi `applyEmployeeExit`. `deleteEmployee` memanggilnya dengan `status: "TERMINATED"`, `lastWorkingDate: today`, `contractOutcome: "TERMINATED"` agar perilaku lama tidak berubah, ditambah `assertNoActiveOffboardingCase`.
- [ ] **Step 4:** Di `updateEmployee`, pada transisi masuk ke `RESIGNED` atau `TERMINATED`: panggil `assertNoActiveOffboardingCase` dan `assertHistoricalExitAllowed` (butuh `endDate` form sebagai tanggal terakhir bekerja), lalu `applyEmployeeExit`. Transisi keluar (reaktivasi) tidak berubah. Audit memberi tanda "Entri historis".
- [ ] **Step 5:** Perbarui form `step-3-placement.tsx` hanya jika perlu menampilkan pesan error dari server (tanpa ubah alur). Jalankan seluruh tes `employee*` agar perilaku lama tetap lulus. Gerbang Quality Guard dengan fokus regresi: `grep` semua pemanggil `deleteEmployee` dan `updateEmployee`.

---

### Task 4: Domain offboarding: transisi, akses, aturan 30 hari, kesiapan

**Files:**
- Create: `apps/hris/src/server/services/offboarding/transitions.ts`, `access.ts`, `notice-rule.ts`, `readiness.ts`, `impact.ts`
- Test: file `.test.ts` untuk masing-masing

**Interfaces:**
- `canTransition(from: OffboardingStatus, action: OffboardingAction): OffboardingStatus | null`, tipe `OffboardingAction` = `MANAGER_CONFIRM | MANAGER_OBJECT | HR_APPROVE | HR_CHANGE_DATE | SUBMIT_APPROVAL | HR_DIRECT_APPROVE | FINAL_APPROVE | FINAL_RETURN | WITHDRAW_APPROVAL | CLOSE | CANCEL`. Tidak ada aksi tolak untuk `RESIGNATION`.
- `computeMinLastDate(submittedOn: string): string` (+30 hari kalender, format `YYYY-MM-DD`).
- `validateNoticeRule(p: { type: OffboardingType; submittedOn: string; requestedLastDate: string; waiver?: { reason: string } }): { ok: true } | { ok: false; message: string }`.
- `getCaseRole(p: { caseRow: { employeeId; approverManagerId; finalApproverId }; actorEmployeeId: string | null; isHr: boolean }): { isOwner; isManager; isFinalApprover; isHr }` dan `assertNotSelf(caseEmployeeId, actorEmployeeId)`.
- `getOffboardingReadiness(caseId): Promise<{ blocking: ReadinessItem[]; warnings: ReadinessItem[]; ready: boolean }>`, `ReadinessItem = { key: string; label: string; href?: string }`. Setiap syarat (serah terima, fasilitas, umpan balik, exit interview) dianggap terpenuhi jika selesai **atau dilewati HR dengan alasan**.
- `getOffboardingImpact(caseId): Promise<ReadinessItem[]>` (bagian 11 spec).

- [ ] **Step 1: Tes gagal.** `canTransition`: setiap baris tabel transisi spec bagian 4 (valid dan tidak valid, mis. `PENDING_HR` + `FINAL_APPROVE` → `null`). `validateNoticeRule`: 29 hari ditolak, 30 hari diterima, `CONTRACT_END` dan `RETIREMENT` tidak terkena aturan, `waiver` tanpa alasan ditolak. `getCaseRole` dan `assertNotSelf`: pemohon HR tidak boleh jadi HR pemroses. `getOffboardingReadiness`: setiap syarat blokir, kombinasi lengkap, dan setiap syarat yang dilewati dengan alasan (tanpa alasan tetap memblokir).
- [ ] **Step 2:** Jalankan, harapkan gagal.
- [ ] **Step 3:** Implementasi fungsi murni lebih dulu (`transitions`, `notice-rule`, `access`). `readiness` dan `impact` memakai Prisma dengan query ringkas tanpa N+1 (satu query per area).
- [ ] **Step 4:** `impact` mencakup: bawahan aktif, `TimesheetReviewer` PENDING, cuti PENDING (miliknya dan yang harus ia setujui), review kinerja terbuka, payroll bulan `lastDate`, `hasServiceBond`, karyawan PKWT yang resign, jadwal wawancara lewat H-3. Tidak memuat data sensitif.
- [ ] **Step 5:** Tes lulus. Gerbang Quality Guard (tanpa UI).

---

### Task 5: Query berbasis peran dan skema Zod

**Files:**
- Create: `apps/hris/src/server/queries/offboarding.queries.ts`, `apps/hris/src/server/schemas/offboarding.schema.ts`
- Test: `offboarding.queries.test.ts`, `offboarding.schema.test.ts`

**Interfaces:**
- `getMyOffboardingCase(actorEmployeeId)`: kasus terbaru milik sendiri lengkap (termasuk umpan balik dan exit interview milik sendiri, tanpa `interviewerNote`).
- `getManagerOffboardingTasks(actorEmployeeId)` dan `getManagerOffboardingCase(caseId, actorEmployeeId)`: **select eksplisit tanpa** `feedback*`, `exitInterview`, `interviewerNote`, `reasonNote` tetap boleh.
- `getFinalApproverTasks(actorEmployeeId)` dan `getFinalApproverCase(caseId, actorEmployeeId)`: dengan umpan balik, **tanpa** `exitInterview`.
- `getHrOffboardingList(filters, pagination)`, `getHrOffboardingCase(caseId)` (lengkap).
- `getOffboardingTaskCount(actorEmployeeId): Promise<{ asManager: number; asFinalApprover: number }>` untuk menu dinamis.
- `getFinalApproverCandidates(excludeEmployeeId, search?)`: urutan sesuai spec bagian 4 (LEADERSHIP/GOVERNANCE, tanpa atasan dengan bawahan, `isUnitHead`, sisanya), hanya karyawan aktif berakun.
- Zod: `submitResignationSchema`, `managerDecisionSchema`, `hrApproveSchema`, `handoverItemSchema`, `feedbackSchema`, `exitInterviewEmployeeSchema`, `exitInterviewHrSchema`, `clearanceActionSchema`, `submitApprovalSchema` (union `DELEGATED` | `HR_DIRECT`), `waiverSchema`, `historicalEntrySchema`.

- [ ] **Step 1: Tes gagal** (mock Prisma seperti `recruitment.queries.test.ts`): hasil query atasan dan pengesah **tidak mengandung** kunci `exitInterview` (dan umpan balik untuk atasan); atasan hanya melihat kasus bawahannya; pengesah hanya kasus yang ditugaskan; karyawan tidak melihat `interviewerNote`; `passwordEnc` tidak pernah dipilih.
- [ ] **Step 2:** Jalankan, harapkan gagal.
- [ ] **Step 3:** Implementasi dengan `select` eksplisit (bukan `include`) untuk query selain HR. Skema Zod memakai pesan Bahasa Indonesia; teks panjang dibatasi panjangnya; `HR_DIRECT.note` opsional; `DELEGATED` wajib `finalApproverId`.
- [ ] **Step 4:** Tes skema untuk batas ukuran dan nilai kosong. Tes lulus.
- [ ] **Step 5:** Gerbang Quality Guard. Fokus: tidak ada jalur lain yang membaca `ExitInterview` kecuali HR dan pemilik (`grep -rn "exitInterview" apps/hris/src`).

---

### Task 6: Server action alur pengajuan sampai pengesahan

**Files:**
- Create: `apps/hris/src/server/actions/offboarding.actions.ts`, `apps/hris/src/server/services/offboarding/notify.ts`
- Test: `offboarding.actions.test.ts`

**Interfaces (semua `Promise<{ success: boolean; message: string; data?: ... }>`):**
- `submitResignationAction(input)`, `createCaseForEmployeeAction(input)` (HR), `cancelCaseAction({ caseId, reason })`
- `managerDecisionAction({ caseId, decision: "CONFIRM" | "OBJECT", note? })` (`note` wajib untuk `OBJECT`; kasus tetap lanjut ke `PENDING_HR`)
- `hrApproveAction({ caseId, template, hasServiceBond, reassignManagerId? })`, `changeLastDateAction({ caseId, newLastDate, reason })`
- `submitApprovalAction({ caseId, mode, finalApproverId?, note?, notifyEmployeeId? })`, `finalDecisionAction({ caseId, decision: "APPROVE" | "RETURN", note? })`, `withdrawApprovalAction({ caseId })`
- `completeNowAction({ caseId, note? })` (memanggil `applyEmployeeExit` dan mengisi `exitAppliedAt` sebelum tanggal terakhir), `closeCaseAction({ caseId })` (`APPROVED` → `COMPLETED`, syarat `exitAppliedAt` dan `ready`)
- `remindAction({ caseId })` (sekali per hari per kasus)
- `recordHistoricalExitAction(input)` memakai `assertHistoricalExitAllowed` dan `applyEmployeeExit`, tanpa kasus checklist
- `notify.ts`: `notifyOffboarding(event, caseId)` sesuai tabel spec bagian 12.

- [ ] **Step 1: Tes gagal:** pengajuan <30 hari ditolak; dengan pengecualian HR + alasan diterima dan `noticeWaived*` tersimpan; karyawan biasa tidak bisa mengecualikan; dua kasus aktif ditolak; tanpa atasan langsung `PENDING_HR` dan `managerSkipped`; atasan lain (bukan `managerId`) ditolak; tidak ada aksi tolak untuk resign dan `OBJECT` tanpa catatan ditolak; pelaku tidak boleh memproses kasus sendiri; status asal berbeda (balapan) menghasilkan pesan "Status kasus sudah berubah" tanpa efek; `HR_DIRECT` tanpa catatan berhasil, riwayat mencatat "Disahkan langsung oleh HR", dan `notifyEmployeeId` (jika ada) menerima notifikasi; `submitApprovalAction` ditolak bila `readiness.ready` false (dan diterima bila syarat dilewati dengan alasan); `DELEGATED` dengan pengesah = pemohon ditolak.
- [ ] **Step 2:** Jalankan, harapkan gagal.
- [ ] **Step 3:** Implementasi. Setiap aksi: cek sesi dan hak, validasi Zod, `prisma.$transaction` berisi `updateMany({ where: { id, status: statusLama } })` (cek `count === 1`), `OffboardingEvent`, `writeAudit`. Notifikasi dan `revalidatePath` setelah transaksi. Saat `hrApproveAction`, buat checklist (Task 7 menyediakan `buildClearanceItems`; di task ini stub dipanggil lewat interface yang sama, atau jalankan Task 7 lebih dulu bila executor memilih urutan itu).
- [ ] **Step 4:** Pastikan tidak ada respons yang memuat `feedback*` atau `exitInterview` untuk peran yang tidak berhak.
- [ ] **Step 5:** Tes lulus, Gerbang Quality Guard, termasuk `pnpm --filter @pspk/hris test` penuh.

---

### Task 7: Serah terima, umpan balik, exit interview, fasilitas, dan pengembalian aset

**Files:**
- Create: `packages/db/src/assets.ts`, `apps/hris/src/server/services/offboarding/checklist.ts`
- Modify: `packages/db/src/index.ts`, `apps/sysmgmt/src/server/actions/asset.actions.ts` (`checkinAssetAction`), `apps/hris/src/server/actions/offboarding.actions.ts`
- Test: `packages/db/src/assets.test.ts`, `checklist.test.ts`, tambahan di `offboarding.actions.test.ts`, `asset.actions.test.ts`

**Interfaces:**
- `returnAssetAssignment(tx, p: { assignmentId: string; conditionIn: string | null; nextStatus: "IN_STOCK" | "MAINTENANCE" | "LOST"; notes?: string }): Promise<{ alreadyReturned: boolean }>` (idempoten).
- `buildClearanceItems(tx, caseId, employeeId): Promise<void>` (aset aktif, kredensial judul saja, 3 item akun tetap).
- Aksi: `saveHandoverItemAction`, `submitHandoverAction`, `verifyHandoverAction({ itemId, decision: "VERIFY" | "REVISION", note? })`, `saveFeedbackAction`, `submitExitInterviewAction`, `scheduleInterviewAction`, `completeInterviewAction`, `confirmClearanceAction({ itemId, status, note? })`, `returnAssetClearanceAction({ itemId, conditionIn, nextStatus })` (butuh `sysmgmt.asset.return:all`), `addManualClearanceItemAction({ caseId, title, responsible: "HR" | "IT" })`, `itConfirmClearanceAction({ itemId, note? })` (butuh `hris.offboarding.clearance_it:all`, hanya item `responsible = IT`), `getItClearanceTasksAction`, `skipRequirementAction({ caseId, requirement: "HANDOVER" | "FEEDBACK" | "INTERVIEW", reason })` (HR, alasan wajib), `markClearanceNotApplicableAction({ itemId, reason })` (HR).

- [ ] **Step 1:** Baca `checkinAssetAction` (asset.actions.ts 491-589). **Tes gagal** untuk `returnAssetAssignment`: mengisi `returnedAt`, `conditionIn`, `Asset.status`; dipanggil dua kali → `alreadyReturned: true` tanpa menimpa; jalankan tes lama `asset.actions.test.ts` sebagai pembanding perilaku.
- [ ] **Step 2:** Pindahkan inti transaksi check-in ke `packages/db/src/assets.ts` dan ubah `checkinAssetAction` agar memanggilnya, tanpa mengubah kontrak aksinya. Semua tes sysmgmt asset harus tetap lulus.
- [ ] **Step 3: Tes gagal** aksi offboarding: `returnAssetClearanceAction` ditolak tanpa `asset.return:all`; `admin_hr` tidak bisa memanggil `updateAssetAction` atau `deleteAssetAction` (permission tidak berubah); aset yang sudah dikembalikan di sysmgmt otomatis menandai item `DONE` tanpa transaksi ganda; item kredensial dan akun `responsible = IT` hanya bisa dikonfirmasi pemilik `clearance_it:all` (HR dan karyawan ditolak), Admin IT tidak bisa mengonfirmasi item `HR` atau kasus tanpa item IT, notifikasi ke `admin_it` hanya memuat nama, tanggal, dan judul, dan query kredensial tidak memilih `passwordEnc`; `skipRequirementAction` tanpa alasan atau oleh non-HR ditolak dan tercatat di `OffboardingEvent`; atasan tidak bisa memanggil aksi umpan balik atau wawancara; exit interview terkunci setelah `completeInterviewAction`.
- [ ] **Step 4:** Implementasi. Verifikasi serah terima hanya oleh atasan (atau HR jika `managerSkipped`). Baris serah terima mengikuti kolom versi Karyawan atau Konsultan.
- [ ] **Step 5:** Tes lulus. Gerbang Quality Guard. Dampak: `grep` semua pemanggil `checkinAssetAction` dan UI `asset-checkin-modal.tsx`.

---

### Task 8: Dokumen dan PDF cetak

**Files:**
- Modify: `apps/hris/src/app/api/documents/[...path]/route.ts` (+ test)
- Create: `apps/hris/src/lib/pdf/offboarding-pdf.ts`, `apps/hris/src/server/actions/offboarding-document.actions.ts`
- Test: `route.test.ts` (tambahan), `offboarding-pdf.test.ts`

**Interfaces:**
- `uploadOffboardingDocumentAction({ caseId, category: "RESIGN_LETTER" | "HANDOVER" | "OTHER", file })`.
- `generateExitClearancePdf(caseId, viewer: "HR" | "MANAGER" | "EMPLOYEE"): Promise<Buffer>` (versi dari `OffboardingCase.template`; viewer `MANAGER` tanpa umpan balik; memuat baris "Dilewati oleh HR: {alasan}" bila ada syarat dilewati).
- `OffboardingDocumentPreview` (komponen, `apps/hris/src/components/offboarding/document-preview.tsx`): menampilkan pratinjau dengan lapisan watermark CSS sesuai status; file unduhan tidak bertanda.
- `generateExitInterviewPdf(caseId): Promise<Buffer>` (HR saja).
- Route `checkDocumentAccess` menerima kunci `offboarding/{caseId}/...`.

- [ ] **Step 1: Tes gagal** pada route: HR dan pemilik kasus boleh; atasan pemilik boleh; pengesah kasus itu boleh; atasan karyawan lain, pengesah kasus lain, staf lain ditolak; kunci `..` ditolak.
- [ ] **Step 2:** Tes unggah: PDF, JPG, PNG ≤5 MB diterima; ekstensi `.pdf` dengan isi non-PDF ditolak (magic bytes); PDF terenkripsi atau rusak ditolak dengan pesan jelas; file >5 MB ditolak; simpan `sha256`.
- [ ] **Step 3:** Implementasi akses dan unggah lewat `getStorageProvider()`. Jangan expose URL storage.
- [ ] **Step 4:** PDF dengan `pdfkit` mengikuti pola `employee-profile-pdf.ts`. Tes: dokumen menghasilkan buffer berawalan `%PDF`; versi `MANAGER` tidak memuat teks "Umpan Balik". Kolom tanda tangan berisi nama, jabatan, waktu persetujuan, serta "Disahkan langsung oleh HR" untuk `HR_DIRECT`.
- [ ] **Step 5:** Gerbang Quality Guard. Dampak: tes route lama `documents` tetap lulus (kunci `documents/` tidak berubah).

---

### Task 9: Cron harian (pencabutan akses, penutupan kasus, pengingat kontrak)

**Files:**
- Create: `apps/hris/src/app/api/cron/offboarding-daily/route.ts`, `apps/hris/src/server/services/offboarding/daily-job.ts`
- Test: `route.test.ts`, `daily-job.test.ts`

**Interfaces:**
- `runOffboardingDailyJob(now?: Date): Promise<{ accessRevoked: string[]; closed: string[]; flagged: string[]; contractReminders: number }>`
- Route `POST` mengikuti pola `timesheet-reminder` (header `Authorization: Bearer ${CRON_SECRET}`, `timingSafeEqual`).

- [ ] **Step 1: Tes gagal:** kasus `IN_PROGRESS`, `PENDING_APPROVAL`, dan `APPROVED` dengan `requestedLastDate` kemarin dan `exitAppliedAt` kosong → karyawan dinonaktifkan (status, `endDate`, login, sesi) dan `exitAppliedAt` terisi, **walau** umpan balik, exit interview, dan serah terima belum lengkap; status kasus tidak berubah; tanggal terakhir hari ini → belum diproses; kasus `PENDING_MANAGER` atau `PENDING_HR` yang tanggalnya lewat → tidak dicabut, HR dinotifikasi mendesak; kasus `APPROVED` dengan `exitAppliedAt` dan `ready` (termasuk yang dilewati dengan alasan) → `COMPLETED`; `ready` false → tetap `APPROVED`, HR dan atasan dinotifikasi sekali per hari (`attentionNotifiedAt`); item "Akun HRIS" otomatis `DONE`; dijalankan dua kali → satu pencabutan, satu penutupan; kontrak berakhir tepat 60, 30, 7 hari → notifikasi ke HR, 45 hari → tidak ada; sudah ada kasus `CONTRACT_END` aktif → tidak ada pengingat; item IT belum dikonfirmasi pada tanggal terakhir → notifikasi ke Admin IT dan HR; tanpa `CRON_SECRET` → 500, secret salah → 401.
- [ ] **Step 2:** Jalankan, harapkan gagal.
- [ ] **Step 3:** Implementasi dua langkah terpisah: (1) pencabutan akses dengan `updateMany({ where: { id, exitAppliedAt: null } })` lalu `applyEmployeeExit`; (2) penutupan dengan `updateMany({ where: { id, status: "APPROVED", exitAppliedAt: { not: null } } })`. Per kasus dalam transaksi terpisah agar satu kegagalan tidak menghentikan kasus lain (log error tanpa data sensitif). Pengingat kontrak dedupe dengan memeriksa notifikasi identik hari itu.
- [ ] **Step 4:** Dokumentasikan jadwal cron di `docs/DEPLOYMENT_VPS_GUIDE.md` (satu baris, mengikuti cron lain).
- [ ] **Step 5:** Tes lulus, Gerbang Quality Guard. Dampak: tes cron lain tetap lulus; `payroll.service.ts` tetap menyertakan karyawan yang `endDate`-nya di periode.

---

### Task 10: UI "Resign Saya" (karyawan)

**Files:**
- Create: `apps/hris/src/app/(app)/resign-saya/page.tsx`, `loading.tsx`, `error.tsx`, dan komponen di `apps/hris/src/components/offboarding/` (`resignation-form.tsx`, `case-stepper.tsx`, `next-step-card.tsx`, `handover-table.tsx`, `feedback-form.tsx`, `exit-interview-form.tsx`, `clearance-list.tsx`, `case-timeline.tsx`, `status-badge.tsx`, `offboarding-labels.ts`)
- Modify: `apps/hris/src/components/shell/app-sidebar.tsx`, `mobile-bottom-nav.tsx`
- Test: tes komponen/label (`offboarding-labels.test.ts`)

**Interfaces:** Consumes: `getMyOffboardingCase`, aksi Task 6 dan 7, `computeMinLastDate`. Produces: `offboardingStatusLabel(status)`, `offboardingTypeLabel(type)`, `nextStepFor(case, role)`.

- [ ] **Step 1:** Baca skill `ui-ux-pro-max`, `design-taste-frontend`, dan `bahasa-skills` (website). Pelajari pola halaman `cuti/ajukan` dan token brand di `@pspk/ui`.
- [ ] **Step 2: Tes gagal** untuk `offboarding-labels` dan `nextStepFor` (mis. `PENDING_MANAGER` untuk karyawan → "Menunggu persetujuan atasan"). Jalankan, lalu implementasikan.
- [ ] **Step 3:** Halaman: tombol ajukan (disembunyikan jika kasus aktif), formulir dengan data otomatis read-only, date picker dengan batas minimal dan teks "Paling cepat {tanggal}", unggah surat, stepper, kartu "Langkah berikutnya", tab Serah Terima (kartu di layar kecil), Umpan Balik, Exit Interview, Fasilitas (lihat), Batalkan dengan alasan, riwayat. Draf tersimpan otomatis. Tidak mengubah backend.
- [ ] **Step 4:** Semua keadaan: loading (skeleton), kosong, error dengan tombol coba lagi, sukses (toast), disabled. Tombol dikunci saat kirim. Refetch saat tab fokus.
- [ ] **Step 5:** Menu "Resign Saya" di sidebar dan navigasi bawah mobile. Gerbang Quality Guard termasuk cek 360px, 768px, 1366px dan navigasi keyboard.

---

### Task 11: UI "Persetujuan Offboarding" (atasan dan pengesah)

**Files:**
- Create: `apps/hris/src/app/(app)/persetujuan-offboarding/page.tsx`, `[id]/page.tsx`, `loading.tsx`, komponen `manager-case-view.tsx`, `final-approval-view.tsx`
- Modify: `app-sidebar.tsx`, `mobile-bottom-nav.tsx`, `apps/hris/src/app/(app)/layout.tsx` (menu dinamis lewat `getOffboardingTaskCount`)

**Interfaces:** Consumes: `getManager*`, `getFinalApprover*`, aksi Task 6 dan 7.

- [ ] **Step 1:** Daftar tugas dua bagian: "Pengajuan bawahan" dan "Pengesahan". Menu tampil hanya jika `asManager + asFinalApprover > 0` atau sedang ada kasus bawahan.
- [ ] **Step 2:** Tampilan atasan: ringkasan, surat resign (pratinjau dengan watermark status), Konfirmasi atau Catat keberatan (catatan wajib untuk keberatan, **tidak ada tombol Tolak**) dengan dialog konfirmasi, verifikasi serah terima per baris (Verifikasi atau Minta Revisi), checklist hanya lihat. Pastikan tidak ada komponen yang merender umpan balik atau wawancara untuk atasan.
- [ ] **Step 3:** Tampilan pengesah: ringkasan, serah terima, umpan balik, Setujui atau Kembalikan (catatan wajib). Tanpa exit interview.
- [ ] **Step 4:** Semua state (loading, kosong, error, sukses), responsif, tombol ganda dicegah.
- [ ] **Step 5:** Gerbang Quality Guard. Uji manual dengan akun staf yang ditunjuk pengesah (menu muncul), staf biasa (menu tidak muncul, akses langsung ke URL → `forbidden`).

---

### Task 12: UI HR "Offboarding" (daftar dan detail kasus)

**Files:**
- Create: `apps/hris/src/app/(app)/offboarding/tugas-it/page.tsx` (Admin IT), `apps/hris/src/app/(app)/offboarding/page.tsx`, `[id]/page.tsx`, `loading.tsx`, `error.tsx`, komponen `it-tasks-view.tsx`, `skip-requirement-dialog.tsx`, `case-list.tsx`, `case-filters.tsx`, `hr-case-detail.tsx`, `readiness-panel.tsx`, `impact-panel.tsx`, `approval-dialog.tsx`, `approver-picker.tsx`, `clearance-hr-panel.tsx`, `interview-hr-panel.tsx`, `create-case-dialog.tsx`, `contract-expiry-widget.tsx`
- Modify: `app-sidebar.tsx`, `mobile-bottom-nav.tsx`

**Interfaces:** Consumes: `getHrOffboardingList`, `getHrOffboardingCase`, `getOffboardingReadiness`, `getOffboardingImpact`, `getFinalApproverCandidates`, semua aksi HR, PDF Task 8.

- [ ] **Step 1:** Daftar: filter status dan tipe, pencarian, sisa hari, penanda warna (terlambat, perlu tindakan, menunggu siapa dan berapa hari), tombol Buat Kasus, tombol Ingatkan. Akses hanya `manage:all`.
- [ ] **Step 2:** Detail dengan tab Ringkasan, Serah Terima, Fasilitas, Exit Interview, Dokumen, Riwayat. Ringkasan memuat persetujuan HR (pilih versi formulir, ikatan dinas, pengecualian 30 hari dengan alasan wajib), panel "Siap atau belum", panel dampak, dialog pengesahan (`DELEGATED` dengan pemilih kandidat dan default pilihan terakhir, atau `HR_DIRECT` dengan catatan opsional), keterangan penonaktifan otomatis, tombol "Nonaktifkan sekarang" dengan dialog konfirmasi.
- [ ] **Step 3:** Fasilitas: konfirmasi aset dengan kondisi (HR), item kredensial dan akun tampil sebagai "Menunggu Admin IT" (HR hanya bisa menandai tidak berlaku dengan alasan), item manual dengan pilihan penanggung jawab HR atau IT. Tombol "Lewati dengan alasan" untuk serah terima ("Tidak ada serah terima"), umpan balik, dan exit interview, dengan dialog alasan wajib. Dialog `HR_DIRECT` memuat pemilih opsional "Beri tahu" dan keterangan bahwa pengesahan tidak memuat tanda tangan pimpinan. Penanda "Akses dicabut, menunggu kelengkapan" setelah `exitAppliedAt` terisi. Halaman Tugas IT: daftar ringkas item IT (karyawan, tanggal terakhir, judul), tombol Konfirmasi dengan dialog; akses hanya `clearance_it:all`, tanpa data kasus lain. Tombol unduh PDF Exit Clearance dan Exit Interview.
- [ ] **Step 4:** Pastikan peringatan dampak punya tautan ke halaman terkait dan tombol berstatus disabled disertai alasan.
- [ ] **Step 5:** Gerbang Quality Guard. Uji 360px, tabel menjadi kartu, kasus panjang, banyak kasus (paginasi).

---

### Task 13: Integrasi ke modul lain

**Files:**
- Modify: `apps/hris/src/components/karyawan/**` (profil, daftar, form), `apps/hris/src/app/(app)/karyawan/[id]/page.tsx`, `apps/hris/src/server/queries/org-chart.queries.ts`, `apps/hris/src/app/(app)/dashboard` (widget kontrak dan kasus terlambat), notifikasi `notification.service.ts` (kategori `OFFBOARDING`), halaman aset sysmgmt (badge)
- Test: tes terkait yang disentuh

**Interfaces:** Produces: `getEmployeeExitLabel(employeeId)`, `getActiveOffboardingCaseId(employeeId)`.

- [ ] **Step 1:** Daftar karyawan dan profil: label status dari tipe kasus (spec bagian 7), badge dan tautan "Offboarding berjalan", tombol Nonaktifkan dikunci dengan tautan ke kasus.
- [ ] **Step 2:** `org-chart.queries.ts`: sertakan `RESIGNED` pada filter yang sekarang hanya `not: "TERMINATED"` (periksa dahulu dampaknya pada bagan; catat di laporan). Terapkan filter karyawan aktif pada dropdown yang ditemukan di audit Task 0, hanya bila terbukti mantan karyawan muncul.
- [ ] **Step 3:** Dashboard HR: widget "Kontrak akan berakhir" (aksi Perpanjang atau Mulai Offboarding) dan "Kasus perlu tindakan".
- [ ] **Step 4:** Sysmgmt halaman aset: badge "Terkait offboarding" untuk aset yang dipegang karyawan dengan kasus aktif (hanya baca). Tidak mengubah izin sysmgmt lain.
- [ ] **Step 5:** `CreateNotificationInput.category` menerima `"OFFBOARDING"`; periksa komponen lonceng notifikasi menampilkan kategori ini. Gerbang Quality Guard dengan regresi: payroll, cuti, timesheet, kinerja, talent pool (status Alumni tetap benar).

---

### Task 14: Uji alur penuh, dokumentasi, dan penutup

**Files:**
- Create: `apps/hris/src/server/services/offboarding/offboarding-flow.test.ts` (integrasi alur penuh dengan mock), skenario E2E manual di `docs/audit-offboarding.md`
- Modify: `docs/PROGRESS.md`, `docs/DECISIONS.md`, `docs/OPEN_QUESTIONS.md`, `docs/HRIS_BACKLOG.md`

- [ ] **Step 1:** Tes alur penuh: karyawan ajukan → atasan konfirmasi → HR setuju → serah terima terverifikasi, aset dikembalikan HR, item IT dikonfirmasi Admin IT, wawancara selesai → mode `DELEGATED` oleh pengesah → cron mencabut akses lalu menutup kasus; ulangi dengan `HR_DIRECT`; ulangi dengan karyawan tanpa atasan; ulangi dengan atasan mencatat keberatan; ulangi dengan karyawan yang tidak mengisi apa pun (HR melewati dengan alasan, akses tetap dicabut tepat waktu); ulangi dengan pembatalan.
- [ ] **Step 2:** Jalankan skenario manual dengan akun karyawan, atasan, HR, pengesah, dan Admin IT di dev server; catat hasil, termasuk 360px dan 1366px. Verifikasi setelah penonaktifan akun tidak bisa login.
- [ ] **Step 3:** Perbarui `PROGRESS.md` (selesai, tertunda, cara menjalankan, jadwal cron), `DECISIONS.md`, `OPEN_QUESTIONS.md`, serta catat fase lanjutan (hak akhir, paklaring, resign massal, laporan alasan keluar, watermark file) di `HRIS_BACKLOG.md`.
- [ ] **Step 4:** Jalankan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Semua harus lulus. Tandai kriteria selesai spec bagian 14.
- [ ] **Step 5:** Gerbang Quality Guard penuh dan laporan akhir fitur. Jangan commit sebelum pengguna meminta.
- [ ] **Step 6: Gerbang sebelum dipakai nyata.** Pastikan keputusan berikut sudah ada di `docs/OPEN_QUESTIONS.md` dan dijawab pengguna: (a) cara mantan karyawan menerima slip gaji terakhir setelah akun nonaktif, (b) boleh tidaknya menolak resign (bagian 15 nomor 7), (c) pimpinan paham soal `HR_DIRECT`. Laporkan sebagai syarat sebelum fitur dipakai.

---

## Self-Review

- **Cakupan spec:** hak akses (T1, T4, T5), skema (T2), mesin dan penjaga (T3), alur dan 30 hari dan pengesahan (T4, T6), serah terima, fasilitas, aset Opsi B (T7), dokumen dan PDF (T8), cron dan pengingat kontrak (T9), 4 halaman dan helper (T10 sampai T12), integrasi dan label (T13), uji penuh (T14). Watermark dan hak akhir sengaja ditunda.
- **Konsistensi nama:** `applyEmployeeExit`, `getOffboardingReadiness`, `returnAssetAssignment`, `approvalMode` (`DELEGATED` | `HR_DIRECT`), `finalApproverId`, `PENDING_APPROVAL` dipakai sama di semua task.
- **Urutan:** T6 memakai `buildClearanceItems` dari T7. Executor boleh mengerjakan bagian pembuatan checklist di T7 lebih dulu, atau memakai stub yang diganti di T7; catat pilihan di laporan T6.
- **Proporsi:** kode tidak ditulis di rencana, hanya signature dan tes yang menentukan perilaku.
