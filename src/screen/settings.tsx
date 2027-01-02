/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { useScrollToTop } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, ListGroup, Separator, Switch, useThemeColor, useToast } from "heroui-native";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useRef, useState } from "react";
import type { ReactElement } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import type { ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
    accountsAtom,
    deleteAccount,
    draftsAtom,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSettingsAtom,
    pgpKeysAtom,
    selectedAccountIdAtom,
    themePreferenceAtom,
} from "@/src/state";
import type { ThemePreference } from "@/src/state";
import { logError } from "@/src/utils";
import { SettingsSection } from "@/src/views";

import type { SettingsStackParamList } from "@/src/screen/types";

type SettingsScreenProps = NativeStackScreenProps<SettingsStackParamList, "settingsList">;

function formatThemeLabel(preference: ThemePreference): string {
    if (preference === "light") {
        return "Latte";
    }

    if (preference === "system") {
        return "System";
    }

    return "Mocha";
}

function formatAccountsDescription(count: number): string {
    if (count === 0) {
        return "No accounts configured";
    }

    if (count === 1) {
        return "IMAP and SMTP for 1 account";
    }

    return `IMAP and SMTP for ${String(count)} accounts`;
}

function formatKeysDescription(count: number): string {
    if (count === 0) {
        return "Import, inspect, unlock, and manage keys";
    }

    if (count === 1) {
        return "1 key stored on this device";
    }

    return `${String(count)} keys stored on this device`;
}

export default function SettingsScreen({ navigation }: SettingsScreenProps): ReactElement {
    const insets = useSafeAreaInsets();
    const scrollRef = useRef<ScrollViewInstance>(null);
    useScrollToTop(scrollRef);

    const { toast } = useToast();
    const [accounts, setAccounts] = useAtom(accountsAtom);
    const [mailSettings, setMailSettings] = useAtom(mailSettingsAtom);
    const pgpKeys = useAtomValue(pgpKeysAtom);
    const themePreference = useAtomValue(themePreferenceAtom);
    const setFolders = useSetAtom(mailFoldersAtom);
    const setMessages = useSetAtom(mailMessagesAtom);
    const setDrafts = useSetAtom(draftsAtom);
    const setSelectedAccountId = useSetAtom(selectedAccountIdAtom);
    const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);

    const [foreground, muted] = useThemeColor(["foreground", "muted"]);
    const headerTopPadding = accounts.length > 0 ? Math.max(insets.top, 12) : 12;

    function handleAutoSignChange(nextValue: boolean): void {
        setMailSettings({
            ...mailSettings,
            defaults: {
                ...mailSettings.defaults,
                pgpAutoSign: nextValue,
            },
        });
    }

    async function performLogout(): Promise<void> {
        setIsLoggingOut(true);

        try {
            for (const account of accounts) {
                await deleteAccount(account.id);
            }

            setAccounts([]);
            setFolders([]);
            setMessages([]);
            setDrafts([]);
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

    function handleLogoutPress(): void {
        Alert.alert(
            "Log out of all accounts?",
            "This removes all saved accounts, cached mail, and stored server credentials from this device.",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Log out",
                    style: "destructive",
                    onPress(): void {
                        void performLogout();
                    },
                },
            ],
        );
    }

    return (
        <View className="flex-1 bg-background" style={{ paddingTop: headerTopPadding }}>
            <ScrollView
                ref={scrollRef}
                className="flex-1"
                contentContainerClassName="gap-5 px-4 pb-8"
            >
                {accounts.length > 0 ? (
                    <View className="pt-2">
                        <Text className="text-3xl font-bold text-foreground">Settings</Text>
                    </View>
                ) : null}

                <SettingsSection title="Signing" description={null}>
                    <ListGroup variant="default">
                        <ListGroup.Item>
                            <ListGroup.ItemPrefix>
                                <Ionicons
                                    name="shield-checkmark-outline"
                                    size={20}
                                    color={foreground}
                                />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Sign outgoing mail</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    Applies to every message unless changed while writing
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix>
                                <Switch
                                    isSelected={mailSettings.defaults.pgpAutoSign}
                                    onSelectedChange={handleAutoSignChange}
                                >
                                    <Switch.Thumb />
                                </Switch>
                            </ListGroup.ItemSuffix>
                        </ListGroup.Item>
                        <Separator className="mx-4" />
                        <ListGroup.Item
                            onPress={() => {
                                navigation.navigate("settingsOpenPgpKeys");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons name="key-outline" size={20} color={foreground} />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>OpenPGP keys</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    {formatKeysDescription(pgpKeys.length)}
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                        </ListGroup.Item>
                        <Separator className="mx-4" />
                        <ListGroup.Item
                            onPress={() => {
                                navigation.navigate("settingsWkd");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons name="globe-outline" size={20} color={foreground} />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Web Key Directory</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    Direct and advanced lookup
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                        </ListGroup.Item>
                    </ListGroup>
                </SettingsSection>

                <SettingsSection title="Mail" description={null}>
                    <ListGroup variant="default">
                        <ListGroup.Item
                            onPress={() => {
                                navigation.navigate("settingsAccounts");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons name="people-outline" size={20} color={foreground} />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Accounts</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    {formatAccountsDescription(accounts.length)}
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                        </ListGroup.Item>
                        <Separator className="mx-4" />
                        <ListGroup.Item
                            onPress={() => {
                                navigation.navigate("settingsSyncedMail");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons name="cloud-done-outline" size={20} color={foreground} />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Synced mail</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    Stored on this device
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                        </ListGroup.Item>
                        <Separator className="mx-4" />
                        <ListGroup.Item
                            onPress={() => {
                                navigation.navigate("settingsDefaultsMime");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons name="options-outline" size={20} color={foreground} />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>
                                    Defaults &amp; MIME filters
                                </ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    Sent folder, OpenPGP defaults, part rendering
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                        </ListGroup.Item>
                    </ListGroup>
                </SettingsSection>

                <SettingsSection title="Diagnostics" description={null}>
                    <ListGroup variant="default">
                        <ListGroup.Item
                            onPress={() => {
                                navigation.navigate("settingsLogs");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons name="terminal-outline" size={20} color={foreground} />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Log viewer</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    View, export, and clear retained logs
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                        </ListGroup.Item>
                    </ListGroup>
                </SettingsSection>

                <SettingsSection title="Appearance" description={null}>
                    <ListGroup variant="default">
                        <ListGroup.Item
                            onPress={() => {
                                navigation.navigate("settingsTheme");
                            }}
                        >
                            <ListGroup.ItemPrefix>
                                <Ionicons
                                    name="color-palette-outline"
                                    size={20}
                                    color={foreground}
                                />
                            </ListGroup.ItemPrefix>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Theme</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    Latte or Mocha, Mauve accent
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix className="flex-row items-center gap-2">
                                <Text className="text-sm font-semibold text-accent">
                                    {formatThemeLabel(themePreference)}
                                </Text>
                                <Ionicons name="chevron-forward" size={16} color={muted} />
                            </ListGroup.ItemSuffix>
                        </ListGroup.Item>
                    </ListGroup>
                </SettingsSection>

                {accounts.length > 0 ? (
                    <View className="pt-1">
                        <Button
                            variant="danger-soft"
                            className="w-full"
                            isDisabled={isLoggingOut}
                            onPress={handleLogoutPress}
                        >
                            {isLoggingOut ? "Logging out all accounts..." : "Log out all accounts"}
                        </Button>
                    </View>
                ) : null}
            </ScrollView>
        </View>
    );
}
