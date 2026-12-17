import { MAX_AMOUNT_LENGTH, formatAmount, formatPercent } from "./amount.js";
import { cleanPayload } from "./clean.js";
import { crc16 } from "./crc.js";
import { ADDITIONAL_KEYS, lookup, MERCHANT_CRITERIA, QRIS_GLOBAL_ID } from "./spec.js";
import { charLength, encodeTlv, findField, isTemplate, parseTlv, type TlvField } from "./tlv.js";

/** Tag 01: `11` is a static code (payer enters the amount), `12` a dynamic one. */
export type Initiation = "static" | "dynamic" | "unknown";

/** A merchant account information template (tags 26-51). */
export interface MerchantAccount {
  /** Template tag, e.g. `"26"` or `"51"`. */
  tag: string;
  /** Sub-tag 00, a reverse domain name such as `"ID.CO.QRIS.WWW"`. */
  globalId?: string;
  /** Sub-tag 01, the merchant PAN. */
  pan?: string;
  /** Sub-tag 02, the merchant id (the NMID in the national QRIS template). */
  merchantId?: string;
  /** Sub-tag 03, the business size code (`UMI`, `UKE`, `UME`, `UBE`, `URE`). */
  criteria?: string;
}

/**
 * Tip or convenience fee (tags 55 to 57):
 * `prompt` is `55=01` (the payer's app asks for a tip), `fixed` is `55=02` with a
 * rupiah fee in tag 56, `percent` is `55=03` with a percentage in tag 57.
 */
export type Fee =
  | { type: "prompt" }
  | { type: "fixed"; value: string }
  | { type: "percent"; value: string };

/** Everything {@link decode} reads from a payload. */
export interface QrisInfo {
  /** Tag 00, `"01"` in every valid code. */
  payloadFormat?: string;
  /** Tag 01 as a word. */
  initiation: Initiation;
  /** Tag 59. */
  merchantName?: string;
  /** Tag 60. */
  merchantCity?: string;
  /** Tag 61. */
  postalCode?: string;
  /** Tag 58, `"ID"` for QRIS. */
  countryCode?: string;
  /** Tag 53, ISO 4217 numeric; `"360"` is IDR. */
  currency?: string;
  /** Tag 52, ISO 18245 merchant category code. */
  categoryCode?: string;
  /** Tag 54, exactly as written in the payload. */
  amount?: string;
  /** Tags 55 to 57. */
  fee?: Fee;
  /** National Merchant ID: sub-tag 02 of the template whose sub-tag 00 is `ID.CO.QRIS.WWW`. */
  nmid?: string;
  /** Business size code from the national QRIS template. */
  criteria?: string;
  /** Indonesian name of `criteria`, e.g. `"Usaha Mikro"`. */
  criteriaLabel?: string;
  /** Every merchant account template (tags 26-51), in payload order. */
  accounts: MerchantAccount[];
  /** Tag 62 sub-fields by name (`billNumber`, `terminalLabel`, ...; unknown ones as `tagNN`). */
  additional: Record<string, string>;
  /** Tag 64: the merchant name and city in another language. */
  alternateLanguage?: { language?: string; merchantName?: string; merchantCity?: string };
  /** Tag 63 compared with the checksum of the rest of the payload. */
  crc: { value?: string; expected?: string; valid: boolean };
}

/** Machine-readable kind of an {@link Issue}. */
export type IssueCode =
  | "malformed"
  | "order"
  | "missing"
  | "duplicate"
  | "empty"
  | "format"
  | "length"
  | "template"
  | "no-account"
  | "not-qris"
  | "nmid"
  | "initiation"
  | "currency"
  | "country"
  | "amount"
  | "static-amount"
  | "dynamic-no-amount"
  | "fee"
  | "crc"
  | "crc-case"
  | "characters"
  | "cleaned"
  | "multiple-qris"
  | "alternate-name";

