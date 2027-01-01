/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { useFocusEffect } from "@react-navigation/native";
import { Button, Card, ListGroup, Switch, useToast } from "heroui-native";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useState } from "react";
import type { ReactElement } from "react";
import { Alert, ScrollView, Text, View } from "react-native";

import {
    accountsAtom,
    clearAllMailCache,
    getMailCacheStats,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSettingsAtom,
    mailSyncStatusAtom,
    syncAllAccounts,
} from "@/src/state";
import type { MailCacheStats } from "@/src/state";
import { SettingsSection } from "@/src/views";

function formatBytes(bytes: number): string {
    if (bytes < 1024) {
        return `${String(bytes)} B`;
    }

    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function SettingsSyncedMailScreen(): ReactElement {
    const { toast } = useToast();
    const accounts = useAtomValue(accountsAtom);
    const [mailSettings, setMailSettings] = useAtom(mailSettingsAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const setSyncStatus = useSetAtom(mailSyncStatusAtom);

    const [stats, setStats] = useState<MailCacheStats>(() => getMailCacheStats());
    const [isClearing, setIsClearing] = useState<boolean>(false);

    const refreshStats = useCallback((): void => {
        setStats(getMailCacheStats());
    }, []);

    useFocusEffect(
        useCallback(() => {
            refreshStats();
        }, [refreshStats]),
    );

    function handleCacheHeadersChange(nextValue: boolean): void {
        setMailSettings({
            ...mailSettings,
            defaults: {
                ...mailSettings.defaults,
                cacheHeaders: nextValue,
            },
        });
    }

    function performClearCache(): void {
        setIsClearing(true);
        clearAllMailCache();
        setFolders([]);
        setMessages([]);
        refreshStats();

        if (accounts.length > 0) {
            void syncAllAccounts(accounts, "manual", {
                onStatusChange: setSyncStatus,
                onCacheUpdated(nextFolders, nextMessages): void {
                    setFolders(nextFolders);
                    setMessages(nextMessages);
                    refreshStats();
                },
            }).finally(function afterResync(): void {
                setIsClearing(false);
            });
        } else {
            setIsClearing(false);
        }

        toast.show({
            variant: "success",
            label: "Cache cleared",
            description:
                accounts.length > 0
                    ? "Cleared cached folders and messages and started re-sync."
                    : "Cleared cached folders and messages.",
            actionLabel: "Close",
            onActionPress: ({ hide }) => {
                hide();
            },
        });
    }

    function handleClearPress(): void {
        Alert.alert(
            "Clear local cache?",
            "Removes cached folders, headers, and message bodies from jmail.db and re-syncs from your servers without logging out.",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Clear & re-sync",
                    style: "destructive",
                    onPress(): void {
                        performClearCache();
                    },
                },
            ],
        );
    }

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <SettingsSection
                title="Local cache"
                description="Overview of folders and message data stored in jmail.db."
            >
                <View className="flex-row gap-3">
                    <Card className="flex-1">
                        <Card.Body className="items-center gap-1 py-4">
                            <Text className="text-xl font-bold text-foreground">
                                {stats.messageCount.toLocaleString()}
                            </Text>
                            <Text className="font-normal text-center text-xs text-muted">
                                Cached messages
                            </Text>
                        </Card.Body>
                    </Card>
                    <Card className="flex-1">
                        <Card.Body className="items-center gap-1 py-4">
                            <Text className="text-xl font-bold text-foreground">
                                {String(stats.folderCount)}
                            </Text>
                            <Text className="font-normal text-center text-xs text-muted">
                                Folders
                            </Text>
                        </Card.Body>
                    </Card>
                    <Card className="flex-1">
                        <Card.Body className="items-center gap-1 py-4">
                            <Text className="text-xl font-bold text-foreground">
                                {formatBytes(stats.estimatedBytes)}
                            </Text>
                            <Text className="font-normal text-center text-xs text-muted">
                                Storage used
                            </Text>
                        </Card.Body>
                    </Card>
                </View>
                <Text className="font-normal px-1 text-xs text-muted">
                    {String(stats.bodyCount)} cached message bodies (estimated payload size).
                </Text>
            </SettingsSection>

            <SettingsSection title="Sync options" description={null}>
                <ListGroup variant="default">
                    <ListGroup.Item>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Cache message headers</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Store headers locally for faster browsing and offline search
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix>
                            <Switch
                                isSelected={mailSettings.defaults.cacheHeaders}
                                onSelectedChange={handleCacheHeadersChange}
                            >
                                <Switch.Thumb />
                            </Switch>
                        </ListGroup.ItemSuffix>
                    </ListGroup.Item>
                </ListGroup>
            </SettingsSection>

            <SettingsSection title="Maintenance" description={null}>
                <Card>
                    <Card.Header>
                        <Card.Title>Clear local cache</Card.Title>
                        <Card.Description>
                            Removes cached mail folders and messages from jmail.db and re-syncs from
                            your servers without logging out.
                        </Card.Description>
                    </Card.Header>
                    <Card.Footer className="pt-3">
                        <Button
                            variant="danger-soft"
                            className="w-full"
                            isDisabled={isClearing}
                            onPress={handleClearPress}
                        >
                            {isClearing ? "Clearing cache..." : "Clear cache & re-sync"}
                        </Button>
                    </Card.Footer>
                </Card>
            </SettingsSection>
        </ScrollView>
    );
}
