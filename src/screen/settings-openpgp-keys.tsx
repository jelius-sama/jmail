/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { Button, Card, Chip, ListGroup, Separator, useThemeColor } from "heroui-native";
import { Fragment } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";

import { SettingsSection } from "@/src/views";

interface SamplePgpKey {
    id: string;
    label: string;
    userId: string;
    fingerprint: string;
    algorithm: string;
    expiresLabel: string;
    kind: "private" | "public";
    isLocked: boolean;
}

const SAMPLE_PGP_KEYS: ReadonlyArray<SamplePgpKey> = [
    {
        id: "key-1",
        label: "Personal signing key",
        userId: "Personal <you@personal.example>",
        fingerprint: "4F2A 91C8 7B10 E3D4 88A1  C20F 5E67 3B91 D402 6A19",
        algorithm: "RSA 4096",
        expiresLabel: "Expires 2028-11-14",
        kind: "private",
        isLocked: true,
    },
    {
        id: "key-2",
        label: "Work signing key",
        userId: "Work <you@work.example>",
        fingerprint: "9C11 04E2 6D38 A7B5 12F9  44C0 8E23 B671 5A09 F312",
        algorithm: "Ed25519",
        expiresLabel: "Expires 2029-05-01",
        kind: "private",
        isLocked: false,
    },
    {
        id: "key-3",
        label: "Ananya Sharma",
        userId: "Ananya Sharma <ananya@work.example>",
        fingerprint: "2A84 F710 3C65 D9E2 7B04  61A8 9F32 E407 C118 0D55",
        algorithm: "Ed25519",
        expiresLabel: "No expiry",
        kind: "public",
        isLocked: false,
    },
];

function handleNoop(): void {
    return;
}

export function SettingsOpenPgpKeysScreen(): ReactElement {
    const [accentForeground, foreground, muted] = useThemeColor([
        "accent-foreground",
        "foreground",
        "muted",
    ]);

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <Card>
                <Card.Header>
                    <Card.Title>Manage OpenPGP keys</Card.Title>
                    <Card.Description>
                        Import ASCII-armored private or public keys (.asc, .pgp). Large private keys
                        are encrypted on disk with a key stored in device secure storage.
                    </Card.Description>
                </Card.Header>
                <Card.Footer className="pt-3">
                    <Button variant="primary" className="w-full" onPress={handleNoop}>
                        <Ionicons name="add-outline" size={18} color={accentForeground} />
                        <Button.Label>Import key</Button.Label>
                    </Button>
                </Card.Footer>
            </Card>

            <SettingsSection
                title="Stored keys"
                description="Inspect fingerprints, user IDs, and expiration status."
            >
                <ListGroup variant="default">
                    {SAMPLE_PGP_KEYS.map((keyItem, index) => {
                        const isLast = index === SAMPLE_PGP_KEYS.length - 1;
                        return (
                            <Fragment key={keyItem.id}>
                                <View className="gap-3 p-4">
                                    <View className="flex-row items-start justify-between gap-3">
                                        <View className="flex-1 gap-0.5">
                                            <Text className="text-base font-semibold text-foreground">
                                                {keyItem.label}
                                            </Text>
                                            <Text className="text-xs text-muted">
                                                {keyItem.userId}
                                            </Text>
                                        </View>
                                        <Chip
                                            size="sm"
                                            variant="soft"
                                            color={
                                                keyItem.kind === "private"
                                                    ? keyItem.isLocked
                                                        ? "warning"
                                                        : "success"
                                                    : "default"
                                            }
                                        >
                                            <Chip.Label>
                                                {keyItem.kind === "private"
                                                    ? keyItem.isLocked
                                                        ? "Locked"
                                                        : "Unlocked"
                                                    : "Public"}
                                            </Chip.Label>
                                        </Chip>
                                    </View>

                                    <View className="gap-1 rounded-xl bg-surface-secondary px-3 py-2">
                                        <Text className="text-xs text-muted">Fingerprint</Text>
                                        <Text className="font-mono text-xs text-foreground">
                                            {keyItem.fingerprint}
                                        </Text>
                                    </View>

                                    <View className="flex-row items-center justify-between gap-2">
                                        <Text className="text-xs text-muted">
                                            {keyItem.algorithm} · {keyItem.expiresLabel}
                                        </Text>
                                        <Ionicons
                                            name={
                                                keyItem.kind === "private"
                                                    ? keyItem.isLocked
                                                        ? "lock-closed-outline"
                                                        : "lock-open-outline"
                                                    : "person-outline"
                                            }
                                            size={15}
                                            color={muted}
                                        />
                                    </View>

                                    <View className="flex-row gap-2">
                                        {keyItem.kind === "private" ? (
                                            <Button
                                                variant="secondary"
                                                size="sm"
                                                className="flex-1"
                                                onPress={handleNoop}
                                            >
                                                <Ionicons
                                                    name={
                                                        keyItem.isLocked
                                                            ? "lock-open-outline"
                                                            : "lock-closed-outline"
                                                    }
                                                    size={15}
                                                    color={foreground}
                                                />
                                                <Button.Label>
                                                    {keyItem.isLocked ? "Unlock" : "Lock"}
                                                </Button.Label>
                                            </Button>
                                        ) : null}
                                        <Button
                                            variant="danger-soft"
                                            size="sm"
                                            className="flex-1"
                                            onPress={handleNoop}
                                        >
                                            <Button.Label>Remove</Button.Label>
                                        </Button>
                                    </View>
                                </View>
                                {isLast ? null : <Separator />}
                            </Fragment>
                        );
                    })}
                </ListGroup>
            </SettingsSection>
        </ScrollView>
    );
}

export default SettingsOpenPgpKeysScreen;
