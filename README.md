# QRIS Kit

[![ci](https://github.com/ryanputraa/qris-kit/actions/workflows/ci.yml/badge.svg)](https://github.com/ryanputraa/qris-kit/actions/workflows/ci.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Turn a shop's static QRIS sticker into QR codes that already carry the price.**
Check that a QRIS is genuine and intact, see every field explained, add an amount,
and print a sheet of price tags with one QR per product. As a web app for shop
owners, a command-line tool, and a typed TypeScript library with zero dependencies.
Everything runs locally; no payment data leaves the device.

**Live app: <https://ryanputraa.github.io/qris-kit/>** (goes live once GitHub Pages is
enabled for the repository)

![QRIS Kit on a phone: check result, QR with an amount, dark mode](docs/phone-screens.png)

> **Bahasa Indonesia.** QRIS Kit membantu pemilik toko: foto atau unggah QRIS statis
> toko Anda, cek nama merchant, NMID dan checksum-nya, lalu buat QR yang sudah berisi
> nominal sehingga pembeli tidak perlu mengetik jumlah. Bisa juga mencetak lembar label
> harga (satu QR per produk) di kertas A4. Semua diproses di browser Anda; tidak ada
> data yang dikirim ke server. Penerima dana tidak berubah: hanya nominal yang
> ditambahkan.

## What is QRIS?

QRIS (Quick Response Code Indonesian Standard) is Indonesia's national QR payment
standard: one code at a shop can be paid from any bank or e-wallet app. It is built on
the EMVCo merchant-presented QR format, so a QRIS is a text string of tag-length-value
fields ending in a CRC checksum.

Most small shops have a *static* QRIS, where every customer types the amount by hand.
That is slow and error-prone. A *dynamic* QRIS carries the amount, so the customer
only confirms. QRIS Kit produces the second from the first.

## Features

| | |
| --- | --- |
| **Check** | Structure, mandatory tags and their formats, tag order, duplicates, nested templates, tip and fee consistency, field length limits, and the CRC-16 checksum, so a mistyped or tampered code is caught before it is printed. Crafted codes are flagged too: hidden or bidi characters, a second NMID, a different alternate-language name, and any tip or fee charged on top of the amount. |
| **Explain** | Every field and sub-field with its EMVCo name, and plain meanings for codes (`01=11` is static, `53=360` is rupiah, `UMI` is Usaha Mikro). |
| **Decode** | Merchant name, city, postal code, NMID, business size, every payment provider account, additional data (bill number, terminal) and the alternate-language template. |
| **Add an amount** | Static (`01=11`) to dynamic (`01=12`) with tag `54`, an optional tip prompt, fixed or percentage fee (tags `55` to `57`) and bill number, then a fresh CRC. Merchant account data is copied unchanged and the field order is kept. |
| **Price tags** | Type products or paste them from a spreadsheet, print an A4 sheet with 2, 3 or 4 QR tags per row. |
| **Read images** | Take a photo, upload a screenshot, drag one in or paste it; decoded in the browser with jsQR. |

### Web app

Made for shop owners on phones, in Indonesian:

- photo capture on phones, upload, drag and drop, or paste a screenshot or the text
- a clear verdict (valid, valid with notes, broken) with each problem explained in
  Indonesian, the English detail underneath, and a field-by-field table
- quick amount buttons and amounts typed the way people write them (`25rb`,
  `Rp 25.000,-`)
- a labelled PNG to download or share to WhatsApp through the phone's share sheet,
  a copyable payload, and printing
- a price-tag sheet that is saved on the device
- light and dark themes; QR codes are always black on white so they scan
- no backend, no analytics, no cookies: the page works from any static host

![Price-tag sheet](docs/price-sheet.png)

## Library

```bash
npm install qris-kit
```

> Not on npm yet. Until it is, build the package from a clone with `npm install && npm pack`
> and install the tarball: `npm install ./qris-kit-0.1.0.tgz`.

ESM, Node 18.11 or newer and every modern browser, TypeScript declarations included,
no runtime dependencies. The examples use the made-up sample code from this repository
(`TOKO KOPI CONTOH`, which cannot receive money):

```ts
import { decode, isValid, parseRupiah, toDynamic, toStatic, validate } from "qris-kit";

validate(staticQris);
// []  (an empty list means the code is sound)

const info = decode(staticQris);
info.merchantName;  // "TOKO KOPI CONTOH"
info.nmid;          // "ID1029000000001"
info.criteriaLabel; // "Usaha Mikro"
info.crc.valid;     // true

const payload = toDynamic(staticQris, {
  amount: parseRupiah("Rp 25.000"), // "25000"
  fee: { type: "fixed", value: "1000" },
  billNumber: "INV-0042",
});
decode(payload).amount; // "25000"
decode(payload).fee;    // { type: "fixed", value: "1000" }
isValid(payload);       // true

toStatic(toDynamic(staticQris, { amount: 5000 })) === staticQris; // true

validate(staticQris.replace("TOKO KOPI CONTOH", "TOKO KOPI CONTOX"));
// [{ level: "error", code: "crc", tag: "63",
//    message: "The checksum is 2D88 but should be 0352: the code was changed or mistyped." }]
```

`parseRupiah` reads amounts the way people write them in Indonesia, and refuses the one
form that is genuinely ambiguous:

```ts
parseRupiah("Rp 25.000,-"); // "25000"
parseRupiah("25rb");        // "25000"
parseRupiah("1,5jt");       // "1500000"
parseRupiah("25.000,50");   // "25000.5"
parseRupiah("25,000");      // RangeError: "25,000" is ambiguous: write 25.000 for twenty-five thousand ...
```

### API

| Function | What it does |
| --- | --- |
| `validate(payload)` | List of `Issue`s (`level`, `code`, `message`, `tag`). Never throws. |
| `isValid(payload)` | `true` when `validate` finds no errors (warnings allowed). |
| `decode(payload)` | `QrisInfo` with named fields and the CRC check. Throws `TlvError` on malformed input. |
| `explain(payload)` | Every field and sub-field with its EMVCo name, path (`"51.02"`) and meaning. |
| `toDynamic(payload, options)` | Add an amount, tip or fee, and tag 62 labels. Throws `QrisError` (with `.issues`) when the source has errors and `RangeError` for bad amounts. |
| `toStatic(payload)` | Remove amount and fee, set tag 01 back to `11`. |
| `parseRupiah(text)`, `formatAmount(value)`, `formatPercent(value)` | Read and normalise amounts. |
| `crc16(text)` | CRC-16/CCITT-FALSE as 4 upper-case hex digits. |
| `parseTlv`, `encodeTlv`, `encodeField`, `withCrc`, `cleanPayload` | Low-level TLV tools. |

All exports carry TSDoc comments, so editors show the details.

## Command line

```bash
npx qris-kit --help    # once published; from a clone: npm run build:lib && node dist/cli/index.js --help
```

The examples use the sample code in `$QRIS`:

```bash
QRIS='00020101021126730020ID.CO.CONTOHBANK.WWW0119936009990000000001702150000000000000170303UMI51440014ID.CO.QRIS.WWW0215ID10290000000010303UMI5204581453033605802ID5916TOKO KOPI CONTOH6013JAKARTA PUSAT61051011062110707KASIR0163042D88'
```

```console
$ qris-kit check "$QRIS"
OK: no problems found

$ qris-kit decode "$QRIS"
Merchant    TOKO KOPI CONTOH
City        JAKARTA PUSAT 10110
NMID        ID1029000000001
Criteria    UMI (Usaha Mikro)
Type        static (payer types the amount)
Currency    360 (IDR)
Country     ID
Category    5814
Accounts    26 ID.CO.CONTOHBANK.WWW, 51 ID.CO.QRIS.WWW
Additional  terminalLabel=KASIR01
CRC         2D88 (valid)

$ qris-kit amount "$QRIS" "Rp 25.000" --bill INV-0042
00020101021226730020ID.CO.CONTOHBANK.WWW0119936009990000000001702150000000000000170303UMI51440014ID.CO.QRIS.WWW0215ID10290000000010303UMI5204581453033605405250005802ID5916TOKO KOPI CONTOH6013JAKARTA PUSAT61051011062230108INV-00420707KASIR016304E4CF

$ qris-kit check "${QRIS%????}0000"
ERROR [63]: The checksum is 0000 but should be 2D88: the code was changed or mistyped.
$ echo $?
1
```

`qris-kit explain` lists every field:

```console
$ qris-kit explain "$QRIS"
00       Payload Format Indicator                 01
01       Point of Initiation Method               11  (static: the payer types the amount)
26       Merchant Account Information
  26.00  Globally Unique Identifier               ID.CO.CONTOHBANK.WWW
  26.01  Merchant PAN                             9360099900000000017
  26.02  Merchant ID                              000000000000017
  26.03  Merchant Criteria                        UMI  (Usaha Mikro)
51       Merchant Account Information
  51.00  Globally Unique Identifier               ID.CO.QRIS.WWW  (national QRIS template; sub-tag 02 is the NMID)
  51.02  Merchant ID                              ID1029000000001
  51.03  Merchant Criteria                        UMI  (Usaha Mikro)
52       Merchant Category Code                   5814
53       Transaction Currency                     360  (IDR, Indonesian rupiah)
58       Country Code                             ID  (Indonesia)
59       Merchant Name                            TOKO KOPI CONTOH
60       Merchant City                            JAKARTA PUSAT
61       Postal Code                              10110
62       Additional Data Field Template
  62.07  Terminal Label                           KASIR01
63       CRC                                      2D88
```

Other options: `decode --json`, `check --json`, `amount ... --fee-fixed 1.000`,
`--fee-percent 0,7`, `--tip`, `--reference`, `--terminal`, and `static` to remove the
amount again. Use `-` as the payload to read standard input. Exit status is 0 on
success, 1 when `check` finds an error, 2 for bad input, so `check` can guard a print
job or a CI step. To see the result as a QR in a terminal, pipe it to a QR encoder,
for example `qris-kit amount "$QRIS" 25rb | qrencode -t ansiutf8`.

## How it works

**TLV.** Each field is a 2-digit tag, a 2-digit length and the value: `5916TOKO KOPI
CONTOH` is tag 59 (merchant name), 16 characters. Tags 26 to 51 are templates whose
value is itself TLV; the one with `ID.CO.QRIS.WWW` in sub-tag 00 carries the NMID in
sub-tag 02. Lengths count characters, not bytes, so a name like `KOPI SÉDAP` has
length 10. EMVCo allows only plain ASCII outside tag 64, and payment apps may count
other characters differently, so `validate` warns about them (code `characters`).

**Checksum.** Tag 63 is always last and holds a CRC-16/CCITT-FALSE (polynomial
`0x1021`, initial value `0xFFFF`) over the UTF-8 bytes of everything before it,
*including* the `6304` header, written as four upper-case hex digits. Any single
changed character in an ASCII payload is always caught (a CRC-16 detects every error
burst of 16 bits or fewer); the property tests check this on randomly generated codes.

**Adding an amount.** `toDynamic` sets tag 01 to `12`, removes any existing tags 54 to
57, inserts tag 54 with the amount (digits, `.` for decimals, at most 2 decimals and 13
characters), optionally tag 55 with 56 or 57 for a fee, and recomputes the CRC. Fields
already present keep their place, new ones go in ascending tag order, and the merchant
account templates are copied byte for byte, so the money still goes to the same
account.

## Disclaimer

- QRIS Kit is an independent open-source tool. It is **not affiliated with, endorsed
  by or certified by Bank Indonesia, ASPI** or any payment provider. "QRIS" is used
  only to describe the format.
- Adding an amount **does not change who gets paid**: the merchant account data is
  copied unchanged. It also cannot make a payment succeed. Acceptance of a dynamic code
  made from a static one is up to each payer app and your provider.
- **Verify with your bank or payment provider**, test with a small amount first, and
  treat a payment as received only when your own bank or app notifies you.
- Only use it on codes that belong to you. The sample code in this repository is made
  up and cannot receive money.

## FAQ and limitations

**Is my QRIS sent anywhere?** No. The web app is a static page; decoding, checking,
QR generation and image reading all run in your browser. The last code and your product
list are kept in the browser's local storage on your device only.

**Will every payment app accept the generated code?** Not guaranteed. The code follows
the EMVCo format that QRIS uses, but acceptance of a dynamic code made from a static one
is up to each payer app and payment provider. Test once with the apps your customers
use.

**What does it flag in a crafted code?** Invisible, control and bidi characters
(errors: the text would display differently from what it holds), other non-ASCII
characters such as look-alike letters (warnings), a second national QRIS template with
another NMID (error), a merchant name in tag 64 that differs from tag 59, and any tip
or fee on top of the amount (warnings). The CLI and the web app show hidden characters
as `\u{202E}` and `[U+202E]`. See [SECURITY.md](SECURITY.md).

**Can it check that a QRIS really belongs to a shop?** No. It checks that the code is
well formed and unaltered since it was generated, and shows the merchant name and
NMID so you can compare them with your own records. A fraudster can generate a
perfectly valid code for their own account; only the name and NMID reveal that.

**Does it support decimal amounts?** Yes, up to 2 decimals as EMVCo allows, but rupiah
prices are normally whole numbers and some apps may not show decimals.

**What is not covered?** Payment-network specific sub-fields are shown but not
interpreted, merchant category codes are not translated to names, and QR codes are
read from still images, not from a live camera stream.

## Development

```bash
npm install
npm run dev          # web app at http://localhost:5173
npm test             # 200+ tests: library, CLI, properties, Vue components
npm run coverage     # coverage of the library and CLI (about 99% of statements)
npm run typecheck    # strict TypeScript across library, CLI, app and tests
npm run build        # library to dist/lib and dist/cli, web app to dist/web
npm run build:pages  # web app with the /qris-kit/ base path for GitHub Pages
```

Built pages carry a Content Security Policy meta tag (see `src/app/csp.ts`); the dev
server runs without it. Keep templates free of inline event handlers and `style`
attributes, which the policy blocks.

The web app deploys from `main` through `.github/workflows/pages.yml`. To turn it on,
set **Settings → Pages → Source** to **GitHub Actions** in the repository.

## License

[MIT](LICENSE) © Ryan Budianto
