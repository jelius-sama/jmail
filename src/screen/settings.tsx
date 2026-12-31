/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { useScrollToTop } from "@react-navigation/native";
import { Button, Card, useToast } from "heroui-native";
import { useAtom, useSetAtom } from "jotai";
import { useRef, useState } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";
import type { ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    accountsAtom,
    deleteAccount,
    mailFoldersAtom,
    mailMessagesAtom,
    selectedAccountIdAtom,
} from "@/src/state";
import { logError } from "@/src/utils";
import { ThemeSelector } from "@/src/views";

export function SettingsScreen(): ReactElement {
    const insets = useSafeAreaInsets();
    const scrollRef = useRef<ScrollViewInstance>(null);
    useScrollToTop(scrollRef);

    const [accounts, setAccounts] = useAtom(accountsAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const setSelectedAccountId = useSetAtom(selectedAccountIdAtom);
    const { toast } = useToast();
    const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);

    async function handleLogoutPress(): Promise<void> {
        setIsLoggingOut(true);

        try {
            for (const account of accounts) {
                await deleteAccount(account.id);
            }

            setAccounts([]);
            setFolders([]);
            setMessages([]);
            setSelectedAccountId(null);

            toast.show({
                variant: "default",
                label: "Logged out",
                description: "Removed saved accounts, cached mail, and credentials.",
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("settings", "Failed to log out", details);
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

    const accountSummary =
        accounts.length === 0
            ? "No accounts signed in."
            : accounts.length === 1
              ? `Signed in as ${accounts[0].email}.`
              : `${String(accounts.length)} accounts signed in.`;
    const headerTopPadding = accounts.length > 0 ? Math.max(insets.top, 12) : 12;

    return (
        <ScrollView
            ref={scrollRef}
            className="flex-1 bg-background"
            contentContainerClassName="gap-4 px-4 pb-8"
            style={{ paddingTop: headerTopPadding }}
        >
            {accounts.length > 0 ? (
                <View className="pt-2">
                    <Text className="text-3xl font-bold text-foreground">Settings</Text>
                </View>
            ) : null}

            <ThemeSelector />

            <Card>
                <Card.Header>
                    <Card.Title>Account &amp; OpenPGP</Card.Title>
                    <Card.Description>
                        {accountSummary} SMTP/IMAP credentials, signing keys, and Web Key Directory
                        lookups will be configured here.
                    </Card.Description>
                </Card.Header>
                {accounts.length > 0 ? (
                    <Card.Footer className="pt-3">
                        <Button
                            variant="danger-soft"
                            className="w-full"
                            isDisabled={isLoggingOut}
                            onPress={() => {
                                void handleLogoutPress();
                            }}
                        >
                            {isLoggingOut ? "Logging out..." : "Log out"}
                        </Button>
                    </Card.Footer>
                ) : null}
            </Card>
        </ScrollView>
    );
}

export default SettingsScreen;
