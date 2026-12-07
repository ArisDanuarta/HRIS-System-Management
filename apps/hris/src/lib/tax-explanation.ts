import type { PtkpStatus, TaxMethod } from "@pspk/db";
import {
  PTKP_ANNUAL_AMOUNT,
  PTKP_TO_TER_CATEGORY,
  TER_A_TABLE,
  TER_B_TABLE,
  TER_C_TABLE,
  type TerCategory,
} from "../server/services/tax/ter-tables";

export interface PtkpExplanation {
  status: PtkpStatus;
  statusLabel: string;
  terCategory: "TER A" | "TER B" | "TER C";
  terCategoryKey: TerCategory;
  terBadgeClass: string;
  annualPtkpValue: number;
  monthlyPtkpValue: number;
  zeroTaxLimitValue: number;
  annualPtkp: string;
  monthlyPtkp: string;
  zeroTaxLimit: string;
  summary: string;
  calculationDetail: string;
  notes: string;
}

export interface TaxMethodExplanation {
  method: TaxMethod;
  title: string;
  badge: string;
  badgeClass: string;
  borderClass: string;
  bgClass: string;
  summary: string;
  howItWorks: string;
  employeeImpact: string;
  companyImpact: string;
  bestFor: string;
}

const TER_TABLES_BY_CATEGORY = {
  TER_A: TER_A_TABLE,
  TER_B: TER_B_TABLE,
  TER_C: TER_C_TABLE,
} as const;

const TER_BADGE_CLASSES: Record<TerCategory, string> = {
  TER_A: "bg-sky-100 text-sky-800 border-sky-300",
  TER_B: "bg-indigo-100 text-indigo-800 border-indigo-300",
  TER_C: "bg-emerald-100 text-emerald-800 border-emerald-300",
};

