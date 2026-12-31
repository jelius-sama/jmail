/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, Card, Chip, Separator, Spinner, useThemeColor, useToast } from "heroui-native";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo, useState } from "react";
import type { ReactElement } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { PgpVerificationResult } from "@/src/mail";
import {
    accountsAtom,
    archiveMessageAction,
    deleteMessageAction,
    getAccountBadgeColor,
    loadMessageBody,
    lookupSenderWkdKeyAction,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSettingsAtom,
    setMessageFlagsAction,
    verifyMessagePgpAction,
} from "@/src/state";
import type { StoredMessageBody, StoredWkdKey } from "@/src/state";
import { logError } from "@/src/utils";
import {
    AttachmentList,
    CalendarInviteCard,
    ColorizedEmailBody,
    HtmlEmailBody,
    PgpStatusBanner,
} from "@/src/views";

import type { FoldersStackParamList, MailStackParamList } from "./types";

type MessageScreenProps =
    | NativeStackScreenProps<MailStackParamList, "message">
    | NativeStackScreenProps<FoldersStackParamList, "message">;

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

function formatFullDate(dateMs: number): string {
    return new Date(dateMs).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

export function MessageScreen({ navigation, route }: MessageScreenProps): ReactElement {
    const { messageId } = route.params;
    const insets = useSafeAreaInsets();
    const { toast } = useToast();
    const accounts = useAtomValue(accountsAtom);
    const folders = useAtomValue(mailFoldersAtom);
    const messages = useAtomValue(mailMessagesAtom);
    const mailSettings = useAtomValue(mailSettingsAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);

    const [body, setBody] = useState<StoredMessageBody | null>(null);
    const [isRetryingBody, setIsRetryingBody] = useState<boolean>(false);
    const [bodyError, setBodyError] = useState<string | null>(null);
    const [renderMode, setRenderMode] = useState<"html" | "plain">("html");
    const [showFullHeaders, setShowFullHeaders] = useState<boolean>(false);
    const [isActionBusy, setIsActionBusy] = useState<boolean>(false);

    const [isManualWkdCheck, setIsManualWkdCheck] = useState<boolean>(false);
    const [pgpVerification, setPgpVerification] = useState<PgpVerificationResult | null>(null);
    const [discoveredWkdKey, setDiscoveredWkdKey] = useState<StoredWkdKey | null>(null);

    const [accent, accentForeground, danger, foreground, muted, warning] = useThemeColor([
        "accent",
        "accent-foreground",
        "danger",
        "foreground",
        "muted",
        "warning",
    ]);

    const message = useMemo(() => {
        const found = messages.find((entry) => entry.id === messageId);
        return found !== undefined ? found : null;
    }, [messageId, messages]);

    const accountIndex = useMemo(() => {
        if (message === null) {
            return -1;
        }

        return accounts.findIndex((entry) => entry.id === message.accountId);
    }, [accounts, message]);

    const account = accountIndex >= 0 ? accounts[accountIndex] : null;
    const accountColor = accountIndex >= 0 ? getAccountBadgeColor(accountIndex) : accent;

    function handleCacheUpdated(nextFolders: typeof folders, nextMessages: typeof messages): void {
        setFolders(nextFolders);
        setMessages(nextMessages);
    }

    function fetchBody(forceRefresh: boolean): void {
        if (account === null || message === null) {
            return;
        }

        setIsRetryingBody(true);
        setBodyError(null);

        void loadMessageBody(account, message, forceRefresh, handleCacheUpdated)
            .then(function onLoaded(loaded): void {
                setBody(loaded);

                if (loaded.htmlBody === null) {
                    setRenderMode("plain");
                }
            })
            .catch(function onError(error: unknown): void {
                const details = error instanceof Error ? error.message : String(error);
                setBodyError(details);
                logError("message", `Failed loading message ${messageId}`, details);
            })
            .finally(function onDone(): void {
                setIsRetryingBody(false);
            });
    }

    useEffect(() => {
        if (account === null || message === null) {
            return;
        }

        let cancelled = false;

        void loadMessageBody(account, message, false, function update(nextFolders, nextMessages) {
            if (!cancelled) {
                setFolders(nextFolders);
                setMessages(nextMessages);
            }
        })
            .then(function onLoaded(loaded): void {
                if (cancelled) {
                    return;
                }

                setBody(loaded);

                if (loaded.htmlBody === null) {
                    setRenderMode("plain");
                }
            })
            .catch(function onError(error: unknown): void {
                if (cancelled) {
                    return;
                }

                const details = error instanceof Error ? error.message : String(error);
                setBodyError(details);
                logError("message", `Failed loading message ${messageId}`, details);
            });

        // Mark unread messages as read once opened.
        if (!message.isSeen) {
            void setMessageFlagsAction(
                account,
                message,
                { seen: true, flagged: null },
                function update(nextFolders, nextMessages) {
                    if (!cancelled) {
                        setFolders(nextFolders);
                        setMessages(nextMessages);
                    }
                },
            ).catch(function ignoreSeenError(error: unknown): void {
                const details = error instanceof Error ? error.message : String(error);
                logError("message", "Failed auto-marking message as read", details);
            });
        }

        return function cleanup(): void {
            cancelled = true;
        };
        // Load body once per messageId mount; flag updates shouldn't re-trigger body fetches.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [messageId]);

    // Automatically verify OpenPGP-signed messages via WKD once the body loads.
    useEffect(() => {
        if (body === null || message === null || body.pgpSigned === null) {
            return;
        }

        let cancelled = false;

        void verifyMessagePgpAction(message.fromAddress, body.pgpSigned, false).then(
            function onVerified(result): void {
                if (!cancelled) {
                    setPgpVerification(result);
                }
            },
        );

        return function cleanup(): void {
            cancelled = true;
        };
    }, [body, message]);

    const isLoadingBody = isRetryingBody || (body === null && bodyError === null);
    const isAutoCheckingPgp = body !== null && body.pgpSigned !== null && pgpVerification === null;
    const isCheckingPgp = isManualWkdCheck || isAutoCheckingPgp;

    function handleCheckWkd(): void {
        if (message === null || isCheckingPgp) {
            return;
        }

        setIsManualWkdCheck(true);

        if (body !== null && body.pgpSigned !== null) {
            void verifyMessagePgpAction(message.fromAddress, body.pgpSigned, true)
                .then(function onVerified(result): void {
                    setPgpVerification(result);
                })
                .finally(function onDone(): void {
                    setIsManualWkdCheck(false);
                });
            return;
        }

        void lookupSenderWkdKeyAction(message.fromAddress, true)
            .then(function onKey(found): void {
                setDiscoveredWkdKey(found);

                if (found === null) {
                    toast.show({
                        variant: "default",
                        label: "No WKD key found",
                        description: `No OpenPGP key published for ${message.fromAddress}.`,
                        actionLabel: "Close",
                        onActionPress: ({ hide }) => {
                            hide();
                        },
                    });
                }
            })
            .finally(function onDone(): void {
                setIsManualWkdCheck(false);
            });
    }

    async function handleToggleFlagged(): Promise<void> {
        if (account === null || message === null || isActionBusy) {
            return;
        }

        setIsActionBusy(true);

        try {
            await setMessageFlagsAction(
                account,
                message,
                { seen: null, flagged: !message.isFlagged },
                handleCacheUpdated,
            );
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            toast.show({
                variant: "danger",
                label: "Could not update star",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsActionBusy(false);
        }
    }

    async function handleToggleRead(): Promise<void> {
        if (account === null || message === null || isActionBusy) {
            return;
        }

        setIsActionBusy(true);

        try {
            const nextSeen = !message.isSeen;
            await setMessageFlagsAction(
                account,
                message,
                { seen: nextSeen, flagged: null },
                handleCacheUpdated,
            );

            if (!nextSeen) {
                navigation.goBack();
            }
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            toast.show({
                variant: "danger",
                label: "Could not update read state",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsActionBusy(false);
        }
    }

    async function handleArchive(): Promise<void> {
        if (account === null || message === null || isActionBusy) {
            return;
        }

        setIsActionBusy(true);

        try {
            const targetName = await archiveMessageAction(
                account,
                folders,
                message,
                handleCacheUpdated,
            );
            toast.show({
                variant: "success",
                label: "Archived",
                description: `Moved to ${targetName}.`,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            navigation.goBack();
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            toast.show({
                variant: "danger",
                label: "Could not archive message",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsActionBusy(false);
        }
    }

    async function handleDelete(): Promise<void> {
        if (account === null || message === null || isActionBusy) {
            return;
        }

        setIsActionBusy(true);

        try {
            const movedToTrash = await deleteMessageAction(
                account,
                folders,
                message,
                handleCacheUpdated,
            );
            toast.show({
                variant: "default",
                label: movedToTrash ? "Moved to Trash" : "Deleted",
                description: movedToTrash
                    ? "Message moved to Trash."
                    : "Message permanently removed.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            navigation.goBack();
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            toast.show({
                variant: "danger",
                label: "Could not delete message",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsActionBusy(false);
        }
    }

    function handleComposeStub(action: "Reply" | "Forward"): void {
        toast.show({
            variant: "default",
            label: action,
            description: "Message composer is coming in the next update.",
            actionLabel: "Close",
            onActionPress: ({ hide }) => {
                hide();
            },
        });
    }

    if (message === null || account === null) {
        return (
            <View className="flex-1 items-center justify-center gap-3 bg-background px-6">
                <Ionicons name="mail-outline" size={32} color={muted} />
                <Text className="text-center text-base font-semibold text-foreground">
                    Message not found
                </Text>
                <Button
                    variant="secondary"
                    onPress={() => {
                        navigation.goBack();
                    }}
                >
                    <Button.Label>Go back</Button.Label>
                </Button>
            </View>
        );
    }

    const senderLabel =
        message.fromName !== null && message.fromName.trim().length > 0
            ? message.fromName
            : message.fromAddress;
    const initials = getInitials(message.fromName, message.fromAddress);
    const hasBothFormats = body !== null && body.htmlBody !== null && body.textBody !== null;
    const colorizePlain = mailSettings.mimeFilters.textPlain === "colorize";
    const colorizeDsn = mailSettings.mimeFilters.messageDeliveryStatus === "colorize";
    const colorizeRfc822 = mailSettings.mimeFilters.messageRfc822 === "colorize";
    const renderCalendar = mailSettings.mimeFilters.textCalendar === "calendar";
    const bottomPadding = Math.max(insets.bottom, 12);

    return (
        <View className="flex-1 bg-background">
            <View className="flex-row items-center justify-end gap-1 border-b border-border px-3 py-1.5">
                <Pressable
                    accessibilityLabel={message.isFlagged ? "Remove star" : "Star message"}
                    disabled={isActionBusy}
                    className="rounded-full p-2 active:bg-surface"
                    onPress={() => {
                        void handleToggleFlagged();
                    }}
                >
                    <Ionicons
                        name={message.isFlagged ? "star" : "star-outline"}
                        size={20}
                        color={message.isFlagged ? warning : foreground}
                    />
                </Pressable>
                <Pressable
                    accessibilityLabel={message.isSeen ? "Mark as unread" : "Mark as read"}
                    disabled={isActionBusy}
                    className="rounded-full p-2 active:bg-surface"
                    onPress={() => {
                        void handleToggleRead();
                    }}
                >
                    <Ionicons
                        name={message.isSeen ? "mail-unread-outline" : "mail-open-outline"}
                        size={20}
                        color={foreground}
                    />
                </Pressable>
                <Pressable
                    accessibilityLabel="Archive message"
                    disabled={isActionBusy}
                    className="rounded-full p-2 active:bg-surface"
                    onPress={() => {
                        void handleArchive();
                    }}
                >
                    <Ionicons name="archive-outline" size={20} color={foreground} />
                </Pressable>
                <Pressable
                    accessibilityLabel="Delete message"
                    disabled={isActionBusy}
                    className="rounded-full p-2 active:bg-surface"
                    onPress={() => {
                        void handleDelete();
                    }}
                >
                    <Ionicons name="trash-outline" size={20} color={danger} />
                </Pressable>
            </View>

            <ScrollView className="flex-1" contentContainerClassName="pb-6">
                <View className="gap-3 px-4 pt-4 pb-3">
                    <Text selectable className="text-2xl font-bold text-foreground">
                        {message.subject}
                    </Text>

                    <Pressable
                        className="flex-row items-start gap-3"
                        onPress={() => {
                            setShowFullHeaders(!showFullHeaders);
                        }}
                    >
                        <View className="relative h-10 w-10 items-center justify-center rounded-full bg-surface-secondary">
                            <Text className="text-sm font-semibold text-foreground">
                                {initials}
                            </Text>
                            <View
                                className="absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-background"
                                style={{ backgroundColor: accountColor }}
                            />
                        </View>
                        <View className="flex-1 gap-0.5">
                            <View className="flex-row items-center justify-between gap-2">
                                <Text
                                    numberOfLines={1}
                                    className="flex-1 text-base font-semibold text-foreground"
                                >
                                    {senderLabel}
                                </Text>
                                <Text className="text-xs text-muted">
                                    {formatFullDate(message.dateMs)}
                                </Text>
                            </View>
                            <Text numberOfLines={1} className="text-xs text-muted">
                                To:{" "}
                                {message.toAddresses.length > 0
                                    ? message.toAddresses
                                    : account.email}
                            </Text>
                        </View>
                        <Ionicons
                            name={showFullHeaders ? "chevron-up" : "chevron-down"}
                            size={16}
                            color={muted}
                        />
                    </Pressable>

                    {showFullHeaders ? (
                        <Card>
                            <Card.Body className="gap-1.5 py-2.5">
                                <Text selectable className="text-xs text-muted">
                                    From:{" "}
                                    {body !== null && body.fromHeader.length > 0
                                        ? body.fromHeader
                                        : message.fromAddress}
                                </Text>
                                <Text selectable className="text-xs text-muted">
                                    To:{" "}
                                    {body !== null && body.toHeader.length > 0
                                        ? body.toHeader
                                        : message.toAddresses}
                                </Text>
                                {body !== null && body.ccHeader !== null ? (
                                    <Text selectable className="text-xs text-muted">
                                        Cc: {body.ccHeader}
                                    </Text>
                                ) : null}
                                {body !== null && body.replyToHeader !== null ? (
                                    <Text selectable className="text-xs text-muted">
                                        Reply-To: {body.replyToHeader}
                                    </Text>
                                ) : null}
                                <Text selectable className="text-xs text-muted">
                                    Folder: {message.folderPath}
                                </Text>
                            </Card.Body>
                        </Card>
                    ) : null}
                </View>

                <Separator />

                {body !== null ? (
                    <PgpStatusBanner
                        isSigned={body.pgpSigned !== null}
                        isChecking={isCheckingPgp}
                        verification={pgpVerification}
                        discoveredWkdKey={discoveredWkdKey}
                        onCheckWkd={handleCheckWkd}
                    />
                ) : null}

                {hasBothFormats ? (
                    <View className="flex-row gap-2 px-4 pt-3">
                        <Chip
                            size="sm"
                            variant={renderMode === "html" ? "primary" : "secondary"}
                            color={renderMode === "html" ? "accent" : "default"}
                            onPress={() => {
                                setRenderMode("html");
                            }}
                        >
                            <Chip.Label>HTML</Chip.Label>
                        </Chip>
                        <Chip
                            size="sm"
                            variant={renderMode === "plain" ? "primary" : "secondary"}
                            color={renderMode === "plain" ? "accent" : "default"}
                            onPress={() => {
                                setRenderMode("plain");
                            }}
                        >
                            <Chip.Label>Plain text</Chip.Label>
                        </Chip>
                    </View>
                ) : null}

                {isLoadingBody ? (
                    <View className="items-center gap-3 py-16">
                        <Spinner size="md" color={accent} />
                        <Text className="text-sm text-muted">Loading message...</Text>
                    </View>
                ) : bodyError !== null ? (
                    <View className="items-center gap-3 px-6 py-12">
                        <Ionicons name="alert-circle-outline" size={28} color={danger} />
                        <Text className="text-center text-base font-semibold text-foreground">
                            Could not load message
                        </Text>
                        <Text className="text-center text-sm text-muted">{bodyError}</Text>
                        <Button
                            size="sm"
                            variant="secondary"
                            onPress={() => {
                                fetchBody(true);
                            }}
                        >
                            <Ionicons name="refresh-outline" size={16} color={foreground} />
                            <Button.Label>Retry</Button.Label>
                        </Button>
                    </View>
                ) : body !== null ? (
                    <View className="pt-1">
                        {body.calendarEvent !== null && renderCalendar ? (
                            <CalendarInviteCard event={body.calendarEvent} />
                        ) : null}

                        {renderMode === "html" && body.htmlBody !== null ? (
                            <HtmlEmailBody
                                html={body.htmlBody}
                                hasRemoteImages={body.hasRemoteImages}
                                inlineCidDataUrls={body.inlineCidDataUrls}
                            />
                        ) : body.textBody !== null ? (
                            <ColorizedEmailBody body={body.textBody} colorize={colorizePlain} />
                        ) : (
                            <Text className="px-4 py-6 text-sm text-muted">
                                This message has no displayable body.
                            </Text>
                        )}

                        {body.deliveryStatus !== null ? (
                            <Card className="mx-4 my-2">
                                <Card.Header>
                                    <Card.Title>Delivery status</Card.Title>
                                </Card.Header>
                                <Card.Body className="pt-2">
                                    <ColorizedEmailBody
                                        body={body.deliveryStatus}
                                        colorize={colorizeDsn}
                                    />
                                </Card.Body>
                            </Card>
                        ) : null}

                        {body.rfc822Summary !== null ? (
                            <Card className="mx-4 my-2">
                                <Card.Header>
                                    <Card.Title>Attached message</Card.Title>
                                </Card.Header>
                                <Card.Body className="pt-2">
                                    <ColorizedEmailBody
                                        body={body.rfc822Summary}
                                        colorize={colorizeRfc822}
                                    />
                                </Card.Body>
                            </Card>
                        ) : null}

                        <AttachmentList attachments={body.attachments} />
                    </View>
                ) : null}
            </ScrollView>

            <View
                className="flex-row gap-3 border-t border-border bg-background px-4 pt-3"
                style={{ paddingBottom: bottomPadding }}
            >
                <Button
                    className="flex-1"
                    onPress={() => {
                        handleComposeStub("Reply");
                    }}
                >
                    <Ionicons name="arrow-undo-outline" size={18} color={accentForeground} />
                    <Button.Label>Reply</Button.Label>
                </Button>
                <Button
                    variant="secondary"
                    className="flex-1"
                    onPress={() => {
                        handleComposeStub("Forward");
                    }}
                >
                    <Ionicons name="arrow-redo-outline" size={18} color={foreground} />
                    <Button.Label>Forward</Button.Label>
                </Button>
            </View>
        </View>
    );
}

export default MessageScreen;
