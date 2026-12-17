# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Security

- `validate` reports invisible, control and format characters (bidi overrides such as
  U+202E, zero-width characters, terminal escapes) in any field or sub-field as an
  error with the new code `characters`, so `toDynamic` refuses such a code. Other
  non-ASCII characters outside tag 64 (look-alike letters, odd spaces) are a
  `characters` warning, because payment apps may read them and the field lengths
  differently. Codes with accented merchant names now get this warning.
- `validate` warns with the new code `cleaned` when line breaks or zero-width
  characters were removed from inside the payload rather than from its ends: the
  cleaned text can parse differently from what a payment app scans.
- A second national QRIS template (`ID.CO.QRIS.WWW`) is an error with the new code
  `multiple-qris`: `decode` showed one NMID while a payment app may use the other.
- A merchant name in tag 64.01 that differs from tag 59 is a warning with the new code
  `alternate-name`, since some apps show it instead.
- A tip prompt or convenience fee (tags 55 to 57) is now a warning with code `fee`
  stating what the payer is charged on top of the amount. Inconsistent fee tags remain
  `fee` errors.
- `toDynamic` refuses tag 62 labels that hold control or invisible characters.
- CLI: values from the payload are printed with control, invisible and bidi characters
  written as `\u{...}`; `--json` output also escapes them (the parsed JSON is unchanged).
- Web app: the check result shows such characters as `[U+202E]`, shows the tip or fee
  next to the amount, shows an amount that is not plain digits as written (not
  `"100.000"` as Rp 100), and shows the alternate-language merchant name.
- Web app: the built page has a Content Security Policy (own-origin scripts, styles and
  images only, no network requests); the print buttons no longer use inline handlers.
- Web app: a very long pasted price-list line no longer freezes the page.
- Pages workflow: the build job no longer holds `pages: write` or `id-token: write`;
  both workflows check out without persisting the token and install with
  `npm ci --ignore-scripts`.

### Fixed

- `decode`, `explain` and `fieldName` no longer return built-in object properties for
  values such as `toString` or `constructor` (a business size of `toString` used to
  give a function as `criteriaLabel`).
- Web app: a fee field holding only spaces no longer breaks the QR with an amount,
  and a percentage fee is labelled as it is written into the code (`0,7%`, not `0,70%`).
- Web app: downloaded images of merchants with accented names are named
  `qris-kopi-sedap-25000.png` instead of `qris-kopi-se-dap-25000.png`.

## [0.1.0] - 2026-12-16

First public release.

### Library

- `validate` checks structure, mandatory tags and their formats, tag order, duplicates,
  nested templates (26-51, 62, 64, 80-99), tip and fee consistency (55-57), EMVCo
  length limits for name, city and postal code, and the CRC-16/CCITT-FALSE checksum.
  Issues carry a machine-readable `code` and the `tag` they concern.
- `decode` reads merchant details, NMID, business size, every merchant account,
  additional data and the alternate-language template.
- `explain` names every field and sub-field per EMVCo.
- `toDynamic` adds an amount, tip or fee and tag 62 labels while keeping the source
  field order; `toStatic` reverses it. Both throw `QrisError` with the full list of
  problems when the source is broken.
- `parseRupiah` reads `Rp 25.000,-`, `25.000,50`, `25rb` and `1,5jt`, and refuses the
  ambiguous `25,000`.
- ESM with type declarations, no runtime dependencies.

### Command line

- `qris-kit decode`, `explain`, `check`, `amount` and `static`, with `--json`, fee and
  label options, standard input, and exit codes suitable for scripts.

### Web app

- Indonesian interface for phones with light and dark themes; check a QRIS from a photo,
  an uploaded or pasted image, or text; make a QR with an amount to download, share or
  print; print A4 price-tag sheets. Runs entirely in the browser.
- Deployed to GitHub Pages by a workflow using only `GITHUB_TOKEN`.

[0.1.0]: https://github.com/ryanputraa/qris-kit/releases/tag/v0.1.0
