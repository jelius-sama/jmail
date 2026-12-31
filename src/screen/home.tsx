/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, Card } from "heroui-native";
import type { ReactElement } from "react";
import { View } from "react-native";
import { useUniwind } from "uniwind";

import type { RootStackParamList } from "./types";

type HomeScreenProps = NativeStackScreenProps<RootStackParamList, "home">;

export function HomeScreen({ navigation }: HomeScreenProps): ReactElement {
    const { theme } = useUniwind();
    const activeThemeLabel = theme === "dark" ? "Catppuccin Mocha" : "Catppuccin Latte";

    return (
        <View className="flex-1 gap-4 bg-background p-4">
            <Card>
                <Card.Header>
                    <Card.Title>jmail</Card.Title>
                    <Card.Description>
                        Active theme: {activeThemeLabel}. Configure SMTP, IMAP, and OpenPGP settings
                        once account setup is ready.
                    </Card.Description>
                </Card.Header>
                <Card.Footer className="gap-2 pt-3">
                    <Button
                        className="w-full"
                        onPress={() => {
                            navigation.navigate("onboarding");
                        }}
                    >
                        Preview Onboarding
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
