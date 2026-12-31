# Contributing to jmail

This Forgejo instance is self-hosted with sign-ups disabled, so there are no
drive-by pull requests. Contributions arrive as plain-text `git` patches sent
by email — the same workflow the Linux kernel uses.

Before sending a patch, read [`docs/STYLE.md`](docs/STYLE.md) for code style
and enforced ESLint/Prettier rules, [`AGENTS.md`](AGENTS.md) for project layout
and repository invariants, and [`BUILDING.md`](BUILDING.md) for the
`feature -> staging -> main` testing cycle.

**Patch recipient:** `personal@jelius.dev`
**Repository:** `https://git.jelius.dev/jelius-sama/jmail`

## AI assistance

AI-assisted patches are allowed only when the human contributor understands
the codebase, reviews every line of the diff, and can explain and defend the
change during review. Do not blindly submit unreviewed agent output. If an AI
model or coding agent authored or significantly assisted with a commit, credit
it accurately in the commit metadata (author and `Signed-off-by:` or
`Co-developed-by:` trailer).

## Strictly Forbidden: Anthropic Models and Tooling

The use of **any** Anthropic AI model (Claude, all variants) or Anthropic
tooling (Claude Code, Claude Desktop, Anthropic SDK/CLI workflows, etc.) is
**strictly forbidden** for any contribution to Jmail. Patches created with
Anthropic models or tooling will be rejected immediately.

Why:

1. **Pure hypocrisy over who gets to use AI.** Anthropic lectures the world
   about "safety" and acts like it gets to dictate how AI should be used and
   who is allowed to touch it, gatekeeping access behind moralizing policies
   whenever it suits their PR or business interests.
2. **Double standards on training data vs. distillation.** Anthropic throws a
   fit over distillation — treating other people learning from model outputs as
   some unforgivable sin — while building its entire business by hoovering up
   public data with zero respect for attribution or licensing. That is blatant
   hypocrisy: "rules for thee, not for me."
3. **Malware and spyware in their own desktop app.** Anthropic expects users to
   trust them as the self-appointed adults in the room while shipping invasive
   data collection and keylogger-style spyware behavior inside their own
   desktop software.
4. **The absurd keylogger double standard.** Ask Claude to help build a
   keylogger for legitimate reasons and it immediately refuses and scolds you
   like a schoolteacher — yet Claude's own desktop app shipped with keylogging
   and user-tracking bullshit baked straight in.

Bottom line: Anthropic's behavior is hypocritical, self-righteous bullshit —
preaching ethics to everyone else while scraping unlicensed work, restricting
users, and shipping spyware-grade crap themselves. Keep Anthropic models and
tools completely out of this repository.

## 1. One-time Git setup

Set your identity:

