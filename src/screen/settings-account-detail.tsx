/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import {
    Button,
    Card,
    Dialog,
    FieldError,
    Input,
    Label,
    ListGroup,
    Radio,
    RadioGroup,
    Separator,
    Switch,
    TextArea,
    TextField,
    useThemeColor,
    useToast,
} from "heroui-native";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { Fragment, useState } from "react";
import type { ReactElement } from "react";
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, Text, View } from "react-native";

import { formatMailSecurity, inferMailSecurity } from "@/src/mail";
import {
    ACCOUNT_BADGE_COLORS,
    accountsAtom,
    deleteAccount,
    draftsAtom,
    listAccounts,
    listDrafts,
    listMailFolders,
    listMailMessages,
    mailFoldersAtom,
    mailMessagesAtom,
    pgpKeysAtom,
    selectedAccountIdAtom,
    updateAccount,
} from "@/src/state";
import { logError } from "@/src/utils";
import { SettingsSection } from "@/src/views";

import type { MailStackParamList, SettingsStackParamList } from "./types";

type SettingsAccountDetailScreenProps =
    | NativeStackScreenProps<SettingsStackParamList, "settingsAccountDetail">
    | NativeStackScreenProps<MailStackParamList, "settingsAccountDetail">;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parsePort(text: string): number | null {
    const trimmed = text.trim();

    if (!/^\d+$/.test(trimmed)) {
        return null;
    }

    const parsed = Number.parseInt(trimmed, 10);

    if (parsed < 1 || parsed > 65535) {
        return null;
    }

    return parsed;
}

