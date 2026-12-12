import { crc16 } from "./crc.js";
import { encodeTlv, findField, parseTlv, type TlvField } from "./tlv.js";

export type Initiation = "static" | "dynamic" | "unknown";

export interface MerchantAccount {
  tag: string;
  globalId?: string;
  pan?: string;
  merchantId?: string;
  criteria?: string;
}

export type Fee =
  | { type: "prompt" }
  | { type: "fixed"; value: string }
  | { type: "percent"; value: string };

export interface QrisInfo {
  payloadFormat?: string;
  initiation: Initiation;
  merchantName?: string;
  merchantCity?: string;
  postalCode?: string;
  countryCode?: string;
  currency?: string;
  categoryCode?: string;
  amount?: string;
  fee?: Fee;
  nmid?: string;
  criteria?: string;
  criteriaLabel?: string;
  accounts: MerchantAccount[];
  additional: Record<string, string>;
  crc: { value?: string; expected?: string; valid: boolean };
}

export interface Issue {
  level: "error" | "warning";
  code: string;
  message: string;
}

export interface DynamicOptions {
  /** Amount in rupiah, e.g. 25000 or "25000" or "25000.50". */
  amount: number | string;
  fee?: Fee;
  billNumber?: string;
  referenceLabel?: string;
  terminalLabel?: string;
}

const CRITERIA: Record<string, string> = {
  UMI: "Usaha Mikro",
  UKE: "Usaha Kecil",
  UME: "Usaha Menengah",
  UBE: "Usaha Besar",
  URE: "Usaha Reguler",
};

const ADDITIONAL_NAMES: Record<string, string> = {
  "01": "billNumber",
  "02": "mobileNumber",
  "03": "storeLabel",
  "04": "loyaltyNumber",
  "05": "referenceLabel",
  "06": "customerLabel",
  "07": "terminalLabel",
  "08": "purposeOfTransaction",
  "09": "additionalConsumerDataRequest",
};

const MANDATORY: Array<[string, string]> = [
  ["00", "payload format indicator"],
  ["52", "merchant category code"],
  ["53", "transaction currency"],
  ["58", "country code"],
  ["59", "merchant name"],
  ["60", "merchant city"],
  ["63", "CRC"],
];

const QRIS_GLOBAL_ID = "ID.CO.QRIS.WWW";

/** Remove whitespace and line breaks that sneak in when a payload is copied. */
export function cleanPayload(payload: string): string {
  return payload.replace(/[\r\n\t]/g, "").trim();
}

function checkCrc(payload: string): QrisInfo["crc"] {
  const at = payload.lastIndexOf("6304");
  if (at < 0 || at + 8 !== payload.length) return { valid: false };
  const value = payload.slice(at + 4).toUpperCase();
  const expected = crc16(payload.slice(0, at + 4));
  return { value, expected, valid: value === expected };
}

function account(field: TlvField): MerchantAccount {
  const c = field.children ?? [];
  return {
    tag: field.id,
    globalId: findField(c, "00")?.value,
    pan: findField(c, "01")?.value,
    merchantId: findField(c, "02")?.value,
    criteria: findField(c, "03")?.value,
  };
}

function readFee(fields: TlvField[]): Fee | undefined {
  const indicator = findField(fields, "55")?.value;
  if (indicator === "01") return { type: "prompt" };
  if (indicator === "02") return { type: "fixed", value: findField(fields, "56")?.value ?? "" };
  if (indicator === "03") return { type: "percent", value: findField(fields, "57")?.value ?? "" };
  return undefined;
}

/** Decode a QRIS / EMVCo merchant-presented payload into readable fields. */
export function decode(payload: string): QrisInfo {
  const clean = cleanPayload(payload);
  const fields = parseTlv(clean);
  const accounts = fields.filter((f) => Number(f.id) >= 26 && Number(f.id) <= 51).map(account);
  const qris = accounts.find((a) => a.globalId === QRIS_GLOBAL_ID);
  const additional: Record<string, string> = {};
  for (const child of findField(fields, "62")?.children ?? []) {
    additional[ADDITIONAL_NAMES[child.id] ?? `tag${child.id}`] = child.value;
  }
  const poi = findField(fields, "01")?.value;
  const criteria = qris?.criteria;
  return {
    payloadFormat: findField(fields, "00")?.value,
    initiation: poi === "11" ? "static" : poi === "12" ? "dynamic" : "unknown",
    merchantName: findField(fields, "59")?.value,
    merchantCity: findField(fields, "60")?.value,
    postalCode: findField(fields, "61")?.value,
    countryCode: findField(fields, "58")?.value,
    currency: findField(fields, "53")?.value,
    categoryCode: findField(fields, "52")?.value,
    amount: findField(fields, "54")?.value,
    fee: readFee(fields),
    nmid: qris?.merchantId,
    criteria,
    criteriaLabel: criteria ? CRITERIA[criteria] : undefined,
    accounts,
    additional,
    crc: checkCrc(clean),
  };
}

