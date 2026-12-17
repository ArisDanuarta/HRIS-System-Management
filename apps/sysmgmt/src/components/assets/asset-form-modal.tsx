"use client";

import React, { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { SerializedAsset } from "@/server/queries/asset.queries";
import {
  createAssetAction,
  getNextAssetTagAction,
  updateAssetAction,
} from "@/server/actions/asset.actions";
import { formatRupiah } from "@pspk/shared";
import { SerializedAssetType, SerializedAssetLocation } from "@/server/queries/settings.queries";
import {
  X,
  Package,
  Sparkles,
  Loader2,
  AlertCircle,
  Laptop,
  CheckCircle2,
  Settings,
  Camera,
  Trash2,
  Upload,
  Image as ImageIcon,
} from "lucide-react";

interface AssetFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset?: SerializedAsset | null;
  suggestedTagIt: string;
  suggestedTagNonIt: string;
  assetTypes?: SerializedAssetType[];
  assetLocations?: SerializedAssetLocation[];
}



function AssetFormInnerModal({
  onClose,
  asset,
  suggestedTagIt,
  suggestedTagNonIt,
  assetTypes = [],
  assetLocations = [],
}: {
  onClose: () => void;
  asset?: SerializedAsset | null;
  suggestedTagIt: string;
  suggestedTagNonIt: string;
  assetTypes?: SerializedAssetType[];
  assetLocations?: SerializedAssetLocation[];
}) {
  const router = useRouter();
  const isEdit = Boolean(asset);

  const [category, setCategory] = useState<"IT" | "NON_IT">(asset?.category || "IT");

  const availableTypes = assetTypes.filter((t) => t.isActive && t.category === category);
  const typeOptions =
    availableTypes.length > 0
      ? [...availableTypes.map((t) => t.name), "Lainnya"]
      : category === "IT"
        ? ["Laptop", "Monitor", "PC Desktop", "Printer & Scanner", "Router / Jaringan", "Proyektor", "Lainnya"]
        : ["Meja Kerja", "Kursi Kerja", "Lemari Arsip", "Kendaraan Operasional", "Lainnya"];

  const [type, setType] = useState(() => {
    if (!asset) return typeOptions[0] || "Laptop";
    return typeOptions.includes(asset.type) ? asset.type : "Lainnya";
  });
  const [customType, setCustomType] = useState(() => {
    if (!asset) return "";
    return typeOptions.includes(asset.type) ? "" : asset.type;
  });
  const [name, setName] = useState(asset?.name || "");
  const [brand, setBrand] = useState(asset?.brand || "");
  const [model, setModel] = useState(asset?.model || "");
  const [serialNumber, setSerialNumber] = useState(asset?.serialNumber || "");
  const [assetTag, setAssetTag] = useState(() => {
    if (asset?.assetTag) return asset.assetTag;
    return suggestedTagIt;
  });
  const [purchaseDate, setPurchaseDate] = useState(() => {
    if (asset?.purchaseDate) {
      return new Date(asset.purchaseDate).toISOString().split("T")[0] || "";
    }
    return new Date().toISOString().split("T")[0] || "";
  });
  const [purchasePrice, setPurchasePrice] = useState<number | "">(
    asset?.purchasePrice !== undefined && asset?.purchasePrice !== null
      ? asset.purchasePrice
      : "",
  );
  const [status, setStatus] = useState<"IN_STOCK" | "ASSIGNED" | "MAINTENANCE" | "RETIRED" | "LOST">(
    asset?.status || "IN_STOCK",
  );
  const [location, setLocation] = useState(asset?.location || "Kantor PSPK");
  const [notes, setNotes] = useState(asset?.notes || "");

  // Image Upload State
  const [imageKey, setImageKey] = useState<string | null>(asset?.imageKey || null);
  const [imagePreview, setImagePreview] = useState<string | null>(
    asset?.imageKey ? `/api/assets/images/${asset.imageKey}` : null,
  );
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = async (file: File) => {
    setUploadError(null);

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      setUploadError("Format berkas tidak didukung. Harap pilih gambar JPG, PNG, atau WebP.");
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      setUploadError("Ukuran gambar melebihi batas 3 MB. Harap perkecil ukuran berkas.");
      return;
    }

    setIsUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/assets/upload-image", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setUploadError(data.error || "Gagal mengunggah gambar aset.");
        return;
      }

      setImageKey(data.key);
      setImagePreview(data.url || URL.createObjectURL(file));
    } catch {
      setUploadError("Terjadi kesalahan jaringan saat mengunggah foto.");
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleRemoveImage = () => {
    setImageKey(null);
    setImagePreview(null);
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshingTag, setIsRefreshingTag] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCategoryChange = (newCat: "IT" | "NON_IT") => {
    setCategory(newCat);
    if (!isEdit) {
      setAssetTag(newCat === "IT" ? suggestedTagIt : suggestedTagNonIt);
      if (newCat === "NON_IT" && type === "Laptop") {
        setType("Meja Kerja");
      } else if (newCat === "IT" && type === "Meja Kerja") {
        setType("Laptop");
      }
    }
  };

  const handleAutoGenerateTag = async () => {
    setIsRefreshingTag(true);
    try {
      const res = await getNextAssetTagAction(category);
      if (res.ok) {
        setAssetTag(res.assetTag);
        return;
      }
    } catch {
      // Gunakan saran awal dari server render jika gagal menghubungi endpoint
    } finally {
      setIsRefreshingTag(false);
    }
    setAssetTag(category === "IT" ? suggestedTagIt : suggestedTagNonIt);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const resolvedType = type === "Lainnya" ? customType.trim() : type;
    if (!resolvedType) {
      setErrorMsg("Tipe/kategori aset wajib diisi.");
      return;
    }

    if (!name.trim()) {
      setErrorMsg("Nama aset wajib diisi.");
      return;
    }

    if (!assetTag.trim()) {
      setErrorMsg("Tag aset wajib diisi.");
      return;
    }

    setIsSubmitting(true);

    try {
      if (isEdit && asset) {
        const res = await updateAssetAction({
          id: asset.id,
          category,
          type: resolvedType,
          name: name.trim(),
          brand: brand.trim() || null,
          model: model.trim() || null,
          serialNumber: serialNumber.trim() || null,
          assetTag: assetTag.trim(),
          purchaseDate: purchaseDate || null,
          purchasePrice: purchasePrice === "" ? null : Number(purchasePrice),
          status,
          location: location.trim() || null,
          notes: notes.trim() || null,
          imageKey: imageKey || null,
        });

        if (!res.ok) {
          setErrorMsg(res.error || "Gagal memperbarui data aset.");
          setIsSubmitting(false);
          return;
        }
      } else {
        const res = await createAssetAction({
          category,
          type: resolvedType,
          name: name.trim(),
          brand: brand.trim() || null,
          model: model.trim() || null,
          serialNumber: serialNumber.trim() || null,
          assetTag: assetTag.trim(),
          purchaseDate: purchaseDate || null,
          purchasePrice: purchasePrice === "" ? null : Number(purchasePrice),
          status,
          location: location.trim() || null,
          notes: notes.trim() || null,
          imageKey: imageKey || null,
        });

        if (!res.ok) {
          setErrorMsg(res.error || "Gagal menambahkan aset baru.");
          setIsSubmitting(false);
          return;
        }
      }

      router.refresh();
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Terjadi kesalahan sistem.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header Modal */}
        <div className="px-6 py-4 border-b border-slate-200/80 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#102E50]/10 text-[#102E50] flex items-center justify-center border border-[#102E50]/20">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 font-serif">
                {isEdit ? "Ubah Data Aset" : "Catat Aset Baru"}
              </h3>
              <p className="text-xs text-slate-500">
                {isEdit
                  ? `Perbarui spesifikasi dan status unit (${asset?.assetTag})`
                  : "Tambahkan barang baru ke dalam katalog inventaris lembaga"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Kategori Aset (IT vs Non-IT) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              Kategori Aset <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleCategoryChange("IT")}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold transition-all ${
                  category === "IT"
                    ? "bg-[#102E50] text-white border-[#102E50] shadow-xs"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Laptop className="w-4 h-4" />
                <span>Perangkat IT & Elektronik</span>
              </button>
              <button
                type="button"
                onClick={() => handleCategoryChange("NON_IT")}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold transition-all ${
                  category === "NON_IT"
                    ? "bg-[#102E50] text-white border-[#102E50] shadow-xs"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Package className="w-4 h-4" />
                <span>Fasilitas & Non-IT (Meja, Gedung)</span>
              </button>
            </div>
          </div>

          {/* Tag Aset & Generator Otomatis */}
          <div className="bg-slate-50/80 p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-800">
                Tag Aset Unik (Barcode / Label) <span className="text-rose-500">*</span>
              </label>
              {!isEdit && (
                <button
                  type="button"
                  disabled={isRefreshingTag}
                  onClick={() => void handleAutoGenerateTag()}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 hover:text-amber-900 bg-amber-100/70 hover:bg-amber-100 px-2.5 py-1 rounded-md border border-amber-300/80 transition-colors disabled:opacity-60"
                >
                  {isRefreshingTag ? (
                    <Loader2 className="w-3.5 h-3.5 text-amber-600 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  )}
                  Format Standar PSPK
                </button>
              )}
            </div>
            <input
              type="text"
              required
              value={assetTag}
              onChange={(e) => setAssetTag(e.target.value.toUpperCase())}
              placeholder="Contoh: PSPK-IT-2026-0001"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold tracking-wider text-[#102E50] focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none uppercase"
            />
            <p className="text-[11px] text-slate-500">
              Kode penanda unik yang ditempel pada fisik barang untuk audit dan inventarisasi berkala.
            </p>
          </div>

          {/* Nama & Tipe Barang */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nama Aset <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="mis. MacBook Pro M3 14 Inch"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Jenis / Tipe Barang <span className="text-rose-500">*</span>
                </label>
                <a
                  href="/pengaturan?tab=assets"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#102E50] hover:text-[#1a4473] hover:underline flex items-center gap-1"
                  title="Kelola Master Tipe di Pengaturan"
                >
                  <Settings className="w-2.5 h-2.5" />
                  <span>Master Tipe</span>
                </a>
              </div>
              <select
                value={type}
                onChange={(e) => setType(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              >
                {typeOptions.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {type === "Lainnya" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Sebutkan Jenis Barang <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={customType}
                onChange={(e) => setCustomType(e.target.value)}
                placeholder="mis. Mic Wireless, Kamera Mirrorless, dll."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              />
            </div>
          )}

          {/* Brand, Model, Serial Number */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Merek / Brand</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="mis. Apple, Dell, IKEA"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Model / Tipe Seri</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                placeholder="mis. Space Black 512GB"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nomor Seri (S/N)</label>
              <input
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="mis. C02XYZ12345"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 font-mono focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              />
            </div>
          </div>

          {/* Tanggal & Harga Pembelian */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Tanggal Pembelian / Perolehan
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">Harga Perolehan (Rp)</label>
                {purchasePrice !== "" && (
                  <span className="text-[11px] font-bold text-emerald-700">
                    {formatRupiah(purchasePrice)}
                  </span>
                )}
              </div>
              <input
                type="number"
                min="0"
                step="1000"
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value ? Number(e.target.value) : "")}
                placeholder="Contoh: 15000000"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              />
            </div>
          </div>

          {/* Status & Lokasi Penempatan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Status Ketersediaan <span className="text-rose-500">*</span>
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(
                    e.target.value as "IN_STOCK" | "ASSIGNED" | "MAINTENANCE" | "RETIRED" | "LOST",
                  )
                }
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              >
                <option value="IN_STOCK">Tersedia di Gudang (IN_STOCK)</option>
                <option value="ASSIGNED">Sedang Dipinjamkan (ASSIGNED)</option>
                <option value="MAINTENANCE">Dalam Servis / Perbaikan (MAINTENANCE)</option>
                <option value="RETIRED">Afkir / Tidak Digunakan (RETIRED)</option>
                <option value="LOST">Hilang (LOST)</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700">
                  Lokasi Fisik Penempatan
                </label>
                <a
                  href="/pengaturan?tab=assets"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#102E50] hover:text-[#1a4473] hover:underline flex items-center gap-1"
                  title="Kelola Master Lokasi di Pengaturan"
                >
                  <Settings className="w-2.5 h-2.5" />
                  <span>Master Lokasi</span>
                </a>
              </div>
              <input
                type="text"
                list="asset-locations-datalist"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Pilih atau ketik lokasi ruangan"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none"
              />
              <datalist id="asset-locations-datalist">
                {assetLocations
                  .filter((l) => l.isActive)
                  .map((l) => (
                    <option
                      key={l.id}
                      value={l.name + (l.floor ? ` (${l.floor})` : "")}
                    />
                  ))}
              </datalist>
            </div>
          </div>

          {/* Foto Fisik Aset (Opsional) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <Camera className="w-3.5 h-3.5 text-[#102E50]" />
                <span>Foto Fisik Inventaris</span>
                <span className="text-[11px] font-normal text-slate-400">(Opsional)</span>
              </label>
              {imagePreview && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Foto Terlampir
                </span>
              )}
            </div>

            <input
              type="file"
              ref={fileInputRef}
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileUpload(file);
              }}
            />

            {imagePreview ? (
              <div className="relative p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-4 transition-all hover:border-slate-300">
                <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0 shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imagePreview}
                    alt="Pratinjau Foto Aset"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                    <span>Foto unit aset terunggah</span>
                  </p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Foto fisik ini akan tampil pada katalog inventaris dan memudahkan verifikasi kondisi fisik barang.
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isUploadingImage || isSubmitting}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#102E50] hover:text-[#1a4473] bg-white px-2.5 py-1 rounded-md border border-slate-200 hover:border-[#102E50]/40 transition-colors shadow-2xs cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Ganti Foto</span>
                    </button>
                    <button
                      type="button"
                      disabled={isUploadingImage || isSubmitting}
                      onClick={handleRemoveImage}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 bg-rose-50/60 hover:bg-rose-50 px-2.5 py-1 rounded-md border border-rose-200 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Hapus Foto</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileUpload(file);
                }}
                onClick={() => {
                  if (!isUploadingImage && !isSubmitting) {
                    fileInputRef.current?.click();
                  }
                }}
                className={`relative border-2 border-dashed rounded-xl p-4 sm:p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                  isDragOver
                    ? "border-[#102E50] bg-[#102E50]/5"
                    : "border-slate-300 hover:border-[#102E50]/60 hover:bg-slate-50/60 bg-slate-50/30"
                }`}
              >
                {isUploadingImage ? (
                  <div className="flex flex-col items-center gap-2 py-2">
                    <Loader2 className="w-6 h-6 text-[#102E50] animate-spin" />
                    <p className="text-xs font-semibold text-slate-700">Mengunggah foto aset...</p>
                    <p className="text-[11px] text-slate-500">Memvalidasi dan menyimpan ke direktori aman</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 py-1">
                    <div className="w-9 h-9 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 mb-1">
                      <Camera className="w-4 h-4 text-slate-600" />
                    </div>
                    <p className="text-xs font-semibold text-slate-800">
                      Klik atau seret foto fisik aset ke area ini
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Mendukung format JPG, PNG, atau WebP (Ukuran maksimal 3 MB)
                    </p>
                  </div>
                )}
              </div>
            )}

            {uploadError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-2 text-rose-700 text-[11px]">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>

          {/* Catatan / Keterangan Tambahan */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Catatan Spesifikasi / Kondisi Barang
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Kondisi fisik, kelengkapan adaptor, garansi sampai tanggal X, dll."
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs text-slate-900 focus:ring-2 focus:ring-[#102E50] focus:border-transparent outline-none resize-none"
            />
          </div>

          {/* Action Buttons */}
          <div className="pt-3 border-t border-slate-200/80 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#102E50] text-white text-xs font-semibold rounded-lg hover:bg-[#1a4473] transition-colors disabled:opacity-50 shadow-xs"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#F2AF3E]" />
                  <span>{isEdit ? "Simpan Perubahan" : "Simpan Aset Baru"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AssetFormModal(props: AssetFormModalProps) {
  if (!props.isOpen) return null;
  return <AssetFormInnerModal key={props.asset?.id || "new-asset"} {...props} />;
}
