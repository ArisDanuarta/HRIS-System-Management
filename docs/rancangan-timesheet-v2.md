# Rancangan Timesheet v2: Input Langsung di Web/PWA

**Proyek:** `hris_system_management` (`packages/db`, `packages/rbac`, `apps/hris`, `apps/sysmgmt`)
**Tanggal:** 30 November 2026
**Status:** Disetujui untuk implementasi bertahap (1 Tahap = 1 Respon).  
**Dasar:** `analisis-fitur-timesheet.md` (temuan TS-01 s/d TS-10) dan `hris.prisma` saat ini.

---

## 1. Tujuan & Prinsip

**Tujuan.** Mengganti pola *Spreadsheet-Link* dengan pencatatan jam kerja langsung di sistem, sehingga pencatatan, pengajuan, persetujuan, dan payroll berada dalam satu sumber data.

**Prinsip desain**
1. **Satu sumber kebenaran.** Total jam selalu dihitung server dari entri. Tidak ada angka jam yang diketik manual saat pengajuan.
2. **Catat sekarang, rangkum belakangan.** Entri dibuat sepanjang hari. Hari yang sudah lewat otomatis terangkum.
3. **Terkunci setelah diajukan.** Entri yang sudah masuk pengajuan tidak bisa diubah diam-diam. Perubahan hanya lewat alur revisi dan tercatat.
4. **Satu pengajuan aktif per pegawai per periode.** Dijaga di level database, bukan hanya di UI.
5. **Keamanan di server.** Setiap action memeriksa modul aktif, izin, dan jenis kontrak.
6. **Mobile-first.** Form harian harus bisa diisi cepat dari HP (PWA), termasuk saat sinyal buruk.

**Di luar cakupan (non-goals):** pelacakan lokasi/GPS, screenshot otomatis, integrasi tool eksternal (Jira, dll), dan penggunaan timesheet oleh pegawai `MONTHLY`.

---

## 2. Glosarium

| Istilah | Arti |
| :--- | :--- |
| **Entri** | Satu blok kerja: tanggal, jam, deskripsi, lampiran opsional. |
| **Hari** | Kumpulan entri pada `workDate` yang sama. Tidak punya tabel sendiri, dihitung dari entri. |
| **Periode cutoff** | Rentang tanggal yang dihitung untuk satu payroll bulanan. |
| **Pengajuan** | Paket entri satu periode yang dikirim ke satu atau lebih atasan. |
| **Penilai (reviewer)** | Atasan/lead yang ditunjuk pada pengajuan. |

---

## 3. Keputusan Desain & Asumsi

Asumsi di bawah dipakai sebagai default sampai dikonfirmasi (lihat bagian 15).

| Kode | Keputusan default |
| :--- | :--- |
| D1 | Jam diinput sebagai **jam mulai–selesai**. Alternatif "isi durasi saja" tersedia. |
| D2 | Periode cutoff **tanggal 21 bulan lalu s/d tanggal 20 bulan berjalan**, dinamai menurut bulan akhir (periode berakhir 20 Nov = payroll November). Tanggal cutoff dapat diatur di System Management. |
| D3 | Isi mundur diizinkan sampai **H-2**. Lebih lama dari itu wajib alasan, ditandai "terlambat" untuk penilai. |
| D4 | Semua penilai melihat **semua** entri pengajuan (v1). Pembagian per proyek ditunda ke fase 4. |
| D5 | Pembulatan upah dilakukan **sekali** pada total periode: `round(totalMinutes / 60 * hourlyRate)`. |
| D6 | Kerja yang melewati tengah malam **dipecah menjadi dua entri** (satu per tanggal). |
| D7 | Maksimal **24 jam per hari** per pegawai (jumlah semua entri). |
| D8 | Koreksi jam oleh HR setelah ACC dilakukan lewat **penyesuaian terdokumentasi** di payroll, bukan menimpa entri. |

---

## 4. Aturan Bisnis

**Entri**
- **BR-01** Hanya pegawai dengan kontrak aktif `wageType = HOURLY` yang boleh membuat entri.
- **BR-02** `workDate` tidak boleh di masa depan berdasarkan kalender lokal pegawai (client mengirimkan IANA timezone perangkat, divalidasi server & dibatasi aman maksimal `UTC+9` / fallback standar kantor `Asia/Jakarta` WIB).
- **BR-03** Dengan jam mulai–selesai: `endMinute > startMinute`, tidak melewati tengah malam (lihat D6).
- **BR-04** Rentang waktu entri milik pegawai yang sama pada tanggal yang sama **tidak boleh tumpang tindih**.
- **BR-05** Total durasi per hari ≤ 1440 menit.
- **BR-06** Deskripsi wajib, minimal 5 karakter, maksimal 2000.
- **BR-07** Entri dengan `workDate` lebih tua dari `backdateDays` (diukur terhadap tanggal hari ini di timezone lokal pegawai tervalidasi) wajib `lateReason` dan ditandai `isLate`.
- **BR-08** Entri boleh diubah atau dihapus hanya jika `submissionId` kosong, atau pengajuannya berstatus `REVISION_REQUESTED`.
- **BR-09** Entri baru tidak boleh berada di tanggal yang sudah tercakup pengajuan aktif lain milik pegawai tersebut, **kecuali** pengajuan aktif pada periode itu berstatus `REVISION_REQUESTED` (memungkinkan menambah entri yang terlupa saat revisi).

