/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, Card } from "heroui-native";
import { useAtomValue } from "jotai";
import type { ReactElement } from "react";
import { View } from "react-native";
import { useUniwind } from "uniwind";

import { accountsAtom } from "@/src/state";

import type { RootStackParamList } from "./types";

type HomeScreenProps = NativeStackScreenProps<RootStackParamList, "home">;

export function HomeScreen({ navigation }: HomeScreenProps): ReactElement {
    const accounts = useAtomValue(accountsAtom);
    const { theme } = useUniwind();
    const activeThemeLabel = theme === "dark" ? "Catppuccin Mocha" : "Catppuccin Latte";
    const accountSummary =
        accounts.length === 1 ? "1 saved account" : `${String(accounts.length)} saved accounts`;

    return (
        <View className="flex-1 gap-4 bg-background p-4">
            <Card>
                <Card.Header>
                    <Card.Title>All inboxes</Card.Title>
                    <Card.Description>
                        {accountSummary}. Active theme: {activeThemeLabel}. Live IMAP/SMTP sync
                        requires a development build with raw TCP/TLS sockets.
                    </Card.Description>
                </Card.Header>
                <Card.Footer className="gap-2 pt-3">
                    <Button
                        className="w-full"
                        onPress={() => {
                            navigation.navigate("onboarding");
                        }}
                    >
                        Add account
                    </Button>
                    <Button
                        variant="secondary"
                        className="w-full"
                        onPress={() => {
                            navigation.navigate("settings");
                        }}
                    >
                        Open Settings
                    </Button>
                </Card.Footer>
            </Card>
        </View>
    );
}
