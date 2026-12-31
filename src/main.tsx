/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import "@/app.css";

import { Ionicons } from "@expo/vector-icons";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { DarkTheme, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import type { Theme } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import { HeroUINativeProvider, useThemeColor } from "heroui-native";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect, useMemo } from "react";
import type { ReactElement } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Uniwind, useUniwind } from "uniwind";

import {
    FolderMessagesScreen,
    FoldersScreen,
    HomeScreen,
    MessageScreen,
    OnboardingScreen,
    SettingsScreen,
} from "@/src/screen";
import type {
    FoldersStackParamList,
    MailStackParamList,
    MainTabParamList,
    RootStackParamList,
} from "@/src/screen";
import {
    accountsAtom,
    hasAccountAtom,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSyncStatusAtom,
    shouldRunAutoSync,
    syncAllAccounts,
    themePreferenceAtom,
} from "@/src/state";

Uniwind.setTheme("dark");

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();
const MailStack = createNativeStackNavigator<MailStackParamList>();
const FoldersStack = createNativeStackNavigator<FoldersStackParamList>();

function MailSyncController(): null {
    const accounts = useAtomValue(accountsAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const setSyncStatus = useSetAtom(mailSyncStatusAtom);

    useEffect(() => {
        if (accounts.length === 0) {
            return;
        }

        function runSync(): void {
            void syncAllAccounts(accounts, "background", {
                onStatusChange: setSyncStatus,
                onCacheUpdated(nextFolders, nextMessages): void {
                    setFolders(nextFolders);
                    setMessages(nextMessages);
                },
            });
        }

        runSync();

        const subscription = AppState.addEventListener("change", (nextState) => {
            if (nextState === "active" && shouldRunAutoSync(Date.now())) {
                runSync();
            }
        });

        return function cleanup(): void {
            subscription.remove();
        };
    }, [accounts, setFolders, setMessages, setSyncStatus]);

    return null;
}

function MailNavigator(): ReactElement {
    const [background, surface, foreground] = useThemeColor([
        "background",
        "surface",
        "foreground",
    ]);

    return (
        <MailStack.Navigator
            initialRouteName="mailList"
            screenOptions={{
                headerStyle: { backgroundColor: surface },
                headerTintColor: foreground,
                headerShadowVisible: false,
                contentStyle: { backgroundColor: background },
            }}
        >
            <MailStack.Screen
                name="mailList"
                component={HomeScreen}
                options={{ headerShown: false }}
            />
            <MailStack.Screen
                name="message"
                component={MessageScreen}
                options={{
                    title: "",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
        </MailStack.Navigator>
    );
}

function FoldersNavigator(): ReactElement {
    const [background, surface, foreground] = useThemeColor([
        "background",
        "surface",
        "foreground",
    ]);

    return (
        <FoldersStack.Navigator
            initialRouteName="foldersList"
            screenOptions={{
                headerStyle: { backgroundColor: surface },
                headerTintColor: foreground,
                headerShadowVisible: false,
                contentStyle: { backgroundColor: background },
            }}
        >
            <FoldersStack.Screen
                name="foldersList"
                component={FoldersScreen}
                options={{ headerShown: false }}
            />
            <FoldersStack.Screen
                name="folderMessages"
                component={FolderMessagesScreen}
                options={({ route }) => ({
                    title: route.params.title,
                    headerBackButtonDisplayMode: "minimal",
                })}
            />
            <FoldersStack.Screen
                name="message"
                component={MessageScreen}
                options={{
                    title: "",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
        </FoldersStack.Navigator>
    );
}

function MainTabs(): ReactElement {
    const [surface, border, accent, muted] = useThemeColor([
        "surface",
        "border",
        "accent",
        "muted",
    ]);

    return (
        <Tab.Navigator
            initialRouteName="mail"
            screenOptions={{
                headerShown: false,
                tabBarActiveTintColor: accent,
                tabBarInactiveTintColor: muted,
                tabBarStyle: {
                    backgroundColor: surface,
                    borderTopColor: border,
                },
            }}
        >
            <Tab.Screen
                name="mail"
                component={MailNavigator}
                options={{
                    title: "Mail",
                    tabBarIcon({ focused, color, size }) {
                        return (
                            <Ionicons
                                name={focused ? "mail" : "mail-outline"}
                                size={size}
                                color={color}
                            />
                        );
                    },
                }}
            />
            <Tab.Screen
                name="folders"
                component={FoldersNavigator}
                options={{
                    title: "Folders",
                    tabBarIcon({ focused, color, size }) {
                        return (
                            <Ionicons
                                name={focused ? "folder" : "folder-outline"}
                                size={size}
                                color={color}
                            />
                        );
                    },
                }}
            />
            <Tab.Screen
                name="settings"
                component={SettingsScreen}
                options={{
                    title: "Settings",
                    tabBarIcon({ focused, color, size }) {
                        return (
                            <Ionicons
                                name={focused ? "settings" : "settings-outline"}
                                size={size}
                                color={color}
                            />
                        );
                    },
                }}
            />
        </Tab.Navigator>
    );
}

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
        <NavigationContainer key={hasAccount ? "signed-in" : "signed-out"} theme={navigationTheme}>
            {hasAccount ? <MailSyncController /> : null}
            <Stack.Navigator
                initialRouteName={hasAccount ? "main" : "onboarding"}
                screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: background },
                }}
            >
                {!hasAccount ? (
                    <>
                        <Stack.Screen name="onboarding" component={OnboardingScreen} />
                        <Stack.Screen
                            name="settings"
                            component={SettingsScreen}
                            options={{
                                headerShown: true,
                                title: "Settings",
                                headerStyle: { backgroundColor: surface },
                                headerTintColor: foreground,
                                headerShadowVisible: false,
                            }}
                        />
                    </>
                ) : (
                    <>
                        <Stack.Screen name="main" component={MainTabs} />
                        <Stack.Screen name="onboarding" component={OnboardingScreen} />
                    </>
                )}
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
