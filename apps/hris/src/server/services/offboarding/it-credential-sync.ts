export type CredentialSyncState = "READY" | "PARTIAL" | "PENDING";

export interface CredentialSyncInfo {
  state: CredentialSyncState;
  credentialFound: boolean;
  isActive: boolean;
  picChanged: boolean;
  currentPicName: string | null;
  passwordRotated: boolean;
  lastRotatedAt: string | null;
  picStatusText: string;
  passwordStatusText: string;
  summaryLabel: string;
  suggestedNote: string | null;
}

export interface CredentialSnapshotForSync {
  picEmployeeId: string | null;
  picEmployeeName: string | null;
  isActive: boolean;
  lastRotatedAt: Date | null;
}

export interface EvaluateCredentialSyncParams {
  offboardingEmployeeId: string;
  offboardingEmployeeName: string;
  referenceDate: Date;
  credential: CredentialSnapshotForSync | null;
}

function formatRotationTimestamp(date: Date): string {
  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
}

/**
 * Mengevaluasi kesinkronan tugas offboarding kredensial terhadap status nyata di System Management.
 * Hanya membaca metadata status PIC, keaktifan, dan waktu rotasi kata sandi (tanpa menyentuh sandi).
 */
export function evaluateCredentialSyncStatus(
  params: EvaluateCredentialSyncParams,
): CredentialSyncInfo {
  const { offboardingEmployeeId, offboardingEmployeeName, referenceDate, credential } = params;

  if (!credential) {
    return {
      state: "READY",
      credentialFound: false,
      isActive: false,
      picChanged: true,
      currentPicName: null,
      passwordRotated: true,
      lastRotatedAt: null,
      picStatusText: "Akun dihapus di System Management",
      passwordStatusText: "Tidak lagi tersimpan aktif",
      summaryLabel: "Akun kredensial sudah dihapus di System Management",
      suggestedNote: "Terverifikasi di System Management: akun kredensial sudah dihapus.",
    };
  }

  const picChanged = credential.picEmployeeId !== offboardingEmployeeId;
  const currentPicName = credential.picEmployeeName;
  const passwordRotated = Boolean(
    credential.lastRotatedAt && credential.lastRotatedAt.getTime() >= referenceDate.getTime(),
  );
  const lastRotatedIso = credential.lastRotatedAt ? credential.lastRotatedAt.toISOString() : null;

  const picStatusText = picChanged
    ? currentPicName
      ? `PIC dialihkan ke ${currentPicName}`
      : "PIC sudah dilepas"
    : `PIC masih ${offboardingEmployeeName}`;

  const passwordStatusText =
    passwordRotated && credential.lastRotatedAt
      ? `Kata sandi diganti (${formatRotationTimestamp(credential.lastRotatedAt)})`
      : "Kata sandi belum diganti";

  if (!credential.isActive) {
    const extraParts: string[] = ["akun dinonaktifkan"];
    if (picChanged) {
      extraParts.push(currentPicName ? `PIC dialihkan ke ${currentPicName}` : "PIC dilepas");
    }
    if (passwordRotated) {
      extraParts.push("kata sandi diperbarui");
    }
    return {
      state: "READY",
      credentialFound: true,
      isActive: false,
      picChanged,
      currentPicName,
      passwordRotated,
      lastRotatedAt: lastRotatedIso,
      picStatusText: picChanged ? picStatusText : "Akun dinonaktifkan di System Management",
      passwordStatusText: passwordRotated ? passwordStatusText : "Akun sudah tidak aktif",
      summaryLabel: "Kredensial sudah dinonaktifkan di System Management",
      suggestedNote: `Terverifikasi di System Management: ${extraParts.join(", ")}.`,
    };
  }

  if (picChanged && passwordRotated) {
    const picPart = currentPicName ? `PIC dialihkan ke ${currentPicName}` : "PIC dilepas";
    return {
      state: "READY",
      credentialFound: true,
      isActive: true,
      picChanged: true,
      currentPicName,
      passwordRotated: true,
      lastRotatedAt: lastRotatedIso,
      picStatusText,
      passwordStatusText,
      summaryLabel: "PIC & kata sandi sudah diperbarui di System Management",
      suggestedNote: `Terverifikasi di System Management: ${picPart} dan kata sandi telah diganti.`,
    };
  }

  if (picChanged || passwordRotated) {
    const pendingHint = !picChanged
      ? "PIC masih perlu dialihkan atau dilepas."
      : "Kata sandi masih perlu diganti.";
    const donePart = picChanged
      ? currentPicName
        ? `PIC dialihkan ke ${currentPicName}`
        : "PIC dilepas"
      : "kata sandi telah diganti";

    return {
      state: "PARTIAL",
      credentialFound: true,
      isActive: true,
      picChanged,
      currentPicName,
      passwordRotated,
      lastRotatedAt: lastRotatedIso,
      picStatusText,
      passwordStatusText,
      summaryLabel: `Baru sebagian diperbarui — ${pendingHint}`,
      suggestedNote: `Pembaruan sebagian di System Management: ${donePart}.`,
    };
  }

  return {
    state: "PENDING",
    credentialFound: true,
    isActive: true,
    picChanged: false,
    currentPicName,
    passwordRotated: false,
    lastRotatedAt: lastRotatedIso,
    picStatusText,
    passwordStatusText,
    summaryLabel: "Belum ada perubahan di System Management",
    suggestedNote: null,
  };
}
