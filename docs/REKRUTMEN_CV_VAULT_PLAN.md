# Rekrutmen & CV Vault — Analisis Arsitektur, Standar Teknis, dan Implementation Plan

> **Status:** Rancangan Terverifikasi & Implementation Plan Siap Eksekusi (Belum Ada Kode Diubah)  
> **Versi Dokumen:** 3.1 (Mengintegrasikan Spesifikasi v3.0 + Hasil Verifikasi Codebase + Standar Dynamic URL, Responsive Web, & Performa Web; menggantikan `ANALISIS_GUDANG_CV_TALENT_POOL.md`)  
> **Pemilik Fitur:** HR & Tim Operasional PSPK  
> **Portal Tujuan:** `apps/hris`  
> **Halaman Baru:** `/rekrutmen` (kelola lowongan, form lamaran, seleksi) dan `/cv-vault` (simpan, cari, hubungi)  
> **Halaman Publik:** `/lamar/[slug]` (form lamaran untuk pelamar, tanpa login)  
> **Dasar Audit:** `packages/db`, `packages/rbac`, `packages/storage`, `packages/shared`, `apps/hris`, `apps/sysmgmt`, `docs/DECISIONS.md`, `docs/OPEN_QUESTIONS.md`, `docs/HRIS_PWA_RESPONSIVE_PLAN.md`

---

## 0. Kelayakan Implementasi & Hasil Verifikasi Codebase

**Kesimpulan: 100% Dapat Diimplementasikan** di atas arsitektur PSPK Platform saat ini tanpa perubahan infrastruktur container/VPS baru.

Berikut hasil verifikasi langsung terhadap poin `[Verifikasi dulu]` dari spesifikasi v3.0:

| # | Item Verifikasi | Hasil Temuan di Codebase Saat Ini | Implikasi ke Rencana Implementasi |
| :-: | :--- | :--- | :--- |
| **V1** | **Skema & kolom tabel rekrutmen di `hris.prisma`** | Model `JobOpening`, `Candidate`, `Application`, `Interview`, dan enum `ApplicationStage` (`APPLIED`, `SCREENING`, `INTERVIEW`, `OFFER`, `HIRED`, `REJECTED`) sudah ada di `packages/db/prisma/schema/hris.prisma` (baris 225–234 & 773–837).<br>- `JobOpening` baru memiliki: `id, title, departmentId?, description?, status (String @default("OPEN")), openedAt, closedAt?, createdAt, updatedAt`.<br>- `Application` baru memiliki: `id, jobOpeningId, candidateId, stage (@default(APPLIED)), notes?, createdAt, updatedAt` (belum ada unique `(candidateId, jobOpeningId)`).<br>- `Candidate` baru memiliki: `id, fullName, email, phone?, cvKey?, source?, createdAt, updatedAt`. | Aman untuk dilengkapi secara non-destruktif (Migrasi A–E). `JobOpening.status` bisa dikonversi bertahap ke enum `JobOpeningStatus` (`DRAFT`, `OPEN`, `CLOSED`, `ARCHIVED`) dengan migrasi data nilai `"OPEN"` → `'OPEN'`. Saat eksekusi Tahap 1, agent wajib jalankan query `SELECT COUNT(*)` ke 4 tabel ini untuk memastikan ada/tidaknya baris eksisting. |
| **V2** | **Middleware & Proteksi Rute Publik** | `apps/hris/src/` **tidak memiliki `middleware.ts`**. Proteksi sesi sepenuhnya berada di `apps/hris/src/app/(app)/layout.tsx` (`getSession` → `redirect("/login")`). | Route group baru `apps/hris/src/app/(public)/lamar/[slug]/page.tsx` dan `apps/hris/src/app/api/lamar/[slug]/submit/route.ts` **otomatis bebas dari redirect login** tanpa perlu konfigurasi middleware khusus. |
| **V3** | **Batas Ukuran Body & Validasi Upload** | - `apps/hris/next.config.ts` menetapkan `experimental.serverActions.bodySizeLimit: "2mb"`.<br>- `apps/hris/src/app/api/broadcast/upload-attachment/route.ts` sudah mengimplementasikan validasi magic bytes PDF (`%PDF-`), sanitasi nama file (`sanitizeAttachmentFileName`), dan `StorageProvider`.<br>- `apps/hris/src/server/actions/document.actions.ts` mengizinkan `application/pdf`, `image/jpeg`, `image/png`, `image/webp` dengan batas `25 MB`. | Karena batas Server Actions hanya `2mb`, endpoint submit form publik **wajib** memakai **Route Handler multipart** (`POST /api/lamar/[slug]/submit`), bukan Server Action. Helper magic bytes & sanitasi di `upload-attachment` diekstrak menjadi `apps/hris/src/lib/upload-validation.ts` (ditambah pengecekan magic bytes JPEG/PNG/WebP). |
| **V4** | **Infrastruktur Email & Batas Broadcast** | - `apps/hris/src/server/services/email.service.ts` sudah memakai `nodemailer` via `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` dengan mode simulasi aman jika SMTP belum diisi.<br>- Modul `/komunikasi` (`broadcast-email.service.ts` + `broadcast.schema.ts` + `/api/cron/broadcast-dispatch`) mendukung antrean pengiriman ke hingga `1000` ID penerima. Namun model `EmailBroadcastRecipient` memiliki relasi ke `employeeId` (pegawai). | - Email satuan ke pelamar (konfirmasi, undangan wawancara, penolakan, sapaan) memakai helper `nodemailer` yang diekstrak dari `email.service.ts` (bisa langsung kirim + catat ke `CandidateContactLog`).<br>- Untuk **kirim massal ke pelamar dari CV Vault** (maks. 100 penerima per batch), buat fungsi queue/batch khusus kandidat agar tidak mencampur tabel `EmailBroadcastRecipient` milik internal pegawai, atau manfaatkan `nodemailer` batch rate-limited dengan pencatatan per penerima ke `CandidateContactLog`. |
| **V5** | **Mekanisme Pengaturan Sistem** | `packages/db/prisma/schema/core.prisma` (baris 168–181) sudah memiliki tabel `SystemSetting` (`key @unique`, `value`, `category`, `description`, `updatedBy`). | Pengaturan Rekrutmen (masa simpan, versi & teks persetujuan UU PDP, template email JSON, daftar posisi default) dapat disimpan di `core.system_settings` dengan `category = "RECRUITMENT"` tanpa menambah tabel baru yang tidak perlu. |
| **V6** | **Dynamic URL Aplikasi (`localhost` vs Hosting)** | `packages/shared/src/url.ts` sudah menyediakan `resolveAppUrl(targetApp, explicitUrl)` untuk client-side dan server-side fallback. | Siapkan helper `resolvePublicBaseUrl(reqHeaders)` di sisi server untuk membaca `x-forwarded-proto` + `x-forwarded-host` / `host` (Caddy VPS), sehingga link `/lamar/[slug]` yang disalin HR maupun dikirim di email **selalu akurat** baik di `http://localhost:3001` maupun di domain produksi/staging. |
| **V7** | **Navigasi Mobile (`mobile-bottom-nav.tsx`) & PWA (`sw.js`)** | - `mobile-bottom-nav.tsx` berisi 4 tab cepat (`Beranda`, `Presensi`, `Cuti`, `Profil`).<br>- `apps/hris/src/app/layout.tsx` merender `<PwaInstaller />` secara global untuk semua rute.<br>- `apps/hris/public/sw.js` memakai Network-First untuk navigasi HTML dan melewati `/api/`. | - `mobile-bottom-nav.tsx` **tidak perlu diubah** (tetap 4 tab inti pegawai); akses `/rekrutmen` & `/cv-vault` di mobile masuk melalui drawer `app-sidebar.tsx`.<br>- `PwaInstaller` perlu pengecualian pathname `/lamar` agar pelamar eksternal tidak ditawari banner *"Pasang Aplikasi HRIS PSPK"*. |
| **V8** | **Konsistensi Bahasa UI** | Halaman `/karyawan`, `/komunikasi`, dan `/tata-kelola` memakai Bahasa Indonesia formal yang sopan dan ringkas. | Seluruh teks UI memakai kamus terpusat `copy.ts` per fitur mengikuti Glosarium & Panduan Bahasa (Bagian 5). |

