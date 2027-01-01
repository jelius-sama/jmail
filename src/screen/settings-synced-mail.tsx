/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Button, Card, ListGroup, Switch } from "heroui-native";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";

import { SettingsSection } from "@/src/views";

interface CacheStatItem {
    label: string;
    value: string;
}

const SAMPLE_CACHE_STATS: ReadonlyArray<CacheStatItem> = [
    { label: "Cached messages", value: "1,248" },
    { label: "Folders", value: "24" },
    { label: "Storage used", value: "18.4 MB" },
];

function handleNoop(): void {
    return;
}

export function SettingsSyncedMailScreen(): ReactElement {
    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <SettingsSection
                title="Local cache"
                description="Overview of folders and message data stored in jmail.db."
            >
                <View className="flex-row gap-3">
                    {SAMPLE_CACHE_STATS.map((stat) => (
                        <Card key={stat.label} className="flex-1">
                            <Card.Body className="items-center gap-1 py-4">
                                <Text className="text-xl font-bold text-foreground">
                                    {stat.value}
                                </Text>
                                <Text className="text-center text-xs text-muted">{stat.label}</Text>
                            </Card.Body>
                        </Card>
                    ))}
                </View>
            </SettingsSection>

            <SettingsSection title="Sync options" description={null}>
                <ListGroup variant="default">
                    <ListGroup.Item>
                        <ListGroup.ItemContent>
                            <ListGroup.ItemTitle>Cache message headers</ListGroup.ItemTitle>
                            <ListGroup.ItemDescription>
                                Store headers locally for faster browsing and offline search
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

            <SettingsSection title="Maintenance" description={null}>
                <Card>
                    <Card.Header>
                        <Card.Title>Clear local cache</Card.Title>
                        <Card.Description>
                            Removes cached mail folders and messages from jmail.db and re-syncs from
                            your servers without logging out.
                        </Card.Description>
                    </Card.Header>
                    <Card.Footer className="pt-3">
                        <Button variant="danger-soft" className="w-full" onPress={handleNoop}>
                            Clear cache &amp; re-sync
                        </Button>
                    </Card.Footer>
                </Card>
            </SettingsSection>
        </ScrollView>
    );
}

export default SettingsSyncedMailScreen;
