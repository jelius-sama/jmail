/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { useThemeColor } from "heroui-native";
import type { ReactElement } from "react";
import { Pressable, Text, View } from "react-native";

import type { StoredMailMessage } from "@/src/state";

export interface MessageRowProps {
    message: StoredMailMessage;
    accountColor: string;
    nowMs: number;
    threadCount: number;
    hasUnread: boolean;
    hasFlagged: boolean;
    hasAttachment: boolean;
    onPress: (message: StoredMailMessage) => void;
    onLongPress: (message: StoredMailMessage) => void;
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
    onLongPress,
}: MessageRowProps): ReactElement {
    const [warning, muted] = useThemeColor(["warning", "muted"]);
    const senderLabel =
        message.fromName !== null && message.fromName.trim().length > 0
            ? message.fromName
            : message.fromAddress;
    const initials = getInitials(message.fromName, message.fromAddress);
    const timestamp = formatMessageTimestamp(message.dateMs, nowMs);

    return (
        <Pressable
            delayLongPress={350}
            className="flex-row items-center gap-3 border-b border-border bg-background px-4 py-3 active:bg-surface"
            onPress={() => {
                onPress(message);
            }}
            onLongPress={() => {
                onLongPress(message);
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
    );
}

export default MessageRow;
