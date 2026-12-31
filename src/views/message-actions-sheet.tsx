/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { BottomSheet, ListGroup, Separator, useThemeColor } from "heroui-native";
import type { BottomSheetRef } from "heroui-native";
import { Fragment } from "react";
import type { ComponentProps, ReactElement, RefObject } from "react";
import { Text, View } from "react-native";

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

export interface MessageActionsSheetProps {
    sheetRef: RefObject<BottomSheetRef | null>;
    message: StoredMailMessage | null;
    onAction: (action: MessageQuickAction, message: StoredMailMessage) => void;
}

interface ActionItemConfig {
    id: MessageQuickAction;
    label: string;
    description: string;
    icon: IoniconName;
    destructive: boolean;
}

function buildActions(message: StoredMailMessage): Array<ActionItemConfig> {
    const isInArchive = message.folderSpecialUse === "archive";
    const isInTrash = message.folderSpecialUse === "trash";
    const actions: Array<ActionItemConfig> = [
        {
            id: "toggle-read",
            label: message.isSeen ? "Mark as unread" : "Mark as read",
            description: message.isSeen
                ? "Highlight this message as unread"
                : "Clear unread status",
            icon: message.isSeen ? "mail-unread-outline" : "mail-open-outline",
            destructive: false,
        },
        {
            id: "toggle-star",
            label: message.isFlagged ? "Remove star" : "Star message",
            description: message.isFlagged ? "Remove from Starred" : "Save to Starred",
            icon: message.isFlagged ? "star" : "star-outline",
            destructive: false,
        },
    ];

    if (isInArchive) {
        actions.push({
            id: "unarchive",
            label: "Unarchive",
            description: "Move back to Inbox",
            icon: "arrow-up-circle-outline",
            destructive: false,
        });
    } else if (isInTrash) {
        actions.push({
            id: "restore",
            label: "Restore to Inbox",
            description: "Move out of Trash back to Inbox",
            icon: "return-up-back-outline",
            destructive: false,
        });
    } else {
        actions.push({
            id: "archive",
            label: "Archive",
            description: "Move out of Inbox into Archive",
            icon: "archive-outline",
            destructive: false,
        });
    }

    actions.push({
        id: isInTrash ? "delete-forever" : "delete",
        label: isInTrash ? "Delete forever" : "Delete",
        description: isInTrash ? "Permanently remove this message" : "Move this message to Trash",
        icon: "trash-outline",
        destructive: true,
    });

    return actions;
}

export function MessageActionsSheet({
    sheetRef,
    message,
    onAction,
}: MessageActionsSheetProps): ReactElement {
    const [foreground, danger, warning] = useThemeColor(["foreground", "danger", "warning"]);
    const actions = message !== null ? buildActions(message) : [];

    return (
        <BottomSheet ref={sheetRef} detents={["auto"]}>
            <BottomSheet.Content className="gap-3 px-4 pt-2 pb-6">
                {message !== null ? (
                    <>
                        <BottomSheet.Header className="gap-1 px-1">
                            <BottomSheet.Title numberOfLines={1}>
                                {message.subject}
                            </BottomSheet.Title>
                            <BottomSheet.Description numberOfLines={1}>
                                {message.fromName !== null && message.fromName.trim().length > 0
                                    ? message.fromName
                                    : message.fromAddress}
                            </BottomSheet.Description>
                        </BottomSheet.Header>

                        <ListGroup variant="default">
                            {actions.map((item, index) => {
                                const isLast = index === actions.length - 1;
                                const iconColor = item.destructive
                                    ? danger
                                    : item.id === "toggle-star" && message.isFlagged
                                      ? warning
                                      : foreground;

                                return (
                                    <Fragment key={item.id}>
                                        <ListGroup.Item
                                            onPress={() => {
                                                if (sheetRef.current !== null) {
                                                    void sheetRef.current.dismiss();
                                                }

                                                onAction(item.id, message);
                                            }}
                                        >
                                            <ListGroup.ItemPrefix>
                                                <Ionicons
                                                    name={item.icon}
                                                    size={20}
                                                    color={iconColor}
                                                />
                                            </ListGroup.ItemPrefix>
                                            <ListGroup.ItemContent>
                                                <ListGroup.ItemTitle
                                                    className={
                                                        item.destructive ? "text-danger" : ""
                                                    }
                                                >
                                                    {item.label}
                                                </ListGroup.ItemTitle>
                                                <ListGroup.ItemDescription>
                                                    {item.description}
                                                </ListGroup.ItemDescription>
                                            </ListGroup.ItemContent>
                                        </ListGroup.Item>
                                        {isLast ? null : <Separator />}
                                    </Fragment>
                                );
                            })}
                        </ListGroup>
                    </>
                ) : (
                    <View className="py-4">
                        <Text className="text-center text-sm text-muted">No message selected.</Text>
                    </View>
                )}
            </BottomSheet.Content>
        </BottomSheet>
    );
}

export default MessageActionsSheet;
