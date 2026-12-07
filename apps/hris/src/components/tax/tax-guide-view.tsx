"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Calculator,
  CalendarRange,
  CheckCircle2,
  HelpCircle,
  Layers,
  Scale,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  BIAYA_JABATAN_RATE,
  MAX_BIAYA_JABATAN_ANNUAL,
  MAX_BIAYA_JABATAN_MONTHLY,
  PASAL_17_BRACKETS,
  TER_A_TABLE,
  TER_B_TABLE,
  TER_C_TABLE,
  type TerBracket,
  type TerCategory,
} from "@/server/services/tax/ter-tables";
import { PTKP_EXPLANATION_MAP, TAX_METHOD_EXPLANATION_MAP } from "@/lib/tax-explanation";
import type { PtkpStatus, TaxMethod } from "@pspk/db";

const TER_TABS: Array<{ key: TerCategory; label: string; subtitle: string; rows: readonly TerBracket[] }> = [
  {
    key: "TER_A",
    label: "TER A",
    subtitle: "Untuk TK/0, TK/1, dan K/0",
    rows: TER_A_TABLE,
  },
  {
    key: "TER_B",
    label: "TER B",
    subtitle: "Untuk TK/2, TK/3, K/1, dan K/2",
    rows: TER_B_TABLE,
  },
  {
    key: "TER_C",
    label: "TER C",
    subtitle: "Untuk K/3",
    rows: TER_C_TABLE,
  },
];

const PTKP_ROWS: Array<{
  label: string;
  statuses: PtkpStatus[];
}> = [
  { label: "TK/0", statuses: ["TK_0"] },
  { label: "TK/1, K/0", statuses: ["TK_1", "K_0"] },
  { label: "TK/2, K/1", statuses: ["TK_2", "K_1"] },
  { label: "TK/3, K/2", statuses: ["TK_3", "K_2"] },
  { label: "K/3", statuses: ["K_3"] },
];

function formatRp(val: number): string {
  return `Rp ${val.toLocaleString("id-ID")}`;
}

function formatRatePercent(rate: number): string {
  return `${(rate * 100).toFixed(2).replace(/\.?0+$/, "")}%`;
}

function formatBracketRange(b: TerBracket): string {
  if (b.minBruto === 0 && b.maxBruto !== null) {
    return `s.d. ${formatRp(b.maxBruto)}`;
  }
  if (b.maxBruto === null) {
    return `Di atas ${formatRp(b.minBruto)}`;
  }
  return `${formatRp(b.minBruto + 1)} s.d. ${formatRp(b.maxBruto)}`;
}

function matchesBracket(b: TerBracket, gross: number): boolean {
  if (gross <= 0) return b.minBruto === 0;
  if (b.maxBruto === null) return gross > b.minBruto;
  if (b.minBruto === 0) return gross <= b.maxBruto;
  return gross > b.minBruto && gross <= b.maxBruto;
}

