/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { getDocumentAsync } from "expo-document-picker";
import { File } from "expo-file-system";
import {
    Button,
    Card,
    Description,
    FieldError,
    Input,
    Label,
    TextField,
    useToast,
} from "heroui-native";
import { useSetAtom } from "jotai";
import { useState } from "react";
import type { ReactElement } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { createTcpImapTransport, createTcpSmtpTransport } from "@/src/mail";
import {
    accountsAtom,
    hasValidationErrors,
    saveAccount,
    validateOnboardingForm,
} from "@/src/state";
import type { OnboardingValidationErrors } from "@/src/state";
import { logError, logInfo } from "@/src/utils";
import { ServerCredentialsFields } from "@/src/views";
import type { MailSecurity, ServerFormState } from "@/src/views";

import type { RootStackParamList } from "./types";

type OnboardingScreenProps = NativeStackScreenProps<RootStackParamList, "onboarding">;

interface ImportedPgpKey {
    fileName: string;
    armoredKey: string;
    byteLength: number;
}

const PGP_PRIVATE_KEY_BEGIN = "-----BEGIN PGP PRIVATE KEY BLOCK-----";
const PGP_PRIVATE_KEY_END = "-----END PGP PRIVATE KEY BLOCK-----";

const DEFAULT_IMAP_PORTS: ReadonlyArray<string> = ["993", "143"];
const DEFAULT_SMTP_PORTS: ReadonlyArray<string> = ["465", "587", "25"];

const INITIAL_IMAP_STATE: ServerFormState = {
    host: "",
    port: "993",
    security: "ssl-tls",
    username: "",
    password: "",
};

const INITIAL_SMTP_STATE: ServerFormState = {
    host: "",
    port: "465",
    security: "ssl-tls",
    username: "",
    password: "",
};

function getDefaultImapPort(security: MailSecurity): string {
    if (security === "ssl-tls") {
        return "993";
    }

    return "143";
}

function getDefaultSmtpPort(security: MailSecurity): string {
    if (security === "ssl-tls") {
        return "465";
    }

    if (security === "starttls") {
        return "587";
    }

    return "25";
}

function getSecurityMismatchHint(
    protocol: "IMAP" | "SMTP",
    port: number,
    security: MailSecurity,
): string | null {
    if (protocol === "SMTP" && port === 587 && security === "ssl-tls") {
        return "SMTP port 587 uses STARTTLS, not SSL/TLS. Switch SMTP Security to STARTTLS.";
    }

    if (protocol === "SMTP" && port === 465 && security === "starttls") {
        return "SMTP port 465 uses SSL/TLS, not STARTTLS. Switch SMTP Security to SSL/TLS.";
    }

    if (protocol === "IMAP" && port === 143 && security === "ssl-tls") {
        return "IMAP port 143 uses STARTTLS, not SSL/TLS. Switch IMAP Security to STARTTLS.";
    }

    if (protocol === "IMAP" && port === 993 && security === "starttls") {
        return "IMAP port 993 uses SSL/TLS, not STARTTLS. Switch IMAP Security to SSL/TLS.";
    }

    return null;
}

function updateServerWithDefaultPort(
    previous: ServerFormState,
    next: ServerFormState,
    defaultPorts: ReadonlyArray<string>,
    getDefaultPort: (security: MailSecurity) => string,
): ServerFormState {
    if (previous.security !== next.security) {
        const trimmedPort = next.port.trim();

        if (trimmedPort.length === 0 || defaultPorts.includes(trimmedPort)) {
            return {
                ...next,
                port: getDefaultPort(next.security),
            };
        }
    }

    return next;
}

