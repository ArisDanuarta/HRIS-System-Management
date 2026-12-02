# Fleksibilitas Email Pegawai Tanpa `@pspk.id`, Akun Project, & Alih Login Handover — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mendukung tiga profil email nyata di PSPK — (1) pegawai dengan `@pspk.id` individu (mis. `jody@pspk.id`, `indhi@pspk.id`), (2) pegawai pemegang akun `@pspk.id` project/jabatan yang dapat diwariskan (mis. `pemantik@pspk.id`, `it@pspk.id`), dan (3) pegawai kontrak tanpa `@pspk.id` sama sekali — dengan UX checkbox + panel penjelasan HR, *fallback* otomatis ke `personalEmail`, sinkronisasi aman saat serah terima (*handover*), serta dukungan email proyek tambahan di broadcast.

**Architecture:**
1. **Skema minimal (tanpa over-engineering):** Ubah `Employee.workEmail` di Prisma menjadi opsional (`String? @unique`), tanpa menambah enum/dropdown preferensi pengiriman yang membingungkan HR. Kepemilikan `@pspk.id` cukup dikendalikan lewat ada/tidaknya `workEmail` (di UI berbentuk checkbox **"Pegawai memiliki akun email `@pspk.id`"** + panel penjelasan dinamis).
2. **Resolusi tunggal di `@pspk/shared`:** Helper murni `normalizeOptionalEmail`, `resolveEmployeeDeliveryEmail` (`workEmail ?? personalEmail`), `resolveEmployeeLoginEmail` (`workEmail ?? personalEmail`), dan `resolveEmployeeContactEmail` (`workEmail ?? personalEmail`) dipakai konsisten oleh server, validasi, broadcast, serta UI `@pspk/hris` dan `@pspk/sysmgmt`.
3. **Handover akun project aman:** Ketika HR melepas centang `@pspk.id` atau mengganti `workEmail` pada pegawai yang sudah punya akun login (`Employee.userId`), sistem otomatis memindahkan `core.users.email` pegawai tersebut ke `personalEmail`-nya (atau `workEmail` barunya) setelah validasi keunikan, sehingga akun project seperti `it@pspk.id` / `pemantik@pspk.id` langsung bebas dipakai pegawai pengganti tanpa membawa riwayat slip gaji/cuti pegawai lama.
4. **Broadcast proyek terpisah (`additionalEmails`):** Tambahkan `EmailBroadcast.additionalEmails` (`String[]`) agar pegawai yang sudah memakai `@pspk.id` pribadi (mis. `aris@pspk.id`) namun juga mengelola email proyek (`pemantik@pspk.id`) tetap bisa menyertakan email proyek ke broadcast tanpa mengikatkannya ke profil karyawan individu.

**Tech Stack:** TypeScript strict, Prisma (PostgreSQL multi-schema `core`, `hris`, `sysmgmt`), Next.js App Router, Zod, React Context, Vitest.

---

## Global Constraints
- **Bahasa UI & pesan error:** Bahasa Indonesia profesional yang natural. Nama simbol/kode tetap Bahasa Inggris.
- **Perubahan skema hanya melalui Prisma migration** (`ALTER TABLE` non-destruktif; tidak mengedit migrasi yang sudah ada).
- **Normalisasi email kosong:** String kosong/spasi (`""` / `"   "`) pada `workEmail` atau `personalEmail` WAJIB dinormalisasi menjadi `null` sebelum disimpan agar tidak bentrok pada indeks `UNIQUE` di PostgreSQL.
- **Keamanan data:** Kredensial akun login pertama selalu dikirim ke `personalEmail` (tidak pernah ke inbox proyek), dan password sementara tidak boleh dicatat di log aplikasi.
- **Definition of Done:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, dan `pnpm build` harus lolos 100% tanpa error.

