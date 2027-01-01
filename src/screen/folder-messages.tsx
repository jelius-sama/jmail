/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type {
    NativeStackNavigationProp,
    NativeStackScreenProps,
} from "@react-navigation/native-stack";
import { Button, Card, SearchField, Spinner, useThemeColor, useToast } from "heroui-native";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactElement } from "react";
import { Alert, FlatList, Pressable, RefreshControl, Text, View } from "react-native";

import { groupMessagesIntoThreads } from "@/src/mail";
import type { MailThread } from "@/src/mail";
import {
    accountsAtom,
    canLoadMoreForFilter,
    deleteDraft,
    deleteRemoteDraftAsync,
    draftsAtom,
    filterMessages,
    getAccountDisplayColor,
    listDrafts,
    loadMessageBody,
    loadMoreMessagesForFilter,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSyncStatusAtom,
    resolveTargetFolders,
    searchServerForFilter,
    syncFoldersForFilter,
} from "@/src/state";
import type { StoredDraft, StoredMailFolder, StoredMailMessage } from "@/src/state";
import { MessageRow } from "@/src/views";
import type { MessageQuickAction } from "@/src/views";

import { runMessageQuickAction } from "@/src/screen/message-quick-action";
import type { FoldersStackParamList, RootStackParamList } from "@/src/screen/types";

type FolderMessagesScreenProps = NativeStackScreenProps<FoldersStackParamList, "folderMessages">;

