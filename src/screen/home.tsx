/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useIsFocused, useScrollToTop } from "@react-navigation/native";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, Chip, SearchField, Spinner, useThemeColor, useToast } from "heroui-native";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactElement } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import type { FlatListProps } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { groupMessagesIntoThreads } from "@/src/mail";
import type { MailThread } from "@/src/mail";
import {
    accountsAtom,
    canLoadMoreForFilter,
    dismissNotificationsForMessageIds,
    filterMessages,
    getAccountDisplayColor,
    INBOX_FOLDER_FILTER,
    loadMoreMessagesForFilter,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSyncStatusAtom,
    searchServerForFilter,
    selectedAccountIdAtom,
    syncAllAccounts,
} from "@/src/state";
import type { StoredMailFolder, StoredMailMessage } from "@/src/state";
import { MessageRow } from "@/src/views";
import type { MessageQuickAction } from "@/src/views";

import { runMessageQuickAction } from "@/src/screen/message-quick-action";
import type { MailStackParamList, MainTabParamList, RootStackParamList } from "@/src/screen/types";

type HomeScreenProps = CompositeScreenProps<
    NativeStackScreenProps<MailStackParamList, "mailList">,
    CompositeScreenProps<
        BottomTabScreenProps<MainTabParamList, "mail">,
        NativeStackScreenProps<RootStackParamList>
    >
>;

const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 50 };

function formatSyncTime(timestampMs: number): string {
    return new Date(timestampMs).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
    });
}

