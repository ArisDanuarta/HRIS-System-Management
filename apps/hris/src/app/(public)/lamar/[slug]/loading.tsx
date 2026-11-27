import { PspkLoader } from "@pspk/ui";

export default function PublicApplyLoading() {
  return (
    <div className="bg-white rounded-2xl border border-[#e1e6ed] shadow-xs">
      <PspkLoader fullScreen={false} label="Memuat informasi lowongan..." />
    </div>
  );
}