## Review Focus (Edge Cases Kritis)
1. **Normalisasi `"" -> null` pada `workEmail`:** Dua pegawai kontrak tanpa `@pspk.id` yang menyimpan `workEmail = ""` akan gagal unik di PostgreSQL jika tidak dinormalisasi menjadi `null` (`NULL` diperbolehkan ganda pada `UNIQUE`).
2. **Pembuatan akun login tanpa `workEmail` (`createUserAccount = true`):** Saat checkbox `@pspk.id` tidak dicentang (`workEmail = null`), `core.users.email` dibuat menggunakan `personalEmail`, dan dicek keunikannya agar tidak bentrok atau menimpa akun pegawai lain.
3. **Handover akun project (`it@pspk.id` / `pemantik@pspk.id`):** Saat Pegawai A melepas `it@pspk.id` (`workEmail` dikosongkan menjadi `null`) agar bisa dipakai Pegawai B:
   - `User.email` milik Pegawai A otomatis berpindah ke `personalEmail`-nya jika `personalEmail` terisi dan belum dipakai `User` lain.
   - Jika `personalEmail` Pegawai A ternyata belum diisi saat handover dan akun masih punya `userId`, sistem menolak pelepasan dengan pesan error jelas agar HR mengisi `personalEmail` terlebih dahulu sebelum melepaskan email loginnya.
4. **Pencocokan baca pengumuman (`markBroadcastAsRead`):** Pegawai yang menerima broadcast melalui `personalEmail` harus tetap tercatat sudah membaca saat membuka `/pengumuman/[id]` di portal HRIS.
5. **Kompatibilitas lintas aplikasi (`@pspk/hris` & `@pspk/sysmgmt`):** Query aset (`asset.queries.ts`, `asset-checkout-modal.tsx`), direktori pegawai (`employee-table.tsx`), bagan organisasi (`org-chart.queries.ts`), dan modal atasan tidak boleh crash atau menampilkan `"null"` ketika `workEmail === null`.
6. **Deduplikasi email broadcast:** Jika seseorang memasukkan alamat proyek di `additionalEmails` yang kebetulan sudah tercantum sebagai email penerima salah satu pegawai aktif, `EmailBroadcastRecipient` hanya menerima 1 baris per alamat email.

---

## Peta Berkas Terdampak

| Lapisan | Berkas | Tanggung Jawab |
| :--- | :--- | :--- |
| **Shared** | Create `packages/shared/src/employee-email.ts` | Helper murni `normalizeOptionalEmail`, `resolveEmployeeDeliveryEmail`, `resolveEmployeeLoginEmail`, `resolveEmployeeContactEmail` |
| **Shared** | Modify `packages/shared/src/index.ts` | Re-export `employee-email.ts` |
| **Database** | Modify `packages/db/prisma/schema/hris.prisma` | `Employee.workEmail String? @unique`, `EmailBroadcast.additionalEmails String[] @default([])` |
| **Database** | Create `packages/db/prisma/migrations/<ts>_flexible_employee_email/migration.sql` | `ALTER TABLE` non-destruktif |
| **Validation** | Modify `apps/hris/src/server/schemas/employee.schema.ts` | `workEmail` opsional (`@pspk.id` jika diisi), wajib `personalEmail` atau minimal satu email valid, aturan login |
| **Validation** | Modify `apps/hris/src/server/schemas/broadcast.schema.ts` | Tambah `additionalEmails` (opsional, maks. 50 alamat) |
| **Employee & Auth Sync** | Modify `apps/hris/src/server/services/employee.service.ts` | Cek konflik `workEmail` hanya saat non-null, buat akun via `resolveEmployeeLoginEmail`, sinkronisasi `User.email` saat handover `workEmail` di `updateEmployee` |
| **Employee & Auth Sync** | Modify `apps/hris/src/server/actions/user-role.actions.ts` | Izinkan `createEmployeeAccountAction` memakai `personalEmail` jika `workEmail` null |
| **Employee & Auth Sync** | Modify `apps/hris/src/server/actions/employee.actions.ts` | Impor Excel pegawai menerima baris tanpa `workEmail` jika `personalEmail` terisi |
| **Broadcast & Portal** | Modify `apps/hris/src/server/actions/broadcast.actions.ts`, `apps/hris/src/server/services/broadcast-email.service.ts`, `apps/hris/src/app/(app)/pengumuman/[id]/page.tsx` | Resolusi email tujuan (`workEmail ?? personalEmail`), dukungan `additionalEmails`, pencocokan `markBroadcastAsRead` |
| **UI Pegawai** | Modify `apps/hris/src/components/karyawan/form/types.ts`, `employee-form.context.tsx`, `steps/step-1-identity.tsx`, `steps/step-5-review-confirm.tsx`, `employee-workspace-edit.tsx` | Checkbox **"Pegawai memiliki akun email `@pspk.id`"** + panel penjelasan dinamis HR (mode punya `@pspk.id` vs tanpa `@pspk.id`) + `personalEmail` selalu aktif |
| **UI Pegawai** | Modify `apps/hris/src/components/karyawan/employee-account-role-card.tsx`, `employee-table.tsx`, `apps/hris/src/app/(app)/karyawan/[id]/page.tsx` | Tampilkan email aktif via `resolveEmployeeContactEmail` + badge `(Email Pribadi)` saat `workEmail` kosong, dukung info handover |
| **UI Broadcast** | Modify `apps/hris/src/components/broadcast/recipient-picker.tsx`, `apps/hris/src/components/broadcast/broadcast-create-form.tsx` | Tampilkan email tujuan aktual (`Email Pribadi` badge jika fallback) + input **"Email Proyek / Tambahan (Opsional)"** |
| **Queries Lintas App** | Modify `apps/hris/src/server/queries/*.ts`, `apps/sysmgmt/src/server/queries/asset.queries.ts`, `apps/sysmgmt/src/components/assets/asset-checkout-modal.tsx` | Sesuaikan tipe `workEmail: string \| null` dan fallback tampilan aman |