---

## 1. Arsitektur Dynamic URL (`/lamar/[slug]` untuk Lokal & Hosting)

Agar tautan form lamaran (`/lamar/[slug]`) yang dibagikan HR, disalin ke clipboard, dijadikan QR Code, maupun disisipkan ke email **tidak pernah hard-code `localhost` atau domain tertentu**:

### 1.1 Aturan Penyimpanan & Pembentukan URL
1. **Database hanya menyimpan `slug`:**
   - Tabel `hris.job_openings` hanya menyimpan kolom `slug` (contoh: `peneliti-kebijakan-kurikulum-2026`), **bukan** URL penuh (`https://...`).
   - Auto-generator slug dari judul lowongan + kode pendek/tahun unik (mis. `slugify(title)` + suffix 4 karakter acak jika bentrok), dan tetap bisa diedit HR sebelum dipublikasikan (dengan validasi regex `^[a-z0-9]+(?:-[a-z0-9]+)*$`).
2. **Resolusi URL Dinamis di Server (SSR & Email):**
   Buat helper `getPublicApplyUrl(slug: string, reqHeaders?: Headers)` di `apps/hris/src/lib/public-url.ts`:
   - **Prioritas 1 (Request Headers — Paling Akurat di Docker/Caddy/Lokal):**
     Baca `x-forwarded-host` atau `host` + `x-forwarded-proto` (default `https` jika bukan localhost, `http` jika `localhost`/`127.0.0.1`).
     - Di lokal: menghasilkan `http://localhost:3001/lamar/[slug]` (atau port dev lain secara otomatis).
     - Di VPS/Hosting via Caddy: Caddy meneruskan `Host` & `X-Forwarded-Proto: https`, sehingga otomatis menghasilkan `https://hris.domain-pspk.id/lamar/[slug]`.
   - **Prioritas 2 (Fallback Background/Tanpa Request, mis. Email/Cron):**
     Memanggil `resolveAppUrl("hris")` dari `@pspk/shared` (`HRIS_URL` → `NEXT_PUBLIC_HRIS_URL` → `http://localhost:3001`).
3. **Resolusi URL Dinamis di Client (Tombol Salin Link & QR Code):**
   - Gunakan `window.location.origin` (atau `resolveAppUrl("hris")`) + `/lamar/${job.slug}`.
   - Dengan demikian, ketika tim membuka sistem di `http://localhost:3001`, preview domain staging, maupun domain production final, tombol **Salin Link** dan **QR Code** seketika menyesuaikan origin aktif!
4. **Pastikan Aset Publik Form Lamaran Bisa Diakses Tanpa Login:**
   - Logo resmi PSPK di `/images/logo_pspk_horizontal.png` berada di `public/images/` sehingga aman dimuat di `/lamar/[slug]` tanpa autentikasi.
   - Endpoint `POST /api/lamar/[slug]/submit` dipanggil memakai path relatif (`/api/lamar/${slug}/submit`), sehingga bebas masalah CORS dan otomatis mengikuti domain aktif.

---

## 2. Standar Responsive Web & PWA Compliance

