/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import { useThemeColor } from "heroui-native";
import { useAtomValue, useSetAtom } from "jotai";
import { useMemo, useState } from "react";
import type { ComponentProps, ReactElement } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    accountsAtom,
    getAccountBadgeColor,
    mailFoldersAtom,
    mailMessagesAtom,
    selectedAccountIdAtom,
    selectedFolderFilterAtom,
} from "@/src/state";
import type { FolderFilter, StoredMailFolder } from "@/src/state";

import type { MainTabParamList } from "./types";

type IoniconName = ComponentProps<typeof Ionicons>["name"];
type FoldersScreenProps = BottomTabScreenProps<MainTabParamList, "folders">;

interface CombinedFolderRow {
    special: "inbox" | "starred" | "drafts" | "sent" | "archive" | "spam" | "trash";
    label: string;
    icon: IoniconName;
}

const COMBINED_FOLDERS: ReadonlyArray<CombinedFolderRow> = [
    { special: "inbox", label: "Inbox", icon: "file-tray-outline" },
    { special: "starred", label: "Starred", icon: "star-outline" },
    { special: "drafts", label: "Drafts", icon: "document-text-outline" },
    { special: "sent", label: "Sent", icon: "paper-plane-outline" },
    { special: "archive", label: "Archive", icon: "archive-outline" },
    { special: "spam", label: "Spam", icon: "warning-outline" },
    { special: "trash", label: "Trash", icon: "trash-outline" },
];

function getMailboxIcon(folder: StoredMailFolder): IoniconName {
    if (folder.specialUse === "inbox") {
        return "file-tray-outline";
    }

    if (folder.specialUse === "sent") {
        return "paper-plane-outline";
    }

    if (folder.specialUse === "drafts") {
        return "document-text-outline";
    }

    if (folder.specialUse === "archive") {
        return "archive-outline";
    }

    if (folder.specialUse === "spam") {
        return "warning-outline";
    }

    if (folder.specialUse === "trash") {
        return "trash-outline";
    }

    return "folder-outline";
}

