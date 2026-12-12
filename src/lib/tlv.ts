/** EMVCo TLV: a 2-digit id, a 2-digit length, then `length` characters of value. */

export interface TlvField {
  id: string;
  value: string;
  /** Present when the value is itself a TLV template (tags 26-51, 62, 64). */
  children?: TlvField[];
}

export class TlvError extends Error {
  constructor(
    message: string,
    public readonly position: number,
  ) {
    super(`${message} (at character ${position})`);
    this.name = "TlvError";
  }
}

const TEMPLATE_IDS = new Set(["62", "64"]);

export function isTemplate(id: string): boolean {
  const n = Number(id);
  return (n >= 26 && n <= 51) || TEMPLATE_IDS.has(id);
}

/**
 * Parse a TLV string. Lengths count characters (code points), as in the EMVCo spec,
 * so merchant names with non-ASCII letters are handled correctly.
 */
export function parseTlv(input: string, nested = true): TlvField[] {
  const chars = Array.from(input);
  const fields: TlvField[] = [];
  let i = 0;
  while (i < chars.length) {
    if (i + 4 > chars.length) throw new TlvError("truncated tag header", i);
    const id = chars.slice(i, i + 2).join("");
    const lenText = chars.slice(i + 2, i + 4).join("");
    if (!/^\d{2}$/.test(id)) throw new TlvError(`invalid tag id "${id}"`, i);
    if (!/^\d{2}$/.test(lenText)) throw new TlvError(`invalid length "${lenText}" for tag ${id}`, i + 2);
    const length = Number(lenText);
    const start = i + 4;
    if (start + length > chars.length) {
      throw new TlvError(`tag ${id} says ${length} characters but the payload ends early`, i);
    }
    const value = chars.slice(start, start + length).join("");
    const field: TlvField = { id, value };
    if (nested && isTemplate(id)) {
      try {
        field.children = parseTlv(value, false);
      } catch {
        // leave as an opaque value; validate() reports it
      }
    }
    fields.push(field);
    i = start + length;
  }
  return fields;
}

export function encodeField(id: string, value: string): string {
  const length = Array.from(value).length;
  if (!/^\d{2}$/.test(id)) throw new Error(`invalid tag id "${id}"`);
  if (length > 99) throw new Error(`value for tag ${id} is ${length} characters; the maximum is 99`);
  return `${id}${String(length).padStart(2, "0")}${value}`;
}

export function encodeTlv(fields: TlvField[]): string {
  return fields
    .map((f) => encodeField(f.id, f.children ? encodeTlv(f.children) : f.value))
    .join("");
}

export function findField(fields: TlvField[], id: string): TlvField | undefined {
  return fields.find((f) => f.id === id);
}
