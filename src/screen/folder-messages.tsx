/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, SearchField, Spinner, useThemeColor, useToast } from "heroui-native";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useMemo, useRef, useState } from "react";
import type { ReactElement } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import {
    accountsAtom,
    filterMessages,
    getAccountBadgeColor,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSyncStatusAtom,
    syncAllAccounts,
} from "@/src/state";
import type { StoredMailMessage } from "@/src/state";
import { MessageRow } from "@/src/views";

import type { FoldersStackParamList } from "./types";

type FolderMessagesScreenProps = NativeStackScreenProps<FoldersStackParamList, "folderMessages">;

export function FolderMessagesScreen({ route }: FolderMessagesScreenProps): ReactElement {
    const { filter, accountId } = route.params;
    const listRef = useRef<FlatList<StoredMailMessage>>(null);
    const { toast } = useToast();
    const accounts = useAtomValue(accountsAtom);
    const messages = useAtomValue(mailMessagesAtom);
    const [syncStatus, setSyncStatus] = useAtom(mailSyncStatusAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [initialNowMs] = useState<number>(() => Date.now());
    const referenceNowMs =
        syncStatus.lastSyncedAt !== null ? syncStatus.lastSyncedAt : initialNowMs;

    const [accent, danger, foreground, muted] = useThemeColor([
        "accent",
        "danger",
        "foreground",
        "muted",
    ]);

    const accountColorById = useMemo<Map<string, string>>(() => {
        const map = new Map<string, string>();

        accounts.forEach((account, index) => {
            map.set(account.id, getAccountBadgeColor(index));
        });

        return map;
    }, [accounts]);

    const visibleMessages = useMemo<Array<StoredMailMessage>>(() => {
        return filterMessages(messages, accountId, filter, searchQuery);
    }, [accountId, filter, messages, searchQuery]);

    const isBackgroundSyncing = syncStatus.source === "background";
    const isManualRefreshing = syncStatus.source === "manual";
    const isSyncing = syncStatus.source !== "idle";

    function triggerSync(source: "background" | "manual"): void {
        void syncAllAccounts(accounts, source, {
            onStatusChange: setSyncStatus,
            onCacheUpdated(nextFolders, nextMessages): void {
                setFolders(nextFolders);
                setMessages(nextMessages);
            },
        });
    }

    function handleMessagePress(message: StoredMailMessage): void {
        toast.show({
            variant: "default",
            label: message.subject,
            description: "Message viewer is coming in the next update.",
            actionLabel: "Close",
            onActionPress: ({ hide }) => {
                hide();
            },
        });
    }

    return (
        <View className="flex-1 bg-background">
            <View className="gap-2.5 border-b border-border px-4 pt-2 pb-3">
                <SearchField value={searchQuery} onChange={setSearchQuery}>
                    <SearchField.Group>
                        <SearchField.SearchIcon />
                        <SearchField.Input
                            placeholder={`Search ${route.params.title}`}
                            autoCapitalize="none"
                            autoCorrect={false}
                            returnKeyType="search"
                        />
                        <SearchField.ClearButton />
                    </SearchField.Group>
                </SearchField>

                {isBackgroundSyncing ? (
                    <View className="flex-row items-center gap-2 pt-0.5">
                        <Spinner size="sm" color={accent} />
                        <Text className="text-xs text-muted">Syncing mail...</Text>
                    </View>
                ) : syncStatus.errorMessage !== null && !isManualRefreshing ? (
                    <View className="flex-row items-center gap-2 pt-0.5">
                        <Ionicons name="alert-circle-outline" size={14} color={danger} />
                        <Text numberOfLines={1} className="flex-1 text-xs text-danger">
                            {syncStatus.errorMessage}
                        </Text>
                        <Pressable
                            onPress={() => {
                                triggerSync("background");
                            }}
                        >
                            <Text className="text-xs font-semibold text-accent">Retry</Text>
                        </Pressable>
                    </View>
                ) : null}
            </View>

            <FlatList
                ref={listRef}
                data={visibleMessages}
                keyExtractor={(item) => item.id}
                contentContainerClassName={
                    visibleMessages.length === 0 ? "flex-1 justify-center px-6 pb-8" : "pb-8"
                }
                refreshControl={
                    <RefreshControl
                        refreshing={isManualRefreshing}
                        onRefresh={() => {
                            triggerSync("manual");
                        }}
                        tintColor={accent}
                        colors={[accent]}
                    />
                }
                renderItem={({ item }) => {
                    const color = accountColorById.get(item.accountId);
                    const badgeColor = color !== undefined ? color : accent;
                    return (
                        <MessageRow
                            message={item}
                            accountColor={badgeColor}
                            nowMs={referenceNowMs}
                            onPress={handleMessagePress}
                        />
                    );
                }}
                ListEmptyComponent={
                    <View className="items-center gap-3 py-12">
                        <View className="h-14 w-14 items-center justify-center rounded-full bg-surface">
                            <Ionicons
                                name={
                                    searchQuery.trim().length > 0
                                        ? "search-outline"
                                        : "folder-open-outline"
                                }
                                size={26}
                                color={muted}
                            />
                        </View>
                        <Text className="text-center text-lg font-semibold text-foreground">
                            {searchQuery.trim().length > 0
                                ? "No matching messages"
                                : isSyncing
                                  ? "Syncing your mailbox..."
                                  : "No cached messages"}
                        </Text>
                        <Text className="text-center text-sm text-muted">
                            {searchQuery.trim().length > 0
                                ? "Try a different sender or subject."
                                : "Pull down to refresh this folder from IMAP."}
                        </Text>
                        {searchQuery.trim().length === 0 && !isSyncing ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onPress={() => {
                                    triggerSync("background");
                                }}
                            >
                                <Ionicons name="sync-outline" size={16} color={foreground} />
                                <Button.Label>Sync now</Button.Label>
                            </Button>
                        ) : null}
                    </View>
                }
            />
        </View>
    );
}

export default FolderMessagesScreen;