export function FoldersScreen({ navigation }: FoldersScreenProps): ReactElement {
    const insets = useSafeAreaInsets();
    const accounts = useAtomValue(accountsAtom);
    const folders = useAtomValue(mailFoldersAtom);
    const messages = useAtomValue(mailMessagesAtom);
    const setSelectedAccountId = useSetAtom(selectedAccountIdAtom);
    const setFolderFilter = useSetAtom(selectedFolderFilterAtom);
    const [expandedAccountId, setExpandedAccountId] = useState<string | null>(null);

    const [accent, foreground, muted] = useThemeColor(["accent", "foreground", "muted"]);

    const combinedCounts = useMemo<Map<string, number>>(() => {
        const counts = new Map<string, number>();

        for (const folder of folders) {
            if (folder.specialUse !== null) {
                const current = counts.get(folder.specialUse);
                const base = current !== undefined ? current : 0;
                const value =
                    folder.specialUse === "drafts" ? folder.totalCount : folder.unreadCount;
                counts.set(folder.specialUse, base + value);
            }
        }

        let starredCount = 0;

        for (const msg of messages) {
            if (msg.isFlagged) {
                starredCount += 1;
            }
        }

        counts.set("starred", starredCount);
        return counts;
    }, [folders, messages]);

    const foldersByAccount = useMemo<Map<string, Array<StoredMailFolder>>>(() => {
        const map = new Map<string, Array<StoredMailFolder>>();

        for (const folder of folders) {
            if (!folder.isSelectable) {
                continue;
            }

            const existing = map.get(folder.accountId);

            if (existing !== undefined) {
                existing.push(folder);
            } else {
                map.set(folder.accountId, [folder]);
            }
        }

        return map;
    }, [folders]);

    function openFilter(filter: FolderFilter, accountId: string | null): void {
        setSelectedAccountId(accountId);
        setFolderFilter(filter);
        navigation.navigate("mail");
    }

    const headerTopPadding = Math.max(insets.top, 12);

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pb-8"
            style={{ paddingTop: headerTopPadding }}
        >
            <View className="gap-1 pt-2">
                <Text className="text-3xl font-bold text-foreground">Folders</Text>
                <Text className="text-sm text-accent">
                    {accounts.length === 1 ? accounts[0].label : "All accounts"}
                </Text>
            </View>

            <View className="overflow-hidden rounded-2xl bg-surface">
                {COMBINED_FOLDERS.map((row, index) => {
                    const count = combinedCounts.get(row.special);
                    const badgeCount = count !== undefined ? count : 0;
                    const isLast = index === COMBINED_FOLDERS.length - 1;

                    return (
                        <Pressable
                            key={row.special}
                            className={
                                isLast
                                    ? "flex-row items-center gap-3 px-4 py-3.5 active:bg-surface-secondary"
                                    : "flex-row items-center gap-3 border-b border-border px-4 py-3.5 active:bg-surface-secondary"
                            }
                            onPress={() => {
                                openFilter({ kind: "special", special: row.special }, null);
                            }}
                        >
                            <Ionicons name={row.icon} size={20} color={foreground} />
                            <View className="flex-1">
                                <Text className="text-base font-medium text-foreground">
                                    {row.label}
                                </Text>
                                <Text className="text-xs text-muted">Combined</Text>
                            </View>
                            {badgeCount > 0 ? (
                                <Text className="text-sm font-semibold text-accent">
                                    {String(badgeCount)}
                                </Text>
                            ) : null}
                            <Ionicons name="chevron-forward" size={16} color={muted} />
                        </Pressable>
                    );
                })}
            </View>

            <View className="overflow-hidden rounded-2xl bg-surface">
                {accounts.map((account, index) => {
                    const badgeColor = getAccountBadgeColor(index);
                    const accountFolders = foldersByAccount.get(account.id);
                    const resolvedFolders = accountFolders !== undefined ? accountFolders : [];
                    const isExpanded = expandedAccountId === account.id;
                    const isLastAccount = index === accounts.length - 1;

                    return (
                        <View
                            key={account.id}
                            className={isLastAccount ? "" : "border-b border-border"}
                        >
                            <Pressable
                                className="flex-row items-center gap-3 px-4 py-3.5 active:bg-surface-secondary"
                                onPress={() => {
                                    setExpandedAccountId(isExpanded ? null : account.id);
                                }}
                            >
                                <View
                                    className="h-2.5 w-2.5 rounded-full"
                                    style={{ backgroundColor: badgeColor }}
                                />
                                <View className="flex-1">
                                    <Text className="text-base font-medium text-foreground">
                                        {account.label} folders
                                    </Text>
                                    <Text className="text-xs text-muted">
                                        {resolvedFolders.length === 0
                                            ? "Sync to load mailboxes"
                                            : `${String(resolvedFolders.length)} mailboxes`}
                                    </Text>
                                </View>
                                <Ionicons
                                    name={isExpanded ? "chevron-down" : "chevron-forward"}
                                    size={16}
                                    color={muted}
                                />
                            </Pressable>

                            {isExpanded ? (
                                <View className="border-t border-border bg-surface-secondary">
                                    {resolvedFolders.length === 0 ? (
                                        <View className="px-4 py-3">
                                            <Text className="text-sm text-muted">
                                                No mailboxes synced yet. Pull down on Mail to sync.
                                            </Text>
                                        </View>
                                    ) : (
                                        resolvedFolders.map((folder, folderIndex) => {
                                            const isLastFolder =
                                                folderIndex === resolvedFolders.length - 1;
                                            return (
                                                <Pressable
                                                    key={folder.path}
                                                    className={
                                                        isLastFolder
                                                            ? "flex-row items-center gap-3 px-5 py-3 active:bg-surface-tertiary"
                                                            : "flex-row items-center gap-3 border-b border-border px-5 py-3 active:bg-surface-tertiary"
                                                    }
                                                    onPress={() => {
                                                        openFilter(
                                                            {
                                                                kind: "mailbox",
                                                                accountId: account.id,
                                                                path: folder.path,
                                                                label: folder.displayName,
                                                            },
                                                            account.id,
                                                        );
                                                    }}
                                                >
                                                    <Ionicons
                                                        name={getMailboxIcon(folder)}
                                                        size={18}
                                                        color={accent}
                                                    />
                                                    <Text
                                                        numberOfLines={1}
                                                        className="flex-1 text-sm font-medium text-foreground"
                                                    >
                                                        {folder.displayName}
                                                    </Text>
                                                    {folder.unreadCount > 0 ? (
                                                        <Text className="text-xs font-semibold text-accent">
                                                            {String(folder.unreadCount)}
                                                        </Text>
                                                    ) : null}
                                                </Pressable>
                                            );
                                        })
                                    )}
                                </View>
                            ) : null}
                        </View>
                    );
                })}
            </View>
        </ScrollView>
    );
}

export default FoldersScreen;
