/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import "@/app.css";

import { StatusBar } from "expo-status-bar";
import type { ReactElement } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Uniwind, useUniwind } from "uniwind";
import { Button, HeroUINativeProvider, Toast, useToast } from "heroui-native";

Uniwind.setTheme("dark");

function ToastExample(): ReactElement {
    const { toast } = useToast();
    const { theme } = useUniwind();

    const isDark = theme === "dark";

    return (
        <View className="gap-4 p-4">
            <Button
                variant="secondary"
                onPress={() => {
                    Uniwind.setTheme(isDark ? "light" : "dark");
                }}
            >
                Switch to {isDark ? "Catppuccin Latte" : "Catppuccin Mocha"}
            </Button>

            <Button
                onPress={() =>
                    toast.show({
                        variant: "success",
                        label: "You have upgraded your plan",
                        description: "You can continue using HeroUI Chat",
                        actionLabel: "Close",
                        onActionPress: ({ hide }) => {
                            hide();
                        },
                    })
                }
            >
                Show Success Toast
            </Button>

            <Button
                onPress={() =>
                    toast.show({
                        component: (props) => (
                            <Toast variant="accent" {...props}>
                                <Toast.Title>Custom Toast</Toast.Title>
                                <Toast.Description>This uses a custom component</Toast.Description>
                                <Toast.Action
                                    onPress={() => {
                                        props.hide();
                                    }}
                                >
                                    Undo
                                </Toast.Action>
                                <Toast.Close className="absolute top-0 right-0" />
                            </Toast>
                        ),
                    })
                }
            >
                Show Custom Toast
            </Button>
        </View>
    );
}

function ThemedShell(): ReactElement {
    const { theme } = useUniwind();

    return (
        <View className="flex-1 items-center justify-center bg-background">
            <ToastExample />
            <StatusBar style={theme === "dark" ? "light" : "dark"} />
        </View>
    );
}

export default function App(): ReactElement {
    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <SafeAreaProvider>
                <HeroUINativeProvider>
                    <ThemedShell />
                </HeroUINativeProvider>
            </SafeAreaProvider>
        </GestureHandlerRootView>
    );
}
