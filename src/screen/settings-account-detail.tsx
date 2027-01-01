/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import {
    Button,
    Card,
    Input,
    Label,
    ListGroup,
    Separator,
    TextArea,
    TextField,
    useThemeColor,
} from "heroui-native";
import type { ReactElement } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { ACCOUNT_BADGE_COLORS } from "@/src/state";
import { SettingsSection } from "@/src/views";

import type { SettingsStackParamList } from "./types";

type SettingsAccountDetailScreenProps = NativeStackScreenProps<
    SettingsStackParamList,
    "settingsAccountDetail"
>;

function handleNoop(): void {
    return;
}

export function SettingsAccountDetailScreen({
    route,
}: SettingsAccountDetailScreenProps): ReactElement {
    const [foreground, muted] = useThemeColor(["foreground", "muted"]);
    const accountLabel = route.params.title;
    const sampleDomain = accountLabel.toLowerCase().replace(/[^a-z0-9]/g, "") || "personal";
    const sampleEmail = `you@${sampleDomain}.example`;

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <SettingsSection title="Identity" description={null}>
                <Card>
                    <Card.Body className="gap-4">
                        <TextField>
                            <Label>Display label</Label>
                            <Input
                                variant="secondary"
                                value={accountLabel}
                                placeholder="Personal"
                                onChangeText={handleNoop}
                            />
                        </TextField>

                        <TextField>
                            <Label>Email address</Label>
                            <Input
                                variant="secondary"
                                value={sampleEmail}
                                placeholder="you@example.com"
                                autoCapitalize="none"
                                keyboardType="email-address"
                                onChangeText={handleNoop}
                            />
                        </TextField>

                        <View className="gap-2">
                            <Label>Badge color</Label>
                            <View className="flex-row flex-wrap gap-3">
                                {ACCOUNT_BADGE_COLORS.map((color, index) => {
                                    const isSelected = index === 0;
                                    return (
                                        <Pressable
                                            key={color}
                                            className={
                                                isSelected
                                                    ? "h-8 w-8 items-center justify-center rounded-full border-2 border-foreground"
                                                    : "h-8 w-8 items-center justify-center rounded-full"
                                            }
                                            style={{ backgroundColor: color }}
                                            onPress={handleNoop}
                                        >
                                            {isSelected ? (
                                                <Ionicons
                                                    name="checkmark"
                                                    size={16}
                                                    color="#11111b"
                                                />
                                            ) : null}
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>

                        <TextField>
                            <Label>Signature</Label>
                            <TextArea
                                variant="secondary"
                                value={`-- \n${accountLabel}`}
                                placeholder="Optional email signature"
                                numberOfLines={3}
                                onChangeText={handleNoop}
                            />
                        </TextField>
                    </Card.Body>
                </Card>
            </SettingsSection>

            <SettingsSection title="Servers & credentials" description={null}>
                <ListGroup variant="default">
                    <ListGroup.Item onPress={handleNoop}>
                        <ListGroup.ItemPrefix>
                            <Ionicons name="cloud-download-outline" size={20} color={foreground} />
                        </ListGroup.ItemPrefix>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Incoming mail (IMAP)</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                imap.{sampleDomain}.example:993 · SSL/TLS
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                    </ListGroup.Item>
                    <Separator className="mx-4" />
                    <ListGroup.Item onPress={handleNoop}>
                        <ListGroup.ItemPrefix>
                            <Ionicons name="paper-plane-outline" size={20} color={foreground} />
                        </ListGroup.ItemPrefix>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Outgoing mail (SMTP)</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                smtp.{sampleDomain}.example:465 · SSL/TLS
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                    </ListGroup.Item>
                    <Separator className="mx-4" />
                    <ListGroup.Item onPress={handleNoop}>
                        <ListGroup.ItemPrefix>
                            <Ionicons name="lock-closed-outline" size={20} color={foreground} />
                        </ListGroup.ItemPrefix>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Credentials</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Same username and password for IMAP and SMTP
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix iconProps={{ size: 16, color: muted }} />
                    </ListGroup.Item>
                </ListGroup>
            </SettingsSection>

            <SettingsSection title="OpenPGP" description={null}>
                <ListGroup variant="default">
                    <ListGroup.Item onPress={handleNoop}>
                        <ListGroup.ItemPrefix>
                            <Ionicons name="key-outline" size={20} color={foreground} />
                        </ListGroup.ItemPrefix>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Signing key</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                4F2A 91C8 7B10 E3D4 · RSA 4096
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix className="flex-row items-center gap-2">
                            <Text className="text-xs font-semibold text-accent">Assigned</Text>
                            <Ionicons name="chevron-forward" size={16} color={muted} />
                        </ListGroup.ItemSuffix>
                    </ListGroup.Item>
                </ListGroup>
            </SettingsSection>

            <View className="gap-3 pt-1">
                <Button variant="primary" className="w-full" onPress={handleNoop}>
                    Save changes
                </Button>
                <Button variant="danger-soft" className="w-full" onPress={handleNoop}>
                    Delete account
                </Button>
            </View>
        </ScrollView>
    );
}

export default SettingsAccountDetailScreen;