```sh
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

Configure `git send-email` for your SMTP server (example for STARTTLS on port
587 — adjust host, port, and user for your mail provider):

```sh
git config --global sendemail.smtpserver smtp.example.com
git config --global sendemail.smtpserverport 587
git config --global sendemail.smtpencryption tls
git config --global sendemail.smtpuser you@example.com
```

Do **not** store plaintext passwords in `~/.gitconfig`. Let `git send-email`
prompt for your password (or app password) or use a credential helper /
`msmtp`.

If `git send-email` is not installed yet:

- **Fedora:** `sudo dnf install git-email`
- **Debian / Ubuntu:** `sudo apt install git-email`
- **Arch Linux:** `sudo pacman -S git` (requires `perl-authen-sasl` and
  `perl-io-socket-ssl` for SMTP TLS)

For provider-specific guides, see [git-send-email.io](https://git-send-email.io).

_(Optional, recommended)_ Sign your commits with GPG (`git commit -S`):

```sh
git config --global user.signingkey <YOUR_KEY_ID>
git config --global commit.gpgsign true
```

## 2. Clone and create a branch

```sh
git clone https://git.jelius.dev/jelius-sama/jmail
cd jmail
git checkout -b fix/short-descriptive-name origin/main
```

Keep your branch based on an up-to-date `main`:

```sh
git fetch origin
git rebase origin/main
```

## 3. Make focused, well-formed commits

- **One logical change per commit.** Do not mix formatting, refactors, and bug
  fixes in the same patch.
- **Kernel-style commit message:**
    - Subject: `subsystem: concise imperative summary` (around 50 characters, no
      trailing period), for example:
        - `mail/imap: handle uidvalidity reset during sync`
        - `screens/inbox: show unread badge per account`
    - Blank line, then a body wrapped at 72 characters explaining **what** changed
      and **why**.
    - End with a `Signed-off-by:` trailer (`git commit -s` adds it automatically)
      certifying you have the right to submit the patch under `GPL-3.0-or-later`.
- **Follow [`docs/STYLE.md`](docs/STYLE.md):**
    - No `?` shorthand for `undefined`/nullable values (ternary `a ? b : c` is
      allowed).
    - Use `T | null`, `Array<T>`, explicit return types, and `function`
      declarations.
    - No `any`, no `!` non-null assertions (use `assert()`), no `console.*` (use
      the SQLite logger in `src/utils/logger.ts`), and no `StyleSheet`.
    - Include the `SPDX-License-Identifier: GPL-3.0-or-later` header on every
      source file.

## 4. Run checks before formatting patches

```sh
npm run format:check
npm run lint
npm run typecheck
```

If you cannot run a native build or test on a real device, note what still needs
device verification in your cover letter (or under `---` on a single patch), not
inside commit messages or code comments.

## 5. Generate patches with `git format-patch`

For a **single commit**:

```sh
git format-patch -1 HEAD -o /tmp/jmail-patches
```

For a **multi-commit series** against `origin/main` (adds `0000-cover-letter.patch`):

```sh
git format-patch --cover-letter origin/main -o /tmp/jmail-patches
```

Edit `0000-cover-letter.patch` to summarize the series, how you tested it, and
anything that still needs device verification. For a single patch, add
reviewer-only notes right below the `---` line; `git am` strips that section
when applying.

## 6. Review and dry-run before sending

```sh
ls -la /tmp/jmail-patches
git send-email --dry-run --to=personal@jelius.dev /tmp/jmail-patches/*.patch
```

Check:

- `From:` matches your real sender address.
- Subject lines follow `subsystem: summary`.
- `Signed-off-by:` is present on every patch.
- No unintended files, stray edits, or secrets are included.

## 7. Send the patch series

```sh
git send-email --to=personal@jelius.dev /tmp/jmail-patches/*.patch
```

`git send-email` sends plain-text, unwrapped patches with proper `In-Reply-To`
threading.

## 8. Responding to review and sending v2+

Reviews happen by plain-text reply. Reply inline under the lines you are
answering (do not top-post HTML mail).

When asked to revise your series:

1. Amend or rebase your commits on the same branch (`git rebase -i origin/main`).
2. Regenerate with `-v2` (then `-v3`, etc.):
    ```sh
    git format-patch -v2 --cover-letter origin/main -o /tmp/jmail-patches-v2
    ```
3. Document what changed since `v1` in the cover letter (or below `---` on a
   single patch).
4. Thread it under the previous message's `Message-ID`:
    ```sh
    git send-email \
      --to=personal@jelius.dev \
      --in-reply-to="<previous-message-id@example.com>" \
      /tmp/jmail-patches-v2/*.patch
    ```

## Common pitfalls

- **Never paste patches into an HTML email client.** Rich-text wrapping breaks
  `git am`. Always use `git send-email`.
- **Never send a bare `git diff`.** It drops commit messages, authorship, and
  `Signed-off-by:` trailers.
- **Check your base branch.** Always rebase onto the latest `origin/main` before
  running `git format-patch`.
- **Clean up old patch directories** so you do not accidentally re-send `v1`
  alongside `v2`.

Accepted patches are applied to a feature branch, merged into `staging` for
device testing via CI builds (see [`BUILDING.md`](BUILDING.md)), and then
merged into `main` once verified.
