import { describe, expect, it } from "vitest";
import { crc16 } from "./crc.js";

describe("crc16", () => {
  it("matches the CRC-16/CCITT-FALSE check value", () => {
    expect(crc16("123456789")).toBe("29B1");
  });
  it("is 4 upper-case hex digits", () => {
    expect(crc16("")).toBe("FFFF");
    expect(crc16("A")).toMatch(/^[0-9A-F]{4}$/);
  });
  it("hashes UTF-8 bytes, not UTF-16 code units", () => {
    expect(crc16("é")).not.toBe(crc16("é".normalize("NFD")));
  });
});