Mengacu pada standar yang telah diverifikasi di `docs/HRIS_PWA_RESPONSIVE_PLAN.md`, seluruh halaman baru (`/rekrutmen`, `/cv-vault`, dan `/lamar/[slug]`) wajib memenuhi aturan responsif berikut:

### 2.1 Aturan Layout & Breakpoint (`320px` s.d. `1440px+`)
1. **Mobile-First Dual View (Tabel Desktop + Kartu Mobile):**
   - **Desktop (`hidden md:block`):** Tabel interaktif padat informasi dengan header sticky dan checkbox massal.
   - **Mobile (`md:hidden`):** Daftar kartu (*stacked cards*) yang rapi dengan hierarki visual jelas (Nama + Badge Sumber/Tahap → Posisi/Pendidikan → Chip Keahlian maks. 3 + Indikator Berkas → Tombol Aksi Cepat), bebas horizontal scroll tabel yang merusak layar.
2. **Kanban Board Rekrutmen (`/rekrutmen?tab=pelamar`):**
   - Di desktop: grid kolom horizontal dengan scroll halus.
   - Di mobile (`< 768px`): sediakan **Segmented Tab per Tahap** (*Baru Masuk*, *Diseleksi*, *Wawancara*, *Penawaran*, *Diterima*, *Tidak Lanjut*) atau default beralih ke **Tampilan Daftar Kartu** agar HR tidak kesulitan menggeser kanban di layar sempit.
3. **Slide-Over Detail Drawer (`application-drawer.tsx` & `talent-detail-drawer.tsx`):**
   - Lebar responsif: `w-full sm:max-w-xl lg:max-w-2xl`.
   - Pada mobile, tampil sebagai *full-screen sheet* dengan header sticky (nama + tombol tutup `X` mudah dijangkau) dan footer aksi sticky dengan `pb-[env(safe-area-inset-bottom)]`.
4. **Form Publik `/lamar/[slug]` (Prioritas Pengalaman Mobile Pelamar):**
   - Mayoritas pelamar membuka tautan lamaran dari WhatsApp/LinkedIn di smartphone.
   - Kontainer terpusat `max-w-2xl mx-auto px-4 py-6 sm:py-10` dengan kartu bersih bernuansa PSPK (`#102E50` & `#F2AF3E`).
   - **Anti Auto-Zoom iOS Safari:** Semua `<input>`, `<select>`, dan `<textarea>` wajib memakai minimal `text-base sm:text-sm` (≥ 16px di mobile) agar browser iOS tidak melakukan zoom paksa saat mengetik.
   - **Target Sentuhan Ramah Jempol:** Semua tombol aksi utama, checkbox persetujuan UU PDP, dan area *file dropzone* minimal `min-h-[44px]` hingga `min-h-[48px]`.
5. **Pencegahan Benturan PWA & Safe Area:**
   - Konten di `(app)` mengikuti padding bawah `ShellContainer` (`pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-6`).
   - `<PwaInstaller />` di `apps/hris/src/app/layout.tsx` dimodifikasi agar **tidak aktif/tidak merender banner instalasi PWA** ketika `pathname.startsWith("/lamar")`.

---

## 3. Standar Performa Web & Skala Ribuan Data

Agar pencarian lintas CV, lamaran, dan pegawai tetap cepat (`< 200ms` query) bahkan saat arsip mencapai ribuan berkas:

### 3.1 Optimasi Database & Query
1. **Indeks Pencarian PostgreSQL (Migrasi SQL Khusus):**
   - Aktifkan ekstensi `pg_trgm` (`CREATE EXTENSION IF NOT EXISTS pg_trgm;`).
   - Buat **GIN Trigram Index** pada kolom teks yang sering dicari dengan `ILIKE` / `%keyword%`:
     - `candidates`: `full_name`, `headline`, `current_company`, `institution`, `major`
     - `candidate_documents` & `employee_documents`: `extracted_text` (atau gunakan `tsvector` + GIN index `to_tsvector('indonesian', coalesce(extracted_text, ''))` agar pencarian kata di dalam isi PDF berkecepatan O(log N) tanpa sequential scan!).
   - Buat **GIN Array Index** pada `candidates.skills` dan `candidates.domains`.
   - Buat **B-Tree Composite Index** untuk jalur filter utama:
     - `candidates(availability_status, deleted_at, last_application_at DESC)`
     - `applications(job_opening_id, stage, submitted_at DESC)`
     - `job_openings(status, slug)`
2. **Server-Side Pagination & Parallel Queries (`Promise.all`):**
   - Semua daftar (`/rekrutmen` dan `/cv-vault`) memakai paginasi server (`pageSize = 20` default, maksimal `50`).
   - Statistik kartu ringkasan dan daftar tabel diambil paralel via `Promise.all`.
   - Untuk filter **"Semua"** di CV Vault, gunakan satu kueri SQL `UNION ALL` terpaginasi (`LIMIT/OFFSET`) via `prisma.$queryRaw` yang hanya mengambil kolom ringkas (`UnifiedTalentItem`), **tidak** menarik semua baris pelamar + pegawai ke memori Node.js!
3. **Strict Data Minimization (Zero Overfetching):**
   - `extractedText` (yang bisa puluhan KB per CV) **DILARANG keras** ikut dikembalikan ke client dalam payload tabel atau drawer. Hanya dipakai di klausa `WHERE` / `ts_headline` server (opsional: kirim cuplikan snippet 150 karakter yang cocok saja saat ada kata kunci pencarian).
   - Kolom sensitif pegawai (`nikEnc`, `npwpEnc`, `bankAccountEnc`, gaji kontrak) tidak pernah masuk `SELECT` query CV Vault.

