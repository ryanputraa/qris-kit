/**
 * EMVCo TLV encoding: every data object is a 2-digit id, a 2-digit length and then
 * `length` characters of value. Lengths count characters (Unicode code points), not
 * bytes, so a merchant name such as "KOPI SÉDAP" has length 10.
 *
 * @packageDocumentation
 */

/** One TLV data object. */
export interface TlvField {
  /** Two-digit tag id, e.g. `"59"`. */
  id: string;
  /** The raw value. For a template this is the encoded child TLV string. */
  value: string;
  /**
   * Parsed children, present when the field is a template (tags 26-51, 62, 64 and
   * 80-99) and its value is itself valid TLV. When set, {@link encodeTlv} encodes the
   * children and ignores `value`.
   */
  children?: TlvField[];
}

/** Thrown by {@link parseTlv} when the input is not valid TLV. */
export class TlvError extends Error {
  /** Character (code point) offset in the parsed string where the problem starts. */
  public readonly position: number;

  constructor(message: string, position: number) {
    super(`${message} (at character ${position})`);
    this.name = "TlvError";
    this.position = position;
  }
}

/**
 * Whether a top-level tag holds a nested template: merchant account information
 * (26-51), additional data (62), the merchant language template (64) and the
 * unreserved templates (80-99).
 */
export function isTemplate(id: string): boolean {
  const n = Number(id);
  return (n >= 26 && n <= 51) || id === "62" || id === "64" || (n >= 80 && n <= 99);
}

/**
 * Parse a TLV string into fields.
 *
 * Template values are parsed one level deep into `children`. When a template's value
 * is not valid TLV it is kept as an opaque `value` without `children`;
 * {@link validate} reports that case.
 *
 * @param input - the TLV text
 * @param nested - parse template values into `children` (default `true`)
 * @throws {@link TlvError} when a header is not two digits plus two digits, or a
 *   length runs past the end of the input
 */
export function parseTlv(input: string, nested = true): TlvField[] {
  const chars = Array.from(input);
  const fields: TlvField[] = [];
  let i = 0;
  while (i < chars.length) {
    if (i + 4 > chars.length) {
      throw new TlvError(`truncated field header "${chars.slice(i).join("")}"`, i);
    }
    const id = chars.slice(i, i + 2).join("");
    const lenText = chars.slice(i + 2, i + 4).join("");
    if (!/^\d{2}$/.test(id)) throw new TlvError(`invalid tag id "${id}"`, i);
    if (!/^\d{2}$/.test(lenText)) {
      throw new TlvError(`invalid length "${lenText}" for tag ${id}`, i + 2);
    }
    const length = Number(lenText);
    const start = i + 4;
    if (start + length > chars.length) {
      throw new TlvError(
        `tag ${id} says ${length} characters but only ${chars.length - start} remain`,
        i,
      );
    }
    const value = chars.slice(start, start + length).join("");
    const field: TlvField = { id, value };
    if (nested && isTemplate(id)) {
      try {
        field.children = parseTlv(value, false);
      } catch {
        // Kept as an opaque value; validate() reports the broken template.
      }
    }
    fields.push(field);
    i = start + length;
  }
  return fields;
}

/** Number of characters (code points) in a value, as TLV lengths count them. */
export function charLength(value: string): number {
  return Array.from(value).length;
}

/**
 * Encode one field as `id + length + value`.
 *
 * @throws Error when the id is not two digits or the value is longer than 99 characters
 */
export function encodeField(id: string, value: string): string {
  if (!/^\d{2}$/.test(id)) throw new Error(`invalid tag id "${id}"`);
  const length = charLength(value);
  if (length > 99) {
    throw new Error(`value for tag ${id} is ${length} characters; the maximum is 99`);
  }
  return `${id}${String(length).padStart(2, "0")}${value}`;
}

/** Encode fields in the given order. Templates with `children` are re-encoded from them. */
export function encodeTlv(fields: readonly TlvField[]): string {
  return fields
    .map((f) => encodeField(f.id, f.children ? encodeTlv(f.children) : f.value))
    .join("");
}

/** The first field with the given id, if any. */
export function findField(fields: readonly TlvField[], id: string): TlvField | undefined {
  return fields.find((f) => f.id === id);
}