---

### Task 1: Shared Email Resolution Helpers (`@pspk/shared`)

**Files:**
- Create: `packages/shared/src/employee-email.ts`
- Modify: `packages/shared/src/index.ts`
- Test: `packages/shared/src/employee-email.test.ts`

**Interfaces:**
```ts
export interface EmployeeEmailIdentity {
  workEmail?: string | null;
  personalEmail?: string | null;
}

export function normalizeOptionalEmail(value?: string | null): string | null;
export function resolveEmployeeDeliveryEmail(emp: EmployeeEmailIdentity): {
  email: string | null;
  source: "WORK" | "PERSONAL" | null;
};
export function resolveEmployeeLoginEmail(emp: EmployeeEmailIdentity): string | null;
export function resolveEmployeeContactEmail(emp: EmployeeEmailIdentity): string | null;
```

- [ ] **Step 1: Tulis unit test yang gagal (`packages/shared/src/employee-email.test.ts`)**
  Uji kasus:
  - `normalizeOptionalEmail("  ")` -> `null`, `normalizeOptionalEmail("Jody@PSPK.id ")` -> `"jody@pspk.id"`.
  - `resolveEmployeeDeliveryEmail` dengan `workEmail: "jody@pspk.id"` & `personalEmail: "jody@gmail.com"` -> `{ email: "jody@pspk.id", source: "WORK" }`.
  - `resolveEmployeeDeliveryEmail` dengan `workEmail: null` & `personalEmail: "kontrak@gmail.com"` -> `{ email: "kontrak@gmail.com", source: "PERSONAL" }`.
  - `resolveEmployeeDeliveryEmail` dengan keduanya `null` -> `{ email: null, source: null }`.
  - `resolveEmployeeLoginEmail` & `resolveEmployeeContactEmail` memilih `workEmail` dulu, fallback ke `personalEmail`.
- [ ] **Step 2: Jalankan test dan pastikan gagal**
  Run: `pnpm --filter @pspk/shared test -- employee-email.test.ts`
- [ ] **Step 3: Implementasikan `packages/shared/src/employee-email.ts` & export di `packages/shared/src/index.ts`**
- [ ] **Step 4: Jalankan test kembali dan pastikan lulus**
  Run: `pnpm --filter @pspk/shared test`

