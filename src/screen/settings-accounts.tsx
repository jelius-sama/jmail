/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, Card, ListGroup, Separator, useThemeColor } from "heroui-native";
import { useAtomValue } from "jotai";
import { Fragment } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";

import { accountsAtom, getAccountDisplayColor } from "@/src/state";
import { SettingsSection } from "@/src/views";

import type { MainTabParamList, RootStackParamList, SettingsStackParamList } from "./types";

type SettingsAccountsScreenProps = CompositeScreenProps<
    NativeStackScreenProps<SettingsStackParamList, "settingsAccounts">,
    CompositeScreenProps<
        BottomTabScreenProps<MainTabParamList, "settings">,
        NativeStackScreenProps<RootStackParamList>
    >
>;

export function SettingsAccountsScreen({ navigation }: SettingsAccountsScreenProps): ReactElement {
    const accounts = useAtomValue(accountsAtom);
    const [accentForeground, muted] = useThemeColor(["accent-foreground", "muted"]);

    function handleAddAccountPress(): void {
        navigation.navigate("onboarding");
    }

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <SettingsSection
                title="Saved accounts"
                description="Each account keeps its own IMAP and SMTP settings, label, color, signature, and OpenPGP key."
            >
                {accounts.length === 0 ? (
                    <Card>
                        <Card.Body className="items-center gap-2 py-8">
                            <Ionicons name="people-outline" size={28} color={muted} />
                            <Text className="text-sm font-medium text-foreground">
                                No accounts configured
                            </Text>
                            <Text className="text-center text-xs text-muted">
                                Add an IMAP/SMTP account to start syncing mail.
                            </Text>
                        </Card.Body>
                    </Card>
                ) : (
                    <ListGroup variant="default">
                        {accounts.map((account, index) => {
                            const badgeColor = getAccountDisplayColor(account, index);
                            const isLast = index === accounts.length - 1;
                            const pgpSummary =
                                account.pgpKeyId !== null
                                    ? `OpenPGP key ${account.pgpKeyId.slice(-8)}`
                                    : "No OpenPGP key";

                            return (
                                <Fragment key={account.id}>
                                    <ListGroup.Item
                                        onPress={() => {
                                            navigation.navigate("settingsAccountDetail", {
                                                accountId: account.id,
                                                title: account.label,
                                            });
                                        }}
                                    >
                                        <ListGroup.ItemPrefix>
                                            <View
                                                className="h-3 w-3 rounded-full"
                                                style={{ backgroundColor: badgeColor }}
                                            />
                                        </ListGroup.ItemPrefix>
                                        <ListGroup.ItemContent>
                                            <ListGroup.ItemTitle>
                                                {account.label}
                                            </ListGroup.ItemTitle>
                                            <ListGroup.ItemDescription>
                                                {account.email}
                                            </ListGroup.ItemDescription>
                                            <Text className="pt-0.5 text-xs text-muted">
                                                IMAP/SMTP · {pgpSummary}
                                            </Text>
                                        </ListGroup.ItemContent>
                                        <ListGroup.ItemSuffix
                                            iconProps={{ size: 16, color: muted }}
                                        />
                                    </ListGroup.Item>
                                    {isLast ? null : <Separator className="mx-4" />}
                                </Fragment>
                            );
                        })}
                    </ListGroup>
                )}
            </SettingsSection>

            <Button variant="primary" className="w-full" onPress={handleAddAccountPress}>
                <Ionicons name="add-outline" size={18} color={accentForeground} />
                <Button.Label>Add account</Button.Label>
            </Button>
        </ScrollView>
    );
}

export default SettingsAccountsScreen;
