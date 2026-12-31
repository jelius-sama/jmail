# Roadmap

Planned work for `jmail`. Items are grouped by area; ordering and scope may shift
as features move through the `feature -> staging -> main` cycle described in
[`BUILDING.md`](BUILDING.md).

## Settings tab

Items from the Settings design mockup and `aerc`-inspired defaults already
defined in `src/state/settings.ts`:

- **Signing — Sign outgoing mail:** global toggle bound to `pgpAutoSign`
  (applies to every outgoing message unless overridden in Compose).
- **Signing — OpenPGP keys:** import, inspect (fingerprint, user IDs, expiry),
  unlock with passphrase, and remove keys. Store large private keys (e.g.,
  4096-bit RSA) encrypted on disk with a symmetric key held in
  `expo-secure-store` to avoid Android Keystore's ~2 KB value limit.
- **Signing — Web Key Directory (WKD):** settings and lookup UI exposing both
  direct and advanced lookup methods (wired to `src/mail/wkd.ts`), plus
  importing discovered recipient keys.
- **Mail — Accounts:** list and manage saved accounts, edit IMAP/SMTP settings
  and credentials per account, set display labels/colors/signatures, assign an
  OpenPGP key, and delete individual accounts (currently only full logout clears
  all accounts).
- **Mail — Synced mail & Clear cache:** show cached message/folder counts and
  storage usage, toggle `cacheHeaders`, and provide a **Clear cache** action
  that wipes `mail_folders` / `mail_messages` in `jmail.db` and re-syncs without
  logging out (useful after charset/parser fixes or `UIDVALIDITY` issues).
- **Mail — Defaults & MIME filters:** expose `copyTo` (`"Sent"`),
  `pgpAttachKey`, `pgpOpportunisticEncrypt`, and MIME filter actions
  (`text/plain: colorize`, `text/calendar: calendar`,
  `message/delivery-status: colorize`, `message/rfc822: colorize`).
- **Diagnostics — Log viewer:** view, export, and clear retained on-device logs
  from the SQLite logger (`src/utils/logger.ts`).
- **Appearance — Theme:** Catppuccin Mocha / Latte / System (with Mauve accent)
  is already implemented; align its layout with the rest of the Settings list.

## Message viewer

- Fetch and parse full MIME message bodies (plain text, sanitized HTML, and
  multipart attachments).
- Populate and cache message `snippet` previews during sync so Inbox rows show a
  body preview line alongside the subject.
- Wire `src/mail/colorize.ts` to syntax-colorize git patches,
  `message/delivery-status`, and `message/rfc822` parts.
- Render `text/calendar` invites.
- Attachment viewing, saving, and sharing.
- Message actions synced back to IMAP: mark read/unread (`\Seen`), star/flag
  (`\Flagged`), archive, move to folder, delete/expunge, reply, and forward.
- OpenPGP signature verification status and encrypted message decryption.

## Compose

- Extend `src/mail/smtp.ts` to build and send RFC 5322 / MIME messages over
  SMTP.
- `From` account picker, `To` / `Cc` / `Bcc` fields, subject, body, and file
  attachments.
- Per-message OpenPGP signing selector (`Use global setting (sign)`,
  `Sign this message`, `Don't sign this message`).
- Attach public key (`pgpAttachKey`) and opportunistic encryption
  (`pgpOpportunisticEncrypt`) using WKD/cached keys.
- Save sent messages to the configured `copyTo` mailbox via IMAP `APPEND`.
- Save and resume drafts.

## Accounts screen

- Dedicated **Accounts** screen reachable from the Inbox header (currently the
  button jumps straight to adding an account via `onboarding`).
- Per-account summary with colored badge, unread/sync status, tap to edit, and
  **Add account** button.

## Inbox & Folders improvements

- On-demand header sync when opening non-special/custom folders inside the
  `Folders` tab (currently only special-use folders sync headers).
- Pagination to load older messages beyond the initial 50-message sync window.
- Folder-scoped pull-to-refresh (refresh only the open folder/account instead
  of syncing every account).
- Swipe actions on message rows (archive, delete, mark read, star).
- Conversation/thread grouping using `Message-ID`, `In-Reply-To`, and
  `References`.
- Server-side IMAP `SEARCH` option in addition to local SQLite filtering.
- `IMAP IDLE` / smarter periodic sync while the app is open.

## OpenPGP engine

- Integrate `openpgp.js` (or compatible React Native crypto backend) for key
  parsing, key ID/fingerprint extraction on import, signing, verification,
  encryption, and decryption.
- Encrypted-at-rest key storage for keys exceeding Android Keystore size limits.

## Platform, storage, and releases

- **SQLite migrations:** centralized versioned migrations (`schema_meta` table,
  starting at `SCHEMA_VERSION = 1` in `src/utils/database.ts`, kept separate
  from `PRAGMA user_version` which `expo-sqlite/kv-store` owns) are in place;
  bump the version when adding new tables or columns.
- **Notifications:** FOSS-friendly new-mail notifications on Android (no
  proprietary push requirement).
- **Android release packaging:** release signing setup and optional multi-ABI
  builds (`armeabi-v7a` alongside `arm64-v8a`) for older FOSS/Android devices.
- **F-Droid / reproducible build readiness:** audit dependencies and Gradle
  configuration once core features stabilize.
- **Cross-device verification:** test `STARTTLS`, live IMAP/SMTP sync, legacy
  charsets, and navigation on both Android and iOS devices.
