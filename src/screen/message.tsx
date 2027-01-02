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
import {
    Button,
    Card,
    Chip,
    Input,
    Separator,
    Spinner,
    Switch,
    useThemeColor,
    useToast,
} from "heroui-native";
import { useAtomValue, useSetAtom } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentProps, ReactElement } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { ScrollViewInstance } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    detectPgpEncryptedInMessage,
    findThreadMessagesForId,
    isPgpControlAttachment,
    stripHtmlToPlainText,
} from "@/src/mail";
import type { ParsedEmailContent, PgpDecryptStatus, PgpVerificationResult } from "@/src/mail";
import {
    accountsAtom,
    archiveMessageAction,
    decryptMessageAction,
    deleteMessageAction,
    dismissNotificationsForMessageIds,
    getAccountDisplayColor,
    loadMessageBody,
    lookupSenderWkdKeyAction,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSettingsAtom,
    moveMessageToInboxAction,
    setMessageFlagsAction,
    verifyMessagePgpAction,
} from "@/src/state";
import type {
    StoredAccount,
    StoredMailFolder,
    StoredMailMessage,
    StoredMessageBody,
    StoredWkdKey,
} from "@/src/state";
import { logError } from "@/src/utils";
import {
    AttachmentList,
    CalendarInviteCard,
    ColorizedEmailBody,
    HtmlEmailBody,
    PgpStatusBanner,
} from "@/src/views";

import type {
    FoldersStackParamList,
    MailStackParamList,
    RootStackParamList,
    SettingsStackParamList,
} from "@/src/screen/types";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

type MessageScreenProps =
    | NativeStackScreenProps<MailStackParamList, "message">
    | NativeStackScreenProps<FoldersStackParamList, "message">
    | NativeStackScreenProps<SettingsStackParamList, "message">;