### 3.2 Optimasi Runtime Frontend, Upload & Ekspor
1. **Lazy Loading / Dynamic Import (`next/dynamic`):**
   - Komponen berat yang tidak langsung terlihat saat render awal—seperti **PDF Preview Frame**, **QR Code Generator**, **Form Builder Editor**, dan **Bulk Email Rich Modal**—dimuat menggunakan `dynamic(() => import(...), { ssr: false })` saat modal/drawer dibuka agar First Load JS `/rekrutmen` dan `/cv-vault` tetap ramping.
2. **Debounced Search & URL SearchParams:**
   - Bilah pencarian memakai debounce `350ms` sebelum memperbarui URL query params (`router.replace`), dan mendukung `AbortController` / transisi React (`useTransition`) agar UI tetap responsif saat mengetik.
3. **Non-Blocking PDF Text Extraction dengan Batas Aman:**
   - Ekstraksi teks PDF saat upload dibatasi timeout (mis. `5000ms`) dan panjang teks tersimpan (mis. maks. `200.000` karakter per dokumen) serta dibungkus `try/catch` agar berkas PDF rusak/scan gambar tidak pernah memblokir penyimpanan file atau melempar error 500 ke pelamar.
4. **Streaming ZIP Export (`archiver`):**
   - Endpoint `/api/talent-pool/export-zip` melakukan *piping* stream `archiver` langsung ke `ReadableStream` HTTP Response (tanpa menampung seluruh buffer ZIP di RAM server) dan dibatasi maksimal **50 profil / 150 MB total** per unduhan.
5. **Rate Limit & Proteksi Memori di Form Publik:**
   - Validasi ukuran berkas dan ekstensi di browser sebelum upload + validasi ketat di server (`POST /api/lamar/[slug]/submit`) sebelum memanggil `storage.put()`.

---

## 4. Arsitektur Inti & Rancangan Data

### 4.1 Alur End-to-End

```
Pelamar membuka /lamar/[slug] (Dynamic URL: localhost / hosting)
   │  └─ isi form → unggah CV & dokumen → centang persetujuan UU PDP → kirim
   ▼
POST /api/lamar/[slug]/submit (tanpa sesi; rate limit + honeypot + magic bytes)
   │  └─ transaksi: upsert Candidate (by normalized email, tanpa timpa profil lama)
   │     + buat/tautkan Application + simpan CandidateDocument + ekstrak teks PDF
   ├─────────────────────────────────────────────────────────────────┐
   ▼                                                                 ▼
REKRUTMEN (/rekrutmen)                                        CV VAULT (/cv-vault)
• Baru Masuk → Diseleksi → Wawancara → Penawaran              • Semua pelamar (diterima/tidak),
  → Diterima / Tidak Lanjut (profil tetap di CV Vault)          pegawai aktif, & alumni PSPK
• "Jadikan Pegawai" → /karyawan/baru?fromCandidateId=…        • Cari lintas teks CV & metadata
  (salin berkas ke EmployeeDocument, isi linkedEmployeeId)    • Email satuan/massal, WA, ZIP
```

### 4.2 Prinsip Dedupe & Single Source of Truth
- **Satu Orang Satu Profil:** Email dinormalisasi (`trim().toLowerCase()`). Pelamar yang melamar berkali-kali terhubung ke `Candidate` yang sama melalui relasi `Application[]`.
- **Anti-Overwrite pada Lamaran Ulang Publik:** Jika email sudah ada di `Candidate`, lamaran baru lewat `/lamar/[slug]` menyimpan jawaban ke `Application.answers` dan berkas ke `CandidateDocument` (`applicationId` terisi), **tanpa menimpa kolom profil `Candidate` yang sudah ada** (mencegah orang lain menimpa data pelamar yang sudah terverifikasi HR). HR dapat menekan tombol *"Perbarui Profil dari Lamaran Ini"* di drawer jika diperlukan.
- **Anti-Baris Ganda di CV Vault ("Semua"):** Jika `Candidate.linkedEmployeeId` sudah terisi, filter *"Semua"* menampilkan entitas `Employee` (Pegawai/Alumni) sebagai baris tunggal, sambil menggabungkan riwayat `Application` dan `CandidateDocument` milik kandidat tersebut ke dalam Drawer Detail-nya.
- **Daftar Putih Dokumen Pegawai di CV Vault:** Hanya kategori `CV`, `DIPLOMA`, `CERTIFICATE`, `EXPERIENCE_LETTER`, `PREVIOUS_EMPLOYER_LETTER` yang boleh muncul dan di-stream melalui permission `hris.talent_pool.read:all`. Kategori sensitif (`KTP`, `NPWP`, `FAMILY_CARD`, `BANK_BOOK`, `BPJS`, `BPJS_KES`, `BPJS_TK`, `SKCK`, `CONTRACT`, `OFFER_LETTER`, `NDA`, `MARRIAGE_CERT`, `HEALTH_CERT`, `OTHER`) diblokir di query dan `/api/documents/[...path]`.

### 4.3 Daftar Perubahan Skema Prisma (`packages/db/prisma/schema/hris.prisma`)

1. **Enum Baru:**
   - `JobOpeningStatus`: `DRAFT`, `OPEN`, `CLOSED`, `ARCHIVED`
   - `CandidateAvailability`: `AVAILABLE`, `SHORTLISTED`, `HIRED`, `NOT_AVAILABLE`, `ARCHIVED`
   - `ConsentBasis`: `FORM`, `HR_ATTESTED`, `LEGACY`
   - `ContactChannel`: `EMAIL`, `WHATSAPP`, `PHONE`, `OTHER`
   - `ContactOutcome`: `INTERESTED`, `NOT_INTERESTED`, `NO_RESPONSE`, `FOLLOW_UP`
   - `ApplicationStage`: pastikan memiliki `APPLIED`, `SCREENING`, `INTERVIEW`, `OFFER`, `HIRED`, `REJECTED`, dan tambah `WITHDRAWN` (Mengundurkan Diri).
