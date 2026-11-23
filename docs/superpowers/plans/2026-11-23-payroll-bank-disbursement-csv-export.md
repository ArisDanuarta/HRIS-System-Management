# Payroll Bank Disbursement CSV Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mengimplementasikan fitur ekspor payroll format CSV untuk Rekap Transfer Bank (Disbursement List) yang aman dari formula injection, rapi (preservasi digit rekening & UTF-8 BOM), berperforma tinggi (O(N) single-pass memory buffer), dan memiliki antarmuka dropdown responsif di portal HRIS PSPK.

**Architecture:**
- **Service Layer:** Memperbarui `generatePayrollBankExport` di `apps/hris/src/server/services/payroll.service.ts` agar mengambil relasi data lengkap (`bankAccountName`, `wageType`), mendekripsi rekening secara in-memory, menerapkan RFC 4180 dengan UTF-8 BOM (`\uFEFF`), memformat nominal transfer bulat (integer tanpa desimal), dan melindungi nomor rekening/NIP dari pemotongan digit Excel.
- **Server Action Layer:** Memperkuat `exportPayrollBankCsvAction` di `apps/hris/src/server/actions/payroll.actions.ts` dengan validasi peran (`isSuperAdmin || isAdminHr`), validasi status periode (`period.status !== "DRAFT"`), serta pencatatan audit log `writeAudit`.
- **UI Layer:** Mengganti tombol tunggal di `apps/hris/src/components/payroll/payroll-detail-view.tsx` dengan **Dropdown Aksi Ekspor** responsif yang mendukung pilihan *Rekap Payroll Resmi (Excel)* dan *Rekap Transfer Bank (CSV)* dengan touch-target ramah perangkat seluler (min 44px) dan state loading independen.

**Tech Stack:** Next.js 15 (App Router, Server Actions), React 19, TypeScript strict, Prisma ORM, Tailwind CSS, Lucide React, Vitest.

**Spec:** `AGENTS.md` (Bagian 7 RBAC, Bagian 8 Payroll, Bagian 9 Keamanan & Audit), `docs/HRIS_BACKLOG.md`.

## Global Constraints

- **Dilarang push / commit git otomatis:** Tidak menjalankan `git commit` atau `git push` tanpa instruksi eksplisit pengguna.
- **Otorisasi selalu di server:** Verifikasi session, role (`admin_hr` atau `super_admin`), dan status periode di server action.
- **Data sensitif tidak boleh masuk log:** Rekening bank dan NIP tidak boleh dicatat ke dalam log aplikasi atau audit log.
- **Performa O(N):** Pemrosesan CSV wajib streaming/in-memory array join satu lintasan (single-pass) tanpa query N+1.
- **Responsif:** Tampilan dropdown dan tombol aksi wajib fleksibel pada layar ponsel (<640px), tablet (640-1024px), maupun desktop.

## Review Focus

1. **Preservasi Nomor Rekening Bank & NIP:** Nomor rekening berawalan `0` (misal BCA `014...`) atau berjumlah >15 digit tidak boleh berubah menjadi notasi ilmiah (`1.23E+15`) atau terpotong saat dibuka di Microsoft Excel.
2. **Encoding UTF-8 BOM:** File CSV wajib diawali byte marker `\uFEFF` agar Microsoft Excel di Windows membaca huruf, karakter, dan spasi dengan benar tanpa *mojibake*.
3. **Pencegahan Formula Injection:** String teks yang berawalan `=, +, -, @, \t, \r` wajib di-escape dengan tanda petik tunggal (`'`).
4. **Proteksi Periode Draf:** Percobaan ekspor pada periode berstatus `DRAFT` wajib ditolak di level server dengan pesan ramah.
5. **Responsivitas Antarmuka:** Dropdown ekspor tidak boleh terpotong (*clipped*) oleh kontainer overflow pada layar seluler.

---

## Tasks

### Task 1: Standarisasi Layanan CSV Bank Disbursement (`generatePayrollBankExport`)

**Files:**
- Modify: `apps/hris/src/server/services/payroll.service.ts:655-738`
- Test: `apps/hris/src/server/services/payroll-bank-export.test.ts`

**Interfaces:**
- Consumes: `prisma.payrollPeriod.findUnique`, `decryptField` dari `@pspk/shared`, `sanitizeCsvField` dari `@pspk/shared`.
- Produces: `generatePayrollBankExport(periodId: string) => Promise<{ filename: string; csvContent: string }>`