**Pengajuan**
- **BR-10** Periode dipilih dari daftar periode yang valid (dihitung dari setting cutoff), bukan input tanggal bebas.
- **BR-11** Hanya satu pengajuan aktif (`PENDING`, `IN_REVIEW`, `REVISION_REQUESTED`, `APPROVED`) per `(employeeId, periodYear, periodMonth)`.
- **BR-12** Pengajuan butuh minimal 1 entri pada periode dan 1 penilai.
- **BR-13** Penilai harus `ACTIVE`, bukan diri sendiri, dan memiliki izin `hris.timesheet.review:team`.
- **BR-14** Saat diajukan, semua entri aktif dalam rentang periode terikat ke pengajuan (`submissionId`) dan `totalMinutes` di-snapshot.
- **BR-15** `totalHours = round(totalMinutes / 60, 2)` disimpan untuk kompatibilitas payroll lama.

**Persetujuan**
- **BR-16** Keputusan penilai: `APPROVE`, `REQUEST_REVISION`, atau `REJECT`. `REQUEST_REVISION` dan `REJECT` wajib catatan minimal 5 karakter.
- **BR-17** Status pengajuan dievaluasi setiap ada keputusan (urutan prioritas):
  1. Ada penilai `REJECTED` → `REJECTED` (final, entri dilepas dari pengajuan).
  2. Ada penilai `REVISION_REQUESTED` → `REVISION_REQUESTED`.
  3. Semua `APPROVED` → `APPROVED` dan `approvedAt = now`.
  4. Selain itu → `IN_REVIEW`.
- **BR-18** Saat pegawai mengajukan ulang (resubmit) setelah revisi: semua status penilai kembali `PENDING`, `revisionCount` bertambah, entri dikunci lagi, `totalMinutes` dihitung ulang.
- **BR-19** Pengajuan dapat **ditarik kembali** (`WITHDRAWN`) selama belum ada penilai yang mulai review. Entri dilepas dan bisa diedit lagi.
- **BR-20** Keputusan tidak boleh diubah setelah pengajuan `APPROVED` dan tertaut ke `PayrollPeriod` berstatus `PUBLISHED` atau `LOCKED`.
- **BR-21** Setiap perubahan status dan keputusan dicatat di `TimesheetReviewEvent` dan `core.audit_logs`.

---

## 5. Model Data (Prisma)

### 5.1 Perubahan enum

```prisma
enum TimesheetStatus {
  PENDING
  IN_REVIEW
  APPROVED
  REVISION_REQUESTED
  REJECTED
  WITHDRAWN        // baru

  @@schema("hris")
}

enum ReviewerStatus {
  PENDING
  IN_REVIEW
  APPROVED
  REVISION_REQUESTED   // baru
  REJECTED

  @@schema("hris")
}

enum TimesheetSource {   // baru
  SPREADSHEET   // data lama
  ENTRY         // data baru

  @@schema("hris")
}

enum TimesheetAttachmentType {   // baru
  FILE
  IMAGE
  LINK

  @@schema("hris")
}

enum TimesheetEventAction {   // baru
  SUBMITTED
  REVIEW_STARTED
  APPROVED
  REVISION_REQUESTED
  REJECTED
  RESUBMITTED
  WITHDRAWN
  HR_ADJUSTED

  @@schema("hris")
}
```

### 5.2 Tabel baru

```prisma
model TimesheetEntry {
  id             String   @id @default(uuid())
  employeeId     String   @map("employee_id")
  workDate       DateTime @map("work_date") @db.Date
  startMinute    Int?     @map("start_minute")   // menit sejak 00:00, null jika mode durasi
  endMinute      Int?     @map("end_minute")
  durationMinutes Int     @map("duration_minutes")
  description    String   @db.Text
  projectTag     String?  @map("project_tag")
  isLate         Boolean  @default(false) @map("is_late")
  lateReason     String?  @map("late_reason")
  submissionId   String?  @map("submission_id")
  clientId       String?  @map("client_id")      // idempotency key dari PWA offline
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt      DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)

  employee    Employee                    @relation(fields: [employeeId], references: [id], onDelete: Cascade)
  submission  TimesheetSubmission?        @relation(fields: [submissionId], references: [id], onDelete: SetNull)
  attachments TimesheetEntryAttachment[]

  @@unique([employeeId, clientId])
  @@index([employeeId, workDate])
  @@index([submissionId])
  @@map("timesheet_entries")
  @@schema("hris")
}

model TimesheetEntryAttachment {
  id         String                  @id @default(uuid())
  entryId    String                  @map("entry_id")
  type       TimesheetAttachmentType
  storageKey String?                 @map("storage_key")
  url        String?
  fileName   String?                 @map("file_name")
  mimeType   String?                 @map("mime_type")
  sizeBytes  Int?                    @map("size_bytes")
  sha256     String?
  createdAt  DateTime                @default(now()) @map("created_at") @db.Timestamptz(6)

  entry TimesheetEntry @relation(fields: [entryId], references: [id], onDelete: Cascade)

  @@index([entryId])
  @@map("timesheet_entry_attachments")
  @@schema("hris")
}

model TimesheetReviewEvent {
  id           String               @id @default(uuid())
  submissionId String               @map("submission_id")
  actorId      String               @map("actor_id")      // Employee.id
  action       TimesheetEventAction
  notes        String?
  dayNotes     Json?                @map("day_notes")     // [{ date: "2026-11-03", note: "..." }]
  meta         Json?                                       // mis. { fromHours, toHours } untuk HR_ADJUSTED
  createdAt    DateTime             @default(now()) @map("created_at") @db.Timestamptz(6)

  submission TimesheetSubmission @relation(fields: [submissionId], references: [id], onDelete: Cascade)

  @@index([submissionId, createdAt])
  @@map("timesheet_review_events")
  @@schema("hris")
}
```