2. **Model Diperbarui (Non-Destruktif):**
   - `JobOpening`: tambah `slug @unique`, ubah `status` ke `JobOpeningStatus`, tambah `employmentType`, `location`, `requirements`, `closesAt`, `publishedAt`, `formSchema Json?`, `formVersion Int @default(1)`, `createdById?`, relasi `department Department?`.
   - `Application`: tambah `stageChangedAt`, `answers Json?`, `formVersion Int @default(1)`, `submittedAt`, `readAt?`, `internalNotes?`, `outcomeReason?`, `consentGivenAt?`, `consentVersion?`, relasi `documents CandidateDocument[]`, dan `@@unique([candidateId, jobOpeningId])`.
   - `Candidate`: pertahankan kolom dasar, pindahkan `cvKey` ke `CandidateDocument` (via migrasi data sebelum drop `cvKey`), tambah field kualifikasi (`headline`, `currentTitle`, `currentCompany`, `domicileCity`, `highestEducation`, `institution`, `major`, `graduationYear`, `yearsOfExperience`, `skills[]`, `domains[]`, `linkedinUrl`, `portfolioUrl`, `availabilityStatus`, `notes`), field kepatuhan/kontak (`consentBasis`, `consentGivenAt`, `consentVersion`, `doNotContact`, `doNotContactAt`, `lastApplicationAt`, `lastContactedAt`, `retentionUntil`), `linkedEmployeeId @unique`, `createdById?`, `deletedAt?`.
   - `EmployeeDocument`: tambah `sha256 String?`, `extractedText String? @db.Text`.
   - `Employee`: tambah relasi balik `sourceCandidate Candidate?`.
3. **Model Baru:**
   - `CandidateDocument` (dengan `candidateId`, `applicationId?`, `category`, `title`, `fileName`, `fileKey`, `fileSize`, `mimeType`, `sha256?`, `extractedText?`, `uploadedById?`)
   - `CandidateWorkExperience` (`candidateId`, `companyName`, `jobTitle`, `startDate?`, `endDate?`, `isCurrent`, `description?`)
   - `CandidateContactLog` (`candidateId`, `channel`, `subject?`, `summary`, `outcome?`, `contactedById`, `contactedAt`)
4. **Tabel `Interview`:** Dibiarkan utuh (tidak diubah/tidak di-drop) untuk pengembangan Tahap Lanjutan.
5. **Pengaturan Rekrutmen:** Disimpan di `core.system_settings` (`category = "RECRUITMENT"`).

### 4.4 RBAC (`packages/rbac`)
Tambahkan 8 permission baru di `packages/rbac/src/permissions.ts`:
- `hris.recruitment.read:all`
- `hris.recruitment.manage:all`
- `hris.recruitment.publish:all`
- `hris.talent_pool.read:all`
- `hris.talent_pool.manage:all`
- `hris.talent_pool.contact:all`
- `hris.talent_pool.export:all`
- `hris.talent_pool.purge:all`

Default mapping di `packages/rbac/src/roles.ts`:
- `super_admin` & `admin_hr`: mendapat seluruh 8 permission di atas.
- `manager`, `staff`, `admin_it`: default tidak mendapat izin (dapat diaktifkan untuk akun Tim Operasional melalui Matriks Peran di `apps/sysmgmt`).
- Tambahkan label & ikon `recruitment` dan `talent_pool` di `apps/sysmgmt/src/server/queries/role.queries.ts` (`RESOURCE_METADATA`) dan `apps/sysmgmt/src/components/roles/role-matrix-view.tsx` (`CATEGORY_ICONS`).

---

## 5. Panduan Bahasa UI/UX & Copywriting

Seluruh teks di layar internal, form publik `/lamar/[slug]`, dan email template **wajib** ditempatkan di berkas terpusat (`copy.ts`) dengan nada rekan kerja yang sopan, kalimat aktif, dan mengikuti glosarium berikut:

| Istilah Internal / Teknis | Label Resmi di UI | Hindari |
| :--- | :--- | :--- |
| Talent Pool / Gudang CV | **CV Vault** | Talent Pool, Gudang Talenta |
| Recruitment / ATS | **Rekrutmen** | Recruitment, ATS |
| Job Opening | **Lowongan** | Job Opening, Vacancy |
| Candidate | **Pelamar** | Kandidat, Candidate |
| Application | **Lamaran** | Aplikasi, Application |
| `APPLIED` / `SCREENING` / `INTERVIEW` / `OFFER` / `HIRED` / `REJECTED` | **Baru Masuk** / **Diseleksi** / **Wawancara** / **Penawaran** / **Diterima** / **Tidak Lanjut** | Ditolak, Rejected |
| `AVAILABLE` / `SHORTLISTED` / `HIRED` / `NOT_AVAILABLE` / `ARCHIVED` | **Tersedia** / **Masuk Shortlist** / **Sudah Bergabung** / **Tidak Tersedia** / **Diarsipkan** | Dihapus |
| File / Document | **Berkas** | Dokumen (kecuali SOP/Kebijakan) |
| Experience Letter | **Surat Pengalaman Kerja (Paklaring)** / **Paklaring** | Experience Letter |
| Full-text PDF search | **Cari di dalam CV** | Full-text search |

---

## 6. Implementation Plan (Eksekusi Bertahap)

Pekerjaan dibagi menjadi **5 Tahap Terukur** (1 tahap per sesi kerja atau sub-tahap terverifikasi) agar setiap perubahan mudah diaudit dan diuji sebelum lanjut ke tahap berikutnya.

---

### Tahap 1 — Fondasi: Skema Database, Migrasi, RBAC, & Utilitas Dasar

