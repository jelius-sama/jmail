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
import { useEffect, useMemo, useRef } from "react";
import type { ReactElement } from "react";
import { AppState, Pressable } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Uniwind, useUniwind } from "uniwind";

import { startImapIdleWatcher } from "@/src/mail";
import type { ImapIdleHandle } from "@/src/mail";
import {
    ComposeScreen,
    FolderMessagesScreen,
    FoldersScreen,
    HomeScreen,
    MessageScreen,
    OnboardingScreen,
    SettingsAccountDetailScreen,
    SettingsAccountsScreen,
    SettingsDefaultsMimeScreen,
    SettingsLogsScreen,
    SettingsOpenPgpKeysScreen,
    SettingsScreen,
    SettingsSyncedMailScreen,
    SettingsThemeScreen,
    SettingsWkdScreen,
} from "@/src/screen";
import type {
    FoldersStackParamList,
    MailStackParamList,
    MainTabParamList,
    RootStackParamList,
    SettingsStackParamList,
} from "@/src/screen";
import {
    accountsAtom,
    getAccountCredentials,
    hasAccountAtom,
    listPgpKeys,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSyncStatusAtom,
    migrateLegacyPgpKeysAsync,
    pgpKeysAtom,
    PREFETCH_BATCH_LIMIT,
    PREFETCH_MAX_SIZE_BYTES,
    prefetchRecentMessageBodies,
    registerBackgroundSyncAsync,
    shouldRunAutoSync,
    syncAllAccounts,
    themePreferenceAtom,
    unregisterBackgroundSyncAsync,
} from "@/src/state";
import type { StoredMailFolder, StoredMailMessage } from "@/src/state";

Uniwind.setTheme("dark");

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();
const MailStack = createNativeStackNavigator<MailStackParamList>();
const FoldersStack = createNativeStackNavigator<FoldersStackParamList>();
const SettingsStack = createNativeStackNavigator<SettingsStackParamList>();

const IDLE_FALLBACK_POLL_MS = 2 * 60 * 1000;

function PgpKeyMigrationController(): null {
    const setAccounts = useSetAtom(accountsAtom);
    const setPgpKeys = useSetAtom(pgpKeysAtom);

    useEffect(() => {
        let disposed = false;

        void migrateLegacyPgpKeysAsync().then(function afterMigration(result): void {
            if (disposed || result.migratedCount === 0) {
                return;
            }

            setAccounts(result.updatedAccounts);
            setPgpKeys(listPgpKeys());
        });

        return function cleanup(): void {
            disposed = true;
        };
    }, [setAccounts, setPgpKeys]);

    return null;
}