export default function FolderMessagesScreen({
    navigation,
    route,
}: FolderMessagesScreenProps): ReactElement {
    const { filter, accountId } = route.params;
    const { toast } = useToast();
    const rootNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
    const listRef = useRef<FlatList<MailThread<StoredMailMessage>>>(null);
    const accounts = useAtomValue(accountsAtom);
    const folders = useAtomValue(mailFoldersAtom);
    const messages = useAtomValue(mailMessagesAtom);
    const [drafts, setDrafts] = useAtom(draftsAtom);
    const syncStatus = useAtomValue(mailSyncStatusAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [isSearchFocused, setIsSearchFocused] = useState<boolean>(false);
    const [isSearchingServer, setIsSearchingServer] = useState<boolean>(false);
    const [serverMatchedIds, setServerMatchedIds] = useState<ReadonlySet<string> | null>(null);
    const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
    const [isRefreshingFolder, setIsRefreshingFolder] = useState<boolean>(false);
    const [isSyncingFolderBg, setIsSyncingFolderBg] = useState<boolean>(false);
    const [folderSyncError, setFolderSyncError] = useState<string | null>(null);
    const autoSyncedRef = useRef<boolean>(false);
    const loadingMoreGuardRef = useRef<boolean>(false);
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
            map.set(account.id, getAccountDisplayColor(account, index));
        });

        return map;
    }, [accounts]);

    const isDraftsFolder = filter.kind === "special" && filter.special === "drafts";

    const visibleDrafts = useMemo<Array<StoredDraft>>(() => {
        if (!isDraftsFolder) {
            return [];
        }

        const q = searchQuery.trim().toLowerCase();

        return drafts.filter((draft) => {
            if (draft.remoteUid !== null) {
                return false;
            }

            if (accountId !== null && draft.accountId !== accountId) {
                return false;
            }

            if (q.length === 0) {
                return true;
            }

            return (
                draft.subject.toLowerCase().includes(q) ||
                draft.toText.toLowerCase().includes(q) ||
                draft.body.toLowerCase().includes(q)
            );
        });
    }, [accountId, drafts, isDraftsFolder, searchQuery]);

    function handleOpenDraft(draft: StoredDraft): void {
        rootNavigation.navigate("compose", {
            mode: draft.mode,
            draftId: draft.id,
            accountId: draft.accountId,
            remoteFolderPath: draft.remoteFolderPath,
            remoteUid: draft.remoteUid,
            to: null,
            cc: null,
            subject: null,
            body: null,
            inReplyTo: null,
        });
    }

    function handleDeleteDraft(draft: StoredDraft): void {
        Alert.alert(
            "Delete draft?",
            draft.remoteUid !== null
                ? "Removes this draft from this device and from IMAP Drafts."
                : "Permanently remove this saved draft from this device.",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Delete",
                    style: "destructive",
                    onPress(): void {
                        deleteDraft(draft.id);
                        setDrafts(listDrafts());

                        const matchedAccount = accounts.find(
                            (entry) => entry.id === draft.accountId,
                        );

                        if (matchedAccount !== undefined) {
                            void deleteRemoteDraftAsync(matchedAccount, draft);
                        }
                    },
                },
            ],
        );
    }

    const visibleThreads = useMemo<Array<MailThread<StoredMailMessage>>>(() => {
        const filtered = filterMessages(messages, accountId, filter, searchQuery, serverMatchedIds);
        return groupMessagesIntoThreads(filtered);
    }, [accountId, filter, messages, searchQuery, serverMatchedIds]);

    const hasMoreOlder = useMemo<boolean>(() => {
        if (searchQuery.trim().length > 0) {
            return false;
        }

        return canLoadMoreForFilter(folders, accountId, filter);
    }, [accountId, filter, folders, searchQuery]);

    const isBackgroundSyncing = syncStatus.source === "background" || isSyncingFolderBg;
    const isManualRefreshing = isRefreshingFolder;
    const isSyncing = syncStatus.source !== "idle" || isRefreshingFolder || isSyncingFolderBg;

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
            accountId,
            filter,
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

    const triggerSync = useCallback(
        (source: "background" | "manual"): void => {
            if (source === "manual") {
                setIsRefreshingFolder(true);
            } else {
                setIsSyncingFolderBg(true);
            }

            setFolderSyncError(null);

            void syncFoldersForFilter(
                accounts,
                folders,
                accountId,
                filter,
                function onCacheUpdated(nextFolders, nextMessages): void {
                    setFolders(nextFolders);
                    setMessages(nextMessages);
                    setDrafts(listDrafts());
                },
            )
                .then(function onFolderSyncDone(errorMessage): void {
                    if (errorMessage !== null) {
                        setFolderSyncError(errorMessage);
                    }
                })
                .finally(function onFolderSyncSettled(): void {
                    if (source === "manual") {
                        setIsRefreshingFolder(false);
                    } else {
                        setIsSyncingFolderBg(false);
                    }
                });
        },
        [accountId, accounts, filter, folders, setDrafts, setFolders, setMessages],
    );

    // On-demand header sync when opening non-special/custom folders that haven't synced yet.
    useEffect(() => {
        if (autoSyncedRef.current) {
            return;
        }

        const targets = resolveTargetFolders(folders, accountId, filter);
        const needsSync = targets.some((folder) => folder.lastSyncedAt === null);

        if (!needsSync) {
            return;
        }

        autoSyncedRef.current = true;
        let cancelled = false;

        void syncFoldersForFilter(
            accounts,
            folders,
            accountId,
            filter,
            function onCacheUpdated(nextFolders, nextMessages): void {
                if (!cancelled) {
                    setFolders(nextFolders);
                    setMessages(nextMessages);
                    setDrafts(listDrafts());
                }
            },
        ).then(function onInitialFolderSyncDone(errorMessage): void {
            if (!cancelled && errorMessage !== null) {
                setFolderSyncError(errorMessage);
            }
        });

        return function cleanup(): void {
            cancelled = true;
        };
    }, [accountId, accounts, filter, folders, setDrafts, setFolders, setMessages]);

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
            accountId,
            filter,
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
        setDrafts(listDrafts());
    }

    function handleMessagePress(message: StoredMailMessage): void {
        if (message.isDraft || message.folderSpecialUse === "drafts") {
            const matchedAccount = accounts.find((entry) => entry.id === message.accountId);

            if (matchedAccount !== undefined) {
                void loadMessageBody(matchedAccount, message, false, handleCacheUpdated)
                    .then(function openSyncedDraft(loadedBody): void {
                        rootNavigation.navigate("compose", {
                            mode: "new",
                            draftId: null,
                            accountId: message.accountId,
                            remoteFolderPath: message.folderPath,
                            remoteUid: message.uid,
                            to:
                                loadedBody.toHeader.length > 0
                                    ? loadedBody.toHeader
                                    : message.toAddresses,
                            cc: loadedBody.ccHeader,
                            subject: message.subject,
                            body: loadedBody.textBody,
                            inReplyTo: message.inReplyTo,
                        });
                    })
                    .catch(function fallbackOpenDraft(): void {
                        rootNavigation.navigate("compose", {
                            mode: "new",
                            draftId: null,
                            accountId: message.accountId,
                            remoteFolderPath: message.folderPath,
                            remoteUid: message.uid,
                            to: message.toAddresses,
                            cc: null,
                            subject: message.subject,
                            body: null,
                            inReplyTo: message.inReplyTo,
                        });
                    });
                return;
            }
        }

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

    return (
        <View className="flex-1 bg-background">
            <View className="gap-2.5 border-b border-border px-4 pt-2 pb-3">
                <View className="gap-1.5">
                    <SearchField value={searchQuery} onChange={handleSearchChange}>
                        <SearchField.Group>
                            <SearchField.SearchIcon />
                            <SearchField.Input
                                placeholder={`Search ${route.params.title}`}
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

                {isBackgroundSyncing ? (
                    <View className="flex-row items-center gap-2 pt-0.5">
                        <Spinner size="sm" color={accent} />
                        <Text className="font-normal text-xs text-muted">Syncing mail...</Text>
                    </View>
                ) : (folderSyncError !== null || syncStatus.errorMessage !== null) &&
                  !isManualRefreshing ? (
                    <View className="flex-row items-center gap-2 pt-0.5">
                        <Ionicons name="alert-circle-outline" size={14} color={danger} />
                        <Text numberOfLines={1} className="font-normal flex-1 text-xs text-danger">
                            {folderSyncError !== null ? folderSyncError : syncStatus.errorMessage}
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
                data={visibleThreads}
                keyExtractor={(item) => item.threadId}
                contentContainerClassName={
                    visibleThreads.length === 0 && visibleDrafts.length === 0
                        ? "flex-1 justify-center px-6 pb-8"
                        : "pb-8"
                }
                onEndReachedThreshold={0.4}
                onEndReached={handleLoadMore}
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
                ListHeaderComponent={
                    visibleDrafts.length > 0 ? (
                        <View className="gap-2 border-b border-border px-4 pt-3 pb-4">
                            <Text className="text-xs font-semibold tracking-wide text-accent">
                                Unsynced drafts ({String(visibleDrafts.length)})
                            </Text>
                            {visibleDrafts.map((draft) => {
                                const color = accountColorById.get(draft.accountId);
                                const badgeColor = color !== undefined ? color : accent;
                                const titleText =
                                    draft.subject.trim().length > 0
                                        ? draft.subject.trim()
                                        : "(No subject)";
                                const recipientText =
                                    draft.toText.trim().length > 0
                                        ? draft.toText.trim()
                                        : "No recipient";
                                const snippetText = draft.body.replace(/\s+/g, " ").trim();
                                return (
                                    <Card key={draft.id}>
                                        <Pressable
                                            className="flex-row items-start gap-3 p-3.5 active:bg-surface-secondary"
                                            onPress={() => {
                                                handleOpenDraft(draft);
                                            }}
                                        >
                                            <View
                                                className="mt-1.5 h-2.5 w-2.5 rounded-full"
                                                style={{ backgroundColor: badgeColor }}
                                            />
                                            <View className="flex-1 gap-0.5">
                                                <Text
                                                    numberOfLines={1}
                                                    className="text-sm font-semibold text-foreground"
                                                >
                                                    {titleText}
                                                </Text>
                                                <Text
                                                    numberOfLines={1}
                                                    className="font-normal text-xs text-muted"
                                                >
                                                    To: {recipientText} ·{" "}
                                                    {draft.remoteUid !== null ? "Synced" : "Local"}
                                                </Text>
                                                {snippetText.length > 0 ? (
                                                    <Text
                                                        numberOfLines={1}
                                                        className="font-normal text-xs text-muted"
                                                    >
                                                        {snippetText}
                                                    </Text>
                                                ) : null}
                                            </View>
                                            <Pressable
                                                hitSlop={8}
                                                onPress={() => {
                                                    handleDeleteDraft(draft);
                                                }}
                                            >
                                                <Ionicons
                                                    name="trash-outline"
                                                    size={18}
                                                    color={muted}
                                                />
                                            </Pressable>
                                        </Pressable>
                                    </Card>
                                );
                            })}
                        </View>
                    ) : undefined
                }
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
                    visibleDrafts.length > 0 ? undefined : (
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
                                    ? isSearchingServer
                                        ? "Searching server..."
                                        : "No matching messages"
                                    : isSyncing
                                      ? "Syncing your mailbox..."
                                      : "No cached messages"}
                            </Text>
                            <Text className="font-normal text-center text-sm text-muted">
                                {searchQuery.trim().length > 0
                                    ? "Press Search on the keyboard to check uncached messages on the server."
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
                    )
                }
            />
        </View>
    );
}
