import { describe, expect, it } from "vitest";
import { formatAmount, formatPercent, isCanonicalAmount, parseRupiah } from "./amount.js";

describe("formatAmount", () => {
  it.each([
    [25000, "25000"],
    [0.5, "0.5"],
    ["25000.00", "25000"],
    ["25000.50", "25000.5"],
    ["25000.", "25000"],
    ["0010", "10"],
    [" 1_000 ", "1000"],
    ["9999999999999", "9999999999999"],
    ["9999999999.99", "9999999999.99"],
  ])("formatAmount(%j) = %s", (input, expected) => {
    expect(formatAmount(input)).toBe(expected);
  });

  it.each([
    [-5, /positive/],
    [Number.NaN, /positive/],
    [Number.POSITIVE_INFINITY, /positive/],
    [1e21, /not a number/],
    [0.1 + 0.2, /2 decimals/],
    ["0", /greater than zero/],
    ["0.00", /greater than zero/],
    ["1,5", /not a number/],
    ["-1", /not a number/],
    ["12.345", /2 decimals/],
    ["99999999999999", /13 characters/],
    ["999999999999.99", /13 characters/],
  ])("formatAmount(%j) throws", (input, message) => {
    expect(() => formatAmount(input)).toThrow(message);
  });
});

describe("formatPercent", () => {
  it.each([
    [0.7, "0.7"],
    ["2,5", "2.5"],
    ["05.50", "5.5"],
    ["99.99", "99.99"],
    ["0.01", "0.01"],
  ])("formatPercent(%j) = %s", (input, expected) => {
    expect(formatPercent(input)).toBe(expected);
  });

  it.each(["0", "100", "99.999", "0.001", "abc", "-1"])("formatPercent(%j) throws", (input) => {
    expect(() => formatPercent(input)).toThrow(RangeError);
  });
});

describe("parseRupiah", () => {
  it.each([
    ["Rp 25.000", "25000"],
    ["Rp. 25.000", "25000"],
    ["rp25.000,50", "25000.5"],
    ["Rp 25.000,-", "25000"],
    ["Rp25.000.-", "25000"],
    ["IDR 25000", "25000"],
    ["25.000 rp", "25000"],
    ["1.250.000", "1250000"],
    ["1.250.000,00", "1250000"],
    ["15000", "15000"],
    ["12,5", "12.5"],
    ["25rb", "25000"],
    ["25 ribu", "25000"],
    ["25K", "25000"],
    ["2,5rb", "2500"],
    ["1,5jt", "1500000"],
    ["1.1 juta", "1100000"],
    ["2.5", "2.5"],
    ["1,005rb", "1005"],
  ])("parseRupiah(%j) = %s", (input, expected) => {
    expect(parseRupiah(input)).toBe(expected);
  });

  it("refuses ambiguous thousands written with a comma", () => {
    expect(() => parseRupiah("25,000")).toThrow(/ambiguous/);
    expect(() => parseRupiah("1,250,000")).toThrow(/Cannot read/);
  });

  it.each(["dua puluh", "", "Rp", "1.2.3", "25.000.50", "rb", "0"])("parseRupiah(%j) throws", (input) => {
    expect(() => parseRupiah(input)).toThrow(RangeError);
  });
});

describe("isCanonicalAmount", () => {
  it.each([
    ["25000", true],
    ["0.5", true],
    ["0.05", true],
    ["25000.5", true],
    ["25000.50", false],
    ["025000", false],
    ["0", false],
    ["1.", false],
    ["12345678901234", false],
  ])("%s -> %s", (input, expected) => {
    expect(isCanonicalAmount(input)).toBe(expected);
  });
});
