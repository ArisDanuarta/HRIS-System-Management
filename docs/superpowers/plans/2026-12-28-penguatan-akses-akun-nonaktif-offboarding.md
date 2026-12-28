# Rencana Implementasi Penguatan Akses Akun Nonaktif & Pasca-Offboarding

> **Status:** Rencana Final (siap dieksekusi; belum ada kode diubah). Menggunakan alur kerja **1 task 1 respons** dengan pemeriksaan **Quality Guard** di setiap akhir task. Dilarang menjalankan `git commit` atau `git push` otomatis tanpa persetujuan eksplisit pengguna.

**Tujuan:** Menutup seluruh potensi celah akses pada akun pengguna yang sudah offboarding (`RESIGNED` / `TERMINATED`) atau dinonaktifkan (`isActive: false`) di seluruh lapisan autentikasi, sesi, token reset kata sandi, server action, manajemen akun SysMgmt, hingga cache PWA client-side.

**Arsitektur:** Menerapkan satu aturan kebenaran kelayakan akun (*single source of truth*) di `@pspk/auth` — akun hanya dianggap valid bila `user.isActive === true` **dan** pegawai terhubung tidak berstatus `RESIGNED` atau `TERMINATED` — lalu menurunkannya ke `getSession()`, `getAuthContext()`, `databaseHooks.session.create.before`, pembersihan token `Verification` saat exit/nonaktif, penguncian reaktivasi/reset di SysMgmt, serta pembersihan cache PWA saat logout/login.

**Tech Stack:** TypeScript, Better Auth (`better-auth`), Prisma (PostgreSQL multi-schema `core`/`hris`/`sysmgmt`), Next.js App Router, Vitest.

---

## Ringkasan Hasil Analisis Mendalam (Celah yang Ditutup)

| # | Area & Lokasi | Kondisi Saat Ini | Risiko / Celah | Solusi |
| --- | --- | --- | --- | --- |
| 1 | `packages/auth/src/session.ts` (`getSession`) | Hanya memanggil `auth.api.getSession({ headers })` tanpa memeriksa `user.isActive` maupun status pegawai. | Pemanggil yang hanya mengandalkan `getSession()` tetap menerima sesi jika baris `Session` belum terhapus (mis. *race condition* atau perubahan status langsung). | Validasi `isActive` & status pegawai terhubung di dalam `getSession()`, kembalikan `null` bila tidak layak (*fail-closed*). |
| 2 | `packages/auth/src/index.ts` & `session.ts` (Anti-Drift & Auto-Heal) | `session.create.before` & `resolveActiveResetRecipient` hanya mengecek `isActive`; *auto-heal* di `getAuthContext`/`getUserProfile` hanya memfilter `deletedAt: null`. | Jika `User.isActive` tertinggal `true` padahal `Employee.status` sudah `RESIGNED`/`TERMINATED`, login masih lolos dan user baru ber-email sama bisa ter-taut (*auto-heal*) ke pegawai yang sudah keluar. | Terapkan helper tunggal `isUserAccountEligible()` di semua titik cek + tambahkan `status: { notIn: ["RESIGNED", "TERMINATED"] }` pada kueri *auto-heal*. |
| 3 | `apps/hris/src/server/services/offboarding/exit.service.ts` & `apps/sysmgmt/src/server/actions/user.actions.ts` | Menghapus `session` saat penonaktifan, tetapi **tidak** menghapus token reset kata sandi di tabel `core.verifications`. | Token reset yang diminta *sebelum* offboarding (berlaku 1 jam) tetap dapat dipakai di `POST /api/auth/reset-password` untuk mengubah hash kata sandi meski tidak bisa login. | Hapus `Verification` (`value: userId`, `identifier` diawali `"reset-password:"`) dalam transaksi `applyEmployeeExit` dan `toggleUserStatusAction(isActive: false)`. |
| 4 | `apps/hris/src/server/actions/profile.actions.ts`, `notification.actions.ts`, `apps/sysmgmt/src/server/actions/user.actions.ts` (`forceChangePasswordSysAction`) | Memakai `getSession()` tanpa `getAuthContext()` atau verifikasi `isActive`. | Tidak ada pengecekan lapis kedua untuk status aktif dan hak akses di level server action. | Gunakan `getAuthContext()` (atau helper terpusat yang memvalidasi akun aktif) di setiap action tersebut. |
| 5 | `apps/sysmgmt/src/server/actions/user.actions.ts` (`toggleUserStatusAction` & `resetUserPasswordAction`) | Admin IT/Super Admin di SysMgmt dapat mengaktifkan kembali (`isActive: true`) atau mereset kata sandi akun pegawai berstatus `RESIGNED`/`TERMINATED` maupun akun nonaktif. | Celah operasional: mantan pegawai bisa diaktifkan kembali dari SysMgmt tanpa reaktivasi kontrak/status di HRIS. | Tolak `toggleUserStatusAction(..., { isActive: true })` jika pegawai terkait berstatus `RESIGNED`/`TERMINATED`; tolak `resetUserPasswordAction` jika akun `isActive: false` atau pegawai `RESIGNED`/`TERMINATED`. |
| 6 | `apps/hris/public/sw.js` & `user-nav.tsx` / `login-client.tsx` | Service worker menyimpan shell `/timesheet` di Cache Storage tanpa pembersihan saat logout atau kembali ke `/login`. | Sisa HTML shell `/timesheet` dapat tetap tersimpan di browser perangkat bersama pasca-logout/offboarding. | Bersihkan entri `/timesheet` (atau cache dinamis halaman) dari `caches` saat `signOut` dan saat halaman `/login` dimuat. |