/** Check a payload against the EMVCo/QRIS rules that matter in practice. */
export function validate(payload: string): Issue[] {
  const issues: Issue[] = [];
  const clean = cleanPayload(payload);
  let fields: TlvField[];
  try {
    fields = parseTlv(clean);
  } catch (err) {
    return [{ level: "error", code: "malformed", message: (err as Error).message }];
  }
  const ids = fields.map((f) => f.id);
  if (ids[0] !== "00") {
    issues.push({ level: "error", code: "order", message: "Tag 00 must come first." });
  }
  if (ids[ids.length - 1] !== "63") {
    issues.push({ level: "error", code: "order", message: "Tag 63 (CRC) must come last." });
  }
  for (const [id, name] of MANDATORY) {
    if (!ids.includes(id)) {
      issues.push({ level: "error", code: `missing-${id}`, message: `Missing tag ${id} (${name}).` });
    }
  }
  const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
  for (const id of new Set(duplicates)) {
    issues.push({ level: "error", code: "duplicate", message: `Tag ${id} appears more than once.` });
  }
  if (!fields.some((f) => Number(f.id) >= 2 && Number(f.id) <= 51)) {
    issues.push({ level: "error", code: "no-account", message: "No merchant account (tags 02-51)." });
  }
  if (findField(fields, "00") && findField(fields, "00")?.value !== "01") {
    issues.push({ level: "error", code: "format", message: "Tag 00 should be 01." });
  }
  for (const f of fields) {
    if (Number(f.id) >= 26 && Number(f.id) <= 51 && !f.children) {
      issues.push({
        level: "error",
        code: "template",
        message: `Merchant account tag ${f.id} is not valid TLV.`,
      });
    }
  }
  const info = decode(clean);
  if (!info.crc.valid) {
    issues.push({
      level: "error",
      code: "crc",
      message: info.crc.expected
        ? `CRC is ${info.crc.value} but should be ${info.crc.expected}; the payload was changed or mistyped.`
        : "Tag 63 must be the last field, with 4 hex characters.",
    });
  }
  if (info.currency && info.currency !== "360") {
    issues.push({ level: "warning", code: "currency", message: `Currency ${info.currency} is not IDR (360).` });
  }
  if (info.countryCode && info.countryCode !== "ID") {
    issues.push({ level: "warning", code: "country", message: `Country ${info.countryCode} is not ID.` });
  }
  if (!info.accounts.some((a) => a.globalId === QRIS_GLOBAL_ID)) {
    issues.push({
      level: "warning",
      code: "not-qris",
      message: "No QRIS national account (ID.CO.QRIS.WWW); this may be a non-QRIS EMV code.",
    });
  }
  if (info.amount !== undefined && !isValidAmount(info.amount)) {
    issues.push({ level: "error", code: "amount", message: `Amount "${info.amount}" is not a valid number.` });
  }
  if (info.initiation === "static" && info.amount) {
    issues.push({
      level: "warning",
      code: "static-amount",
      message: "Static code (01=11) carries an amount; payer apps expect 01=12 for fixed amounts.",
    });
  }
  return issues;
}

function isValidAmount(amount: string): boolean {
  return /^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/.test(amount) && Number(amount) > 0;
}

