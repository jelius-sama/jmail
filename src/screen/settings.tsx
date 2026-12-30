/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Card } from "heroui-native";
import type { ReactElement } from "react";
import { ScrollView } from "react-native";

import { ThemeSelector } from "@/src/views";

export function SettingsScreen(): ReactElement {
    return (
        <ScrollView className="flex-1 bg-background" contentContainerClassName="gap-4 p-4">
            <ThemeSelector />

            <Card>
                <Card.Header>
                    <Card.Title>Account &amp; OpenPGP</Card.Title>
                    <Card.Description>
                        SMTP/IMAP credentials, signing keys, and Web Key Directory lookups will be
                        configured here.
                    </Card.Description>
                </Card.Header>
            </Card>
        </ScrollView>
    );
}
