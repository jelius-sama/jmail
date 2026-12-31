<div align="center">
  <img src="assets/branding/logo.png" width="96" alt="jmail">
</div>

# jmail

A mobile email client built with React Native and Expo, targeting direct IMAP
and SMTP accounts with OpenPGP signing.

> Android and open platforms come first; iOS support is maintained alongside it.

## Features

- **IMAP & SMTP:** direct mail server login configured during initial
  onboarding and stored locally (`expo-sqlite` for metadata, `expo-secure-store`
  for credentials and keys). Supports separate IMAP and SMTP credentials,
  SSL/TLS, and STARTTLS (security mode inferred from port).
- **Theming:** Catppuccin Mocha (default dark) and Catppuccin Latte (light),
  both with the Mauve accent, styled via Uniwind and HeroUI Native.
- **OpenPGP Web Key Directory (WKD):** helpers for both direct and advanced
  lookup methods (`src/mail/wkd.ts`).
- **On-device persistence and diagnostics:** SQLite-backed state, accounts, and
  retained logs (up to 5000 rows / 14 days).

### Planned

- **Tabbed inbox, folders, and message viewer:** unified inbox, per-account
  filters, and git-patch syntax colorization.
- **OpenPGP signing & encryption:** signing outgoing messages, verifying
  signatures, and WKD lookup UI.
- **Compose & full settings UI:** sending mail over SMTP and exposing account
  defaults (`copy-to`, header caching, signing preferences).

## Building and Development

`jmail` requires native builds (Expo Go does not bundle raw TCP/TLS sockets):

- **Staging builds (GitHub Actions mirror):** pushing to `staging` builds an
  Android `.apk` and an **unsigned** iOS `.ipa` under the rolling `staging`
  prerelease tag (for real-device testing via `sidelight` on iOS). The `staging`
  tag only exists on the GitHub mirror, not on Forgejo.
- **Release builds (Forgejo Actions):** pushing a `v*` tag builds and publishes
  the Android `.apk` on Forgejo. Official releases do **not** ship an `.ipa`
  because Apple's App Store terms violates GPLv3 (`GPL-3.0-or-later`). Users
  who still want `jmail` on an iPhone must compile, sign, and install it
  themselves at their own discretion.

See [`docs/BUILDING.md`](docs/BUILDING.md) for the full `feature -> staging -> main`
cycle, `sidelight` signing commands, and toolchain requirements.

## Checks

Code style and conventions live in [`docs/STYLE.md`](docs/STYLE.md). Run the
formatter, linter, and typechecker before submitting patches:

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
```

Use `npm run format` to apply Prettier formatting and `npm run lint:fix` for
auto-fixable ESLint issues.

## Project layout

- `src/main.tsx` — app entry providers and React Navigation setup.
- `src/mail/` — IMAP/SMTP TCP transport, WKD lookup, and patch colorizer.
- `src/views/` — reusable app-specific components composed from HeroUI Native.
- `src/screen/` — routable screens (onboarding, home, settings, etc.).
- `src/state/` — Jotai state, `expo-sqlite` persistence, and account storage.
- `src/utils/` — shared helpers (`assert`, retained SQLite logger).
- `.github/workflows/staging.yml` — GitHub mirror staging build (APK + unsigned IPA).
- `.forgejo/workflows/release.yml` — Forgejo release build (Android APK only).

## Contributing

Heads-up: the git server is a self-hosted Forgejo with **sign-ups disabled**.
There are no pull requests. Contributions arrive as **patches by email**, the
way the Linux kernel does it.

1. Clone the repo and make a branch off `main`.
2. Follow [`docs/STYLE.md`](docs/STYLE.md) and [`AGENTS.md`](AGENTS.md):
   kernel-style commit messages (`subsystem: summary`, imperative mood, around
   50 characters, body wrapped at 72), one logical change per patch, and
   `Signed-off-by:`.
3. Send the series with [`git send-email`](https://git-send-email.io):

```sh
git format-patch --cover-letter origin/main
git send-email --to=personal@jelius.dev *.patch
```

Patches are reviewed by reply, tested via the `staging` CI window, and merged
into `main` once verified. See [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md) for the full
email patch guide.

## License

jmail is free software: you can redistribute it and/or modify it under the
terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version — the full text is in [LICENSE](LICENSE).
