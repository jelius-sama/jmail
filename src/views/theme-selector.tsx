/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Button, Card } from "heroui-native";
import { useAtom } from "jotai";
import type { ReactElement } from "react";
import { Text, View } from "react-native";

import { THEME_OPTIONS, themePreferenceAtom } from "@/src/state";

export function ThemeSelector(): ReactElement {
    const [preference, setPreference] = useAtom(themePreferenceAtom);

    return (
        <Card>
            <Card.Header>
                <Card.Title>Appearance</Card.Title>
                <Card.Description>
                    Choose between Catppuccin Mocha, Latte, or system appearance.
                </Card.Description>
            </Card.Header>
            <Card.Body className="gap-2 pt-3">
                {THEME_OPTIONS.map((option) => {
                    const isSelected = preference === option.value;

                    return (
                        <Button
                            key={option.value}
                            variant={isSelected ? "primary" : "tertiary"}
                            className="justify-between"
                            onPress={() => {
                                setPreference(option.value);
                            }}
                        >
                            <View className="flex-1">
                                <Text
                                    className={
                                        isSelected
                                            ? "font-medium text-accent-foreground"
                                            : "font-medium text-default-foreground"
                                    }
                                >
                                    {option.label}
                                </Text>
                                <Text
                                    className={
                                        isSelected
                                            ? "text-xs text-accent-foreground opacity-80"
                                            : "text-xs text-muted"
                                    }
                                >
                                    {option.description}
                                </Text>
                            </View>
                        </Button>
                    );
                })}
            </Card.Body>
        </Card>
    );
}
