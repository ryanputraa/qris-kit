# QRIS Kit

Read, check and convert QRIS payment codes, in the browser, from the command line or
as a TypeScript library.

Most small shops in Indonesia have one static QRIS sticker, so every customer has to
type the amount by hand. QRIS Kit takes that same static code and produces a QR that
already carries the amount, a printable sheet of price tags with one QR per product,
and a clear report of what is inside any QRIS (merchant, NMID, issuer, CRC).

> **Bahasa Indonesia:** Unggah atau tempel QRIS statis toko Anda, isi nominal, lalu
> unduh QR yang sudah berisi nominal atau cetak lembar label harga. Semua diproses di
> browser; tidak ada data yang dikirim ke server.

## What it does

| | |
| --- | --- |
| **Decode** | Merchant name, city, postal code, NMID, business size (UMI/UKE/UME/UBE), every issuer account, bill and terminal labels. |
| **Validate** | Checks TLV structure, mandatory tags, tag order, duplicates, currency and country, and the CRC-16 checksum, so a mistyped or tampered code is caught before it is printed. |
| **Add an amount** | Converts a static code (`01=11`) into one with a fixed amount (`01=12`, tag `54`), optional fixed or percentage fee (tags `55` to `57`) and bill number (`62.01`), then recomputes the CRC. Merchant account data is never changed. |
| **Price-tag sheet** | Enter products and prices (or paste a list), print an A4 sheet of QR tags. The list is saved in the browser. |
| **Read QR images** | Upload a photo or screenshot of a QRIS; it is decoded locally with `jsQR`. |

## Web app

```bash
npm install
npm run dev          # http://localhost:5173
npm run build:web    # static site in dist/web, host anywhere (GitHub Pages, Netlify, S3)
```

The build is a plain static site with no backend, so it costs nothing to host and no
payment data leaves the customer's device.

## Command line

```bash
npm run build:lib && npm link          # puts qris-kit on your PATH
qris-kit check  "$QRIS"                         # OK, or a list of problems
qris-kit decode "$QRIS"                         # JSON with every field
qris-kit amount "$QRIS" "Rp 25.000"             # prints the new payload
qris-kit amount "$QRIS" 150000 --fee-percent 0.7 --bill INV-0042
qris-kit static "$DYNAMIC_QRIS"                 # strip amount and fee again
echo "$QRIS" | qris-kit check -                 # read from stdin
```

`check` exits with status 1 when it finds an error, so it can guard a print job or CI step.

## Library

```ts
import { decode, parseRupiah, toDynamic, validate } from "qris-kit";

const problems = validate(staticQris);            // [] when the code is sound
const info = decode(staticQris);                  // { merchantName, nmid, crc: { valid }, ... }
const payload = toDynamic(staticQris, {
  amount: parseRupiah("Rp 25.000"),               // "25000"
  fee: { type: "fixed", value: "1000" },
  billNumber: "INV-0042",
});
```

`parseRupiah` understands how people type amounts in Indonesia: `Rp 25.000`,
`25.000,50`, `1.250.000`.

## How the format works

A QRIS is an EMVCo merchant-presented QR: a string of TLV fields, each a 2-digit tag,
a 2-digit length and the value. Tags `26` to `51` are nested templates for issuer
accounts (`51` with `ID.CO.QRIS.WWW` holds the national merchant ID, the NMID), and tag
`63` is a CRC-16/CCITT-FALSE checksum over everything before it, including `6304`.
Lengths count characters, not bytes, while the CRC is computed over UTF-8 bytes; both
are handled, so merchant names with accented letters round-trip correctly.

Adding an amount means setting the point-of-initiation tag to `12`, inserting tag `54`
after the currency, and recomputing the CRC. The library keeps tags in ascending order
with `00` first and `63` last, as EMVCo examples do.

## Caveats

* QRIS Kit is an independent tool and is not affiliated with Bank Indonesia or ASPI.
* Payer apps generally accept a code with an amount added this way, but acceptance is
  up to each app. Always confirm payment from your own payment notification.
* Only use it on codes that belong to you. The sample code in the app is made up and
  cannot receive money.

## Development

```bash
npm test          # library, CLI-facing functions and Vue components (happy-dom)
npm run build     # library + typed web build
```

## License

MIT
