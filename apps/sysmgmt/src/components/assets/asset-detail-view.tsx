"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  SerializedAsset,
  SerializedAssetAssignment,
  ActiveEmployeeOption,
} from "@/server/queries/asset.queries";
import {
  SerializedAssetType,
  SerializedAssetLocation,
} from "@/server/queries/settings.queries";
import { AssetFormModal } from "./asset-form-modal";
import { AssetDeleteModal } from "./asset-delete-modal";
import { AssetCheckoutModal } from "./asset-checkout-modal";
import { AssetCheckinModal } from "./asset-checkin-modal";
import { formatRupiah, formatDate, formatDateTime } from "@pspk/shared";
import {
  ArrowLeft,
  Package,
  CheckCircle2,
  Wrench,
  AlertCircle,
  MapPin,
  Edit2,
  Trash2,
  UserCheck,
  RotateCcw,
  User,
  History,
  Camera,
  ZoomIn,
  Upload,
  X,
  Printer,
  FileText,
} from "lucide-react";

function BastDocumentSheet({
  asset,
  assignment,
}: {
  asset: SerializedAsset;
  assignment: SerializedAssetAssignment;
}) {
  const isReturned = assignment.returnedAt !== null;
  const assignedYear = new Date(assignment.assignedAt).getFullYear();
  const docCode = `BAST/${asset.assetTag}/${assignedYear}/${assignment.id.slice(0, 6).toUpperCase()}`;

  return (
    <div className="bg-white text-slate-900 p-6 sm:p-8 print:p-0 space-y-6 text-xs leading-relaxed">
      {/* Kop Lembaga */}
      <div className="border-b-2 border-[#102E50] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#102E50]">
            Pusat Studi Pendidikan dan Kebijakan (PSPK)
          </p>
          <h2 className="text-lg font-bold text-slate-900 font-serif mt-0.5">
            BERITA ACARA SERAH TERIMA (BAST) INVENTARIS ASET
          </h2>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {isReturned
              ? "Dokumen Serah Terima & Pengembalian Inventaris Operasional"
              : "Dokumen Serah Terima Penugasan Inventaris Operasional"}
          </p>
        </div>
        <div className="sm:text-right font-mono text-[11px]">
          <div className="text-slate-500">Nomor Dokumen:</div>
          <div className="font-bold text-slate-900">{docCode}</div>
          <div className="text-slate-500 mt-1">
            Tanggal Serah Terima: <span className="font-semibold text-slate-800">{formatDate(assignment.assignedAt)}</span>
          </div>
        </div>
      </div>

      {/* Paragraf Pembuka */}
      <p className="text-xs text-slate-700">
        Pada tanggal <strong>{formatDate(assignment.assignedAt)}</strong>, telah dilakukan serah
        terima aset inventaris milik Pusat Studi Pendidikan dan Kebijakan (PSPK) dari pengelola
        inventaris kepada pegawai di bawah ini untuk keperluan operasional kerja:
      </p>

      {/* Identitas Pegawai Penerima */}
      <div className="rounded-xl border border-slate-300 overflow-hidden">
        <div className="bg-slate-100 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-700 border-b border-slate-300">
          Identitas Pihak Kedua (Pegawai Penerima)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 p-3.5 text-xs">
          <div className="flex justify-between gap-2 border-b border-slate-100 pb-1">
            <span className="text-slate-500">Nama Lengkap</span>
            <span className="font-semibold text-slate-900 text-right">
              {assignment.employee.fullName}
            </span>
          </div>
          <div className="flex justify-between gap-2 border-b border-slate-100 pb-1">
            <span className="text-slate-500">Nomor Induk Pegawai</span>
            <span className="font-mono font-semibold text-slate-900 text-right">
              {assignment.employee.employeeNo}
            </span>
          </div>
          <div className="flex justify-between gap-2 border-b border-slate-100 pb-1">
            <span className="text-slate-500">Jabatan</span>
            <span className="font-medium text-slate-800 text-right">
              {assignment.employee.positionTitle || "-"}
            </span>
          </div>
          <div className="flex justify-between gap-2 border-b border-slate-100 pb-1">
            <span className="text-slate-500">Divisi / Unit</span>
            <span className="font-medium text-slate-800 text-right">
              {assignment.employee.departmentName || "-"}
            </span>
          </div>
        </div>
      </div>

      {/* Tabel Rincian Aset */}
      <div className="rounded-xl border border-slate-300 overflow-hidden">
        <div className="bg-slate-100 px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-700 border-b border-slate-300">
          Rincian Unit Aset yang Diserahterimakan
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <tbody className="divide-y divide-slate-200">
            <tr>
              <th className="py-2 px-3.5 w-44 bg-slate-50 font-semibold text-slate-600">Tag Aset</th>
              <td className="py-2 px-3.5 font-mono font-bold text-[#102E50]">{asset.assetTag}</td>
              <th className="py-2 px-3.5 w-40 bg-slate-50 font-semibold text-slate-600">Kategori / Tipe</th>
              <td className="py-2 px-3.5">
                {asset.category === "IT" ? "Perangkat IT" : "Fasilitas Non-IT"} ({asset.type})
              </td>
            </tr>
            <tr>
              <th className="py-2 px-3.5 bg-slate-50 font-semibold text-slate-600">Nama Aset</th>
              <td className="py-2 px-3.5 font-semibold text-slate-900">{asset.name}</td>
              <th className="py-2 px-3.5 bg-slate-50 font-semibold text-slate-600">Merek / Model</th>
              <td className="py-2 px-3.5">
                {[asset.brand, asset.model].filter(Boolean).join(" ") || "-"}
              </td>
            </tr>
            <tr>
              <th className="py-2 px-3.5 bg-slate-50 font-semibold text-slate-600">Nomor Seri</th>
              <td className="py-2 px-3.5 font-mono">{asset.serialNumber || "-"}</td>
              <th className="py-2 px-3.5 bg-slate-50 font-semibold text-slate-600">Lokasi Tercatat</th>
              <td className="py-2 px-3.5">{asset.location || "Gudang Kantor PSPK"}</td>
            </tr>
            <tr>
              <th className="py-2 px-3.5 bg-slate-50 font-semibold text-slate-600">Kondisi Saat Keluar</th>
              <td className="py-2 px-3.5">{assignment.conditionOut || "Baik"}</td>
              <th className="py-2 px-3.5 bg-slate-50 font-semibold text-slate-600">Status Pengembalian</th>
              <td className="py-2 px-3.5">
                {isReturned && assignment.returnedAt
                  ? `Dikembalikan pada ${formatDate(assignment.returnedAt)} (Kondisi: ${assignment.conditionIn || "-"})`
                  : "Aktif Dipinjamkan"}
              </td>
            </tr>
            {assignment.notes && (
              <tr>
                <th className="py-2 px-3.5 bg-slate-50 font-semibold text-slate-600">Catatan</th>
                <td colSpan={3} className="py-2 px-3.5">
                  {assignment.notes}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Ketentuan */}
      <p className="text-[11px] text-slate-600">
        Pihak Kedua bertanggung jawab menjaga kondisi fisik, kelengkapan, dan keamanan data pada
        aset tersebut sesuai ketentuan penggunaan inventaris PSPK, serta wajib mengembalikannya
        kepada Pengelola Aset apabila penugasan berakhir atau terjadi pengakhiran hubungan kerja.
      </p>

      {/* Kolom Tanda Tangan */}
      <div className="grid grid-cols-2 gap-8 pt-6 text-center text-xs">
        <div>
          <p className="font-semibold text-slate-800">Pihak Pertama,</p>
          <p className="text-[11px] text-slate-500">Pengelola Aset / IT PSPK</p>
          <div className="h-16" />
          <div className="border-t border-slate-400 pt-1.5 mx-6 font-semibold text-slate-800">
            ( ........................................ )
          </div>
        </div>
        <div>
          <p className="font-semibold text-slate-800">Pihak Kedua (Penerima),</p>
          <p className="text-[11px] text-slate-500">Pegawai Penerima Aset</p>
          <div className="h-16" />
          <div className="border-t border-slate-400 pt-1.5 mx-6 font-semibold text-slate-900">
            {assignment.employee.fullName}
          </div>
          <p className="text-[10px] text-slate-500 font-mono">
            NIP: {assignment.employee.employeeNo}
          </p>
        </div>
      </div>
    </div>
  );
}

interface AssetDetailViewProps {
  asset: SerializedAsset;
  employees: ActiveEmployeeOption[];
  canWrite: boolean;
  isAssignmentModuleActive: boolean;
  assetTypes?: SerializedAssetType[];
  assetLocations?: SerializedAssetLocation[];
}

export function AssetDetailView({
  asset,
  employees,
  canWrite,
  isAssignmentModuleActive,
  assetTypes,
  assetLocations,
}: AssetDetailViewProps) {
  const router = useRouter();

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [isCheckinModalOpen, setIsCheckinModalOpen] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [bastAssignment, setBastAssignment] = useState<SerializedAssetAssignment | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsLightboxOpen(false);
        setBastAssignment(null);
      }
    }
    if (isLightboxOpen || bastAssignment) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isLightboxOpen, bastAssignment]);

  const activeAssignment = asset.activeAssignment;
  const assignments = asset.assignments || [];

  return (
    <>
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 14mm;
          }
          header,
          nav {
            display: none !important;
          }
          body {
            background: #ffffff !important;
          }
        }
      `}</style>

      <div className="space-y-6 print:hidden">
      {/* 1. Header & Breadcrumb */}
      <div>
        <Link
          href="/aset"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#102E50] mb-3 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Kembali ke Direktori Inventaris</span>
        </Link>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-mono font-bold text-sm text-[#102E50] bg-slate-100 px-2.5 py-0.5 rounded-md border border-slate-200">
                {asset.assetTag}
              </span>
              <span
                className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${
                  asset.category === "IT"
                    ? "bg-sky-50 text-sky-700 border border-sky-200"
                    : "bg-amber-50 text-amber-700 border border-amber-200"
                }`}
              >
                {asset.category === "IT" ? "Perangkat IT" : "Fasilitas Non-IT"}
              </span>
              <span className="text-xs text-slate-400 font-medium">Tipe: {asset.type}</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 font-serif">{asset.name}</h1>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            {canWrite && isAssignmentModuleActive && (
              <>
                {asset.status === "IN_STOCK" && (
                  <button
                    type="button"
                    onClick={() => setIsCheckoutModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg transition-colors shadow-xs"
                  >
                    <UserCheck className="w-4 h-4 text-white" />
                    <span>Serah Terima ke Pegawai</span>
                  </button>
                )}
                {asset.status === "ASSIGNED" && (
                  <button
                    type="button"
                    onClick={() => setIsCheckinModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition-colors shadow-xs"
                  >
                    <RotateCcw className="w-4 h-4 text-white" />
                    <span>Terima Pengembalian</span>
                  </button>
                )}
              </>
            )}

            {canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 hover:text-[#102E50] text-xs font-semibold rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Ubah Data</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsDeleteModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold rounded-lg transition-colors shadow-2xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 2. Grid Dua Kolom (Kiri 8-span, Kanan 4-span) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Kolom Kiri: Spesifikasi & Riwayat */}
        <div className="lg:col-span-8 space-y-6">
          {/* Panel Spesifikasi */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs space-y-5">
            <h3 className="text-sm font-bold text-slate-900 font-serif flex items-center gap-2">
              <Package className="w-4 h-4 text-[#102E50]" />
              <span>Spesifikasi & Detail Perangkat</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-100 space-y-1">
                <span className="text-slate-400 block font-medium">Merek / Brand:</span>
                <span className="font-semibold text-slate-800 text-sm">
                  {asset.brand || "-"}
                </span>
              </div>

              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-100 space-y-1">
                <span className="text-slate-400 block font-medium">Model / Tipe Seri:</span>
                <span className="font-semibold text-slate-800 text-sm">
                  {asset.model || "-"}
                </span>
              </div>

              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-100 space-y-1">
                <span className="text-slate-400 block font-medium">Nomor Seri (Serial Number):</span>
                <span className="font-mono font-bold text-slate-800 text-sm">
                  {asset.serialNumber || "-"}
                </span>
              </div>

              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-100 space-y-1">
                <span className="text-slate-400 block font-medium">Lokasi Penempatan:</span>
                <span className="font-semibold text-slate-800 text-sm flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-slate-400" />
                  {asset.location || "Gudang Kantor"}
                </span>
              </div>

              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-100 space-y-1">
                <span className="text-slate-400 block font-medium">Tanggal Perolehan / Pembelian:</span>
                <span className="font-semibold text-slate-800 text-sm">
                  {asset.purchaseDate ? formatDate(asset.purchaseDate) : "-"}
                </span>
              </div>

              <div className="bg-slate-50/70 p-3.5 rounded-xl border border-slate-100 space-y-1">
                <span className="text-slate-400 block font-medium">Harga Perolehan:</span>
                <span className="font-semibold text-emerald-700 text-sm">
                  {asset.purchasePrice ? formatRupiah(asset.purchasePrice) : "-"}
                </span>
              </div>
            </div>

            {asset.notes && (
              <div className="pt-3 border-t border-slate-100">
                <span className="text-xs font-semibold text-slate-700 block mb-1">
                  Catatan Spesifikasi / Fisik:
                </span>
                <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200/60 whitespace-pre-wrap">
                  {asset.notes}
                </p>
              </div>
            )}
          </div>

          {/* Panel Riwayat Peminjaman (Serah Terima) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 font-serif flex items-center gap-2">
                <History className="w-4 h-4 text-[#102E50]" />
                <span>Riwayat Serah Terima & Peminjaman Pegawai</span>
              </h3>
              <span className="text-xs font-medium text-slate-400">
                {assignments.length} transaksi tercatat
              </span>
            </div>

            {!isAssignmentModuleActive ? (
              <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-xl text-xs text-amber-800 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                  <span>Sub-Modul Serah Terima Dinonaktifkan</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Fitur pencatatan peminjaman ke staf saat ini sedang di-nonaktifkan di Tata Kelola
                  Modul. Anda dapat mengaktifkannya kembali kapan saja untuk mulai melacak riwayat
                  penugasan unit ini.
                </p>
              </div>
            ) : assignments.length === 0 ? (
              <div className="py-8 text-center text-slate-400 space-y-2 bg-slate-50/50 rounded-xl border border-dashed border-slate-200">
                <History className="w-6 h-6 mx-auto text-slate-300" />
                <p className="text-xs font-medium text-slate-600">Belum ada riwayat peminjaman</p>
                <p className="text-[11px] text-slate-400">
                  Unit ini belum pernah diserahterimakan kepada staf.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200/80 text-slate-500 font-semibold uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 px-3">Pegawai Penerima</th>
                      <th className="py-2.5 px-3">Tanggal Pinjam</th>
                      <th className="py-2.5 px-3">Tanggal Kembali</th>
                      <th className="py-2.5 px-3">Kondisi Keluar / Masuk</th>
                      <th className="py-2.5 px-3">Catatan</th>
                      <th className="py-2.5 px-3 text-right">BAST</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assignments.map((ass) => {
                      const isActive = ass.returnedAt === null;
                      return (
                        <tr
                          key={ass.id}
                          className={`hover:bg-slate-50/50 transition-colors ${
                            isActive ? "bg-sky-50/30 font-medium" : ""
                          }`}
                        >
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                              <User className="w-3.5 h-3.5 text-[#102E50]" />
                              <span>{ass.employee.fullName}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 pl-5">
                              {ass.employee.departmentName || "Staff"}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700">
                            {formatDate(ass.assignedAt)}
                          </td>
                          <td className="py-3 px-3">
                            {ass.returnedAt ? (
                              <span className="text-slate-600">{formatDate(ass.returnedAt)}</span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-300">
                                <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                                Sedang Dipinjam
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 space-y-0.5 text-[11px]">
                            <div className="text-slate-600">
                              <span className="text-slate-400 text-[10px]">Keluar:</span>{" "}
                              {ass.conditionOut || "-"}
                            </div>
                            {ass.conditionIn && (
                              <div className="text-emerald-700 font-medium">
                                <span className="text-slate-400 text-[10px]">Masuk:</span>{" "}
                                {ass.conditionIn}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-slate-500 text-[11px] max-w-xs truncate">
                            {ass.notes || "-"}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => setBastAssignment(ass)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-200 text-slate-700 hover:text-[#102E50] hover:border-[#102E50]/40 hover:bg-slate-50 transition-colors cursor-pointer"
                            >
                              <Printer className="w-3 h-3" />
                              <span>Cetak BAST</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Kolom Kanan: Foto Fisik, Status & Pemegang Saat Ini */}
        <div className="lg:col-span-4 space-y-6">
          {/* Card Foto Fisik Aset (Hero Photo Card) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Foto Fisik Inventaris
              </span>
              {asset.imageKey && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Foto Terlampir
                </span>
              )}
            </div>

            {asset.imageKey ? (
              <div className="space-y-3">
                <div
                  onClick={() => setIsLightboxOpen(true)}
                  className="relative group cursor-pointer aspect-4/3 rounded-xl overflow-hidden border border-slate-200 bg-slate-50 shadow-xs"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/assets/images/${asset.imageKey}`}
                    alt={asset.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-slate-900/0 group-hover:bg-slate-900/30 flex items-center justify-center transition-colors">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/70 text-white text-xs font-semibold opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-xs">
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Perbesar Foto</span>
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 pt-0.5">
                  <span>Klik gambar untuk tampilan penuh</span>
                  {canWrite && (
                    <button
                      type="button"
                      onClick={() => setIsEditModalOpen(true)}
                      className="text-[#102E50] hover:text-[#1a4473] font-semibold hover:underline cursor-pointer"
                    >
                      Ubah Foto
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-5 bg-slate-50/70 border border-dashed border-slate-200 rounded-xl text-center space-y-2.5">
                <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <Camera className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-700">Belum Ada Foto Fisik</p>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
                    Foto inventaris memudahkan identifikasi kondisi saat serah terima barang ke pegawai.
                  </p>
                </div>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#102E50]/10 hover:bg-[#102E50]/15 text-[#102E50] text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Unggah Foto Sekarang</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Card Status Fisik */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-3">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
              Status Ketersediaan
            </span>

            <div>
              {asset.status === "IN_STOCK" && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2.5 text-emerald-800">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div>
                    <div className="font-bold text-xs">Tersedia di Gudang</div>
                    <div className="text-[11px] text-emerald-700">
                      Unit siap untuk diserahterimakan kepada staf.
                    </div>
                  </div>
                </div>
              )}

              {asset.status === "ASSIGNED" && (
                <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl flex items-center gap-2.5 text-sky-800">
                  <UserCheck className="w-5 h-5 text-sky-600 shrink-0" />
                  <div>
                    <div className="font-bold text-xs">Sedang Dipinjamkan</div>
                    <div className="text-[11px] text-sky-700">
                      Unit sedang digunakan oleh pegawai aktif.
                    </div>
                  </div>
                </div>
              )}

              {asset.status === "MAINTENANCE" && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2.5 text-amber-800">
                  <Wrench className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <div className="font-bold text-xs">Dalam Pemeliharaan / Servis</div>
                    <div className="text-[11px] text-amber-700">
                      Unit sedang diperbaiki oleh tim TI / vendor.
                    </div>
                  </div>
                </div>
              )}

              {asset.status === "RETIRED" && (
                <div className="p-3 bg-slate-100 border border-slate-200 rounded-xl flex items-center gap-2.5 text-slate-700">
                  <AlertCircle className="w-5 h-5 text-slate-500 shrink-0" />
                  <div>
                    <div className="font-bold text-xs">Afkir / Tidak Digunakan</div>
                    <div className="text-[11px] text-slate-500">
                      Unit telah usang atau dinonaktifkan dari operasional.
                    </div>
                  </div>
                </div>
              )}

              {asset.status === "LOST" && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2.5 text-rose-800">
                  <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
                  <div>
                    <div className="font-bold text-xs">Hilang</div>
                    <div className="text-[11px] text-rose-700">
                      Unit dilaporkan hilang dan dalam pelacakan.
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card Pemegang Saat Ini (Hanya jika module assignment aktif) */}
          {isAssignmentModuleActive && (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block">
                Pemegang Saat Ini
              </span>

              {activeAssignment ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/80">
                    <div className="w-10 h-10 rounded-full bg-[#102E50] text-[#F2AF3E] font-bold text-sm flex items-center justify-center shrink-0">
                      {activeAssignment.employee.fullName.substring(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900">
                        {activeAssignment.employee.fullName}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {activeAssignment.employee.positionTitle || "Staff"}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {activeAssignment.employee.departmentName}
                      </p>
                    </div>
                  </div>

                  <div className="text-xs space-y-1.5 pt-1">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Tanggal Serah Terima:</span>
                      <span className="font-semibold text-slate-700">
                        {formatDate(activeAssignment.assignedAt)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Kondisi Keluar:</span>
                      <span className="font-semibold text-slate-700">
                        {activeAssignment.conditionOut || "Baik"}
                      </span>
                    </div>
                    {activeAssignment.notes && (
                      <div className="pt-1 text-[11px] text-slate-500 bg-slate-50 p-2 rounded border border-slate-100">
                        <span className="font-semibold block text-slate-600">Catatan:</span>
                        {activeAssignment.notes}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setBastAssignment(activeAssignment)}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-white hover:bg-slate-50 text-[#102E50] border border-slate-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak BAST Penugasan</span>
                    </button>

                    {canWrite && (
                      <button
                        type="button"
                        onClick={() => setIsCheckinModalOpen(true)}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Terima Pengembalian</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center py-4 space-y-2">
                  <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Package className="w-4 h-4" />
                  </div>
                  <p className="text-xs font-medium text-slate-600">Unit Berada di Gudang</p>
                  <p className="text-[11px] text-slate-400">
                    Tidak ada staf yang sedang memegang unit ini.
                  </p>
                  {canWrite && asset.status === "IN_STOCK" && (
                    <button
                      type="button"
                      onClick={() => setIsCheckoutModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-lg text-xs font-semibold transition-colors mt-2"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-sky-600" />
                      <span>Serahkan ke Pegawai</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Card Audit Trail & Metadata */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs text-xs space-y-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-2">
              Informasi Sistem
            </span>
            <div className="flex justify-between">
              <span className="text-slate-400">Dicatat Pada:</span>
              <span className="text-slate-600">{formatDateTime(asset.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Terakhir Diperbarui:</span>
              <span className="text-slate-600">{formatDateTime(asset.updatedAt)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Modals */}
      <AssetFormModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        asset={asset}
        suggestedTagIt={asset.assetTag}
        suggestedTagNonIt={asset.assetTag}
        assetTypes={assetTypes}
        assetLocations={assetLocations}
      />

      <AssetDeleteModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false);
          router.push("/aset");
        }}
        asset={asset}
      />

      <AssetCheckoutModal
        isOpen={isCheckoutModalOpen}
        onClose={() => setIsCheckoutModalOpen(false)}
        asset={asset}
        employees={employees}
      />

      <AssetCheckinModal
        isOpen={isCheckinModalOpen}
        onClose={() => setIsCheckinModalOpen(false)}
        asset={asset}
      />

      {/* Lightbox Zoom Modal Pratinjau Foto Penuh */}
      {isLightboxOpen && asset.imageKey && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setIsLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative bg-white rounded-2xl shadow-2xl border border-slate-700/40 overflow-hidden max-w-2xl w-full max-h-[85vh] flex flex-col"
          >
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <span className="font-mono text-xs font-bold text-[#F2AF3E] bg-white/10 px-2 py-0.5 rounded">
                  {asset.assetTag}
                </span>
                <h4 className="text-sm font-semibold text-white mt-1 truncate">
                  {asset.name}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-slate-100 flex items-center justify-center flex-1 overflow-auto max-h-[70vh]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/assets/images/${asset.imageKey}`}
                alt={asset.name}
                className="max-h-[60vh] max-w-full object-contain rounded-lg shadow-sm"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Pratinjau Cetak BAST */}
      {bastAssignment && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setBastAssignment(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#102E50]/10 text-[#102E50] flex items-center justify-center">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    Pratinjau Berita Acara Serah Terima (BAST)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Siap dicetak atau disimpan sebagai PDF melalui dialog cetak browser
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#102E50] hover:bg-[#1a4473] transition-colors shadow-xs cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#F2AF3E]" />
                  <span>Cetak / Simpan PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBastAssignment(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
                  aria-label="Tutup pratinjau BAST"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto bg-slate-100/70 p-4 sm:p-6">
              <div className="bg-white rounded-xl border border-slate-200 shadow-xs">
                <BastDocumentSheet asset={asset} assignment={bastAssignment} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>

      {/* Konten Cetak BAST Khusus @media print (A4) */}
      {bastAssignment && (
        <div className="hidden print:block">
          <BastDocumentSheet asset={asset} assignment={bastAssignment} />
        </div>
      )}
    </>
  );
}