**Tujuan:** Menyiapkan struktur data lengkap, migrasi aman, izin akses RBAC, helper dynamic URL, validasi upload, dan ekstraksi teks PDF.

**Langkah Eksekusi:**
1. **Pra-cek Database:**
   - Cek jumlah baris eksisting di `hris.job_openings`, `hris.candidates`, `hris.applications`, `hris.interviews` serta cek duplikasi `candidates.email`. Catat di `docs/PROGRESS.md`.
2. **Skema Prisma & Migrasi (`packages/db`):**
   - Perbarui `packages/db/prisma/schema/hris.prisma`: tambah enum (`JobOpeningStatus`, `CandidateAvailability`, `ConsentBasis`, `ContactChannel`, `ContactOutcome`), perbarui `JobOpening`, `Application`, `ApplicationStage` (`WITHDRAWN`), `Candidate`, `EmployeeDocument`, `Employee`, dan tambah model `CandidateDocument`, `CandidateWorkExperience`, `CandidateContactLog`.
   - Buat & jalankan migrasi berurutan:
     - **Migrasi A:** Tambah enum, kolom baru, dan tabel baru secara non-destruktif.
     - **Migrasi B (Data):** Migrasikan `candidates.cv_key` (jika ada) ke `candidate_documents`, normalisasi `candidates.email`, set `consent_basis = 'LEGACY'`.
     - **Migrasi C:** Drop kolom `candidates.cv_key`.
     - **Migrasi D (SQL Performa):** `CREATE EXTENSION IF NOT EXISTS pg_trgm;`, buat GIN trigram/tsvector index pada `extracted_text`, `full_name`, `headline`, `skills`, serta unique index parsial `CREATE UNIQUE INDEX candidates_email_active_uq ON hris.candidates (lower(trim(email))) WHERE deleted_at IS NULL;`.
   - Opsional: Tambah flag `module.recruitment.enabled` dan `module.talent_pool.enabled` di `packages/db/src/modules.ts`.
3. **RBAC & Seed (`packages/rbac`, `packages/db/prisma/seed.ts`, `apps/sysmgmt`):**
   - Tambah 8 permission baru di `packages/rbac/src/permissions.ts`.
   - Update `SYSTEM_ROLES` di `packages/rbac/src/roles.ts` (`admin_hr` & `super_admin`).
   - Tambah `recruitment` & `talent_pool` di `apps/sysmgmt/src/server/queries/role.queries.ts` dan `apps/sysmgmt/src/components/roles/role-matrix-view.tsx`.
   - Jalankan `pnpm db:generate && pnpm db:seed`.
4. **Utilitas Infrastruktur (`apps/hris/src/lib/` & Streaming Guard):**
   - Buat `apps/hris/src/lib/public-url.ts`: `getPublicApplyUrl(slug, reqHeaders?)` mendukung `x-forwarded-host`/`host` + fallback `resolveAppUrl("hris")`.
   - Buat `apps/hris/src/lib/upload-validation.ts`: validasi ekstensi + magic bytes (PDF `%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF...WEBP`), batas ukuran, sanitasi nama.
   - Buat `apps/hris/src/lib/pdf-text-extractor.ts`: instal `unpdf` (atau `pdf-parse`) di `@pspk/hris`, bungkus dengan timeout 5 detik & batas karakter aman, kembalikan `null` jika file gambar/scan.
   - Perbarui `apps/hris/src/app/api/documents/[...path]/route.ts`: tambah akses prefix `candidates/{candidateId}/...` dan filter daftar putih `TALENT_SAFE_EMPLOYEE_DOC_CATEGORIES` pada `documents/{employeeId}/...`.
