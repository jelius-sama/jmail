/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, useThemeColor, useToast } from "heroui-native";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useMemo, useState } from "react";
import type { ReactElement } from "react";
import {
    ActivityIndicator,
    FlatList,
    Pressable,
    RefreshControl,
    ScrollView,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    accountsAtom,
    DEFAULT_FOLDER_FILTER,
    filterMessages,
    getAccountBadgeColor,
    getFolderFilterTitle,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSyncStatusAtom,
    selectedAccountIdAtom,
    selectedFolderFilterAtom,
    syncAllAccounts,
} from "@/src/state";
import type { StoredMailMessage } from "@/src/state";
import { MessageRow } from "@/src/views";

import type { MainTabParamList, RootStackParamList } from "./types";

type HomeScreenProps = CompositeScreenProps<
    BottomTabScreenProps<MainTabParamList, "mail">,
    NativeStackScreenProps<RootStackParamList>
>;

function formatSyncTime(timestampMs: number): string {
    return new Date(timestampMs).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
    });
}

export function HomeScreen({ navigation }: HomeScreenProps): ReactElement {
    const insets = useSafeAreaInsets();
    const { toast } = useToast();
    const accounts = useAtomValue(accountsAtom);
    const folders = useAtomValue(mailFoldersAtom);
    const messages = useAtomValue(mailMessagesAtom);
    const [selectedAccountId, setSelectedAccountId] = useAtom(selectedAccountIdAtom);
    const [folderFilter, setFolderFilter] = useAtom(selectedFolderFilterAtom);
    const [syncStatus, setSyncStatus] = useAtom(mailSyncStatusAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [initialNowMs] = useState<number>(() => Date.now());
    const referenceNowMs =
        syncStatus.lastSyncedAt !== null ? syncStatus.lastSyncedAt : initialNowMs;

    const [accent, accentForeground, danger, foreground, muted] = useThemeColor([
        "accent",
        "accent-foreground",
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

    const accountLabelById = useMemo<Map<string, string>>(() => {
        const map = new Map<string, string>();

        for (const account of accounts) {
            map.set(account.id, account.label);
        }

        return map;
    }, [accounts]);

    const inboxUnreadByAccount = useMemo<Map<string, number>>(() => {
        const map = new Map<string, number>();

        for (const folder of folders) {
            if (folder.specialUse === "inbox" || folder.path.toUpperCase() === "INBOX") {
                const previous = map.get(folder.accountId);
                const base = previous !== undefined ? previous : 0;
                map.set(folder.accountId, base + folder.unreadCount);
            }
        }

        return map;
    }, [folders]);

    const totalInboxUnread = useMemo<number>(() => {
        let total = 0;

        for (const count of inboxUnreadByAccount.values()) {
            total += count;
        }

        return total;
    }, [inboxUnreadByAccount]);

    const visibleMessages = useMemo<Array<StoredMailMessage>>(() => {
        return filterMessages(messages, selectedAccountId, folderFilter, searchQuery);
    }, [folderFilter, messages, searchQuery, selectedAccountId]);

    const selectedAccountLabel =
        selectedAccountId !== null
            ? accountLabelById.get(selectedAccountId) !== undefined
                ? (accountLabelById.get(selectedAccountId) as string)
                : null
            : null;
    const screenTitle = getFolderFilterTitle(folderFilter, selectedAccountLabel);
    const isNonInboxFilter = folderFilter.kind !== "special" || folderFilter.special !== "inbox";

    function triggerSync(): void {
        void syncAllAccounts(accounts, {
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

    function handleComposePress(): void {
        toast.show({
            variant: "default",
            label: "Compose",
            description: "Message composer is coming in the next update.",
            actionLabel: "Close",
            onActionPress: ({ hide }) => {
                hide();
            },
        });
    }

    const headerTopPadding = Math.max(insets.top, 12);

    return (
        <View className="flex-1 bg-background" style={{ paddingTop: headerTopPadding }}>
            <View className="gap-3 border-b border-border px-4 pt-2 pb-3">
                <View className="flex-row items-center justify-between gap-3">
                    <View className="flex-1 flex-row items-center gap-2">
                        {isNonInboxFilter ? (
                            <Pressable
                                accessibilityLabel="Back to all inboxes"
                                className="rounded-full bg-surface-secondary p-1.5"
                                onPress={() => {
                                    setFolderFilter(DEFAULT_FOLDER_FILTER);
                                }}
                            >
                                <Ionicons name="chevron-back" size={18} color={foreground} />
                            </Pressable>
                        ) : null}
                        <Text
                            numberOfLines={1}
                            className="flex-1 text-3xl font-bold text-foreground"
                        >
                            {screenTitle}
                        </Text>
                    </View>

                    <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => {
                            navigation.navigate("onboarding");
                        }}
                    >
                        <Ionicons name="person-add-outline" size={15} color={foreground} />
                        <Button.Label>Add</Button.Label>
                    </Button>
                </View>

                <View className="flex-row items-center gap-2 rounded-xl bg-surface px-3 py-2">
                    <Ionicons name="search-outline" size={18} color={muted} />
                    <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Search mail"
                        placeholderTextColor={muted}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="search"
                        className="flex-1 py-0 text-base text-foreground"
                    />
                    {searchQuery.length > 0 ? (
                        <Pressable
                            accessibilityLabel="Clear search"
                            onPress={() => {
                                setSearchQuery("");
                            }}
                        >
                            <Ionicons name="close-circle" size={18} color={muted} />
                        </Pressable>
                    ) : null}
                </View>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerClassName="gap-2"
                >
                    <Pressable
                        className={
                            selectedAccountId === null && !isNonInboxFilter
                                ? "flex-row items-center gap-1.5 rounded-full bg-foreground px-3.5 py-1.5"
                                : "flex-row items-center gap-1.5 rounded-full bg-surface-secondary px-3.5 py-1.5"
                        }
                        onPress={() => {
                            setSelectedAccountId(null);
                            setFolderFilter(DEFAULT_FOLDER_FILTER);
                        }}
                    >
                        <Text
                            className={
                                selectedAccountId === null && !isNonInboxFilter
                                    ? "text-sm font-semibold text-background"
                                    : "text-sm font-medium text-foreground"
                            }
                        >
                            All
                        </Text>
                        {totalInboxUnread > 0 ? (
                            <Text
                                className={
                                    selectedAccountId === null && !isNonInboxFilter
                                        ? "text-xs font-semibold text-background"
                                        : "text-xs font-medium text-muted"
                                }
                            >
                                {String(totalInboxUnread)}
                            </Text>
                        ) : null}
                    </Pressable>

                    {accounts.map((account, index) => {
                        const isSelected = selectedAccountId === account.id;
                        const badgeColor = getAccountBadgeColor(index);
                        const unread = inboxUnreadByAccount.get(account.id);
                        const unreadCount = unread !== undefined ? unread : 0;

                        return (
                            <Pressable
                                key={account.id}
                                className={
                                    isSelected
                                        ? "flex-row items-center gap-1.5 rounded-full bg-foreground px-3.5 py-1.5"
                                        : "flex-row items-center gap-1.5 rounded-full bg-surface-secondary px-3.5 py-1.5"
                                }
                                onPress={() => {
                                    setSelectedAccountId(account.id);
                                }}
                            >
                                <View
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: badgeColor }}
                                />
                                <Text
                                    numberOfLines={1}
                                    className={
                                        isSelected
                                            ? "max-w-32 text-sm font-semibold text-background"
                                            : "max-w-32 text-sm font-medium text-foreground"
                                    }
                                >
                                    {account.label}
                                </Text>
                                {unreadCount > 0 ? (
                                    <Text
                                        className={
                                            isSelected
                                                ? "text-xs font-semibold text-background"
                                                : "text-xs font-medium text-muted"
                                        }
                                    >
                                        {String(unreadCount)}
                                    </Text>
                                ) : null}
                            </Pressable>
                        );
                    })}
                </ScrollView>

                {syncStatus.isSyncing || syncStatus.errorMessage !== null ? (
                    <View className="flex-row items-center gap-2 pt-0.5">
                        {syncStatus.isSyncing ? (
                            <>
                                <ActivityIndicator size="small" color={accent} />
                                <Text className="text-xs text-muted">Syncing mail...</Text>
                            </>
                        ) : (
                            <>
                                <Ionicons name="alert-circle-outline" size={14} color={danger} />
                                <Text numberOfLines={1} className="flex-1 text-xs text-danger">
                                    {syncStatus.errorMessage}
                                </Text>
                                <Pressable onPress={triggerSync}>
                                    <Text className="text-xs font-semibold text-accent">Retry</Text>
                                </Pressable>
                            </>
                        )}
                    </View>
                ) : syncStatus.lastSyncedAt !== null ? (
                    <Text className="text-xs text-muted">
                        Updated {formatSyncTime(syncStatus.lastSyncedAt)}
                    </Text>
                ) : null}
            </View>

            <FlatList
                data={visibleMessages}
                keyExtractor={(item) => item.id}
                contentContainerClassName={
                    visibleMessages.length === 0 ? "flex-1 justify-center px-6 pb-24" : "pb-24"
                }
                refreshControl={
                    <RefreshControl
                        refreshing={syncStatus.isSyncing}
                        onRefresh={triggerSync}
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
                                        : "mail-open-outline"
                                }
                                size={26}
                                color={muted}
                            />
                        </View>
                        <Text className="text-center text-lg font-semibold text-foreground">
                            {searchQuery.trim().length > 0
                                ? "No matching messages"
                                : syncStatus.isSyncing
                                  ? "Syncing your mailbox..."
                                  : "No messages yet"}
                        </Text>
                        <Text className="text-center text-sm text-muted">
                            {searchQuery.trim().length > 0
                                ? "Try a different sender or subject."
                                : "Pull down to sync mail from your IMAP server."}
                        </Text>
                        {searchQuery.trim().length === 0 && !syncStatus.isSyncing ? (
                            <Button variant="secondary" size="sm" onPress={triggerSync}>
                                <Ionicons name="sync-outline" size={16} color={foreground} />
                                <Button.Label>Sync now</Button.Label>
                            </Button>
                        ) : null}
                    </View>
                }
            />

            <Pressable
                accessibilityLabel="Compose new message"
                className="absolute right-5 bottom-5 flex-row items-center gap-2 rounded-full bg-accent px-5 py-3.5 shadow-lg active:opacity-85"
                onPress={handleComposePress}
            >
                <Ionicons name="create-outline" size={20} color={accentForeground} />
                <Text className="text-base font-semibold text-accent-foreground">Compose</Text>
            </Pressable>
        </View>
    );
}

export default HomeScreen;