---

### Task 2: Perubahan Skema Database & Migrasi Prisma (`@pspk/db`)

**Files:**
- Modify: `packages/db/prisma/schema/hris.prisma`
- Create: `packages/db/prisma/migrations/<timestamp>_flexible_employee_email/migration.sql`

- [ ] **Step 1: Perbarui `packages/db/prisma/schema/hris.prisma`**
  - Pada model `Employee`: ubah `workEmail String @unique @map("work_email")` menjadi `workEmail String? @unique @map("work_email")`.
  - Pada model `EmailBroadcast`: tambah `additionalEmails String[] @default([]) @map("additional_emails")`.
- [ ] **Step 2: Buat berkas migrasi non-destruktif**
  ```sql
  -- AlterTable
  ALTER TABLE "hris"."employees"
  ALTER COLUMN "work_email" DROP NOT NULL;

  -- AlterTable
  ALTER TABLE "hris"."email_broadcasts"
  ADD COLUMN "additional_emails" TEXT[] DEFAULT ARRAY[]::TEXT[];
  ```
- [ ] **Step 3: Terapkan migrasi lokal & generate Prisma Client**
  Run: `pnpm db:deploy && pnpm db:generate`
  Expected: Migrasi sukses dan tipe `Employee.workEmail` ter-generate sebagai `string | null`.

---

### Task 3: Validasi Schema Zod (`employee.schema.ts` & `broadcast.schema.ts`)

**Files:**
- Modify: `apps/hris/src/server/schemas/employee.schema.ts`
- Modify: `apps/hris/src/server/schemas/broadcast.schema.ts`
- Test: `apps/hris/src/server/schemas/employee.schema.test.ts` (baru), `apps/hris/src/server/schemas/broadcast.schema.test.ts`

- [ ] **Step 1: Tulis unit test untuk skema pegawai & broadcast**
  Kasus wajib:
  - Pegawai baru (`hasWorkEmail: false` / `workEmail: ""`) dengan `personalEmail: "kontrak@gmail.com"` dan `createUserAccount: true` **LOLOS**.
  - Pegawai baru dengan `hasWorkEmail: true` tetapi `workEmail: ""` **GAGAL** dengan pesan meminta pengisian email `@pspk.id`.
  - Pegawai baru dengan `workEmail: "salah@gmail.com"` (non-empty bukan `@pspk.id`) **GAGAL** dengan pesan domain `@pspk.id`.
  - Pegawai baru dengan `personalEmail: ""` **GAGAL** pada form pendaftaran baru (*"Email pribadi aktif wajib diisi."*).
  - Pegawai baru dengan `personalEmail: "jody@pspk.id"` **GAGAL** (*"Email pribadi tidak boleh menggunakan domain kantor @pspk.id."*).
  - `sendBroadcastSchema` menerima `additionalEmails: ["pemantik@pspk.id"]` dan menolak format email invalid.
- [ ] **Step 2: Perbarui `baseEmployeeSchema`, `createEmployeeSchema`, `updateEmployeeSchema` di `employee.schema.ts`**
  - Tambah `hasWorkEmail: z.boolean().optional()` (helper UI/validasi) dan ubah `workEmail` menjadi opsional (`z.string().trim().optional().nullable().or(z.literal(""))`), validasi format & akhiran `@pspk.id` hanya ketika string tidak kosong.
  - Pada `personalEmail`: wajib pada `createEmployeeSchema` (dan non-`@pspk.id`), sedangkan pada `updateEmployeeSchema` tetap wajib jika `workEmail` dikosongkan atau `userId` aktif (agar data lama yang belum mengisi `personalEmail` tidak terblokir saat mengedit bidang lain selama masih punya `workEmail`).
- [ ] **Step 3: Tambah `additionalEmails` di `sendBroadcastSchema`**
- [ ] **Step 4: Jalankan vitest schema**
  Run: `pnpm test apps/hris/src/server/schemas/`

---