### 5.3 Perubahan tabel yang ada

**`TimesheetSubmission`**

| Perubahan | Keterangan |
| :--- | :--- |
| `+ source TimesheetSource @default(ENTRY)` | Data lama di-backfill ke `SPREADSHEET`. |
| `+ periodStart DateTime @db.Date`, `+ periodEnd DateTime @db.Date` | Rentang cutoff yang di-snapshot. Nullable untuk data lama. |
| `+ totalMinutes Int?` | Snapshot dari penjumlahan entri. |
| `+ revisionCount Int @default(0)` | Jumlah pengajuan ulang. |
| `spreadsheetUrl` → nullable | Wajib hanya untuk `source = SPREADSHEET`. |
| `+ entries TimesheetEntry[]`, `+ events TimesheetReviewEvent[]` | Relasi baru. |
| `periodMonth` / `periodYear` | Tetap, kini berarti **bulan payroll** (bulan akhir periode). |

**`TimesheetReviewer`:** `reviewedAt` dan `actionAt` digabung menjadi satu kolom `actionAt` (hindari TS-09). `reviewedAt` dihapus setelah backfill.

**`Payslip`**

| Perubahan | Keterangan |
| :--- | :--- |
| `+ timesheetSubmissionId String?` | Tautan ke pengajuan sumber. |
| `+ hoursAdjusted Boolean @default(false)` | Penanda override HR. |
| `+ originalTotalHours Decimal? @db.Decimal(8,2)` | Jam sebelum penyesuaian. |
| `+ hoursAdjustmentNote String?` | Alasan penyesuaian. |
| `timesheetKey` | Tetap untuk lampiran manual HR dan data lama. |

### 5.4 Constraint tambahan (migrasi SQL manual)

```sql
-- Satu pengajuan aktif per pegawai per bulan payroll (khusus data baru)
CREATE UNIQUE INDEX timesheet_submissions_one_active_per_period
ON hris.timesheet_submissions (employee_id, period_year, period_month)
WHERE source = 'ENTRY'
  AND status IN ('PENDING','IN_REVIEW','REVISION_REQUESTED','APPROVED');

-- Validasi dasar entri
ALTER TABLE hris.timesheet_entries
  ADD CONSTRAINT timesheet_entries_duration_chk
  CHECK (duration_minutes > 0 AND duration_minutes <= 1440);

ALTER TABLE hris.timesheet_entries
  ADD CONSTRAINT timesheet_entries_range_chk
  CHECK (
    (start_minute IS NULL AND end_minute IS NULL)
    OR (start_minute >= 0 AND end_minute <= 1440 AND end_minute > start_minute
        AND duration_minutes = end_minute - start_minute)
  );
```

Pengecekan tumpang tindih dan batas 24 jam per hari dilakukan di server dalam transaksi. Opsional: exclusion constraint `btree_gist` jika ingin dijaga mutlak di database.

### 5.5 Setting baru (`core.system_settings`)

| Key | Default | Keterangan |
| :--- | :--- | :--- |
| `timesheet.cutoff_day` | `20` | Hari terakhir periode (1–28, aman untuk Februari dengan clamping tanggal akhir bulan). |
| `timesheet.backdate_days` | `2` | Batas isi mundur tanpa alasan. |
| `timesheet.max_attachments_per_entry` | `5` | Batas jumlah lampiran per entri. |
| `timesheet.max_attachment_mb` | `10` | Batas ukuran per lampiran (MB). |
| `timesheet.timezone` | `Asia/Jakarta` | Standar zona waktu organisasi (WIB) untuk cutoff, payroll, cron, & audit. |

Perubahan cutoff hanya berlaku untuk periode berikutnya, karena pengajuan menyimpan `periodStart` dan `periodEnd`.

---

## 6. Perhitungan Periode

Semua perhitungan memakai **tanggal murni** (`YYYY-MM-DD`), bukan `Date` dengan zona waktu, supaya tidak bergeser.

```ts
// packages/db/src/timesheet-period.ts (usulan)
export type TimesheetPeriod = {
  payrollYear: number;
  payrollMonth: number; // 1-12, bulan akhir periode
  start: string;        // YYYY-MM-DD
  end: string;          // YYYY-MM-DD
};

export function getTimesheetPeriod(
  payrollYear: number,
  payrollMonth: number,
  cutoffDay: number, // 1-28
): TimesheetPeriod {
  const pad = (n: number) => String(n).padStart(2, "0");
  const prevMonth = payrollMonth === 1 ? 12 : payrollMonth - 1;
  const prevYear = payrollMonth === 1 ? payrollYear - 1 : payrollYear;

  const daysInPrevMonth = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
  const daysInEndMonth = new Date(Date.UTC(payrollYear, payrollMonth, 0)).getUTCDate();

  // Hitung tanggal cutoff bulan lalu (di-clamp ke akhir bulan, mis. Feb 28/29), lalu tambah 1 hari.
  const prevCutoff = Math.min(cutoffDay, daysInPrevMonth);
  const startDate = new Date(Date.UTC(prevYear, prevMonth - 1, prevCutoff + 1));
  const start = `${startDate.getUTCFullYear()}-${pad(startDate.getUTCMonth() + 1)}-${pad(startDate.getUTCDate())}`;
  const end = `${payrollYear}-${pad(payrollMonth)}-${pad(Math.min(cutoffDay, daysInEndMonth))}`;
  return { payrollYear, payrollMonth, start, end };
}
```

