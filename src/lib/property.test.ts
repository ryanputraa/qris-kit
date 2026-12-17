import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { formatAmount, parseRupiah } from "./amount.js";
import { crc16 } from "./crc.js";
import { sealBody } from "./fixtures.js";
import { decode, toDynamic, toStatic, validate } from "./qris.js";
import { encodeField, encodeTlv, parseTlv, type TlvField } from "./tlv.js";

/** Text that may hold any Unicode, including accents, CJK and emoji. */
const text = (min: number, max: number) =>
  fc.string({ unit: fc.constantFrom("A", "z", "0", " ", "-", "É", "ñ", "咖", "🍩", "&", "."), minLength: min, maxLength: max });
const digits = (n: number) => fc.string({ unit: fc.constantFrom(..."0123456789"), minLength: n, maxLength: n });
const ascii = (min: number, max: number) =>
  fc.string({ unit: fc.constantFrom(..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.-"), minLength: min, maxLength: max });

interface Merchant {
  name: string;
  city: string;
  postal: string | null;
  mcc: string;
  nmid: string;
  criteria: string;
  issuers: Array<{ guid: string; pan: string }>;
  terminal: string | null;
}

const merchant: fc.Arbitrary<Merchant> = fc.record({
  name: text(1, 25),
  city: text(1, 15),
  postal: fc.option(digits(5)),
  mcc: digits(4),
  nmid: digits(13).map((d) => `ID${d}`),
  criteria: fc.constantFrom("UMI", "UKE", "UME", "UBE", "URE"),
  issuers: fc.array(fc.record({ guid: ascii(1, 32), pan: digits(19) }), { maxLength: 3 }),
  terminal: fc.option(ascii(1, 25)),
});

/** A static QRIS built from scratch, in the usual ascending tag order. */
function build(m: Merchant): string {
  const issuers = m.issuers.map((iss, i) =>
    encodeField(String(26 + i), encodeField("00", iss.guid) + encodeField("01", iss.pan) + encodeField("03", m.criteria)),
  );
  const body =
    encodeField("00", "01") +
    encodeField("01", "11") +
    issuers.join("") +
    encodeField("51", encodeField("00", "ID.CO.QRIS.WWW") + encodeField("02", m.nmid) + encodeField("03", m.criteria)) +
    encodeField("52", m.mcc) +
    encodeField("53", "360") +
    encodeField("58", "ID") +
    encodeField("59", m.name) +
    encodeField("60", m.city) +
    (m.postal ? encodeField("61", m.postal) : "") +
    (m.terminal ? encodeField("62", encodeField("07", m.terminal)) : "");
  return sealBody(body);
}

const amount = fc
  .tuple(fc.integer({ min: 0, max: 9_999_999_999 }), fc.integer({ min: 0, max: 99 }), fc.boolean())
  .filter(([whole, cents, useCents]) => whole > 0 || (useCents && cents > 0))
  .map(([whole, cents, useCents]) => (useCents ? `${whole}.${String(cents).padStart(2, "0")}` : String(whole)));

const fee = fc.option(
  fc.oneof(
    fc.constant({ type: "prompt" as const }),
    fc.integer({ min: 1, max: 99_999 }).map((v) => ({ type: "fixed" as const, value: String(v) })),
    fc.integer({ min: 1, max: 9999 }).map((v) => ({ type: "percent" as const, value: (v / 100).toFixed(2) })),
  ),
  { nil: undefined },
);

/** Issues other than the warnings a generated name, city or fee may cause. */
const unexpected = (payload: string) =>
  validate(payload).filter(
    (i) =>
      !(i.level === "warning" && ((i.code === "characters" && (i.tag === "59" || i.tag === "60")) || i.code === "fee")),
  );

describe("properties", () => {
  it("a generated static QRIS is valid and decodes to what was put in", () => {
    fc.assert(
      fc.property(merchant, (m) => {
        const payload = build(m);
        expect(unexpected(payload)).toEqual([]);
        const info = decode(payload);
        expect(info).toMatchObject({ merchantName: m.name, merchantCity: m.city, nmid: m.nmid, categoryCode: m.mcc });
        expect(info.postalCode).toBe(m.postal ?? undefined);
        expect(info.accounts).toHaveLength(m.issuers.length + 1);
        expect(info.crc.valid).toBe(true);
      }),
    );
  });

  it("parseTlv and encodeTlv are inverse", () => {
    fc.assert(
      fc.property(merchant, (m) => {
        const payload = build(m);
        expect(encodeTlv(parseTlv(payload))).toBe(payload);
      }),
    );
  });

  it("encodeTlv then parseTlv returns the same flat fields", () => {
    const field: fc.Arbitrary<TlvField> = fc.record({ id: digits(2).filter((id) => !["26", "51", "62", "64"].includes(id) && Number(id) < 26), value: text(0, 99) });
    fc.assert(
      fc.property(fc.array(field, { maxLength: 8 }), (fields) => {
        expect(parseTlv(encodeTlv(fields))).toEqual(fields);
      }),
    );
  });

  it("toDynamic gives a valid code with the amount, and toStatic restores the original", () => {
    fc.assert(
      fc.property(merchant, amount, fee, (m, amt, f) => {
        const original = build(m);
        const dynamic = toDynamic(original, { amount: amt, fee: f });
        expect(unexpected(dynamic)).toEqual([]);
        const info = decode(dynamic);
        expect(info.initiation).toBe("dynamic");
        expect(info.amount).toBe(formatAmount(amt));
        expect(info.nmid).toBe(m.nmid);
        expect(info.accounts).toEqual(decode(original).accounts);
        expect(toStatic(dynamic)).toBe(original);
        // Converting again replaces rather than stacks.
        expect(toDynamic(dynamic, { amount: amt, fee: f })).toBe(dynamic);
      }),
    );
  });

  it("parseRupiah reads Indonesian-formatted amounts back to the number", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 9_999_999_999 }), fc.integer({ min: 0, max: 99 }), (whole, cents) => {
        const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
        expect(parseRupiah(`Rp ${grouped}`)).toBe(String(whole));
        expect(parseRupiah(`${grouped},${String(cents).padStart(2, "0")}`)).toBe(formatAmount(`${whole}.${String(cents).padStart(2, "0")}`));
      }),
    );
  });

  it("crc16 is always 4 upper-case hex digits", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme" }), (s) => {
        expect(crc16(s)).toMatch(/^[0-9A-F]{4}$/);
      }),
    );
  });

  it("the CRC catches any single-character change in an ASCII payload", () => {
    fc.assert(
      fc.property(
        merchant.map(build).filter((p) => /^[\x20-\x7e]*$/.test(p)),
        fc.nat(),
        fc.constantFrom(..."0123456789ABCXYZ .-"),
        (payload, pos, ch) => {
          const at = pos % (payload.length - 4);
          fc.pre(payload[at] !== ch);
          const changed = payload.slice(0, at) + ch + payload.slice(at + 1);
          // A changed byte is a burst error of at most 8 bits; CRC-16 detects every such error.
          expect(crc16(changed.slice(0, -4))).not.toBe(payload.slice(-4));
        },
      ),
    );
  });

  it("validate never throws, whatever the input", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), merchant.map(build).chain((p) => fc.nat(p.length).map((n) => p.slice(0, n)))), (s) => {
        const issues = validate(s);
        expect(Array.isArray(issues)).toBe(true);
      }),
    );
  });
});