### Task 4: Layanan Pegawai, Akun Login, Handover `workEmail`, & Impor Excel

**Files:**
- Modify: `apps/hris/src/server/services/employee.service.ts`
- Modify: `apps/hris/src/server/actions/user-role.actions.ts`
- Modify: `apps/hris/src/server/actions/employee.actions.ts`
- Test: `apps/hris/src/server/services/employee-email-flexibility.test.ts` (baru)

- [ ] **Step 1: Tulis unit test layanan pegawai, handover, & buat akun**
  - `createEmployee` tanpa `workEmail` (`""` -> `null`) dan `personalEmail: "kontrak@gmail.com"`, `createUserAccount: true`: menyimpan `workEmail: null`, membuat `core.users` dengan `email: "kontrak@gmail.com"`, dan mengirim email kredensial ke `"kontrak@gmail.com"`.
  - Dua pegawai baru tanpa `workEmail` tersimpan sebagai `null` tanpa error indeks unik.
  - `updateEmployee` **kasus handover**: Pegawai A sebelumnya memiliki `workEmail: "it@pspk.id"`, `personalEmail: "aris@gmail.com"`, dan `User.email: "it@pspk.id"`. Saat HR mengedit Pegawai A menjadi `workEmail: ""` (`null`), `tx.employee.workEmail` menjadi `null` **dan** `tx.user.email` otomatis beralih ke `"aris@gmail.com"` (serta tercatat di audit log).
  - `updateEmployee` **kasus dapat `@pspk.id` baru**: Pegawai kontrak sebelumnya login dengan `"kontrak@gmail.com"`, lalu dibuatkan `"kontrak.baru@pspk.id"` -> `tx.user.email` otomatis disinkronkan ke `"kontrak.baru@pspk.id"`.
  - `createEmployeeAccountAction` pada pegawai tanpa `workEmail` membuat akun menggunakan `personalEmail`.
- [ ] **Step 2: Implementasikan di `employee.service.ts`**
  - Di `createEmployee`:
    - Normalisasi `normalizedWorkEmail = normalizeOptionalEmail(data.workEmail)` & `normalizedPersonalEmail = normalizeOptionalEmail(data.personalEmail)`.
    - Cek unik `prisma.employee.findUnique({ where: { workEmail: normalizedWorkEmail } })` hanya jika `normalizedWorkEmail !== null`.
    - Saat `data.createUserAccount === true`, tentukan `loginEmail = resolveEmployeeLoginEmail({ workEmail: normalizedWorkEmail, personalEmail: normalizedPersonalEmail })`. Cek konflik `existingUser` yang sudah terhubung ke pegawai lain (`employee` relation) sebelum melanjutkan.
  - Di `updateEmployee`:
    - Normalisasi `nextWorkEmail` & `nextPersonalEmail`.
    - Cek unik `workEmail` jika `nextWorkEmail !== current.workEmail` dan `nextWorkEmail !== null`.
    - Jika `current.userId` terisi dan email login ideal berubah (`nextLoginEmail = resolveEmployeeLoginEmail({ workEmail: nextWorkEmail, personalEmail: nextPersonalEmail })`):
      - Jika `nextLoginEmail === null`, lempar error: *"Pegawai ini memiliki akun login aktif; isi Email Pribadi sebelum melepaskan Email @pspk.id."*
      - Cek apakah `nextLoginEmail` sudah dipakai `tx.user` lain; jika tidak bentrok, perbarui `tx.user.update({ where: { id: current.userId }, data: { email: nextLoginEmail } })` di dalam transaksi dan catat perubahan `loginEmail` pada `writeAudit`.
- [ ] **Step 3: Implementasikan di `user-role.actions.ts` (`createEmployeeAccountAction`)**
  - Gunakan `loginEmail = resolveEmployeeLoginEmail(employee)` sebagai pengganti pemeriksaan kaku `employee.workEmail`. Jika `loginEmail === null`, tampilkan pesan untuk melengkapi minimal Email Pribadi atau Email `@pspk.id`.
