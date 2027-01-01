/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { Button, Chip, ListGroup, Separator, useThemeColor } from "heroui-native";
import { Fragment } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";

import { SettingsSection } from "@/src/views";

type SampleLogLevel = "error" | "warn" | "info" | "debug";

interface SampleLogEntry {
    id: string;
    level: SampleLogLevel;
    scope: string;
    timestamp: string;
    message: string;
    details: string | null;
}

const LOG_FILTER_OPTIONS: ReadonlyArray<string> = ["All", "Error", "Warn", "Info", "Debug"];

const SAMPLE_LOGS: ReadonlyArray<SampleLogEntry> = [
    {
        id: "log-1",
        level: "info",
        scope: "sync",
        timestamp: "09:11:42",
        message: "Synced account you@personal.example",
        details: "folderCount=12 fetched=4 durationMs=612",
    },
    {
        id: "log-2",
        level: "debug",
        scope: "wkd",
        timestamp: "09:10:15",
        message: "Resolved advanced WKD endpoint",
        details: "https://openpgpkey.work.example/.well-known/openpgpkey/work.example/hu/...",
    },
    {
        id: "log-3",
        level: "warn",
        scope: "imap",
        timestamp: "09:04:58",
        message: "IDLE not supported, falling back to polling",
        details: "accountId=account-college intervalMs=120000",
    },
    {
        id: "log-4",
        level: "error",
        scope: "smtp",
        timestamp: "08:52:11",
        message: "Connection timed out during STARTTLS handshake",
        details: "host=smtp.college.example port=587",
    },
];

function getChipColor(level: SampleLogLevel): "danger" | "warning" | "accent" | "default" {
    if (level === "error") {
        return "danger";
    }

    if (level === "warn") {
        return "warning";
    }

    if (level === "info") {
        return "accent";
    }

    return "default";
}

function handleNoop(): void {
    return;
}

export function SettingsLogsScreen(): ReactElement {
    const foreground = useThemeColor("foreground");

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <View className="gap-3">
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerClassName="gap-2"
                >
                    {LOG_FILTER_OPTIONS.map((option, index) => (
                        <Chip
                            key={option}
                            size="sm"
                            variant={index === 0 ? "primary" : "secondary"}
                            color={index === 0 ? "accent" : "default"}
                            onPress={handleNoop}
                        >
                            <Chip.Label>{option}</Chip.Label>
                        </Chip>
                    ))}
                </ScrollView>

                <View className="flex-row gap-2">
                    <Button variant="secondary" size="sm" className="flex-1" onPress={handleNoop}>
                        <Ionicons name="share-outline" size={16} color={foreground} />
                        <Button.Label>Export logs</Button.Label>
                    </Button>
                    <Button variant="danger-soft" size="sm" className="flex-1" onPress={handleNoop}>
                        <Button.Label>Clear logs</Button.Label>
                    </Button>
                </View>

                <Text className="px-1 text-xs text-muted">
                    4 entries shown · Retained up to 14 days / 5,000 rows
                </Text>
            </View>

            <SettingsSection title="Recent entries" description={null}>
                <ListGroup variant="default">
                    {SAMPLE_LOGS.map((entry, index) => {
                        const isLast = index === SAMPLE_LOGS.length - 1;
                        return (
                            <Fragment key={entry.id}>
                                <View className="gap-1.5 p-4">
                                    <View className="flex-row items-center justify-between gap-2">
                                        <View className="flex-row items-center gap-2">
                                            <Chip
                                                size="sm"
                                                variant="soft"
                                                color={getChipColor(entry.level)}
                                            >
                                                <Chip.Label>{entry.level.toUpperCase()}</Chip.Label>
                                            </Chip>
                                            <Text className="font-mono text-xs font-medium text-accent">
                                                {entry.scope}
                                            </Text>
                                        </View>
                                        <Text className="font-mono text-xs text-muted">
                                            {entry.timestamp}
                                        </Text>
                                    </View>

                                    <Text className="text-sm font-medium text-foreground">
                                        {entry.message}
                                    </Text>

                                    {entry.details !== null ? (
                                        <Text className="font-mono text-xs text-muted">
                                            {entry.details}
                                        </Text>
                                    ) : null}
                                </View>
                                {isLast ? null : <Separator className="mx-4" />}
                            </Fragment>
                        );
                    })}
                </ListGroup>
            </SettingsSection>
        </ScrollView>
    );
}

export default SettingsLogsScreen;
