/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import "@/app.css";

import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import type { Theme } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider, useThemeColor } from "heroui-native";
import { useAtomValue } from "jotai";
import { useEffect, useMemo } from "react";
import type { ReactElement } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Uniwind, useUniwind } from "uniwind";

import { HomeScreen, OnboardingScreen, SettingsScreen } from "@/src/screen";
import type { RootStackParamList } from "@/src/screen";
import { hasAccountAtom, themePreferenceAtom } from "@/src/state";

Uniwind.setTheme("dark");

const Stack = createNativeStackNavigator<RootStackParamList>();

function AppNavigator(): ReactElement {
    const hasAccount = useAtomValue(hasAccountAtom);
    const preference = useAtomValue(themePreferenceAtom);
    const { theme } = useUniwind();
    const isDark = theme === "dark";

    const [background, surface, foreground, border, accent, danger] = useThemeColor([
        "background",
        "surface",
        "foreground",
        "border",
        "accent",
        "danger",
    ]);

    useEffect(() => {
        Uniwind.setTheme(preference);
    }, [preference]);

    const navigationTheme = useMemo<Theme>(() => {
        const baseTheme = isDark ? DarkTheme : DefaultTheme;

        return {
            ...baseTheme,
            dark: isDark,
            colors: {
                ...baseTheme.colors,
                primary: accent,
                background,
                card: surface,
                text: foreground,
                border,
                notification: danger,
            },
        };
    }, [accent, background, border, danger, foreground, isDark, surface]);

    return (
        <NavigationContainer theme={navigationTheme}>
            <Stack.Navigator
                key={hasAccount ? "signed-in" : "signed-out"}
                initialRouteName={hasAccount ? "home" : "onboarding"}
                screenOptions={{
                    headerStyle: { backgroundColor: surface },
                    headerTintColor: foreground,
                    headerShadowVisible: false,
                    contentStyle: { backgroundColor: background },
                }}
            >
                {!hasAccount ? (
                    <Stack.Screen
                        name="onboarding"
                        component={OnboardingScreen}
                        options={{ headerShown: false }}
                    />
                ) : (
                    <>
                        <Stack.Screen
                            name="home"
                            component={HomeScreen}
                            options={{ title: "Inbox" }}
                        />
                        <Stack.Screen
                            name="onboarding"
                            component={OnboardingScreen}
                            options={{ headerShown: false }}
                        />
                    </>
                )}
                <Stack.Screen
                    name="settings"
                    component={SettingsScreen}
                    options={{ title: "Settings" }}
                />
            </Stack.Navigator>
            <StatusBar style={isDark ? "light" : "dark"} />
        </NavigationContainer>
    );
}

export default function App(): ReactElement {
    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <SafeAreaProvider>
                <HeroUINativeProvider>
                    <AppNavigator />
                </HeroUINativeProvider>
            </SafeAreaProvider>
        </GestureHandlerRootView>
    );
}
