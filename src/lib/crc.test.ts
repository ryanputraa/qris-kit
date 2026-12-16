import { describe, expect, it } from "vitest";
import { crc16 } from "./crc.js";

describe("crc16", () => {
  it("matches the CRC-16/CCITT-FALSE check value", () => {
    expect(crc16("123456789")).toBe("29B1");
  });

  it("is 4 upper-case hex digits, zero-padded", () => {
    expect(crc16("")).toBe("FFFF");
    expect(crc16("A")).toMatch(/^[0-9A-F]{4}$/);
    let i = 0;
    while (crc16(String(i)) >= "1000") i++;
    expect(crc16(String(i))).toMatch(/^0[0-9A-F]{3}$/);
  });

  it("hashes UTF-8 bytes, not UTF-16 code units", () => {
    expect(crc16("é")).not.toBe(crc16("é".normalize("NFD")));
    // Reference: the same algorithm over the explicit UTF-8 bytes of "é" (C3 A9).
    let crc = 0xffff;
    for (const byte of [0xc3, 0xa9]) {
      crc ^= byte << 8;
      for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    expect(crc16("é")).toBe(crc.toString(16).toUpperCase().padStart(4, "0"));
  });
});
