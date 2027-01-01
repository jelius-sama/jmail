/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Card, Label, ListGroup, Radio, RadioGroup, Separator } from "heroui-native";
import { useAtom } from "jotai";
import { Fragment } from "react";
import type { ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";

import { THEME_OPTIONS, themePreferenceAtom } from "@/src/state";
import type { ThemePreference } from "@/src/state";
import { SettingsSection } from "@/src/views";

interface SwatchItem {
    label: string;
    color: string;
}

const MOCHA_SWATCHES: ReadonlyArray<SwatchItem> = [
    { label: "Base", color: "#1e1e2e" },
    { label: "Mantle", color: "#181825" },
    { label: "Surface", color: "#313244" },
    { label: "Text", color: "#cdd6f4" },
    { label: "Mauve", color: "#cba6f7" },
];

const LATTE_SWATCHES: ReadonlyArray<SwatchItem> = [
    { label: "Base", color: "#eff1f5" },
    { label: "Mantle", color: "#e6e9ef" },
    { label: "Surface", color: "#ccd0da" },
    { label: "Text", color: "#4c4f69" },
    { label: "Mauve", color: "#8839ef" },
];

function isThemePreference(value: string): value is ThemePreference {
    return value === "dark" || value === "light" || value === "system";
}

function PaletteStrip({
    title,
    swatches,
}: {
    title: string;
    swatches: ReadonlyArray<SwatchItem>;
}): ReactElement {
    return (
        <View className="gap-2">
            <Text className="text-xs font-medium text-muted">{title}</Text>
            <View className="flex-row gap-2">
                {swatches.map((swatch) => (
                    <View key={swatch.label} className="flex-1 items-center gap-1">
                        <View
                            className="h-8 w-full rounded-lg border border-border"
                            style={{ backgroundColor: swatch.color }}
                        />
                        <Text className="text-xs text-muted">{swatch.label}</Text>
                    </View>
                ))}
            </View>
        </View>
    );
}

export function SettingsThemeScreen(): ReactElement {
    const [preference, setPreference] = useAtom(themePreferenceAtom);

    function handleChange(nextValue: string): void {
        if (isThemePreference(nextValue)) {
            setPreference(nextValue);
        }
    }

    return (
        <ScrollView
            className="flex-1 bg-background"
            contentContainerClassName="gap-5 px-4 pt-4 pb-8"
        >
            <SettingsSection
                title="Appearance"
                description="Choose between Catppuccin Mocha, Latte, or follow your device setting."
            >
                <ListGroup variant="default">
                    <RadioGroup value={preference} onValueChange={handleChange}>
                        {THEME_OPTIONS.map((option, index) => {
                            const isLast = index === THEME_OPTIONS.length - 1;
                            return (
                                <Fragment key={option.value}>
                                    <RadioGroup.Item
                                        value={option.value}
                                        className="flex-row items-center justify-between gap-3 px-4 py-3.5"
                                    >
                                        <View className="flex-1 gap-0.5">
                                            <Label>{option.label}</Label>
                                            <Text className="text-xs text-muted">
                                                {option.description}
                                            </Text>
                                        </View>
                                        <Radio />
                                    </RadioGroup.Item>
                                    {isLast ? null : <Separator className="mx-4" />}
                                </Fragment>
                            );
                        })}
                    </RadioGroup>
                </ListGroup>
            </SettingsSection>

            <SettingsSection title="Color palettes" description={null}>
                <Card>
                    <Card.Body className="gap-4">
                        <PaletteStrip title="Catppuccin Mocha (Dark)" swatches={MOCHA_SWATCHES} />
                        <Separator />
                        <PaletteStrip title="Catppuccin Latte (Light)" swatches={LATTE_SWATCHES} />
                    </Card.Body>
                </Card>
            </SettingsSection>
        </ScrollView>
    );
}

export default SettingsThemeScreen;
