/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { File, Paths } from "expo-file-system";
import { isAvailableAsync, shareAsync } from "expo-sharing";
import { ListGroup, Separator, Spinner, useThemeColor, useToast } from "heroui-native";
import { Fragment, useState } from "react";
import type { ComponentProps, ReactElement } from "react";
import { Text, View } from "react-native";

import { decodeBase64ToUint8Array } from "@/src/mail";
import type { ParsedAttachment } from "@/src/mail";
import { logError } from "@/src/utils";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

export interface AttachmentListProps {
    attachments: ReadonlyArray<ParsedAttachment>;
}

function formatFileSize(bytes: number): string {
    if (bytes < 1024) {
        return `${String(bytes)} B`;
    }

    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getAttachmentIcon(mimeType: string): IoniconName {
    const lower = mimeType.toLowerCase();

    if (lower.startsWith("image/")) {
        return "image-outline";
    }

    if (lower.includes("pdf")) {
        return "document-text-outline";
    }

    if (lower.includes("pgp")) {
        return "key-outline";
    }

    if (lower.startsWith("text/calendar")) {
        return "calendar-outline";
    }

    return "attach-outline";
}

function sanitizeFilename(name: string): string {
    return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function AttachmentList({ attachments }: AttachmentListProps): ReactElement | null {
    const { toast } = useToast();
    const [busyId, setBusyId] = useState<string | null>(null);
    const [accent, muted] = useThemeColor(["accent", "muted"]);

    if (attachments.length === 0) {
        return null;
    }

    async function handleOpenAttachment(attachment: ParsedAttachment): Promise<void> {
        setBusyId(attachment.id);

        try {
            const safeName = sanitizeFilename(attachment.filename);
            const targetFile = new File(Paths.cache, safeName);
            const bytes = decodeBase64ToUint8Array(attachment.contentBase64);
            await targetFile.write(bytes);

            const canShare = await isAvailableAsync();

            if (!canShare) {
                toast.show({
                    variant: "warning",
                    label: "Sharing unavailable",
                    description: `Saved ${attachment.filename} to the app cache.`,
                    actionLabel: "Close",
                    onActionPress: ({ hide }) => {
                        hide();
                    },
                });
                return;
            }

            await shareAsync(targetFile.uri, {
                mimeType: attachment.mimeType,
                dialogTitle: attachment.filename,
            });
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("attachments", `Failed sharing ${attachment.filename}`, details);
            toast.show({
                variant: "danger",
                label: "Could not open attachment",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setBusyId(null);
        }
    }

    return (
        <View className="gap-2 px-4 py-3">
            <Text className="text-xs font-semibold tracking-wider text-muted uppercase">
                Attachments ({String(attachments.length)})
            </Text>
            <ListGroup variant="default">
                {attachments.map((attachment, index) => {
                    const isLast = index === attachments.length - 1;
                    const isBusy = busyId === attachment.id;

                    return (
                        <Fragment key={attachment.id}>
                            <ListGroup.Item
                                disabled={isBusy}
                                onPress={() => {
                                    void handleOpenAttachment(attachment);
                                }}
                            >
                                <ListGroup.ItemPrefix>
                                    <Ionicons
                                        name={getAttachmentIcon(attachment.mimeType)}
                                        size={20}
                                        color={accent}
                                    />
                                </ListGroup.ItemPrefix>
                                <ListGroup.ItemContent>
                                    <ListGroup.ItemTitle numberOfLines={1}>
                                        {attachment.filename}
                                    </ListGroup.ItemTitle>
                                    <ListGroup.ItemDescription>
                                        {formatFileSize(attachment.sizeBytes)}
                                    </ListGroup.ItemDescription>
                                </ListGroup.ItemContent>
                                <ListGroup.ItemSuffix>
                                    {isBusy ? (
                                        <Spinner size="sm" color={accent} />
                                    ) : (
                                        <Ionicons name="share-outline" size={16} color={muted} />
                                    )}
                                </ListGroup.ItemSuffix>
                            </ListGroup.Item>
                            {isLast ? null : <Separator />}
                        </Fragment>
                    );
                })}
            </ListGroup>
        </View>
    );
}

export default AttachmentList;
