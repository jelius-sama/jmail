/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { useMemo } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";

import { colorizePlainTextEmail } from "@/src/mail";
import type { ColorizedLine, ColorizedLineKind } from "@/src/mail";

export interface ColorizedEmailBodyProps {
    body: string;
    colorize: boolean;
}

function getLineClassName(kind: ColorizedLineKind): string {
    if (kind === "diff-add") {
        return "bg-success/15 font-mono text-xs leading-5 text-success";
    }

    if (kind === "diff-remove") {
        return "bg-danger/15 font-mono text-xs leading-5 text-danger";
    }

    if (kind === "diff-hunk") {
        return "bg-accent/15 font-mono text-xs leading-5 text-accent";
    }

    if (kind === "diff-header" || kind === "diff-file-old" || kind === "diff-file-new") {
        return "font-mono text-xs leading-5 font-semibold text-foreground";
    }

    if (kind === "diff-context") {
        return "font-mono text-xs leading-5 text-foreground";
    }

    if (kind === "patch-trailer") {
        return "font-mono text-xs leading-5 text-muted";
    }

    if (kind === "quote") {
        return "text-sm leading-6 text-muted";
    }

    if (kind === "signature") {
        return "text-sm leading-6 text-muted";
    }

    return "text-base leading-6 text-foreground";
}

function hasPatchContent(kinds: ReadonlyArray<ColorizedLineKind>): boolean {
    for (const kind of kinds) {
        if (
            kind === "diff-header" ||
            kind === "diff-hunk" ||
            kind === "diff-add" ||
            kind === "diff-remove"
        ) {
            return true;
        }
    }

    return false;
}

export function ColorizedEmailBody({ body, colorize }: ColorizedEmailBodyProps): ReactElement {
    const lines = useMemo<Array<ColorizedLine>>(() => {
        if (!colorize) {
            return body.split(/\r?\n/).map((text) => ({ text, kind: "plain" }));
        }

        return colorizePlainTextEmail(body);
    }, [body, colorize]);

    const isPatch = useMemo(() => {
        return hasPatchContent(lines.map((line) => line.kind));
    }, [lines]);

    const content = (
        <View className="gap-0.5 px-4 py-3">
            {lines.map((line, index) => (
                <Text key={String(index)} selectable className={getLineClassName(line.kind)}>
                    {line.text.length > 0 ? line.text : " "}
                </Text>
            ))}
        </View>
    );

    if (isPatch) {
        return (
            <ScrollView horizontal showsHorizontalScrollIndicator>
                <View className="min-w-full">{content}</View>
            </ScrollView>
        );
    }

    return content;
}

export default ColorizedEmailBody;
