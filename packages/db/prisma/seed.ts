import { PrismaClient } from "@prisma/client";
import { hashPassword } from "better-auth/crypto";
import { syncProductionData } from "../src/sync-prod";
import { seedDummyData } from "./seed-dummy";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Menyiapkan data awal sistem PSPK Platform...");

  // 1. Sinkronisasi RBAC, modul sistem, preferensi, komponen gaji & tarif BPJS
  await syncProductionData(prisma);

  // 2. Seed Akun Utama Superadmin (hanya set password saat akun belum ada)
  console.log("👤 Menyiapkan akun superadmin...");
  const superAdminEmail = "it@pspk.id";
  const superAdminName = "Super Administrator PSPK";
  const superAdminPass = process.env.SEED_SUPERADMIN_PASSWORD || "Superadmin321!";

  const superAdminUser = await prisma.user.upsert({
    where: { email: superAdminEmail },
    update: {
      name: superAdminName,
      isActive: true,
      emailVerified: true,
    },
    create: {
      email: superAdminEmail,
      name: superAdminName,
      isActive: true,
      emailVerified: true,
    },
  });

  const existingAccount = await prisma.account.findFirst({
    where: {
      userId: superAdminUser.id,
      providerId: "credential",
    },
  });

  if (!existingAccount) {
    const hashedPassword = await hashPassword(superAdminPass);
    await prisma.account.create({
      data: {
        userId: superAdminUser.id,
        accountId: superAdminUser.id,
        providerId: "credential",
        password: hashedPassword,
      },
    });
    console.log("   ✓ Kredensial awal akun superadmin dibuat.");
  } else {
    console.log("   ℹ️ Kredensial akun superadmin sudah ada, password tidak ditimpa.");
  }

  // Hubungkan role super_admin
  const superAdminRole = await prisma.role.findUnique({ where: { key: "super_admin" } });
  if (superAdminRole) {
    await prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId: superAdminUser.id,
          roleId: superAdminRole.id,
        },
      },
      update: {},
      create: {
        userId: superAdminUser.id,
        roleId: superAdminRole.id,
      },
    });
  }
  console.log(`   ✓ Akun siap: ${superAdminEmail} (super_admin)`);

  // 3. Seed Hari Libur Nasional & Cuti Bersama
  console.log("🇮🇩 Menyiapkan data hari libur nasional & cuti bersama...");
  const baselineHolidays: Array<{ date: string; name: string; isCollectiveLeave: boolean }> = [
    // 2025
    { date: "2025-01-01", name: "Tahun Baru 2025 Masehi", isCollectiveLeave: false },
    { date: "2025-01-27", name: "Isra Mi'raj Nabi Muhammad SAW", isCollectiveLeave: false },
    {
      date: "2025-01-28",
      name: "Cuti Bersama Tahun Baru Imlek 2576 Kongzili",
      isCollectiveLeave: true,
    },
    { date: "2025-01-29", name: "Tahun Baru Imlek 2576 Kongzili", isCollectiveLeave: false },
    { date: "2025-03-28", name: "Cuti Bersama Hari Suci Nyepi", isCollectiveLeave: true },
    {
      date: "2025-03-29",
      name: "Hari Suci Nyepi (Tahun Baru Saka 1947)",
      isCollectiveLeave: false,
    },
    { date: "2025-03-31", name: "Hari Raya Idul Fitri 1446 H", isCollectiveLeave: false },
    { date: "2025-04-01", name: "Hari Raya Idul Fitri 1446 H", isCollectiveLeave: false },
    { date: "2025-04-02", name: "Cuti Bersama Idul Fitri 1446 H", isCollectiveLeave: true },
    { date: "2025-04-03", name: "Cuti Bersama Idul Fitri 1446 H", isCollectiveLeave: true },
    { date: "2025-04-04", name: "Cuti Bersama Idul Fitri 1446 H", isCollectiveLeave: true },
    { date: "2025-04-07", name: "Cuti Bersama Idul Fitri 1446 H", isCollectiveLeave: true },
    { date: "2025-04-18", name: "Wafat Yesus Kristus", isCollectiveLeave: false },
    { date: "2025-04-20", name: "Kebangkitan Yesus Kristus (Paskah)", isCollectiveLeave: false },
    { date: "2025-05-01", name: "Hari Buruh Internasional", isCollectiveLeave: false },
    { date: "2025-05-12", name: "Hari Raya Waisak 2569 BE", isCollectiveLeave: false },
    { date: "2025-05-13", name: "Cuti Bersama Hari Raya Waisak 2569 BE", isCollectiveLeave: true },
    { date: "2025-05-29", name: "Kenaikan Yesus Kristus", isCollectiveLeave: false },
    { date: "2025-05-30", name: "Cuti Bersama Kenaikan Yesus Kristus", isCollectiveLeave: true },
    { date: "2025-06-01", name: "Hari Lahir Pancasila", isCollectiveLeave: false },
    { date: "2025-06-06", name: "Hari Raya Idul Adha 1446 H", isCollectiveLeave: false },
    {
      date: "2025-06-09",
      name: "Cuti Bersama Hari Raya Idul Adha 1446 H",
      isCollectiveLeave: true,
    },
    { date: "2025-06-27", name: "1 Muharram / Tahun Baru Islam 1447 H", isCollectiveLeave: false },
    { date: "2025-08-17", name: "Proklamasi Kemerdekaan RI Ke-80", isCollectiveLeave: false },
    { date: "2025-09-05", name: "Maulid Nabi Muhammad SAW", isCollectiveLeave: false },
    { date: "2025-12-25", name: "Hari Raya Natal", isCollectiveLeave: false },
    { date: "2025-12-26", name: "Cuti Bersama Natal", isCollectiveLeave: true },
    // 2026
    { date: "2026-01-01", name: "Tahun Baru 2026 Masehi", isCollectiveLeave: false },
    { date: "2026-01-16", name: "Isra Mi'raj Nabi Muhammad SAW", isCollectiveLeave: false },
    {
      date: "2026-02-16",
      name: "Cuti Bersama Tahun Baru Imlek 2577 Kongzili",
      isCollectiveLeave: true,
    },
    { date: "2026-02-17", name: "Tahun Baru Imlek 2577 Kongzili", isCollectiveLeave: false },
    {
      date: "2026-03-19",
      name: "Hari Suci Nyepi (Tahun Baru Saka 1948)",
      isCollectiveLeave: false,
    },
    { date: "2026-03-20", name: "Hari Raya Idul Fitri 1447 H", isCollectiveLeave: false },
    { date: "2026-03-21", name: "Hari Raya Idul Fitri 1447 H", isCollectiveLeave: false },
    {
      date: "2026-03-23",
      name: "Cuti Bersama Hari Raya Idul Fitri 1447 H",
      isCollectiveLeave: true,
    },
    {
      date: "2026-03-24",
      name: "Cuti Bersama Hari Raya Idul Fitri 1447 H",
      isCollectiveLeave: true,
    },
    { date: "2026-04-03", name: "Wafat Yesus Kristus", isCollectiveLeave: false },
    { date: "2026-04-05", name: "Kebangkitan Yesus Kristus (Paskah)", isCollectiveLeave: false },
    { date: "2026-05-01", name: "Hari Buruh Internasional", isCollectiveLeave: false },
    { date: "2026-05-14", name: "Kenaikan Yesus Kristus", isCollectiveLeave: false },
    { date: "2026-05-27", name: "Hari Raya Idul Adha 1447 H", isCollectiveLeave: false },
    { date: "2026-05-31", name: "Hari Raya Waisak 2570 BE", isCollectiveLeave: false },
    { date: "2026-06-01", name: "Hari Lahir Pancasila", isCollectiveLeave: false },
    { date: "2026-06-16", name: "Tahun Baru Islam 1448 H", isCollectiveLeave: false },
    { date: "2026-08-17", name: "Proklamasi Kemerdekaan RI Ke-81", isCollectiveLeave: false },
    { date: "2026-08-25", name: "Maulid Nabi Muhammad SAW", isCollectiveLeave: false },
    { date: "2026-12-25", name: "Hari Raya Natal", isCollectiveLeave: false },
    { date: "2026-12-26", name: "Cuti Bersama Hari Raya Natal", isCollectiveLeave: true },
  ];

  for (const h of baselineHolidays) {
    const [yStr, mStr, dStr] = h.date.split("-");
    const holidayDate = new Date(
      Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr), 0, 0, 0, 0),
    );
    await prisma.holiday.upsert({
      where: { date: holidayDate },
      update: {
        name: h.name,
        isCollectiveLeave: h.isCollectiveLeave,
      },
      create: {
        date: holidayDate,
        name: h.name,
        isCollectiveLeave: h.isCollectiveLeave,
      },
    });
  }
  console.log(
    `   ✓ ${baselineHolidays.length} hari libur nasional & cuti bersama (2025-2026) siap.`,
  );

  const gCalApiKey = process.env.GOOGLE_CALENDAR_API_KEY;
  if (gCalApiKey) {
    console.log("   🔄 Mengambil update libur nasional langsung dari Google Calendar API...");
    try {
      const currentYear = new Date().getFullYear();
      const calId = "id.indonesian#holiday@group.v.calendar.google.com";
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events?key=${gCalApiKey}&timeMin=${currentYear}-01-01T00:00:00Z&timeMax=${currentYear}-12-31T23:59:59Z&singleEvents=true`;
      const res = await fetch(url);
      if (res.ok) {
        const data = (await res.json()) as {
          items?: Array<{ summary?: string; start?: { date?: string } }>;
        };
        let gCount = 0;
        if (data.items) {
          for (const item of data.items) {
            if (item.start?.date && item.summary) {
              const [y, m, d] = item.start.date.split("-").map(Number);
              const dateObj = new Date(Date.UTC(y!, m! - 1, d!, 0, 0, 0, 0));
              const isColl = item.summary.toLowerCase().includes("cuti bersama");
              await prisma.holiday.upsert({
                where: { date: dateObj },
                update: { name: item.summary, isCollectiveLeave: isColl },
                create: { date: dateObj, name: item.summary, isCollectiveLeave: isColl },
              });
              gCount++;
            }
          }
        }
        console.log(`   ✓ Berhasil menyinkronkan ${gCount} event dari Google Calendar.`);
      } else {
        console.log(`   ⚠️ Google Calendar API mengembalikan status ${res.status}.`);
      }
    } catch (err) {
      console.log("   ⚠️ Gagal memanggil Google Calendar API:", err);
    }
  } else {
    console.log(
      "   ℹ️ GOOGLE_CALENDAR_API_KEY tidak diatur, melewati sinkronisasi live Google Calendar.",
    );
  }

  // 4. Seed Kategori Dokumen Master
  console.log("📁 Menyiapkan master kategori dokumen...");
  const defaultDocCategories = [
    {
      name: "Kebijakan Lembaga",
      codePrefix: "KBJ-",
      color: "amber",
      description: "Surat Keputusan, Kebijakan Direksi, dan Regulasi Internal PSPK",
    },
    {
      name: "SOP HR & Kepegawaian",
      codePrefix: "SOP-HR-",
      color: "blue",
      description: "Standar Operasional Prosedur Divisi SDM & Budaya Organisasi",
    },
    {
      name: "SOP IT & Keamanan Siber",
      codePrefix: "SOP-IT-",
      color: "indigo",
      description: "Standar Operasional Prosedur Infrastruktur TI & Keamanan Siber",
    },
    {
      name: "SOP Keuangan & Anggaran",
      codePrefix: "SOP-KEU-",
      color: "emerald",
      description: "Standar Operasional Prosedur Finansial, Perpajakan & Pengadaan",
    },
    {
      name: "SOP Operasional & Umum",
      codePrefix: "SOP-UMUM-",
      color: "slate",
      description: "Standar Operasional Prosedur Fasilitas, Logistik & Tata Kelola Kantor",
    },
  ];

  for (const cat of defaultDocCategories) {
    await prisma.documentCategory.upsert({
      where: { name: cat.name },
      update: {
        codePrefix: cat.codePrefix,
        color: cat.color,
        description: cat.description,
        isActive: true,
      },
      create: {
        name: cat.name,
        codePrefix: cat.codePrefix,
        color: cat.color,
        description: cat.description,
        isActive: true,
      },
    });
  }
  console.log(`   ✓ ${defaultDocCategories.length} kategori dokumen master siap.`);

  // 5. Seed Master Tipe Aset (IT & Non-IT)
  console.log("🏷️ Menyiapkan master tipe inventaris aset...");
  const defaultAssetTypes = [
    { name: "Laptop", category: "IT" as const, description: "Laptop operasional staf/peneliti riset" },
    { name: "Monitor Eksternal", category: "IT" as const, description: "Layar monitor eksternal meja kerja" },
    { name: "Smartphone Uji", category: "IT" as const, description: "Perangkat smartphone uji aplikasi mobile & QA" },
    { name: "Printer & Scanner", category: "IT" as const, description: "Perangkat cetak dan pemindai dokumen kantor" },
    { name: "Meja Kerja", category: "NON_IT" as const, description: "Meja kerja workstation staf ergonomis" },
    { name: "Kursi Ergonomis", category: "NON_IT" as const, description: "Kursi kerja ergonomis beroda" },
    { name: "Proyektor Rapat", category: "NON_IT" as const, description: "Proyektor ruang meeting dan presentasi" },
    { name: "Kendaraan Operasional", category: "NON_IT" as const, description: "Kendaraan operasional dinas lembaga" },
  ];

  for (const at of defaultAssetTypes) {
    await prisma.assetType.upsert({
      where: { name: at.name },
      update: {
        category: at.category,
        description: at.description,
        isActive: true,
      },
      create: {
        name: at.name,
        category: at.category,
        description: at.description,
        isActive: true,
      },
    });
  }
  console.log(`   ✓ ${defaultAssetTypes.length} tipe inventaris aset (IT & Non-IT) siap.`);

  // 6. Seed Master Lokasi / Ruangan Aset
  console.log("📍 Menyiapkan master lokasi / ruangan kantor...");
  const defaultLocations = [
    {
      name: "Ruang Kerja Utama Lt. 3",
      building: "Gedung Edukasi",
      floor: "Lt. 3",
      description: "Area kerja terbuka staf dan tim riset kebijakan",
    },
    {
      name: "Ruang Rapat Riset",
      building: "Gedung Edukasi",
      floor: "Lt. 3",
      description: "Ruang rapat utama kapasitas 12 orang dengan proyektor",
    },
    {
      name: "Ruang Server & IT",
      building: "Gedung Edukasi",
      floor: "Lt. 3",
      description: "Ruang infrastruktur jaringan, server, dan perangkat TI",
    },
    {
      name: "Ruang Finansial & HR",
      building: "Gedung Edukasi",
      floor: "Lt. 3",
      description: "Ruang kerja divisi keuangan dan tata kelola SDM",
    },
    {
      name: "Gudang Logistik & Inventaris",
      building: "Gedung Edukasi",
      floor: "Lt. 1",
      description: "Tempat penyimpanan stok aset dan fasilitas operasional",
    },
  ];

  for (const loc of defaultLocations) {
    await prisma.assetLocation.upsert({
      where: { name: loc.name },
      update: {
        building: loc.building,
        floor: loc.floor,
        description: loc.description,
        isActive: true,
      },
      create: {
        name: loc.name,
        building: loc.building,
        floor: loc.floor,
        description: loc.description,
        isActive: true,
      },
    });
  }
  console.log(`   ✓ ${defaultLocations.length} lokasi/ruangan kantor PSPK siap.`);

  if (process.env.SEED_DEMO === "true") {
    console.log("🚀 Variabel SEED_DEMO=true terdeteksi, menjalankan seeding data dummy...");
    await seedDummyData(prisma);
  } else {
    console.log("ℹ️ Variabel SEED_DEMO bukan 'true'. Data dummy dilewati.");
  }

  console.log("✅ Inisialisasi data sistem selesai!");
}

main()
  .catch((e) => {
    console.error("❌ Terjadi error saat seeding:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
