<div align="center">
  <img src="assets/branding/logo.png" width="96" alt="jmail">
</div>

# jmail

A mobile email client built with React Native and Expo, targeting direct IMAP
and SMTP accounts with OpenPGP signing and encryption.

> Android and open platforms come first; iOS support is maintained alongside it.

## Features

- **Direct IMAP & SMTP** — raw TCP/TLS sockets, separate credentials, SSL/TLS
  and STARTTLS, pooled connections, `IMAP IDLE` push, background sync.
- **Inbox, folders, and search** — unified inbox, per-account filter pills,
  pagination, on-demand folder sync, server-side `SEARCH`, thread grouping,
  snippets, swipe actions.
- **Message viewer** — sandboxed HTML (remote-image blocking + auto-fit
  scaling), plain text, git-patch colorizer, `text/calendar` invites,
  attachments, full headers.
- **Compose & drafts** — RFC 5322 / MIME composition, Reply/Forward,
  server-synced drafts, IMAP `APPEND` to `copy-to`.
- **OpenPGP & WKD** — `openpgp` v6 + native WebCrypto, direct/advanced WKD,
  PGP/MIME verify/decrypt/sign, opportunistic encryption with encrypt-to-self,
  encrypted-at-rest key storage.
- **Local-only notifications** — unified `modules/jmail-notifications` for
  Android and iOS (zero Firebase, Play Services, or APNs), tap routing, and
  read/in-view dismissal.
- **Settings & diagnostics** — multi-account editing/logout, MIME/OpenPGP
  defaults, clear cache, retained SQLite logs, `schema_meta` migrations.
- **Theming & typography** — Catppuccin Mocha/Latte (Mauve accent) and bundled
  `Inter` (`Regular`, `Medium`, `SemiBold`, `Bold`).

Full explanations — including OpenPGP, WKD, Autocrypt, HKP keyservers, client
comparisons, and trust models — live on the
[wiki](https://git.jelius.dev/jelius-sama/jmail/wiki).

## Releases

- **Official releases (Forgejo Actions):** signed Android APKs (`arm64-v8a` and
  `armeabi-v7a`) with `SHA256SUMS.txt`. Signing certificate SHA-256:
  `B4:64:06:CE:A2:01:7C:30:58:80:37:96:5E:D7:F5:19:C2:AE:46:FA:97:BF:F3:09:69:82:39:14:18:88:E1:9D`
  (valid Jan 1, 2027 – May 19, 2054). Official releases do **not** ship an iOS
  `.ipa` because Apple's App Store terms violate GPLv3 (`GPL-3.0-or-later`).
- **Staging builds (GitHub Actions mirror):** rolling `staging` prerelease
  with an Android `.apk` and an unsigned iOS `.ipa` for device testing via
  `sidelight`.

See [`docs/BUILDING.md`](docs/BUILDING.md) for build pipelines, signing
secrets, `sidelight` commands, and F-Droid source-build notes.

## Checks

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
```

See [`docs/STYLE.md`](docs/STYLE.md) for code style rules and
[`docs/ROADMAP.md`](docs/ROADMAP.md) for planned work.

## Project layout

- `src/main.tsx` — app entry providers and React Navigation setup.
- `src/mail/` — IMAP/SMTP transport, WKD lookup, MIME/OpenPGP, patch colorizer.
- `src/views/` — reusable UI components composed from HeroUI Native.
- `src/screen/` — routable screens.
- `src/state/` — Jotai state, SQLite/SecureStore persistence, notifications.
- `src/utils/` — shared helpers (`assert`, schema migrations, logger).
- `modules/jmail-notifications/` — local-only Android/iOS notification module.
- `plugins/` — Expo config plugins (release signing, `dependenciesInfo`).
- `.github/workflows/staging.yml` — GitHub mirror staging build (APK + unsigned IPA).
- `.forgejo/workflows/release.yml` — Forgejo release build (signed multi-ABI Android APKs).

## Contributing

The Forgejo server has **sign-ups disabled**; contributions arrive as email
patches (Linux kernel style). See [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md)
for the full guide:

```sh
git format-patch --cover-letter origin/main
git send-email --to=personal@jelius.dev *.patch
```

## License

jmail is free software: you can redistribute it and/or modify it under the
terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version — the full text is in [LICENSE](LICENSE).

The Inter faces in `assets/fonts` (`Regular`, `Medium`, `SemiBold`, `Bold`) are
bundled under the [SIL Open Font License](https://scripts.sil.org/OFL); their
license travels beside them (`assets/fonts/LICENSE.txt`).