---

## Global Constraints & Quality Guard Wajib

1. **Bahasa & Tata Bahasa:** Seluruh pesan error ke pengguna memakai Bahasa Indonesia baku dan profesional (tidak membocorkan detail internal/stack trace).
2. **Satu Sumber Kebenaran:** Jangan menduplikasi daftar status offboarding atau logika kelayakan akun di beberapa tempat; pusatkan pada helper di `@pspk/auth`.
3. **Tanpa Breaking Change untuk Akun Non-Pegawai:** Akun sistem tanpa relasi `Employee` (mis. `superadmin@pspk.id`, `it.admin@pspk.id`) tetap diizinkan login dan mengakses sistem selama `user.isActive === true`.
4. **Pegawai Sedang Proses Offboarding Sebelum Tanggal Terakhir:** Pegawai dengan kasus offboarding aktif (`PENDING_MANAGER`, `PENDING_HR`, `IN_PROGRESS`, `PENDING_APPROVAL`, `APPROVED` sebelum `exitAppliedAt`) masih berstatus `ACTIVE`/`PROBATION`/`ON_LEAVE` dan `isActive: true`, sehingga **tetap harus bisa login** untuk mengisi serah terima dan *exit interview*. Penolakan hanya berlaku saat `isActive === false` atau `Employee.status` sudah `RESIGNED` / `TERMINATED`.
5. **Verifikasi Wajib per Akhir Task:** Cek *impact map* seluruh pemanggil, perbarui unit test terkait, lalu jalankan `pnpm typecheck`, `pnpm lint`, dan `pnpm exec vitest run` (serta `pnpm --filter @pspk/hris build` & `pnpm --filter @pspk/sysmgmt build` pada task final).

---

## Review Focus (Skenario Kritis yang Wajib Diuji)

1. **Pegawai `RESIGNED` / `TERMINATED` meski `User.isActive` sempat bernilai `true`:** Ditolak di `session.create.before`, `getSession()`, `getAuthContext()`, dan `resolveActiveResetRecipient()`.
2. **Akun administrator murni (`employee === null`, `isActive === true`):** Tetap lolos di `getSession()`, `getAuthContext()`, dan `session.create.before`.
3. **Pegawai yang sedang menjalani offboarding sebelum `exitAppliedAt` (`status: ACTIVE`, `isActive: true`):** Tetap bisa login dan mengakses `/resign-saya`.
4. **Token reset kata sandi yang dibuat sebelum offboarding:** Dihapus saat `applyEmployeeExit` maupun `toggleUserStatusAction(false)` sehingga tautan lama tidak lagi berlaku.
5. **Admin IT mencoba mengaktifkan ulang atau mereset password akun pegawai `RESIGNED`/`TERMINATED` di SysMgmt:** Ditolak dengan pesan yang mengarahkan ke reaktivasi resmi di HRIS.

---

## Peta Struktur Berkas

