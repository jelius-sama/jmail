/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { File, Paths } from "expo-file-system";
import { isAvailableAsync, shareAsync } from "expo-sharing";
import { Button, Card, Chip, ListGroup, Separator, useThemeColor, useToast } from "heroui-native";
import { Fragment, useCallback, useState } from "react";
import type { ReactElement } from "react";
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native";

import { clearLogs, formatLogsForExport, getLogCount, getLogsByLevel, logError } from "@/src/utils";
import type { LogEntry, LogLevel } from "@/src/utils";
import { SettingsSection } from "@/src/views";

interface LogFilterOption {
    label: string;
    value: LogLevel | null;
}

const LOG_FILTER_OPTIONS: ReadonlyArray<LogFilterOption> = [
    { label: "All", value: null },
    { label: "Error", value: "error" },
    { label: "Warn", value: "warn" },
    { label: "Info", value: "info" },
    { label: "Debug", value: "debug" },
];

const DISPLAY_LIMIT = 200;

function getChipColor(level: LogLevel): "danger" | "warning" | "accent" | "default" {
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

function formatTimestamp(timestampMs: number): string {
    return new Date(timestampMs).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    });
}

export function SettingsLogsScreen(): ReactElement {
    const { toast } = useToast();
    const [accent, foreground, muted] = useThemeColor(["accent", "foreground", "muted"]);
    const [selectedLevel, setSelectedLevel] = useState<LogLevel | null>(null);
    const [entries, setEntries] = useState<Array<LogEntry>>(() =>
        getLogsByLevel(null, DISPLAY_LIMIT),
    );
    const [totalCount, setTotalCount] = useState<number>(() => getLogCount());
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
    const [isExporting, setIsExporting] = useState<boolean>(false);

    const loadLogs = useCallback((level: LogLevel | null): void => {
        setEntries(getLogsByLevel(level, DISPLAY_LIMIT));
        setTotalCount(getLogCount());
    }, []);

    useFocusEffect(
        useCallback(() => {
            loadLogs(selectedLevel);
        }, [loadLogs, selectedLevel]),
    );

    function handleFilterPress(nextLevel: LogLevel | null): void {
        setSelectedLevel(nextLevel);
        loadLogs(nextLevel);
    }

    function handleRefresh(): void {
        setIsRefreshing(true);
        loadLogs(selectedLevel);
        setIsRefreshing(false);
    }

    async function handleExportPress(): Promise<void> {
        if (entries.length === 0) {
            toast.show({
                variant: "default",
                label: "No logs to export",
                description: "The current log filter returned no entries.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            return;
        }

        setIsExporting(true);

        try {
            const filename = `jmail-logs-${String(Date.now())}.log`;
            const targetFile = new File(Paths.cache, filename);
            const content = formatLogsForExport(entries);
            await targetFile.write(content);

            const canShare = await isAvailableAsync();

            if (!canShare) {
                toast.show({
                    variant: "warning",
                    label: "Sharing unavailable",
                    description: `Saved ${filename} to the app cache.`,
                    actionLabel: "Close",
                    onActionPress: ({ hide }) => {
                        hide();
                    },
                });
                return;
            }

            await shareAsync(targetFile.uri, {
                mimeType: "text/plain",
                dialogTitle: "Export jmail logs",
            });
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("logs", "Failed to export logs", details);
            toast.show({
                variant: "danger",
                label: "Could not export logs",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsExporting(false);
        }
    }

    function handleClearPress(): void {
        Alert.alert("Clear retained logs?", "Deletes all stored diagnostic logs from jmail.db.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Clear",
                style: "destructive",
                onPress(): void {
                    clearLogs();
                    loadLogs(selectedLevel);
                    toast.show({
                        variant: "default",
                        label: "Logs cleared",
                        description: "Removed retained diagnostic logs.",
                        actionLabel: "Close",
                        onActionPress: ({ hide }) => {
                            hide();
                        },
                    });
                },
            },
        ]);
    }

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
            refreshControl={
                <RefreshControl
                    refreshing={isRefreshing}
                    onRefresh={handleRefresh}
                    tintColor={accent}
                    colors={[accent]}
                />
            }
        >
            <View className="gap-3">
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerClassName="gap-2"
                >
                    {LOG_FILTER_OPTIONS.map((option) => {
                        const isSelected = selectedLevel === option.value;
                        return (
                            <Chip
                                key={option.label}
                                size="sm"
                                variant={isSelected ? "primary" : "secondary"}
                                color={isSelected ? "accent" : "default"}
                                onPress={() => {
                                    handleFilterPress(option.value);
                                }}
                            >
                                <Chip.Label>{option.label}</Chip.Label>
                            </Chip>
                        );
                    })}
                </ScrollView>

                <View className="flex-row gap-2">
                    <Button
                        variant="secondary"
                        size="sm"
                        className="flex-1"
                        isDisabled={isExporting}
                        onPress={() => {
                            void handleExportPress();
                        }}
                    >
                        <Ionicons name="share-outline" size={16} color={foreground} />
                        <Button.Label>{isExporting ? "Exporting..." : "Export logs"}</Button.Label>
                    </Button>
                    <Button
                        variant="danger-soft"
                        size="sm"
                        className="flex-1"
                        onPress={handleClearPress}
                    >
                        <Button.Label>Clear logs</Button.Label>
                    </Button>
                </View>

                <Text className="px-1 text-xs text-muted">
                    {String(entries.length)} shown of {String(totalCount)} total · Retained up to 14
                    days / 5,000 rows
                </Text>
            </View>

            <SettingsSection title="Recent entries" description={null}>
                {entries.length === 0 ? (
                    <Card>
                        <Card.Body className="items-center gap-2 py-8">
                            <Ionicons name="terminal-outline" size={28} color={muted} />
                            <Text className="text-sm font-medium text-foreground">
                                No matching logs
                            </Text>
                            <Text className="text-center text-xs text-muted">
                                Pull down to refresh or choose another severity filter.
                            </Text>
                        </Card.Body>
                    </Card>
                ) : (
                    <ListGroup variant="default">
                        {entries.map((entry, index) => {
                            const isLast = index === entries.length - 1;
                            return (
                                <Fragment key={String(entry.id)}>
                                    <View className="gap-1.5 p-4">
                                        <View className="flex-row items-center justify-between gap-2">
                                            <View className="flex-row items-center gap-2">
                                                <Chip
                                                    size="sm"
                                                    variant="soft"
                                                    color={getChipColor(entry.level)}
                                                >
                                                    <Chip.Label>
                                                        {entry.level.toUpperCase()}
                                                    </Chip.Label>
                                                </Chip>
                                                <Text className="font-mono text-xs font-medium text-accent">
                                                    {entry.scope}
                                                </Text>
                                            </View>
                                            <Text className="font-mono text-xs text-muted">
                                                {formatTimestamp(entry.createdAt)}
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
                )}
            </SettingsSection>
        </ScrollView>
    );
}

export default SettingsLogsScreen;
