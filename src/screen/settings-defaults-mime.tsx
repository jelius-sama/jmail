/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { ListGroup, Separator, Switch, useThemeColor } from "heroui-native";
import { Fragment } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text } from "react-native";

import { SettingsSection } from "@/src/views";

interface MimeFilterRow {
    mimeType: string;
    description: string;
    action: string;
}

const MIME_FILTER_ROWS: ReadonlyArray<MimeFilterRow> = [
    {
        mimeType: "text/plain",
        description: "Colorize patches and quoted text",
        action: "colorize",
    },
    {
        mimeType: "text/calendar",
        description: "Render calendar invite details",
        action: "calendar",
    },
    {
        mimeType: "message/delivery-status",
        description: "Highlight bounce and DSN fields",
        action: "colorize",
    },
    {
        mimeType: "message/rfc822",
        description: "Format attached mail messages",
        action: "colorize",
    },
];

function handleNoop(): void {
    return;
}

export function SettingsDefaultsMimeScreen(): ReactElement {
    const muted = useThemeColor("muted");

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <SettingsSection
                title="Outgoing defaults"
                description="Applied across accounts unless overridden per message."
            >
                <ListGroup variant="default">
                    <ListGroup.Item onPress={handleNoop}>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Sent folder (copyTo)</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Save copies of outgoing messages via IMAP APPEND
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix className="flex-row items-center gap-2">
                            <Text className="text-sm font-semibold text-accent">Sent</Text>
                            <Ionicons name="chevron-forward" size={16} color={muted} />
                        </ListGroup.ItemSuffix>
                    </ListGroup.Item>
                    <Separator className="mx-4" />
                    <ListGroup.Item>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Attach public key</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Include your OpenPGP public key on outgoing mail (pgpAttachKey)
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix>
                            <Switch isSelected onSelectedChange={handleNoop}>
                                <Switch.Thumb />
                            </Switch>
                        </ListGroup.ItemSuffix>
                    </ListGroup.Item>
                    <Separator className="mx-4" />
                    <ListGroup.Item>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Opportunistic encryption</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Encrypt automatically when recipient keys are available
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix>
                            <Switch isSelected onSelectedChange={handleNoop}>
                                <Switch.Thumb />
                            </Switch>
                        </ListGroup.ItemSuffix>
                    </ListGroup.Item>
                </ListGroup>
            </SettingsSection>

            <SettingsSection
                title="MIME filters"
                description="Choose how specific message part types are displayed."
            >
                <ListGroup variant="default">
                    {MIME_FILTER_ROWS.map((row, index) => {
                        const isLast = index === MIME_FILTER_ROWS.length - 1;
                        return (
                            <Fragment key={row.mimeType}>
                                <ListGroup.Item onPress={handleNoop}>
                                    <ListGroup.ItemContent>
                                        <ListGroup.ItemTitle>{row.mimeType}</ListGroup.ItemTitle>
                                        <ListGroup.ItemDescription>
                                            {row.description}
                                        </ListGroup.ItemDescription>
                                    </ListGroup.ItemContent>
                                    <ListGroup.ItemSuffix className="flex-row items-center gap-2">
                                        <Text className="text-sm font-semibold text-accent">
                                            {row.action}
                                        </Text>
                                        <Ionicons name="chevron-forward" size={16} color={muted} />
                                    </ListGroup.ItemSuffix>
                                </ListGroup.Item>
                                {isLast ? null : <Separator className="mx-4" />}
                            </Fragment>
                        );
                    })}
                </ListGroup>
            </SettingsSection>
        </ScrollView>
    );
}

export default SettingsDefaultsMimeScreen;