function MailSyncController(): null {
    const accounts = useAtomValue(accountsAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const setSyncStatus = useSetAtom(mailSyncStatusAtom);
    const idleHandlesRef = useRef<Array<ImapIdleHandle>>([]);
    const fallbackPollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const unsupportedIdleIdsRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        if (accounts.length === 0) {
            void unregisterBackgroundSyncAsync();
            return;
        }

        void registerBackgroundSyncAsync();

        let disposed = false;
        let isForeground = AppState.currentState === "active";

        function stopFallbackPolling(): void {
            if (fallbackPollTimerRef.current !== null) {
                clearInterval(fallbackPollTimerRef.current);
                fallbackPollTimerRef.current = null;
            }
        }

        function stopIdleWatchers(): void {
            stopFallbackPolling();

            for (const handle of idleHandlesRef.current) {
                handle.stop();
            }

            idleHandlesRef.current = [];
        }

        function onCacheUpdated(
            nextFolders: Array<StoredMailFolder>,
            nextMessages: Array<StoredMailMessage>,
        ): void {
            if (!disposed) {
                setFolders(nextFolders);
                setMessages(nextMessages);
            }
        }

        function runSyncAndPrefetch(): void {
            void syncAllAccounts(accounts, "background", {
                onStatusChange(status): void {
                    if (!disposed) {
                        setSyncStatus(status);
                    }
                },
                onCacheUpdated(nextFolders, nextMessages): void {
                    if (!disposed) {
                        setFolders(nextFolders);
                        setMessages(nextMessages);
                    }
                },
            }).then(function afterSync(): void {
                if (disposed || !isForeground) {
                    return;
                }

                void prefetchRecentMessageBodies(accounts, onCacheUpdated, {
                    limitPerAccount: PREFETCH_BATCH_LIMIT,
                    maxSizeBytes: PREFETCH_MAX_SIZE_BYTES,
                    isCancelled(): boolean {
                        return disposed || !isForeground;
                    },
                });
            });
        }

        function ensureFallbackPolling(): void {
            if (
                disposed ||
                !isForeground ||
                fallbackPollTimerRef.current !== null ||
                unsupportedIdleIdsRef.current.size === 0
            ) {
                return;
            }

            fallbackPollTimerRef.current = setInterval(() => {
                if (!disposed && isForeground) {
                    runSyncAndPrefetch();
                }
            }, IDLE_FALLBACK_POLL_MS);
        }

        function startIdleWatchers(): void {
            stopIdleWatchers();

            if (disposed || !isForeground) {
                return;
            }

            for (const account of accounts) {
                if (unsupportedIdleIdsRef.current.has(account.id)) {
                    ensureFallbackPolling();
                    continue;
                }

                void getAccountCredentials(account).then(function onCreds(credentials): void {
                    if (disposed || !isForeground || credentials === null) {
                        return;
                    }

                    const handle = startImapIdleWatcher(
                        {
                            host: account.imapHost,
                            port: account.imapPort,
                            security: account.imapSecurity,
                            username: account.imapUsername,
                            password: credentials.imapPassword,
                        },
                        "INBOX",
                        {
                            onMailboxChanged(): void {
                                if (!disposed && isForeground) {
                                    runSyncAndPrefetch();
                                }
                            },
                            onUnsupported(): void {
                                unsupportedIdleIdsRef.current.add(account.id);
                                ensureFallbackPolling();
                            },
                        },
                    );
                    idleHandlesRef.current.push(handle);
                });
            }
        }

        runSyncAndPrefetch();
        startIdleWatchers();

        const subscription = AppState.addEventListener("change", (nextState) => {
            if (nextState === "active") {
                isForeground = true;
                startIdleWatchers();

                if (shouldRunAutoSync(Date.now())) {
                    runSyncAndPrefetch();
                }
            } else {
                isForeground = false;
                stopIdleWatchers();
            }
        });

        return function cleanup(): void {
            disposed = true;
            isForeground = false;
            stopIdleWatchers();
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
                options={{ headerShown: false, title: "Mail" }}
            />
            <MailStack.Screen
                name="message"
                component={MessageScreen}
                options={{
                    title: "",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
            <MailStack.Screen
                name="settingsAccounts"
                component={SettingsAccountsScreen}
                options={{
                    title: "Accounts",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
            <MailStack.Screen
                name="settingsAccountDetail"
                component={SettingsAccountDetailScreen}
                options={({ route }) => ({
                    title: route.params.title,
                    headerBackButtonDisplayMode: "minimal",
                })}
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
                options={{ headerShown: false, title: "Folders" }}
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

function SettingsNavigator(): ReactElement {
    const hasAccount = useAtomValue(hasAccountAtom);
    const [background, surface, foreground] = useThemeColor([
        "background",
        "surface",
        "foreground",
    ]);

    return (
        <SettingsStack.Navigator
            initialRouteName="settingsList"
            screenOptions={{
                headerStyle: { backgroundColor: surface },
                headerTintColor: foreground,
                headerShadowVisible: false,
                contentStyle: { backgroundColor: background },
            }}
        >
            <SettingsStack.Screen
                name="settingsList"
                component={SettingsScreen}
                options={({ navigation }) => ({
                    headerShown: !hasAccount,
                    title: "Settings",
                    headerLeft: !hasAccount
                        ? function renderBackButton(): ReactElement {
                              return (
                                  <Pressable
                                      hitSlop={8}
                                      className="mr-3 p-1"
                                      onPress={() => {
                                          const parent = navigation.getParent();
                                          if (parent !== undefined && parent.canGoBack()) {
                                              parent.goBack();
                                          }
                                      }}
                                  >
                                      <Ionicons name="chevron-back" size={24} color={foreground} />
                                  </Pressable>
                              );
                          }
                        : undefined,
                })}
            />
            <SettingsStack.Screen
                name="settingsOpenPgpKeys"
                component={SettingsOpenPgpKeysScreen}
                options={{
                    title: "OpenPGP keys",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
            <SettingsStack.Screen
                name="settingsWkd"
                component={SettingsWkdScreen}
                options={{
                    title: "Web Key Directory",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
            <SettingsStack.Screen
                name="settingsAccounts"
                component={SettingsAccountsScreen}
                options={{
                    title: "Accounts",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
            <SettingsStack.Screen
                name="settingsAccountDetail"
                component={SettingsAccountDetailScreen}
                options={({ route }) => ({
                    title: route.params.title,
                    headerBackButtonDisplayMode: "minimal",
                })}
            />
            <SettingsStack.Screen
                name="settingsSyncedMail"
                component={SettingsSyncedMailScreen}
                options={{
                    title: "Synced mail",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
            <SettingsStack.Screen
                name="settingsDefaultsMime"
                component={SettingsDefaultsMimeScreen}
                options={{
                    title: "Defaults & MIME filters",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
            <SettingsStack.Screen
                name="settingsLogs"
                component={SettingsLogsScreen}
                options={{
                    title: "Log viewer",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
            <SettingsStack.Screen
                name="settingsTheme"
                component={SettingsThemeScreen}
                options={{
                    title: "Theme",
                    headerBackButtonDisplayMode: "minimal",
                }}
            />
        </SettingsStack.Navigator>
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
                component={SettingsNavigator}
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

    useEffect(() => {
        if (!hasAccount) {
            void unregisterBackgroundSyncAsync();
        }
    }, [hasAccount]);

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
            <PgpKeyMigrationController />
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
                            component={SettingsNavigator}
                            options={{ headerShown: false }}
                        />
                    </>
                ) : (
                    <>
                        <Stack.Screen name="main" component={MainTabs} />
                        <Stack.Screen name="onboarding" component={OnboardingScreen} />
                        <Stack.Screen
                            name="compose"
                            component={ComposeScreen}
                            options={{
                                presentation: "modal",
                                headerShown: false,
                            }}
                        />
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
