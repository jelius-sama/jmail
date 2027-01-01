/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { atomWithStorage } from "jotai/utils";

import { createSQLiteJSONStorage } from "@/src/state/storage";

export type ThemePreference = "dark" | "light" | "system";

export type ThemeOption = {
    value: ThemePreference;
    label: string;
    description: string;
};

export const THEME_OPTIONS: Array<ThemeOption> = [
    {
        value: "dark",
        label: "Catppuccin Mocha",
        description: "Dark theme (default)",
    },
    {
        value: "light",
        label: "Catppuccin Latte",
        description: "Light theme",
    },
    {
        value: "system",
        label: "System",
        description: "Follow device appearance",
    },
];

function isThemePreference(value: unknown): value is ThemePreference {
    return value === "dark" || value === "light" || value === "system";
}

export const themePreferenceAtom = atomWithStorage<ThemePreference>(
    "theme-preference",
    "dark",
    createSQLiteJSONStorage<ThemePreference>(isThemePreference),
    { getOnInit: true },
);