Contoh: `getTimesheetPeriod(2026, 11, 20)` menghasilkan `2026-10-21` s/d `2026-11-20`.

---

## 7. State Machine

```
(entri tanpa submission)
        │ Ajukan
        ▼
     PENDING ──Tarik kembali──▶ WITHDRAWN (entri dilepas)
        │ penilai mulai review
        ▼
    IN_REVIEW ──┬─ semua APPROVED ───────────▶ APPROVED
                ├─ ada REVISION_REQUESTED ───▶ REVISION_REQUESTED ──Ajukan ulang──▶ PENDING
                └─ ada REJECTED ─────────────▶ REJECTED (final, entri dilepas)
```

Status `APPROVED` dikunci begitu payroll periode terkait `PUBLISHED` atau `LOCKED` (BR-20).

---

## 8. Server Layer

### 8.1 Guard bersama

Semua action dan query timesheet memakai satu helper agar tidak ada yang terlewat (TS-04):

```ts
requireTimesheetContext({ permission, requireHourly?: boolean })
// 1. isModuleActive(flags, "timesheet")
// 2. assertCan(ctx, permission)
// 3. jika requireHourly: kontrak aktif wageType === "HOURLY"
```

### 8.2 Actions (`apps/hris/src/server/actions/timesheet.actions.ts`)

| Action | Izin | Ringkasan |
| :--- | :--- | :--- |
| `createTimesheetEntryAction` | `create:own` + HOURLY | Validasi BR-02 s/d BR-09, simpan entri dan tautan. Idempoten via `clientId`. |
| `updateTimesheetEntryAction` | `create:own` + HOURLY | Hanya entri milik sendiri yang belum terkunci (BR-08). |
| `deleteTimesheetEntryAction` | `create:own` + HOURLY | Sama seperti update, plus hapus file di storage. |
| `submitTimesheetAction` | `create:own` + HOURLY | Buat pengajuan dari entri periode, snapshot total, buat penilai, kirim notifikasi. |
| `resubmitTimesheetAction` | `create:own` + HOURLY | Hanya status `REVISION_REQUESTED`. Reset penilai, hitung ulang total. |
| `withdrawTimesheetAction` | `create:own` + HOURLY | Hanya `PENDING` tanpa penilai aktif. |
| `startTimesheetReviewAction` | `review:team` | Penilai ke `IN_REVIEW`, pengajuan ke `IN_REVIEW`. |
| `submitReviewDecisionAction` | `review:team` | Keputusan + evaluasi BR-17 + guard BR-20 + event log. |

Upload lampiran lewat route handler `POST /api/timesheet/attachments` (multipart), bukan server action, agar mendukung file besar dan antrean offline.

### 8.3 Queries (`timesheet.queries.ts`)

| Query | Untuk |
| :--- | :--- |
| `getTimesheetDaySummaries(employeeId, start, end)` | Daftar hari dengan total menit dan jumlah entri (tab Riwayat). |
| `getTimesheetEntriesByDate(employeeId, date)` | Entri satu hari (dropdown rincian dan tab Hari Ini). |
| `getTimesheetPeriodPreview(employeeId, period)` | Total jam, hari terisi, hari kerja kosong, entri terlambat. |
| `getTimesheetSubmissionsByEmployee(employeeId)` | Tab Pengajuan. |
| `getTimesheetSubmissionDetail(id, viewer)` | Detail + entri per hari + event. Otorisasi: pemilik, penilai, HR. |
| `getTimesheetSubmissionsForReviewer(employeeId)` | Antrean penilai. |
| `getTimesheetOrganizationOverview(filters)` | Monitoring HR (`read:all`). |
| `getMissingTimesheets(period)` | Pegawai HOURLY yang belum mengajukan. |
| `getEligibleReviewers(employeeId)` | **Hanya** pegawai ACTIVE dengan izin `review:team` (TS-03). Default `managerId`. |
| `getTimesheetValidationForPayroll(year, month, kind)` | Deterministik: satu pengajuan per pegawai, `REGULAR` saja (TS-02, TS-08). |

---

## 9. Antarmuka (UI/UX)

### 9.1 `/timesheet` (Staf HOURLY) dengan tiga tab

**Tab Hari Ini**
- Form cepat di atas: jam mulai, jam selesai (atau durasi), deskripsi, kategori (opsional), lampiran (opsional).
- Daftar entri hari ini dengan total berjalan, misalnya "Hari ini: 5j 30m".
- Aksi: edit, hapus, "salin dari kemarin".
- Opsi timer mulai/berhenti yang mengisi jam mulai otomatis (fase 4).