- [x] **Step 1: Tulis unit test untuk verifikasi format CSV transfer perbankan**

Buat file `apps/hris/src/server/services/payroll-bank-export.test.ts` dengan skenario:
1. Menghasilkan CSV dengan awalan UTF-8 BOM (`\uFEFF`).
2. Kolom header mencakup: `No`, `NIP`, `Nama Pegawai`, `Nama Bank`, `Nomor Rekening`, `Atas Nama Rekening`, `Nominal Transfer (Rp)`, `Keterangan`.
3. Nomor rekening berawalan `0` didekripsi dan diformat agar aman dari truncation Excel (`\t` prefix atau formula text preservation).
4. Nominal transfer berupa angka bulat murni (contoh: `10600000`).
5. Menolak jika periode tidak ditemukan.

- [x] **Step 2: Jalankan unit test untuk memastikan kegagalan awal (RED)**

Run: `pnpm test run apps/hris/src/server/services/payroll-bank-export.test.ts`
Expected: FAIL (karena kolom `bankAccountName` belum dimasukkan dan BOM belum ada di implementasi saat ini).

- [x] **Step 3: Perbarui fungsi `generatePayrollBankExport` di `apps/hris/src/server/services/payroll.service.ts`**

Pembaruan yang dilakukan:
1. Tambahkan `bankAccountName: true` pada include `employee` query payslip.
2. Terapkan prefix UTF-8 BOM `\uFEFF` pada awal file CSV.
3. Susun kolom data terstandarisasi:
   - `No`
   - `NIP` (`p.employee.employeeNo`)
   - `Nama Pegawai` (`p.employee.fullName`)
   - `Nama Bank` (`p.employee.bankName || "-"`)
   - `Nomor Rekening` (rekening hasil dekripsi, dibungkus sebagai teks agar angka 0 di depan tetap utuh)
   - `Atas Nama Rekening` (`p.employee.bankAccountName || p.employee.fullName`)
   - `Nominal Transfer (Rp)` (`Math.round(Number(p.netAmount))`)
   - `Keterangan` (`Payroll PSPK [Bulan] [Tahun] - [NIP]`)
4. Gabungkan baris dengan CRLF `\r\n`.

- [x] **Step 4: Jalankan kembali unit test untuk verifikasi kelulusan (GREEN)**

Run: `pnpm test run apps/hris/src/server/services/payroll-bank-export.test.ts`
Expected: PASS seluruh tes.

---

### Task 2: Penguatan Server Action & Validasi Status Siklus (`exportPayrollBankCsvAction`)

**Files:**
- Modify: `apps/hris/src/server/actions/payroll.actions.ts:600-642`

**Interfaces:**
- Consumes: `getActorInfo`, `prisma.payrollPeriod.findUnique`, `generatePayrollBankExport`, `writeAudit`.
- Produces: `exportPayrollBankCsvAction(input: { periodId: string }) => Promise<{ ok: true; filename: string; csvContent: string } | { ok: false; error: string }>`

- [x] **Step 1: Periksa status periode sebelum mengekspor data perbankan**

Tambahkan pengecekan status periode di dalam `exportPayrollBankCsvAction`:
```typescript
const period = await prisma.payrollPeriod.findUnique({
  where: { id: input.periodId },
  select: { status: true, year: true, month: true },
});

if (!period) {
  return { ok: false as const, error: "Periode penggajian tidak ditemukan." };
}

if (period.status === "DRAFT") {
  return {
    ok: false as const,
    error: "Periode berstatus Draf belum dapat diekspor. Silakan lakukan kalkulasi payroll terlebih dahulu.",
  };
}
```

- [x] **Step 2: Lengkapi pencatatan Audit Log dengan detail format**

Pastikan `writeAudit` mencatat:
```typescript
await writeAudit({
  actorUserId: actor.userId,
  actorEmail: actor.email,
  app: "hris",
  action: "EXPORT",
  entityType: "PayrollPeriod",
  entityId: input.periodId,
  after: { filename, format: "csv", exportType: "bank_disbursement" },
  ip: actor.ip,
  userAgent: actor.userAgent,
});
```

- [x] **Step 3: Uji verifikasi typecheck pada file actions**

Run: `pnpm --filter @pspk/hris typecheck`
Expected: Exit code 0 tanpa error tipe data.

