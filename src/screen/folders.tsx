/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { useScrollToTop } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Accordion, ListGroup, Separator, useThemeColor } from "heroui-native";
import { useAtomValue } from "jotai";
import { Fragment, useMemo, useRef, useState } from "react";
import type { ComponentProps, ReactElement } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    accountsAtom,
    draftsAtom,
    getAccountDisplayColor,
    mailFoldersAtom,
    mailMessagesAtom,
} from "@/src/state";
import type { FolderFilter, StoredMailFolder } from "@/src/state";

import type { FoldersStackParamList } from "@/src/screen/types";

type IoniconName = ComponentProps<typeof Ionicons>["name"];
type FoldersScreenProps = NativeStackScreenProps<FoldersStackParamList, "foldersList">;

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

export default function FoldersScreen({ navigation }: FoldersScreenProps): ReactElement {
    const insets = useSafeAreaInsets();
    const scrollRef = useRef<ScrollViewInstance>(null);
    useScrollToTop(scrollRef);

    const accounts = useAtomValue(accountsAtom);
    const folders = useAtomValue(mailFoldersAtom);
    const messages = useAtomValue(mailMessagesAtom);
    const drafts = useAtomValue(draftsAtom);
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
        const existingDrafts = counts.get("drafts");
        const draftBase = existingDrafts !== undefined ? existingDrafts : 0;
        const unsyncedLocalDrafts = drafts.filter((draft) => draft.remoteUid === null).length;
        counts.set("drafts", draftBase + unsyncedLocalDrafts);
        return counts;
    }, [drafts, folders, messages]);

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

    function openFolder(filter: FolderFilter, accountId: string | null, title: string): void {
        navigation.navigate("folderMessages", { filter, accountId, title });
    }

    const headerTopPadding = Math.max(insets.top, 12);

    return (
        <View className="flex-1 bg-background" style={{ paddingTop: headerTopPadding }}>
            <ScrollView
                ref={scrollRef}
                className="flex-1"
                contentContainerClassName="gap-5 px-4 pb-8"
            >
                <View className="gap-1 pt-2">
                    <Text className="text-3xl font-bold text-foreground">Folders</Text>
                    <Text className="font-normal text-sm text-accent">
                        {accounts.length === 1 ? accounts[0].label : "All accounts"}
                    </Text>
                </View>

                <ListGroup variant="default">
                    {COMBINED_FOLDERS.map((row, index) => {
                        const count = combinedCounts.get(row.special);
                        const badgeCount = count !== undefined ? count : 0;
                        const isLast = index === COMBINED_FOLDERS.length - 1;

                        return (
                            <Fragment key={row.special}>
                                <ListGroup.Item
                                    onPress={() => {
                                        openFolder(
                                            { kind: "special", special: row.special },
                                            null,
                                            row.label,
                                        );
                                    }}
                                >
                                    <ListGroup.ItemPrefix>
                                        <Ionicons name={row.icon} size={20} color={foreground} />
                                    </ListGroup.ItemPrefix>
                                    <ListGroup.ItemContent>
                                        <ListGroup.ItemTitle>{row.label}</ListGroup.ItemTitle>
                                        <ListGroup.ItemDescription>
                                            Combined
                                        </ListGroup.ItemDescription>
                                    </ListGroup.ItemContent>
                                    <ListGroup.ItemSuffix className="flex-row items-center gap-2">
                                        {badgeCount > 0 ? (
                                            <Text className="text-sm font-semibold text-accent">
                                                {String(badgeCount)}
                                            </Text>
                                        ) : null}
                                        <Ionicons name="chevron-forward" size={16} color={muted} />
                                    </ListGroup.ItemSuffix>
                                </ListGroup.Item>
                                {isLast ? null : <Separator />}
                            </Fragment>
                        );
                    })}
                </ListGroup>

                <Accordion
                    variant="surface"
                    selectionMode="single"
                    isCollapsible
                    value={expandedAccountId !== null ? expandedAccountId : undefined}
                    onValueChange={(value: string | undefined) => {
                        setExpandedAccountId(value !== undefined ? value : null);
                    }}
                >
                    {accounts.map((account, index) => {
                        const badgeColor = getAccountDisplayColor(account, index);
                        const accountFolders = foldersByAccount.get(account.id);
                        const resolvedFolders = accountFolders !== undefined ? accountFolders : [];

                        return (
                            <Accordion.Item key={account.id} value={account.id}>
                                <Accordion.Trigger className="px-4 py-3.5">
                                    <View className="flex-1 flex-row items-center gap-3">
                                        <View
                                            className="h-2.5 w-2.5 rounded-full"
                                            style={{ backgroundColor: badgeColor }}
                                        />
                                        <View className="flex-1">
                                            <Text className="text-base font-medium text-foreground">
                                                {account.label} folders
                                            </Text>
                                            <Text className="font-normal text-xs text-muted">
                                                {resolvedFolders.length === 0
                                                    ? "Sync to load mailboxes"
                                                    : `${String(resolvedFolders.length)} mailboxes`}
                                            </Text>
                                        </View>
                                    </View>
                                    <Accordion.Indicator iconProps={{ size: 16, color: muted }} />
                                </Accordion.Trigger>
                                <Accordion.Content className="px-0 pt-0 pb-2">
                                    {resolvedFolders.length === 0 ? (
                                        <Text className="font-normal px-4 py-2 text-sm text-muted">
                                            No mailboxes synced yet. Pull down on Mail to sync.
                                        </Text>
                                    ) : (
                                        <View className="gap-0">
                                            {resolvedFolders.map((folder, folderIndex) => {
                                                const isLastFolder =
                                                    folderIndex === resolvedFolders.length - 1;
                                                return (
                                                    <Fragment key={folder.path}>
                                                        <Pressable
                                                            className="flex-row items-center gap-3 px-5 py-3 active:bg-surface-secondary"
                                                            onPress={() => {
                                                                openFolder(
                                                                    {
                                                                        kind: "mailbox",
                                                                        accountId: account.id,
                                                                        path: folder.path,
                                                                        label: folder.displayName,
                                                                    },
                                                                    account.id,
                                                                    folder.displayName,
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
                                                            <Ionicons
                                                                name="chevron-forward"
                                                                size={14}
                                                                color={muted}
                                                            />
                                                        </Pressable>
                                                        {isLastFolder ? null : (
                                                            <Separator className="mx-5" />
                                                        )}
                                                    </Fragment>
                                                );
                                            })}
                                        </View>
                                    )}
                                </Accordion.Content>
                            </Accordion.Item>
                        );
                    })}
                </Accordion>
            </ScrollView>
        </View>
    );
}