/** One problem found by {@link validate}. */
export interface Issue {
  /** Errors make a code unusable; warnings are worth a look but do not block conversion. */
  level: "error" | "warning";
  /** What kind of problem it is. */
  code: IssueCode;
  /** English explanation, suitable for showing to a person. */
  message: string;
  /** The field concerned, as a tag (`"54"`) or a path (`"62.01"`). */
  tag?: string;
}

/** Options for {@link toDynamic}. */
export interface DynamicOptions {
  /** Amount in rupiah: `25000`, `"25000"` or `"25000.50"`. Use {@link parseRupiah} for typed input. */
  amount: number | string;
  /** Tip or convenience fee. Any fee in the source code is removed first. */
  fee?: Fee | undefined;
  /** Tag 62.01. `undefined` keeps the current value; `""` removes it. At most 25 characters. */
  billNumber?: string | undefined;
  /** Tag 62.05. Same rules as `billNumber`. */
  referenceLabel?: string | undefined;
  /** Tag 62.07. Same rules as `billNumber`. */
  terminalLabel?: string | undefined;
}

/** Thrown by {@link toDynamic} and {@link toStatic} when the source payload has errors. */
export class QrisError extends Error {
  /** The errors {@link validate} found. */
  public readonly issues: readonly Issue[];

  constructor(issues: readonly Issue[]) {
    super(`The QRIS is not valid: ${issues[0]?.message ?? "unknown problem"}`);
    this.name = "QrisError";
    this.issues = issues;
  }
}

const MANDATORY: ReadonlyArray<readonly [string, string]> = [
  ["00", "payload format indicator"],
  ["52", "merchant category code"],
  ["53", "transaction currency"],
  ["58", "country code"],
  ["59", "merchant name"],
  ["60", "merchant city"],
  ["63", "CRC"],
];

/** Maximum lengths EMVCo sets for the free-text fields people tend to over-fill. */
const MAX_LENGTH: Readonly<Record<string, number>> = { "59": 25, "60": 15, "61": 10 };

const isAccountTag = (id: string): boolean => Number(id) >= 26 && Number(id) <= 51;

/**
 * Control characters, format characters (bidi overrides such as U+202E, zero-width
 * characters), lone surrogates and line or paragraph separators: none belongs in a
 * QRIS, and they can make a value display differently from what it holds.
 */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;

/** Anything outside printable ASCII, the character set EMVCo allows outside tag 64. */
const NON_ASCII = /[^\x20-\x7E]/u;

/** What {@link cleanPayload} removes at the ends of a payload (it also trims spaces). */
const EDGE = /[\s\u200B-\u200D\u2060]/;

const codePoint = (char: string): string =>
  `U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`;

function readCrc(fields: readonly TlvField[], payload: string): QrisInfo["crc"] {
  const last = fields[fields.length - 1];
  if (!last || last.id !== "63" || charLength(last.value) !== 4) return { valid: false };
  // The CRC covers everything up to and including "6304": all but the last 4 characters.
  const expected = crc16(Array.from(payload).slice(0, -4).join(""));
  return { value: last.value, expected, valid: last.value.toUpperCase() === expected };
}

function readAccount(field: TlvField): MerchantAccount {
  const c = field.children ?? [];
  return defined<MerchantAccount>({
    tag: field.id,
    globalId: findField(c, "00")?.value,
    pan: findField(c, "01")?.value,
    merchantId: findField(c, "02")?.value,
    criteria: findField(c, "03")?.value,
  });
}

function readFee(fields: readonly TlvField[]): Fee | undefined {
  switch (findField(fields, "55")?.value) {
    case "01":
      return { type: "prompt" };
    case "02":
      return { type: "fixed", value: findField(fields, "56")?.value ?? "" };
    case "03":
      return { type: "percent", value: findField(fields, "57")?.value ?? "" };
    default:
      return undefined;
  }
}

