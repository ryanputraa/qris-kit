import { describe, expect, it } from "vitest";
import { charLength, encodeField, encodeTlv, findField, isTemplate, parseTlv, TlvError } from "./tlv.js";

describe("tlv", () => {
  it("round-trips nested templates", () => {
    const text = encodeField("00", "01") + encodeField("26", encodeField("00", "X") + encodeField("01", "YZ"));
    const fields = parseTlv(text);
    expect(fields[1]?.children?.map((c) => c.value)).toEqual(["X", "YZ"]);
    expect(encodeTlv(fields)).toBe(text);
    expect(findField(fields, "26")?.value).toBe("0001X0102YZ");
  });

  it("parses templates one level deep only", () => {
    const text = encodeField("62", encodeField("50", encodeField("00", "A")));
    expect(parseTlv(text)[0]?.children?.[0]).toEqual({ id: "50", value: "0001A" });
  });

  it("keeps a template that is not TLV as an opaque value", () => {
    expect(parseTlv("6203abc")).toEqual([{ id: "62", value: "abc" }]);
    expect(parseTlv("2604000X", false)).toEqual([{ id: "26", value: "000X" }]);
  });

  it("counts characters, not bytes or UTF-16 units", () => {
    const text = encodeField("59", "KOPI SÉDAP");
    expect(text.slice(0, 4)).toBe("5910");
    expect(parseTlv(text)[0]?.value).toBe("KOPI SÉDAP");
    // An emoji is one code point but two UTF-16 units.
    expect(encodeField("59", "☕️🍩")).toBe("5903☕️🍩");
    expect(charLength("🍩🍩")).toBe(2);
    expect(parseTlv(`${encodeField("59", "🍩🍩")}6002ID`).map((f) => f.value)).toEqual(["🍩🍩", "ID"]);
  });

  it("reports malformed input with a position", () => {
    expect(() => parseTlv("000201015")).toThrow(TlvError);
    expect(() => parseTlv("000201015")).toThrow(/truncated field header "015" \(at character 6\)/);
    expect(() => parseTlv("0010abc")).toThrow(/says 10 characters but only 3 remain/);
    expect(() => parseTlv("AB02xx")).toThrow(/invalid tag id "AB"/);
    expect(() => parseTlv("00x2xx")).toThrow(/invalid length "x2" for tag 00/);
    try {
      parseTlv("0002010");
    } catch (err) {
      expect(err).toBeInstanceOf(TlvError);
      expect((err as TlvError).position).toBe(6);
    }
  });

  it("refuses bad ids and values longer than 99 characters", () => {
    expect(() => encodeField("59", "x".repeat(100))).toThrow(/maximum is 99/);
    expect(() => encodeField("5", "x")).toThrow(/invalid tag id/);
    expect(encodeField("59", "x".repeat(99)).slice(0, 4)).toBe("5999");
  });

  it.each([
    ["26", true],
    ["51", true],
    ["62", true],
    ["64", true],
    ["80", true],
    ["99", true],
    ["25", false],
    ["52", false],
    ["63", false],
    ["79", false],
  ])("isTemplate(%s) = %s", (id, expected) => {
    expect(isTemplate(id)).toBe(expected);
  });
});
