import crypto from "node:crypto";

/**
 * Generate password sementara acak yang aman dan memenuhi standar kompleksitas
 * (Standar minimal ≥ 6 karakter, huruf besar, huruf kecil, angka, simbol)
 */
export function generateSecureTemporaryPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const numbers = "23456789";
  const symbols = "!@#$%^&*";

  const allChars = upper + lower + numbers + symbols;

  // Pastikan minimal satu dari tiap grup karakter
  const mustHave = [
    upper[crypto.randomInt(0, upper.length)],
    lower[crypto.randomInt(0, lower.length)],
    numbers[crypto.randomInt(0, numbers.length)],
    symbols[crypto.randomInt(0, symbols.length)],
  ];

  const remainingLength = 8;
  const randomChars = Array.from({ length: remainingLength }, () => {
    return allChars[crypto.randomInt(0, allChars.length)];
  });

  // Gabungkan dan acak urutannya menggunakan Fisher-Yates (CSPRNG)
  const passwordArray = [...mustHave, ...randomChars];
  for (let i = passwordArray.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = passwordArray[i];
    passwordArray[i] = passwordArray[j];
    passwordArray[j] = tmp;
  }

  return `Pspk&${passwordArray.join("")}`;
}