function formatRp(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function buildPtkpExplanation(
  status: PtkpStatus,
  meta: {
    statusLabel: string;
    summary: string;
    notes: string;
    extraDetail?: string;
  },
): PtkpExplanation {
  const terCategoryKey = PTKP_TO_TER_CATEGORY[status];
  const terCategory = terCategoryKey.replace("_", " ") as "TER A" | "TER B" | "TER C";
  const terTable = TER_TABLES_BY_CATEGORY[terCategoryKey];
  const annualPtkpValue = PTKP_ANNUAL_AMOUNT[status];
  const monthlyPtkpValue = Math.round(annualPtkpValue / 12);
  const zeroTaxLimitValue = terTable[0]?.maxBruto ?? 0;
  const maxTerPercent = Math.round((terTable[terTable.length - 1]?.rate ?? 0.34) * 100);

  return {
    status,
    statusLabel: meta.statusLabel,
    terCategory,
    terCategoryKey,
    terBadgeClass: TER_BADGE_CLASSES[terCategoryKey],
    annualPtkpValue,
    monthlyPtkpValue,
    zeroTaxLimitValue,
    annualPtkp: `${formatRp(annualPtkpValue)} / tahun`,
    monthlyPtkp: `${formatRp(monthlyPtkpValue)} / bulan`,
    zeroTaxLimit: `Bruto s.d. ${formatRp(zeroTaxLimitValue)}/bln (Tarif 0% - Bebas Pajak)`,
    summary: meta.summary,
    calculationDetail: `Jan–Nov: ${terCategory} (${terTable.length} lapisan tarif, 0% s.d. ${maxTerPercent}%), bebas pajak hingga ${formatRp(zeroTaxLimitValue)}/bln. Desember / masa akhir: rekonsiliasi Pasal 17 UU HPP dikurangi PTKP ${formatRp(annualPtkpValue)}.${meta.extraDetail ? ` ${meta.extraDetail}` : ""}`,
    notes: meta.notes,
  };
}

export const PTKP_EXPLANATION_MAP: Record<PtkpStatus, PtkpExplanation> = {
  TK_0: buildPtkpExplanation("TK_0", {
    statusLabel: "Tidak Kawin, 0 Tanggungan (TK/0)",
    summary: "Pegawai lajang tanpa anggota keluarga sedarah/semenda yang menjadi tanggungan.",
    notes: "Standar baku untuk pegawai lajang, atau karyawati menikah yang suaminya berpenghasilan.",
  }),
  TK_1: buildPtkpExplanation("TK_1", {
    statusLabel: "Tidak Kawin, 1 Tanggungan (TK/1)",
    summary: "Pegawai lajang dengan 1 tanggungan keluarga sedarah (orang tua/anak kandung).",
    notes: "Mendapat tambahan PTKP Rp 4.500.000/tahun untuk 1 orang anggota keluarga yang ditanggung.",
  }),
  TK_2: buildPtkpExplanation("TK_2", {
    statusLabel: "Tidak Kawin, 2 Tanggungan (TK/2)",
    summary: "Pegawai lajang dengan 2 orang tanggungan keluarga sedarah.",
    notes: "Tarif TER B memberikan potongan pajak bulanan yang lebih ringan dibanding TER A.",
  }),
  TK_3: buildPtkpExplanation("TK_3", {
    statusLabel: "Tidak Kawin, 3 Tanggungan (TK/3)",
    summary: "Pegawai lajang dengan 3 orang tanggungan keluarga sedarah (maksimum undang-undang).",
    notes: "Batas maksimal tanggungan yang diakui oleh ketentuan perpajakan RI adalah 3 orang.",
  }),
  K_0: buildPtkpExplanation("K_0", {
    statusLabel: "Kawin, 0 Tanggungan (K/0)",
    summary: "Pegawai berstatus menikah (kawin) dan belum memiliki tanggungan anak.",
    notes: "Untuk pegawai pria yang menikah, atau karyawati ber-SK suami tidak berpenghasilan.",
  }),
  K_1: buildPtkpExplanation("K_1", {
    statusLabel: "Kawin, 1 Tanggungan (K/1)",
    summary: "Pegawai menikah dengan 1 anak atau 1 tanggungan keluarga.",
    notes: "PTKP terdiri dari Rp 54.000.000 (pribadi) + Rp 4.500.000 (kawin) + Rp 4.500.000 (1 tanggungan).",
  }),
  K_2: buildPtkpExplanation("K_2", {
    statusLabel: "Kawin, 2 Tanggungan (K/2)",
    summary: "Pegawai menikah dengan 2 orang anak atau tanggungan keluarga.",
    notes: "PTKP terdiri dari Rp 54.000.000 (pribadi) + Rp 4.500.000 (kawin) + Rp 9.000.000 (2 tanggungan).",
  }),
  K_3: buildPtkpExplanation("K_3", {
    statusLabel: "Kawin, 3 Tanggungan (K/3)",
    summary: "Pegawai menikah dengan 3 orang anak/tanggungan (tanggungan keluarga penuh).",
    notes: "Kategori tarif bulanan TER dengan batas pembebasan pajak bulanan tertinggi.",
  }),
};

export const TAX_METHOD_EXPLANATION_MAP: Record<TaxMethod, TaxMethodExplanation> = {
  GROSS: {
    method: "GROSS",
    title: "Metode GROSS (Potong Gaji Pegawai)",
    badge: "Standar Regulasi",
    badgeClass: "bg-slate-100 text-slate-800 border-slate-300",
    borderClass: "border-slate-200",
    bgClass: "bg-white",
    summary: "Pajak PPh 21 menjadi kewajiban karyawan dan dipotong langsung dari total penghasilan tunai.",
    howItWorks:
      "Bruto Pajak (Gaji Tunai Objek Pajak + Premi JKK, JKM & Kes Yayasan) × Tarif TER = PPh 21. Nilai pajak dimasukkan ke slip gaji pada komponen POTONGAN.",
    employeeImpact:
      "Take Home Pay (THP) berkurang senilai nominal potongan PPh 21. Pegawai menanggung sendiri pajaknya.",
    companyImpact:
      "Lembaga hanya membayarkan gaji dan premi asuransi resmi tanpa tambahan biaya tunjangan pajak.",
    bestFor: "Staf reguler, honorer, dan pegawai kontrak sesuai standar ketenagakerjaan di Indonesia.",
  },
  GROSS_UP: {
    method: "GROSS_UP",
    title: "Metode GROSS UP (Tunjangan Pajak Lembaga)",
    badge: "Gaji Bersih via Tunjangan",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
    borderClass: "border-emerald-200",
    bgClass: "bg-emerald-50/50",
    summary: "Lembaga memberikan Tunjangan Pajak (Tax Allowance) sejumlah pajak terutang.",
    howItWorks:
      "Sistem menambahkan komponen 'Tunjangan PPh 21' pada penerimaan tunai, lalu memotong kembali nilai yang sama pada komponen potongan pajak.",
    employeeImpact:
      "Take Home Pay (THP) utuh tidak terpotong pajak. Slip gaji menampilkan tunjangan pajak dan potongan pajak yang seimbang.",
    companyImpact:
      "Beban pajak ditanggung lembaga dalam bentuk tunjangan gaji resmi yang diakui pembukuan dan dapat dibiayakan (deductible).",
    bestFor: "Posisi manajerial, tenaga ahli khusus, atau staf dengan kesepakatan kontrak gaji bersih formal.",
  },
  NETT: {
    method: "NETT",
    title: "Metode NETT (Pajak Ditanggung Lembaga)",
    badge: "Beban Operasional Kantor",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
    borderClass: "border-amber-200",
    bgClass: "bg-amber-50/50",
    summary: "Gaji dibayarkan utuh kepada karyawan tanpa ada komponen pemotongan PPh 21 pada slip gaji.",
    howItWorks:
      "Pada slip gaji: tidak ada potongan PPh 21. Beban pajak disetorkan langsung oleh bagian keuangan lembaga ke kas negara dan dicatat di catatan kaki.",
    employeeImpact:
      "Slip gaji bersih dan sederhana tanpa potongan PPh 21. Gaji tunai diterima utuh.",
    companyImpact:
      "Beban pajak menjadi biaya operasional lembaga langsung (umumnya bersifat non-deductible expense bagi lembaga).",
    bestFor: "Konsultan lepas, perbantuan khusus, atau kebijakan remunerasi netto khusus pimpinan.",
  },
};

export function getPtkpExplanation(status?: PtkpStatus | string | null): PtkpExplanation {
  const normalized = (status as PtkpStatus) || "TK_0";
  return PTKP_EXPLANATION_MAP[normalized] || PTKP_EXPLANATION_MAP.TK_0;
}

export function getTaxMethodExplanation(method?: TaxMethod | string | null): TaxMethodExplanation {
  const normalized = (method as TaxMethod) || "GROSS";
  return TAX_METHOD_EXPLANATION_MAP[normalized] || TAX_METHOD_EXPLANATION_MAP.GROSS;
}
