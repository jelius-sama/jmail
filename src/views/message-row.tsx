/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { Menu, Separator, useThemeColor } from "heroui-native";
import type { MenuTriggerRef } from "heroui-native";
import { useRef } from "react";
import type { ComponentProps, ReactElement } from "react";
import { Pressable, Text, View } from "react-native";

import type { StoredMailMessage } from "@/src/state";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

export type MessageQuickAction =
    | "toggle-read"
    | "toggle-star"
    | "archive"
    | "unarchive"
    | "restore"
    | "delete"
    | "delete-forever";

interface ActionItemConfig {
    id: MessageQuickAction;
    label: string;
    icon: IoniconName;
    destructive: boolean;
}

export interface MessageRowProps {
    message: StoredMailMessage;
    accountColor: string;
    nowMs: number;
    threadCount: number;
    hasUnread: boolean;
    hasFlagged: boolean;
    hasAttachment: boolean;
    onPress: (message: StoredMailMessage) => void;
    onAction: (action: MessageQuickAction, message: StoredMailMessage) => void;
}

function buildQuickActions(message: StoredMailMessage): Array<ActionItemConfig> {
    const isInArchive = message.folderSpecialUse === "archive";
    const isInTrash = message.folderSpecialUse === "trash";
    const actions: Array<ActionItemConfig> = [
        {
            id: "toggle-read",
            label: message.isSeen ? "Mark as unread" : "Mark as read",
            icon: message.isSeen ? "mail-unread-outline" : "mail-open-outline",
            destructive: false,
        },
        {
            id: "toggle-star",
            label: message.isFlagged ? "Remove star" : "Star message",
            icon: message.isFlagged ? "star" : "star-outline",
            destructive: false,
        },
    ];

    if (isInArchive) {
        actions.push({
            id: "unarchive",
            label: "Unarchive",
            icon: "arrow-up-circle-outline",
            destructive: false,
        });
    } else if (isInTrash) {
        actions.push({
            id: "restore",
            label: "Restore to Inbox",
            icon: "return-up-back-outline",
            destructive: false,
        });
    } else {
        actions.push({
            id: "archive",
            label: "Archive",
            icon: "archive-outline",
            destructive: false,
        });
    }

    actions.push({
        id: isInTrash ? "delete-forever" : "delete",
        label: isInTrash ? "Delete forever" : "Delete",
        icon: "trash-outline",
        destructive: true,
    });

    return actions;
}

function getInitials(name: string | null, address: string): string {
    const source = name !== null && name.trim().length > 0 ? name.trim() : address.trim();
    const parts = source
        .replace(/[<>"']/g, "")
        .split(/[\s._-]+/)
        .filter((part) => part.length > 0);

    if (parts.length === 0) {
        return "?";
    }

    if (parts.length === 1) {
        return parts[0].slice(0, 2).toUpperCase();
    }

    return `${parts[0].charAt(0)}${parts[1].charAt(0)}`.toUpperCase();
}

function formatMessageTimestamp(dateMs: number, nowMs: number): string {
    const messageDate = new Date(dateMs);
    const nowDate = new Date(nowMs);
    const isSameDay =
        messageDate.getFullYear() === nowDate.getFullYear() &&
        messageDate.getMonth() === nowDate.getMonth() &&
        messageDate.getDate() === nowDate.getDate();

    if (isSameDay) {
        return messageDate.toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
        });
    }

    const diffMs = nowMs - dateMs;
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

    if (diffMs >= 0 && diffMs < sevenDaysMs) {
        return messageDate.toLocaleDateString([], { weekday: "short" });
    }

    return messageDate.toLocaleDateString([], {
        month: "short",
        day: "numeric",
    });
}

