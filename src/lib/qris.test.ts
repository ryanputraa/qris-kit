import { describe, expect, it } from "vitest";
import { crc16 } from "./crc.js";
import { SAMPLE_STATIC, sampleStaticBody, sealBody } from "./fixtures.js";
import { decode, isValid, QrisError, toDynamic, toStatic, validate, withCrc, type Fee } from "./qris.js";
import { encodeField, parseTlv } from "./tlv.js";
import { sampleWith } from "./test-helpers.js";

const codes = (payload: string) => validate(payload).map((i) => i.code);
const errorCodes = (payload: string) =>
  validate(payload)
    .filter((i) => i.level === "error")
    .map((i) => i.code);

describe("decode", () => {
  it("reads the merchant details", () => {
    const info = decode(SAMPLE_STATIC);
    expect(info).toMatchObject({
      payloadFormat: "01",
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
    expect(info.accounts).toEqual([
      { tag: "26", globalId: "ID.CO.CONTOHBANK.WWW", pan: "9360099900000000017", merchantId: "000000000000017", criteria: "UMI" },
      { tag: "51", globalId: "ID.CO.QRIS.WWW", merchantId: "ID1029000000001", criteria: "UMI" },
    ]);
    expect(info.crc).toEqual({ value: SAMPLE_STATIC.slice(-4), expected: SAMPLE_STATIC.slice(-4), valid: true });
    expect("amount" in info).toBe(false);
  });

  it("ignores line breaks, zero-width spaces and a BOM from copy and paste", () => {
    const messy = `﻿  ${SAMPLE_STATIC.slice(0, 20)}\r\n${SAMPLE_STATIC.slice(20, 40)}​${SAMPLE_STATIC.slice(40)}  `;
    expect(decode(messy).crc.valid).toBe(true);
    expect(validate(messy)).toEqual([expect.objectContaining({ level: "warning", code: "cleaned" })]);
    // Only at the ends: nothing worth a warning.
    expect(validate(`\uFEFF \u200B${SAMPLE_STATIC}\r\n\u200B `)).toEqual([]);
  });

  it("reads the alternate-language template (64) and unknown tag 62 sub-fields", () => {
    const payload = sampleWith(
      (b) =>
        b.replace("62110707KASIR01", encodeField("62", encodeField("07", "KASIR01") + encodeField("99", "X"))) +
        encodeField("64", encodeField("00", "ZH") + encodeField("01", "咖啡店") + encodeField("02", "雅加达")),
    );
    const info = decode(payload);
    expect(info.alternateLanguage).toEqual({ language: "ZH", merchantName: "咖啡店", merchantCity: "雅加达" });
    expect(info.additional).toEqual({ terminalLabel: "KASIR01", tag99: "X" });
    expect(validate(payload)).toEqual([expect.objectContaining({ level: "warning", code: "alternate-name", tag: "64.01" })]);
  });

  it("does not label a business size that only matches an inherited object property", () => {
    for (const criteria of ["toString", "constructor", "__proto__"]) {
      const national = (c: string) =>
        encodeField("51", encodeField("00", "ID.CO.QRIS.WWW") + encodeField("02", "ID1029000000001") + encodeField("03", c));
      const info = decode(sampleWith((b) => b.replace(national("UMI"), national(criteria))));
      expect(info.criteria).toBe(criteria);
      expect(info).not.toHaveProperty("criteriaLabel");
    }
  });

  it("decodes each tip indicator", () => {
    expect(decode(toDynamic(SAMPLE_STATIC, { amount: 1, fee: { type: "prompt" } })).fee).toEqual({ type: "prompt" });
    expect(decode(toDynamic(SAMPLE_STATIC, { amount: 1, fee: { type: "fixed", value: "500" } })).fee).toEqual({
      type: "fixed",
      value: "500",
    });
    expect(decode(sampleWith((b) => `${b}5502xx`)).fee).toBeUndefined();
  });

  it("reports initiation 'unknown' and a missing CRC", () => {
    const info = decode(sampleStaticBody().replace("010211", "010213"));
    expect(info.initiation).toBe("unknown");
    expect(info.crc).toEqual({ valid: false });
  });

  it("accepts a lower-case CRC as valid", () => {
    expect(decode(SAMPLE_STATIC.slice(0, -4) + SAMPLE_STATIC.slice(-4).toLowerCase()).crc.valid).toBe(true);
  });

  // Regression: the CRC was located with lastIndexOf("6304"), so a code whose
  // checksum happened to be "6304" was reported as broken.
  it("handles a code whose CRC value is itself 6304", () => {
    let payload = "";
    for (let i = 0; !payload; i++) {
      const body = sampleStaticBody().replace("KASIR01", `K${String(i).padStart(6, "0")}`);
      if (crc16(`${body}6304`) === "6304") payload = sealBody(body);
    }
    expect(payload.endsWith("63046304")).toBe(true);
    expect(decode(payload).crc.valid).toBe(true);
    expect(validate(payload)).toEqual([]);
  });

  it("throws a TlvError on malformed input", () => {
    expect(() => decode("0002")).toThrow(/only 0 remain/);
  });
});

describe("validate", () => {
  it("accepts a well-formed static QRIS", () => {
    expect(validate(SAMPLE_STATIC)).toEqual([]);
    expect(isValid(SAMPLE_STATIC)).toBe(true);
  });

  it("catches a tampered payload through the CRC", () => {
    const tampered = SAMPLE_STATIC.replace("TOKO KOPI CONTOH", "TOKO KOPI CONTOX");
    expect(validate(tampered)).toContainEqual(expect.objectContaining({ code: "crc", tag: "63", level: "error" }));
    expect(isValid(tampered)).toBe(false);
  });

  it("reports empty and malformed input instead of throwing", () => {
    expect(validate("   ")).toEqual([{ level: "error", code: "malformed", message: "The payload is empty." }]);
    expect(validate("hello")[0]).toMatchObject({ code: "malformed", message: expect.stringContaining("invalid tag id") });
  });

  it("reports missing mandatory tags and accounts", () => {
    const issues = validate(sealBody(encodeField("00", "01") + encodeField("53", "360")));
    expect(issues.filter((i) => i.code === "missing").map((i) => i.tag)).toEqual(["52", "58", "59", "60", "01"]);
    expect(issues.map((i) => i.code)).toContain("no-account");
  });

  it("reports order problems and duplicates", () => {
    const body = sampleStaticBody();
    expect(errorCodes(sealBody(body.slice(6) + body.slice(0, 6)))).toContain("order");
    expect(errorCodes(`${SAMPLE_STATIC}5802ID`)).toContain("order");
    expect(validate(sampleWith((b) => `${b}5802ID`))).toContainEqual(
      expect.objectContaining({ code: "duplicate", tag: "58" }),
    );
  });

  it("checks the CRC field itself", () => {
    expect(errorCodes(`${sampleStaticBody()}6303ABC`)).toContain("crc");
    expect(errorCodes(`${sampleStaticBody()}6304XYZW`)).toContain("crc");
    const lower = SAMPLE_STATIC.slice(0, -4) + SAMPLE_STATIC.slice(-4).toLowerCase();
    if (lower !== SAMPLE_STATIC) expect(codes(lower)).toEqual(["crc-case"]);
  });

  it("warns about non-QRIS EMV codes and a missing NMID", () => {
    expect(codes(sampleWith((b) => b.replace("ID.CO.QRIS.WWW", "ID.CO.ELSE.WWW")))).toContain("not-qris");
    expect(codes(sampleWith((b) => b.replace("51440014ID.CO.QRIS.WWW0215ID10290000000010303UMI", "51250014ID.CO.QRIS.WWW0303UMI")))).toEqual([
      "nmid",
    ]);
  });

  it("warns about foreign currency and country", () => {
    const payload = sampleWith((b) => b.replace("5303360", "5303702").replace("5802ID", "5802SG"));
    expect(codes(payload)).toEqual(["currency", "country"]);
  });

  // Regression: tag 01 values other than 11/12 and malformed 00/52/53/58 were not reported.
  it.each([
    ["010211", "010213", "initiation"],
    ["000201", "000202", "format"],
    ["52045814", "5204581A", "format"],
    ["5303360", "530336A", "format"],
    ["5802ID", "5802id", "format"],
  ])("rejects %s changed to %s", (from, to, code) => {
    expect(errorCodes(sampleWith((b) => b.replace(from, to)))).toContain(code);
  });

  // Regression: over-long merchant name, city and postal code passed silently.
  it("warns when name, city or postal code exceed EMVCo limits", () => {
    const payload = sampleWith((b) =>
      b
        .replace("5916TOKO KOPI CONTOH", encodeField("59", "N".repeat(26)))
        .replace("6013JAKARTA PUSAT", encodeField("60", "C".repeat(16)))
        .replace("610510110", encodeField("61", "1".repeat(11))),
    );
    expect(validate(payload).filter((i) => i.code === "length").map((i) => [i.level, i.tag])).toEqual([
      ["warning", "59"],
      ["warning", "60"],
      ["warning", "61"],
    ]);
  });

  it("counts characters, not bytes, for length limits", () => {
    // 25 characters but 30 bytes in UTF-8: within the limit, though not plain ASCII.
    expect(validate(sampleWith((b) => b.replace("5916TOKO KOPI CONTOH", encodeField("59", "É".repeat(5) + "A".repeat(20)))))).toEqual([
      expect.objectContaining({ level: "warning", code: "characters", tag: "59" }),
    ]);
  });

  // Regression: a bidi override made the merchant name display reversed, and the code
  // was still reported as sound.
  it.each([
    ["right-to-left override", "TOKO A\u202Eoknab", "U+202E"],
    ["left-to-right mark", "TOKO\u200E ASLI", "U+200E"],
    ["terminal escape sequence", "TOKO \u001b[2KASLI", "U+001B"],
    ["C1 control", "TOKO \u009bASLI", "U+009B"],
    ["soft hyphen", "TOKO AS\u00ADLI", "U+00AD"],
    ["line separator", "TOKO\u2028ASLI", "U+2028"],
    ["lone surrogate", "TOKO \uD800ASLI", "U+D800"],
  ])("rejects a merchant name with a %s", (_, name, point) => {
    const payload = sampleWith((b) => b.replace("5916TOKO KOPI CONTOH", encodeField("59", name)));
    expect(validate(payload)).toContainEqual(
      expect.objectContaining({ level: "error", code: "characters", tag: "59", message: expect.stringContaining(point) }),
    );
    expect(() => toDynamic(payload, { amount: 1 })).toThrow(QrisError);
  });

  it("checks the characters of sub-fields too", () => {
    const nmid = sampleWith((b) =>
      b.replace(
        "51440014ID.CO.QRIS.WWW0215ID10290000000010303UMI",
        encodeField("51", encodeField("00", "ID.CO.QRIS.WWW") + encodeField("02", "ID1029\u2066000000001") + encodeField("03", "UMI")),
      ),
    );
    expect(validate(nmid)).toContainEqual(expect.objectContaining({ level: "error", code: "characters", tag: "51.02" }));
    // Cyrillic "А" looks like a Latin "A".
    const lookalike = sampleWith((b) => b.replace("5916TOKO KOPI CONTOH", encodeField("59", "TOKO KOPI CОNTOH")));
    expect(validate(lookalike)).toEqual([expect.objectContaining({ level: "warning", code: "characters", tag: "59" })]);
    // The alternate-language name may use any script, but never invisible characters.
    const lang = (name: string) => sampleWith((b) => b + encodeField("64", encodeField("00", "ZH") + encodeField("01", name)));
    expect(validate(lang("咖啡店")).map((i) => i.code)).not.toContain("characters");
    expect(validate(lang("咖啡\u202E店"))).toContainEqual(expect.objectContaining({ level: "error", code: "characters", tag: "64.01" }));
  });

  // Regression: invisible characters inside a field were silently dropped before
  // parsing, so the checker read a different code from the one a payment app scans.
  it("warns when characters are removed from inside the payload", () => {
    // Raw: 59 = "ABC" + 5 zero-width spaces, then tag 65 = "Z". Cleaned: 59 = "ABC6501Z".
    const raw = sampleWith((b) => b.replace("5916TOKO KOPI CONTOH", `5908ABC${"\u200B".repeat(5)}6501Z`));
    expect(decode(raw).merchantName).toBe("ABC6501Z");
    expect(validate(raw)).toContainEqual(expect.objectContaining({ level: "warning", code: "cleaned" }));
  });

  // Regression: zero-length fields were accepted.
  it("rejects empty fields and sub-fields", () => {
    expect(validate(sampleWith((b) => b.replace("610510110", "6100")))).toContainEqual(
      expect.objectContaining({ code: "empty", tag: "61" }),
    );
    expect(validate(sampleWith((b) => b.replace("62110707KASIR01", "62040100")))).toContainEqual(
      expect.objectContaining({ code: "empty", tag: "62.01" }),
    );
  });

  // Regression: a broken tag 62 template was neither reported nor protected from toDynamic.
  it("rejects templates whose content is not TLV", () => {
    for (const [from, to, tag] of [
      ["62110707KASIR01", "6205XXXXX", "62"],
      ["51440014ID.CO.QRIS.WWW0215ID10290000000010303UMI", "5103ABC", "51"],
    ] as const) {
      const payload = sampleWith((b) => b.replace(from, to));
      expect(validate(payload)).toContainEqual(expect.objectContaining({ code: "template", tag, level: "error" }));
      expect(() => toDynamic(payload, { amount: 1, billNumber: "A" })).toThrow(QrisError);
    }
  });

  it("checks template contents", () => {
    const dupe = sampleWith((b) => b.replace("62110707KASIR01", encodeField("62", "0701A0701B")));
    expect(validate(dupe)).toContainEqual(expect.objectContaining({ code: "duplicate", tag: "62.07" }));
    const long = sampleWith((b) => b.replace("62110707KASIR01", encodeField("62", encodeField("01", "B".repeat(26)))));
    expect(validate(long)).toContainEqual(expect.objectContaining({ code: "length", tag: "62.01", level: "warning" }));
    const noGuid = sampleWith((b) => b.replace("0020ID.CO.CONTOHBANK.WWW", "").replace(/^(.{12})2673/, "$12649"));
    expect(validate(noGuid)).toContainEqual(expect.objectContaining({ code: "missing", tag: "26.00" }));
    const lang = sampleWith((b) => b + encodeField("64", encodeField("02", "X")));
    expect(validate(lang).map((i) => i.tag)).toEqual(["64.00", "64.01"]);
  });

  it("checks amounts in tag 54", () => {
    const withAmount = (amount: string) =>
      validate(sampleWith((b) => b.replace("010211", "010212").replace("5303360", `5303360${encodeField("54", amount)}`)));
    expect(withAmount("25000")).toEqual([]);
    expect(withAmount("25000.50")).toEqual([]);
    expect(withAmount("0")).toContainEqual(expect.objectContaining({ code: "amount", level: "error" }));
    expect(withAmount("1,5")).toContainEqual(expect.objectContaining({ code: "amount", level: "error" }));
    expect(withAmount("1.555")).toContainEqual(expect.objectContaining({ code: "amount", level: "error" }));
    expect(withAmount("12345678901234")).toContainEqual(expect.objectContaining({ code: "length", level: "error" }));
    expect(withAmount("025000")).toContainEqual(expect.objectContaining({ code: "amount", level: "warning" }));
  });

  // Regression: a tip or fee was not mentioned, so someone checking a code with an
  // amount was not told that the payer is charged more than that amount.
  it("warns that a tip or fee is charged on top of the amount", () => {
    const fee = (fee: Fee) => validate(toDynamic(SAMPLE_STATIC, { amount: 25000, fee }));
    expect(fee({ type: "fixed", value: "5000" })).toEqual([
      expect.objectContaining({ level: "warning", code: "fee", tag: "55", message: expect.stringContaining("fee of 5000") }),
    ]);
    expect(fee({ type: "percent", value: "10" })).toEqual([
      expect.objectContaining({ level: "warning", code: "fee", message: expect.stringContaining("10%") }),
    ]);
    expect(fee({ type: "prompt" })).toEqual([expect.objectContaining({ level: "warning", code: "fee", message: expect.stringContaining("tip") })]);
  });

  // Regression: with two national templates, decode showed the first NMID while a
  // payment app may use the other, and the code was reported as sound.
  it("rejects a second national QRIS template", () => {
    const second = encodeField("50", encodeField("00", "ID.CO.QRIS.WWW") + encodeField("02", "ID9999999999999") + encodeField("03", "UMI"));
    const payload = sampleWith((b) => b.replace("51440014", `${second}51440014`));
    expect(validate(payload)).toContainEqual(expect.objectContaining({ level: "error", code: "multiple-qris", tag: "51" }));
    expect(() => toDynamic(payload, { amount: 1 })).toThrow(QrisError);
  });

  // Regression: a different merchant name in tag 64, which some apps display, passed silently.
  it("warns when the alternate-language name differs from tag 59", () => {
    const lang = (name: string) => sampleWith((b) => b + encodeField("64", encodeField("00", "ID") + encodeField("01", name)));
    expect(validate(lang("TOKO KOPI CONTOH"))).toEqual([]);
    expect(validate(lang("TOKO LAIN"))).toEqual([
      expect.objectContaining({ level: "warning", code: "alternate-name", message: expect.stringContaining('"TOKO LAIN"') }),
    ]);
  });

  it("warns about a static code with an amount and a dynamic code without one", () => {
    expect(codes(sampleWith((b) => b.replace("5303360", "53033605403100")))).toEqual(["static-amount"]);
    expect(codes(sampleWith((b) => b.replace("010211", "010212")))).toEqual(["dynamic-no-amount"]);
    expect(codes(sampleWith((b) => b.replace("010211", "")))).toEqual(["missing"]);
  });

  // Regression: tags 56/57 without the matching tag 55 value were accepted.
  it("checks that tags 55, 56 and 57 agree", () => {
    const fee = (fields: string) =>
      validate(sampleWith((b) => b.replace("010211", "010212").replace("5303360", `53033605403100${fields}`)))
        .filter((i) => i.code === "fee" && i.level === "error")
        .map((i) => i.tag);
    expect(fee("550202")).toEqual(["56"]);
    expect(fee("550203")).toEqual(["57"]);
    expect(fee("5603500")).toEqual(["56"]);
    expect(fee("55020257030.5")).toEqual(["57", "56"]);
    expect(fee("550204")).toEqual(["55"]);
    expect(fee("55020356030.5")).toEqual(["56", "57"]);
    expect(fee("5502035703100")).toEqual(["57"]);
    expect(fee("5502025603500")).toEqual([]);
  });
});

describe("toDynamic", () => {
  it("adds the amount, marks it dynamic and fixes the CRC", () => {
    const dynamic = toDynamic(SAMPLE_STATIC, { amount: 25000 });
    const info = decode(dynamic);
    expect(info).toMatchObject({ initiation: "dynamic", amount: "25000", nmid: "ID1029000000001" });
    expect(info.crc.valid).toBe(true);
    expect(validate(dynamic)).toEqual([]);
    expect(dynamic.indexOf("5303360")).toBeLessThan(dynamic.indexOf("540525000"));
    expect(dynamic.indexOf("540525000")).toBeLessThan(dynamic.indexOf("5802ID"));
  });

  it("produces the exact expected payload", () => {
    const expectedBody = sampleStaticBody()
      .replace("010211", "010212")
      .replace("5303360", "53033605405150005502025603500");
    expect(toDynamic(SAMPLE_STATIC, { amount: "15000", fee: { type: "fixed", value: "500" } })).toBe(sealBody(expectedBody));
  });

  it("supports percentage fees and tag 62 labels", () => {
    const payload = toDynamic(SAMPLE_STATIC, {
      amount: "12500.50",
      fee: { type: "percent", value: "0.7" },
      billNumber: "INV-0042",
      referenceLabel: "REF9",
    });
    const info = decode(payload);
    expect(info.amount).toBe("12500.5");
    expect(info.fee).toEqual({ type: "percent", value: "0.7" });
    expect(info.additional).toEqual({ billNumber: "INV-0042", referenceLabel: "REF9", terminalLabel: "KASIR01" });
    expect(Object.keys(info.additional)).toEqual(["billNumber", "referenceLabel", "terminalLabel"]);
  });

  it("can replace or remove tag 62 labels, and drops an emptied template", () => {
    expect(decode(toDynamic(SAMPLE_STATIC, { amount: 1, terminalLabel: "K2" })).additional).toEqual({ terminalLabel: "K2" });
    const removed = toDynamic(SAMPLE_STATIC, { amount: 1, terminalLabel: "" });
    expect(parseTlv(removed).map((f) => f.id)).not.toContain("62");
    expect(validate(removed)).toEqual([]);
  });

  // Regression: billNumber "" produced the zero-length field "0100".
  it("does not write an empty bill number", () => {
    const payload = toDynamic(SAMPLE_STATIC, { amount: 1, billNumber: "" });
    expect(validate(payload)).toEqual([]);
    expect(decode(payload).additional).toEqual({ terminalLabel: "KASIR01" });
  });

  it("refuses labels with control or invisible characters", () => {
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 1, billNumber: "INV\n42" })).toThrow(/invisible/);
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 1, terminalLabel: "K\u202E1" })).toThrow(/invisible/);
  });

  it("refuses labels that do not fit", () => {
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 1, billNumber: "x".repeat(26) })).toThrow(/at most 25/);
    const busy = sampleWith((b) =>
      b.replace("62110707KASIR01", encodeField("62", encodeField("03", "S".repeat(25)) + encodeField("07", "T".repeat(25)))),
    );
    expect(validate(busy)).toEqual([]);
    expect(() => toDynamic(busy, { amount: 1, billNumber: "x".repeat(25), referenceLabel: "y".repeat(25) })).toThrow(
      /99 characters/,
    );
  });

  it("replaces an earlier amount and fee instead of adding a second one", () => {
    const once = toDynamic(SAMPLE_STATIC, { amount: 1000, fee: { type: "fixed", value: "500" } });
    const twice = toDynamic(once, { amount: 2000 });
    expect(decode(twice)).toMatchObject({ amount: "2000", initiation: "dynamic" });
    expect(decode(twice).fee).toBeUndefined();
    expect(validate(twice)).toEqual([]);
    expect(twice.match(/54\d\d/g)?.length).toBe(1);
  });

  // Regression: fields were re-sorted, so a code with tags out of ascending order
  // came back rearranged and toStatic could not restore it.
  it("keeps the order of the source fields", () => {
    const unordered = sampleWith((b) => b.replace("5303360", "").replace("5802ID", "5802ID5303360"));
    const dynamic = toDynamic(unordered, { amount: 1 });
    expect(parseTlv(dynamic).map((f) => f.id)).toEqual(["00", "01", "26", "51", "52", "54", "58", "53", "59", "60", "61", "62", "63"]);
    expect(toStatic(dynamic)).toBe(unordered);
  });

  it("inserts tag 01 after tag 00 when the source has none", () => {
    const payload = toDynamic(sampleWith((b) => b.replace("010211", "")), { amount: 1 });
    expect(parseTlv(payload).map((f) => f.id).slice(0, 2)).toEqual(["00", "01"]);
  });

  it("refuses broken input with the list of problems", () => {
    const broken = `${SAMPLE_STATIC.slice(0, -1)}0`;
    expect(() => toDynamic(broken, { amount: 1 })).toThrow(/not valid: The checksum/);
    try {
      toDynamic(broken, { amount: 1 });
    } catch (err) {
      expect(err).toBeInstanceOf(QrisError);
      expect((err as QrisError).issues.map((i) => i.code)).toEqual(["crc"]);
    }
  });

  it("refuses bad amounts", () => {
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 0 })).toThrow(RangeError);
    expect(() => toDynamic(SAMPLE_STATIC, { amount: "12.345" })).toThrow(/2 decimals/);
    // Regression: amounts longer than the 13-character limit of tag 54 were written.
    expect(() => toDynamic(SAMPLE_STATIC, { amount: "1234567890123.45" })).toThrow(/13 characters/);
    expect(toDynamic(SAMPLE_STATIC, { amount: "9999999999999" })).toContain("54139999999999999");
  });

  // Regression: 99.999 was rounded to "100" and 0.001 to "0", both invalid.
  it("refuses percentage fees that round out of range", () => {
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 1, fee: { type: "percent", value: "99.999" } })).toThrow(/Fee: .*2 decimals/);
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 1, fee: { type: "percent", value: "0.001" } })).toThrow(/2 decimals/);
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 1, fee: { type: "percent", value: "100" } })).toThrow(/less than 100/);
    expect(() => toDynamic(SAMPLE_STATIC, { amount: 1, fee: { type: "fixed", value: "0" } })).toThrow(/Fee: /);
    expect(decode(toDynamic(SAMPLE_STATIC, { amount: 1, fee: { type: "percent", value: "99.99" } })).fee).toEqual({
      type: "percent",
      value: "99.99",
    });
  });
});

describe("toStatic", () => {
  it("is the inverse of toDynamic", () => {
    expect(toStatic(toDynamic(SAMPLE_STATIC, { amount: 5000, fee: { type: "prompt" } }))).toBe(SAMPLE_STATIC);
  });

  it("refuses broken input", () => {
    expect(() => toStatic("000201")).toThrow(QrisError);
  });
});

describe("withCrc", () => {
  it("keeps field order and replaces an existing CRC", () => {
    expect(withCrc(parseTlv(SAMPLE_STATIC))).toBe(SAMPLE_STATIC);
    expect(withCrc(parseTlv(`${sampleStaticBody()}63040000`))).toBe(SAMPLE_STATIC);
  });
});
