import type { PtkpStatus } from "@pspk/db";
import {
  BIAYA_JABATAN_RATE,
  MAX_BIAYA_JABATAN_ANNUAL,
  MAX_BIAYA_JABATAN_MONTHLY,
  PASAL_17_BRACKETS,
  PTKP_ANNUAL_AMOUNT,
  PTKP_TO_TER_CATEGORY,
  TER_A_TABLE,
  TER_B_TABLE,
  TER_C_TABLE,
  TerBracket,
  TerCategory,
} from "./ter-tables";

export interface MonthlyPph21Result {
  pph21: number;
  terCategory: TerCategory;
  terRate: number;
  taxableGross: number;
}

export interface CalculateAnnualPph21Params {
  annualTaxableGross: number;
  ptkp: PtkpStatus;
  annualPensionDeductions?: number; // Iuran JHT (2%) + JP (1%) yang ditanggung karyawan
  monthsWorked?: number; // Jumlah bulan kerja dalam tahun berjalan (default: 12)
  previousPph21Paid?: number; // Akumulasi PPh 21 yang telah dipotong masa Jan - Nov
}

export interface AnnualPph21Result {
  annualTaxableGross: number;
  annualBiayaJabatan: number;
  annualPensionDeductions: number;
  annualNetIncome: number;
  ptkpAmount: number;
  pkp: number;
  annualPph21Payable: number;
  previousPph21Paid: number;
  pph21December: number; // Nilai PPh 21 masa Desember (dapat positif, 0, atau pengembalian lebih bayar)
}

/**
 * Mengambil Kategori TER Bulanan (TER_A, TER_B, atau TER_C) berdasarkan Status PTKP
 */
export function getPtkpCategory(ptkp: PtkpStatus): TerCategory {
  return PTKP_TO_TER_CATEGORY[ptkp] ?? "TER_A";
}

/**
 * Mengambil tabel matriks TER berdasarkan Kategori
 */
export function getTerTable(category: TerCategory): readonly TerBracket[] {
  switch (category) {
    case "TER_A":
      return TER_A_TABLE;
    case "TER_B":
      return TER_B_TABLE;
    case "TER_C":
      return TER_C_TABLE;
    default:
      return TER_A_TABLE;
  }
}

/**
 * Mencari tarif TER (%) berdasarkan Kategori TER dan Penghasilan Bruto Kena Pajak
 */
export function findTerRate(category: TerCategory, taxableGross: number): number {
  if (taxableGross <= 0) {
    return 0;
  }

  const table = getTerTable(category);

  for (const bracket of table) {
    if (bracket.maxBruto === null) {
      if (taxableGross > bracket.minBruto) {
        return bracket.rate;
      }
    } else if (bracket.minBruto === 0) {
      if (taxableGross <= bracket.maxBruto) {
        return bracket.rate;
      }
    } else {
      if (taxableGross > bracket.minBruto && taxableGross <= bracket.maxBruto) {
        return bracket.rate;
      }
    }
  }

  return 0;
}

/**
 * Menghitung PPh 21 Bulanan Masa Januari – November (Metode Gross TER PP 58/2023)
 */
export function calculateMonthlyPph21Ter(
  taxableGross: number,
  ptkp: PtkpStatus,
): MonthlyPph21Result {
  const safeGross = Math.max(0, Math.round(taxableGross));
  const terCategory = getPtkpCategory(ptkp);
  const terRate = findTerRate(terCategory, safeGross);
  const pph21 = Math.round(safeGross * terRate);

  return {
    pph21,
    terCategory,
    terRate,
    taxableGross: safeGross,
  };
}

/**
 * Menghitung PPh 21 Terutang berdasarkan Tarif Progresif Pasal 17 ayat (1) huruf a UU HPP
 */
export function calculatePasal17Tax(pkp: number): number {
  if (pkp <= 0) {
    return 0;
  }

  let remainingPkp = pkp;
  let totalTax = 0;
  let prevLimit = 0;

  for (const bracket of PASAL_17_BRACKETS) {
    if (remainingPkp <= 0) {
      break;
    }

    if (bracket.limit === null) {
      totalTax += remainingPkp * bracket.rate;
      break;
    }

    const bracketSpan = bracket.limit - prevLimit;
    const taxableInBracket = Math.min(remainingPkp, bracketSpan);
    totalTax += taxableInBracket * bracket.rate;
    remainingPkp -= taxableInBracket;
    prevLimit = bracket.limit;
  }

  return Math.round(totalTax);
}

/**
 * Menghitung PPh 21 Akhir Tahun (Masa Desember / Masa Pajak Terakhir)
 * Sesuai Pasal 17 ayat (1) huruf a UU HPP & PMK 168/2023
 */
