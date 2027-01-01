# Roadmap

Planned work for `jmail`. Items are grouped by area; ordering and scope may shift
as features move through the `feature -> staging -> main` cycle described in
[`BUILDING.md`](BUILDING.md). Completed items are struck through.

## Settings tab

Items from the Settings design mockup and `aerc`-inspired defaults already
defined in `src/state/settings.ts`:

- ~~**Signing — Sign outgoing mail:** global toggle bound to `pgpAutoSign`
  (applies to every outgoing message unless overridden in Compose).~~
- ~~**Signing — OpenPGP keys:** import, inspect (fingerprint, user IDs, expiry),
  unlock with passphrase, and remove keys. Store large private keys (e.g.,
  4096-bit RSA) encrypted on disk with a symmetric key held in
  `expo-secure-store` to avoid Android Keystore's ~2 KB value limit.~~
- ~~**Signing — Web Key Directory (WKD):** settings and lookup UI exposing both
  direct and advanced lookup methods (wired to `src/mail/wkd.ts`), plus
  importing discovered recipient keys.~~
- ~~**Mail — Accounts:** list and manage saved accounts, edit IMAP/SMTP settings
  and credentials per account, set display labels/colors/signatures, assign an
  OpenPGP key, and delete/log out individual accounts (with "Log out all
  accounts" kept on the main Settings screen).~~
- ~~**Mail — Synced mail & Clear cache:** show cached message/folder counts and
  storage usage, toggle `cacheHeaders`, and provide a **Clear cache** action
  that wipes `mail_folders` / `mail_messages` / `message_bodies` in `jmail.db`
  and re-syncs without logging out (useful after charset/parser fixes or
  `UIDVALIDITY` issues).~~
- ~~**Mail — Defaults & MIME filters:** expose `copyTo` (`"Sent"`),
  `pgpAttachKey`, `pgpOpportunisticEncrypt`, and MIME filter actions
  (`text/plain: colorize`, `text/calendar: calendar`,
  `message/delivery-status: colorize`, `message/rfc822: colorize`).~~
- ~~**Diagnostics — Log viewer:** view, export, and clear retained on-device logs
  from the SQLite logger (`src/utils/logger.ts`).~~
- ~~**Appearance — Theme:** Catppuccin Mocha / Latte / System (with Mauve accent)
  is already implemented; align its layout with the rest of the Settings list.~~

## Message viewer

Implemented: HTML/plain toggle with sandboxed CSP WebView and remote-image
blocking, `text/calendar` cards, `src/mail/colorize.ts` git-patch colorizing,
attachment saving/sharing, context-aware top actions (Archive/Unarchive,
Restore/Delete forever) with long-press tooltips, expandable header details,
multi-message thread cards with jump buttons, body prefetching and snippets,
OpenPGP/WKD signature verification, and PGP/MIME decryption with
`expo-secure-store` passphrase persistence. Remaining follow-ups:

- ~~Populate `snippet` previews proactively during initial header sync (currently
  populated when a message body is prefetched or opened).~~
- ~~Wire **Reply** and **Forward** buttons to the Compose screen once built.~~

## Compose

- ~~Extend `src/mail/smtp.ts` to build and send RFC 5322 / MIME messages over
  SMTP.~~
- ~~`From` account picker, `To` / `Cc` / `Bcc` fields, subject, body, and file
  attachments.~~
- ~~Per-message OpenPGP signing selector (`Use global setting (sign)`,
  `Sign this message`, `Don't sign this message`).~~
- ~~Attach public key (`pgpAttachKey`) and opportunistic encryption
  (`pgpOpportunisticEncrypt`) using WKD/cached keys.~~
- ~~Save sent messages to the configured `copyTo` mailbox via IMAP `APPEND`.~~
- ~~Save and resume drafts (local SQLite `drafts` table under `Folders >
Drafts`, synced and deleted on IMAP `Drafts` with `UIDPLUS` / `APPENDUID`).~~

## Accounts screen

- ~~Dedicated **Accounts** screen reachable from the Inbox header (stays inside
  `MailStack`).~~
- ~~Per-account summary with colored badge, tap to edit, and **Add account**
  button~~ (still remaining: show live unread/sync status per account row).

## Inbox & Folders improvements

Implemented: pagination for older messages beyond the initial 50-message sync
window, structured local + server-side IMAP `SEARCH`, pooled IMAP sessions
(direct `SELECT` without redundant `STATUS`), `IMAP IDLE` push with 2-minute
polling fallback, `expo-background-task` periodic background sync, sequential
recent-body prefetching, folder-scoped thread grouping (`Message-ID` /
`In-Reply-To` with strict `Re:`/`Fwd:` fallback), and anchored HeroUI dropdown
context menus on message rows. Remaining follow-ups:

- ~~On-demand header sync when opening non-special/custom folders inside the
  `Folders` tab (currently only special-use folders sync headers).~~
- ~~Folder-scoped pull-to-refresh (refresh only the open folder/account instead
  of syncing every account).~~
- ~~Swipe actions on message rows (archive, delete, mark read, star).~~
- ~~Fetch and index `References` headers alongside `In-Reply-To` for multi-hop
  threading.~~

## OpenPGP engine

Implemented: `openpgp` v6 backed by `react-native-quick-crypto`
(Nitro/OpenSSL JSI WebCrypto), `web-streams-polyfill` for GPG/aerc ZIP/ZLIB
payload decompression, Hermes `PacketList` `concat`/`slice` compatibility patch,
WKD lookup (direct + advanced), inline/MIME signature verification, PGP/MIME
decryption, and Keychain/Keystore passphrase persistence. Remaining follow-ups:

- ~~Outgoing message signing and encryption in Compose.~~
- ~~Key inspection UI (fingerprint, user IDs, expiry) and key import
  validation.~~
- ~~Encrypted-at-rest key storage for keys exceeding Android Keystore size
  limits.~~

## Platform, storage, and releases

- ~~**SQLite migrations:** centralized versioned migrations (`schema_meta` table,
  currently at `SCHEMA_VERSION = 5` in `src/utils/database.ts`).~~
- ~~**Notifications:** FOSS-friendly local new-mail notifications via the
  unified in-repo `modules/jmail-notifications` Expo module (Android + iOS,
  zero Firebase/FCM/APNs), in-memory `IMAP IDLE` background listening, and
  foreground/background/cold-start tap routing.~~
- **Android `jmaild` background daemon (Expo Config Plugin):** add a dedicated
  config plugin (do not edit `android/` by hand) shipping a native Foreground
  Service (`startForeground()` with a low-priority ongoing notification,
  `START_STICKY` for OOM restart, and a `BOOT_COMPLETED` receiver) to keep
  push-free `IMAP IDLE` alive after swiping away or OOM kills. Account for
  Android 14+/15+ `foregroundServiceType` restrictions (`dataSync` is capped at
  6h/24h on Android 15+; evaluate `remoteMessaging` and/or battery-optimization
  exemptions) and verify compilation via Android Gradle builds. (iOS has no
  persistent daemon entitlement for third-party apps, so background execution
  remains limited to `BGAppRefreshTask`.)
- ~~**Android release packaging:** release signing config plugin,
  `versionCode`, `dependenciesInfo` stripping, tag-vs-version checks, and
  per-ABI `arm64-v8a` + `armeabi-v7a` release APKs in Forgejo Actions.~~
- ~~**F-Droid / reproducible build readiness:** removed Firebase Messaging by
  replacing `expo-notifications` with `modules/jmail-notifications`, enabled
  Android `buildFromSource` for Expo modules and `expo-modules-core`, added
  `package.json` `license`, and documented remaining F-Droid review items
  (`expo-sqlite`'s unused `vec.so` files, `io.github.ronickg:openssl-static`
  provenance, and clean-build `diffoscope` verification).~~
- **Cross-device verification:** ~~`STARTTLS`~~; still remaining: test live
  IMAP/SMTP sync, legacy charsets, and navigation across Android and iOS
  devices.
