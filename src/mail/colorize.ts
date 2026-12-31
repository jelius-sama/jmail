/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export type ColorizedLineKind =
    | "plain"
    | "quote"
    | "signature"
    | "diff-header"
    | "diff-file-old"
    | "diff-file-new"
    | "diff-hunk"
    | "diff-add"
    | "diff-remove"
    | "diff-context"
    | "patch-trailer";

export interface ColorizedLine {
    text: string;
    kind: ColorizedLineKind;
}

const PATCH_TRAILER_PATTERN =
    /^(base-commit|prerequisite-patch-id|Signed-off-by|Reviewed-by|Acked-by|Tested-by|Cc|Fixes|Link|Change-Id):/;

export function colorizePlainTextEmail(body: string): Array<ColorizedLine> {
    const rawLines = body.split(/\r?\n/);
    const result: Array<ColorizedLine> = [];
    let inSignature = false;
    let inDiff = false;
    let inHunk = false;

    for (const line of rawLines) {
        if (inSignature) {
            result.push({ text: line, kind: "signature" });
            continue;
        }

        if (line === "-- ") {
            inSignature = true;
            inDiff = false;
            inHunk = false;
            result.push({ text: line, kind: "signature" });
            continue;
        }

        if (line.startsWith("diff --git ")) {
            inDiff = true;
            inHunk = false;
            result.push({ text: line, kind: "diff-header" });
            continue;
        }

        if (inDiff && (line.startsWith("index ") || line.startsWith("new file mode "))) {
            result.push({ text: line, kind: "diff-header" });
            continue;
        }

        if (inDiff && (line.startsWith("deleted file mode ") || line.startsWith("similarity "))) {
            result.push({ text: line, kind: "diff-header" });
            continue;
        }

        if (inDiff && line.startsWith("--- ")) {
            result.push({ text: line, kind: "diff-file-old" });
            continue;
        }

        if (inDiff && line.startsWith("+++ ")) {
            result.push({ text: line, kind: "diff-file-new" });
            continue;
        }

        if (line.startsWith("@@ ") && line.includes(" @@")) {
            inDiff = true;
            inHunk = true;
            result.push({ text: line, kind: "diff-hunk" });
            continue;
        }

        if (inHunk) {
            if (line.startsWith("+")) {
                result.push({ text: line, kind: "diff-add" });
                continue;
            }

            if (line.startsWith("-")) {
                result.push({ text: line, kind: "diff-remove" });
                continue;
            }

            if (line.startsWith(" ") || line === "") {
                result.push({ text: line, kind: "diff-context" });
                continue;
            }

            inHunk = false;
            inDiff = false;
        }

        if (PATCH_TRAILER_PATTERN.test(line)) {
            result.push({ text: line, kind: "patch-trailer" });
            continue;
        }

        if (line.startsWith(">")) {
            result.push({ text: line, kind: "quote" });
            continue;
        }

        result.push({ text: line, kind: "plain" });
    }

    return result;
}