export function formatAmount(amount: number | string): string {
  if (typeof amount === "number" && (!Number.isFinite(amount) || amount <= 0)) {
    throw new RangeError("Amount must be a positive number.");
  }
  const text = typeof amount === "number" ? String(amount) : amount.trim().replace(/[\s_]/g, "");
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) throw new RangeError(`Invalid amount "${amount}".`);
  const whole = match[1].replace(/^0+(?=\d)/, "");
  const decimals = match[2] ?? "";
  if (decimals.length > 2) throw new RangeError("Rupiah amounts have at most 2 decimals.");
  const trimmed = decimals.replace(/0+$/, "");
  const out = trimmed ? `${whole}.${trimmed}` : whole;
  if (!isValidAmount(out)) throw new RangeError(`Invalid amount "${amount}".`);
  return out;
}

/**
 * Read an amount the way people type it in Indonesia: "Rp 25.000", "25.000,50", "25000".
 * Dots followed by groups of three digits are thousands separators; a comma is the decimal mark.
 */
export function parseRupiah(input: string): string {
  let text = input.replace(/rp\.?/i, "").replace(/\s/g, "");
  if (text.includes(",")) {
    text = text.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    text = text.replace(/\./g, "");
  }
  return formatAmount(text);
}

function setField(fields: TlvField[], id: string, value: string | undefined): TlvField[] {
  const rest = fields.filter((f) => f.id !== id);
  if (value === undefined) return rest;
  return [...rest, { id, value }];
}

function sortFields(fields: TlvField[]): TlvField[] {
  // 00 first, 63 last, everything else ascending, which is the order EMVCo examples use.
  return [...fields].sort((a, b) => {
    if (a.id === "00") return -1;
    if (b.id === "00") return 1;
    if (a.id === "63") return 1;
    if (b.id === "63") return -1;
    return Number(a.id) - Number(b.id);
  });
}

/** Re-encode fields and append a fresh CRC. */
export function withCrc(fields: TlvField[]): string {
  const body = encodeTlv(sortFields(fields.filter((f) => f.id !== "63"))) + "6304";
  return body + crc16(body);
}

function additionalTemplate(fields: TlvField[], opts: DynamicOptions): TlvField[] {
  const existing = findField(fields, "62")?.children ?? [];
  let children = existing;
  const updates: Array<[string, string | undefined]> = [
    ["01", opts.billNumber],
    ["05", opts.referenceLabel],
    ["07", opts.terminalLabel],
  ];
  for (const [id, value] of updates) {
    if (value === undefined) continue;
    if (Array.from(value).length > 25) throw new RangeError(`Tag 62.${id} allows at most 25 characters.`);
    children = [...children.filter((c) => c.id !== id), { id, value }];
  }
  if (children === existing) return fields;
  children = [...children].sort((a, b) => Number(a.id) - Number(b.id));
  return [...fields.filter((f) => f.id !== "62"), { id: "62", value: "", children }];
}

/**
 * Turn a static QRIS into one that carries a fixed amount (and optionally a fee and bill
 * number). The merchant account data is untouched; tag 01 becomes 12 and the CRC is
 * recomputed.
 */
export function toDynamic(payload: string, opts: DynamicOptions): string {
  const clean = cleanPayload(payload);
  const errors = validate(clean).filter((i) => i.level === "error" && i.code !== "static-amount");
  if (errors.length) throw new Error(`Source payload is not valid: ${errors[0].message}`);
  let fields = parseTlv(clean);
  fields = setField(fields, "01", "12");
  fields = setField(fields, "54", formatAmount(opts.amount));
  for (const id of ["55", "56", "57"]) fields = setField(fields, id, undefined);
  if (opts.fee?.type === "prompt") fields = setField(fields, "55", "01");
  if (opts.fee?.type === "fixed") {
    fields = setField(fields, "55", "02");
    fields = setField(fields, "56", formatAmount(opts.fee.value));
  }
  if (opts.fee?.type === "percent") {
    const pct = Number(opts.fee.value);
    if (!(pct > 0 && pct < 100)) throw new RangeError("Percentage fee must be between 0 and 100.");
    fields = setField(fields, "55", "03");
    fields = setField(fields, "57", String(Math.round(pct * 100) / 100));
  }
  fields = additionalTemplate(fields, opts);
  return withCrc(fields);
}

/** Strip amount and fee and mark the code static again. */
export function toStatic(payload: string): string {
  let fields = parseTlv(cleanPayload(payload));
  for (const id of ["54", "55", "56", "57"]) fields = setField(fields, id, undefined);
  fields = setField(fields, "01", "11");
  return withCrc(fields);
}
