# jmail

A mobile email client built with Expo, React Native, and HeroUI Native — focused
on direct IMAP/SMTP accounts, OpenPGP signing, and Web Key Directory lookups.

> Android and open platforms come first; iOS support is maintained alongside it.

## Planned features

- **IMAP & SMTP only:** direct mail server login configured during initial
  onboarding and editable from settings.
- **OpenPGP signing:** import and manage keys to sign outgoing messages.
- **OpenPGP Web Key Directory (WKD):** support for both direct and advanced
  lookup methods.
- **Theming:** Catppuccin Mocha (default dark) and Catppuccin Latte (light),
  both with the Mauve accent, styled via Uniwind and HeroUI Native.
- **On-device persistence:** local state and structured logs backed by SQLite
  with automatic retention pruning.

## Development

The app currently targets Expo Go. Install dependencies and start the Metro
bundler:

```sh
npm ci
npm start
```

Open the QR code in Expo Go, or target a specific platform with
`npm run android` or `npm run ios`.

## Checks

Code style and conventions live in [`docs/STYLE.md`](docs/STYLE.md). Run the
formatter, linter, and typechecker before submitting changes:

```sh
npm run format:check
npm run lint
npm run typecheck
```

Use `npm run format` to apply Prettier formatting and `npm run lint:fix` for
auto-fixable ESLint issues.

## Project layout

- `src/main.tsx` — app entry providers and navigation setup.
- `src/views/` — reusable app-specific components composed from HeroUI Native.
- `src/screen/` — routable screens (home, settings, etc.).
- `src/state/` — Jotai state and `expo-sqlite` persistence.
- `src/utils/` — shared helpers (`assert`, retained SQLite logger).

## Contributing

1. Branch off `main`.
2. Follow [`docs/STYLE.md`](docs/STYLE.md) and [`AGENTS.md`](AGENTS.md).
3. Use kernel-style commit messages (`subsystem: summary`, imperative mood,
   body wrapped at 72 columns, one logical change per commit).
4. Ensure `format:check`, `lint`, and `typecheck` pass.

## License

jmail is free software: you can redistribute it and/or modify it under the
terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version — the full text is in [LICENSE](LICENSE).
