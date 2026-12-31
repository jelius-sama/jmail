/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Button, Card, useToast } from "heroui-native";
import { useAtom } from "jotai";
import { useState } from "react";
import type { ReactElement } from "react";
import { ScrollView } from "react-native";

import { accountsAtom, deleteAccount } from "@/src/state";
import { logError } from "@/src/utils";
import { ThemeSelector } from "@/src/views";

export function SettingsScreen(): ReactElement {
    const [accounts, setAccounts] = useAtom(accountsAtom);
    const { toast } = useToast();
    const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);

    async function handleLogoutPress(): Promise<void> {
        setIsLoggingOut(true);

        try {
            for (const account of accounts) {
                await deleteAccount(account.id);
            }

            setAccounts([]);

            toast.show({
                variant: "default",
                label: "Logged out",
                description: "Removed saved accounts and credentials from this device.",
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

    return (
        <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-4 p-4">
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
