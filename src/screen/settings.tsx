/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { useScrollToTop } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, ListGroup, Separator, Switch, useThemeColor } from "heroui-native";
import { useAtomValue } from "jotai";
import { useRef } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";
import type { ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { hasAccountAtom } from "@/src/state";
import { SettingsSection } from "@/src/views";

import type { SettingsStackParamList } from "./types";

type SettingsScreenProps = NativeStackScreenProps<SettingsStackParamList, "settingsList">;

function handleNoop(): void {
    return;
}

export function SettingsScreen({ navigation }: SettingsScreenProps): ReactElement {
    const insets = useSafeAreaInsets();
    const scrollRef = useRef<ScrollViewInstance>(null);
    useScrollToTop(scrollRef);

    const hasAccount = useAtomValue(hasAccountAtom);
    const [foreground, muted] = useThemeColor(["foreground", "muted"]);
    const headerTopPadding = hasAccount ? Math.max(insets.top, 12) : 12;

    return (
        <ScrollView
            ref={scrollRef}
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pb-8"
            style={{ paddingTop: headerTopPadding }}
        >
            {hasAccount ? (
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
                            <Switch isSelected onSelectedChange={handleNoop}>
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
                                Import, inspect, unlock, and manage keys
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
                                IMAP and SMTP for 3 accounts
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
                            <ListGroup.ItemTitle>Defaults &amp; MIME filters</ListGroup.ItemTitle>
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
                            <Ionicons name="color-palette-outline" size={20} color={foreground} />
                        </ListGroup.ItemPrefix>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Theme</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Latte or Mocha, Mauve accent
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix className="flex-row items-center gap-2">
                            <Text className="text-sm font-semibold text-accent">Mocha</Text>
                            <Ionicons name="chevron-forward" size={16} color={muted} />
                        </ListGroup.ItemSuffix>
                    </ListGroup.Item>
                </ListGroup>
            </SettingsSection>

            <View className="pt-1">
                <Button variant="danger-soft" className="w-full" onPress={handleNoop}>
                    Log out
                </Button>
            </View>
        </ScrollView>
    );
}

export default SettingsScreen;