/** Drop keys whose value is undefined, so results stay tidy when printed or compared. */
function defined<T extends object>(obj: { [K in keyof T]-?: T[K] | undefined }): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Read a QRIS (or any EMVCo merchant-presented) payload into named fields.
 *
 * Decoding does not judge the payload; use {@link validate} for that. The CRC is
 * checked, though, and reported in `crc`.
 *
 * @throws {@link TlvError} when the payload is not valid TLV
 */
export function decode(payload: string): QrisInfo {
  const clean = cleanPayload(payload);
  const fields = parseTlv(clean);
  const value = (id: string): string | undefined => findField(fields, id)?.value;
  const accounts = fields.filter((f) => isAccountTag(f.id)).map(readAccount);
  const qris = accounts.find((a) => a.globalId === QRIS_GLOBAL_ID);
  const additional: Record<string, string> = {};
  for (const child of findField(fields, "62")?.children ?? []) {
    additional[lookup(ADDITIONAL_KEYS, child.id) ?? `tag${child.id}`] = child.value;
  }
  const language = findField(fields, "64")?.children;
  const poi = value("01");
  return defined<QrisInfo>({
    payloadFormat: value("00"),
    initiation: poi === "11" ? "static" : poi === "12" ? "dynamic" : "unknown",
    merchantName: value("59"),
    merchantCity: value("60"),
    postalCode: value("61"),
    countryCode: value("58"),
    currency: value("53"),
    categoryCode: value("52"),
    amount: value("54"),
    fee: readFee(fields),
    nmid: qris?.merchantId,
    criteria: qris?.criteria,
    criteriaLabel: qris?.criteria ? lookup(MERCHANT_CRITERIA, qris.criteria) : undefined,
    accounts,
    additional,
    alternateLanguage: language
      ? defined<NonNullable<QrisInfo["alternateLanguage"]>>({
          language: findField(language, "00")?.value,
          merchantName: findField(language, "01")?.value,
          merchantCity: findField(language, "02")?.value,
        })
      : undefined,
    crc: readCrc(fields, clean),
  });
}

function checkAmountValue(tag: string, label: string, value: string, issues: Issue[]): void {
  if (!/^\d+(?:\.\d{0,2})?$/.test(value) || !(Number(value) > 0)) {
    issues.push({
      level: "error",
      code: "amount",
      tag,
      message: `${label} "${value}" must be a number greater than zero with at most 2 decimals.`,
    });
  } else if (value.length > MAX_AMOUNT_LENGTH) {
    issues.push({
      level: "error",
      code: "length",
      tag,
      message: `${label} "${value}" is longer than ${MAX_AMOUNT_LENGTH} characters.`,
    });
  } else if (/^0\d|\.$/.test(value)) {
    issues.push({
      level: "warning",
      code: "amount",
      tag,
      message: `${label} "${value}" has a leading zero or a trailing dot; some apps may misread it.`,
    });
  }
}

/**
 * Flag characters that let a value look different from what it holds: invisible and
 * control characters are errors; other non-ASCII characters (look-alike letters, odd
 * spaces) are warnings, since payment apps may also count their length differently
 * and so read the rest of the code differently.
 */
function checkCharacters(path: string, value: string, issues: Issue[], unicodeAllowed = false): void {
  const hidden = INVISIBLE.exec(value)?.[0];
  if (hidden !== undefined) {
    issues.push({
      level: "error",
      code: "characters",
      tag: path,
      message: `Field ${path} contains an invisible or control character (${codePoint(hidden)}) that can make it display differently from what it holds.`,
    });
    return;
  }
  const other = unicodeAllowed ? undefined : NON_ASCII.exec(value)?.[0];
  if (other !== undefined) {
    issues.push({
      level: "warning",
      code: "characters",
      tag: path,
      message: `Field ${path} contains a non-ASCII character (${codePoint(other)} "${other}"); EMVCo allows only plain ASCII here, and payment apps may read it, and the length of the field, differently.`,
    });
  }
}

