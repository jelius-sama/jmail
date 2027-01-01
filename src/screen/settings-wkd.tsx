/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import {
    Button,
    Card,
    Chip,
    Description,
    Input,
    Label,
    ListGroup,
    Separator,
    Spinner,
    Switch,
    TextField,
    useThemeColor,
    useToast,
} from "heroui-native";
import { useAtom, useSetAtom } from "jotai";
import { useState } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";

import {
    encodeBytesToBase64,
    formatFingerprint,
    inspectPublicKeyBytes,
    lookupWkdKey,
} from "@/src/mail";
import type { WkdLookupMethod } from "@/src/mail";
import {
    importPgpKey,
    listPgpKeys,
    mailSettingsAtom,
    pgpKeysAtom,
    saveCachedWkdKey,
} from "@/src/state";
import { logError } from "@/src/utils";
import { SettingsSection } from "@/src/views";

interface DiscoveredWkdKey {
    email: string;
    method: WkdLookupMethod;
    url: string;
    keyBytes: Uint8Array;
    fingerprint: string;
    userIds: Array<string>;
}

export function SettingsWkdScreen(): ReactElement {
    const { toast } = useToast();
    const [mailSettings, setMailSettings] = useAtom(mailSettingsAtom);
    const setPgpKeys = useSetAtom(pgpKeysAtom);
    const [emailInput, setEmailInput] = useState<string>("");
    const [isLookingUp, setIsLookingUp] = useState<boolean>(false);
    const [isImporting, setIsImporting] = useState<boolean>(false);
    const [discoveredKey, setDiscoveredKey] = useState<DiscoveredWkdKey | null>(null);
    const [lookupError, setLookupError] = useState<string | null>(null);

    const [accentForeground, foreground] = useThemeColor(["accent-foreground", "foreground"]);

    function updateWkd(patch: Partial<typeof mailSettings.wkd>): void {
        setMailSettings({
            ...mailSettings,
            wkd: {
                ...mailSettings.wkd,
                ...patch,
            },
        });
    }

    async function handleLookupPress(): Promise<void> {
        const trimmed = emailInput.trim().toLowerCase();

        if (trimmed.length === 0 || !trimmed.includes("@")) {
            setLookupError("Enter a valid recipient email address.");
            return;
        }

        if (!mailSettings.wkd.advancedEnabled && !mailSettings.wkd.directEnabled) {
            setLookupError("Enable at least one lookup method above.");
            return;
        }

        setIsLookingUp(true);
        setLookupError(null);
        setDiscoveredKey(null);

        try {
            const result = await lookupWkdKey(trimmed, mailSettings.wkd);

            if (result === null) {
                setLookupError(`No WKD key found for ${trimmed}.`);
                return;
            }

            const summary = await inspectPublicKeyBytes(result.keyBytes);
            saveCachedWkdKey({
                email: trimmed,
                method: result.method,
                url: result.url,
                keyBase64: encodeBytesToBase64(result.keyBytes),
                fingerprint: summary.fingerprint,
                userIds: summary.userIds,
                fetchedAt: Date.now(),
            });

            setDiscoveredKey({
                email: trimmed,
                method: result.method,
                url: result.url,
                keyBytes: result.keyBytes,
                fingerprint: summary.fingerprint,
                userIds: summary.userIds,
            });
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("wkd", "WKD lookup failed", details);
            setLookupError(details);
        } finally {
            setIsLookingUp(false);
        }
    }

    async function handleImportDiscovered(): Promise<void> {
        if (discoveredKey === null) {
            return;
        }

        setIsImporting(true);

        try {
            const imported = await importPgpKey({
                armored: null,
                binary: discoveredKey.keyBytes,
                label:
                    discoveredKey.userIds.length > 0
                        ? discoveredKey.userIds[0]
                        : discoveredKey.email,
                source: "wkd",
                sourceUrl: discoveredKey.url,
            });
            setPgpKeys(listPgpKeys());

            toast.show({
                variant: "success",
                label: "Recipient key imported",
                description: `Saved ${imported.keyId} from WKD.`,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("wkd", "Failed importing discovered WKD key", details);
            toast.show({
                variant: "danger",
                label: "Could not import key",
                description: details,
                actionLabel: "Close",
                onActionPress: ({ hide }) => {
                    hide();
                },
            });
        } finally {
            setIsImporting(false);
        }
    }

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <SettingsSection
                title="Lookup methods"
                description="Choose which Web Key Directory endpoints to query for recipient keys."
            >
                <ListGroup variant="default">
                    <ListGroup.Item>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Advanced lookup</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Query openpgpkey.&lt;domain&gt;/.well-known/openpgpkey/
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix>
                            <Switch
                                isSelected={mailSettings.wkd.advancedEnabled}
                                onSelectedChange={(value) => {
                                    updateWkd({ advancedEnabled: value });
                                }}
                            >
                                <Switch.Thumb />
                            </Switch>
                        </ListGroup.ItemSuffix>
                    </ListGroup.Item>
                    <Separator className="mx-4" />
                    <ListGroup.Item>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Direct lookup</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Query &lt;domain&gt;/.well-known/openpgpkey/hu/
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix>
                            <Switch
                                isSelected={mailSettings.wkd.directEnabled}
                                onSelectedChange={(value) => {
                                    updateWkd({ directEnabled: value });
                                }}
                            >
                                <Switch.Thumb />
                            </Switch>
                        </ListGroup.ItemSuffix>
                    </ListGroup.Item>
                    <Separator className="mx-4" />
                    <ListGroup.Item>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Try advanced before direct</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Recommended order per the OpenPGP WKD specification
                            </ListGroup.ItemDescription>
                        </ListGroup.ItemContent>
                        <ListGroup.ItemSuffix>
                            <Switch
                                isSelected={mailSettings.wkd.preferAdvanced}
                                onSelectedChange={(value) => {
                                    updateWkd({ preferAdvanced: value });
                                }}
                            >
                                <Switch.Thumb />
                            </Switch>
                        </ListGroup.ItemSuffix>
                    </ListGroup.Item>
                </ListGroup>
            </SettingsSection>

            <SettingsSection
                title="Look up recipient key"
                description="Fetch and import a public key published via WKD."
            >
                <Card>
                    <Card.Body className="gap-4">
                        <TextField isInvalid={lookupError !== null}>
                            <Label>Email address</Label>
                            <Input
                                variant="secondary"
                                value={emailInput}
                                placeholder="recipient@example.com"
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="email-address"
                                onChangeText={(text) => {
                                    setEmailInput(text);
                                    setLookupError(null);
                                }}
                            />
                            <Description>
                                {lookupError !== null
                                    ? lookupError
                                    : "Uses direct and advanced methods enabled above."}
                            </Description>
                        </TextField>
                        <Button
                            variant="primary"
                            className="w-full"
                            isDisabled={isLookingUp}
                            onPress={() => {
                                void handleLookupPress();
                            }}
                        >
                            {isLookingUp ? (
                                <Spinner size="sm" color={accentForeground} />
                            ) : (
                                <Ionicons
                                    name="search-outline"
                                    size={18}
                                    color={accentForeground}
                                />
                            )}
                            <Button.Label>
                                {isLookingUp ? "Looking up..." : "Look up key"}
                            </Button.Label>
                        </Button>
                    </Card.Body>
                </Card>
            </SettingsSection>

            {discoveredKey !== null ? (
                <SettingsSection title="Discovered key" description={null}>
                    <Card>
                        <Card.Header className="gap-2">
                            <View className="flex-row items-start justify-between gap-3">
                                <View className="flex-1 gap-0.5">
                                    <Card.Title>{discoveredKey.email}</Card.Title>
                                    <Card.Description>{discoveredKey.url}</Card.Description>
                                </View>
                                <Chip size="sm" variant="soft" color="accent">
                                    <Chip.Label>
                                        {discoveredKey.method === "advanced"
                                            ? "Advanced"
                                            : "Direct"}
                                    </Chip.Label>
                                </Chip>
                            </View>
                        </Card.Header>
                        <Card.Body className="gap-2 pt-3">
                            <View className="gap-1 rounded-xl bg-surface-secondary px-3 py-2">
                                <Text className="text-xs text-muted">Fingerprint</Text>
                                <Text className="font-mono text-xs text-foreground">
                                    {formatFingerprint(discoveredKey.fingerprint)}
                                </Text>
                            </View>
                            {discoveredKey.userIds.length > 0 ? (
                                <Text className="text-xs text-muted">
                                    {discoveredKey.userIds.join(", ")}
                                </Text>
                            ) : null}
                        </Card.Body>
                        <Card.Footer className="pt-3">
                            <Button
                                variant="secondary"
                                className="w-full"
                                isDisabled={isImporting}
                                onPress={() => {
                                    void handleImportDiscovered();
                                }}
                            >
                                <Ionicons name="download-outline" size={18} color={foreground} />
                                <Button.Label>
                                    {isImporting ? "Importing..." : "Import recipient key"}
                                </Button.Label>
                            </Button>
                        </Card.Footer>
                    </Card>
                </SettingsSection>
            ) : null}
        </ScrollView>
    );
}

export default SettingsWkdScreen;
