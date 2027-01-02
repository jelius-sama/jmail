/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import {
    Button,
    Dialog,
    FieldError,
    Input,
    Label,
    Radio,
    RadioGroup,
    Separator,
    Spinner,
    Switch,
    TextField,
    useThemeColor,
    useToast,
} from "heroui-native";
import { useAtomValue, useSetAtom } from "jotai";
import { Fragment, useMemo, useState } from "react";
import type { ReactElement } from "react";
import {
    Alert,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    Text,
    TextInput,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    assembleRfc5322Message,
    buildMimeContentEntity,
    buildPublicKeyAttachment,
    createTcpImapTransport,
    createTcpSmtpTransport,
    decodeBase64ToUint8Array,
    encodeBytesToBase64,
    encryptPgpMimeContent,
    lookupWkdKey,
    parseRecipientAddresses,
    signPgpMimeContent,
    wrapPgpEncryptedEntity,
    wrapPgpSignedEntity,
} from "@/src/mail";
import type { OutgoingAttachment, RecipientPublicKeyInput } from "@/src/mail";
import {
    accountsAtom,
    deleteDraft,
    deleteRemoteDraftByUidAsync,
    draftsAtom,
    getAccountCredentials,
    getAccountDisplayColor,
    getAccountPgpPassphrase,
    getAccountPgpPrivateKey,
    getCachedWkdKey,
    getDecryptedPrivateKeyArmored,
    getDraftById,
    getPgpKeyByIdOrKeyId,
    getStoredKeyPassphrase,
    listDrafts,
    listMailFolders,
    listMailMessages,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSettingsAtom,
    pgpKeysAtom,
    saveAccountPgpPassphrase,
    saveDraft,
    saveStoredKeyPassphrase,
    syncDraftToImapAsync,
} from "@/src/state";
import type { DraftSigningOverride, StoredAccount, StoredDraft } from "@/src/state";
import { logError, logInfo, logWarn } from "@/src/utils";

import type { RootStackParamList } from "@/src/screen/types";

type ComposeScreenProps = NativeStackScreenProps<RootStackParamList, "compose">;

