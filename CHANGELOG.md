# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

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
