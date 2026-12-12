import { describe, expect, it } from "vitest";
import { crc16 } from "./crc.js";
import { SAMPLE_STATIC, sampleStaticBody } from "./fixtures.js";
import { decode, formatAmount, parseRupiah, toDynamic, toStatic, validate } from "./qris.js";
import { encodeField } from "./tlv.js";

describe("decode", () => {
  it("reads the merchant details", () => {
    const info = decode(SAMPLE_STATIC);
    expect(info).toMatchObject({
      initiation: "static",
      merchantName: "TOKO KOPI CONTOH",
      merchantCity: "JAKARTA PUSAT",
      postalCode: "10110",
      currency: "360",
      countryCode: "ID",
      categoryCode: "5814",
      nmid: "ID1029000000001",
      criteria: "UMI",
      criteriaLabel: "Usaha Mikro",
      additional: { terminalLabel: "KASIR01" },
    });
    expect(info.accounts).toHaveLength(2);
    expect(info.crc.valid).toBe(true);
    expect(info.amount).toBeUndefined();
  });

  it("ignores stray whitespace from copy and paste", () => {
    expect(decode(`  ${SAMPLE_STATIC.slice(0, 20)}\n${SAMPLE_STATIC.slice(20)}  `).crc.valid).toBe(true);
  });
});

describe("validate", () => {
  it("accepts a well-formed static QRIS", () => {
    expect(validate(SAMPLE_STATIC)).toEqual([]);
  });

  it("catches a tampered payload through the CRC", () => {
    const tampered = SAMPLE_STATIC.replace("TOKO KOPI CONTOH", "TOKO KOPI CONTOX");
    const issues = validate(tampered);
    expect(issues.map((i) => i.code)).toContain("crc");
  });

  it("reports missing mandatory tags", () => {
    const body = encodeField("00", "01") + encodeField("53", "360") + "6304";
    const codes = validate(body + crc16(body)).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["missing-52", "missing-59", "no-account"]));
  });

  it("reports malformed input instead of throwing", () => {
    expect(validate("hello")[0].code).toBe("malformed");
  });

  it("warns about non-QRIS EMV codes", () => {
    const body = sampleStaticBody().replace("ID.CO.QRIS.WWW", "ID.CO.ELSE.WWW") + "6304";
    expect(validate(body + crc16(body)).map((i) => i.code)).toContain("not-qris");
  });
});

describe("toDynamic", () => {
  it("adds the amount, marks it dynamic and fixes the CRC", () => {
    const dynamic = toDynamic(SAMPLE_STATIC, { amount: 25000 });
    const info = decode(dynamic);
    expect(info.initiation).toBe("dynamic");
    expect(info.amount).toBe("25000");
    expect(info.crc.valid).toBe(true);
    expect(validate(dynamic)).toEqual([]);
    expect(dynamic).toContain("540525000");
    // merchant data is untouched
    expect(info.nmid).toBe("ID1029000000001");
    expect(dynamic.indexOf("5303360")).toBeLessThan(dynamic.indexOf("540525000"));
    expect(dynamic.indexOf("540525000")).toBeLessThan(dynamic.indexOf("5802ID"));
  });

  it("produces the exact expected payload", () => {
    const expectedBody = sampleStaticBody()
      .replace("010211", "010212")
      .replace("5303360", "53033605405150005502025603500");
    expect(toDynamic(SAMPLE_STATIC, { amount: "15000", fee: { type: "fixed", value: 500 } })).toBe(
      `${expectedBody}6304${crc16(`${expectedBody}6304`)}`,
    );
  });

  it("supports percentage fees and bill numbers", () => {
    const info = decode(
      toDynamic(SAMPLE_STATIC, {
        amount: "12500.50",
        fee: { type: "percent", value: "0.7" },
        billNumber: "INV-0042",
      }),
    );
    expect(info.amount).toBe("12500.5");
    expect(info.fee).toEqual({ type: "percent", value: "0.7" });
    expect(info.additional).toEqual({ billNumber: "INV-0042", terminalLabel: "KASIR01" });
  });

  it("replaces an earlier amount instead of adding a second one", () => {
    const once = toDynamic(SAMPLE_STATIC, { amount: 1000, fee: { type: "prompt" } });
    const twice = toDynamic(once, { amount: 2000 });
    expect(decode(twice).amount).toBe("2000");
    expect(decode(twice).fee).toBeUndefined();
    expect(validate(twice)).toEqual([]);
  });

  it("refuses broken input and bad amounts", () => {
    expect(() => toDynamic(SAMPLE_STATIC.slice(0, -1) + "0", { amount: 1 })).toThrow(/not valid/);
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 0 })).toThrow(RangeError);
    expect(() => toDynamic(SAMPLE_STATIC, { amount: "12.345" })).toThrow(/2 decimals/);
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 1, billNumber: "x".repeat(26) })).toThrow(/25/);
  });

  it("can be turned back into a static code", () => {
    expect(toStatic(toDynamic(SAMPLE_STATIC, { amount: 5000 }))).toBe(SAMPLE_STATIC);
  });
});

describe("amounts", () => {
  it.each([
    [25000, "25000"],
    ["25000.00", "25000"],
    ["25000.50", "25000.5"],
    ["0010", "10"],
  ])("formatAmount(%s) = %s", (input, expected) => {
    expect(formatAmount(input)).toBe(expected);
  });

  it.each([
    ["Rp 25.000", "25000"],
    ["rp25.000,50", "25000.5"],
    ["1.250.000", "1250000"],
    ["15000", "15000"],
    ["12,5", "12.5"],
  ])("parseRupiah(%s) = %s", (input, expected) => {
    expect(parseRupiah(input)).toBe(expected);
  });

  it("rejects nonsense", () => {
    expect(() => parseRupiah("dua puluh")).toThrow();
    expect(() => formatAmount(-5)).toThrow();
  });
});
