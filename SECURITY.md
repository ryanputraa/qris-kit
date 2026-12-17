# Security

## Reporting a problem

Please do not open a public issue. Report it privately through
**Security → Report a vulnerability** on the GitHub repository (a private security
advisory). Include a payload or steps that show the problem.

## What QRIS Kit checks, and what it cannot

QRIS Kit checks that a code is well formed and unchanged since it was made: structure,
mandatory fields, templates, tip and fee fields, and the CRC checksum. It also flags
codes crafted to show one thing and do another: invisible, control and bidi characters,
look-alike (non-ASCII) letters, a second NMID, a different merchant name in tag 64,
characters hidden inside a pasted code, and any tip or fee on top of the amount.

It cannot tell you who will receive the money.

- **A valid QRIS is not proof the merchant is who they say.** Anyone can make a
  perfectly valid code for their own account.
- **Always check the name your payment app shows** before you pay, and as a merchant,
  treat a payment as received only when your own bank or app notifies you.
- Payment apps may read unusual codes differently from QRIS Kit. Do not use a code that
  QRIS Kit marks as broken, and look closely at every warning.

Everything runs locally: the library and CLI make no network calls, and the web app is
a static page that sends no data anywhere.

## Review of 2026-12-17

The library, CLI, web app and workflows were reviewed. Fixed:

- Invisible, control and bidi characters (for example U+202E) were accepted in the
  merchant name and other fields; they are now an error, and other non-ASCII
  characters a warning.
- Line breaks or zero-width characters inside a payload were removed silently, so the
  checker could read a different code from the one a payment app scans; now a warning.
- A second national QRIS template (another NMID) is now an error; a different
  alternate-language name, and any tip or fee, are now warnings.
- The CLI printed terminal escape sequences and bidi characters from payloads as they
  were; they are now escaped.
- The web app showed hidden characters as they were, did not show a fee, and showed
  an amount like `100.000` as Rp 100. All three are fixed.
- The built web app now has a Content Security Policy; inline event handlers are gone.
- A very long pasted price-list line could freeze the page (slow regular expression).
- The Pages build job no longer holds deploy permissions; workflows no longer persist
  the token and install without running package scripts.

See [CHANGELOG.md](CHANGELOG.md) for details.
