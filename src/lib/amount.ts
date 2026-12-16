/** Longest value EMVCo allows in tags 54 (amount) and 56 (fixed fee). */
export const MAX_AMOUNT_LENGTH = 13;

/**
 * Whether a string is a canonical amount as this library writes it: digits, no leading
 * zeros, at most 2 decimals with no trailing zeros, greater than zero and at most 13
 * characters long.
 */
export function isCanonicalAmount(amount: string): boolean {
  return (
    /^(?:0|[1-9]\d*)(?:\.\d?[1-9])?$/.test(amount) &&
    amount.length <= MAX_AMOUNT_LENGTH &&
    Number(amount) > 0
  );
}

/**
 * Normalise an amount for tag 54 or 56: `25000`, `"25000.00"` and `"025000"` all become
 * `"25000"`; `"12500.50"` becomes `"12500.5"`.
 *
 * @param amount - a positive number, or a string with `.` as the decimal mark
 * @throws RangeError when the amount is not a positive number, has more than 2
 *   decimals (the minor unit of IDR) or does not fit in 13 characters
 */
export function formatAmount(amount: number | string): string {
  if (typeof amount === "number" && !(Number.isFinite(amount) && amount > 0)) {
    throw new RangeError("Amount must be a positive number.");
  }
  const text = typeof amount === "number" ? String(amount) : amount.trim().replace(/[\s_]/g, "");
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text);
  if (!match) throw new RangeError(`"${String(amount)}" is not a number.`);
  const whole = (match[1] ?? "").replace(/^0+(?=\d)/, "");
  const decimals = match[2] ?? "";
  if (decimals.length > 2) {
    throw new RangeError(`"${String(amount)}" has more than 2 decimals; rupiah amounts allow at most 2.`);
  }
  const trimmed = decimals.replace(/0+$/, "");
  const out = trimmed ? `${whole}.${trimmed}` : whole;
  if (!(Number(out) > 0)) throw new RangeError("Amount must be greater than zero.");
  if (out.length > MAX_AMOUNT_LENGTH) {
    throw new RangeError(`"${out}" is longer than ${MAX_AMOUNT_LENGTH} characters, the limit for QR amounts.`);
  }
  return out;
}

/**
 * Normalise a percentage convenience fee for tag 57: more than 0 and less than 100,
 * at most 2 decimals, so it fits the 5-character limit (`"99.99"`).
 *
 * @param value - e.g. `0.7`, `"2.5"` or `"2,5"` (a comma is read as the decimal mark)
 * @throws RangeError when the value is out of range or has more than 2 decimals
 */
export function formatPercent(value: number | string): string {
  const text = typeof value === "number" ? String(value) : value.trim().replace(",", ".");
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text);
  if (!match) throw new RangeError(`Percentage fee "${String(value)}" is not a number.`);
  const decimals = match[2] ?? "";
  if (decimals.length > 2) {
    throw new RangeError(`Percentage fee "${String(value)}" has more than 2 decimals.`);
  }
  const whole = (match[1] ?? "").replace(/^0+(?=\d)/, "");
  const trimmed = decimals.replace(/0+$/, "");
  const out = trimmed ? `${whole}.${trimmed}` : whole;
  const n = Number(out);
  if (!(n > 0 && n < 100)) {
    throw new RangeError("Percentage fee must be more than 0 and less than 100.");
  }
  return out;
}

const SUFFIXES: Record<string, number> = { rb: 3, ribu: 3, k: 3, jt: 6, juta: 6 };

/** Move the decimal point `places` digits to the right, without floating-point error. */
function shiftDecimal(text: string, places: number): string {
  const [whole = "", frac = ""] = text.split(".");
  const padded = frac.padEnd(places, "0");
  const rest = padded.slice(places);
  return `${whole}${padded.slice(0, places)}${rest ? `.${rest}` : ""}`;
}

/**
 * Read an amount the way people write prices in Indonesia and return it in the
 * canonical form of {@link formatAmount}.
 *
 * - `"Rp 25.000"`, `"Rp25.000,-"`, `"IDR 25000"` → `"25000"`
 * - `"25.000,50"` → `"25000.5"` (dot groups thousands, comma marks decimals)
 * - `"25rb"`, `"25 ribu"`, `"25k"` → `"25000"`; `"1,5jt"` → `"1500000"`
 *
 * A comma followed by exactly three digits (`"25,000"`) is refused rather than
 * guessed, because it means 25 in Indonesian notation and 25 000 in English.
 *
 * @throws RangeError when the text cannot be read as a positive amount
 */
export function parseRupiah(input: string): string {
  let text = input
    .trim()
    .toLowerCase()
    .replace(/^(?:rp\.?|idr)/, "")
    .replace(/(?:rp|idr)$/, "")
    .replace(/[\s_]/g, "")
    .replace(/[,.]-+$/, "");
  let places = 0;
  const suffix = /(ribu|rb|k|juta|jt)$/.exec(text)?.[1];
  if (suffix) {
    places = SUFFIXES[suffix] ?? 0;
    text = text.slice(0, -suffix.length);
  }
  if (text.includes(",")) {
    if (/^\d{1,3},\d{3}$/.test(text) && !places) {
      throw new RangeError(
        `"${input.trim()}" is ambiguous: write 25.000 for twenty-five thousand (a comma marks decimals in rupiah).`,
      );
    }
    if (!/^\d{1,3}(?:\.\d{3})*,\d*$|^\d+,\d*$/.test(text)) {
      throw new RangeError(`Cannot read "${input.trim()}" as a rupiah amount.`);
    }
    text = text.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(text) && !places) {
    text = text.replace(/\./g, "");
  }
  if (!/^\d+(?:\.\d*)?$/.test(text)) {
    throw new RangeError(`Cannot read "${input.trim()}" as a rupiah amount.`);
  }
  return formatAmount(places ? shiftDecimal(text, places) : text);
}
