/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import {
    Button,
    Card,
    Chip,
    Dialog,
    FieldError,
    Input,
    Label,
    ListGroup,
    Separator,
    TextField,
    useThemeColor,
    useToast,
} from "heroui-native";
import { useAtom, useSetAtom } from "jotai";
import { Fragment, useCallback, useState } from "react";
import type { ReactElement } from "react";
import { Alert, KeyboardAvoidingView, ScrollView, Text, View } from "react-native";

import { formatFingerprint, verifyPrivateKeyPassphrase } from "@/src/mail";
import {
    accountsAtom,
    clearStoredKeyPassphrase,
    deletePgpKey,
    getDecryptedPrivateKeyArmored,
    getStoredKeyPassphrase,
    importPgpKey,
    listAccounts,
    listPgpKeys,
    pgpKeysAtom,
    saveStoredKeyPassphrase,
} from "@/src/state";
import type { StoredPgpKey } from "@/src/state";
import { logError } from "@/src/utils";
import { SettingsSection } from "@/src/views";

function formatExpiry(expiresAt: number | null): string {
    if (expiresAt === null) {
        return "No expiry";
    }

    const formatted = new Date(expiresAt).toISOString().slice(0, 10);
    return expiresAt < Date.now() ? `Expired ${formatted}` : `Expires ${formatted}`;
}

