// Phone helpers. Numbers are stored in E.164 (+267XXXXXXXX).
// Botswana numbers are entered locally as 7 digits (landline) or 8 digits
// (mobile, starting with 7) and normalised automatically.

const BW_CODE = "267";

/**
 * Normalise a phone number to E.164. Returns null if it isn't valid.
 *   "71 234 567"      -> "+26771234567"
 *   "241 2345"        -> "+2672412345"
 *   "+267 71234567"   -> "+26771234567"
 *   "0026771234567"   -> "+26771234567"
 *   "+27 82 123 4567" -> "+27821234567" (other countries kept as given)
 */
export function normalizePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  const hasPlus = trimmed.startsWith("+");
  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;

  if (!hasPlus && digits.startsWith("00")) digits = digits.slice(2);
  else if (!hasPlus && (digits.length === 7 || digits.length === 8)) {
    return isValidBwLocal(digits) ? `+${BW_CODE}${digits}` : null;
  }

  if (digits.startsWith(BW_CODE)) {
    const local = digits.slice(BW_CODE.length);
    return isValidBwLocal(local) ? `+${digits}` : null;
  }

  // Other country: plain E.164 length check.
  if (digits.length >= 8 && digits.length <= 15 && !digits.startsWith("0")) return `+${digits}`;
  return null;
}

function isValidBwLocal(local: string): boolean {
  if (local.length === 8) return local.startsWith("7"); // mobiles 71–77
  if (local.length === 7) return /^[2-6]/.test(local); // landlines
  return false;
}

/** Display format: "+267 71 234 567" for BW mobiles, "+267 241 2345" for landlines. */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return "";
  if (e164.startsWith(`+${BW_CODE}`)) {
    const l = e164.slice(4);
    if (l.length === 8) return `+267 ${l.slice(0, 2)} ${l.slice(2, 5)} ${l.slice(5)}`;
    if (l.length === 7) return `+267 ${l.slice(0, 3)} ${l.slice(3)}`;
  }
  return e164;
}

export function telHref(e164: string): string {
  return `tel:${e164}`;
}

/** https://wa.me/267XXXXXXXX?text=... */
export function whatsappHref(e164: string, message?: string): string {
  const base = `https://wa.me/${e164.replace(/\D/g, "")}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
