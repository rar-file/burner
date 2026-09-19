<p align="center">
  <img src="assets/banner.svg" alt="Burner — every site gets a different you" width="100%">
</p>

<p align="center">
  <a href="https://burner-ext.vercel.app"><b>Live demo</b></a> ·
  <a href="#install">Install</a> ·
  <a href="#email-modes">Email modes</a> ·
  <a href="#how-it-works">How it works</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="MIT">
  <img src="https://img.shields.io/badge/manifest-v3-blue" alt="MV3">
  <img src="https://img.shields.io/badge/tracking-none-orange" alt="no tracking">
</p>

Burner notices when a page is asking you to make an account and offers a complete fake one — name, email, phone, birthday, street address, employer — in a card that slides in from the corner. Take it, shuffle it, or edit any field by hand. The **same site always gets the same identity**, so you can log back in later. Powered by [phoney](https://github.com/rar-file/phoney)'s locale data. 100% local: no account, no server, no telemetry.

<p align="center">
  <img src="assets/offer-card.png" alt="Burner offering an identity on a signup page" width="760">
</p>

<p align="center">
  <img src="assets/popup.png" alt="The identity panel" width="270">
  &nbsp;
  <img src="assets/popup-settings.png" alt="Settings" width="270">
</p>

## Why

Every site wants your name, email, phone and birthday. None of them need it.

- **Consistent per site** — personas are derived deterministically from one master seed + the domain. Revisit netflix.com next year, Burner shows the same Daryl Abbott with the same password.
- **Yours to edit** — every field is editable, and the edit sticks to that site. Or write a whole identity by hand, save it as a profile, and pin it wherever you want it used.
- **Traceable emails** — in tagged mode your email becomes `you+netflix.k3f@gmail.com`. Mail still arrives, and when spam shows up on that address you know exactly who leaked it. The Sites tab keeps the receipt.
- **Nothing stored anywhere** — identities are math, not data. Back up the 32-char seed and you can recreate every persona on a new machine. Only your own edits and saved profiles take up space.

## Install

1. `chrome://extensions` → enable Developer mode → **Load unpacked** → pick the `extension/` folder.
2. Pin the icon. Open any signup page — the offer card appears on its own; hit **Autofill**.

Clicking the toolbar icon, right-click → "Fill with Burner", and `Alt+Shift+B` also work.

Burner asks for access to all sites, because the offer card has to be able to
recognise a signup form wherever you meet one. Nothing leaves the machine and no
page is touched until you say so; if you'd rather it stayed quiet, turn
**Settings → Offer on signup pages** off and it goes back to only ever acting on
a click.

## Email modes

| Mode | Example | Receives mail | Leak-traceable |
|---|---|---|---|
| Fully fake (default) | `daryl.abbott65@yahoo.com` | no | no |
| My email + tag | `you+netflix.k3f@gmail.com` | yes | yes |
| Catch-all domain | `netflix.k3f@mydomain.com` | yes | yes, and your real address stays private |

## What gets filled

First/last/full name, email + confirm, username, password + confirm, phone
(locale-formatted, validator-safe), date of birth (inputs, dropdowns, or
`type=date`), gender (selects and radios), street address + apartment line,
city, state/region, postcode, country (matching by name or ISO code), company
and job title. Checkboxes are never touched — agreeing to terms is your job.

<p align="center">
  <img src="assets/filled-form.png" alt="A signup form filled by Burner" width="560">
</p>

17 locales (en_US, en_GB, de_DE, fr_FR, es_ES, it_IT, ja_JP, hi_IN, ar_EG, ru_RU, …),
each with its own names, phone format, street naming, real cities and a
country-shaped postcode.

## How it works

`SHA-256(masterSeed : site : counter)` seeds an sfc32 PRNG; every persona field
is drawn from that stream. Address and employer come from a second stream
(`…:counter:addr`) so that changing your password length can't move somebody's
street address. "New identity" just bumps the counter for that site.

The content script runs on every page to spot signup forms, and the offer card
it draws lives in a closed shadow root so the page can neither style it nor read
the identity being offered. Nothing is sent anywhere, nothing is stored about
pages you visit, and no field is written until you accept.

Hand edits are stored per site as a small patch applied over the derived
persona; saved profiles are stored whole. Both live in `chrome.storage.local`
and nowhere else.

Passwords are re-derivable from the seed, but this is not a password manager — no breach checks, no rotation, no sync. Use it for accounts you don't care about; that's the point.

## Development

```
python3 tools/build_data.py [path-to-phoney]   # rebuild data bundle from phoney
node test/generator.test.mjs                   # unit tests
python3 test/e2e.py                            # Playwright: loads the extension in
                                               # Chromium and drives the real popup
```

The landing page in `site/` (deployed to Vercel) runs the real generator in-browser; `site/generator.js` and `site/personas.json` are copies of the extension's — re-copy them if you change either.

Address data lives in `tools/address_data.py`, not in phoney — phoney ships
names, phone formats and email domains only.

Heads-up: the draw order in `lib/generator.js` is a compatibility contract —
reordering it changes every user's personas. New field groups get their own
named stream rather than being appended to an existing one.

## Roadmap

- Firefox port (MV3 is close; `chrome.*` → `browser.*` shim)
- Import/export of profiles
- Web store listing

MIT, same as phoney.
