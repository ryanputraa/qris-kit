import { describe, expect, it } from "vitest";
import { SAMPLE_STATIC } from "../lib/fixtures.js";
import { decode, toDynamic } from "../lib/index.js";
import { encodeField, sampleWith } from "../lib/test-helpers.js";
import { run, USAGE } from "./run.js";

function cli(args: string[], stdin = "") {
  const out: string[] = [];
  const err: string[] = [];
  const status = run(args, { out: (l) => out.push(l), err: (l) => err.push(l), readStdin: () => stdin });
  return { status, out: out.join("\n"), err: err.join("\n") };
}

describe("cli", () => {
  it("prints usage", () => {
    expect(cli(["--help"])).toEqual({ status: 0, out: USAGE, err: "" });
    expect(cli(["help"]).status).toBe(0);
    expect(cli([])).toMatchObject({ status: 2, err: USAGE });
  });

  it("prints the package version", () => {
    expect(cli(["--version"]).out).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("decodes to a readable summary or JSON", () => {
    const text = cli(["decode", SAMPLE_STATIC]);
    expect(text.status).toBe(0);
    expect(text.out).toContain("Merchant    TOKO KOPI CONTOH");
    expect(text.out).toContain("NMID        ID1029000000001");
    expect(text.out).toContain("Criteria    UMI (Usaha Mikro)");
    expect(text.out).toMatch(/CRC +[0-9A-F]{4} \(valid\)/);
    const json = cli(["decode", SAMPLE_STATIC, "--json"]);
    expect(JSON.parse(json.out)).toEqual(decode(SAMPLE_STATIC));
  });

  it("shows fees, amounts and a broken CRC in the summary", () => {
    const dynamic = toDynamic(SAMPLE_STATIC, { amount: 5000, fee: { type: "percent", value: "1.5" } });
    expect(cli(["decode", dynamic]).out).toMatch(/Amount +5000\n.*Fee +1.5%/s);
    expect(cli(["decode", toDynamic(SAMPLE_STATIC, { amount: 1, fee: { type: "prompt" } })]).out).toContain("tip");
    expect(cli(["decode", toDynamic(SAMPLE_STATIC, { amount: 1, fee: { type: "fixed", value: "500" } })]).out).toContain(
      "fixed Rp 500",
    );
    expect(cli(["decode", `${SAMPLE_STATIC.slice(0, -4)}0000`]).out).toMatch(/invalid, expected/);
    expect(cli(["decode", SAMPLE_STATIC.slice(0, -8)]).out).toMatch(/CRC +missing/);
  });

  it("explains every field", () => {
    const { out, status } = cli(["explain", SAMPLE_STATIC]);
    expect(status).toBe(0);
    expect(out).toMatch(/^00 +Payload Format Indicator +01$/m);
    expect(out).toMatch(/^ {2}51\.02 +Merchant ID +ID1029000000001$/m);
    expect(out).toMatch(/^01 .*11 {2}\(static: the payer types the amount\)$/m);
  });

  it("checks a payload and sets the exit status", () => {
    expect(cli(["check", SAMPLE_STATIC])).toEqual({ status: 0, out: "OK: no problems found", err: "" });
    const broken = cli(["check", `${SAMPLE_STATIC.slice(0, -4)}0000`]);
    expect(broken.status).toBe(1);
    expect(broken.out).toMatch(/^ERROR \[63\]: The checksum is 0000 but should be/);
    const json = cli(["check", "--json", "hello"]);
    expect(json.status).toBe(1);
    expect(JSON.parse(json.out)[0].code).toBe("malformed");
  });

  it("exits 0 when there are only warnings", () => {
    const foreign = cli(["check", sampleWith((b) => b.replace("5802ID", "5802SG"))]);
    expect(foreign).toEqual({ status: 0, out: "WARNING [58]: Country SG is not ID (Indonesia).", err: "" });
  });

  // Regression: values from the payload went to the terminal as they were, so a crafted
  // merchant name could send escape sequences or reverse the displayed text.
  it("escapes control, invisible and bidi characters from the payload", () => {
    const crafted = sampleWith((b) =>
      b.replace("5916TOKO KOPI CONTOH", encodeField("59", "TOKO\u001b[2K\u009b\u202EASLI\u200E")),
    );
    const raw = /[\u001b\u009b\u202e\u200e]/;
    for (const args of [["decode", crafted], ["explain", crafted], ["check", crafted], ["decode", "--json", crafted], ["check", "--json", crafted]]) {
      const { out } = cli(args);
      expect(out, args.join(" ")).not.toMatch(raw);
    }
    const initiation = sampleWith((b) => b.replace("010211", "01021\u202E"));
    expect(cli(["check", initiation]).out).toContain('is "1\\u{202E}"');
    expect(cli(["decode", crafted]).out).toContain("TOKO\\u{1B}[2K\\u{9B}\\u{202E}ASLI\\u{200E}");
    expect(JSON.parse(cli(["decode", "--json", crafted]).out).merchantName).toBe("TOKO\u001b[2K\u009b\u202EASLI\u200E");
    expect(cli(["decode", "\u001b[31m"]).err).not.toMatch(raw);
  });

  it("reads the payload from standard input", () => {
    expect(cli(["check", "-"], `${SAMPLE_STATIC}\n`).out).toBe("OK: no problems found");
    expect(cli(["check", "-"], "  \n")).toMatchObject({ status: 2, err: expect.stringContaining("empty") });
  });

  it("adds an amount, fee and labels", () => {
    const { out, status } = cli(["amount", SAMPLE_STATIC, "Rp", "25.000", "--fee-fixed", "1.000", "--bill", "INV-1"]);
    expect(status).toBe(0);
    expect(decode(out)).toMatchObject({
      amount: "25000",
      fee: { type: "fixed", value: "1000" },
      additional: { billNumber: "INV-1", terminalLabel: "KASIR01" },
    });
    expect(decode(cli(["amount", SAMPLE_STATIC, "10rb", "--fee-percent", "0,7"]).out).fee).toEqual({
      type: "percent",
      value: "0.7",
    });
    expect(decode(cli(["amount", SAMPLE_STATIC, "10000", "--tip", "--terminal", "K9", "--reference", "R1"]).out)).toMatchObject({
      fee: { type: "prompt" },
      additional: { referenceLabel: "R1", terminalLabel: "K9" },
    });
  });

  it("removes the amount again", () => {
    const dynamic = toDynamic(SAMPLE_STATIC, { amount: 1 });
    expect(cli(["static", dynamic]).out).toBe(SAMPLE_STATIC);
  });

  it("explains usage and input errors with exit status 2", () => {
    expect(cli(["amount", SAMPLE_STATIC])).toMatchObject({ status: 2, err: expect.stringContaining("missing <amount>") });
    expect(cli(["amount", SAMPLE_STATIC, "1", "--tip", "--fee-percent", "1"]).err).toContain("only one of");
    expect(cli(["amount", SAMPLE_STATIC, "25,000"]).err).toContain("ambiguous");
    expect(cli(["amount", "000201", "1"]).err).toMatch(/^qris-kit: The QRIS is not valid/);
    expect(cli(["decode"]).err).toContain("missing <payload>");
    expect(cli(["frobnicate", "x"]).err).toContain('unknown command "frobnicate"');
    expect(cli(["decode", "x", "--nope"])).toMatchObject({ status: 2, err: expect.stringContaining("--help") });
    expect(cli(["decode", "hello"]).err).toContain("invalid tag id");
  });
});