**Tab Riwayat**
- Daftar hari dalam periode berjalan, dikelompokkan per hari: tanggal, total jam, jumlah entri, badge "terlambat" bila ada.
- Tekan satu hari untuk membuka dropdown rincian entri (jam, deskripsi, lampiran).
- Di atas: bar progres periode ("86 jam, 14 dari 23 hari kerja terisi") dan tombol **Ajukan Timesheet**.
- Entri yang sudah terkunci diberi ikon kunci. Hari yang ditandai atasan saat revisi diberi sorotan.

**Tab Pengajuan**
- Daftar pengajuan dengan status, penilai, dan jejak waktu.
- Detail menampilkan semua hari, catatan penilai, dan timeline event.

### 9.2 Modal/halaman "Ajukan Timesheet"
1. **Nama timesheet** (otomatis: "Timesheet Nov 2026", bisa diubah).
2. **Periode** (dropdown dari daftar periode valid; menampilkan "21 Okt – 20 Nov 2026").
3. **Pratinjau**: total jam, hari terisi, hari kerja kosong, jumlah entri terlambat.
4. **Atasan/lead** (multi-pilih; hanya pemilik izin `review:team`; default atasan langsung).
5. **Deskripsi** ringkasan (opsional, maks 1000).
6. Tombol **Kirim**. Setelah itu entri terkunci dan penilai diberi notifikasi.

### 9.3 `/timesheet/persetujuan` (Manajer, Admin HR, Super Admin)

Tab: **Butuh Review**, **Riwayat Review**, dan **Monitoring Organisasi** (hanya `read:all`).

Halaman detail `/timesheet/persetujuan/[submissionId]` (menggantikan modal besar):
- Header: nama, pegawai, periode, total jam, status per penilai.
- Grafik batang jam per hari dan kalender ringkas.
- Daftar per hari yang bisa dibuka, dengan lampiran dan badge terlambat.
- Catatan per hari (opsional) dan catatan umum.
- Tombol **Setujui**, **Minta Revisi**, **Tolak** (dua terakhir dengan konfirmasi dan catatan wajib).
- Timeline event di sisi kanan.

**Monitoring Organisasi:** tabel semua pengajuan (filter periode, status, divisi, penilai), daftar "belum mengajukan", dan indikator penilai yang menahan persetujuan. Badge sidebar Admin HR dan halaman ini memakai query yang sama agar angkanya konsisten (TS-01).

### 9.4 Standar UX, Responsif, Performa, dan Micro-interaction

Bagian ini wajib dipenuhi di setiap fase yang menyentuh UI. Semua poin menjadi kriteria selesai, bukan sekadar saran.

**A. Responsif (mobile-first)**
- Titik uji lebar: 360, 390, 768, 1024, 1440 px. Tidak boleh ada scroll horizontal pada halaman.
- Mobile: form entri tampil sebagai *bottom sheet* atau kartu menempel di atas daftar, dengan tombol simpan mudah dijangkau ibu jari. Tabel berubah menjadi kartu.
- Area sentuh minimal 44×44 px. Input jam memakai kontrol native (`type="time"`) di perangkat sentuh, dan `inputmode` yang tepat untuk durasi.
- Hormati *safe-area inset* (notch dan bar bawah) saat dipasang sebagai PWA.
- Halaman review atasan: di desktop dua kolom (detail dan timeline), di mobile satu kolom dengan timeline di bawah.

**B. Performa**
- Daftar dan halaman memakai Server Components. Komponen interaktif (form, accordion) saja yang `"use client"`.
- Ringkasan hari diambil dengan **satu query agregat** (`groupBy workDate`), bukan satu query per hari (hindari N+1). Rincian entri dimuat **saat dropdown hari dibuka** (lazy).
- Indeks sudah ada pada `(employeeId, workDate)` dan `(submissionId)`. Query baru wajib dicek dengan `EXPLAIN` bila menyentuh tabel besar.
- Grafik di halaman review dan pratinjau gambar dimuat dengan `dynamic import`. Gambar lampiran memakai thumbnail, bukan file asli.
- Invalidasi cache sempit (`revalidateTag` atau path spesifik), bukan revalidate seluruh `/payroll` pada setiap aksi.
- Target pada HP kelas menengah dengan jaringan 4G: **LCP < 2,5 dtk, INP < 200 ms, CLS < 0,1**. Hindari layout shift dengan skeleton berukuran tetap.

**C. Micro-interaction**
- Tambah entri memakai *optimistic update* (`useOptimistic`): baris muncul langsung dengan animasi masuk singkat, dan dikembalikan dengan pesan jelas jika server menolak.
- Hapus entri memakai **toast "Urungkan" selama ±5 detik**. Penghapusan permanen baru dikirim setelah jendela itu habis.
- Validasi *inline* saat kehilangan fokus (jam tumpang tindih, durasi melebihi batas, deskripsi terlalu pendek), dengan pesan spesifik, bukan hanya "tidak valid".
- Total hari dan bar progres periode beranimasi halus saat berubah.
- Accordion hari membuka dengan transisi tinggi yang mulus dan fokus keyboard yang benar.
- Tombol aksi punya status *loading* dan menonaktifkan diri untuk mencegah kirim ganda. Aksi sukses diberi umpan balik singkat (centang atau toast).
- Pil status berpindah warna dengan transisi. Indikator sinkron offline: *tersimpan di perangkat → menyinkron → tersinkron*.
- Durasi animasi 150–250 ms dengan easing konsisten. **Hormati `prefers-reduced-motion`.**

