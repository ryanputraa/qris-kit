import { describe, expect, it } from "vitest";
import { encodeField, encodeTlv, parseTlv, TlvError } from "./tlv.js";

describe("tlv", () => {
  it("round-trips nested templates", () => {
    const text = encodeField("00", "01") + encodeField("26", encodeField("00", "X") + encodeField("01", "YZ"));
    const fields = parseTlv(text);
    expect(fields[1].children?.map((c) => c.value)).toEqual(["X", "YZ"]);
    expect(encodeTlv(fields)).toBe(text);
  });

  it("counts characters, not bytes", () => {
    const text = encodeField("59", "KOPI SÉDAP");
    expect(text.slice(0, 4)).toBe("5910");
    expect(parseTlv(text)[0].value).toBe("KOPI SÉDAP");
  });

  it("reports truncation with a position", () => {
    expect(() => parseTlv("000201015")).toThrow(TlvError);
    expect(() => parseTlv("0010abc")).toThrow(/ends early/);
    expect(() => parseTlv("AB02xx")).toThrow(/invalid tag id/);
  });

  it("refuses values longer than 99 characters", () => {
    expect(() => encodeField("59", "x".repeat(100))).toThrow(/maximum is 99/);
  });
});