export default function HomeScreen({ navigation }: HomeScreenProps): ReactElement {
    const insets = useSafeAreaInsets();
    const isFocused = useIsFocused();
    const isFocusedRef = useRef<boolean>(isFocused);
    const lastViewableMessageIdsRef = useRef<Array<string>>([]);
    const listRef = useRef<FlatList<MailThread<StoredMailMessage>>>(null);
    useScrollToTop(listRef);

    const handleViewableItemsChanged = useCallback<
        NonNullable<FlatListProps<MailThread<StoredMailMessage>>["onViewableItemsChanged"]>
    >((info): void => {
        const visibleIds: Array<string> = [];

        for (const token of info.viewableItems) {
            if (!token.isViewable) {
                continue;
            }

            const thread = token.item as MailThread<StoredMailMessage>;

            for (const msg of thread.messages) {
                visibleIds.push(msg.id);
            }
        }

        lastViewableMessageIdsRef.current = visibleIds;

        if (isFocusedRef.current && visibleIds.length > 0) {
            dismissNotificationsForMessageIds(visibleIds);
        }
    }, []);

    useEffect(() => {
        isFocusedRef.current = isFocused;

        if (isFocused && lastViewableMessageIdsRef.current.length > 0) {
            dismissNotificationsForMessageIds(lastViewableMessageIdsRef.current);
        }
    }, [isFocused]);

    const { toast } = useToast();
    const accounts = useAtomValue(accountsAtom);
    const folders = useAtomValue(mailFoldersAtom);
    const messages = useAtomValue(mailMessagesAtom);
    const [selectedAccountId, setSelectedAccountId] = useAtom(selectedAccountIdAtom);
    const [syncStatus, setSyncStatus] = useAtom(mailSyncStatusAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [isSearchFocused, setIsSearchFocused] = useState<boolean>(false);
    const [isSearchingServer, setIsSearchingServer] = useState<boolean>(false);
    const [serverMatchedIds, setServerMatchedIds] = useState<ReadonlySet<string> | null>(null);
    const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
    const loadingMoreGuardRef = useRef<boolean>(false);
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
            map.set(account.id, getAccountDisplayColor(account, index));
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

    const visibleThreads = useMemo<Array<MailThread<StoredMailMessage>>>(() => {
        const filtered = filterMessages(
            messages,
            selectedAccountId,
            INBOX_FOLDER_FILTER,
            searchQuery,
            serverMatchedIds,
        );
        return groupMessagesIntoThreads(filtered);
    }, [messages, searchQuery, selectedAccountId, serverMatchedIds]);

    const hasMoreOlder = useMemo<boolean>(() => {
        if (searchQuery.trim().length > 0) {
            return false;
        }

        return canLoadMoreForFilter(folders, selectedAccountId, INBOX_FOLDER_FILTER);
    }, [folders, searchQuery, selectedAccountId]);

    const selectedAccountLabel =
        selectedAccountId !== null ? accountLabelById.get(selectedAccountId) : undefined;
    const screenTitle = selectedAccountLabel !== undefined ? selectedAccountLabel : "All inboxes";
    const isBackgroundSyncing = syncStatus.source === "background";
    const isManualRefreshing = syncStatus.source === "manual";
    const isSyncing = syncStatus.source !== "idle";

    function handleSearchChange(nextQuery: string): void {
        setSearchQuery(nextQuery);

        if (nextQuery.trim().length === 0) {
            setServerMatchedIds(null);
        }
    }

    function handleSearchSubmit(): void {
        const trimmed = searchQuery.trim();

        if (trimmed.length === 0 || isSearchingServer) {
            return;
        }

        setIsSearchingServer(true);
        void searchServerForFilter(
            accounts,
            folders,
            selectedAccountId,
            INBOX_FOLDER_FILTER,
            trimmed,
            function onCacheUpdated(nextFolders, nextMessages): void {
                setFolders(nextFolders);
                setMessages(nextMessages);
            },
        )
            .then(function onSearchComplete(matches): void {
                setServerMatchedIds(matches);
            })
            .finally(function onSearchDone(): void {
                setIsSearchingServer(false);
            });
    }

    function triggerSync(source: "background" | "manual"): void {
        void syncAllAccounts(accounts, source, {
            onStatusChange: setSyncStatus,
            onCacheUpdated(nextFolders, nextMessages): void {
                setFolders(nextFolders);
                setMessages(nextMessages);
            },
        });
    }

    function handleLoadMore(): void {
        if (
            searchQuery.trim().length > 0 ||
            isSyncing ||
            loadingMoreGuardRef.current ||
            !hasMoreOlder
        ) {
            return;
        }

        loadingMoreGuardRef.current = true;
        setIsLoadingMore(true);

        void loadMoreMessagesForFilter(
            accounts,
            folders,
            selectedAccountId,
            INBOX_FOLDER_FILTER,
            function onCacheUpdated(nextFolders, nextMessages): void {
                setFolders(nextFolders);
                setMessages(nextMessages);
            },
        ).finally(function onLoadMoreDone(): void {
            loadingMoreGuardRef.current = false;
            setIsLoadingMore(false);
        });
    }

    function handleCacheUpdated(
        nextFolders: Array<StoredMailFolder>,
        nextMessages: Array<StoredMailMessage>,
    ): void {
        setFolders(nextFolders);
        setMessages(nextMessages);
    }

    function handleMessagePress(message: StoredMailMessage): void {
        navigation.navigate("message", {
            messageId: message.id,
            subject: message.subject,
        });
    }

    function handleQuickAction(action: MessageQuickAction, message: StoredMailMessage): void {
        void runMessageQuickAction(action, message, {
            accounts,
            folders,
            toast,
            onCacheUpdated: handleCacheUpdated,
        });
    }

    function handleComposePress(): void {
        navigation.navigate("compose", {
            mode: "new",
            draftId: null,
            accountId: selectedAccountId,
            remoteFolderPath: null,
            remoteUid: null,
            to: null,
            cc: null,
            subject: null,
            body: null,
            inReplyTo: null,
        });
    }

    const headerTopPadding = Math.max(insets.top, 12);

    return (
        <View className="flex-1 bg-background" style={{ paddingTop: headerTopPadding }}>
            <View className="gap-3 border-b border-border px-4 pt-2 pb-3">
                <View className="flex-row items-center justify-between gap-3">
                    <Text numberOfLines={1} className="flex-1 text-3xl font-bold text-foreground">
                        {screenTitle}
                    </Text>

                    <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => {
                            navigation.navigate("settingsAccounts");
                        }}
                    >
                        <Button.Label>Accounts</Button.Label>
                    </Button>
                </View>

                <View className="gap-1.5">
                    <SearchField value={searchQuery} onChange={handleSearchChange}>
                        <SearchField.Group>
                            <SearchField.SearchIcon />
                            <SearchField.Input
                                placeholder="Search mail (from:, to:, sub:, body:)"
                                autoCapitalize="none"
                                autoCorrect={false}
                                returnKeyType="search"
                                onFocus={() => {
                                    setIsSearchFocused(true);
                                }}
                                onBlur={() => {
                                    setIsSearchFocused(false);
                                }}
                                onSubmitEditing={handleSearchSubmit}
                            />
                            <SearchField.ClearButton />
                        </SearchField.Group>
                    </SearchField>
                    {isSearchFocused || isSearchingServer ? (
                        <View className="flex-row items-center gap-2 px-1">
                            {isSearchingServer ? (
                                <>
                                    <Spinner size="sm" color={accent} />
                                    <Text className="font-normal text-xs text-muted">
                                        Searching server...
                                    </Text>
                                </>
                            ) : (
                                <Text className="font-normal text-xs text-muted">
                                    Syntax: from:&quot;y&quot; to:&quot;x&quot; sub:&quot;z&quot;
                                    body:&quot;k&quot; is:unread
                                </Text>
                            )}
                        </View>
                    ) : null}
                </View>

                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerClassName="gap-2"
                >
                    <Chip
                        size="md"
                        variant={selectedAccountId === null ? "primary" : "secondary"}
                        color={selectedAccountId === null ? "accent" : "default"}
                        onPress={() => {
                            setSelectedAccountId(null);
                            setServerMatchedIds(null);
                        }}
                    >
                        <Chip.Label className="font-semibold">All</Chip.Label>
                        {totalInboxUnread > 0 ? (
                            <Chip.Label className="text-xs opacity-80">
                                {String(totalInboxUnread)}
                            </Chip.Label>
                        ) : null}
                    </Chip>

                    {accounts.map((account, index) => {
                        const isSelected = selectedAccountId === account.id;
                        const badgeColor = getAccountDisplayColor(account, index);
                        const unread = inboxUnreadByAccount.get(account.id);
                        const unreadCount = unread !== undefined ? unread : 0;

                        return (
                            <Chip
                                key={account.id}
                                size="md"
                                variant={isSelected ? "primary" : "secondary"}
                                color={isSelected ? "accent" : "default"}
                                onPress={() => {
                                    setSelectedAccountId(account.id);
                                    setServerMatchedIds(null);
                                }}
                            >
                                <View
                                    className="h-2 w-2 rounded-full"
                                    style={{ backgroundColor: badgeColor }}
                                />
                                <Chip.Label numberOfLines={1} className="max-w-32 font-medium">
                                    {account.label}
                                </Chip.Label>
                                {unreadCount > 0 ? (
                                    <Chip.Label className="text-xs opacity-80">
                                        {String(unreadCount)}
                                    </Chip.Label>
                                ) : null}
                            </Chip>
                        );
                    })}
                </ScrollView>

                {isBackgroundSyncing ? (
                    <View className="flex-row items-center gap-2 pt-0.5">
                        <Spinner size="sm" color={accent} />
                        <Text className="font-normal text-xs text-muted">Syncing mail...</Text>
                    </View>
                ) : syncStatus.errorMessage !== null && !isManualRefreshing ? (
                    <View className="flex-row items-center gap-2 pt-0.5">
                        <Ionicons name="alert-circle-outline" size={14} color={danger} />
                        <Text numberOfLines={1} className="font-normal flex-1 text-xs text-danger">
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
                ) : !isManualRefreshing && syncStatus.lastSyncedAt !== null ? (
                    <Text className="font-normal text-xs text-muted">
                        Updated {formatSyncTime(syncStatus.lastSyncedAt)}
                    </Text>
                ) : null}
            </View>

            <FlatList
                ref={listRef}
                data={visibleThreads}
                keyExtractor={(item) => item.threadId}
                contentContainerClassName={
                    visibleThreads.length === 0 ? "flex-1 justify-center px-6 pb-24" : "pb-24"
                }
                onEndReachedThreshold={0.4}
                onEndReached={handleLoadMore}
                viewabilityConfig={VIEWABILITY_CONFIG}
                onViewableItemsChanged={handleViewableItemsChanged}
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
                    const color = accountColorById.get(item.latestMessage.accountId);
                    const badgeColor = color !== undefined ? color : accent;
                    return (
                        <MessageRow
                            message={item.latestMessage}
                            accountColor={badgeColor}
                            nowMs={referenceNowMs}
                            threadCount={item.count}
                            hasUnread={item.unreadCount > 0}
                            hasFlagged={item.hasFlagged}
                            hasAttachment={item.hasAttachmentHint}
                            onPress={handleMessagePress}
                            onAction={handleQuickAction}
                        />
                    );
                }}
                ListFooterComponent={
                    isLoadingMore ? (
                        <View className="flex-row items-center justify-center gap-2 py-5">
                            <Spinner size="sm" color={accent} />
                            <Text className="font-normal text-xs text-muted">
                                Loading older messages...
                            </Text>
                        </View>
                    ) : undefined
                }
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
                                ? isSearchingServer
                                    ? "Searching server..."
                                    : "No matching messages"
                                : isSyncing
                                  ? "Syncing your mailbox..."
                                  : "No messages yet"}
                        </Text>
                        <Text className="font-normal text-center text-sm text-muted">
                            {searchQuery.trim().length > 0
                                ? "Press Search on the keyboard to check uncached messages on the server."
                                : "Pull down to sync mail from your IMAP server."}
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