**D. Keadaan antarmuka yang harus ada**
- *Empty state* yang membantu (misalnya "Belum ada catatan hari ini. Mulai dengan entri pertama."), *loading skeleton*, *error* dengan tombol coba lagi, dan keadaan offline.
- Entri atau hari yang terkunci menjelaskan alasannya lewat tooltip atau teks ("Terkunci karena sudah diajukan").
- Pratinjau pengajuan memberi peringatan lunak (hari kerja kosong, entri terlambat) tanpa memblokir tombol kirim, kecuali melanggar aturan bisnis.

**E. Aksesibilitas dan teks**
- Seluruh alur bisa dipakai dengan keyboard; fokus berpindah wajar saat modal dibuka dan ditutup; label form terhubung dengan input; total yang berubah diumumkan lewat `aria-live`.
- Kontras minimal WCAG AA; dark mode mengikuti dukungan yang sudah ada di aplikasi.
- Microcopy berbahasa Indonesia yang profesional tetapi tidak kaku, konsisten di seluruh modul.

**F. Verifikasi sebelum dianggap selesai**
- Jalankan Lighthouse mode mobile pada `/timesheet` dan halaman review; catat skornya.
- Periksa manual di minimal satu HP asli (Android atau iOS) setelah dipasang sebagai PWA.
- Ambil tangkapan layar pada kelima lebar uji (otomatis bila ada Playwright) dan lampirkan di laporan fase.

### 9.5 Instruksi untuk Agent: Wajib Memakai Skill Desain di `.agents/skills/`

Sebelum menulis atau mengubah komponen UI apa pun pada modul ini, agent harus:

1. **Membuka folder `.agents/skills/`** di root repo, membaca daftar skill yang tersedia, lalu membaca semua skill yang relevan dengan: desain UI/UX, responsif, aksesibilitas, animasi/micro-interaction, performa frontend, dan komponen React/Next.js.
2. **Menyebutkan di laporan** skill mana yang dipakai pada setiap fase dan keputusan desain apa yang dipengaruhinya.
3. **Mengikuti design token dan pola komponen yang sudah ada di `apps/hris`** (warna, tipografi, spasi, komponen dasar) agar modul timesheet tetap konsisten dengan modul lain. Skill dipakai untuk menaikkan kualitas dan kematangan tampilan, bukan untuk mengganti identitas visual HRIS PSPK.
4. Bila isi skill bertentangan dengan standar di bagian 9.4 atau dengan design system yang ada, agent **berhenti dan bertanya** sebelum melanjutkan, bukan memilih sendiri.
5. Menyertakan hasil verifikasi bagian 9.4-F pada laporan akhir tiap fase.

### 9.6 Komponen yang dibuat atau diubah

```
apps/hris/src/components/timesheet/
  timesheet-view.tsx                  (ubah: tab Hari Ini | Riwayat | Pengajuan)
  entry/
    entry-form.tsx                    (baru)
    entry-list.tsx                    (baru)
    attachment-input.tsx              (baru: file, gambar, link, kamera)
  history/
    day-accordion.tsx                 (baru)
    period-progress.tsx               (baru)
  submission/
    submit-timesheet-modal.tsx        (ganti timesheet-submission-modal.tsx)
    submission-table.tsx              (ubah dari timesheet-table.tsx)
    submission-detail.tsx             (ubah dari timesheet-detail-modal.tsx)
  approval/
    timesheet-approval-view.tsx       (ubah: tab + monitoring)
    timesheet-approval-table.tsx      (ubah)
    submission-review-page.tsx        (baru, ganti timesheet-approval-modal.tsx)
    org-monitoring-table.tsx          (baru)
```

Gaya UI mengikuti pola komponen HRIS yang sudah ada. Bahasa antarmuka profesional tetapi tidak kaku.

---

## 10. Integrasi Payroll

1. **Kalkulasi (`calculatePeriodPayroll`).** Ambil pengajuan `APPROVED` dengan `periodYear/periodMonth` yang cocok dan `source = ENTRY`, satu per pegawai. Jam = `totalMinutes / 60`. Upah = `Math.round(totalMinutes / 60 * hourlyRate)` (D5). Isi `Payslip.timesheetSubmissionId`, set `TimesheetSubmission.payrollPeriodId`. Untuk `source = SPREADSHEET` perilaku lama dipertahankan.
2. **Blocker.** `getTimesheetValidationForPayroll` hanya berlaku untuk `PayrollKind.REGULAR` (TS-08). Pengajuan aktif dibaca deterministik berkat unique index. Alasan blocker: `MISSING_TIMESHEET`, `PENDING_APPROVAL`, `REVISION_REQUESTED`.
3. **Penyesuaian HR.** `updatePayslipTimesheet` menyimpan `originalTotalHours`, `hoursAdjusted = true`, `hoursAdjustmentNote` (wajib), dan menulis `TimesheetReviewEvent (HR_ADJUSTED)`. "Hitung Ulang" tidak menimpa slip yang `hoursAdjusted = true` kecuali HR memilih "reset ke timesheet" secara eksplisit (TS-07).
4. **Tarif.** Fallback tarif hard-coded `30000` di UI dihapus. Sumber tarif: `EmploymentContract.hourlyRate`, lalu `EmploymentTypeMaster.defaultHourlyRate`.
5. **Slip gaji dan ekspor.** Slip menampilkan total jam, tarif, dan ringkasan per hari (tanpa tautan spreadsheet untuk data baru). Ekspor Excel menambah lembar rincian harian per pegawai.
6. **Profil 360 (tab Presensi).** `stats.timesheetTotalHours` dihitung dari entri milik pengajuan `APPROVED` dalam rentang bulan.

