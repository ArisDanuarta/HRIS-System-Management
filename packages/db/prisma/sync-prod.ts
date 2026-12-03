import { PrismaClient } from "@prisma/client";
import { syncProductionData } from "../src/sync-prod";

const prisma = new PrismaClient();

async function main() {
  console.log("🔄 Menyinkronkan data referensi sistem & RBAC production PSPK Platform...");
  const summary = await syncProductionData(prisma);
  console.log("✅ Sinkronisasi production selesai:", JSON.stringify(summary));
}

main()
  .catch((e) => {
    console.error("❌ Terjadi error saat sinkronisasi production:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