---

### Task 3: Pembaruan Antarmuka Dropdown Ekspor Responsif (`PayrollDetailView`)

**Files:**
- Modify: `apps/hris/src/components/payroll/payroll-detail-view.tsx`

**Interfaces:**
- Consumes: `exportPayrollExcelAction`, `exportPayrollBankCsvAction` dari `@/server/actions/payroll.actions`.
- Produces: Komponen antarmuka dropdown ekspor yang ramah ponsel/tablet dengan penanganan download Blob client-side.

- [x] **Step 1: Buat state handler untuk ekspor CSV di `PayrollDetailView`**

Implementasikan fungsi unduh file CSV:
```typescript
const handleExportCsv = async () => {
  setIsExportOpen(false);
  setActionError(null);
  setIsExportingCsv(true);
  try {
    const res = await exportPayrollBankCsvAction({ periodId: period.id });
    if (!res.ok) {
      setActionError(res.error);
      return;
    }

    const blob = new Blob([res.csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", res.filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  } catch {
    setActionError("Terjadi kesalahan saat mengunduh berkas CSV.");
  } finally {
    setIsExportingCsv(false);
  }
};
```

- [x] **Step 2: Rancang antarmuka Dropdown Ekspor Responsif**

Gantikan tombol ekspor tunggal dengan komponen dropdown yang memiliki spesifikasi:
1. **Tombol Pemicu (Trigger Button):**
   - Menampilkan label `"Ekspor Payroll"` dengan ikon `Download` dan `ChevronDown`.
   - Menampilkan spinner jika salah satu proses unduh (`isExportingExcel` atau `isExportingCsv`) sedang berjalan.
   - Kelas styling responsif: `w-full sm:w-auto` dengan padding sentuh optimal (`min-h-[40px]`).
2. **Menu Dropdown Popover:**
   - Dropdown diletakkan secara presisi dengan penutup otomatis saat klik di luar (*click outside listener*).
   - Opsi 1: **Rekap Payroll Resmi (.xlsx)**
     - Ikon: `FileSpreadsheet` (hijau emerald).
     - Subtitle: *3 Sheet: Bank, Ledger Gaji, & Summary*.
   - Opsi 2: **Rekap Transfer Bank (.csv)**
     - Ikon: `CreditCard` atau `FileText` (biru navy).
     - Subtitle: *Format kliring siap diajukan ke bank*.
3. **Optimasi Responsif:**
   - Menggunakan `right-0 sm:right-auto sm:left-0` atau positioning cerdas agar dropdown tidak terpotong tepi layar pada resolusi HP (<640px).

- [x] **Step 3: Uji verifikasi lint & typecheck pada komponen UI**

Run: `pnpm --filter @pspk/hris lint` dan `pnpm --filter @pspk/hris typecheck`
Expected: Exit code 0 tanpa error.

---

### Task 4: Verifikasi Menyeluruh & Testing E2E

**Files:**
- Verify: Seluruh file yang diubah dan ditambahkan.

- [x] **Step 1: Jalankan seluruh suite pengujian modul payroll**

Run: `pnpm test run apps/hris/src/lib/payroll-export.test.ts apps/hris/src/server/services/payroll-bank-export.test.ts apps/hris/src/server/actions/payroll-export.actions.test.ts`
Expected: PASS semua suite pengujian.

- [x] **Step 2: Jalankan Typecheck dan Lint Monorepo**

Run: `pnpm typecheck` dan `pnpm lint`
Expected: Clean pass tanpa error.

- [x] **Step 3: Verifikasi responsivitas & alur kerja UI di browser**

Verifikasi visual bahwa:
1. Tombol ekspor tersembunyi saat periode `DRAFT`, dan muncul saat periode `CALCULATED`/`APPROVED`/`PUBLISHED`/`LOCKED`.
2. Klik tombol membuka dropdown dengan pilihan Excel dan CSV.
3. Klik CSV mengunduh berkas `.csv` dengan header, nomor rekening utuh, dan nominal numerik yang rapi.
4. Klik Excel mengunduh berkas `.xlsx` seperti semula tanpa regresi.

---

## Execution Note
Sesuai arahan pengguna (*"eksekusi 1 respon 1 task"*), pengerjaan akan dilakukan secara bertahap dimulai setelah rencana implementasi ini disetujui.