export function TaxGuideView() {
  const [activeTer, setActiveTer] = useState<TerCategory>("TER_A");
  const [grossInput, setGrossInput] = useState<string>("10454000");

  const activeTab = useMemo(
    () => TER_TABS.find((t) => t.key === activeTer) ?? TER_TABS[0]!,
    [activeTer],
  );

  const parsedGross = useMemo(() => {
    const cleaned = grossInput.replace(/[^\d]/g, "");
    return cleaned ? Number(cleaned) : 0;
  }, [grossInput]);

  const matchedBracket = useMemo(
    () => activeTab.rows.find((b) => matchesBracket(b, parsedGross)) ?? null,
    [activeTab, parsedGross],
  );

  const estimatedTerTax = matchedBracket ? Math.round(parsedGross * matchedBracket.rate) : 0;

  return (
    <div className="max-w-[1200px] w-full min-w-0 mx-auto pb-16 space-y-8 animate-in fade-in duration-200">
      {/* Header */}
      <header className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
          <BookOpen className="w-3.5 h-3.5 text-[#F2AF3E]" />
          <span>Transparansi Pajak Penghasilan</span>
          <span className="w-1 h-1 rounded-full bg-[#F2AF3E]" />
          <span>Hanya Baca</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#102E50] font-heading tracking-tight">
          Panduan Perhitungan PPh 21 (TER &amp; Pasal 17)
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-2 leading-relaxed max-w-3xl">
          Halaman ini menjelaskan cara sistem menghitung pajak PPh 21 pada slip gaji Anda secara
          terbuka. Seluruh tarif dan batas penghasilan di bawah diambil langsung dari konfigurasi
          mesin hitung sistem tanpa menampilkan data pegawai lain.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/slip-gaji"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] transition-colors"
          >
            Lihat Slip Gaji Saya
          </Link>
        </div>
      </header>

      {/* 1. Cara pajakmu dihitung */}
      <section aria-labelledby="sec-cara-hitung" className="space-y-3">
        <div className="flex items-center gap-2">
          <Calculator className="w-5 h-5 text-[#102E50]" />
          <h2 id="sec-cara-hitung" className="text-lg sm:text-xl font-bold text-[#102E50] font-heading">
            1. Cara Pajakmu Dihitung
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-sky-700 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-full">
                Januari s.d. November
              </span>
              <CalendarRange className="w-4 h-4 text-sky-600 shrink-0" />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Tarif Efektif Rata-Rata (TER) Bulanan
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Setiap bulan, sistem menjumlahkan gaji pokok, tunjangan objek pajak, dan premi
              jaminan yang dibayar yayasan (JKK, JKM, serta BPJS Kesehatan porsi yayasan) menjadi{" "}
              <strong>Bruto Pajak</strong>, lalu mengalikannya dengan persentase TER sesuai status
              PTKP Anda.
            </p>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-[#102E50]">
              PPh 21 Bulanan = Bruto Pajak × Tarif TER (%)
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                Desember / Bulan Berhenti
              </span>
              <Scale className="w-4 h-4 text-amber-700 shrink-0" />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Hitung Ulang Setahun (Pasal 17 UU HPP)
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pada masa pajak terakhir (Desember, atau bulan pegawai tetap berhenti bekerja),
              sistem menghitung total pajak terutang setahun secara penuh dikurangi biaya jabatan,
              iuran pensiun pegawai (JHT &amp; JP), dan PTKP, lalu membandingkannya dengan total
              TER yang sudah dipotong di bulan-bulan sebelumnya.
            </p>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs text-[#102E50]">
              Selisih = PPh 21 Setahun − Total TER Sudah Dipotong
            </div>
          </div>
        </div>
      </section>

      {/* 2. PTKP */}
      <section aria-labelledby="sec-ptkp" className="space-y-3">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-[#102E50]" />
          <h2 id="sec-ptkp" className="text-lg sm:text-xl font-bold text-[#102E50] font-heading">
            2. Penghasilan Tidak Kena Pajak (PTKP)
          </h2>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            <strong>PTKP</strong> adalah batas penghasilan setahun yang dibebaskan dari pajak. Kode{" "}
            <strong>TK</strong> berarti <em>Tidak Kawin</em>, sedangkan <strong>K</strong> berarti{" "}
            <em>Kawin</em>. Angka di belakang garis miring (<strong>0, 1, 2, atau 3</strong>)
            menunjukkan jumlah anggota keluarga sedarah atau semenda yang menjadi tanggungan
            (maksimal 3 orang).
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#102E50] text-white text-left">
                  <th className="py-2.5 px-3 font-semibold rounded-tl-lg">Status PTKP</th>
                  <th className="py-2.5 px-3 font-semibold text-right">PTKP Setahun</th>
                  <th className="py-2.5 px-3 font-semibold text-center">Kategori TER</th>
                  <th className="py-2.5 px-3 font-semibold text-right rounded-tr-lg">
                    TER 0% sampai Bruto Sebulan
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {PTKP_ROWS.map((row) => {
                  const sample = PTKP_EXPLANATION_MAP[row.statuses[0]!];
                  return (
                    <tr key={row.label} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{row.label}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                        {formatRp(sample.annualPtkpValue)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border ${sample.terBadgeClass}`}
                        >
                          {sample.terCategory}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                        {formatRp(sample.zeroTaxLimitValue)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 3. Tabel TER A, B, C */}
      <section aria-labelledby="sec-ter" className="space-y-3">
        <div className="flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#102E50]" />
          <h2 id="sec-ter" className="text-lg sm:text-xl font-bold text-[#102E50] font-heading">
            3. Matriks Tarif Efektif Rata-Rata (TER A, B, C)
          </h2>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Kategori TER">
              {TER_TABS.map((tab) => {
                const isActive = tab.key === activeTer;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTer(tab.key)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      isActive
                        ? "bg-[#102E50] text-white shadow-2xs"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {tab.label} ({tab.rows.length} lapis)
                  </button>
                );
              })}
            </div>

            <div className="w-full sm:w-72">
              <label htmlFor="ter-gross-lookup" className="sr-only">
                Cari nominal bruto pajak bulanan (Rp)
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="ter-gross-lookup"
                  type="text"
                  inputMode="numeric"
                  value={grossInput}
                  onChange={(e) => setGrossInput(e.target.value)}
                  placeholder="Cari bruto sebulan (mis. 10454000)"
                  className="w-full pl-9 pr-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-[#102E50]"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-[#f0f4f8] border border-slate-200 text-xs">
            <div>
              <span className="font-bold text-[#102E50]">{activeTab.label}:</span>{" "}
              <span className="text-slate-600">{activeTab.subtitle}</span>
            </div>
            {matchedBracket && (
              <div className="font-mono text-slate-900">
                Bruto <strong>{formatRp(parsedGross)}</strong> &rarr; Tarif{" "}
                <strong className="text-[#102E50]">{formatRatePercent(matchedBracket.rate)}</strong>{" "}
                &rarr; Estimasi PPh 21: <strong>{formatRp(estimatedTerTax)}</strong>
              </div>
            )}
          </div>

          {/* Tabel 2 kolom agar muat tanpa geser horizontal di mobile */}
          <div className="max-h-[420px] overflow-y-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 bg-slate-100 text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="py-2 px-3 text-left font-bold">Rentang Bruto Sebulan</th>
                  <th className="py-2 px-3 text-right font-bold w-24">Tarif</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeTab.rows.map((bracket, idx) => {
                  const isMatched = matchedBracket === bracket;
                  return (
                    <tr
                      key={`${activeTab.key}-${idx}`}
                      className={
                        isMatched
                          ? "bg-amber-50 font-bold text-[#102E50]"
                          : "hover:bg-slate-50 text-slate-700"
                      }
                    >
                      <td className="py-2 px-3 font-mono tabular-nums text-[11px] sm:text-xs">
                        {formatBracketRange(bracket)}
                        {isMatched && (
                          <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded bg-[#F2AF3E]/30 text-[#102E50] font-sans text-[10px] font-bold">
                            Lapisan Aktif
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatRatePercent(bracket.rate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 4. Desember / Masa Pajak Terakhir & Pasal 17 */}
      <section aria-labelledby="sec-desember" className="space-y-3">
        <div className="flex items-center gap-2">
          <Scale className="w-5 h-5 text-[#102E50]" />
          <h2 id="sec-desember" className="text-lg sm:text-xl font-bold text-[#102E50] font-heading">
            4. Rekonsiliasi Desember &amp; Tarif Pasal 17
          </h2>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-5">
          <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-700 leading-relaxed">
            <li>
              <strong>Bruto setahun:</strong> jumlah seluruh penghasilan bruto kena pajak dari PSPK
              selama tahun berjalan (gaji, tunjangan objek pajak, THR, bonus, dan premi JKK, JKM,
              serta BPJS Kesehatan porsi yayasan).
            </li>
            <li>
              <strong>Biaya jabatan:</strong> {Math.round(BIAYA_JABATAN_RATE * 100)}% dari bruto
              setahun, maksimal {formatRp(MAX_BIAYA_JABATAN_MONTHLY)} per bulan bekerja (maksimal{" "}
              {formatRp(MAX_BIAYA_JABATAN_ANNUAL)} setahun).
            </li>
            <li>
              <strong>Penghasilan neto:</strong> bruto setahun dikurangi biaya jabatan dan iuran
              JHT serta JP yang dibayar pegawai.
            </li>
            <li>
              <strong>PKP (Penghasilan Kena Pajak):</strong> neto dikurangi PTKP setahun, lalu
              dibulatkan ke bawah ke ribuan terdekat (0 jika negatif).
            </li>
            <li>
              <strong>PPh 21 terutang setahun:</strong> dihitung memakai tarif progresif Pasal 17 di
              bawah.
            </li>
            <li>
              <strong>Selisih akhir tahun:</strong> PPh 21 setahun dikurangi total TER yang sudah
              dipotong pada bulan-bulan sebelumnya.
            </li>
          </ol>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 border-b border-slate-200">
                Lapisan Tarif Progresif Pasal 17 UU HPP
              </div>
              <table className="w-full text-xs border-collapse">
                <tbody className="divide-y divide-slate-100">
                  {PASAL_17_BRACKETS.map((b, idx) => {
                    const prev = idx > 0 ? PASAL_17_BRACKETS[idx - 1]?.limit : 0;
                    const rangeLabel =
                      b.limit === null
                        ? `Di atas ${formatRp(prev ?? 0)}`
                        : prev === 0
                          ? `s.d. ${formatRp(b.limit)}`
                          : `Di atas ${formatRp(prev ?? 0)} s.d. ${formatRp(b.limit)}`;
                    return (
                      <tr key={idx}>
                        <td className="py-2 px-3 font-mono text-[11px] sm:text-xs text-slate-700">
                          {rangeLabel}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-[#102E50]">
                          {formatRatePercent(b.rate)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="space-y-2 text-xs">
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200">
                <p className="font-bold text-rose-900">Selisih Positif (Kurang Potong)</p>
                <p className="text-rose-800 mt-0.5">
                  Pajak setahun lebih besar daripada total potongan TER Jan–Nov. Slip masa akhir
                  memotong PPh 21 sebesar selisih tersebut.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <p className="font-bold text-slate-900">Selisih Nol (Nihil)</p>
                <p className="text-slate-700 mt-0.5">
                  Total potongan TER sudah pas dengan pajak setahun. Tidak ada potongan tambahan.
                </p>
              </div>
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200">
                <p className="font-bold text-emerald-900">Selisih Negatif (Lebih Potong)</p>
                <p className="text-emerald-800 mt-0.5">
                  Potongan TER sebelumnya melebihi pajak terutang setahun. Kelebihan dikembalikan
                  melalui baris <strong>Pengembalian Lebih Potong PPh 21</strong> yang menambah gaji
                  bersih Anda.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Contoh Fiktif */}
      <section aria-labelledby="sec-contoh" className="space-y-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-[#102E50]" />
          <h2 id="sec-contoh" className="text-lg sm:text-xl font-bold text-[#102E50] font-heading">
            5. Contoh Simulasi Perhitungan (Fiktif)
          </h2>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
          <p className="text-xs text-slate-600">
            Misalkan pegawai berstatus <strong>TK/0</strong> dengan gaji pokok{" "}
            <strong className="font-mono">Rp 10.000.000</strong>, premi yayasan{" "}
            <strong className="font-mono">Rp 454.000</strong> (bruto{" "}
            <strong className="font-mono">Rp 10.454.000/bln</strong>, masuk TER A 2,5% ={" "}
            <strong className="font-mono">Rp 261.350/bln</strong>), dan iuran JHT + JP pegawai{" "}
            <strong className="font-mono">Rp 300.000/bln</strong>. Pada bulan THR Rp 10.000.000,
            bruto menjadi <strong className="font-mono">Rp 20.454.000</strong> (TER A 9% ={" "}
            <strong className="font-mono">Rp 1.840.860</strong>).
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-800 border-y border-slate-200">
                  <th className="py-2 px-3 text-left font-bold">Langkah Hitung</th>
                  <th className="py-2 px-3 text-right font-bold">
                    Setahun Penuh + THR Rp 10 jt
                  </th>
                  <th className="py-2 px-3 text-right font-bold">Berhenti April (Tanpa THR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                <tr>
                  <td className="py-2 px-3 font-sans font-medium text-slate-800">Bruto Setahun</td>
                  <td className="py-2 px-3 text-right">Rp 135.448.000</td>
                  <td className="py-2 px-3 text-right">Rp 41.816.000</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-medium text-slate-800">Biaya Jabatan</td>
                  <td className="py-2 px-3 text-right">Rp 6.000.000</td>
                  <td className="py-2 px-3 text-right">Rp 2.000.000</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-medium text-slate-800">
                    Iuran Pensiun Pegawai
                  </td>
                  <td className="py-2 px-3 text-right">Rp 3.600.000</td>
                  <td className="py-2 px-3 text-right">Rp 1.200.000</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-medium text-slate-800">Penghasilan Neto</td>
                  <td className="py-2 px-3 text-right">Rp 125.848.000</td>
                  <td className="py-2 px-3 text-right">Rp 38.616.000</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-medium text-slate-800">PTKP (TK/0)</td>
                  <td className="py-2 px-3 text-right">Rp 54.000.000</td>
                  <td className="py-2 px-3 text-right">Rp 54.000.000</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-medium text-slate-800">PKP</td>
                  <td className="py-2 px-3 text-right">Rp 71.848.000</td>
                  <td className="py-2 px-3 text-right">Rp 0</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-medium text-slate-800">
                    PPh 21 Setahun (Ps. 17)
                  </td>
                  <td className="py-2 px-3 text-right">Rp 4.777.200</td>
                  <td className="py-2 px-3 text-right">Rp 0</td>
                </tr>
                <tr>
                  <td className="py-2 px-3 font-sans font-medium text-slate-800">
                    Sudah Dipotong (TER sebelumnya)
                  </td>
                  <td className="py-2 px-3 text-right">Rp 4.454.360 (Jan–Nov)</td>
                  <td className="py-2 px-3 text-right">Rp 784.050 (Jan–Mar)</td>
                </tr>
                <tr className="bg-slate-50 font-bold">
                  <td className="py-2.5 px-3 font-sans text-[#102E50]">Hasil Masa Pajak Terakhir</td>
                  <td className="py-2.5 px-3 text-right text-rose-700">Kurang potong Rp 322.840</td>
                  <td className="py-2.5 px-3 text-right text-emerald-700">
                    Lebih potong Rp 784.050
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 6. Metode Pajak */}
      <section aria-labelledby="sec-metode" className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#102E50]" />
          <h2 id="sec-metode" className="text-lg sm:text-xl font-bold text-[#102E50] font-heading">
            6. Metode Pemotongan Pajak (GROSS, GROSS UP, NETT)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(["GROSS", "GROSS_UP", "NETT"] as TaxMethod[]).map((methodKey) => {
            const m = TAX_METHOD_EXPLANATION_MAP[methodKey];
            return (
              <div
                key={m.method}
                className={`rounded-xl border p-4 space-y-2 ${m.borderClass} ${m.bgClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">{m.method.replace("_", " ")}</h3>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${m.badgeClass}`}>
                    {m.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed">{m.summary}</p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  <strong>Dampak di slip:</strong> {m.employeeImpact}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 7. Pertanyaan Umum */}
      <section aria-labelledby="sec-faq" className="space-y-3">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-[#102E50]" />
          <h2 id="sec-faq" className="text-lg sm:text-xl font-bold text-[#102E50] font-heading">
            7. Pertanyaan Umum
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1.5">
            <h3 className="text-xs sm:text-sm font-bold text-[#102E50]">
              Mengapa potongan pajak naik drastis pada bulan THR atau bonus?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tarif TER dihitung dari total bruto pada bulan tersebut. Saat menerima THR, bruto
              bulanan melonjak ke lapisan TER yang lebih tinggi sehingga persentase potongannya
              ikut naik sementara. Kelebihan atau kekurangan selama setahun tetap diratakan pada
              rekonsiliasi Desember.
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-1.5">
            <h3 className="text-xs sm:text-sm font-bold text-[#102E50]">
              Mengapa pajak di bulan Desember berbeda dengan Januari–November?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Januari–November hanya memakai tarif perkiraan TER bulanan. Di Desember (atau saat
              berhenti kerja), pajak dihitung ulang secara tepat memakai tarif progresif Pasal 17
              atas total penghasilan setahun, lalu dikurangi pajak yang sudah dipotong sebelumnya.
            </p>
          </div>
        </div>
      </section>

      {/* Footer Dasar Aturan */}
      <footer className="bg-slate-50 rounded-xl border border-slate-200 p-4 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <strong>Dasar Aturan:</strong> PP No. 58 Tahun 2023, PMK No. 168 Tahun 2023, dan UU HPP
          No. 7 Tahun 2021.
        </div>
        <div className="font-mono text-[11px] text-slate-500">
          Terakhir diperiksa: 4 Desember 2026
        </div>
      </footer>
    </div>
  );
}