---

## 11. Lampiran & Storage

- **Key:** `timesheet-evidence/{employeeId}/{entryId}/{uuid}_{safeFileName}` melalui `StorageProvider`.
- **Tipe diizinkan:** `image/jpeg`, `image/png`, `image/webp`, `application/pdf`, `.xlsx`, `.csv`, `.docx`. Verifikasi magic bytes di server, bukan hanya ekstensi.
- **Batas:** 10 MB per file dan 5 lampiran per entri (dapat diatur). Gambar dikompres di klien (target sisi terpanjang 1600 px).
- **Link:** hanya `http/https`, disimpan apa adanya, ditampilkan dengan `rel="noopener noreferrer"`.
- **Akses (`api/documents/[...path]/route.ts`):** prefix `timesheet-evidence/` boleh diunduh oleh pemilik entri, penilai pada pengajuan terkait, serta Admin HR dan Super Admin. Prefix lama `timesheets/` tidak berubah.
- Lampiran ikut terhapus saat entri dihapus (storage dan record).

---

## 12. PWA & Offline

- **Library:** Serwist (service worker untuk Next.js App Router) atau setara. `manifest.webmanifest` dengan ikon PSPK, `display: standalone`.
- **Antrean offline:** entri baru disimpan di IndexedDB dengan `clientId` (UUID), lalu disinkron saat online. Server idempoten berdasarkan `@@unique([employeeId, clientId])`.
- **Lampiran offline:** blob disimpan di IndexedDB dan diunggah setelah entri tersinkron. Status per entri: *tersimpan di perangkat*, *menyinkron*, *tersinkron*, *gagal*.
- **Konflik:** server menang. Jika entri sudah terkunci saat sinkron, entri lokal ditandai gagal dengan alasan jelas dan pengguna dapat membuatnya ulang.
- **Notifikasi push (fase 4, opsional):** Web Push dengan VAPID. Catatan: di iOS push hanya bekerja jika PWA sudah dipasang ke layar utama (iOS 16.4+).
- **Kamera:** `<input type="file" accept="image/*" capture>` untuk foto bukti langsung.

---

## 13. RBAC, Modul, Audit, Notifikasi

**RBAC.** Permission yang ada dipertahankan (`read:own`, `create:own`, `review:team`, `read:all`). Penegasan penggunaan:
- `create:own` dan `read:own`: entri dan pengajuan milik sendiri.
- `review:team`: kandidat penilai dan akses keputusan.
- `read:all`: tab Monitoring Organisasi dan `getMissingTimesheets`.

**Feature flag.** `module.timesheet.enabled` tetap. Rute baru `/timesheet/persetujuan/[submissionId]` ditambahkan ke `affectedRoutes`.

**Audit log (`core.audit_logs`).** `entityType`: `TimesheetEntry` (CREATE/UPDATE/DELETE, termasuk entri terlambat), `TimesheetSubmission`, `TimesheetReviewer`, `PayslipTimesheet`.

**Notifikasi in-app**

| Peristiwa | Penerima | Tipe |
| :--- | :--- | :--- |
| Pengajuan dikirim/diajukan ulang | Tiap penilai | `ACTION_REQUIRED` |
| Penilai mulai review | Pegawai | `INFO` |
| Disetujui penuh | Pegawai (+ HR opsional) | `SUCCESS` |
| Minta revisi | Pegawai | `WARNING` |
| Ditolak | Pegawai | `WARNING` |
| Pengingat belum mengajukan (H-2 cutoff) | Pegawai HOURLY | `INFO` |

---

## 14. Rencana Migrasi & Fase Kerja

### Fase 0: Persiapan
- Konfirmasi keputusan terbuka (bagian 15).
- Tambah setting `timesheet.*` dan helper `getTimesheetPeriod` beserta unit test.

### Fase 1: Database dan entri harian
**Tugas**
1. Migrasi Prisma: enum, tabel baru, kolom baru, unique index parsial, check constraint.
2. Backfill: `TimesheetSubmission.source = 'SPREADSHEET'`; gabungkan `reviewedAt` ke `actionAt`.
3. Action dan query entri; guard `requireTimesheetContext`.
4. UI tab Hari Ini dan Riwayat; endpoint upload lampiran.

**Kriteria selesai:** staf HOURLY bisa membuat, mengubah, menghapus entri; hari terangkum; tumpang tindih dan batas 24 jam ditolak; lampiran terunduh hanya oleh pihak berwenang; standar UX, responsif, performa, dan micro-interaction bagian 9.4 terpenuhi dan skill `.agent` dipakai sesuai bagian 9.5.

### Fase 2: Pengajuan dan persetujuan
**Tugas:** `submitTimesheetAction`, `resubmitTimesheetAction`, `withdrawTimesheetAction`; halaman review baru; tiga keputusan; `TimesheetReviewEvent`; tab Monitoring Organisasi; badge sidebar konsisten; `getEligibleReviewers` terfilter.

**Kriteria selesai:** alur penuh PENDING → IN_REVIEW → APPROVED/REVISION_REQUESTED/REJECTED berjalan; revisi bisa diajukan ulang; Admin HR melihat seluruh pengajuan.

