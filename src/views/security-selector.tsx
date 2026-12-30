/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Label, Tabs } from "heroui-native";
import type { ReactElement } from "react";
import { View } from "react-native";

export type MailSecurity = "ssl-tls" | "starttls" | "none";

interface SecurityOption {
    value: MailSecurity;
    label: string;
}

const SECURITY_OPTIONS: ReadonlyArray<SecurityOption> = [
    { value: "ssl-tls", label: "SSL/TLS" },
    { value: "starttls", label: "STARTTLS" },
    { value: "none", label: "None" },
];

export interface SecuritySelectorProps {
    label: string;
    value: MailSecurity;
    onChange: (value: MailSecurity) => void;
}

function isMailSecurity(value: string): value is MailSecurity {
    return value === "ssl-tls" || value === "starttls" || value === "none";
}

export function SecuritySelector({ label, value, onChange }: SecuritySelectorProps): ReactElement {
    return (
        <View className="gap-1.5">
            <Label>{label}</Label>
            <Tabs
                value={value}
                onValueChange={(nextValue) => {
                    if (isMailSecurity(nextValue)) {
                        onChange(nextValue);
                    }
                }}
            >
                <Tabs.List className="w-full">
                    <Tabs.Indicator />
                    {SECURITY_OPTIONS.map((option) => (
                        <Tabs.Trigger key={option.value} value={option.value} className="flex-1">
                            <Tabs.Label>{option.label}</Tabs.Label>
                        </Tabs.Trigger>
                    ))}
                </Tabs.List>
            </Tabs>
        </View>
    );
}