function checkTemplate(field: TlvField, issues: Issue[]): void {
  const { id, children } = field;
  if (!children) {
    issues.push({
      level: "error",
      code: "template",
      tag: id,
      message: `Tag ${id} should contain nested fields but its content is not valid TLV.`,
    });
    return;
  }
  const seen = new Set<string>();
  for (const child of children) {
    const path = `${id}.${child.id}`;
    if (seen.has(child.id)) {
      issues.push({ level: "error", code: "duplicate", tag: path, message: `Sub-field ${path} appears more than once.` });
    }
    seen.add(child.id);
    if (child.value === "") {
      issues.push({ level: "error", code: "empty", tag: path, message: `Sub-field ${path} is empty.` });
    }
    checkCharacters(path, child.value, issues, id === "64" && (child.id === "01" || child.id === "02"));
    const n = Number(child.id);
    if (id === "62" && n >= 1 && n <= 8 && charLength(child.value) > 25) {
      issues.push({
        level: "warning",
        code: "length",
        tag: path,
        message: `Sub-field ${path} is ${charLength(child.value)} characters; the limit is 25.`,
      });
    }
  }
  if ((isAccountTag(id) || Number(id) >= 80) && !seen.has("00")) {
    issues.push({
      level: "warning",
      code: "missing",
      tag: `${id}.00`,
      message: `Template ${id} has no globally unique identifier (sub-field 00).`,
    });
  }
  if (id === "64") {
    for (const sub of ["00", "01"]) {
      if (!seen.has(sub)) {
        issues.push({
          level: "warning",
          code: "missing",
          tag: `64.${sub}`,
          message: `Language template is missing sub-field ${sub}.`,
        });
      }
    }
  }
}

function checkField(field: TlvField, issues: Issue[]): void {
  const { id, value } = field;
  const error = (code: IssueCode, message: string): void => {
    issues.push({ level: "error", code, tag: id, message });
  };
  if (value === "") {
    error("empty", `Tag ${id} is empty.`);
    return;
  }
  switch (id) {
    case "00":
      if (value !== "01") error("format", `Tag 00 (payload format) is "${value}" but must be "01".`);
      break;
    case "01":
      if (value !== "11" && value !== "12") {
        error("initiation", `Tag 01 (point of initiation) is "${value}" but must be "11" (static) or "12" (dynamic).`);
      }
      break;
    case "52":
      if (!/^\d{4}$/.test(value)) error("format", `Merchant category code "${value}" must be 4 digits.`);
      break;
    case "53":
      if (!/^\d{3}$/.test(value)) error("format", `Currency "${value}" must be a 3-digit ISO 4217 code.`);
      break;
    case "54":
      checkAmountValue("54", "Amount", value, issues);
      break;
    case "55":
      if (!["01", "02", "03"].includes(value)) {
        error("fee", `Tip indicator "${value}" must be 01 (prompt), 02 (fixed fee) or 03 (percentage).`);
      }
      break;
    case "56":
      checkAmountValue("56", "Fixed fee", value, issues);
      break;
    case "57":
      if (!/^\d{1,2}(?:\.\d{1,2})?$/.test(value) || !(Number(value) > 0)) {
        error("fee", `Percentage fee "${value}" must be between 0.01 and 99.99.`);
      }
      break;
    case "58":
      if (!/^[A-Z]{2}$/.test(value)) error("format", `Country code "${value}" must be 2 capital letters.`);
      break;
    case "63":
      if (!/^[0-9A-Fa-f]{4}$/.test(value)) error("crc", `Tag 63 (CRC) must be 4 hex characters, not "${value}".`);
      break;
  }
  const max = MAX_LENGTH[id];
  if (max !== undefined && charLength(value) > max) {
    issues.push({
      level: "warning",
      code: "length",
      tag: id,
      message: `Tag ${id} is ${charLength(value)} characters; EMVCo allows at most ${max}.`,
    });
  }
  if (isTemplate(id)) checkTemplate(field, issues);
  else checkCharacters(id, value, issues);
}