| Berkas | Aksi | Tanggung Jawab |
| --- | --- | --- |
| `packages/auth/src/account-guard.ts` | Create | Konstanta `OFFBOARDED_EMPLOYEE_STATUSES` dan helper murni `isUserAccountEligible(user)` |
| `packages/auth/src/index.ts` | Modify | Gunakan `isUserAccountEligible()` di `resolveActiveResetRecipient` & `databaseHooks.session.create.before` |
| `packages/auth/src/session.ts` | Modify | Perkuat `getSession()` agar memverifikasi kelayakan akun di DB; kecualikan `RESIGNED`/`TERMINATED` pada *auto-heal* `getAuthContext` & `getUserProfile` |
| `packages/auth/src/index.test.ts` & `packages/auth/src/session.test.ts` | Modify | Unit test untuk `isUserAccountEligible`, `getSession`, `session.create.before`, dan *auto-heal* |
| `apps/hris/src/server/services/offboarding/exit.service.ts` | Modify | Hapus token reset `Verification` milik user saat `applyEmployeeExit` |
| `apps/hris/src/server/services/offboarding/offboarding-flow.test.ts` | Modify | Tambah mock `verification.deleteMany` & uji penghapusan token reset saat exit |
| `apps/hris/src/server/actions/profile.actions.ts` | Modify | Pastikan `changePasswordAction`, `forceChangePasswordAction`, `uploadAvatarAction` memakai `getAuthContext` / cek `isActive` |
| `apps/hris/src/server/actions/notification.actions.ts` | Modify | Pastikan `getAuthUserId()` memverifikasi `getAuthContext()` |
| `apps/sysmgmt/src/server/actions/user.actions.ts` | Modify | Hapus token reset saat nonaktif; blokir reaktivasi/reset password untuk akun nonaktif atau pegawai `RESIGNED`/`TERMINATED`; cek `getAuthContext` di `forceChangePasswordSysAction` |
| `apps/sysmgmt/src/server/actions/user.actions.test.ts` & `force-password.actions.test.ts` | Modify | Tambah mock & unit test skenario proteksi SysMgmt |
| `apps/hris/public/sw.js`, `apps/hris/src/components/shell/user-nav.tsx`, `apps/hris/src/app/login/login-client.tsx`, `apps/hris/src/app/ganti-password-wajib/ganti-password-client.tsx` | Modify | Bersihkan cache `/timesheet` di Cache Storage saat logout dan saat halaman login dimuat |

---

## Rincian Task Pengerjaan (1 Task = 1 Respons)

### Task 1: Penegakan Status Aktif & Anti-Drift di `@pspk/auth`

**Files:**
- Create: `packages/auth/src/account-guard.ts`
- Modify: `packages/auth/src/index.ts`
- Modify: `packages/auth/src/session.ts`
- Test: `packages/auth/src/index.test.ts`, `packages/auth/src/session.test.ts`

**Interfaces:**
- Produces:
  - `OFFBOARDED_EMPLOYEE_STATUSES = ["RESIGNED", "TERMINATED"] as const`
  - `isUserAccountEligible(user: { isActive: boolean; employee?: { status?: string | null; deletedAt?: Date | null } | null } | null | undefined): boolean`

**Langkah:**
- [ ] **Step 1: Tulis unit test yang gagal terlebih dahulu** di `packages/auth/src/session.test.ts` dan `packages/auth/src/index.test.ts`:
  - `getSession` mengembalikan `null` bila `prisma.user.findUnique` mengembalikan `isActive: false` atau `employee.status: "RESIGNED"` / `"TERMINATED"`.
  - `getSession` tetap mengembalikan sesi untuk admin tanpa relasi `employee` (`employee: null`, `isActive: true`).
  - `getAuthContext` mengembalikan `null` bila `employee.status === "RESIGNED"` atau `"TERMINATED"` meski `isActive: true`.
  - `getAuthContext` & `getUserProfile` *auto-heal* menyertakan filter `status: { notIn: ["RESIGNED", "TERMINATED"] }`.
  - `databaseHooks.session.create.before` menolak user dengan `employee.status === "RESIGNED"` meski `isActive: true`.
- [ ] **Step 2: Jalankan test untuk memastikan gagal**
  - Run: `pnpm --filter @pspk/auth test`
