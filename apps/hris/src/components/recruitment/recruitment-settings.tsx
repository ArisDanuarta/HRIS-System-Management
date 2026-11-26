"use client";

import React, { useState, useTransition } from "react";
import { Save, ShieldCheck, Mail } from "lucide-react";
import type { RecruitmentSettingsData } from "@/server/queries/recruitment.queries";
import { updateRecruitmentSettingsAction } from "@/server/actions/recruitment.actions";
import { RECRUITMENT_COPY } from "./copy";

interface RecruitmentSettingsProps {
  initialSettings: RecruitmentSettingsData;
  canManage: boolean;
  onSaved: () => void;
  onNotify: (type: "success" | "error", msg: string) => void;
}

export function RecruitmentSettings({
  initialSettings,
  canManage,
  onSaved,
  onNotify,
}: RecruitmentSettingsProps) {
  const [isPending, startTransition] = useTransition();
  const [retentionYears, setRetentionYears] = useState(initialSettings.retentionYears);
  const [contactEmail, setContactEmail] = useState(initialSettings.contactEmail);
  const [consentText, setConsentText] = useState(initialSettings.consentText);
  const [bumpConsentVersion, setBumpConsentVersion] = useState(false);
  const [positionsRaw, setPositionsRaw] = useState(initialSettings.defaultPositions.join("\n"));
  const [templates, setTemplates] = useState(initialSettings.emailTemplates);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const defaultPositions = positionsRaw
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    startTransition(async () => {
      const res = await updateRecruitmentSettingsAction({
        retentionYears,
        contactEmail: contactEmail.trim(),
        consentText: consentText.trim(),
        bumpConsentVersion,
        defaultPositions,
        emailTemplates: templates,
      });

      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }

      setBumpConsentVersion(false);
      onNotify("success", RECRUITMENT_COPY.settings.savedToast);
      onSaved();
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Masa Simpan & UU PDP */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <ShieldCheck className="w-5 h-5 text-[#102E50]" />
          <div>
            <h3 className="text-sm font-bold text-[#102E50] font-heading">
              Kebijakan Masa Simpan & Persetujuan UU PDP (Versi {initialSettings.consentVersion})
            </h3>
            <p className="text-xs text-slate-500">
              Menentukan teks persetujuan pada halaman /lamar/[slug] dan masa simpan profil CV Vault.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Masa Simpan Berkas Pelamar (Tahun)
            </label>
            <input
              type="number"
              min={1}
              max={10}
              disabled={!canManage}
              value={retentionYears}
              onChange={(e) =>
                setRetentionYears(Math.min(10, Math.max(1, Number(e.target.value) || 2)))
              }
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Permintaan Hapus Data / Kontak HR
            </label>
            <input
              type="email"
              required
              disabled={!canManage}
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Teks Persetujuan UU PDP
          </label>
          <textarea
            rows={4}
            disabled={!canManage}
            value={consentText}
            onChange={(e) => setConsentText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Anda bisa menyisipkan placeholder{" "}
            <code className="bg-slate-100 px-1 rounded">{"{masa simpan}"}</code> dan{" "}
            <code className="bg-slate-100 px-1 rounded">{"{email kontak}"}</code>.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            disabled={!canManage}
            checked={bumpConsentVersion}
            onChange={(e) => setBumpConsentVersion(e.target.checked)}
            className="rounded border-slate-300 text-[#102E50]"
          />
          <span>Naikkan versi persetujuan (menjadi v{initialSettings.consentVersion + 1})</span>
        </label>
      </div>

      {/* Daftar Posisi Standar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-3">
        <h3 className="text-sm font-bold text-[#102E50] font-heading">
          Daftar Posisi Standar
        </h3>
        <p className="text-xs text-slate-500">
          Satu nama posisi per baris sebagai referensi cepat tim HR.
        </p>
        <textarea
          rows={4}
          disabled={!canManage}
          value={positionsRaw}
          onChange={(e) => setPositionsRaw(e.target.value)}
          className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm"
        />
      </div>

      {/* Template Email */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Mail className="w-5 h-5 text-[#102E50]" />
          <div>
            <h3 className="text-sm font-bold text-[#102E50] font-heading">
              Template Pesan Email Pelamar
            </h3>
            <p className="text-xs text-slate-500">
              Placeholder tersedia: <code>{"{nama}"}</code>, <code>{"{posisi}"}</code>,{" "}
              <code>{"{tanggal}"}</code>, <code>{"{lokasi}"}</code>.
            </p>
          </div>
        </div>

        {(
          [
            { key: "received", label: "1. Konfirmasi Lamaran Diterima" },
            { key: "interview", label: "2. Undangan Wawancara" },
            { key: "rejected", label: "3. Pemberitahuan Belum Dapat Dilanjutkan" },
            { key: "outreach", label: "4. Tindak Lanjut Lowongan Baru (CV Vault)" },
          ] as const
        ).map(({ key, label }) => (
          <div key={key} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
            <p className="text-xs font-bold text-[#102E50]">{label}</p>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Subjek</label>
              <input
                type="text"
                disabled={!canManage}
                value={templates[key].subject}
                onChange={(e) =>
                  setTemplates({
                    ...templates,
                    [key]: { ...templates[key], subject: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Isi Email</label>
              <textarea
                rows={3}
                disabled={!canManage}
                value={templates[key].body}
                onChange={(e) =>
                  setTemplates({
                    ...templates,
                    [key]: { ...templates[key], body: e.target.value },
                  })
                }
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-xs"
              />
            </div>
          </div>
        ))}
      </div>

      {canManage && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={isPending}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#102E50] text-white text-xs font-semibold hover:bg-[#0c233d] disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{isPending ? "Menyimpan..." : RECRUITMENT_COPY.settings.saveButton}</span>
          </button>
        </div>
      )}
    </form>
  );
}