function checkFee(fields: readonly TlvField[], issues: Issue[]): void {
  const tip = findField(fields, "55")?.value;
  const has = (id: string): boolean => findField(fields, id) !== undefined;
  const error = (tag: string, message: string): void => {
    issues.push({ level: "error", code: "fee", tag, message });
  };
  if (has("56") && tip !== "02") error("56", "Tag 56 (fixed fee) is only allowed when tag 55 is 02.");
  if (has("57") && tip !== "03") error("57", "Tag 57 (percentage fee) is only allowed when tag 55 is 03.");
  if (tip === "02" && !has("56")) error("56", "Tag 55 is 02 (fixed fee) but tag 56 is missing.");
  if (tip === "03" && !has("57")) error("57", "Tag 55 is 03 (percentage fee) but tag 57 is missing.");
}

/** Whether {@link cleanPayload} removed characters from inside the payload, not just its ends. */
function removedInside(payload: string, clean: string): boolean {
  let start = 0;
  let end = payload.length;
  while (start < end && EDGE.test(payload.charAt(start))) start++;
  while (end > start && EDGE.test(payload.charAt(end - 1))) end--;
  return payload.slice(start, end) !== clean;
}

/**
 * Check a payload against the EMVCo merchant-presented QR rules and the QRIS
 * conventions that matter in practice: structure, mandatory tags and their formats,
 * template contents, tip and fee consistency, and the CRC.
 *
 * Never throws: malformed input comes back as a `malformed` error.
 *
 * @returns the problems found; an empty array means the code is sound
 */