function formatFileSize(bytes: number): string {
    if (bytes < 1024) {
        return `${String(bytes)} B`;
    }

    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildInitialBody(rawBody: string | null, account: StoredAccount | null): string {
    const signature =
        account !== null && account.signature !== null && account.signature.trim().length > 0
            ? `\n\n-- \n${account.signature.trim()}`
            : "";

    if (rawBody !== null && rawBody.length > 0) {
        return `${signature}\n\n${rawBody}`;
    }

    return signature;
}

export default function ComposeScreen({ navigation, route }: ComposeScreenProps): ReactElement {
    const insets = useSafeAreaInsets();
    const { toast } = useToast();
    const accounts = useAtomValue(accountsAtom);
    const folders = useAtomValue(mailFoldersAtom);
    const mailSettings = useAtomValue(mailSettingsAtom);
    const pgpKeys = useAtomValue(pgpKeysAtom);
    const setDrafts = useSetAtom(draftsAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);

    const [existingDraft] = useState<StoredDraft | null>(() =>
        route.params.draftId !== null ? getDraftById(route.params.draftId) : null,
    );
    const [activeDraftId, setActiveDraftId] = useState<string | null>(
        existingDraft !== null ? existingDraft.id : null,
    );
    const [activeRemoteFolder, setActiveRemoteFolder] = useState<string | null>(
        existingDraft !== null ? existingDraft.remoteFolderPath : route.params.remoteFolderPath,
    );
    const [activeRemoteUid, setActiveRemoteUid] = useState<number | null>(
        existingDraft !== null ? existingDraft.remoteUid : route.params.remoteUid,
    );

    const [accent, accentForeground, foreground, muted] = useThemeColor([
        "accent",
        "accent-foreground",
        "foreground",
        "muted",
    ]);

    const initialAccountId =
        existingDraft !== null ? existingDraft.accountId : route.params.accountId;

    const defaultAccount = useMemo<StoredAccount | null>(() => {
        if (accounts.length === 0) {
            return null;
        }

        if (initialAccountId !== null) {
            const matched = accounts.find((entry) => entry.id === initialAccountId);
            if (matched !== undefined) {
                return matched;
            }
        }

        return accounts[0];
    }, [accounts, initialAccountId]);

    const [selectedAccountId, setSelectedAccountId] = useState<string | null>(
        defaultAccount !== null ? defaultAccount.id : null,
    );
    const activeAccount =
        selectedAccountId !== null
            ? accounts.find((entry) => entry.id === selectedAccountId)
            : undefined;
    const resolvedAccount = activeAccount !== undefined ? activeAccount : defaultAccount;
    const resolvedAccountIndex =
        resolvedAccount !== null
            ? Math.max(
                  accounts.findIndex((entry) => entry.id === resolvedAccount.id),
                  0,
              )
            : 0;

    const [toText, setToText] = useState<string>(
        existingDraft !== null
            ? existingDraft.toText
            : route.params.to !== null
              ? route.params.to
              : "",
    );
    const [ccText, setCcText] = useState<string>(
        existingDraft !== null
            ? existingDraft.ccText
            : route.params.cc !== null
              ? route.params.cc
              : "",
    );
    const [bccText, setBccText] = useState<string>(
        existingDraft !== null ? existingDraft.bccText : "",
    );
    const [showCcBcc, setShowCcBcc] = useState<boolean>(
        (existingDraft !== null &&
            (existingDraft.ccText.length > 0 || existingDraft.bccText.length > 0)) ||
            (route.params.cc !== null && route.params.cc.length > 0),
    );
    const [subject, setSubject] = useState<string>(
        existingDraft !== null
            ? existingDraft.subject
            : route.params.subject !== null
              ? route.params.subject
              : "",
    );
    const [body, setBody] = useState<string>(() =>
        existingDraft !== null
            ? existingDraft.body
            : buildInitialBody(route.params.body, resolvedAccount),
    );
    const [attachments, setAttachments] = useState<Array<OutgoingAttachment>>(
        existingDraft !== null ? existingDraft.attachments : [],
    );
    const [signingOverride, setSigningOverride] = useState<DraftSigningOverride>(
        existingDraft !== null ? existingDraft.signingOverride : "default",
    );
    const [isSigningOpen, setIsSigningOpen] = useState<boolean>(false);
    const [isAccountPickerOpen, setIsAccountPickerOpen] = useState<boolean>(false);

    const [isSending, setIsSending] = useState<boolean>(false);
    const [isSavingDraft, setIsSavingDraft] = useState<boolean>(false);
    const [isAttaching, setIsAttaching] = useState<boolean>(false);
    const [isPassphraseOpen, setIsPassphraseOpen] = useState<boolean>(false);
    const [passphraseInput, setPassphraseInput] = useState<string>("");
    const [rememberPassphrase, setRememberPassphrase] = useState<boolean>(true);
    const [passphraseError, setPassphraseError] = useState<string | null>(null);

    const globalSignEnabled = mailSettings.defaults.pgpAutoSign;
    const willSign =
        signingOverride === "sign" ? true : signingOverride === "none" ? false : globalSignEnabled;

    const signingSummary =
        signingOverride === "default"
            ? globalSignEnabled
                ? "Default (sign)"
                : "Default (don't sign)"
            : signingOverride === "sign"
              ? "Sign this message"
              : "Don't sign";

    const screenTitle =
        route.params.mode === "reply"
            ? "Reply"
            : route.params.mode === "forward"
              ? "Forward"
              : "New message";

    const isDirty =
        toText.trim().length > 0 ||
        ccText.trim().length > 0 ||
        bccText.trim().length > 0 ||
        subject.trim().length > 0 ||
        attachments.length > 0 ||
        body.trim().length > 0;

    const activeInReplyTo =
        existingDraft !== null ? existingDraft.inReplyTo : route.params.inReplyTo;
    const activeMode = existingDraft !== null ? existingDraft.mode : route.params.mode;

    async function handleSaveDraft(closeAfter: boolean): Promise<void> {
        if (resolvedAccount === null) {
            toast.show({
                variant: "danger",
                label: "Cannot save draft",
                description: "No account is selected.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            return;
        }

        setIsSavingDraft(true);
        const saved = saveDraft({
            id: activeDraftId,
            accountId: resolvedAccount.id,
            mode: activeMode,
            toText,
            ccText,
            bccText,
            subject,
            body,
            inReplyTo: activeInReplyTo,
            signingOverride,
            attachments,
        });
        const draftForSync: StoredDraft = {
            ...saved,
            remoteFolderPath: activeRemoteFolder,
            remoteUid: activeRemoteUid,
        };
        setActiveDraftId(saved.id);
        setDrafts(listDrafts());

        let syncWarning: string | null = null;

        try {
            const synced = await syncDraftToImapAsync(resolvedAccount, draftForSync, folders);
            setDrafts(listDrafts());
            setFolders(listMailFolders());
            setMessages(listMailMessages());

            if (synced.remoteUid !== null && synced.remoteFolderPath !== null) {
                setActiveDraftId(null);
                setActiveRemoteFolder(synced.remoteFolderPath);
                setActiveRemoteUid(synced.remoteUid);
            } else {
                syncWarning = "Saved locally (server did not return APPENDUID).";
            }
        } catch (syncError: unknown) {
            const details = syncError instanceof Error ? syncError.message : String(syncError);
            logWarn("drafts", "Failed syncing draft to IMAP", details);
            syncWarning = "Saved locally; server Drafts sync failed.";
        } finally {
            setIsSavingDraft(false);
        }

        toast.show({
            variant: syncWarning !== null ? "warning" : "success",
            label: "Draft saved",
            description:
                syncWarning !== null ? syncWarning : "Saved locally and synced to IMAP Drafts.",
            actionLabel: "Close",
            onActionPress: ({ hide }) => {
                hide();
            },
        });

        if (closeAfter) {
            navigation.goBack();
        }
    }

    function handleCancelPress(): void {
        if (!isDirty || isSending || isSavingDraft) {
            navigation.goBack();
            return;
        }

        Alert.alert(
            activeDraftId !== null ? "Save changes to draft?" : "Save as draft?",
            "Save this message under Folders > Drafts to resume later, or discard it.",
            [
                { text: "Keep editing", style: "cancel" },
                {
                    text: "Discard",
                    style: "destructive",
                    onPress(): void {
                        if (activeDraftId !== null) {
                            deleteDraft(activeDraftId);
                            setDrafts(listDrafts());
                        }

                        if (
                            activeRemoteFolder !== null &&
                            activeRemoteUid !== null &&
                            resolvedAccount !== null
                        ) {
                            void deleteRemoteDraftByUidAsync(
                                resolvedAccount,
                                activeRemoteFolder,
                                activeRemoteUid,
                            ).then(function afterRemoteDelete(): void {
                                setFolders(listMailFolders());
                                setMessages(listMailMessages());
                            });
                        }

                        navigation.goBack();
                    },
                },
                {
                    text: "Save draft",
                    onPress(): void {
                        void handleSaveDraft(true);
                    },
                },
            ],
        );
    }

    async function handleAttachFile(): Promise<void> {
        setIsAttaching(true);

        try {
            const result = await getDocumentAsync({
                type: "*/*",
                copyToCacheDirectory: true,
                multiple: false,
            });

            if (result.canceled || result.assets.length === 0) {
                return;
            }

            const asset = result.assets[0];
            const bytes = await new File(asset.uri).bytes();
            const contentBase64 = encodeBytesToBase64(bytes);
            const mimeType =
                asset.mimeType !== undefined ? asset.mimeType : "application/octet-stream";

            setAttachments((previous) => [
                ...previous,
                {
                    id: `${asset.name}-${String(Date.now())}`,
                    filename: asset.name,
                    mimeType,
                    contentBase64,
                    sizeBytes: bytes.byteLength,
                },
            ]);
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("compose", "Failed to attach file", details);
            toast.show({
                variant: "danger",
                label: "Could not attach file",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsAttaching(false);
        }
    }

    async function findRecipientPublicKey(
        address: string,
    ): Promise<RecipientPublicKeyInput | null> {
        const lower = address.trim().toLowerCase();
        const storedMatch = pgpKeys.find((entry) =>
            entry.userIds.some((uid) => uid.toLowerCase().includes(lower)),
        );

        if (storedMatch !== undefined) {
            return { armored: storedMatch.publicKeyArmored, binary: null };
        }

        const cachedWkd = getCachedWkdKey(lower);

        if (cachedWkd !== null) {
            return { armored: null, binary: decodeBase64ToUint8Array(cachedWkd.keyBase64) };
        }

        const fetched = await lookupWkdKey(lower, mailSettings.wkd);

        if (fetched !== null) {
            return { armored: null, binary: fetched.keyBytes };
        }

        return null;
    }

    async function performSend(providedPassphrase: string | null): Promise<void> {
        if (resolvedAccount === null) {
            toast.show({
                variant: "danger",
                label: "No sending account",
                description: "Add an account before sending mail.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            return;
        }

        const parsedTo = parseRecipientAddresses(toText);
        const parsedCc = parseRecipientAddresses(ccText);
        const parsedBcc = parseRecipientAddresses(bccText);
        const invalidAll = [...parsedTo.invalid, ...parsedCc.invalid, ...parsedBcc.invalid];

        if (invalidAll.length > 0) {
            toast.show({
                variant: "danger",
                label: "Invalid recipient address",
                description: `Check: ${invalidAll[0]}`,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            return;
        }

        const envelopeRecipients = [
            ...parsedTo.addresses,
            ...parsedCc.addresses,
            ...parsedBcc.addresses,
        ];

        if (envelopeRecipients.length === 0) {
            toast.show({
                variant: "danger",
                label: "Missing recipient",
                description: "Enter at least one recipient email address.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            return;
        }

        setIsSending(true);
        setPassphraseError(null);

        try {
            const credentials = await getAccountCredentials(resolvedAccount);

            if (credentials === null) {
                throw new Error(`Missing stored credentials for ${resolvedAccount.email}.`);
            }

            const assignedKey =
                resolvedAccount.pgpKeyId !== null
                    ? getPgpKeyByIdOrKeyId(resolvedAccount.pgpKeyId)
                    : null;

            const finalAttachments: Array<OutgoingAttachment> = [...attachments];

            if (mailSettings.defaults.pgpAttachKey && assignedKey !== null) {
                finalAttachments.push(
                    buildPublicKeyAttachment(assignedKey.publicKeyArmored, assignedKey.keyId),
                );
            }

            const baseEntity = buildMimeContentEntity(body, finalAttachments);
            let outgoingEntity = baseEntity;

            let signingPrivateKeyArmored: string | null = null;
            let effectivePassphrase: string | null = null;
            let useNewKeyStore = false;

            if (willSign) {
                const encryptedPrivate =
                    assignedKey !== null && assignedKey.hasPrivateKey
                        ? await getDecryptedPrivateKeyArmored(assignedKey.id)
                        : null;

                if (encryptedPrivate !== null) {
                    signingPrivateKeyArmored = encryptedPrivate;
                    useNewKeyStore = true;
                } else {
                    signingPrivateKeyArmored = await getAccountPgpPrivateKey(resolvedAccount.id);
                }

                if (signingPrivateKeyArmored === null) {
                    throw new Error(
                        "Signing is enabled, but no OpenPGP private key is assigned to this account. Assign a key in Settings or choose Don't sign.",
                    );
                }

                const storedPass =
                    providedPassphrase === null
                        ? useNewKeyStore && assignedKey !== null
                            ? await getStoredKeyPassphrase(assignedKey.id)
                            : await getAccountPgpPassphrase(resolvedAccount.id)
                        : null;
                effectivePassphrase = providedPassphrase !== null ? providedPassphrase : storedPass;
            }

            let recipientEncryptionKeys: Array<RecipientPublicKeyInput> = [];

            if (mailSettings.defaults.pgpOpportunisticEncrypt) {
                const resolvedKeys: Array<RecipientPublicKeyInput> = [];
                let allHaveKeys = true;

                for (const address of envelopeRecipients) {
                    const keyInput = await findRecipientPublicKey(address);

                    if (keyInput === null) {
                        allHaveKeys = false;
                        break;
                    }

                    resolvedKeys.push(keyInput);
                }

                if (allHaveKeys && resolvedKeys.length > 0) {
                    // Encrypt to self as well so the sender can read the copy saved in Sent.
                    if (assignedKey !== null) {
                        resolvedKeys.push({
                            armored: assignedKey.publicKeyArmored,
                            binary: null,
                        });
                    } else if (signingPrivateKeyArmored !== null) {
                        resolvedKeys.push({
                            armored: signingPrivateKeyArmored,
                            binary: null,
                        });
                    } else {
                        const legacyPrivate = await getAccountPgpPrivateKey(resolvedAccount.id);

                        if (legacyPrivate !== null) {
                            resolvedKeys.push({ armored: legacyPrivate, binary: null });
                        }
                    }

                    recipientEncryptionKeys = resolvedKeys;
                }
            }

            if (recipientEncryptionKeys.length > 0) {
                const encrypted = await encryptPgpMimeContent(
                    baseEntity.entity,
                    recipientEncryptionKeys,
                    signingPrivateKeyArmored,
                    effectivePassphrase,
                );

                if (encrypted.status === "needs-passphrase") {
                    setPassphraseError(encrypted.errorMessage);
                    setIsPassphraseOpen(true);
                    return;
                }

                if (encrypted.status !== "ok" || encrypted.armoredOutput === null) {
                    throw new Error(
                        encrypted.errorMessage !== null
                            ? encrypted.errorMessage
                            : "Could not encrypt outgoing message.",
                    );
                }

                outgoingEntity = wrapPgpEncryptedEntity(encrypted.armoredOutput);
            } else if (willSign && signingPrivateKeyArmored !== null) {
                const signed = await signPgpMimeContent(
                    baseEntity.entity,
                    signingPrivateKeyArmored,
                    effectivePassphrase,
                );

                if (signed.status === "needs-passphrase") {
                    setPassphraseError(signed.errorMessage);
                    setIsPassphraseOpen(true);
                    return;
                }

                if (signed.status !== "ok" || signed.armoredOutput === null) {
                    throw new Error(
                        signed.errorMessage !== null
                            ? signed.errorMessage
                            : "Could not sign outgoing message.",
                    );
                }

                outgoingEntity = wrapPgpSignedEntity(baseEntity.entity, signed.armoredOutput);
            }

            if (
                willSign &&
                rememberPassphrase &&
                providedPassphrase !== null &&
                providedPassphrase.length > 0
            ) {
                if (useNewKeyStore && assignedKey !== null) {
                    await saveStoredKeyPassphrase(assignedKey.id, providedPassphrase);
                } else {
                    await saveAccountPgpPassphrase(resolvedAccount.id, providedPassphrase);
                }
            }

            const rawMessage = assembleRfc5322Message(
                {
                    fromName: resolvedAccount.label,
                    fromAddress: resolvedAccount.email,
                    to: parsedTo.addresses,
                    cc: parsedCc.addresses,
                    subject: subject.trim(),
                    inReplyTo: activeInReplyTo,
                    dateMs: Date.now(),
                },
                outgoingEntity,
            );

            const smtp = createTcpSmtpTransport();
            await smtp.sendMessage(
                {
                    host: resolvedAccount.smtpHost,
                    port: resolvedAccount.smtpPort,
                    security: resolvedAccount.smtpSecurity,
                    username: resolvedAccount.smtpUsername,
                    password: credentials.smtpPassword,
                },
                {
                    from: resolvedAccount.email,
                    recipients: envelopeRecipients,
                    rawMessage,
                },
            );

            let sentCopyWarning: string | null = null;
            const configuredCopyTo = mailSettings.defaults.copyTo.trim();
            const sentFolderMatch = folders.find(
                (folder) => folder.accountId === resolvedAccount.id && folder.specialUse === "sent",
            );
            const targetSentFolder =
                configuredCopyTo.length > 0
                    ? configuredCopyTo
                    : sentFolderMatch !== undefined
                      ? sentFolderMatch.path
                      : null;

            if (targetSentFolder !== null) {
                try {
                    const imap = createTcpImapTransport();
                    await imap.appendMessage(
                        {
                            host: resolvedAccount.imapHost,
                            port: resolvedAccount.imapPort,
                            security: resolvedAccount.imapSecurity,
                            username: resolvedAccount.imapUsername,
                            password: credentials.imapPassword,
                        },
                        targetSentFolder,
                        ["\\Seen"],
                        rawMessage,
                    );
                } catch (appendError: unknown) {
                    const details =
                        appendError instanceof Error ? appendError.message : String(appendError);
                    logWarn("compose", `Failed saving sent copy to ${targetSentFolder}`, details);
                    sentCopyWarning = `Sent via SMTP, but could not save a copy to "${targetSentFolder}".`;
                }
            }

            logInfo(
                "compose",
                "Message sent",
                JSON.stringify({
                    accountId: resolvedAccount.id,
                    signed: willSign,
                    encrypted: recipientEncryptionKeys.length > 0,
                    attachmentCount: attachments.length,
                }),
            );

            if (activeDraftId !== null) {
                deleteDraft(activeDraftId);
                setDrafts(listDrafts());
            }

            if (activeRemoteFolder !== null && activeRemoteUid !== null) {
                void deleteRemoteDraftByUidAsync(
                    resolvedAccount,
                    activeRemoteFolder,
                    activeRemoteUid,
                ).then(function afterRemoteDelete(): void {
                    setFolders(listMailFolders());
                    setMessages(listMailMessages());
                });
            }

            setIsPassphraseOpen(false);
            setPassphraseInput("");

            toast.show({
                variant: sentCopyWarning !== null ? "warning" : "success",
                label: "Message sent",
                description:
                    sentCopyWarning !== null
                        ? sentCopyWarning
                        : recipientEncryptionKeys.length > 0
                          ? "Encrypted and sent via SMTP."
                          : willSign
                            ? "Signed and sent via SMTP."
                            : "Sent via SMTP.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            navigation.goBack();
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("compose", "Failed to send message", details);
            toast.show({
                variant: "danger",
                label: "Could not send message",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsSending(false);
        }
    }

    const topPadding = Math.max(insets.top, 12);
    const bottomPadding = Math.max(insets.bottom, 12);

    return (
        <>
            <KeyboardAvoidingView
                className="flex-1 bg-background"
                behavior={Platform.OS === "ios" ? "padding" : "height"}
                style={{ paddingTop: topPadding }}
            >
                <View className="flex-row items-center justify-between border-b border-border px-4 py-3">
                    <Pressable hitSlop={8} onPress={handleCancelPress} disabled={isSending}>
                        <Text className="text-base font-medium text-foreground">Cancel</Text>
                    </Pressable>

                    <View className="flex-row items-center gap-2">
                        <Button
                            size="sm"
                            variant="ghost"
                            isDisabled={
                                isSending || isSavingDraft || !isDirty || resolvedAccount === null
                            }
                            onPress={() => {
                                void handleSaveDraft(false);
                            }}
                        >
                            <Button.Label>{isSavingDraft ? "Saving..." : "Save"}</Button.Label>
                        </Button>
                        <Button
                            size="sm"
                            variant="primary"
                            isDisabled={isSending || resolvedAccount === null}
                            onPress={() => {
                                void performSend(null);
                            }}
                        >
                            {isSending ? <Spinner size="sm" color={accentForeground} /> : null}
                            <Button.Label>{isSending ? "Sending..." : "Send"}</Button.Label>
                        </Button>
                    </View>
                </View>

                <ScrollView
                    className="flex-1"
                    contentContainerClassName="pb-6"
                    keyboardShouldPersistTaps="handled"
                >
                    <View className="px-4 pt-4 pb-2">
                        <Text className="text-2xl font-bold text-foreground">{screenTitle}</Text>
                    </View>

                    <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
                        <Text className="font-normal w-16 text-sm text-muted">To</Text>
                        <TextInput
                            className="font-normal flex-1 text-base text-foreground"
                            placeholder="recipient@example.com"
                            placeholderTextColor={muted}
                            value={toText}
                            autoCapitalize="none"
                            autoCorrect={false}
                            keyboardType="email-address"
                            onChangeText={setToText}
                        />
                        {!showCcBcc ? (
                            <Pressable
                                hitSlop={8}
                                onPress={() => {
                                    setShowCcBcc(true);
                                }}
                            >
                                <Text className="text-xs font-semibold text-accent">Cc/Bcc</Text>
                            </Pressable>
                        ) : null}
                    </View>

                    {showCcBcc ? (
                        <>
                            <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
                                <Text className="font-normal w-16 text-sm text-muted">Cc</Text>
                                <TextInput
                                    className="font-normal flex-1 text-base text-foreground"
                                    placeholder="cc@example.com"
                                    placeholderTextColor={muted}
                                    value={ccText}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    keyboardType="email-address"
                                    onChangeText={setCcText}
                                />
                            </View>
                            <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
                                <Text className="font-normal w-16 text-sm text-muted">Bcc</Text>
                                <TextInput
                                    className="font-normal flex-1 text-base text-foreground"
                                    placeholder="bcc@example.com"
                                    placeholderTextColor={muted}
                                    value={bccText}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    keyboardType="email-address"
                                    onChangeText={setBccText}
                                />
                            </View>
                        </>
                    ) : null}

                    <Pressable
                        className="flex-row items-center gap-3 border-b border-border px-4 py-3"
                        onPress={() => {
                            if (accounts.length > 1) {
                                setIsAccountPickerOpen(true);
                            }
                        }}
                    >
                        <Text className="font-normal w-16 text-sm text-muted">From</Text>
                        {resolvedAccount !== null ? (
                            <View className="flex-1 flex-row items-center gap-2">
                                <View
                                    className="h-2.5 w-2.5 rounded-full"
                                    style={{
                                        backgroundColor: getAccountDisplayColor(
                                            resolvedAccount,
                                            resolvedAccountIndex,
                                        ),
                                    }}
                                />
                                <Text
                                    numberOfLines={1}
                                    className="font-normal flex-1 text-base text-foreground"
                                >
                                    {resolvedAccount.email}
                                </Text>
                                {accounts.length > 1 ? (
                                    <Text className="text-xs font-semibold text-accent">
                                        Change
                                    </Text>
                                ) : null}
                            </View>
                        ) : (
                            <Text className="font-normal flex-1 text-base text-danger">
                                No account
                            </Text>
                        )}
                    </Pressable>

                    <View className="flex-row items-center gap-3 border-b border-border px-4 py-3">
                        <Text className="font-normal w-16 text-sm text-muted">Subject</Text>
                        <TextInput
                            className="font-normal flex-1 text-base text-foreground"
                            placeholder="Subject"
                            placeholderTextColor={muted}
                            value={subject}
                            onChangeText={setSubject}
                        />
                    </View>

                    <View className="border-b border-border px-4 py-3">
                        <Pressable
                            className="flex-row items-center gap-3"
                            onPress={() => {
                                setIsSigningOpen(!isSigningOpen);
                            }}
                        >
                            <Text className="font-normal w-16 text-sm text-muted">Signing</Text>
                            <View className="flex-1 flex-row items-center gap-1.5">
                                <Text className="text-sm font-semibold text-foreground">
                                    {signingSummary}
                                </Text>
                                <Ionicons
                                    name={isSigningOpen ? "chevron-up" : "chevron-down"}
                                    size={14}
                                    color={accent}
                                />
                            </View>
                        </Pressable>

                        {isSigningOpen ? (
                            <View className="mt-3 rounded-2xl border border-border bg-surface p-3">
                                <RadioGroup
                                    value={signingOverride}
                                    onValueChange={(value) => {
                                        if (
                                            value === "default" ||
                                            value === "sign" ||
                                            value === "none"
                                        ) {
                                            setSigningOverride(value);
                                        }
                                    }}
                                >
                                    <RadioGroup.Item
                                        value="default"
                                        className="flex-row items-center justify-between gap-3 py-1.5"
                                    >
                                        <Label>
                                            Use global setting (
                                            {globalSignEnabled ? "sign" : "don't sign"})
                                        </Label>
                                        <Radio />
                                    </RadioGroup.Item>
                                    <Separator />
                                    <RadioGroup.Item
                                        value="sign"
                                        className="flex-row items-center justify-between gap-3 py-1.5"
                                    >
                                        <Label>Sign this message</Label>
                                        <Radio />
                                    </RadioGroup.Item>
                                    <Separator />
                                    <RadioGroup.Item
                                        value="none"
                                        className="flex-row items-center justify-between gap-3 py-1.5"
                                    >
                                        <Label>Don&apos;t sign this message</Label>
                                        <Radio />
                                    </RadioGroup.Item>
                                </RadioGroup>
                                <Text className="font-normal mt-2 text-xs text-muted">
                                    {mailSettings.defaults.pgpOpportunisticEncrypt
                                        ? "Opportunistic encryption is on when all recipients have keys."
                                        : "Opportunistic encryption is off in Settings."}
                                    {mailSettings.defaults.pgpAttachKey
                                        ? " Public key will be attached when available."
                                        : ""}
                                </Text>
                            </View>
                        ) : null}
                    </View>

                    <TextInput
                        className="font-normal min-h-56 px-4 py-4 text-base leading-6 text-foreground"
                        placeholder="Write your message..."
                        placeholderTextColor={muted}
                        value={body}
                        multiline
                        textAlignVertical="top"
                        onChangeText={setBody}
                    />

                    {attachments.length > 0 ? (
                        <View className="gap-2 px-4 pt-2">
                            <Text className="text-xs font-semibold text-accent">Attachments</Text>
                            {attachments.map((item) => (
                                <View
                                    key={item.id}
                                    className="flex-row items-center gap-3 rounded-xl border border-border bg-surface px-3 py-2.5"
                                >
                                    <Ionicons name="attach-outline" size={18} color={foreground} />
                                    <View className="flex-1">
                                        <Text
                                            numberOfLines={1}
                                            className="text-sm font-medium text-foreground"
                                        >
                                            {item.filename}
                                        </Text>
                                        <Text className="font-normal text-xs text-muted">
                                            {formatFileSize(item.sizeBytes)}
                                        </Text>
                                    </View>
                                    <Pressable
                                        hitSlop={8}
                                        onPress={() => {
                                            setAttachments((previous) =>
                                                previous.filter((entry) => entry.id !== item.id),
                                            );
                                        }}
                                    >
                                        <Ionicons name="close-circle" size={18} color={muted} />
                                    </Pressable>
                                </View>
                            ))}
                        </View>
                    ) : null}
                </ScrollView>

                <View
                    className="border-t border-border bg-background px-4 pt-3"
                    style={{ paddingBottom: bottomPadding }}
                >
                    <Button
                        variant="secondary"
                        className="w-full"
                        isDisabled={isAttaching || isSending}
                        onPress={() => {
                            void handleAttachFile();
                        }}
                    >
                        <Ionicons name="attach-outline" size={18} color={foreground} />
                        <Button.Label>{isAttaching ? "Attaching..." : "Attach file"}</Button.Label>
                    </Button>
                </View>
            </KeyboardAvoidingView>

            <Dialog isOpen={isAccountPickerOpen} onOpenChange={setIsAccountPickerOpen}>
                <Dialog.Portal>
                    <Dialog.Overlay />
                    <Dialog.Content className="gap-4">
                        <Dialog.Close />
                        <Dialog.Title>Send from account</Dialog.Title>
                        <RadioGroup
                            value={resolvedAccount !== null ? resolvedAccount.id : ""}
                            onValueChange={(value) => {
                                setSelectedAccountId(value);
                                setIsAccountPickerOpen(false);
                            }}
                        >
                            {accounts.map((entry, index) => (
                                <Fragment key={entry.id}>
                                    {index > 0 ? <Separator /> : null}
                                    <RadioGroup.Item
                                        value={entry.id}
                                        className="flex-row items-center justify-between gap-3 py-2"
                                    >
                                        <View className="flex-1 flex-row items-center gap-2.5">
                                            <View
                                                className="h-3 w-3 rounded-full"
                                                style={{
                                                    backgroundColor: getAccountDisplayColor(
                                                        entry,
                                                        index,
                                                    ),
                                                }}
                                            />
                                            <View className="flex-1">
                                                <Label>{entry.label}</Label>
                                                <Text className="font-normal text-xs text-muted">
                                                    {entry.email}
                                                </Text>
                                            </View>
                                        </View>
                                        <Radio />
                                    </RadioGroup.Item>
                                </Fragment>
                            ))}
                        </RadioGroup>
                    </Dialog.Content>
                </Dialog.Portal>
            </Dialog>

            <Dialog
                isOpen={isPassphraseOpen}
                onOpenChange={(isOpen) => {
                    if (!isOpen) {
                        setIsPassphraseOpen(false);
                        setPassphraseError(null);
                    }
                }}
            >
                <Dialog.Portal>
                    <Dialog.Overlay />
                    <KeyboardAvoidingView behavior="padding">
                        <Dialog.Content className="gap-4">
                            <Dialog.Close />
                            <Dialog.Title>Unlock OpenPGP key</Dialog.Title>
                            <Dialog.Description>
                                Enter your OpenPGP private key passphrase to sign this message.
                            </Dialog.Description>
                            <TextField isInvalid={passphraseError !== null}>
                                <Label>Passphrase</Label>
                                <Input
                                    variant="secondary"
                                    placeholder="Key passphrase"
                                    value={passphraseInput}
                                    secureTextEntry
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    onChangeText={(text) => {
                                        setPassphraseInput(text);
                                        setPassphraseError(null);
                                    }}
                                />
                                {passphraseError !== null ? (
                                    <FieldError>{passphraseError}</FieldError>
                                ) : null}
                            </TextField>
                            <View className="flex-row items-center justify-between gap-3">
                                <Label>Remember passphrase on device</Label>
                                <Switch
                                    isSelected={rememberPassphrase}
                                    onSelectedChange={setRememberPassphrase}
                                >
                                    <Switch.Thumb />
                                </Switch>
                            </View>
                            <Button
                                variant="primary"
                                className="w-full"
                                isDisabled={isSending || passphraseInput.length === 0}
                                onPress={() => {
                                    void performSend(passphraseInput);
                                }}
                            >
                                {isSending ? "Sending..." : "Unlock & Send"}
                            </Button>
                        </Dialog.Content>
                    </KeyboardAvoidingView>
                </Dialog.Portal>
            </Dialog>
        </>
    );
}
