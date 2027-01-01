/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, ListGroup, Separator, useThemeColor } from "heroui-native";
import { Fragment } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";

import { getAccountBadgeColor } from "@/src/state";
import { SettingsSection } from "@/src/views";

import type { SettingsStackParamList } from "./types";

type SettingsAccountsScreenProps = NativeStackScreenProps<
    SettingsStackParamList,
    "settingsAccounts"
>;

interface SampleAccountItem {
    id: string;
    label: string;
    email: string;
    summary: string;
}

const SAMPLE_ACCOUNTS: ReadonlyArray<SampleAccountItem> = [
    {
        id: "account-personal",
        label: "Personal",
        email: "you@personal.example",
        summary: "IMAP/SMTP · OpenPGP key assigned",
    },
    {
        id: "account-college",
        label: "College",
        email: "you@college.example",
        summary: "IMAP/SMTP · No OpenPGP key",
    },
    {
        id: "account-work",
        label: "Work",
        email: "you@work.example",
        summary: "IMAP/SMTP · OpenPGP key assigned",
    },
];

function handleNoop(): void {
    return;
}

export function SettingsAccountsScreen({ navigation }: SettingsAccountsScreenProps): ReactElement {
    const [accentForeground, muted] = useThemeColor(["accent-foreground", "muted"]);

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <SettingsSection
                title="Saved accounts"
                description="Each account keeps its own IMAP and SMTP settings, label, color, signature, and OpenPGP key."
            >
                <ListGroup variant="default">
                    {SAMPLE_ACCOUNTS.map((account, index) => {
                        const badgeColor = getAccountBadgeColor(index);
                        const isLast = index === SAMPLE_ACCOUNTS.length - 1;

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
                                        <ListGroup.ItemTitle>{account.label}</ListGroup.ItemTitle>
                                        <ListGroup.ItemDescription>
                                            {account.email}
                                        </ListGroup.ItemDescription>
                                        <Text className="pt-0.5 text-xs text-muted">
                                            {account.summary}
                                        </Text>
                                    </ListGroup.ItemContent>
                                    <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                                </ListGroup.Item>
                                {isLast ? null : <Separator className="mx-4" />}
                            </Fragment>
                        );
                    })}
                </ListGroup>
            </SettingsSection>

            <Button variant="primary" className="w-full" onPress={handleNoop}>
                <Ionicons name="add-outline" size={18} color={accentForeground} />
                <Button.Label>Add account</Button.Label>
            </Button>
        </ScrollView>
    );
}

export default SettingsAccountsScreen;