export function validate(payload: string): Issue[] {
  const clean = cleanPayload(payload);
  if (!clean) return [{ level: "error", code: "malformed", message: "The payload is empty." }];
  let fields: TlvField[];
  try {
    fields = parseTlv(clean);
  } catch (err) {
    return [{ level: "error", code: "malformed", message: `Not a valid QR payload: ${(err as Error).message}.` }];
  }
  const issues: Issue[] = [];
  if (removedInside(payload, clean)) {
    issues.push({
      level: "warning",
      code: "cleaned",
      message:
        "Line breaks or invisible characters inside the payload were removed before checking. That is normal for text copied from a chat, but a code read straight from a QR image should not contain them: a payment app would read it differently.",
    });
  }
  const ids = fields.map((f) => f.id);
  const crcLast = ids[ids.length - 1] === "63";

  if (ids[0] !== "00") {
    issues.push({ level: "error", code: "order", tag: "00", message: "Tag 00 (payload format) must come first." });
  }
  if (ids.includes("63") && !crcLast) {
    issues.push({ level: "error", code: "order", tag: "63", message: "Tag 63 (CRC) must be the last field." });
  }
  for (const [id, name] of MANDATORY) {
    if (!ids.includes(id)) {
      issues.push({ level: "error", code: "missing", tag: id, message: `Missing tag ${id} (${name}).` });
    }
  }
  if (!ids.includes("01")) {
    issues.push({ level: "warning", code: "missing", tag: "01", message: "Missing tag 01 (point of initiation)." });
  }
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) {
    issues.push({ level: "error", code: "duplicate", tag: id, message: `Tag ${id} appears more than once.` });
  }
  if (!fields.some((f) => Number(f.id) >= 2 && Number(f.id) <= 51)) {
    issues.push({ level: "error", code: "no-account", message: "No merchant account information (tags 02 to 51)." });
  }
  for (const field of fields) checkField(field, issues);
  checkFee(fields, issues);

  const info = decode(clean);
  if (info.crc.expected !== undefined && !info.crc.valid) {
    issues.push({
      level: "error",
      code: "crc",
      tag: "63",
      message: `The checksum is ${info.crc.value} but should be ${info.crc.expected}: the code was changed or mistyped.`,
    });
  } else if (info.crc.valid && info.crc.value !== info.crc.expected) {
    issues.push({
      level: "warning",
      code: "crc-case",
      tag: "63",
      message: "The checksum is written in lower case; EMVCo uses upper-case hex.",
    });
  } else if (crcLast && info.crc.expected === undefined) {
    issues.push({ level: "error", code: "crc", tag: "63", message: "Tag 63 (CRC) must be exactly 4 characters." });
  }

  if (info.currency && /^\d{3}$/.test(info.currency) && info.currency !== "360") {
    issues.push({ level: "warning", code: "currency", tag: "53", message: `Currency ${info.currency} is not IDR (360).` });
  }
  if (info.countryCode && /^[A-Z]{2}$/.test(info.countryCode) && info.countryCode !== "ID") {
    issues.push({ level: "warning", code: "country", tag: "58", message: `Country ${info.countryCode} is not ID (Indonesia).` });
  }
  const nationals = info.accounts.filter((a) => a.globalId === QRIS_GLOBAL_ID);
  const national = nationals[0];
  for (const extra of nationals.slice(1)) {
    issues.push({
      level: "error",
      code: "multiple-qris",
      tag: extra.tag,
      message: `Tags ${national?.tag} and ${extra.tag} are both national QRIS templates (ID.CO.QRIS.WWW); a payment app may use either NMID.`,
    });
  }
  if (!national) {
    issues.push({
      level: "warning",
      code: "not-qris",
      message: "No national QRIS template (ID.CO.QRIS.WWW); this may be a non-QRIS EMV code.",
    });
  } else if (!national.merchantId) {
    issues.push({
      level: "warning",
      code: "nmid",
      tag: `${national.tag}.02`,
      message: "The national QRIS template has no NMID (sub-field 02).",
    });
  }
  const altName = info.alternateLanguage?.merchantName;
  if (altName !== undefined && altName !== info.merchantName) {
    issues.push({
      level: "warning",
      code: "alternate-name",
      tag: "64.01",
      message: `The merchant name in another language is "${altName}"; some payment apps show it instead of tag 59.`,
    });
  }
  if (info.fee && !issues.some((i) => i.code === "fee")) {
    const fee = info.fee;
    issues.push({
      level: "warning",
      code: "fee",
      tag: "55",
      message:
        fee.type === "prompt"
          ? "The payer's app will ask for a tip on top of the amount."
          : `The payer is charged a convenience fee of ${fee.type === "fixed" ? fee.value : `${fee.value}%`} on top of the amount.`,
    });
  }
  if (info.initiation === "static" && info.amount !== undefined) {
    issues.push({
      level: "warning",
      code: "static-amount",
      tag: "01",
      message: "Static code (01=11) carries an amount; payer apps expect 01=12 when the amount is fixed.",
    });
  }
  if (info.initiation === "dynamic" && info.amount === undefined) {
    issues.push({
      level: "warning",
      code: "dynamic-no-amount",
      tag: "54",
      message: "Dynamic code (01=12) has no amount (tag 54).",
    });
  }
  return issues;
}

/** Whether {@link validate} finds no errors (warnings are allowed). */
export function isValid(payload: string): boolean {
  return !validate(payload).some((i) => i.level === "error");
}

/** Replace the field with this id in place, or insert it before the first higher tag. */
function upsert(fields: readonly TlvField[], field: TlvField): TlvField[] {
  const at = fields.findIndex((f) => f.id === field.id);
  if (at >= 0) return fields.map((f, i) => (i === at ? field : f));
  let pos = fields.findIndex((f) => f.id !== "00" && (f.id === "63" || Number(f.id) > Number(field.id)));
  if (pos < 0) pos = fields.length;
  return [...fields.slice(0, pos), field, ...fields.slice(pos)];
}

function remove(fields: readonly TlvField[], ...ids: string[]): TlvField[] {
  return fields.filter((f) => !ids.includes(f.id));
}

/**
 * Encode fields in the given order, drop any existing tag 63 and append a fresh CRC.
 *
 * @example
 * ```ts
 * const payload = withCrc(parseTlv(payloadWithoutCrc));
 * ```
 */
export function withCrc(fields: readonly TlvField[]): string {
  const body = `${encodeTlv(remove(fields, "63"))}6304`;
  return body + crc16(body);
}

