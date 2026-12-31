/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { atomWithStorage } from "jotai/utils";

import { createSQLiteJSONStorage } from "./storage";

export type MimeFilterAction = "colorize" | "calendar" | "plain";

export interface AccountDefaults {
    copyTo: string;
    cacheHeaders: boolean;
    pgpKeyId: string | null;
    pgpAutoSign: boolean;
    pgpAttachKey: boolean;
    pgpOpportunisticEncrypt: boolean;
}

export interface MimeFilters {
    textPlain: MimeFilterAction;
    textCalendar: MimeFilterAction;
    messageDeliveryStatus: MimeFilterAction;
    messageRfc822: MimeFilterAction;
}

export interface MailSettings {
    defaults: AccountDefaults;
    mimeFilters: MimeFilters;
}

export const DEFAULT_ACCOUNT_SETTINGS: AccountDefaults = {
    copyTo: "Sent",
    cacheHeaders: true,
    pgpKeyId: null,
    pgpAutoSign: true,
    pgpAttachKey: true,
    pgpOpportunisticEncrypt: true,
};

export const DEFAULT_MIME_FILTERS: MimeFilters = {
    textPlain: "colorize",
    textCalendar: "calendar",
    messageDeliveryStatus: "colorize",
    messageRfc822: "colorize",
};

export const DEFAULT_MAIL_SETTINGS: MailSettings = {
    defaults: DEFAULT_ACCOUNT_SETTINGS,
    mimeFilters: DEFAULT_MIME_FILTERS,
};

function isMimeFilterAction(value: unknown): value is MimeFilterAction {
    return value === "colorize" || value === "calendar" || value === "plain";
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function isMailSettings(value: unknown): value is MailSettings {
    if (!isRecord(value)) {
        return false;
    }

    const defaults = value["defaults"];
    const mimeFilters = value["mimeFilters"];

    if (!isRecord(defaults) || !isRecord(mimeFilters)) {
        return false;
    }

    const pgpKeyId = defaults["pgpKeyId"];

    return (
        typeof defaults["copyTo"] === "string" &&
        typeof defaults["cacheHeaders"] === "boolean" &&
        (pgpKeyId === null || typeof pgpKeyId === "string") &&
        typeof defaults["pgpAutoSign"] === "boolean" &&
        typeof defaults["pgpAttachKey"] === "boolean" &&
        typeof defaults["pgpOpportunisticEncrypt"] === "boolean" &&
        isMimeFilterAction(mimeFilters["textPlain"]) &&
        isMimeFilterAction(mimeFilters["textCalendar"]) &&
        isMimeFilterAction(mimeFilters["messageDeliveryStatus"]) &&
        isMimeFilterAction(mimeFilters["messageRfc822"])
    );
}

export const mailSettingsAtom = atomWithStorage<MailSettings>(
    "mail-settings",
    DEFAULT_MAIL_SETTINGS,
    createSQLiteJSONStorage<MailSettings>(isMailSettings),
    { getOnInit: true },
);