- [ ] **Step 4: Implementasikan di `employee.actions.ts` (impor Excel)**
  - Terima baris impor tanpa `workEmail` selama `personalEmail` valid; cek duplikasi `workEmail` hanya bila terisi; simpan `workEmail: normalizeOptionalEmail(r.workEmail)`.
- [ ] **Step 5: Jalankan vitest service & actions**
  Run: `pnpm test apps/hris/src/server/services/ apps/hris/src/server/actions/`

---

### Task 5: Broadcast Email, Portal Pengumuman, & Email Proyek Tambahan (`pemantik@pspk.id`)

**Files:**
- Modify: `apps/hris/src/server/actions/broadcast.actions.ts`
- Modify: `apps/hris/src/server/services/broadcast-email.service.ts`
- Modify: `apps/hris/src/app/(app)/pengumuman/[id]/page.tsx`
- Test: `apps/hris/src/server/services/broadcast-email.service.test.ts`

- [ ] **Step 1: Tulis test skenario broadcast & read receipt**
  - Pegawai kontrak aktif (`workEmail: null`, `personalEmail: "kontrak@gmail.com"`) masuk ke `resolveBroadcastRecipients` dengan `workEmail`/`deliveryEmail: "kontrak@gmail.com"` dan `emailSource: "PERSONAL"`.
  - Pegawai dengan `workEmail: "indhi@pspk.id"` tetap menerima melalui `"indhi@pspk.id"` (`emailSource: "WORK"`).
  - `additionalEmails: ["pemantik@pspk.id", "indhi@pspk.id"]` dideduplikasi sehingga `"pemantik@pspk.id"` dikirimkan sebagai penerima tambahan (`employeeId: null`), sementara `"indhi@pspk.id"` tidak dobel.
- [ ] **Step 2: Perbarui `broadcast-email.service.ts` & `broadcast.actions.ts`**
  - Query penerima memilih `{ id, fullName, workEmail, personalEmail, userId, currentDepartment }`.
  - Terapkan `resolveEmployeeDeliveryEmail(r)` untuk menentukan alamat pengiriman dan metadata `emailSource: "WORK" | "PERSONAL"`.
  - Di `enqueueBroadcast`, tambahkan entri `EmailBroadcastRecipient` untuk `additionalEmails` yang unik dan belum ada pada daftar email penerima pegawai.
  - Di `getBroadcastSenderContext`, fallback `userEmail` ke `user.email` / `personalEmail` bila pengirim tidak punya `workEmail`.
- [ ] **Step 3: Perbarui pencocokan di `apps/hris/src/app/(app)/pengumuman/[id]/page.tsx`**
  - Pencocokan `BroadcastRecipient.email` memeriksa `workEmail`, `personalEmail`, dan `session.user.email` milik pegawai.
- [ ] **Step 4: Jalankan vitest broadcast**
  Run: `pnpm test apps/hris/src/server/services/broadcast-email.service.test.ts apps/hris/src/server/actions/broadcast.actions.test.ts`

---

### Task 6: UI Checkbox `@pspk.id` + Panel Penjelasan HR, UI Broadcast, & Kompatibilitas Lintas App

**Files:**
- Modify: `apps/hris/src/components/karyawan/form/types.ts`, `employee-form.context.tsx`, `steps/step-1-identity.tsx`, `steps/step-5-review-confirm.tsx`, `employee-workspace-edit.tsx`
- Modify: `apps/hris/src/components/karyawan/employee-account-role-card.tsx`, `employee-table.tsx`, `apps/hris/src/app/(app)/karyawan/[id]/page.tsx`
- Modify: `apps/hris/src/components/broadcast/recipient-picker.tsx`, `apps/hris/src/components/broadcast/broadcast-create-form.tsx`
- Modify: `apps/hris/src/server/queries/*.ts`, `apps/sysmgmt/src/server/queries/asset.queries.ts`, `apps/sysmgmt/src/components/assets/asset-checkout-modal.tsx`