### Fase 3: Payroll dan slip gaji
**Tugas:** kalkulasi dari `totalMinutes`; blocker deterministik dan `REGULAR` saja; penyesuaian HR dengan penanda override; slip dan ekspor dengan rincian harian; tab Presensi 360; hapus fallback `30000`; nonaktifkan form spreadsheet untuk pengajuan baru.

**Kriteria selesai:** periode payroll sampel (data uji) menghasilkan slip dengan total jam dan upah sesuai penjumlahan entri; "Hitung Ulang" tidak menghapus penyesuaian HR.

### Fase 4: Penyempurnaan
PWA offline dan sinkron, timer, notifikasi push, kategori/proyek per penilai, pengingat otomatis.

### Data lama
Pengajuan `SPREADSHEET` tetap tampil (read-only) di riwayat dan tetap diproses payroll dengan jalur lama. Tidak ada konversi paksa ke entri.

---

## 15. Keputusan Terbuka

| Kode | Pertanyaan | Default |
| :--- | :--- | :--- |
| Q1 | Format input jam: rentang mulai–selesai, durasi saja, atau keduanya? | Keduanya (D1) — **Terkunci** |
| Q2 | Apakah cutoff 21–20 benar, dan apakah periode berakhir 20 Nov = payroll November? | Ya (D2, `cutoff_day` 1–28 dapat diubah di SysMgmt) — **Terkunci** |
| Q3 | Batas isi mundur tanpa alasan? | H-2 — **Terkunci** |
| Q4 | Pegawai lintas proyek: semua penilai melihat semua entri, atau tiap lead hanya porsi proyeknya? | Semua melihat semua (v2 awal); per proyek di Tahap 4 — **Terkunci** |
| Q5 | Apakah ada batas jam maksimal per periode (selain 24 jam/hari)? | Tidak ada — **Terkunci** |
| Q6 | Apakah atasan boleh meminta revisi per hari, atau cukup revisi keseluruhan dengan catatan? | Revisi keseluruhan + `dayNotes` opsional — **Terkunci** |
| Q7 | Haruskah HR boleh mengoreksi jam setelah ACC? | Ya, lewat penyesuaian terdokumentasi (`revertPayrollPeriod` me-reset slip) — **Terkunci** |
| Q8 | Perlukah pengingat otomatis untuk mengisi timesheet? | Tahap 4 — **Terkunci** |

---

## 16. Strategi Pengujian

- **Unit:** `getTimesheetPeriod` (termasuk Januari/akhir tahun), deteksi tumpang tindih, total per hari, evaluasi status penilai (BR-17), pembulatan upah.
- **Integrasi (DB):** unique index pengajuan aktif, constraint durasi, idempotensi `clientId`, resubmit mereset penilai, entri dilepas saat `REJECTED`/`WITHDRAWN`.
- **Otorisasi:** non-HOURLY ditolak, modul nonaktif ditolak, non-penilai ditolak, penilai `staff` tidak muncul di daftar, keputusan setelah periode `LOCKED` ditolak.
- **Payroll:** mock pengajuan ENTRY dan SPREADSHEET dalam satu periode; THR tidak terblokir; penyesuaian HR bertahan setelah hitung ulang.
- **E2E (opsional):** alur staf → atasan → payroll; PWA offline ke online.

---

## 17. Pemetaan Temuan Audit ke Solusi

| Temuan | Penyelesaian |
| :--- | :--- |
| TS-01 | Tab Monitoring Organisasi dengan `read:all`; badge dan halaman memakai query sama. |
| TS-02 | Unique index pengajuan aktif; entri hanya milik satu pengajuan; query payroll deterministik. |
| TS-03 | `getEligibleReviewers` hanya pemilik `review:team`; validasi ulang di `submitTimesheetAction`. |
| TS-04 | `requireTimesheetContext` di semua action; guard BR-20; verifikasi kontrak HOURLY. |
| TS-05 | `REVISION_REQUESTED` benar-benar dipakai; filter UI mencakup semua status. |
| TS-06 | `resubmitTimesheetAction` dan `withdrawTimesheetAction`; riwayat disimpan di `TimesheetReviewEvent`. |
| TS-07 | Penanda `hoursAdjusted`; hitung ulang tidak menimpa; fallback tarif dari master. |
| TS-08 | Blocker hanya untuk `PayrollKind.REGULAR`. |
| TS-09 | `reviewedAt` dan `actionAt` digabung; test khusus modul timesheet ditambahkan. |
| TS-10 | Form berbasis state per entri; reset saat modal ditutup atau `submission.id` berganti; ikon `animate-spin` diganti indikator status yang jelas. |

---

## 18. Risiko & Mitigasi

| Risiko | Mitigasi |
| :--- | :--- |
| Staf lupa mengisi harian lalu mengisi sekaligus di akhir periode | Batas isi mundur, penanda "terlambat", pengingat, dan tampilan ke penilai. |
| Data lampiran membengkak | Batas ukuran, kompresi gambar, dan kebijakan retensi (diputuskan kemudian). |
| Jam sinkron offline bertabrakan | Idempotensi `clientId` dan validasi server yang sama dengan jalur online. |
| Perubahan cutoff di tengah periode | Periode di-snapshot di pengajuan; perubahan hanya untuk periode berikutnya. |
| Migrasi memengaruhi payroll berjalan | Data lama tetap memakai jalur lama; fase 3 diuji dulu pada periode contoh. |
