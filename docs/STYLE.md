# Style Guide

Conventions and enforced tooling rules for `jmail`. Most rules are enforced by
ESLint (`eslint.config.js`) and Prettier (`.prettierrc`). Run all checks before
pushing:

```sh
npm run format:check
npm run lint
npm run typecheck
```

## License headers

Every source file starts with the GPL-3.0-or-later SPDX header:

```ts
/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */
```

## Formatting

Prettier is the single source of truth for layout (`.prettierrc`):

- **Indentation:** 4 spaces (no tabs)
- **Quotes:** double quotes (`"`)
- **Semicolons:** always
- **Trailing commas:** `all`
- **Line width:** 100 columns
- **Tailwind classes:** not auto-sorted

Run `npm run format` to format all tracked files.

## TypeScript rules

### No `?` shorthand for `undefined` or nullable values

The ternary operator (`condition ? a : b`) is allowed. Using `?` as shorthand
for `undefined` or nullable values is banned across the codebase:

- Optional properties (`foo?: T`)
- Optional methods (`foo?(): T`)
- Optional class fields (`foo?: T`)
- Optional parameters (`x?: T`)
- Optional tuple elements (`[number?]`)
- Optional chaining (`a?.b`, `a?.()`, `a?.[i]`)
- Nullish coalescing (`a ?? b`)
- Nullish assignment (`a ??= b`)

### Use `T | null` for nullable values

Represent absent values with `T | null`, not `T | undefined`. Only use
`undefined` when an external library API requires it.

```ts
// Good
function findAccount(id: string | null): Account | null {
    if (id === null) {
        return null;
    }

    return lookupAccount(id);
}

// Bad
function findAccount(id?: string): Account | undefined {
    return id ? lookupAccount(id) : undefined;
}
```

### Use `Array<T>` and `ReadonlyArray<T>`

Always use generic array syntax instead of `T[]` or `readonly T[]`.

```ts
// Good
const addresses: Array<string> = [];
const labels: ReadonlyArray<string> = ["INBOX", "Sent"];

// Bad
const addresses: string[] = [];
const labels: readonly string[] = ["INBOX", "Sent"];
```

### `interface` vs `type`

Choose based on whether inheritance is involved:

- Use `interface` when extending another shape (`interface Child extends Parent`).
  If `Child` and `Parent` declare the same key with incompatible types,
  TypeScript throws a compile error loudly.
- Do **not** use `type` intersections (`type Child = Parent & Extra`) to
  combine shapes that might share conflicting keys — intersections silently
  merge conflicting keys (often producing `never`). When combining distinct
  types with `type`, keep every overlap explicit.
- Use `type` for unions, aliases, tuples, and mapped types.

```ts
// Good: conflicting `id` fails at compile time
interface BaseMessage {
    id: string;
}

interface SignedMessage extends BaseMessage {
    signature: string;
}

// Bad: silently merges conflicting keys
type Merged = { id: string } & { id: number };
```

### Separate `import type`

Always import types with `import type` in separate import statements from
runtime imports.

```ts
// Good
import { openDatabaseSync } from "expo-sqlite";
import type { SQLiteDatabase } from "expo-sqlite";

// Bad
import { openDatabaseSync, type SQLiteDatabase } from "expo-sqlite";
```

### Explicit return types

Every named function must declare an explicit return type (including React
components returning `ReactElement` or `ReactNode`).

### Function declarations over arrow variables

Use `function` declarations instead of assigning arrow functions or function
expressions to `const`.

```ts
// Good
function formatAddress(email: string): string {
    return email.trim().toLowerCase();
}

// Bad
const formatAddress = (email: string): string => {
    return email.trim().toLowerCase();
};
```

Inline callbacks (for example `.map(...)` or JSX event handlers) may use arrow
syntax or named function expressions.

### No `any`, no `enum`, no `!` non-null assertions

- **`any`:** banned. Use concrete types or `unknown` with type guards.
- **`enum`:** banned. Use string literal unions or `as const` objects.
- **Non-null assertion (`!`):** banned. Use `assert()` from `src/utils` (or an
  explicit `null` check) so invalid assumptions fail with a clear error message.

```ts
import { assert } from "@/src/utils";

function requireHeader(value: string | null): string {
    assert(value !== null, "Expected header value to be present");
    return value;
}
```

## Exports

Default exports are only allowed in:

- `src/views/**`
- `src/screen/**`
- `src/main.tsx` (required by Expo's entry point `index.ts`)

Use named exports everywhere else.

## Naming conventions

- **Files and directories:** `kebab-case` (e.g., `theme-selector.tsx`,
  `key-lookup.ts`).
- **Variables, parameters, functions, methods:** `camelCase`.
- **Module-level constants:** `UPPER_SNAKE_CASE` (e.g., `MAX_LOG_ROWS`).
- **Types, interfaces, React components:** `PascalCase`.

## Styling

Do not use React Native's `StyleSheet` (`StyleSheet.create` is banned by
ESLint). Style components with Tailwind / Uniwind `className` utilities and the
semantic Catppuccin tokens defined in `app.css`.

## Logging

`console.*` calls are banned by ESLint. Use the SQLite-backed logger in
`src/utils/logger.ts` so logs persist on-device with automatic retention
pruning (up to 5000 rows and 14 days):

- `logDebug(scope, message, details)`
- `logInfo(scope, message, details)`
- `logWarn(scope, message, details)`
- `logError(scope, message, details)`
- `getLogs(limit)`
- `clearLogs()`

Pass `null` when there are no extra `details` or to query with the default limit.

## Directory layout

- `src/views/` — reusable, app-specific components composed from HeroUI Native
  primitives.
- `src/screen/` — routable screens registered in `src/main.tsx`.
- `src/state/` — Jotai atoms and SQLite persistence helpers.
- `src/utils/` — shared helpers such as `assert()` and the retained logger.
- `src/main.tsx` — root providers and React Navigation setup.