export function calculateAnnualPph21Pasal17(
  params: CalculateAnnualPph21Params,
): AnnualPph21Result {
  const {
    annualTaxableGross,
    ptkp,
    annualPensionDeductions = 0,
    monthsWorked = 12,
    previousPph21Paid = 0,
  } = params;

  const validMonths = Math.max(1, Math.min(12, monthsWorked));
  const safeGross = Math.max(0, Math.round(annualTaxableGross));
  const safePension = Math.max(0, Math.round(annualPensionDeductions));

  // Biaya jabatan: 5% dari Bruto, maksimal Rp500.000 / bulan kerja atau Rp6.000.000 / tahun
  const maxBiayaJabatan = Math.min(
    MAX_BIAYA_JABATAN_ANNUAL,
    MAX_BIAYA_JABATAN_MONTHLY * validMonths,
  );
  const annualBiayaJabatan = Math.min(
    maxBiayaJabatan,
    Math.round(safeGross * BIAYA_JABATAN_RATE),
  );

  // Penghasilan Neto Setahun
  const annualNetIncome = Math.max(0, safeGross - annualBiayaJabatan - safePension);

  // PTKP Setahun
  const ptkpAmount = PTKP_ANNUAL_AMOUNT[ptkp] ?? PTKP_ANNUAL_AMOUNT.TK_0;

  // Penghasilan Kena Pajak (PKP) - pembulatan ke bawah ribuan rupiah (UU PPh)
  const rawPkp = annualNetIncome - ptkpAmount;
  const pkp = rawPkp > 0 ? Math.floor(rawPkp / 1000) * 1000 : 0;

  // PPh 21 Terutang Setahun (Tarif Progresif Ps. 17)
  const annualPph21Payable = calculatePasal17Tax(pkp);

  // PPh 21 Masa Terakhir (Desember) = Terutang Setahun - Terpotong Jan-Nov
  const pph21December = annualPph21Payable - Math.round(previousPph21Paid);

  return {
    annualTaxableGross: safeGross,
    annualBiayaJabatan,
    annualPensionDeductions: safePension,
    annualNetIncome,
    ptkpAmount,
    pkp,
    annualPph21Payable,
    previousPph21Paid: Math.round(previousPph21Paid),
    pph21December,
  };
}

export interface GrossUpTerResult extends MonthlyPph21Result {
  allowance: number;
  iterations: number;
}

export interface CalculateGrossUpAnnualParams {
  baseAnnualTaxableGross: number;
  ptkp: PtkpStatus;
  annualPensionDeductions?: number;
  monthsWorked?: number;
  previousPph21Paid?: number;
}

export interface GrossUpAnnualResult extends AnnualPph21Result {
  decemberTaxAllowance: number;
  iterations: number;
}

const GROSS_UP_MAX_ITERATIONS = 100;

/**
 * Menghitung PPh 21 & Tunjangan Pajak (ALW_TAX) Bulanan Metode GROSS_UP (TER PP 58/2023)
 * secara iteratif hingga konvergen pada lapisan TER yang tepat.
 */
export function calculateGrossUpTer(
  baseTaxableGross: number,
  ptkp: PtkpStatus,
): GrossUpTerResult {
  const safeBase = Math.max(0, Math.round(baseTaxableGross));
  const terCategory = getPtkpCategory(ptkp);

  if (safeBase <= 0) {
    return {
      pph21: 0,
      allowance: 0,
      terCategory,
      terRate: 0,
      taxableGross: 0,
      iterations: 0,
    };
  }

  let allowance = 0;
  let terRate = findTerRate(terCategory, safeBase);
  let iterations = 0;

  for (let i = 1; i <= GROSS_UP_MAX_ITERATIONS; i++) {
    iterations = i;
    const totalGross = safeBase + allowance;
    terRate = findTerRate(terCategory, totalGross);
    const nextAllowance = Math.round(totalGross * terRate);
    if (nextAllowance === allowance) {
      break;
    }
    allowance = nextAllowance;
  }

  const finalGross = safeBase + allowance;
  const finalRate = findTerRate(terCategory, finalGross);
  const pph21 = Math.round(finalGross * finalRate);

  return {
    pph21,
    allowance: pph21,
    terCategory,
    terRate: finalRate,
    taxableGross: safeBase + pph21,
    iterations,
  };
}

/**
 * Menghitung PPh 21 & Tunjangan Pajak Masa Pajak Terakhir Metode GROSS_UP (Pasal 17 UU HPP)
 * secara iteratif hingga ALW_TAX masa terakhir sama dengan kurang potong PPh 21 setahun.
 */
export function calculateGrossUpAnnualPasal17(
  params: CalculateGrossUpAnnualParams,
): GrossUpAnnualResult {
  const {
    baseAnnualTaxableGross,
    ptkp,
    annualPensionDeductions = 0,
    monthsWorked = 12,
    previousPph21Paid = 0,
  } = params;

  const safeBaseAnnual = Math.max(0, Math.round(baseAnnualTaxableGross));
  const initial = calculateAnnualPph21Pasal17({
    annualTaxableGross: safeBaseAnnual,
    ptkp,
    annualPensionDeductions,
    monthsWorked,
    previousPph21Paid,
  });

  if (initial.pph21December <= 0) {
    return {
      ...initial,
      decemberTaxAllowance: 0,
      iterations: 1,
    };
  }

  let allowance = initial.pph21December;
  let iterations = 1;
  let latest = initial;

  for (let i = 2; i <= GROSS_UP_MAX_ITERATIONS; i++) {
    iterations = i;
    latest = calculateAnnualPph21Pasal17({
      annualTaxableGross: safeBaseAnnual + allowance,
      ptkp,
      annualPensionDeductions,
      monthsWorked,
      previousPph21Paid,
    });
    const nextAllowance = Math.max(0, latest.pph21December);
    if (nextAllowance === allowance) {
      break;
    }
    allowance = nextAllowance;
  }

  const finalResult =
    latest.annualTaxableGross === safeBaseAnnual + allowance
      ? latest
      : calculateAnnualPph21Pasal17({
          annualTaxableGross: safeBaseAnnual + allowance,
          ptkp,
          annualPensionDeductions,
          monthsWorked,
          previousPph21Paid,
        });

  return {
    ...finalResult,
    decemberTaxAllowance: Math.max(0, finalResult.pph21December),
    iterations,
  };
}