export function SettingsAccountDetailScreen({
    navigation,
    route,
}: SettingsAccountDetailScreenProps): ReactElement {
    const { toast } = useToast();
    const [accounts, setAccounts] = useAtom(accountsAtom);
    const pgpKeys = useAtomValue(pgpKeysAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const setDrafts = useSetAtom(draftsAtom);
    const [selectedAccountId, setSelectedAccountId] = useAtom(selectedAccountIdAtom);

    const account = accounts.find((entry) => entry.id === route.params.accountId);
    const accountIndex = accounts.findIndex((entry) => entry.id === route.params.accountId);
    const privateKeys = pgpKeys.filter((item) => item.kind === "private");

    const [foreground, muted] = useThemeColor(["foreground", "muted"]);

    const initialBadgeColor =
        account !== undefined && account.badgeColor !== null
            ? account.badgeColor
            : ACCOUNT_BADGE_COLORS[Math.max(accountIndex, 0) % ACCOUNT_BADGE_COLORS.length];

    const [label, setLabel] = useState<string>(account !== undefined ? account.label : "");
    const [email, setEmail] = useState<string>(account !== undefined ? account.email : "");
    const [badgeColor, setBadgeColor] = useState<string>(initialBadgeColor);
    const [signature, setSignature] = useState<string>(
        account !== undefined && account.signature !== null ? account.signature : "",
    );
    const [imapHost, setImapHost] = useState<string>(account !== undefined ? account.imapHost : "");
    const [imapPortText, setImapPortText] = useState<string>(
        account !== undefined ? String(account.imapPort) : "993",
    );
    const [imapUsername, setImapUsername] = useState<string>(
        account !== undefined ? account.imapUsername : "",
    );
    const [imapPassword, setImapPassword] = useState<string>("");
    const [smtpHost, setSmtpHost] = useState<string>(account !== undefined ? account.smtpHost : "");
    const [smtpPortText, setSmtpPortText] = useState<string>(
        account !== undefined ? String(account.smtpPort) : "465",
    );
    const [smtpUseSameCredentials, setSmtpUseSameCredentials] = useState<boolean>(
        account !== undefined ? account.smtpUseSameCredentials : true,
    );
    const [smtpUsername, setSmtpUsername] = useState<string>(
        account !== undefined ? account.smtpUsername : "",
    );
    const [smtpPassword, setSmtpPassword] = useState<string>("");
    const [pgpKeyId, setPgpKeyId] = useState<string | null>(
        account !== undefined ? account.pgpKeyId : null,
    );

    const [activeDialog, setActiveDialog] = useState<
        "imap" | "smtp" | "credentials" | "pgp" | null
    >(null);
    const [errorText, setErrorText] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);

    if (account === undefined) {
        return (
            <View className="flex-1 items-center justify-center bg-background px-6">
                <Text className="text-base font-medium text-foreground">Account not found</Text>
            </View>
        );
    }

    const activeAccount = account;
    const assignedKey =
        pgpKeyId !== null ? pgpKeys.find((item) => item.keyId === pgpKeyId) : undefined;
    const parsedImapPort = parsePort(imapPortText);
    const parsedSmtpPort = parsePort(smtpPortText);
    const imapSecurity =
        parsedImapPort !== null ? inferMailSecurity("IMAP", parsedImapPort) : account.imapSecurity;
    const smtpSecurity =
        parsedSmtpPort !== null ? inferMailSecurity("SMTP", parsedSmtpPort) : account.smtpSecurity;

    async function handleSavePress(): Promise<void> {
        const trimmedEmail = email.trim();

        if (!EMAIL_PATTERN.test(trimmedEmail)) {
            setErrorText("Enter a valid email address.");
            return;
        }

        if (imapHost.trim().length === 0 || parsedImapPort === null) {
            setErrorText("Check IMAP server host and port.");
            return;
        }

        if (smtpHost.trim().length === 0 || parsedSmtpPort === null) {
            setErrorText("Check SMTP server host and port.");
            return;
        }

        if (imapUsername.trim().length === 0) {
            setErrorText("IMAP username is required.");
            return;
        }

        if (!smtpUseSameCredentials && smtpUsername.trim().length === 0) {
            setErrorText("SMTP username is required when using separate credentials.");
            return;
        }

        setIsSaving(true);
        setErrorText(null);

        try {
            await updateAccount(activeAccount.id, {
                label,
                email: trimmedEmail,
                badgeColor,
                signature,
                imapHost,
                imapPort: parsedImapPort,
                imapSecurity,
                imapUsername,
                imapPassword: imapPassword.length > 0 ? imapPassword : null,
                smtpHost,
                smtpPort: parsedSmtpPort,
                smtpSecurity,
                smtpUseSameCredentials,
                smtpUsername,
                smtpPassword: smtpPassword.length > 0 ? smtpPassword : null,
                pgpKeyId,
            });

            setAccounts(listAccounts());
            setImapPassword("");
            setSmtpPassword("");
            navigation.setOptions({ title: label.trim().length > 0 ? label.trim() : trimmedEmail });

            toast.show({
                variant: "success",
                label: "Account updated",
                description: "Saved account settings locally.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("accounts", "Failed updating account", details);
            toast.show({
                variant: "danger",
                label: "Could not save account",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsSaving(false);
        }
    }

    async function performAccountLogout(): Promise<void> {
        setIsLoggingOut(true);

        try {
            await deleteAccount(activeAccount.id);
            const remaining = listAccounts();
            setAccounts(remaining);
            setFolders(listMailFolders());
            setMessages(listMailMessages());
            setDrafts(listDrafts());

            if (selectedAccountId === activeAccount.id) {
                setSelectedAccountId(null);
            }

            toast.show({
                variant: "default",
                label: "Logged out",
                description: `Removed ${activeAccount.email}, its cached mail, and stored credentials.`,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });

            if (remaining.length > 0) {
                navigation.goBack();
            }
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("accounts", "Failed logging out account", details);
            toast.show({
                variant: "danger",
                label: "Could not log out",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsLoggingOut(false);
        }
    }

    function handleLogoutPress(): void {
        Alert.alert(
            `Log out of ${activeAccount.label}?`,
            "Removes only this account, its cached mail, and stored credentials from this device.",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Log out",
                    style: "destructive",
                    onPress(): void {
                        void performAccountLogout();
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
                <SettingsSection title="Identity" description={null}>
                    <Card>
                        <Card.Body className="gap-4">
                            <TextField>
                                <Label>Display label</Label>
                                <Input
                                    variant="secondary"
                                    value={label}
                                    placeholder="Personal"
                                    onChangeText={setLabel}
                                />
                            </TextField>

                            <TextField>
                                <Label>Email address</Label>
                                <Input
                                    variant="secondary"
                                    value={email}
                                    placeholder="you@example.com"
                                    autoCapitalize="none"
                                    keyboardType="email-address"
                                    onChangeText={(text) => {
                                        setEmail(text);
                                        setErrorText(null);
                                    }}
                                />
                            </TextField>

                            <View className="gap-2">
                                <Label>Badge color</Label>
                                <View className="flex-row flex-wrap gap-3">
                                    {ACCOUNT_BADGE_COLORS.map((color) => {
                                        const isSelected = badgeColor === color;
                                        return (
                                            <Pressable
                                                key={color}
                                                className={
                                                    isSelected
                                                        ? "h-8 w-8 items-center justify-center rounded-full border-2 border-foreground"
                                                        : "h-8 w-8 items-center justify-center rounded-full"
                                                }
                                                style={{ backgroundColor: color }}
                                                onPress={() => {
                                                    setBadgeColor(color);
                                                }}
                                            >
                                                {isSelected ? (
                                                    <Ionicons
                                                        name="checkmark"
                                                        size={16}
                                                        color="#11111b"
                                                    />
                                                ) : null}
                                            </Pressable>
                                        );
                                    })}
                                </View>
                            </View>

                            <TextField>
                                <Label>Signature</Label>
                                <TextArea
                                    variant="secondary"
                                    value={signature}
                                    placeholder="Optional email signature"
                                    numberOfLines={3}
                                    onChangeText={setSignature}
                                />
                            </TextField>
                        </Card.Body>
                    </Card>
                </SettingsSection>

                <SettingsSection title="Servers & credentials" description={null}>
                    <ListGroup variant="default">
                        <ListGroup.Item
                            onPress={() => {
                                setActiveDialog("imap");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons
                                    name="cloud-download-outline"
                                    size={20}
                                    color={foreground}
                                />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Incoming mail (IMAP)</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    {imapHost}:{imapPortText} · {formatMailSecurity(imapSecurity)}
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                        </ListGroup.Item>
                        <Separator className="mx-4" />
                        <ListGroup.Item
                            onPress={() => {
                                setActiveDialog("smtp");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons name="paper-plane-outline" size={20} color={foreground} />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Outgoing mail (SMTP)</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    {smtpHost}:{smtpPortText} · {formatMailSecurity(smtpSecurity)}
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                        </ListGroup.Item>
                        <Separator className="mx-4" />
                        <ListGroup.Item
                            onPress={() => {
                                setActiveDialog("credentials");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons name="lock-closed-outline" size={20} color={foreground} />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Credentials</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    {smtpUseSameCredentials
                                        ? "Same username and password for IMAP and SMTP"
                                        : "Separate IMAP and SMTP credentials"}
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                        </ListGroup.Item>
                    </ListGroup>
                </SettingsSection>

                <SettingsSection title="OpenPGP" description={null}>
                    <ListGroup variant="default">
                        <ListGroup.Item
                            onPress={() => {
                                setActiveDialog("pgp");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons name="key-outline" size={20} color={foreground} />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Signing key</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    {assignedKey !== undefined
                                        ? `${assignedKey.keyId} · ${assignedKey.algorithm !== null ? assignedKey.algorithm : "OpenPGP"}`
                                        : pgpKeyId !== null
                                          ? pgpKeyId
                                          : "No key assigned"}
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix className="flex-row items-center gap-2">
                                <Text className="text-xs font-semibold text-accent">
                                    {pgpKeyId !== null ? "Assigned" : "None"}
                                </Text>
                                <Ionicons name="chevron-forward" size={16} color={muted} />
                            </ListGroup.ItemSuffix>
                        </ListGroup.Item>
                    </ListGroup>
                </SettingsSection>

                {errorText !== null ? (
                    <Text className="px-1 text-xs text-danger">{errorText}</Text>
                ) : null}

                <View className="gap-3 pt-1">
                    <Button
                        variant="primary"
                        className="w-full"
                        isDisabled={isSaving}
                        onPress={() => {
                            void handleSavePress();
                        }}
                    >
                        {isSaving ? "Saving..." : "Save changes"}
                    </Button>
                    <Button
                        variant="danger-soft"
                        className="w-full"
                        isDisabled={isLoggingOut || isSaving}
                        onPress={handleLogoutPress}
                    >
                        {isLoggingOut ? "Logging out..." : "Log out"}
                    </Button>
                </View>
            </ScrollView>

            <Dialog
                isOpen={activeDialog === "imap" || activeDialog === "smtp"}
                onOpenChange={(isOpen) => {
                    if (!isOpen) {
                        setActiveDialog(null);
                    }
                }}
            >
                <Dialog.Portal>
                    <Dialog.Overlay />
                    <KeyboardAvoidingView behavior="padding">
                        <Dialog.Content className="gap-4">
                            <Dialog.Close />
                            <Dialog.Title>
                                {activeDialog === "imap"
                                    ? "Incoming mail (IMAP)"
                                    : "Outgoing mail (SMTP)"}
                            </Dialog.Title>
                            <TextField>
                                <Label>Server hostname</Label>
                                <Input
                                    variant="secondary"
                                    value={activeDialog === "imap" ? imapHost : smtpHost}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    onChangeText={
                                        activeDialog === "imap" ? setImapHost : setSmtpHost
                                    }
                                />
                            </TextField>
                            <TextField>
                                <Label>Port</Label>
                                <Input
                                    variant="secondary"
                                    value={activeDialog === "imap" ? imapPortText : smtpPortText}
                                    keyboardType="number-pad"
                                    maxLength={5}
                                    onChangeText={
                                        activeDialog === "imap" ? setImapPortText : setSmtpPortText
                                    }
                                />
                            </TextField>
                            <Button
                                variant="primary"
                                onPress={() => {
                                    setActiveDialog(null);
                                }}
                            >
                                Done
                            </Button>
                        </Dialog.Content>
                    </KeyboardAvoidingView>
                </Dialog.Portal>
            </Dialog>

            <Dialog
                isOpen={activeDialog === "credentials"}
                onOpenChange={(isOpen) => {
                    if (!isOpen) {
                        setActiveDialog(null);
                    }
                }}
            >
                <Dialog.Portal>
                    <Dialog.Overlay />
                    <KeyboardAvoidingView behavior="padding">
                        <Dialog.Content className="gap-4">
                            <Dialog.Close />
                            <Dialog.Title>Credentials</Dialog.Title>
                            <TextField>
                                <Label>IMAP username</Label>
                                <Input
                                    variant="secondary"
                                    value={imapUsername}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    onChangeText={setImapUsername}
                                />
                            </TextField>
                            <TextField>
                                <Label>New IMAP password (leave blank to keep)</Label>
                                <Input
                                    variant="secondary"
                                    value={imapPassword}
                                    secureTextEntry
                                    autoCapitalize="none"
                                    onChangeText={setImapPassword}
                                />
                            </TextField>
                            <View className="flex-row items-center justify-between gap-3">
                                <Label>Use same credentials for SMTP</Label>
                                <Switch
                                    isSelected={smtpUseSameCredentials}
                                    onSelectedChange={setSmtpUseSameCredentials}
                                >
                                    <Switch.Thumb />
                                </Switch>
                            </View>
                            {!smtpUseSameCredentials ? (
                                <>
                                    <TextField>
                                        <Label>SMTP username</Label>
                                        <Input
                                            variant="secondary"
                                            value={smtpUsername}
                                            autoCapitalize="none"
                                            autoCorrect={false}
                                            onChangeText={setSmtpUsername}
                                        />
                                    </TextField>
                                    <TextField>
                                        <Label>New SMTP password (leave blank to keep)</Label>
                                        <Input
                                            variant="secondary"
                                            value={smtpPassword}
                                            secureTextEntry
                                            autoCapitalize="none"
                                            onChangeText={setSmtpPassword}
                                        />
                                    </TextField>
                                </>
                            ) : null}
                            {errorText !== null ? <FieldError>{errorText}</FieldError> : null}
                            <Button
                                variant="primary"
                                onPress={() => {
                                    setActiveDialog(null);
                                }}
                            >
                                Done
                            </Button>
                        </Dialog.Content>
                    </KeyboardAvoidingView>
                </Dialog.Portal>
            </Dialog>

            <Dialog
                isOpen={activeDialog === "pgp"}
                onOpenChange={(isOpen) => {
                    if (!isOpen) {
                        setActiveDialog(null);
                    }
                }}
            >
                <Dialog.Portal>
                    <Dialog.Overlay />
                    <Dialog.Content className="gap-4">
                        <Dialog.Close />
                        <Dialog.Title>Assign signing key</Dialog.Title>
                        <Dialog.Description>
                            Choose which imported OpenPGP private key this account uses.
                        </Dialog.Description>
                        <RadioGroup
                            value={pgpKeyId !== null ? pgpKeyId : "__none__"}
                            onValueChange={(value) => {
                                setPgpKeyId(value === "__none__" ? null : value);
                                setActiveDialog(null);
                            }}
                        >
                            <RadioGroup.Item
                                value="__none__"
                                className="flex-row items-center justify-between gap-3 py-2"
                            >
                                <Label>No key assigned</Label>
                                <Radio />
                            </RadioGroup.Item>
                            {privateKeys.map((keyItem) => (
                                <Fragment key={keyItem.id}>
                                    <Separator />
                                    <RadioGroup.Item
                                        value={keyItem.keyId}
                                        className="flex-row items-center justify-between gap-3 py-2"
                                    >
                                        <View className="flex-1 gap-0.5">
                                            <Label>
                                                {keyItem.label !== null
                                                    ? keyItem.label
                                                    : keyItem.keyId}
                                            </Label>
                                            <Text className="font-mono text-xs text-muted">
                                                {keyItem.keyId}
                                            </Text>
                                        </View>
                                        <Radio />
                                    </RadioGroup.Item>
                                </Fragment>
                            ))}
                        </RadioGroup>
                    </Dialog.Content>
                </Dialog.Portal>
            </Dialog>
        </>
    );
}

export default SettingsAccountDetailScreen;