5. **Dokumentasi Keputusan:**
   - Perbarui `docs/DECISIONS.md` (mencatat pembukaan kembali Rekrutmen & CV Vault, Pelatihan tetap dihapus, serta keputusan arsitektur K1–K12) dan `docs/OPEN_QUESTIONS.md` (#13).

**Checklist DoD Tahap 1:**
- [ ] Migrasi A–D sukses di database lokal tanpa error dan tanpa kehilangan data.
- [ ] `pnpm db:seed` idempoten dan 8 permission baru tampil di Matriks Peran `/pengguna` (`apps/sysmgmt`).
- [ ] Unit test guard `/api/documents/[...path]` lolos (200 untuk CV/Paklaring/Ijazah bagi pemegang `talent_pool.read:all`, **403** untuk KTP/NPWP/Contract/Other).
- [ ] Unit test `public-url.ts` & `upload-validation.ts` lolos.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` lolos.

---

### Tahap 2 — Backend & Antarmuka CV Vault (`/cv-vault`)

**Tujuan:** Tim HR & Tim Ops bisa mencari, memfilter, melihat pratinjau CV/paklaring (Pelamar + Pegawai + Alumni), input arsip pelamar lama manual, menghubungi pelamar, dan mengunduh paket ZIP.

**Langkah Eksekusi:**
1. **Sinkronisasi Indeks Berkas Pegawai:**
   - Perbarui `apps/hris/src/server/actions/document.actions.ts` agar menghitung `sha256` & mengekstrak teks PDF ke `EmployeeDocument.extractedText` saat upload dokumen kategori daftar putih.
   - Buat & jalankan skrip backfill (`packages/db` / `apps/hris/scripts/backfill-doc-text.ts`) untuk mengisi `sha256` dan `extractedText` dokumen pegawai yang sudah ada.
2. **Backend CV Vault (`apps/hris/src/server/`):**
   - `schemas/talent-pool.schema.ts`: schema filter/pencarian, form pelamar manual + multi-berkas, riwayat kerja kandidat, log kontak, kirim email satuan/massal, arsip/hapus permanen.
   - `queries/talent-pool.queries.ts`:
     - `getTalentPoolDirectory()` dengan `UNION ALL` via `$queryRaw` untuk opsi *"Semua"* (dedupe otomatis `linkedEmployeeId` agar tampil 1 baris) dan Prisma terindeks untuk filter satu sumber; pastikan `extractedText` dan kolom PII pegawai tidak ikut dikirim ke client.
     - `getTalentDetail()`, `getTalentPoolStats()`, `getTalentFilterOptions()`.
   - `services/talent-pool.service.ts` & `actions/talent-pool.actions.ts`: CRUD pelamar, upload/hapus berkas, catat log kontak, toggle `doNotContact`, kirim email satuan (via helper `nodemailer`), kirim email massal (batas 100 penerima, otomatis exclude `doNotContact`), soft delete (`ARCHIVED`) & `purgeCandidate` (`hris.talent_pool.purge:all`), seluruhnya dengan `assertCan` & `writeAudit`.
   - `app/api/talent-pool/export-zip/route.ts`: streaming ZIP via `archiver` (maks. 50 profil), folder `[Nama]_[Sumber]/`, audit log `EXPORT`.
3. **Frontend CV Vault (`apps/hris/src/app/(app)/cv-vault/` & `components/talent-pool/`):**
   - Buat `copy.ts` sesuai Bagian 8 (v3.0).
   - Bangun `talent-stats-cards.tsx`, `talent-filter-toolbar.tsx` (debounced search + multi-filter responsif), `talent-table.tsx` (dual-view: tabel desktop + kartu mobile), `talent-detail-drawer.tsx` (lazy-loaded inline PDF preview, riwayat kerja, riwayat lamaran, log kontak), `candidate-form-modal.tsx`, `contact-dialog.tsx`, `bulk-email-dialog.tsx`.
   - Bangun `loading.tsx` dengan `<PspkLoader fullScreen={false} />`.
4. **Navigasi Sidebar Berbasis Permission:**
   - Perbarui `apps/hris/src/app/(app)/layout.tsx`, `shell-container.tsx`, dan `app-sidebar.tsx` agar menu **CV Vault** (`/cv-vault`) dan **Rekrutmen** (`/rekrutmen`) tampil sesuai permission aktual (`can(authCtx, "hris.talent_pool.read:all")` & `can(authCtx, "hris.recruitment.read:all")`), termasuk untuk user Tim Operasional dengan `currentRole === "staff"` atau `"manager"`.

**Checklist DoD Tahap 2:**
- [ ] Pencarian kata kunci menemukan kata di dalam isi PDF CV pelamar maupun pegawai.
- [ ] Pegawai yang berasal dari pelamar (`linkedEmployeeId`) hanya tampil 1 baris di filter "Semua".
- [ ] Kirim email massal otomatis mengeluarkan penerima `doNotContact` dan mencatat `CandidateContactLog`.
- [ ] Unduhan ZIP berjalan sebagai stream dan hanya menyertakan berkas daftar putih.
- [ ] Tampilan mobile (`375px`), tablet (`768px`), dan desktop (`1280px+`) rapi tanpa horizontal overflow.
- [ ] `pnpm typecheck && pnpm lint && pnpm test` lolos.

---

### Tahap 3 — Modul Rekrutmen: Lowongan, Pembuat Form, & Halaman Publik (`/lamar/[slug]`)

**Tujuan:** HR bisa membuat lowongan, mengatur form lamaran, menyalin Dynamic URL `/lamar/[slug]`, dan pelamar eksternal bisa mengirim lamaran tanpa login dengan keamanan ketat.

**Langkah Eksekusi:**
1. **Backend Rekrutmen (`apps/hris/src/server/`):**
   - `schemas/recruitment.schema.ts`: validasi lowongan, `formSchema` terversi (kolom bawaan, opsional, maks. 8 pertanyaan tambahan), pengaturan rekrutmen (`core.system_settings` category `RECRUITMENT`), dan template email.
   - `schemas/public-apply.schema.ts`: generator skema Zod dinamis dari `JobOpening.formSchema` untuk validasi runtime di server.
   - `queries/recruitment.queries.ts` & `services/recruitment.service.ts` & `actions/recruitment.actions.ts`: ringkasan dashboard rekrutmen, CRUD lowongan, duplikasi lowongan, buka/tutup lowongan (`hris.recruitment.publish:all`), simpan perubahan `formSchema` (auto increment `formVersion` bila sudah ada lamaran masuk), dan manajemen Pengaturan Rekrutmen.
2. **Backend Intake Publik (`public-intake.service.ts` & `app/api/lamar/[slug]/submit/route.ts`):**
   - `public-intake.service.ts` **hanya memiliki fungsi tulis (`submitApplication`)** dan dilarang mengimpor query internal.
   - Rate limiting per IP, pengecekan honeypot, validasi status lowongan wajib `OPEN`, validasi `consent === true`, validasi magic bytes file, transaksi DB + rollback hapus file storage jika DB gagal.
   - Dedupe by normalized email tanpa menimpa profil `Candidate` lama, serta respons sukses **identik** untuk email baru maupun lama.
   - Notifikasi in-app/email ke HR saat lamaran masuk (opsional/memakai `email.service.ts`).
3. **Frontend Rekrutmen (Tab Ringkasan, Lowongan, Pembuat Form, Pengaturan):**
   - `apps/hris/src/app/(app)/rekrutmen/page.tsx` + sub-rute kelola lowongan/form + `loading.tsx`.
   - `components/recruitment/`: `recruitment-view.tsx`, `recruitment-summary.tsx`, `job-list.tsx`, `job-editor.tsx`, `application-form-builder.tsx` (dengan mode **Pratinjau Pelamar**), `recruitment-settings.tsx`, plus tombol **Salin Link Dinamis** & **QR Code** (lazy-loaded).
4. **Frontend Form Publik (`/lamar/[slug]`):**
   - `apps/hris/src/app/(public)/layout.tsx` (layout bersih dengan branding PSPK, tanpa sidebar/topbar internal).
   - `apps/hris/src/app/(public)/lamar/[slug]/page.tsx` (menampilkan form aktif atau halaman ramah jika ditutup/tidak ditemukan).
   - `components/public-apply/`: `apply-form.tsx`, `file-dropzone.tsx`, `copy.ts` — dioptimalkan untuk mobile (`text-base sm:text-sm`, target sentuh ≥ 48px, indikator progres upload per berkas).
   - Perbarui `apps/hris/src/components/shell/pwa-installer.tsx` agar tidak muncul di `/lamar/*`.

**Checklist DoD Tahap 3:**
- [ ] Link `/lamar/[slug]` otomatis mengikuti origin aktif (`http://localhost:3001/lamar/...` di lokal, `https://<domain-hosting>/lamar/...` di VPS/Caddy).
- [ ] Kiriman ke lowongan `DRAFT`/`CLOSED`, tanpa centang UU PDP, berkas spoofing `.pdf`, atau melebihi rate limit ditolak di server.
- [ ] Kiriman ulang dengan email yang sama tidak menimpa data profil `Candidate` lama dan menghasilkan respons sukses yang identik.
- [ ] Unit/integration test `public-intake.service.test.ts` & `submit/route.test.ts` lolos.

---

### Tahap 4 — Seleksi Pelamar (Kanban/Daftar), Konversi Pegawai, & Finalisasi End-to-End

**Tujuan:** Melengkapi Tab Pelamar di `/rekrutmen`, menyambungkan riwayat lamaran dengan `/cv-vault`, serta menghubungkan alur *"Jadikan Pegawai"* ke `/karyawan/baru`.

**Langkah Eksekusi:**
1. **Tab Pelamar & Alur Seleksi (`/rekrutmen`):**
   - Bangun `applications-board.tsx` (toggle Daftar / Kanban di desktop; Segmented Stage + Kartu di mobile) dan `application-drawer.tsx`.
   - Implementasi ubah tahap (satuan & massal), input alasan internal saat memilih **Tidak Lanjut**, penanda `readAt` otomatis saat lamaran dibuka, riwayat perubahan tahap, dan kirim email dari template langsung dari drawer.
2. **Integrasi Lintas Modul (`/rekrutmen` ↔ `/cv-vault` ↔ `/karyawan/baru`):**
   - Tautkan `Application` & catatan seleksi ke `talent-detail-drawer.tsx` (catatan seleksi hanya tampil bila punya `hris.recruitment.read:all`), serta aktifkan filter *"Hasil lamaran terakhir"* dan *"Pernah melamar"* di `/cv-vault`.
   - Perbarui `apps/hris/src/app/(app)/karyawan/baru/page.tsx` dan `employee.service.ts` untuk menerima `?fromCandidateId=...`: pre-fill biodata, pendidikan, & pengalaman kerja ke wizard, lalu saat pegawai berhasil dibuat, salin berkas daftar putih dari `CandidateDocument` ke `EmployeeDocument`, isi `Candidate.linkedEmployeeId`, set status kandidat `HIRED`, dan ubah tahap lamaran aktif ke `HIRED`.
3. **Pengujian Menyeluruh & Audit Akhir:**
   - Lengkapi unit test Vitest (isolasi berkas sensitif, matriks akses 9 skenario peran/permission, dedupe, konversi pegawai, bulk email, endpoint publik).
   - Verifikasi manual responsivitas (375px, 768px, 1280px), performa First Load JS, dan uji akses langsung URL `/api/documents/...` dengan akun Tim Ops.
   - Jalankan full gate: `pnpm typecheck`, `pnpm lint`, `pnpm test`, dan `pnpm build`.
   - Perbarui `docs/PROGRESS.md` dan `docs/DECISIONS.md`.

**Checklist DoD Akhir:**
- [ ] Seluruh 4 tahap terverifikasi: `pnpm typecheck`, `pnpm lint`, `pnpm test`, dan `pnpm build` hijau 100%.
- [ ] Matriks izin akses terverifikasi (Tim Ops tidak pernah bisa membuka KTP/NPWP/Kontrak/Slip Gaji atau masuk Payroll).
- [ ] Pelamar "Tidak Lanjut" tetap tersimpan dan dapat dicari di `/cv-vault`.
- [ ] Dynamic URL `/lamar/[slug]` terverifikasi di lokal dan siap jalan di belakang Caddy reverse proxy.

---

## 7. Poin Konfirmasi Sebelum Eksekusi Tahap 1

Agent dapat langsung memulai dengan asumsi default (Bagian 5 v3.0), kecuali tim PSPK ingin menyesuaikan hal berikut sebelum kode ditulis:
1. **K2 (Akses Tim Ops):** Apakah Tim Operasional akan menggunakan custom role *"Tim Operasional"* (direkomendasikan) atau akun `admin_hr`?
2. **K5 & K11 (Masa Simpan & Teks UU PDP):** Apakah default masa simpan **2 tahun** dan draf teks persetujuan UU PDP (Bagian 8.4 v3.0) sudah disetujui untuk dipakai?
3. **K6 (Pegawai & Alumni di CV Vault):** Apakah data kualifikasi/CV pegawai aktif dan alumni sudah disetujui kebijakan internal PSPK untuk dicari di CV Vault?
4. **K12 (Kirim Massal & SMTP):** Apakah SMTP produksi sudah tersedia untuk pengiriman email satuan/massal (saat ini development memakai mode simulasi log jika env `SMTP_*` kosong)?