- [ ] **Step 1: Perbarui Form Identitas Pegawai (`step-1-identity.tsx`, `employee-form.context.tsx`)**
  - Tempatkan **Email Pribadi Aktif** (`personalEmail`) sebagai kolom wajib dengan keterangan: *"Wajib diisi (bukan `@pspk.id`). Digunakan untuk pengiriman kredensial login awal dan fallback otomatis bila tidak memiliki email `@pspk.id`."*
  - Tambahkan checkbox **`Pegawai memiliki / memegang akun email resmi @pspk.id`** (`hasWorkEmail`, otomatis aktif di mode Ubah bila pegawai sudah punya `workEmail`).
  - **Tampilan kondisional berdasarkan checkbox:**
    - **Jika DICENTANG:** tampilkan input `Email Kantor / Project @pspk.id` + **Panel Penjelasan HR**:
      - Menjelaskan bahwa email `@pspk.id` ini akan dipakai sebagai **email login utama Portal HRIS** (jika akun dibuatkan) serta tujuan **broadcast pengumuman & notifikasi otomatis**.
      - Mengingatkan HR: jika email ini berupa **akun jabatan/proyek** (seperti `pemantik@pspk.id` atau `it@pspk.id`) yang suatu saat diwariskan ke pemegang berikutnya, cukup hapus centang atau ubah email ini saat serah terima — akun login pegawai lama otomatis beralih ke email pribadinya dan email `@pspk.id` tersebut dapat dipakai penggantinya.
    - **Jika TIDAK dicentang:** sembunyikan/kosongkan input `@pspk.id` dan tampilkan **Panel Penjelasan HR (mode tanpa `@pspk.id`)**:
      - Menjelaskan bahwa pegawai ini akan menggunakan **Email Pribadi Aktif** untuk **akses login Portal HRIS** (jika akun dibuatkan), **broadcast pengumuman**, dan **notifikasi otomatis**.
  - Perbarui `step-5-review-confirm.tsx` dan `employee-workspace-edit.tsx` agar menampilkan status kepemilikan `@pspk.id` serta email login/pengiriman efektif dengan rapi.
- [ ] **Step 2: Perbarui Tampilan Direktori, Detail Profil, Kartu Akun, & Sysmgmt**
  - Gunakan `resolveEmployeeContactEmail(emp)` untuk menampilkan email utama + badge halus `Pribadi` bila `workEmail` kosong di `employee-table.tsx`, `karyawan/[id]/page.tsx`, `employee-account-role-card.tsx`, `supervisor-profile-modal.tsx`, dan `apps/sysmgmt/src/components/assets/asset-checkout-modal.tsx`.
  - Perbarui tipe TypeScript `workEmail: string | null` pada seluruh query di `apps/hris/src/server/queries/*.ts` dan `apps/sysmgmt/src/server/queries/asset.queries.ts`.
- [ ] **Step 3: Perbarui Formulir & Pemilih Penerima Broadcast (`broadcast-create-form.tsx`, `recipient-picker.tsx`)**
  - Tampilkan email pengiriman aktual (`deliveryEmail`) + badge **`Email Pribadi`** bila berasal dari fallback `personalEmail`.
  - Tambahkan input opsional **"Email Proyek / Tambahan (Opsional)"** agar admin/manajer bisa menambahkan alamat proyek (mis. `pemantik@pspk.id`) secara langsung saat mengirim pengumuman bila dipegang terpisah oleh staf yang sudah memakai `@pspk.id` individu.

---

### Task 7: Verifikasi Menyeluruh & Dokumentasi

- [ ] **Step 1: Jalankan seluruh gate kualitas monorepo**
  Run: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
  Expected: Seluruh paket dan aplikasi (`@pspk/hris`, `@pspk/sysmgmt`, `@pspk/shared`, `@pspk/db`, dll.) keluar dengan kode `0`.
- [ ] **Step 2: Catat keputusan arsitektur di `docs/DECISIONS.md`**
  Dokumentasikan aturan pemisahan 3 profil email PSPK, perilaku checkbox `@pspk.id`, dan mekanisme handover `User.email`.
