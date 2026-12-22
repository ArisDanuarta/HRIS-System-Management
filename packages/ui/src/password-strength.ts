export interface PasswordCriteria {
  minLength: boolean;
  hasUpperLower: boolean;
  hasNumber: boolean;
  matchConfirm: boolean;
}

export interface PasswordStrengthMeter {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  barClass: string;
  textClass: string;
}

export interface PasswordEvaluationResult {
  criteria: PasswordCriteria;
  strength: PasswordStrengthMeter;
  isValid: boolean;
}

/**
 * Mengevaluasi kriteria keamanan dan tingkat kekuatan kata sandi baru secara real-time.
 */
export function evaluatePasswordStrength(params: {
  newPassword: string;
  confirmPassword: string;
}): PasswordEvaluationResult {
  const { newPassword, confirmPassword } = params;

  const criteria: PasswordCriteria = {
    minLength: newPassword.length >= 8,
    hasUpperLower: /[a-z]/.test(newPassword) && /[A-Z]/.test(newPassword),
    hasNumber: /[0-9]/.test(newPassword),
    matchConfirm: confirmPassword.length > 0 && newPassword === confirmPassword,
  };

  let strength: PasswordStrengthMeter;
  if (!newPassword) {
    strength = {
      score: 0,
      label: "Belum diisi",
      barClass: "bg-slate-200",
      textClass: "text-slate-500",
    };
  } else {
    let rawScore = 0;
    if (criteria.minLength) rawScore++;
    if (criteria.hasUpperLower) rawScore++;
    if (criteria.hasNumber) rawScore++;
    if (/[^a-zA-Z0-9]/.test(newPassword)) rawScore++;

    if (rawScore <= 1) {
      strength = {
        score: 1,
        label: "Lemah",
        barClass: "bg-[#a8281c]",
        textClass: "text-[#a8281c]",
      };
    } else if (rawScore === 2) {
      strength = {
        score: 2,
        label: "Cukup",
        barClass: "bg-[#f2af3e]",
        textClass: "text-[#805600]",
      };
    } else if (rawScore === 3) {
      strength = {
        score: 3,
        label: "Kuat",
        barClass: "bg-[#0874aa]",
        textClass: "text-[#0874aa]",
      };
    } else {
      strength = {
        score: 4,
        label: "Sangat kuat",
        barClass: "bg-emerald-600",
        textClass: "text-emerald-700",
      };
    }
  }

  const isValid =
    criteria.minLength &&
    criteria.hasUpperLower &&
    criteria.hasNumber &&
    criteria.matchConfirm;

  return { criteria, strength, isValid };
}
