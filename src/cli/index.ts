#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { decode, parseRupiah, toDynamic, toStatic, validate } from "../lib/index.js";
import type { Fee } from "../lib/index.js";

const USAGE = `qris-kit: read, check and convert QRIS payloads

Usage:
  qris-kit decode   <payload|->                 show what a QRIS contains
  qris-kit check    <payload|->                 list problems (exit 1 if any error)
  qris-kit amount   <payload|-> <amount> [--fee-fixed N | --fee-percent P] [--bill NO]
  qris-kit static   <payload|->                 remove amount and fee

Use "-" to read the payload from standard input.`;

function readPayload(arg: string | undefined): string {
  if (!arg) throw new Error("missing payload");
  return arg === "-" ? readFileSync(0, "utf8") : arg;
}

function option(args: string[], name: string): string | undefined {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
}

function main(argv: string[]): number {
  const [command, payloadArg, ...rest] = argv;
  if (!command || command === "-h" || command === "--help") {
    console.log(USAGE);
    return command ? 0 : 1;
  }
  const payload = readPayload(payloadArg);
  switch (command) {
    case "decode": {
      console.log(JSON.stringify(decode(payload), null, 2));
      return 0;
    }
    case "check": {
      const issues = validate(payload);
      if (!issues.length) console.log("OK: no problems found");
      for (const issue of issues) console.log(`${issue.level.toUpperCase()}: ${issue.message}`);
      return issues.some((i) => i.level === "error") ? 1 : 0;
    }
    case "amount": {
      const amount = rest[0];
      if (!amount) throw new Error("missing amount");
      const fixed = option(rest, "--fee-fixed");
      const percent = option(rest, "--fee-percent");
      const fee: Fee | undefined = fixed
        ? { type: "fixed", value: parseRupiah(fixed) }
        : percent
          ? { type: "percent", value: percent }
          : undefined;
      console.log(toDynamic(payload, { amount: parseRupiah(amount), fee, billNumber: option(rest, "--bill") }));
      return 0;
    }
    case "static": {
      console.log(toStatic(payload));
      return 0;
    }
    default:
      console.error(`unknown command "${command}"\n\n${USAGE}`);
      return 2;
  }
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  console.error(`error: ${(err as Error).message}`);
  process.exitCode = 2;
}