- [ ] **Step 3: Buat `packages/auth/src/account-guard.ts` dan terapkan di `index.ts` & `session.ts`**
  - Di `account-guard.ts`: definisikan `OFFBOARDED_EMPLOYEE_STATUSES` dan `isUserAccountEligible()`. Jika `user` null/nonaktif -> `false`; jika `user.employee` ada (dan `deletedAt == null` atau memiliki status `RESIGNED`/`TERMINATED`) -> `false` bila `status` termasuk `OFFBOARDED_EMPLOYEE_STATUSES`.
  - Di `packages/auth/src/index.ts`: perbarui `resolveActiveResetRecipient` dan `databaseHooks.session.create.before` untuk `select: { isActive: true, employee: { select: { status: true, deletedAt: true } } }` dan panggil `isUserAccountEligible(dbUser)`.
  - Di `packages/auth/src/session.ts`:
    - Perbarui `getSession(headers)`: setelah mendapat `session` dari `auth.api.getSession({ headers })`, muat status user + employee minimal (`isActive`, `employee.status`, `employee.deletedAt`); jika `!isUserAccountEligible(...)`, kembalikan `null`. (Catatan: sesuaikan mock di `session.test.ts`.)
    - Perbarui `getAuthContext(userId)`: sertakan `employee: { select: { id: true, status: true, deletedAt: true } }`, cek `!isUserAccountEligible(user)`, serta kecualikan `status: { notIn: [...OFFBOARDED_EMPLOYEE_STATUSES] }` pada kueri *auto-heal*.
    - Perbarui `getUserProfile(userId)`: lakukan hal yang sama pada kueri *auto-heal* agar tidak menautkan ke pegawai yang sudah keluar.
- [ ] **Step 4: Quality Guard Task 1**
  - Cek pemanggil `getSession` di seluruh test agar tidak ada regresi mock, lalu jalankan:
  - `pnpm --filter @pspk/auth test && pnpm typecheck && pnpm lint`

---

### Task 2: Pencabutan Token Reset Password & Guard Server Action (`apps/hris`)

**Files:**
- Modify: `apps/hris/src/server/services/offboarding/exit.service.ts`
- Modify: `apps/hris/src/server/actions/profile.actions.ts`
- Modify: `apps/hris/src/server/actions/notification.actions.ts`
- Test: `apps/hris/src/server/services/offboarding/offboarding-flow.test.ts` (dan unit test action bila perlu)

**Interfaces:**
- Consumes: `getAuthContext`, `getSession` dari `@pspk/auth`

**Langkah:**
- [ ] **Step 1: Perbarui `offboarding-flow.test.ts`**
  - Tambahkan mock `verification: { deleteMany: vi.fn(...) }` di in-memory Prisma transaksi pada `offboarding-flow.test.ts` dan tambahkan assertion bahwa `applyEmployeeExit` memanggil `verification.deleteMany` untuk menghapus token `reset-password:` milik `userId`.
- [ ] **Step 2: Perbarui `applyEmployeeExit` di `exit.service.ts`**
  - Di dalam blok `if (employee.userId)` setelah `tx.session.deleteMany`, tambahkan:
    `await tx.verification.deleteMany({ where: { value: employee.userId, identifier: { startsWith: "reset-password:" } } });`
- [ ] **Step 3: Perketat Server Actions di `profile.actions.ts` dan `notification.actions.ts`**
  - Di `profile.actions.ts`: pada `changePasswordAction`, `forceChangePasswordAction`, dan `uploadAvatarAction`, setelah `getSession(reqHeaders)`, panggil `getAuthContext(session.user.id)` dan kembalikan error profesional bila `!authCtx`.
  - Di `notification.actions.ts`: di `getAuthUserId()`, tambahkan validasi `const authCtx = await getAuthContext(session.user.id); if (!authCtx) throw new Error("Sesi tidak valid");`.
- [ ] **Step 4: Quality Guard Task 2**
  - Jalankan `pnpm --filter @pspk/hris exec vitest run src/server/services/offboarding/offboarding-flow.test.ts` lalu `pnpm typecheck && pnpm lint`.

---

### Task 3: Penutupan Celah Operasional Manajemen Akun di SysMgmt (`apps/sysmgmt`)

**Files:**
- Modify: `apps/sysmgmt/src/server/actions/user.actions.ts`
- Test: `apps/sysmgmt/src/server/actions/user.actions.test.ts`, `apps/sysmgmt/src/server/actions/force-password.actions.test.ts`