interface TopActionConfig {
    id: "star" | "read" | "move" | "delete";
    icon: IoniconName;
    label: string;
    tooltip: string;
    color: string;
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

function formatFullDate(dateMs: number): string {
    return new Date(dateMs).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

function formatCompactDate(dateMs: number): string {
    return new Date(dateMs).toLocaleDateString([], {
        month: "short",
        day: "numeric",
    });
}

function formatByteSize(bytes: number): string {
    if (bytes < 1024) {
        return `${String(bytes)} B`;
    }

    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function HeaderDetailRow({ label, value }: { label: string; value: string }): ReactElement {
    return (
        <View className="flex-row items-start gap-3">
            <Text className="w-20 text-xs font-semibold text-muted">{label}</Text>
            <Text selectable className="font-normal flex-1 text-xs text-foreground">
                {value}
            </Text>
        </View>
    );
}

export default function MessageScreen({ navigation, route }: MessageScreenProps): ReactElement {
    const { messageId } = route.params;
    const insets = useSafeAreaInsets();
    const { toast } = useToast();
    const rootNavigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
    const scrollRef = useRef<ScrollViewInstance>(null);
    const cardOffsetsRef = useRef<Map<string, number>>(new Map());
    const inFlightBodyIdsRef = useRef<Set<string>>(new Set());
    const inFlightPgpIdsRef = useRef<Set<string>>(new Set());
    const inFlightDecryptIdsRef = useRef<Set<string>>(new Set());
    const autoDecryptAttemptedRef = useRef<Set<string>>(new Set());
    const autoMarkedSeenRef = useRef<Set<string>>(new Set());
    const tooltipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const mountedRef = useRef<boolean>(true);

    const accounts = useAtomValue(accountsAtom);
    const folders = useAtomValue(mailFoldersAtom);
    const messages = useAtomValue(mailMessagesAtom);
    const mailSettings = useAtomValue(mailSettingsAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);

    const [activeMessageId, setActiveMessageId] = useState<string>(messageId);
    const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(
        () => new Set<string>([messageId]),
    );
    const [expandedHeaderIds, setExpandedHeaderIds] = useState<ReadonlySet<string>>(
        () => new Set<string>(),
    );
    const [bodyById, setBodyById] = useState<ReadonlyMap<string, StoredMessageBody>>(
        () => new Map<string, StoredMessageBody>(),
    );
    const [errorById, setErrorById] = useState<ReadonlyMap<string, string>>(
        () => new Map<string, string>(),
    );
    const [retryingIds, setRetryingIds] = useState<ReadonlySet<string>>(() => new Set<string>());
    const [renderModeById, setRenderModeById] = useState<ReadonlyMap<string, "html" | "plain">>(
        () => new Map<string, "html" | "plain">(),
    );
    const [pgpById, setPgpById] = useState<ReadonlyMap<string, PgpVerificationResult>>(
        () => new Map<string, PgpVerificationResult>(),
    );
    const [wkdById, setWkdById] = useState<ReadonlyMap<string, StoredWkdKey>>(
        () => new Map<string, StoredWkdKey>(),
    );
    const [manualWkdIds, setManualWkdIds] = useState<ReadonlySet<string>>(() => new Set<string>());
    const [decryptedBodyById, setDecryptedBodyById] = useState<
        ReadonlyMap<string, ParsedEmailContent>
    >(() => new Map<string, ParsedEmailContent>());
    const [decryptStatusById, setDecryptStatusById] = useState<
        ReadonlyMap<string, { status: PgpDecryptStatus; errorMessage: string | null }>
    >(() => new Map<string, { status: PgpDecryptStatus; errorMessage: string | null }>());
    const [decryptingIds, setDecryptingIds] = useState<ReadonlySet<string>>(
        () => new Set<string>(),
    );
    const [passphraseById, setPassphraseById] = useState<ReadonlyMap<string, string>>(
        () => new Map<string, string>(),
    );
    const [rememberPassphrase, setRememberPassphrase] = useState<boolean>(true);
    const [isActionBusy, setIsActionBusy] = useState<boolean>(false);
    const [tooltipText, setTooltipText] = useState<string | null>(null);

    const [accent, accentForeground, danger, foreground, muted, surfaceSecondary, warning] =
        useThemeColor([
            "accent",
            "accent-foreground",
            "danger",
            "foreground",
            "muted",
            "surface-secondary",
            "warning",
        ]);

    useEffect(() => {
        mountedRef.current = true;

        return function cleanup(): void {
            mountedRef.current = false;

            if (tooltipTimerRef.current !== null) {
                clearTimeout(tooltipTimerRef.current);
                tooltipTimerRef.current = null;
            }
        };
    }, []);

    const threadMessages = useMemo<Array<StoredMailMessage>>(() => {
        return findThreadMessagesForId(messages, messageId);
    }, [messageId, messages]);

    const accountById = useMemo<Map<string, { account: StoredAccount; color: string }>>(() => {
        const map = new Map<string, { account: StoredAccount; color: string }>();

        accounts.forEach((entry, index) => {
            map.set(entry.id, { account: entry, color: getAccountDisplayColor(entry, index) });
        });

        return map;
    }, [accounts]);

    const activeMessage = useMemo<StoredMailMessage | null>(() => {
        const direct = threadMessages.find((entry) => entry.id === activeMessageId);

        if (direct !== undefined) {
            return direct;
        }

        if (threadMessages.length > 0) {
            return threadMessages[threadMessages.length - 1];
        }

        return null;
    }, [activeMessageId, threadMessages]);

    const activeIndex = useMemo<number>(() => {
        if (activeMessage === null) {
            return -1;
        }

        return threadMessages.findIndex((entry) => entry.id === activeMessage.id);
    }, [activeMessage, threadMessages]);

    const activeAccountEntry =
        activeMessage !== null ? accountById.get(activeMessage.accountId) : undefined;
    const activeAccount = activeAccountEntry !== undefined ? activeAccountEntry.account : null;

    const handleCacheUpdated = useCallback(
        function updateCache(
            nextFolders: Array<StoredMailFolder>,
            nextMessages: Array<StoredMailMessage>,
        ): void {
            if (!mountedRef.current) {
                return;
            }

            setFolders(nextFolders);
            setMessages(nextMessages);
        },
        [setFolders, setMessages],
    );

    const scrollToMessage = useCallback(function scroll(targetId: string): void {
        const yOffset = cardOffsetsRef.current.get(targetId);

        if (yOffset !== undefined && scrollRef.current !== null) {
            scrollRef.current.scrollTo({ y: Math.max(0, yOffset - 12), animated: true });
        }
    }, []);

    const jumpToIndex = useCallback(
        function jump(nextIndex: number): void {
            if (nextIndex < 0 || nextIndex >= threadMessages.length) {
                return;
            }

            const target = threadMessages[nextIndex];
            setActiveMessageId(target.id);
            setExpandedIds((prev) => {
                if (prev.has(target.id)) {
                    return prev;
                }

                const next = new Set<string>(prev);
                next.add(target.id);
                return next;
            });

            requestAnimationFrame(() => {
                scrollToMessage(target.id);
            });
        },
        [scrollToMessage, threadMessages],
    );

    const isMultiMessage = threadMessages.length > 1;
    const canJumpPrev = activeIndex > 0;
    const canJumpNext = activeIndex >= 0 && activeIndex < threadMessages.length - 1;

    useEffect(() => {
        if (!isMultiMessage) {
            navigation.setOptions({
                title: "",
                headerRight: undefined,
            });
            return;
        }

        navigation.setOptions({
            title: `${String(threadMessages.length)} Messages`,
            headerRight() {
                return (
                    <View
                        className="flex-row items-center overflow-hidden rounded-full"
                        style={{ backgroundColor: surfaceSecondary }}
                    >
                        <Pressable
                            accessibilityLabel="Previous message in conversation"
                            disabled={!canJumpPrev}
                            className="px-2.5 py-1.5 active:opacity-70"
                            onPress={() => {
                                jumpToIndex(activeIndex - 1);
                            }}
                        >
                            <Ionicons
                                name="chevron-up"
                                size={18}
                                color={canJumpPrev ? foreground : muted}
                            />
                        </Pressable>
                        <Pressable
                            accessibilityLabel="Next message in conversation"
                            disabled={!canJumpNext}
                            className="px-2.5 py-1.5 active:opacity-70"
                            onPress={() => {
                                jumpToIndex(activeIndex + 1);
                            }}
                        >
                            <Ionicons
                                name="chevron-down"
                                size={18}
                                color={canJumpNext ? foreground : muted}
                            />
                        </Pressable>
                    </View>
                );
            },
        });
    }, [
        activeIndex,
        canJumpNext,
        canJumpPrev,
        foreground,
        isMultiMessage,
        jumpToIndex,
        muted,
        navigation,
        surfaceSecondary,
        threadMessages.length,
    ]);

    // Fetch bodies lazily for expanded messages and auto-mark unread ones as read.
    useEffect(() => {
        const viewedIds: Array<string> = [];

        for (const entry of threadMessages) {
            if (!expandedIds.has(entry.id)) {
                continue;
            }

            viewedIds.push(entry.id);

            const accountEntry = accountById.get(entry.accountId);

            if (accountEntry === undefined) {
                continue;
            }

            const msgAccount = accountEntry.account;

            if (
                !bodyById.has(entry.id) &&
                !errorById.has(entry.id) &&
                !inFlightBodyIdsRef.current.has(entry.id)
            ) {
                inFlightBodyIdsRef.current.add(entry.id);
                const targetId = entry.id;

                void loadMessageBody(msgAccount, entry, false, handleCacheUpdated)
                    .then(function onLoaded(loaded): void {
                        if (!mountedRef.current) {
                            return;
                        }

                        setBodyById((prev) => {
                            const next = new Map<string, StoredMessageBody>(prev);
                            next.set(targetId, loaded);
                            return next;
                        });

                        if (loaded.htmlBody === null) {
                            setRenderModeById((prev) => {
                                const next = new Map<string, "html" | "plain">(prev);
                                next.set(targetId, "plain");
                                return next;
                            });
                        }
                    })
                    .catch(function onError(error: unknown): void {
                        if (!mountedRef.current) {
                            return;
                        }

                        const details = error instanceof Error ? error.message : String(error);
                        setErrorById((prev) => {
                            const next = new Map<string, string>(prev);
                            next.set(targetId, details);
                            return next;
                        });
                        logError("message", `Failed loading message ${targetId}`, details);
                    })
                    .finally(function onDone(): void {
                        inFlightBodyIdsRef.current.delete(targetId);
                    });
            }

            if (!entry.isSeen && !autoMarkedSeenRef.current.has(entry.id)) {
                autoMarkedSeenRef.current.add(entry.id);

                void setMessageFlagsAction(
                    msgAccount,
                    entry,
                    { seen: true, flagged: null },
                    handleCacheUpdated,
                ).catch(function ignoreSeenError(error: unknown): void {
                    const details = error instanceof Error ? error.message : String(error);
                    logError("message", "Failed auto-marking message as read", details);
                });
            }
        }

        if (viewedIds.length > 0) {
            dismissNotificationsForMessageIds(viewedIds);
        }
    }, [accountById, bodyById, errorById, expandedIds, handleCacheUpdated, threadMessages]);

    // Automatically attempt PGP/MIME decryption once on load (unlocks unencrypted keys silently).
    const attemptDecrypt = useCallback(
        function runDecrypt(
            entry: StoredMailMessage,
            armoredMessage: string,
            passphrase: string | null,
            shouldRemember: boolean,
            forceRefreshWkd: boolean,
        ): void {
            const accountEntry = accountById.get(entry.accountId);

            if (accountEntry === undefined || inFlightDecryptIdsRef.current.has(entry.id)) {
                return;
            }

            inFlightDecryptIdsRef.current.add(entry.id);
            const targetId = entry.id;

            void decryptMessageAction(
                accountEntry.account,
                entry,
                armoredMessage,
                passphrase,
                shouldRemember,
                forceRefreshWkd,
            )
                .then(function onDecryptResult(result): void {
                    if (!mountedRef.current) {
                        return;
                    }

                    setDecryptStatusById((prev) => {
                        const next = new Map(prev);
                        next.set(targetId, {
                            status: result.status,
                            errorMessage: result.errorMessage,
                        });
                        return next;
                    });

                    if (result.status === "decrypted" && result.content !== null) {
                        const content = result.content;
                        setDecryptedBodyById((prev) => {
                            const next = new Map<string, ParsedEmailContent>(prev);
                            next.set(targetId, content);
                            return next;
                        });

                        if (content.htmlBody === null) {
                            setRenderModeById((prev) => {
                                const next = new Map<string, "html" | "plain">(prev);
                                next.set(targetId, "plain");
                                return next;
                            });
                        }

                        if (result.verification !== null) {
                            const verification = result.verification;
                            setPgpById((prev) => {
                                const next = new Map<string, PgpVerificationResult>(prev);
                                next.set(targetId, verification);
                                return next;
                            });
                        }
                    }
                })
                .catch(function onDecryptError(error: unknown): void {
                    if (!mountedRef.current) {
                        return;
                    }

                    const details = error instanceof Error ? error.message : String(error);
                    setDecryptStatusById((prev) => {
                        const next = new Map(prev);
                        next.set(targetId, { status: "error", errorMessage: details });
                        return next;
                    });
                    logError("pgp", `Failed decrypting message ${targetId}`, details);
                })
                .finally(function onDecryptDone(): void {
                    inFlightDecryptIdsRef.current.delete(targetId);

                    if (mountedRef.current) {
                        setDecryptingIds((prev) => {
                            const next = new Set<string>(prev);
                            next.delete(targetId);
                            return next;
                        });
                    }
                });
        },
        [accountById],
    );

    useEffect(() => {
        for (const entry of threadMessages) {
            const loadedBody = bodyById.get(entry.id);

            if (loadedBody === undefined || decryptedBodyById.has(entry.id)) {
                continue;
            }

            if (autoDecryptAttemptedRef.current.has(entry.id)) {
                continue;
            }

            const encrypted = detectPgpEncryptedInMessage(
                loadedBody.attachments,
                loadedBody.textBody,
            );

            if (encrypted === null) {
                continue;
            }

            autoDecryptAttemptedRef.current.add(entry.id);
            attemptDecrypt(entry, encrypted.armoredMessage, null, false, false);
        }
    }, [attemptDecrypt, bodyById, decryptedBodyById, threadMessages]);

    // Automatically verify OpenPGP-signed bodies via WKD once loaded.
    useEffect(() => {
        for (const entry of threadMessages) {
            const loadedBody = bodyById.get(entry.id);

            if (
                loadedBody === undefined ||
                loadedBody.pgpSigned === null ||
                pgpById.has(entry.id) ||
                inFlightPgpIdsRef.current.has(entry.id)
            ) {
                continue;
            }

            inFlightPgpIdsRef.current.add(entry.id);
            const targetId = entry.id;

            void verifyMessagePgpAction(entry.fromAddress, loadedBody.pgpSigned, false)
                .then(function onVerified(result): void {
                    if (!mountedRef.current) {
                        return;
                    }

                    setPgpById((prev) => {
                        const next = new Map<string, PgpVerificationResult>(prev);
                        next.set(targetId, result);
                        return next;
                    });
                })
                .finally(function onDone(): void {
                    inFlightPgpIdsRef.current.delete(targetId);
                });
        }
    }, [bodyById, pgpById, threadMessages]);

    function showTooltip(text: string): void {
        if (tooltipTimerRef.current !== null) {
            clearTimeout(tooltipTimerRef.current);
        }

        setTooltipText(text);
        tooltipTimerRef.current = setTimeout(() => {
            if (mountedRef.current) {
                setTooltipText(null);
            }

            tooltipTimerRef.current = null;
        }, 2400);
    }

    function retryLoadBody(entry: StoredMailMessage): void {
        const accountEntry = accountById.get(entry.accountId);

        if (accountEntry === undefined || inFlightBodyIdsRef.current.has(entry.id)) {
            return;
        }

        inFlightBodyIdsRef.current.add(entry.id);
        setRetryingIds((prev) => {
            const next = new Set<string>(prev);
            next.add(entry.id);
            return next;
        });
        setErrorById((prev) => {
            const next = new Map<string, string>(prev);
            next.delete(entry.id);
            return next;
        });

        void loadMessageBody(accountEntry.account, entry, true, handleCacheUpdated)
            .then(function onLoaded(loaded): void {
                if (!mountedRef.current) {
                    return;
                }

                setBodyById((prev) => {
                    const next = new Map<string, StoredMessageBody>(prev);
                    next.set(entry.id, loaded);
                    return next;
                });

                if (loaded.htmlBody === null) {
                    setRenderModeById((prev) => {
                        const next = new Map<string, "html" | "plain">(prev);
                        next.set(entry.id, "plain");
                        return next;
                    });
                }
            })
            .catch(function onError(error: unknown): void {
                if (!mountedRef.current) {
                    return;
                }

                const details = error instanceof Error ? error.message : String(error);
                setErrorById((prev) => {
                    const next = new Map<string, string>(prev);
                    next.set(entry.id, details);
                    return next;
                });
                logError("message", `Failed retrying message ${entry.id}`, details);
            })
            .finally(function onDone(): void {
                inFlightBodyIdsRef.current.delete(entry.id);

                if (mountedRef.current) {
                    setRetryingIds((prev) => {
                        const next = new Set<string>(prev);
                        next.delete(entry.id);
                        return next;
                    });
                }
            });
    }

    function handleCheckWkd(entry: StoredMailMessage): void {
        if (manualWkdIds.has(entry.id)) {
            return;
        }

        const loadedBody = bodyById.get(entry.id);
        const decryptedBody = decryptedBodyById.get(entry.id);
        const encrypted =
            loadedBody !== undefined
                ? detectPgpEncryptedInMessage(loadedBody.attachments, loadedBody.textBody)
                : null;
        setManualWkdIds((prev) => {
            const next = new Set<string>(prev);
            next.add(entry.id);
            return next;
        });

        if (encrypted !== null && decryptedBody !== undefined) {
            const storedPass = passphraseById.get(entry.id);
            attemptDecrypt(
                entry,
                encrypted.armoredMessage,
                storedPass !== undefined && storedPass.length > 0 ? storedPass : null,
                false,
                true,
            );
            setManualWkdIds((prev) => {
                const next = new Set<string>(prev);
                next.delete(entry.id);
                return next;
            });
            return;
        }

        if (loadedBody !== undefined && loadedBody.pgpSigned !== null) {
            void verifyMessagePgpAction(entry.fromAddress, loadedBody.pgpSigned, true)
                .then(function onVerified(result): void {
                    if (!mountedRef.current) {
                        return;
                    }

                    setPgpById((prev) => {
                        const next = new Map<string, PgpVerificationResult>(prev);
                        next.set(entry.id, result);
                        return next;
                    });
                })
                .finally(function onDone(): void {
                    if (mountedRef.current) {
                        setManualWkdIds((prev) => {
                            const next = new Set<string>(prev);
                            next.delete(entry.id);
                            return next;
                        });
                    }
                });
            return;
        }

        void lookupSenderWkdKeyAction(entry.fromAddress, true)
            .then(function onKey(found): void {
                if (!mountedRef.current) {
                    return;
                }

                if (found !== null) {
                    setWkdById((prev) => {
                        const next = new Map<string, StoredWkdKey>(prev);
                        next.set(entry.id, found);
                        return next;
                    });
                } else {
                    toast.show({
                        variant: "default",
                        label: "No WKD key found",
                        description: `No OpenPGP key published for ${entry.fromAddress}.`,
                        actionLabel: "Close",
                        onActionPress: ({ hide }) => {
                            hide();
                        },
                    });
                }
            })
            .finally(function onDone(): void {
                if (mountedRef.current) {
                    setManualWkdIds((prev) => {
                        const next = new Set<string>(prev);
                        next.delete(entry.id);
                        return next;
                    });
                }
            });
    }

    function selectFallbackAfterRemoval(removedId: string): void {
        const remaining = threadMessages.filter((entry) => entry.id !== removedId);

        if (remaining.length === 0) {
            navigation.goBack();
            return;
        }

        const nextActive = remaining[remaining.length - 1];
        setActiveMessageId(nextActive.id);
        setExpandedIds((prev) => {
            const next = new Set<string>(prev);
            next.delete(removedId);
            next.add(nextActive.id);
            return next;
        });
    }

    async function handleToggleFlagged(): Promise<void> {
        if (activeAccount === null || activeMessage === null || isActionBusy) {
            return;
        }

        setTooltipText(null);
        setIsActionBusy(true);

        try {
            await setMessageFlagsAction(
                activeAccount,
                activeMessage,
                { seen: null, flagged: !activeMessage.isFlagged },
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
        if (activeAccount === null || activeMessage === null || isActionBusy) {
            return;
        }

        setTooltipText(null);
        setIsActionBusy(true);

        try {
            const nextSeen = !activeMessage.isSeen;
            await setMessageFlagsAction(
                activeAccount,
                activeMessage,
                { seen: nextSeen, flagged: null },
                handleCacheUpdated,
            );

            if (!nextSeen && !isMultiMessage) {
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

    async function handleMoveAction(): Promise<void> {
        if (activeAccount === null || activeMessage === null || isActionBusy) {
            return;
        }

        const isInArchive = activeMessage.folderSpecialUse === "archive";
        const isInTrash = activeMessage.folderSpecialUse === "trash";
        setTooltipText(null);
        setIsActionBusy(true);

        try {
            if (isInArchive || isInTrash) {
                const targetName = await moveMessageToInboxAction(
                    activeAccount,
                    folders,
                    activeMessage,
                    handleCacheUpdated,
                );
                toast.show({
                    variant: "success",
                    label: isInArchive ? "Unarchived" : "Restored",
                    description: `Moved back to ${targetName}.`,
                    actionLabel: "Close",
                    onActionPress: ({ hide }) => {
                        hide();
                    },
                });
            } else {
                const targetName = await archiveMessageAction(
                    activeAccount,
                    folders,
                    activeMessage,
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
            }

            selectFallbackAfterRemoval(activeMessage.id);
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            toast.show({
                variant: "danger",
                label: isInArchive
                    ? "Could not unarchive"
                    : isInTrash
                      ? "Could not restore"
                      : "Could not archive",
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
        if (activeAccount === null || activeMessage === null || isActionBusy) {
            return;
        }

        setTooltipText(null);
        setIsActionBusy(true);

        try {
            const movedToTrash = await deleteMessageAction(
                activeAccount,
                folders,
                activeMessage,
                handleCacheUpdated,
            );
            toast.show({
                variant: "default",
                label: movedToTrash ? "Moved to Trash" : "Deleted forever",
                description: movedToTrash
                    ? "Message moved to Trash."
                    : "Message permanently removed.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            selectFallbackAfterRemoval(activeMessage.id);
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

    function toggleMessageExpanded(targetId: string): void {
        setActiveMessageId(targetId);
        setExpandedIds((prev) => {
            const next = new Set<string>(prev);

            if (next.has(targetId) && isMultiMessage) {
                next.delete(targetId);
            } else {
                next.add(targetId);
            }

            return next;
        });
    }

    function toggleHeadersExpanded(targetId: string): void {
        setExpandedHeaderIds((prev) => {
            const next = new Set<string>(prev);

            if (next.has(targetId)) {
                next.delete(targetId);
            } else {
                next.add(targetId);
            }

            return next;
        });
    }

    function prefixSubject(rawSubject: string, prefix: "Re:" | "Fwd:"): string {
        const trimmed = rawSubject.trim();
        const lower = trimmed.toLowerCase();

        if (lower.startsWith(prefix.toLowerCase())) {
            return trimmed;
        }

        return `${prefix} ${trimmed}`;
    }

    const activeBodyEntry = activeMessage !== null ? bodyById.get(activeMessage.id) : undefined;
    const activeBody = activeBodyEntry !== undefined ? activeBodyEntry : null;
    const activeBodyErrorEntry =
        activeMessage !== null ? errorById.get(activeMessage.id) : undefined;
    const activeBodyError = activeBodyErrorEntry !== undefined ? activeBodyErrorEntry : null;
    const activeIsLoadingBody =
        activeMessage !== null &&
        (retryingIds.has(activeMessage.id) || (activeBody === null && activeBodyError === null));
    const activePgpEncrypted =
        activeBody !== null
            ? detectPgpEncryptedInMessage(activeBody.attachments, activeBody.textBody)
            : null;
    const activeDecrypted =
        activeMessage !== null ? decryptedBodyById.get(activeMessage.id) : undefined;
    const activeDecryptState =
        activeMessage !== null ? decryptStatusById.get(activeMessage.id) : undefined;
    const activeIsDecrypting =
        activeMessage !== null &&
        (decryptingIds.has(activeMessage.id) ||
            (activePgpEncrypted !== null &&
                activeDecrypted === undefined &&
                activeDecryptState === undefined));
    const activeIsPreparingQuote = activeIsLoadingBody || activeIsDecrypting;

    function extractQuoteText(target: StoredMailMessage): string {
        const decrypted = decryptedBodyById.get(target.id);
        const stored = bodyById.get(target.id);

        if (decrypted !== undefined) {
            if (decrypted.textBody !== null && decrypted.textBody.trim().length > 0) {
                return decrypted.textBody.trim();
            }

            if (decrypted.htmlBody !== null && decrypted.htmlBody.trim().length > 0) {
                return stripHtmlToPlainText(decrypted.htmlBody).trim();
            }

            return "";
        }

        if (stored !== undefined) {
            if (detectPgpEncryptedInMessage(stored.attachments, stored.textBody) !== null) {
                return "";
            }

            if (stored.textBody !== null && stored.textBody.trim().length > 0) {
                return stored.textBody.trim();
            }

            if (stored.htmlBody !== null && stored.htmlBody.trim().length > 0) {
                return stripHtmlToPlainText(stored.htmlBody).trim();
            }
        }

        return "";
    }

    function handleComposeOpen(action: "Reply" | "Forward"): void {
        if (activeMessage === null || activeIsPreparingQuote) {
            return;
        }

        const storedBody = bodyById.get(activeMessage.id);
        const rawQuote = extractQuoteText(activeMessage);
        const senderDisplay =
            activeMessage.fromName !== null && activeMessage.fromName.trim().length > 0
                ? `${activeMessage.fromName} <${activeMessage.fromAddress}>`
                : activeMessage.fromAddress;
        const dateDisplay = new Date(activeMessage.dateMs).toLocaleString();

        if (action === "Reply") {
            const replyTarget =
                storedBody !== undefined &&
                storedBody.replyToHeader !== null &&
                storedBody.replyToHeader.trim().length > 0
                    ? storedBody.replyToHeader.trim()
                    : activeMessage.fromAddress;
            const quotedLines =
                rawQuote.length > 0
                    ? rawQuote
                          .split(/\r?\n/)
                          .map((line) => `> ${line}`)
                          .join("\n")
                    : "";
            const replyBody =
                quotedLines.length > 0
                    ? `On ${dateDisplay}, ${senderDisplay} wrote:\n${quotedLines}`
                    : `On ${dateDisplay}, ${senderDisplay} wrote:`;

            rootNavigation.navigate("compose", {
                mode: "reply",
                draftId: null,
                accountId: activeMessage.accountId,
                remoteFolderPath: null,
                remoteUid: null,
                to: replyTarget,
                cc: null,
                subject: prefixSubject(activeMessage.subject, "Re:"),
                body: replyBody,
                inReplyTo: activeMessage.messageId,
            });
            return;
        }

        const forwardHeader = [
            "---------- Forwarded message ---------",
            `From: ${senderDisplay}`,
            `Date: ${dateDisplay}`,
            `Subject: ${activeMessage.subject}`,
            `To: ${activeMessage.toAddresses}`,
        ].join("\n");
        const forwardBody = rawQuote.length > 0 ? `${forwardHeader}\n\n${rawQuote}` : forwardHeader;

        rootNavigation.navigate("compose", {
            mode: "forward",
            draftId: null,
            accountId: activeMessage.accountId,
            remoteFolderPath: null,
            remoteUid: null,
            to: null,
            cc: null,
            subject: prefixSubject(activeMessage.subject, "Fwd:"),
            body: forwardBody,
            inReplyTo: null,
        });
    }

    if (activeMessage === null || activeAccount === null) {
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

    const isInArchive = activeMessage.folderSpecialUse === "archive";
    const isInTrash = activeMessage.folderSpecialUse === "trash";
    const colorizePlain = mailSettings.mimeFilters.textPlain === "colorize";
    const colorizeDsn = mailSettings.mimeFilters.messageDeliveryStatus === "colorize";
    const colorizeRfc822 = mailSettings.mimeFilters.messageRfc822 === "colorize";
    const renderCalendar = mailSettings.mimeFilters.textCalendar === "calendar";
    const bottomPadding = Math.max(insets.bottom, 12);

    function handleTopAction(actionId: TopActionConfig["id"]): void {
        if (actionId === "star") {
            void handleToggleFlagged();
            return;
        }

        if (actionId === "read") {
            void handleToggleRead();
            return;
        }

        if (actionId === "move") {
            void handleMoveAction();
            return;
        }

        void handleDelete();
    }

    const topActions: Array<TopActionConfig> = [
        {
            id: "star",
            icon: activeMessage.isFlagged ? "star" : "star-outline",
            label: activeMessage.isFlagged ? "Starred" : "Star",
            tooltip: activeMessage.isFlagged
                ? "Remove star from this message"
                : "Star this message to find it later",
            color: activeMessage.isFlagged ? warning : foreground,
        },
        {
            id: "read",
            icon: activeMessage.isSeen ? "mail-unread-outline" : "mail-open-outline",
            label: activeMessage.isSeen ? "Unread" : "Read",
            tooltip: activeMessage.isSeen ? "Mark this message as unread" : "Mark as read",
            color: foreground,
        },
        {
            id: "move",
            icon: isInArchive
                ? "arrow-up-circle-outline"
                : isInTrash
                  ? "return-up-back-outline"
                  : "archive-outline",
            label: isInArchive ? "Unarchive" : isInTrash ? "Restore" : "Archive",
            tooltip: isInArchive
                ? "Move this message out of Archive back to Inbox"
                : isInTrash
                  ? "Restore this message from Trash back to Inbox"
                  : "Move this message out of Inbox into Archive",
            color: foreground,
        },
        {
            id: "delete",
            icon: "trash-outline",
            label: isInTrash ? "Forever" : "Delete",
            tooltip: isInTrash
                ? "Permanently delete this message from the server"
                : "Move this message to Trash",
            color: danger,
        },
    ];

    return (
        <View className="flex-1 bg-background">
            <View className="relative z-10 border-b border-border bg-background">
                <View className="flex-row items-center justify-around px-2 py-1.5">
                    {topActions.map((action) => (
                        <Pressable
                            key={action.id}
                            accessibilityLabel={action.tooltip}
                            disabled={isActionBusy}
                            delayLongPress={300}
                            className="flex-1 items-center gap-0.5 rounded-xl py-1.5 active:bg-surface"
                            onPress={() => {
                                handleTopAction(action.id);
                            }}
                            onLongPress={() => {
                                showTooltip(action.tooltip);
                            }}
                        >
                            <Ionicons name={action.icon} size={19} color={action.color} />
                            <Text
                                numberOfLines={1}
                                className="text-[11px] font-medium"
                                style={{ color: action.color }}
                            >
                                {action.label}
                            </Text>
                        </Pressable>
                    ))}
                </View>

                {tooltipText !== null ? (
                    <Animated.View
                        entering={FadeIn.duration(140)}
                        exiting={FadeOut.duration(120)}
                        pointerEvents="none"
                        className="px-4 pb-2"
                    >
                        <View className="self-center rounded-full bg-surface-secondary px-3.5 py-1.5">
                            <Text className="text-center text-xs font-medium text-foreground">
                                {tooltipText}
                            </Text>
                        </View>
                    </Animated.View>
                ) : null}
            </View>

            <ScrollView
                ref={scrollRef}
                className="flex-1"
                contentContainerClassName={isMultiMessage ? "gap-3 px-3 pt-3 pb-6" : "pb-6"}
            >
                {!isMultiMessage ? (
                    <View className="px-4 pt-4 pb-2">
                        <Text selectable className="text-2xl font-bold text-foreground">
                            {activeMessage.subject}
                        </Text>
                    </View>
                ) : null}

                {threadMessages.map((entry) => {
                    const entryAccountInfo = accountById.get(entry.accountId);
                    const entryAccount =
                        entryAccountInfo !== undefined ? entryAccountInfo.account : activeAccount;
                    const entryAccountColor =
                        entryAccountInfo !== undefined ? entryAccountInfo.color : accent;
                    const isExpanded = expandedIds.has(entry.id) || !isMultiMessage;
                    const isActive = entry.id === activeMessage.id;
                    const showHeaders = expandedHeaderIds.has(entry.id);
                    const loadedBody = bodyById.get(entry.id);
                    const body = loadedBody !== undefined ? loadedBody : null;
                    const decryptedEntry = decryptedBodyById.get(entry.id);
                    const decryptedBody = decryptedEntry !== undefined ? decryptedEntry : null;
                    const decryptState = decryptStatusById.get(entry.id);
                    const loadError = errorById.get(entry.id);
                    const bodyError = loadError !== undefined ? loadError : null;
                    const isLoadingBody =
                        retryingIds.has(entry.id) || (body === null && bodyError === null);
                    const renderModeEntry = renderModeById.get(entry.id);
                    const renderMode = renderModeEntry !== undefined ? renderModeEntry : "html";
                    const pgpEntry = pgpById.get(entry.id);
                    const pgpVerification = pgpEntry !== undefined ? pgpEntry : null;
                    const wkdEntry = wkdById.get(entry.id);
                    const discoveredWkdKey = wkdEntry !== undefined ? wkdEntry : null;
                    const pgpEncrypted =
                        body !== null
                            ? detectPgpEncryptedInMessage(body.attachments, body.textBody)
                            : null;
                    const isDecrypted = decryptedBody !== null;
                    const isDecrypting =
                        decryptingIds.has(entry.id) ||
                        (pgpEncrypted !== null && !isDecrypted && decryptState === undefined);
                    const effectiveBody = decryptedBody !== null ? decryptedBody : body;
                    const visibleAttachments =
                        decryptedBody !== null
                            ? decryptedBody.attachments
                            : body !== null
                              ? body.attachments.filter((att) => !isPgpControlAttachment(att))
                              : [];
                    const isAutoCheckingPgp =
                        body !== null &&
                        pgpEncrypted === null &&
                        body.pgpSigned !== null &&
                        pgpVerification === null;
                    const isCheckingPgp =
                        manualWkdIds.has(entry.id) || isAutoCheckingPgp || isDecrypting;
                    const hasBothFormats =
                        effectiveBody !== null &&
                        effectiveBody.htmlBody !== null &&
                        effectiveBody.textBody !== null;
                    const passphraseValueEntry = passphraseById.get(entry.id);
                    const passphraseValue =
                        passphraseValueEntry !== undefined ? passphraseValueEntry : "";
                    const senderLabel =
                        entry.fromName !== null && entry.fromName.trim().length > 0
                            ? entry.fromName
                            : entry.fromAddress;
                    const initials = getInitials(entry.fromName, entry.fromAddress);

                    const cardBorderClass = isMultiMessage
                        ? isActive
                            ? "overflow-hidden rounded-2xl border border-accent/50 bg-surface"
                            : "overflow-hidden rounded-2xl border border-border bg-surface"
                        : "bg-background";

                    return (
                        <View
                            key={entry.id}
                            onLayout={(event) => {
                                cardOffsetsRef.current.set(entry.id, event.nativeEvent.layout.y);
                            }}
                        >
                            <View className={cardBorderClass}>
                                <Pressable
                                    className={
                                        isMultiMessage
                                            ? "flex-row items-start gap-3 px-3.5 py-3 active:bg-surface-secondary"
                                            : "flex-row items-start gap-3 px-4 py-2 active:bg-surface"
                                    }
                                    onPress={() => {
                                        if (isMultiMessage) {
                                            toggleMessageExpanded(entry.id);
                                        } else {
                                            toggleHeadersExpanded(entry.id);
                                        }
                                    }}
                                >
                                    <View className="relative h-10 w-10 items-center justify-center rounded-full bg-surface-secondary">
                                        <Text className="text-sm font-semibold text-foreground">
                                            {initials}
                                        </Text>
                                        <View
                                            className="absolute right-0 bottom-0 h-3 w-3 rounded-full border-2 border-background"
                                            style={{ backgroundColor: entryAccountColor }}
                                        />
                                    </View>
                                    <View className="flex-1 gap-0.5">
                                        <View className="flex-row items-center justify-between gap-2">
                                            <View className="flex-1 flex-row items-center gap-1.5">
                                                {!entry.isSeen ? (
                                                    <View className="h-2 w-2 rounded-full bg-accent" />
                                                ) : null}
                                                <Text
                                                    numberOfLines={1}
                                                    className="flex-1 text-base font-semibold text-foreground"
                                                >
                                                    {senderLabel}
                                                </Text>
                                            </View>
                                            <View className="flex-row items-center gap-1">
                                                {entry.isFlagged ? (
                                                    <Ionicons
                                                        name="star"
                                                        size={12}
                                                        color={warning}
                                                    />
                                                ) : null}
                                                <Text className="font-normal text-xs text-muted">
                                                    {isExpanded
                                                        ? formatFullDate(entry.dateMs)
                                                        : formatCompactDate(entry.dateMs)}
                                                </Text>
                                            </View>
                                        </View>
                                        <Text
                                            numberOfLines={1}
                                            className="font-normal text-xs text-muted"
                                        >
                                            To:{" "}
                                            {entry.toAddresses.length > 0
                                                ? entry.toAddresses
                                                : entryAccount.email}
                                        </Text>
                                        {!isExpanded ? (
                                            <Text
                                                numberOfLines={2}
                                                className="font-normal text-xs text-muted"
                                            >
                                                {entry.snippet.length > 0
                                                    ? entry.snippet
                                                    : entry.subject}
                                            </Text>
                                        ) : null}
                                    </View>
                                    <Ionicons
                                        name={
                                            isMultiMessage
                                                ? isExpanded
                                                    ? "chevron-up"
                                                    : "chevron-down"
                                                : showHeaders
                                                  ? "chevron-up"
                                                  : "chevron-down"
                                        }
                                        size={16}
                                        color={muted}
                                    />
                                </Pressable>

                                {isExpanded ? (
                                    <Animated.View entering={FadeIn.duration(150)}>
                                        {isMultiMessage ? (
                                            <View className="gap-2 px-3.5 pb-2">
                                                <Text
                                                    selectable
                                                    className="text-lg font-bold text-foreground"
                                                >
                                                    {entry.subject}
                                                </Text>
                                                <Pressable
                                                    className="flex-row items-center gap-1 self-start rounded-full bg-surface-secondary px-2.5 py-1 active:opacity-75"
                                                    onPress={() => {
                                                        toggleHeadersExpanded(entry.id);
                                                    }}
                                                >
                                                    <Text className="text-xs font-medium text-muted">
                                                        {showHeaders
                                                            ? "Hide details"
                                                            : "Show details"}
                                                    </Text>
                                                    <Ionicons
                                                        name={
                                                            showHeaders
                                                                ? "chevron-up"
                                                                : "chevron-down"
                                                        }
                                                        size={13}
                                                        color={muted}
                                                    />
                                                </Pressable>
                                            </View>
                                        ) : null}

                                        {showHeaders ? (
                                            <Animated.View
                                                entering={FadeIn.duration(150)}
                                                className={
                                                    isMultiMessage ? "px-3.5 pb-3" : "px-4 pb-3"
                                                }
                                            >
                                                <Card>
                                                    <Card.Body className="gap-2 py-3">
                                                        <HeaderDetailRow
                                                            label="From"
                                                            value={
                                                                body !== null &&
                                                                body.fromHeader.length > 0
                                                                    ? body.fromHeader
                                                                    : entry.fromAddress
                                                            }
                                                        />
                                                        <HeaderDetailRow
                                                            label="To"
                                                            value={
                                                                body !== null &&
                                                                body.toHeader.length > 0
                                                                    ? body.toHeader
                                                                    : entry.toAddresses
                                                            }
                                                        />
                                                        {body !== null && body.ccHeader !== null ? (
                                                            <HeaderDetailRow
                                                                label="Cc"
                                                                value={body.ccHeader}
                                                            />
                                                        ) : null}
                                                        {body !== null &&
                                                        body.replyToHeader !== null ? (
                                                            <HeaderDetailRow
                                                                label="Reply-To"
                                                                value={body.replyToHeader}
                                                            />
                                                        ) : null}
                                                        <HeaderDetailRow
                                                            label="Date"
                                                            value={
                                                                body !== null &&
                                                                body.dateHeader !== null &&
                                                                body.dateHeader.length > 0
                                                                    ? body.dateHeader
                                                                    : formatFullDate(entry.dateMs)
                                                            }
                                                        />
                                                        <HeaderDetailRow
                                                            label="Folder"
                                                            value={entry.folderPath}
                                                        />
                                                        {entry.messageId !== null ? (
                                                            <HeaderDetailRow
                                                                label="Message-ID"
                                                                value={entry.messageId}
                                                            />
                                                        ) : null}
                                                        <HeaderDetailRow
                                                            label="Size"
                                                            value={formatByteSize(entry.sizeBytes)}
                                                        />
                                                    </Card.Body>
                                                </Card>
                                            </Animated.View>
                                        ) : null}

                                        <Separator />

                                        {body !== null ? (
                                            <PgpStatusBanner
                                                isSigned={
                                                    body.pgpSigned !== null ||
                                                    (decryptedBody !== null &&
                                                        decryptedBody.pgpSigned !== null)
                                                }
                                                isEncrypted={pgpEncrypted !== null}
                                                isDecrypted={isDecrypted}
                                                isChecking={isCheckingPgp}
                                                verification={pgpVerification}
                                                discoveredWkdKey={discoveredWkdKey}
                                                onCheckWkd={() => {
                                                    handleCheckWkd(entry);
                                                }}
                                            />
                                        ) : null}

                                        {hasBothFormats ? (
                                            <View className="flex-row gap-2 px-4 pt-3">
                                                <Chip
                                                    size="sm"
                                                    variant={
                                                        renderMode === "html"
                                                            ? "primary"
                                                            : "secondary"
                                                    }
                                                    color={
                                                        renderMode === "html" ? "accent" : "default"
                                                    }
                                                    onPress={() => {
                                                        setRenderModeById((prev) => {
                                                            const next = new Map<
                                                                string,
                                                                "html" | "plain"
                                                            >(prev);
                                                            next.set(entry.id, "html");
                                                            return next;
                                                        });
                                                    }}
                                                >
                                                    <Chip.Label>HTML</Chip.Label>
                                                </Chip>
                                                <Chip
                                                    size="sm"
                                                    variant={
                                                        renderMode === "plain"
                                                            ? "primary"
                                                            : "secondary"
                                                    }
                                                    color={
                                                        renderMode === "plain"
                                                            ? "accent"
                                                            : "default"
                                                    }
                                                    onPress={() => {
                                                        setRenderModeById((prev) => {
                                                            const next = new Map<
                                                                string,
                                                                "html" | "plain"
                                                            >(prev);
                                                            next.set(entry.id, "plain");
                                                            return next;
                                                        });
                                                    }}
                                                >
                                                    <Chip.Label>Plain text</Chip.Label>
                                                </Chip>
                                            </View>
                                        ) : null}

                                        {isLoadingBody ? (
                                            <View className="items-center gap-3 py-12">
                                                <Spinner size="md" color={accent} />
                                                <Text className="font-normal text-sm text-muted">
                                                    Loading message...
                                                </Text>
                                            </View>
                                        ) : bodyError !== null ? (
                                            <View className="items-center gap-3 px-6 py-10">
                                                <Ionicons
                                                    name="alert-circle-outline"
                                                    size={28}
                                                    color={danger}
                                                />
                                                <Text className="text-center text-base font-semibold text-foreground">
                                                    Could not load message
                                                </Text>
                                                <Text className="font-normal text-center text-sm text-muted">
                                                    {bodyError}
                                                </Text>
                                                <Button
                                                    size="sm"
                                                    variant="secondary"
                                                    onPress={() => {
                                                        retryLoadBody(entry);
                                                    }}
                                                >
                                                    <Ionicons
                                                        name="refresh-outline"
                                                        size={16}
                                                        color={foreground}
                                                    />
                                                    <Button.Label>Retry</Button.Label>
                                                </Button>
                                            </View>
                                        ) : effectiveBody !== null ? (
                                            <View className="pt-1 pb-2">
                                                {effectiveBody.calendarEvent !== null &&
                                                renderCalendar ? (
                                                    <CalendarInviteCard
                                                        event={effectiveBody.calendarEvent}
                                                    />
                                                ) : null}

                                                {pgpEncrypted !== null && !isDecrypted ? (
                                                    <View className="mx-4 my-3 gap-3 rounded-2xl border border-border bg-surface p-4">
                                                        <View className="flex-row items-center gap-2">
                                                            <Ionicons
                                                                name="lock-closed-outline"
                                                                size={20}
                                                                color={accent}
                                                            />
                                                            <Text className="flex-1 text-sm font-semibold text-foreground">
                                                                {isDecrypting
                                                                    ? "Decrypting message..."
                                                                    : decryptState !== undefined &&
                                                                        decryptState.status ===
                                                                            "missing-key"
                                                                      ? "Private key required"
                                                                      : "Enter OpenPGP passphrase"}
                                                            </Text>
                                                        </View>

                                                        {decryptState !== undefined &&
                                                        decryptState.errorMessage !== null ? (
                                                            <Text
                                                                selectable
                                                                className="font-normal text-xs text-danger"
                                                            >
                                                                {decryptState.errorMessage}
                                                            </Text>
                                                        ) : null}

                                                        {decryptState !== undefined &&
                                                        decryptState.status === "missing-key" ? (
                                                            <Text className="font-normal text-xs text-muted">
                                                                Import this account&apos;s OpenPGP
                                                                private key to decrypt incoming
                                                                PGP/MIME messages.
                                                            </Text>
                                                        ) : !isDecrypting ? (
                                                            <View className="gap-2.5">
                                                                <Input
                                                                    placeholder="PGP key passphrase"
                                                                    secureTextEntry
                                                                    autoCapitalize="none"
                                                                    autoCorrect={false}
                                                                    value={passphraseValue}
                                                                    onChangeText={(nextValue) => {
                                                                        setPassphraseById(
                                                                            (prev) => {
                                                                                const next =
                                                                                    new Map<
                                                                                        string,
                                                                                        string
                                                                                    >(prev);
                                                                                next.set(
                                                                                    entry.id,
                                                                                    nextValue,
                                                                                );
                                                                                return next;
                                                                            },
                                                                        );
                                                                    }}
                                                                />
                                                                <View className="flex-row items-center justify-between gap-3 py-0.5">
                                                                    <Text className="font-normal flex-1 text-xs text-muted">
                                                                        Remember passphrase in
                                                                        device keystore
                                                                    </Text>
                                                                    <Switch
                                                                        isSelected={
                                                                            rememberPassphrase
                                                                        }
                                                                        onSelectedChange={
                                                                            setRememberPassphrase
                                                                        }
                                                                    />
                                                                </View>
                                                                <Button
                                                                    size="sm"
                                                                    onPress={() => {
                                                                        setDecryptingIds((prev) => {
                                                                            const next =
                                                                                new Set<string>(
                                                                                    prev,
                                                                                );
                                                                            next.add(entry.id);
                                                                            return next;
                                                                        });
                                                                        attemptDecrypt(
                                                                            entry,
                                                                            pgpEncrypted.armoredMessage,
                                                                            passphraseValue.length >
                                                                                0
                                                                                ? passphraseValue
                                                                                : null,
                                                                            rememberPassphrase,
                                                                            false,
                                                                        );
                                                                    }}
                                                                >
                                                                    <Ionicons
                                                                        name="lock-open-outline"
                                                                        size={16}
                                                                        color={accentForeground}
                                                                    />
                                                                    <Button.Label>
                                                                        Decrypt
                                                                    </Button.Label>
                                                                </Button>
                                                            </View>
                                                        ) : (
                                                            <Spinner size="sm" color={accent} />
                                                        )}
                                                    </View>
                                                ) : renderMode === "html" &&
                                                  effectiveBody.htmlBody !== null ? (
                                                    <HtmlEmailBody
                                                        html={effectiveBody.htmlBody}
                                                        hasRemoteImages={
                                                            effectiveBody.hasRemoteImages
                                                        }
                                                        inlineCidDataUrls={
                                                            effectiveBody.inlineCidDataUrls
                                                        }
                                                    />
                                                ) : effectiveBody.textBody !== null ? (
                                                    <ColorizedEmailBody
                                                        body={effectiveBody.textBody}
                                                        colorize={colorizePlain}
                                                    />
                                                ) : (
                                                    <Text className="font-normal px-4 py-6 text-sm text-muted">
                                                        This message has no displayable body.
                                                    </Text>
                                                )}

                                                {effectiveBody.deliveryStatus !== null ? (
                                                    <Card className="mx-4 my-2">
                                                        <Card.Header>
                                                            <Card.Title>Delivery status</Card.Title>
                                                        </Card.Header>
                                                        <Card.Body className="pt-2">
                                                            <ColorizedEmailBody
                                                                body={effectiveBody.deliveryStatus}
                                                                colorize={colorizeDsn}
                                                            />
                                                        </Card.Body>
                                                    </Card>
                                                ) : null}

                                                {effectiveBody.rfc822Summary !== null ? (
                                                    <Card className="mx-4 my-2">
                                                        <Card.Header>
                                                            <Card.Title>
                                                                Attached message
                                                            </Card.Title>
                                                        </Card.Header>
                                                        <Card.Body className="pt-2">
                                                            <ColorizedEmailBody
                                                                body={effectiveBody.rfc822Summary}
                                                                colorize={colorizeRfc822}
                                                            />
                                                        </Card.Body>
                                                    </Card>
                                                ) : null}

                                                <AttachmentList attachments={visibleAttachments} />
                                            </View>
                                        ) : null}
                                    </Animated.View>
                                ) : null}
                            </View>
                        </View>
                    );
                })}
            </ScrollView>

            <View
                className="gap-2 border-t border-border bg-background px-4 pt-3"
                style={{ paddingBottom: bottomPadding }}
            >
                {activeIsPreparingQuote ? (
                    <View className="flex-row items-center justify-center gap-2">
                        <Spinner size="sm" color={accent} />
                        <Text className="font-normal text-xs text-muted">
                            {activeIsDecrypting
                                ? "Waiting for message decryption..."
                                : "Loading message..."}
                        </Text>
                    </View>
                ) : null}
                <View className="flex-row gap-3">
                    <Button
                        className="flex-1"
                        isDisabled={activeIsPreparingQuote}
                        onPress={() => {
                            handleComposeOpen("Reply");
                        }}
                    >
                        <Ionicons name="arrow-undo-outline" size={18} color={accentForeground} />
                        <Button.Label>Reply</Button.Label>
                    </Button>
                    <Button
                        variant="secondary"
                        className="flex-1"
                        isDisabled={activeIsPreparingQuote}
                        onPress={() => {
                            handleComposeOpen("Forward");
                        }}
                    >
                        <Ionicons name="arrow-redo-outline" size={18} color={foreground} />
                        <Button.Label>Forward</Button.Label>
                    </Button>
                </View>
            </View>
        </View>
    );
}
