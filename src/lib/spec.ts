import { cleanPayload } from "./clean.js";
import { charLength, parseTlv, type TlvField } from "./tlv.js";

/** Business size codes QRIS puts in sub-tag 03 of the merchant account templates. */
export const MERCHANT_CRITERIA: Readonly<Record<string, string>> = {
  UMI: "Usaha Mikro",
  UKE: "Usaha Kecil",
  UME: "Usaha Menengah",
  UBE: "Usaha Besar",
  URE: "Usaha Reguler",
};

/**
 * Look a key up in one of the tables below. Only the table's own entries count, so a
 * value such as `"toString"` read from a payload does not find an inherited property.
 */
export function lookup(table: Readonly<Record<string, string>>, key: string): string | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

/** Globally unique identifier of the national QRIS template, which carries the NMID. */
export const QRIS_GLOBAL_ID = "ID.CO.QRIS.WWW";

const ROOT_NAMES: Readonly<Record<string, string>> = {
  "00": "Payload Format Indicator",
  "01": "Point of Initiation Method",
  "52": "Merchant Category Code",
  "53": "Transaction Currency",
  "54": "Transaction Amount",
  "55": "Tip or Convenience Indicator",
  "56": "Convenience Fee (Fixed)",
  "57": "Convenience Fee (Percentage)",
  "58": "Country Code",
  "59": "Merchant Name",
  "60": "Merchant City",
  "61": "Postal Code",
  "62": "Additional Data Field Template",
  "63": "CRC",
  "64": "Merchant Information - Language Template",
};

const ACCOUNT_CHILD_NAMES: Readonly<Record<string, string>> = {
  "00": "Globally Unique Identifier",
  "01": "Merchant PAN",
  "02": "Merchant ID",
  "03": "Merchant Criteria",
};

const ADDITIONAL_CHILD_NAMES: Readonly<Record<string, string>> = {
  "01": "Bill Number",
  "02": "Mobile Number",
  "03": "Store Label",
  "04": "Loyalty Number",
  "05": "Reference Label",
  "06": "Customer Label",
  "07": "Terminal Label",
  "08": "Purpose of Transaction",
  "09": "Additional Consumer Data Request",
  "10": "Merchant Tax ID",
  "11": "Merchant Channel",
};

const LANGUAGE_CHILD_NAMES: Readonly<Record<string, string>> = {
  "00": "Language Preference",
  "01": "Merchant Name - Alternate Language",
  "02": "Merchant City - Alternate Language",
};

/** Keys {@link decode} uses for the tag 62 sub-fields in `QrisInfo.additional`. */
export const ADDITIONAL_KEYS: Readonly<Record<string, string>> = {
  "01": "billNumber",
  "02": "mobileNumber",
  "03": "storeLabel",
  "04": "loyaltyNumber",
  "05": "referenceLabel",
  "06": "customerLabel",
  "07": "terminalLabel",
  "08": "purposeOfTransaction",
  "09": "additionalConsumerDataRequest",
  "10": "merchantTaxId",
  "11": "merchantChannel",
};

/**
 * The EMVCo name of a field.
 *
 * @param id - the tag id
 * @param parent - the id of the enclosing template, for sub-fields
 */
export function fieldName(id: string, parent?: string): string {
  const n = Number(id);
  if (parent === undefined) {
    const known = lookup(ROOT_NAMES, id);
    if (known) return known;
    if (n >= 2 && n <= 25) return "Merchant Account Information (card network)";
    if (n >= 26 && n <= 51) return "Merchant Account Information";
    if (n >= 65 && n <= 79) return "Reserved for future use";
    if (n >= 80 && n <= 99) return "Unreserved Template";
    return "Unknown";
  }
  const p = Number(parent);
  if (p >= 26 && p <= 51) return lookup(ACCOUNT_CHILD_NAMES, id) ?? "Payment network specific";
  if (parent === "62") {
    const known = lookup(ADDITIONAL_CHILD_NAMES, id);
    if (known) return known;
    return n >= 50 ? "Payment system specific template" : "Reserved for future use";
  }
  if (parent === "64") return lookup(LANGUAGE_CHILD_NAMES, id) ?? "Reserved for future use";
  if (id === "00") return "Globally Unique Identifier";
  return "Context specific data";
}

function meaning(id: string, value: string, parent?: string): string | undefined {
  if (parent === undefined) {
    switch (id) {
      case "01":
        return value === "11" ? "static: the payer types the amount" : value === "12" ? "dynamic: the amount is fixed" : undefined;
      case "53":
        return value === "360" ? "IDR, Indonesian rupiah" : undefined;
      case "58":
        return value === "ID" ? "Indonesia" : undefined;
      case "55":
        return lookup(
          { "01": "payer is asked for a tip", "02": "fixed convenience fee in tag 56", "03": "percentage fee in tag 57" },
          value,
        );
      default:
        return undefined;
    }
  }
  const p = Number(parent);
  if (p >= 26 && p <= 51) {
    if (id === "03") return lookup(MERCHANT_CRITERIA, value);
    if (id === "00" && value === QRIS_GLOBAL_ID) return "national QRIS template; sub-tag 02 is the NMID";
  }
  return undefined;
}

/** A field with its EMVCo name and, where it is a code, what the value means. */
export interface ExplainedField {
  /** Tag id, e.g. `"59"`. */
  id: string;
  /** Dotted path, e.g. `"51.02"` for the NMID. */
  path: string;
  /** EMVCo name of the field. */
  name: string;
  /** Length in characters, as written in the payload. */
  length: number;
  /** Raw value (for templates, the encoded children). */
  value: string;
  /** Plain-language meaning of a coded value, such as `"IDR (Indonesian rupiah)"`. */
  meaning?: string;
  /** Sub-fields of a template. */
  children?: ExplainedField[];
}

function explainField(field: TlvField, parent?: string): ExplainedField {
  const out: ExplainedField = {
    id: field.id,
    path: parent === undefined ? field.id : `${parent}.${field.id}`,
    name: fieldName(field.id, parent),
    length: charLength(field.value),
    value: field.value,
  };
  const m = meaning(field.id, field.value, parent);
  if (m) out.meaning = m;
  if (field.children) out.children = field.children.map((c) => explainField(c, field.id));
  return out;
}

/**
 * List every field of a payload with its EMVCo name, in payload order, including the
 * sub-fields of templates.
 *
 * @throws {@link TlvError} when the payload is not valid TLV
 */
export function explain(payload: string): ExplainedField[] {
  return parseTlv(cleanPayload(payload)).map((f) => explainField(f));
}