export function OnboardingScreen({ navigation }: OnboardingScreenProps): ReactElement {
    const insets = useSafeAreaInsets();
    const { toast } = useToast();
    const setAccounts = useSetAtom(accountsAtom);

    const canGoBack = navigation.canGoBack();

    const [email, setEmail] = useState<string>("");
    const [accountLabel, setAccountLabel] = useState<string>("");
    const [imap, setImap] = useState<ServerFormState>(INITIAL_IMAP_STATE);
    const [smtp, setSmtp] = useState<ServerFormState>(INITIAL_SMTP_STATE);
    const [useSameCredentials, setUseSameCredentials] = useState<boolean>(true);
    const [importedKey, setImportedKey] = useState<ImportedPgpKey | null>(null);
    const [validationErrors, setValidationErrors] = useState<OnboardingValidationErrors | null>(
        null,
    );
    const [isSaving, setIsSaving] = useState<boolean>(false);

    function handleImapChange(nextValue: ServerFormState): void {
        setImap((previous) =>
            updateServerWithDefaultPort(
                previous,
                nextValue,
                DEFAULT_IMAP_PORTS,
                getDefaultImapPort,
            ),
        );
    }

    function handleSmtpChange(nextValue: ServerFormState): void {
        setSmtp((previous) =>
            updateServerWithDefaultPort(
                previous,
                nextValue,
                DEFAULT_SMTP_PORTS,
                getDefaultSmtpPort,
            ),
        );
    }

    async function handleImportKeyPress(): Promise<void> {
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
            const content = await new File(asset.uri).text();
            const trimmed = content.trim();

            if (
                !trimmed.includes(PGP_PRIVATE_KEY_BEGIN) ||
                !trimmed.includes(PGP_PRIVATE_KEY_END)
            ) {
                toast.show({
                    variant: "danger",
                    label: "Invalid OpenPGP key",
                    description: "Select an ASCII-armored OpenPGP private key file (.asc, .pgp).",
                    actionLabel: "Close",
                    onActionPress: ({ hide }) => {
                        hide();
                    },
                });
                return;
            }

            const byteLength =
                asset.size !== undefined ? asset.size : new TextEncoder().encode(trimmed).length;
            setImportedKey({
                fileName: asset.name,
                armoredKey: trimmed,
                byteLength,
            });
            logInfo(
                "onboarding",
                "Imported armored OpenPGP private key",
                JSON.stringify({ byteLength }),
            );

            toast.show({
                variant: "success",
                label: "Key imported",
                description: `${asset.name} (${String(byteLength)} bytes)`,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("onboarding", "Failed to import OpenPGP key", details);
            toast.show({
                variant: "danger",
                label: "Could not import key",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        }
    }

    async function handleAddAccountPress(): Promise<void> {
        const formValues = {
            email,
            label: accountLabel,
            imap,
            smtp,
            useSameCredentials,
            pgpPrivateKeyArmored: importedKey !== null ? importedKey.armoredKey : null,
        };
        const errors = validateOnboardingForm(formValues);
        setValidationErrors(errors);

        if (hasValidationErrors(errors)) {
            toast.show({
                variant: "danger",
                label: "Check account details",
                description: "Fix the highlighted fields before adding your account.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            return;
        }

        const imapPort = Number.parseInt(imap.port.trim(), 10);
        const smtpPort = Number.parseInt(smtp.port.trim(), 10);
        const mismatchHint =
            getSecurityMismatchHint("IMAP", imapPort, imap.security) !== null
                ? getSecurityMismatchHint("IMAP", imapPort, imap.security)
                : getSecurityMismatchHint("SMTP", smtpPort, smtp.security);

        if (mismatchHint !== null) {
            toast.show({
                variant: "warning",
                label: "Check server security",
                description: mismatchHint,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
            return;
        }

        setIsSaving(true);
        let stage: "IMAP" | "SMTP" | "SAVE" = "IMAP";

        try {
            const imapUsername = imap.username.trim();
            const smtpUsername = useSameCredentials ? imapUsername : smtp.username.trim();
            const smtpPassword = useSameCredentials ? imap.password : smtp.password;

            const imapTransport = createTcpImapTransport();
            await imapTransport.verifyConnection({
                host: imap.host.trim(),
                port: imapPort,
                security: imap.security,
                username: imapUsername,
                password: imap.password,
            });

            stage = "SMTP";
            const smtpTransport = createTcpSmtpTransport();
            await smtpTransport.verifyConnection({
                host: smtp.host.trim(),
                port: smtpPort,
                security: smtp.security,
                username: smtpUsername,
                password: smtpPassword,
            });

            stage = "SAVE";
            const savedAccount = await saveAccount(formValues);
            setAccounts((previous) => [...previous, savedAccount]);

            toast.show({
                variant: "success",
                label: "Account added",
                description: "Verified IMAP and SMTP credentials and saved your account.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });

            if (canGoBack) {
                navigation.goBack();
            }
        } catch (error: unknown) {
            const rawDetails = error instanceof Error ? error.message : String(error);
            const description = stage === "SAVE" ? rawDetails : `${stage}: ${rawDetails}`;
            logError(
                "onboarding",
                `Failed during ${stage} step`,
                JSON.stringify({
                    stage,
                    host: stage === "IMAP" ? imap.host.trim() : smtp.host.trim(),
                    port: stage === "IMAP" ? imapPort : smtpPort,
                    security: stage === "IMAP" ? imap.security : smtp.security,
                    error: rawDetails,
                }),
            );

            toast.show({
                variant: "danger",
                label: "Could not add account",
                description,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsSaving(false);
        }
    }

    const emailError = validationErrors !== null ? validationErrors.email : null;
    const imapErrors = validationErrors !== null ? validationErrors.imap : null;
    const smtpErrors = validationErrors !== null ? validationErrors.smtp : null;

    return (
        <View
            className="flex-1 bg-background"
            style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
        >
            <KeyboardAvoidingView
                className="flex-1"
                behavior={Platform.OS === "ios" ? "padding" : "height"}
            >
                <ScrollView
                    className="flex-1"
                    contentContainerClassName="gap-4 px-4 pt-5 pb-6"
                    keyboardShouldPersistTaps="handled"
                >
                    <View className="flex-row items-start justify-between gap-3">
                        <View className="flex-1 gap-1">
                            <Text className="text-3xl font-bold tracking-tight text-foreground">
                                Welcome to jmail
                            </Text>
                            <Text className="text-sm text-muted">
                                Sign in to your mail server to get started.
                            </Text>
                        </View>

                        <Button
                            variant="ghost"
                            size="sm"
                            onPress={() => {
                                if (canGoBack) {
                                    navigation.goBack();
                                } else {
                                    navigation.navigate("settings");
                                }
                            }}
                        >
                            {canGoBack ? "Back" : "Settings"}
                        </Button>
                    </View>

                    <Card>
                        <Card.Header>
                            <Card.Title>Account</Card.Title>
                        </Card.Header>
                        <Card.Body className="gap-4 pt-3">
                            <TextField isInvalid={emailError !== null}>
                                <Label>Email address</Label>
                                <Input
                                    variant="secondary"
                                    placeholder="you@example.com"
                                    value={email}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    keyboardType="email-address"
                                    textContentType="emailAddress"
                                    onChangeText={(text) => {
                                        setEmail(text);
                                    }}
                                />
                                {emailError !== null ? <FieldError>{emailError}</FieldError> : null}
                            </TextField>

                            <TextField>
                                <Label>Account label</Label>
                                <Input
                                    variant="secondary"
                                    placeholder="Personal"
                                    value={accountLabel}
                                    autoCapitalize="words"
                                    onChangeText={(text) => {
                                        setAccountLabel(text);
                                    }}
                                />
                                <Description>
                                    Shown in the inbox switcher when you add multiple accounts.
                                </Description>
                            </TextField>
                        </Card.Body>
                    </Card>

                    <ServerCredentialsFields
                        title="Incoming mail (IMAP)"
                        hostPlaceholder="imap.example.com"
                        portPlaceholder={getDefaultImapPort(imap.security)}
                        value={imap}
                        errors={imapErrors}
                        onChange={handleImapChange}
                        credentialsToggle={null}
                    />

                    <ServerCredentialsFields
                        title="Outgoing mail (SMTP)"
                        hostPlaceholder="smtp.example.com"
                        portPlaceholder={getDefaultSmtpPort(smtp.security)}
                        value={smtp}
                        errors={smtpErrors}
                        onChange={handleSmtpChange}
                        credentialsToggle={{
                            label: "Use same credentials as IMAP",
                            description: "Turn off if your SMTP server requires a separate login.",
                            isSelected: useSameCredentials,
                            onSelectedChange: setUseSameCredentials,
                        }}
                    />

                    <Card>
                        <Card.Header>
                            <Card.Title>OpenPGP signing key</Card.Title>
                            <Card.Description>
                                {importedKey !== null
                                    ? `Imported ${importedKey.fileName} (${String(importedKey.byteLength)} bytes).`
                                    : "Import your armored private key (.asc, .pgp) to sign outgoing mail. You can also configure keys later in Settings."}
                            </Card.Description>
                        </Card.Header>
                        <Card.Footer className="gap-2 pt-3">
                            <Button
                                variant="secondary"
                                className="w-full"
                                onPress={() => {
                                    void handleImportKeyPress();
                                }}
                            >
                                {importedKey !== null ? "Replace key" : "Import key"}
                            </Button>
                            {importedKey !== null ? (
                                <Button
                                    variant="ghost"
                                    className="w-full"
                                    onPress={() => {
                                        setImportedKey(null);
                                    }}
                                >
                                    Remove key
                                </Button>
                            ) : null}
                        </Card.Footer>
                    </Card>
                </ScrollView>

                <View className="border-t border-border bg-background px-4 pt-3 pb-2">
                    <Button
                        size="lg"
                        className="w-full"
                        isDisabled={isSaving}
                        onPress={() => {
                            void handleAddAccountPress();
                        }}
                    >
                        {isSaving ? "Verifying..." : "Add account"}
                    </Button>
                </View>
            </KeyboardAvoidingView>
        </View>
    );
}
