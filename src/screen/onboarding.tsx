/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, Card, Description, Input, Label, TextField, useToast } from "heroui-native";
import { useState } from "react";
import type { ReactElement } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { logInfo } from "@/src/utils";
import { ServerCredentialsFields } from "@/src/views";
import type { MailSecurity, ServerFormState } from "@/src/views";

import type { RootStackParamList } from "./types";

type OnboardingScreenProps = NativeStackScreenProps<RootStackParamList, "onboarding">;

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

export function OnboardingScreen({ navigation }: OnboardingScreenProps): ReactElement {
    const insets = useSafeAreaInsets();
    const { toast } = useToast();

    const canGoBack = navigation.canGoBack();

    const [email, setEmail] = useState<string>("");
    const [accountLabel, setAccountLabel] = useState<string>("");
    const [imap, setImap] = useState<ServerFormState>(INITIAL_IMAP_STATE);
    const [smtp, setSmtp] = useState<ServerFormState>(INITIAL_SMTP_STATE);
    const [useSameCredentials, setUseSameCredentials] = useState<boolean>(true);

    function handleAddAccountPress(): void {
        logInfo(
            "onboarding",
            "Add account pressed in UI preview",
            JSON.stringify({
                hasEmail: email.trim().length > 0,
                hasLabel: accountLabel.trim().length > 0,
                imapSecurity: imap.security,
                smtpSecurity: smtp.security,
                separateSmtpCredentials: !useSameCredentials,
            }),
        );

        toast.show({
            variant: "accent",
            label: "UI preview only",
            description: "Account verification and key import will be wired in the next PR.",
            actionLabel: "Close",
            onActionPress: ({ hide }) => {
                hide();
            },
        });
    }

    return (
        <View
            className="flex-1 bg-background"
            style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}
        >
            <View className="h-1 w-full bg-accent" />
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
                            <TextField>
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
                        onChange={setImap}
                        credentialsToggle={null}
                    />

                    <ServerCredentialsFields
                        title="Outgoing mail (SMTP)"
                        hostPlaceholder="smtp.example.com"
                        portPlaceholder={getDefaultSmtpPort(smtp.security)}
                        value={smtp}
                        onChange={setSmtp}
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
                                Import your key to sign outgoing mail. You can also configure keys
                                and Web Key Directory lookups later in Settings.
                            </Card.Description>
                        </Card.Header>
                        <Card.Footer className="pt-3">
                            <Button variant="secondary" className="w-full" isDisabled>
                                Import key (coming soon)
                            </Button>
                        </Card.Footer>
                    </Card>
                </ScrollView>

                <View className="border-t border-border bg-background px-4 pt-3 pb-2">
                    <Button
                        size="lg"
                        className="w-full"
                        onPress={() => {
                            handleAddAccountPress();
                        }}
                    >
                        Add account
                    </Button>
                </View>
            </KeyboardAvoidingView>
        </View>
    );
}
