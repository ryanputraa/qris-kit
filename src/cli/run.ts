import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  decode,
  explain,
  formatPercent,
  parseRupiah,
  toDynamic,
  toStatic,
  validate,
  type ExplainedField,
  type Fee,
  type QrisInfo,
} from "../lib/index.js";

/** Where the CLI reads and writes; swapped out in tests. */
export interface Io {
  out(line: string): void;
  err(line: string): void;
  readStdin(): string;
}

export const USAGE = `qris-kit: read, check and convert QRIS payment codes

Usage:
  qris-kit decode  <payload> [--json]      show what a QRIS contains
  qris-kit explain <payload>               list every field with its EMVCo name
  qris-kit check   <payload> [--json]      list problems; exit status 1 if any error
  qris-kit amount  <payload> <amount> [options]
                                           print the payload with a fixed amount
      --fee-fixed <rupiah>                 add a fixed convenience fee (tag 56)
      --fee-percent <percent>              add a percentage fee (tag 57)
      --tip                                let the payer's app ask for a tip
      --bill <text>                        bill number (tag 62.01), max 25 characters
      --reference <text>                   reference label (tag 62.05)
      --terminal <text>                    terminal label (tag 62.07)
  qris-kit static  <payload>               remove the amount and fee again

<payload> is the QRIS text, or "-" to read it from standard input.
Amounts can be written as 25000, "Rp 25.000", 25.000,50 or 25rb.

Exit status: 0 success, 1 check found errors, 2 bad input or usage.`;

const OPTIONS = {
  json: { type: "boolean" },
  tip: { type: "boolean" },
  "fee-fixed": { type: "string" },
  "fee-percent": { type: "string" },
  bill: { type: "string" },
  reference: { type: "string" },
  terminal: { type: "string" },
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "v" },
} as const;

class UsageError extends Error {}

/**
 * Write control, invisible and bidi characters from a payload as `\u{...}`, so a
 * crafted code cannot send escape sequences to the terminal or make text display
 * differently from what it holds.
 */
function show(text: string): string {
  return text.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, (c) => `\\u{${(c.codePointAt(0) ?? 0).toString(16).toUpperCase()}}`);
}

/**
 * JSON with the same characters escaped. JSON.stringify already escapes C0 controls and
 * lone surrogates; this adds DEL, C1 controls, format characters and U+2028/U+2029.
 */
function json(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(/[\u007F-\u009F\p{Cf}\u2028\u2029]/gu, (c) =>
    Array.from({ length: c.length }, (_, i) => `\\u${c.charCodeAt(i).toString(16).padStart(4, "0")}`).join(""),
  );
}

function version(): string {
  const pkg: unknown = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  return typeof pkg === "object" && pkg !== null && "version" in pkg ? String(pkg.version) : "unknown";
}

function payloadFrom(arg: string | undefined, io: Io): string {
  if (arg === undefined) throw new UsageError("missing <payload> (use - to read standard input)");
  const text = arg === "-" ? io.readStdin() : arg;
  if (!text.trim()) throw new UsageError("the payload is empty");
  return text;
}

function rows(pairs: ReadonlyArray<readonly [string, string | undefined]>): string[] {
  const shown = pairs.filter((p): p is readonly [string, string] => p[1] !== undefined && p[1] !== "");
  const width = Math.max(...shown.map(([k]) => k.length));
  return shown.map(([k, v]) => `${k.padEnd(width)}  ${show(v)}`);
}

function describeFee(fee: Fee | undefined): string | undefined {
  if (!fee) return undefined;
  if (fee.type === "prompt") return "payer is asked for a tip";
  return fee.type === "fixed" ? `fixed Rp ${fee.value}` : `${fee.value}%`;
}