function assertUsable(clean: string): void {
  const errors = validate(clean).filter((i) => i.level === "error");
  if (errors.length) throw new QrisError(errors);
}

function feeValue(format: () => string): string {
  try {
    return format();
  } catch (err) {
    throw new RangeError(`Fee: ${(err as Error).message}`);
  }
}

function updateAdditional(fields: TlvField[], opts: DynamicOptions): TlvField[] {
  const updates: ReadonlyArray<readonly [string, string | undefined]> = [
    ["01", opts.billNumber],
    ["05", opts.referenceLabel],
    ["07", opts.terminalLabel],
  ];
  if (updates.every(([, v]) => v === undefined)) return fields;
  let children: TlvField[] = findField(fields, "62")?.children ?? [];
  for (const [id, value] of updates) {
    if (value === undefined) continue;
    if (value === "") {
      children = remove(children, id);
      continue;
    }
    if (charLength(value) > 25) {
      throw new RangeError(`Tag 62.${id} allows at most 25 characters; got ${charLength(value)}.`);
    }
    if (INVISIBLE.test(value)) {
      throw new RangeError(`Tag 62.${id} must not contain control or invisible characters.`);
    }
    children = upsert(children, { id, value });
  }
  if (!children.length) return remove(fields, "62");
  if (charLength(encodeTlv(children)) > 99) {
    throw new RangeError("The additional data (tag 62) would be longer than 99 characters; use a shorter bill number.");
  }
  return upsert(fields, { id: "62", value: encodeTlv(children), children });
}

/**
 * Turn a static QRIS into one that carries a fixed amount, and optionally a tip or
 * fee and a bill number.
 *
 * Only these fields change: tag 01 becomes `12`, any existing tags 54 to 57 are
 * replaced, the requested tag 62 sub-fields are set, and the CRC is recomputed. The
 * merchant account templates are copied unchanged and the order of the other fields
 * is kept; new fields are inserted in ascending tag order. A dynamic code can be
 * passed in too, and its amount is replaced.
 *
 * @throws {@link QrisError} when the source payload has errors (see {@link validate})
 * @throws RangeError when the amount, fee or a label is not acceptable
 *
 * @example
 * ```ts
 * const payload = toDynamic(staticQris, { amount: parseRupiah("Rp 25.000") });
 * ```
 */
export function toDynamic(payload: string, opts: DynamicOptions): string {
  const clean = cleanPayload(payload);
  assertUsable(clean);
  const amount = formatAmount(opts.amount);
  let fields = remove(parseTlv(clean), "54", "55", "56", "57");
  fields = upsert(fields, { id: "01", value: "12" });
  fields = upsert(fields, { id: "54", value: amount });
  const fee = opts.fee;
  if (fee?.type === "prompt") {
    fields = upsert(fields, { id: "55", value: "01" });
  } else if (fee?.type === "fixed") {
    fields = upsert(fields, { id: "55", value: "02" });
    fields = upsert(fields, { id: "56", value: feeValue(() => formatAmount(fee.value)) });
  } else if (fee?.type === "percent") {
    fields = upsert(fields, { id: "55", value: "03" });
    fields = upsert(fields, { id: "57", value: feeValue(() => formatPercent(fee.value)) });
  }
  fields = updateAdditional(fields, opts);
  return withCrc(fields);
}

/**
 * Remove the amount and any tip or fee (tags 54 to 57), set tag 01 to `11` and
 * recompute the CRC. `toStatic(toDynamic(code, opts))` gives back `code` when `code`
 * is a static code with tag 01 and no tag 62 options were used.
 *
 * @throws {@link QrisError} when the payload has errors (see {@link validate})
 */
export function toStatic(payload: string): string {
  const clean = cleanPayload(payload);
  assertUsable(clean);
  const fields = remove(parseTlv(clean), "54", "55", "56", "57");
  return withCrc(upsert(fields, { id: "01", value: "11" }));
}