export function MessageRow({
    message,
    accountColor,
    nowMs,
    threadCount,
    hasUnread,
    hasFlagged,
    hasAttachment,
    onPress,
    onAction,
}: MessageRowProps): ReactElement {
    const menuTriggerRef = useRef<MenuTriggerRef | null>(null);
    const [foreground, danger, warning, muted] = useThemeColor([
        "foreground",
        "danger",
        "warning",
        "muted",
    ]);
    const senderLabel =
        message.fromName !== null && message.fromName.trim().length > 0
            ? message.fromName
            : message.fromAddress;
    const initials = getInitials(message.fromName, message.fromAddress);
    const timestamp = formatMessageTimestamp(message.dateMs, nowMs);
    const actions = buildQuickActions(message);
    const standardActions = actions.filter((item) => !item.destructive);
    const destructiveActions = actions.filter((item) => item.destructive);

    return (
        <Menu presentation="popover">
            <View className="relative">
                <Menu.Trigger ref={menuTriggerRef} asChild>
                    <Pressable pointerEvents="none" className="absolute inset-0" />
                </Menu.Trigger>

                <Pressable
                    delayLongPress={320}
                    className="flex-row items-center gap-3 border-b border-border bg-background px-4 py-3 active:bg-surface"
                    onPress={() => {
                        onPress(message);
                    }}
                    onLongPress={() => {
                        if (menuTriggerRef.current !== null) {
                            menuTriggerRef.current.open();
                        }
                    }}
                >
                    <View
                        className={
                            hasUnread
                                ? "absolute top-2 bottom-2 left-0 w-1 rounded-r-full bg-accent"
                                : "hidden"
                        }
                    />

                    <View className="relative h-11 w-11 items-center justify-center rounded-full bg-surface-secondary">
                        <Text className="text-sm font-semibold text-foreground">{initials}</Text>
                        <View
                            className="absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-background"
                            style={{ backgroundColor: accountColor }}
                        />
                    </View>

                    <View className="flex-1 gap-0.5">
                        <View className="flex-row items-center justify-between gap-2">
                            <Text
                                numberOfLines={1}
                                className={
                                    hasUnread
                                        ? "flex-1 text-base font-semibold text-foreground"
                                        : "flex-1 text-base font-normal text-foreground"
                                }
                            >
                                {senderLabel}
                            </Text>
                            <View className="flex-row items-center gap-1.5">
                                {threadCount > 1 ? (
                                    <View className="rounded-full bg-surface-secondary px-1.5 py-0.5">
                                        <Text className="text-xs font-semibold text-muted">
                                            {String(threadCount)}
                                        </Text>
                                    </View>
                                ) : null}
                                <Text
                                    className={
                                        hasUnread
                                            ? "text-xs font-semibold text-accent"
                                            : "text-xs font-normal text-muted"
                                    }
                                >
                                    {timestamp}
                                </Text>
                            </View>
                        </View>

                        <View className="flex-row items-center gap-1.5">
                            <Text
                                numberOfLines={1}
                                className={
                                    hasUnread
                                        ? "flex-1 text-sm font-medium text-foreground"
                                        : "flex-1 text-sm font-normal text-muted"
                                }
                            >
                                {message.subject}
                            </Text>
                            {hasAttachment ? (
                                <Ionicons name="attach-outline" size={14} color={muted} />
                            ) : null}
                            {hasFlagged ? <Ionicons name="star" size={13} color={warning} /> : null}
                        </View>

                        {message.snippet.length > 0 ? (
                            <Text numberOfLines={1} className="text-xs text-muted">
                                {message.snippet}
                            </Text>
                        ) : null}
                    </View>
                </Pressable>
            </View>

            <Menu.Portal>
                <Menu.Overlay className="bg-black/35" />
                <Menu.Content
                    presentation="popover"
                    placement="bottom"
                    align="start"
                    offset={4}
                    alignOffset={16}
                    width={236}
                    className="rounded-2xl py-1.5"
                >
                    {standardActions.map((item) => {
                        const iconColor =
                            item.id === "toggle-star" && message.isFlagged ? warning : foreground;
                        return (
                            <Menu.Item
                                key={item.id}
                                className="flex-row items-center gap-3 px-4 py-2.5"
                                onPress={() => {
                                    onAction(item.id, message);
                                }}
                            >
                                <Ionicons name={item.icon} size={18} color={iconColor} />
                                <Menu.ItemTitle className="flex-1 text-sm font-medium">
                                    {item.label}
                                </Menu.ItemTitle>
                            </Menu.Item>
                        );
                    })}

                    <Separator className="my-1" />

                    {destructiveActions.map((item) => (
                        <Menu.Item
                            key={item.id}
                            variant="danger"
                            className="flex-row items-center gap-3 px-4 py-2.5"
                            onPress={() => {
                                onAction(item.id, message);
                            }}
                        >
                            <Ionicons name={item.icon} size={18} color={danger} />
                            <Menu.ItemTitle className="flex-1 text-sm font-medium">
                                {item.label}
                            </Menu.ItemTitle>
                        </Menu.Item>
                    ))}
                </Menu.Content>
            </Menu.Portal>
        </Menu>
    );
}

export default MessageRow;