function summary(info: QrisInfo): string[] {
  const kind = {
    static: "static (payer types the amount)",
    dynamic: "dynamic (amount is fixed)",
    unknown: "unknown",
  }[info.initiation];
  return rows([
    ["Merchant", info.merchantName],
    ["City", [info.merchantCity, info.postalCode].filter(Boolean).join(" ")],
    ["NMID", info.nmid],
    ["Criteria", info.criteria && `${info.criteria}${info.criteriaLabel ? ` (${info.criteriaLabel})` : ""}`],
    ["Type", kind],
    ["Amount", info.amount],
    ["Fee", describeFee(info.fee)],
    ["Currency", info.currency && `${info.currency}${info.currency === "360" ? " (IDR)" : ""}`],
    ["Country", info.countryCode],
    ["Category", info.categoryCode],
    ["Accounts", info.accounts.map((a) => `${a.tag} ${a.globalId ?? "?"}`).join(", ")],
    ["Additional", Object.entries(info.additional).map(([k, v]) => `${k}=${v}`).join(", ")],
    ["CRC", info.crc.value ? `${info.crc.value} (${info.crc.valid ? "valid" : `invalid, expected ${info.crc.expected}`})` : "missing"],
  ]);
}

function explainLines(fields: readonly ExplainedField[], depth = 0): string[] {
  return fields.flatMap((f) => {
    const label = `${"  ".repeat(depth)}${f.path}`.padEnd(8);
    const head = `${label} ${f.name.padEnd(40)}`;
    const line = f.children ? head.trimEnd() : `${head} ${show(f.value)}${f.meaning ? `  (${f.meaning})` : ""}`;
    return [line, ...(f.children ? explainLines(f.children, depth + 1) : [])];
  });
}

/**
 * Run the command line with the given arguments.
 *
 * @returns the process exit status
 */
export function run(argv: readonly string[], io: Io): number {
  try {
    const { values, positionals } = parseArgs({ args: [...argv], options: OPTIONS, allowPositionals: true });
    const [command, payloadArg, ...rest] = positionals;
    if (values.version) {
      io.out(version());
      return 0;
    }
    if (values.help || command === "help") {
      io.out(USAGE);
      return 0;
    }
    switch (command) {
      case undefined:
        io.err(USAGE);
        return 2;
      case "decode": {
        const info = decode(payloadFrom(payloadArg, io));
        io.out(values.json ? json(info) : summary(info).join("\n"));
        return 0;
      }
      case "explain": {
        io.out(explainLines(explain(payloadFrom(payloadArg, io))).join("\n"));
        return 0;
      }
      case "check": {
        const issues = validate(payloadFrom(payloadArg, io));
        if (values.json) {
          io.out(json(issues));
        } else if (!issues.length) {
          io.out("OK: no problems found");
        } else {
          for (const i of issues) io.out(`${i.level.toUpperCase()}${i.tag ? ` [${i.tag}]` : ""}: ${show(i.message)}`);
        }
        return issues.some((i) => i.level === "error") ? 1 : 0;
      }
      case "amount": {
        const payload = payloadFrom(payloadArg, io);
        const amountText = rest.join(" ");
        if (!amountText) throw new UsageError("missing <amount>");
        const fees = [values["fee-fixed"] !== undefined, values["fee-percent"] !== undefined, values.tip === true];
        if (fees.filter(Boolean).length > 1) {
          throw new UsageError("use only one of --fee-fixed, --fee-percent and --tip");
        }
        let fee: Fee | undefined;
        if (values["fee-fixed"] !== undefined) fee = { type: "fixed", value: parseRupiah(values["fee-fixed"]) };
        if (values["fee-percent"] !== undefined) fee = { type: "percent", value: formatPercent(values["fee-percent"]) };
        if (values.tip) fee = { type: "prompt" };
        io.out(
          toDynamic(payload, {
            amount: parseRupiah(amountText),
            fee,
            billNumber: values.bill,
            referenceLabel: values.reference,
            terminalLabel: values.terminal,
          }),
        );
        return 0;
      }
      case "static": {
        io.out(toStatic(payloadFrom(payloadArg, io)));
        return 0;
      }
      default:
        throw new UsageError(`unknown command "${command}"`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    io.err(`qris-kit: ${show(message)}`);
    if (err instanceof UsageError || (err instanceof Error && "code" in err && String(err.code).startsWith("ERR_PARSE_ARGS"))) {
      io.err('Run "qris-kit --help" for usage.');
    }
    return 2;
  }
}