export default function SettingsOpenPgpKeysScreen(): ReactElement {
    const { toast } = useToast();
    const [keys, setKeys] = useAtom(pgpKeysAtom);
    const setAccounts = useSetAtom(accountsAtom);
    const [unlockedIds, setUnlockedIds] = useState<Set<string>>(new Set());
    const [isImporting, setIsImporting] = useState<boolean>(false);
    const [unlockTarget, setUnlockTarget] = useState<StoredPgpKey | null>(null);
    const [passphraseInput, setPassphraseInput] = useState<string>("");
    const [passphraseError, setPassphraseError] = useState<string | null>(null);
    const [isUnlocking, setIsUnlocking] = useState<boolean>(false);

    const [accentForeground, foreground, muted] = useThemeColor([
        "accent-foreground",
        "foreground",
        "muted",
    ]);

    const refreshKeys = useCallback((): void => {
        const nextKeys = listPgpKeys();
        setKeys(nextKeys);

        void (async function loadUnlockStates(): Promise<void> {
            const nextUnlocked = new Set<string>();

            for (const keyItem of nextKeys) {
                if (keyItem.kind === "private") {
                    if (!keyItem.isPassphraseProtected) {
                        nextUnlocked.add(keyItem.id);
                    } else {
                        const saved = await getStoredKeyPassphrase(keyItem.id);
                        if (saved !== null && saved.length > 0) {
                            nextUnlocked.add(keyItem.id);
                        }
                    }
                }
            }

            setUnlockedIds(nextUnlocked);
        })();
    }, [setKeys]);

    useFocusEffect(
        useCallback(() => {
            refreshKeys();
        }, [refreshKeys]),
    );

    async function handleImportPress(): Promise<void> {
        setIsImporting(true);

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
            const file = new File(asset.uri);
            const isLikelyBinary =
                asset.name.toLowerCase().endsWith(".gpg") ||
                asset.name.toLowerCase().endsWith(".kbx");

            let imported: StoredPgpKey;

            if (isLikelyBinary) {
                const bytes = await file.bytes();
                imported = await importPgpKey({
                    armored: null,
                    binary: bytes,
                    label: asset.name.replace(/\.(asc|pgp|gpg|kbx)$/i, ""),
                    source: "import",
                    sourceUrl: null,
                });
            } else {
                const text = await file.text();
                const trimmed = text.trim();

                if (trimmed.includes("-----BEGIN PGP")) {
                    imported = await importPgpKey({
                        armored: trimmed,
                        binary: null,
                        label: asset.name.replace(/\.(asc|pgp|gpg)$/i, ""),
                        source: "import",
                        sourceUrl: null,
                    });
                } else {
                    const bytes = await file.bytes();
                    imported = await importPgpKey({
                        armored: null,
                        binary: bytes,
                        label: asset.name.replace(/\.(asc|pgp|gpg|kbx)$/i, ""),
                        source: "import",
                        sourceUrl: null,
                    });
                }
            }

            refreshKeys();
            toast.show({
                variant: "success",
                label: "Key imported",
                description: `${imported.keyId} (${imported.kind})`,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("pgp-keys", "Failed to import OpenPGP key", details);
            toast.show({
                variant: "danger",
                label: "Could not import key",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsImporting(false);
        }
    }

    async function handleLockKey(keyItem: StoredPgpKey): Promise<void> {
        await clearStoredKeyPassphrase(keyItem.id);
        refreshKeys();
        toast.show({
            variant: "default",
            label: "Key locked",
            description: `Cleared saved passphrase for ${keyItem.keyId}.`,
            actionLabel: "Close",
            onActionPress: ({ hide }) => {
                hide();
            },
        });
    }

    async function handleUnlockSubmit(): Promise<void> {
        if (unlockTarget === null) {
            return;
        }

        if (passphraseInput.length === 0) {
            setPassphraseError("Enter your key passphrase.");
            return;
        }

        setIsUnlocking(true);
        setPassphraseError(null);

        try {
            const armored = await getDecryptedPrivateKeyArmored(unlockTarget.id);

            if (armored === null) {
                setPassphraseError("Stored private key material could not be decrypted.");
                return;
            }

            const isValid = await verifyPrivateKeyPassphrase(armored, passphraseInput);

            if (!isValid) {
                setPassphraseError("Incorrect passphrase. Please try again.");
                return;
            }

            await saveStoredKeyPassphrase(unlockTarget.id, passphraseInput);
            const targetKeyId = unlockTarget.keyId;
            setUnlockTarget(null);
            setPassphraseInput("");
            refreshKeys();

            toast.show({
                variant: "success",
                label: "Key unlocked",
                description: `Saved passphrase securely for ${targetKeyId}.`,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            setPassphraseError(details);
        } finally {
            setIsUnlocking(false);
        }
    }

    function handleRemovePress(keyItem: StoredPgpKey): void {
        Alert.alert(
            "Remove OpenPGP key?",
            `Remove ${keyItem.keyId} from this device? Any accounts using it will be unlinked.`,
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Remove",
                    style: "destructive",
                    onPress(): void {
                        void deletePgpKey(keyItem.id).then(function afterDelete(): void {
                            refreshKeys();
                            setAccounts(listAccounts());
                            toast.show({
                                variant: "default",
                                label: "Key removed",
                                description: `Deleted ${keyItem.keyId} from local storage.`,
                                actionLabel: "Close",
                                onActionPress: ({ hide }) => {
                                    hide();
                                },
                            });
                        });
                    },
                },
            ],
        );
    }

    return (
        <>
            <ScrollView
                className="flex-1 bg-background"
                contentContainerClassName="gap-5 px-4 pt-4 pb-8"
            >
                <Card>
                    <Card.Header>
                        <Card.Title>Manage OpenPGP keys</Card.Title>
                        <Card.Description>
                            Import ASCII-armored or binary private/public keys (.asc, .pgp, .gpg).
                            Private keys are encrypted at rest with a master key in device secure
                            storage.
                        </Card.Description>
                    </Card.Header>
                    <Card.Footer className="pt-3">
                        <Button
                            variant="primary"
                            className="w-full"
                            isDisabled={isImporting}
                            onPress={() => {
                                void handleImportPress();
                            }}
                        >
                            <Ionicons name="add-outline" size={18} color={accentForeground} />
                            <Button.Label>
                                {isImporting ? "Importing..." : "Import key"}
                            </Button.Label>
                        </Button>
                    </Card.Footer>
                </Card>

                <SettingsSection
                    title="Stored keys"
                    description="Inspect fingerprints, user IDs, and expiration status."
                >
                    {keys.length === 0 ? (
                        <Card>
                            <Card.Body className="items-center gap-2 py-8">
                                <Ionicons name="key-outline" size={28} color={muted} />
                                <Text className="text-sm font-medium text-foreground">
                                    No OpenPGP keys imported
                                </Text>
                                <Text className="font-normal text-center text-xs text-muted">
                                    Import a key file above or save a discovered key from Web Key
                                    Directory.
                                </Text>
                            </Card.Body>
                        </Card>
                    ) : (
                        <ListGroup variant="default">
                            {keys.map((keyItem, index) => {
                                const isLast = index === keys.length - 1;
                                const isUnlocked = unlockedIds.has(keyItem.id);
                                const primaryTitle =
                                    keyItem.label !== null && keyItem.label.length > 0
                                        ? keyItem.label
                                        : keyItem.userIds.length > 0
                                          ? keyItem.userIds[0]
                                          : keyItem.keyId;
                                const secondaryUserId =
                                    keyItem.userIds.length > 0 ? keyItem.userIds[0] : keyItem.keyId;
                                const algoLabel =
                                    keyItem.algorithm !== null ? keyItem.algorithm : "OpenPGP";

                                return (
                                    <Fragment key={keyItem.id}>
                                        <View className="gap-3 p-4">
                                            <View className="flex-row items-start justify-between gap-3">
                                                <View className="flex-1 gap-0.5">
                                                    <Text className="text-base font-semibold text-foreground">
                                                        {primaryTitle}
                                                    </Text>
                                                    <Text className="font-normal text-xs text-muted">
                                                        {secondaryUserId}
                                                    </Text>
                                                </View>
                                                <Chip
                                                    size="sm"
                                                    variant="soft"
                                                    color={
                                                        keyItem.kind === "private"
                                                            ? isUnlocked
                                                                ? "success"
                                                                : "warning"
                                                            : "default"
                                                    }
                                                >
                                                    <Chip.Label>
                                                        {keyItem.kind === "private"
                                                            ? isUnlocked
                                                                ? "Unlocked"
                                                                : "Locked"
                                                            : keyItem.source === "wkd"
                                                              ? "WKD"
                                                              : "Public"}
                                                    </Chip.Label>
                                                </Chip>
                                            </View>

                                            <View className="gap-1 rounded-xl bg-surface-secondary px-3 py-2">
                                                <Text className="font-normal text-xs text-muted">
                                                    Fingerprint
                                                </Text>
                                                <Text className="font-mono text-xs text-foreground">
                                                    {formatFingerprint(keyItem.fingerprint)}
                                                </Text>
                                            </View>

                                            <View className="flex-row items-center justify-between gap-2">
                                                <Text className="font-normal text-xs text-muted">
                                                    {algoLabel} · {formatExpiry(keyItem.expiresAt)}
                                                </Text>
                                                <Ionicons
                                                    name={
                                                        keyItem.kind === "private"
                                                            ? isUnlocked
                                                                ? "lock-open-outline"
                                                                : "lock-closed-outline"
                                                            : "person-outline"
                                                    }
                                                    size={15}
                                                    color={muted}
                                                />
                                            </View>

                                            <View className="flex-row gap-2">
                                                {keyItem.kind === "private" &&
                                                keyItem.isPassphraseProtected ? (
                                                    <Button
                                                        variant="secondary"
                                                        size="sm"
                                                        className="flex-1"
                                                        onPress={() => {
                                                            if (isUnlocked) {
                                                                void handleLockKey(keyItem);
                                                            } else {
                                                                setPassphraseInput("");
                                                                setPassphraseError(null);
                                                                setUnlockTarget(keyItem);
                                                            }
                                                        }}
                                                    >
                                                        <Ionicons
                                                            name={
                                                                isUnlocked
                                                                    ? "lock-closed-outline"
                                                                    : "lock-open-outline"
                                                            }
                                                            size={15}
                                                            color={foreground}
                                                        />
                                                        <Button.Label>
                                                            {isUnlocked ? "Lock" : "Unlock"}
                                                        </Button.Label>
                                                    </Button>
                                                ) : null}
                                                <Button
                                                    variant="danger-soft"
                                                    size="sm"
                                                    className="flex-1"
                                                    onPress={() => {
                                                        handleRemovePress(keyItem);
                                                    }}
                                                >
                                                    <Button.Label>Remove</Button.Label>
                                                </Button>
                                            </View>
                                        </View>
                                        {isLast ? null : <Separator />}
                                    </Fragment>
                                );
                            })}
                        </ListGroup>
                    )}
                </SettingsSection>
            </ScrollView>

            <Dialog
                isOpen={unlockTarget !== null}
                onOpenChange={(isOpen) => {
                    if (!isOpen) {
                        setUnlockTarget(null);
                        setPassphraseInput("");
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
                                Enter the passphrase for{" "}
                                {unlockTarget !== null ? unlockTarget.keyId : ""}. It will be stored
                                securely on this device.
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
                            <Button
                                variant="primary"
                                className="w-full"
                                isDisabled={isUnlocking}
                                onPress={() => {
                                    void handleUnlockSubmit();
                                }}
                            >
                                {isUnlocking ? "Verifying..." : "Unlock"}
                            </Button>
                        </Dialog.Content>
                    </KeyboardAvoidingView>
                </Dialog.Portal>
            </Dialog>
        </>
    );
}
