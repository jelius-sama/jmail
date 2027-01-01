/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { ReactElement, ReactNode } from "react";
import { Text, View } from "react-native";

export interface SettingsSectionProps {
    title: string;
    description: string | null;
    children: ReactNode;
}

export function SettingsSection({
    title,
    description,
    children,
}: SettingsSectionProps): ReactElement {
    return (
        <View className="gap-2">
            <View className="gap-0.5 px-1">
                <Text className="text-xs font-semibold tracking-wide text-accent">{title}</Text>
                {description !== null ? (
                    <Text className="text-xs text-muted">{description}</Text>
                ) : null}
            </View>
            {children}
        </View>
    );
}

export default SettingsSection;
