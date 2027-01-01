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
    Switch,
    TextField,
    useThemeColor,
} from "heroui-native";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";

import { SettingsSection } from "@/src/views";

function handleNoop(): void {
    return;
}

export function SettingsWkdScreen(): ReactElement {
    const [accentForeground, foreground] = useThemeColor(["accent-foreground", "foreground"]);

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
                            <Switch isSelected onSelectedChange={handleNoop}>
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
                            <Switch isSelected onSelectedChange={handleNoop}>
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
                            <Switch isSelected onSelectedChange={handleNoop}>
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
                        <TextField>
                            <Label>Email address</Label>
                            <Input
                                variant="secondary"
                                value="ananya@work.example"
                                placeholder="recipient@example.com"
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="email-address"
                                onChangeText={handleNoop}
                            />
                            <Description>
                                Uses direct and advanced methods enabled above.
                            </Description>
                        </TextField>
                        <Button variant="primary" className="w-full" onPress={handleNoop}>
                            <Ionicons name="search-outline" size={18} color={accentForeground} />
                            <Button.Label>Look up key</Button.Label>
                        </Button>
                    </Card.Body>
                </Card>
            </SettingsSection>

            <SettingsSection title="Discovered key" description={null}>
                <Card>
                    <Card.Header className="gap-2">
                        <View className="flex-row items-start justify-between gap-3">
                            <View className="flex-1 gap-0.5">
                                <Card.Title>ananya@work.example</Card.Title>
                                <Card.Description>
                                    https://openpgpkey.work.example/.well-known/openpgpkey/work.example/hu/...
                                </Card.Description>
                            </View>
                            <Chip size="sm" variant="soft" color="accent">
                                <Chip.Label>Advanced</Chip.Label>
                            </Chip>
                        </View>
                    </Card.Header>
                    <Card.Body className="gap-2 pt-3">
                        <View className="gap-1 rounded-xl bg-surface-secondary px-3 py-2">
                            <Text className="text-xs text-muted">Fingerprint</Text>
                            <Text className="font-mono text-xs text-foreground">
                                2A84 F710 3C65 D9E2 7B04 61A8 9F32 E407 C118 0D55
                            </Text>
                        </View>
                        <Text className="text-xs text-muted">
                            Ed25519 · Valid · Not yet imported
                        </Text>
                    </Card.Body>
                    <Card.Footer className="pt-3">
                        <Button variant="secondary" className="w-full" onPress={handleNoop}>
                            <Ionicons name="download-outline" size={18} color={foreground} />
                            <Button.Label>Import recipient key</Button.Label>
                        </Button>
                    </Card.Footer>
                </Card>
            </SettingsSection>
        </ScrollView>
    );
}

export default SettingsWkdScreen;