**Interfaces:**
- Consumes: `OFFBOARDED_EMPLOYEE_STATUSES` dari `@pspk/auth` (atau pengecekan eksplisit `RESIGNED`/`TERMINATED`), `getAuthContext`

**Langkah:**
- [ ] **Step 1: Tulis unit test yang gagal di `user.actions.test.ts` & `force-password.actions.test.ts`**
  - `toggleUserStatusAction({ userId, isActive: true })` ditolak jika `targetUser.employee` berstatus `RESIGNED` atau `TERMINATED` (pesan jelas agar diaktifkan melalui menu Pegawai HRIS).
  - `toggleUserStatusAction({ userId, isActive: false })` memanggil `tx.verification.deleteMany` untuk token `reset-password:`.
  - `resetUserPasswordAction({ userId })` ditolak jika `targetUser.isActive === false` atau `targetUser.employee` berstatus `RESIGNED`/`TERMINATED`.
  - `forceChangePasswordSysAction` menolak user yang `getAuthContext` mengembalikan `null`.
- [ ] **Step 2: Jalankan test untuk memastikan gagal**
  - Run: `pnpm --filter @pspk/sysmgmt exec vitest run src/server/actions/user.actions.test.ts src/server/actions/force-password.actions.test.ts`
- [ ] **Step 3: Implementasi perbaikan di `apps/sysmgmt/src/server/actions/user.actions.ts`**
  - Pada `toggleUserStatusAction`: sertakan `employee: { select: { id: true, status: true, fullName: true } }` di `targetUser`. Saat `input.isActive === true` dan `targetUser.employee` berstatus `RESIGNED` atau `TERMINATED`, kembalikan `{ ok: false, error: ... }`. Saat `!input.isActive`, hapus juga `tx.verification.deleteMany({ where: { value: targetUser.id, identifier: { startsWith: "reset-password:" } } })`.
  - Pada `resetUserPasswordAction`: sertakan `employee: { select: { status: true } }` di `targetUser`. Tolak bila `!targetUser.isActive` atau `employee?.status` adalah `RESIGNED`/`TERMINATED`.
  - Pada `forceChangePasswordSysAction`: panggil `getAuthContext(session.user.id)` dan tolak bila `null`.
- [ ] **Step 4: Quality Guard Task 3**
  - Jalankan `pnpm --filter @pspk/sysmgmt test && pnpm typecheck && pnpm lint`.

---

### Task 4: Pembersihan Cache Client-Side / PWA & Verifikasi End-to-End

**Files:**
- Modify: `apps/hris/public/sw.js` (jika perlu pesan/versi cache baru)
- Create/Modify: `apps/hris/src/lib/pwa-cache-cleanup.ts` (helper kecil bersama untuk membersihkan cache `/timesheet` di browser)
- Modify: `apps/hris/src/components/shell/user-nav.tsx`, `apps/hris/src/app/login/login-client.tsx`, `apps/hris/src/app/ganti-password-wajib/ganti-password-client.tsx`

**Langkah:**
- [ ] **Step 1: Buat helper client `clearProtectedPwaCache()`** di `apps/hris/src/lib/pwa-cache-cleanup.ts`
  - Mengecek `typeof window !== "undefined" && "caches" in window`, lalu menghapus entri `"/timesheet"` dari seluruh cache `pspk-hris-cache-*` secara aman (`try/catch`, non-blocking).
- [ ] **Step 2: Panggil `clearProtectedPwaCache()` saat logout dan saat `/login` dimuat**
  - Di `user-nav.tsx` (`handleSignOut`), `ganti-password-client.tsx` (`handleSignOut`), dan `login-client.tsx` (`useEffect` saat mount).
  - Pastikan pembersihan ini tidak memengaruhi halaman `/offline` maupun aset statis publik (`/icons/*`, `/images/*`).
- [ ] **Step 3: Quality Guard & Verifikasi Menyeluruh Akhir**
  - Cek seluruh *impact map* di `packages/auth`, `apps/hris`, dan `apps/sysmgmt`.
  - Jalankan pemeriksaan penuh:
    - `pnpm typecheck`
    - `pnpm lint`
    - `pnpm test`
    - `pnpm --filter @pspk/hris build`
    - `pnpm --filter @pspk/sysmgmt build`
  - Catat hasil penting di `docs/DECISIONS.md` bila ada keputusan arsitektur baru.
