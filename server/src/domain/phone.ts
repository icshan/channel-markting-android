import { createHash } from "node:crypto";

export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/[^\d]/g, "");
  if (digits.length < 8 || digits.length > 18) {
    throw new Error("Phone number must contain 8 to 18 digits.");
  }
  return `+${digits}`;
}

export function phoneHash(phoneE164: string): string {
  return createHash("sha256").update(phoneE164).digest("hex");
}

export function countryCodeFromE164(phoneE164: string): string {
  const digits = phoneE164.replace(/[^\d]/g, "");
  return digits.slice(0, Math.min(3, digits.length));
}

