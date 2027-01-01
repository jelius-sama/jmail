/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { atomWithStorage } from "jotai/utils";

import { sqliteStorage } from "@/src/state/storage";
import type { SQLiteSyncStorage } from "@/src/state/storage";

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

export interface WkdSettings {
    advancedEnabled: boolean;
    directEnabled: boolean;
    preferAdvanced: boolean;
}

export interface MailSettings {
    defaults: AccountDefaults;
    mimeFilters: MimeFilters;
    wkd: WkdSettings;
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

export const DEFAULT_WKD_SETTINGS: WkdSettings = {
    advancedEnabled: true,
    directEnabled: true,
    preferAdvanced: true,
};

export const DEFAULT_MAIL_SETTINGS: MailSettings = {
    defaults: DEFAULT_ACCOUNT_SETTINGS,
    mimeFilters: DEFAULT_MIME_FILTERS,
    wkd: DEFAULT_WKD_SETTINGS,
};

function isMimeFilterAction(value: unknown): value is MimeFilterAction {
    return value === "colorize" || value === "calendar" || value === "plain";
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

function parseMailSettings(raw: unknown): MailSettings {
    if (!isRecord(raw)) {
        return DEFAULT_MAIL_SETTINGS;
    }

    const defaultsRaw = raw["defaults"];
    const mimeRaw = raw["mimeFilters"];
    const wkdRaw = raw["wkd"];

    const defaults: AccountDefaults = isRecord(defaultsRaw)
        ? {
              copyTo:
                  typeof defaultsRaw["copyTo"] === "string"
                      ? defaultsRaw["copyTo"]
                      : DEFAULT_ACCOUNT_SETTINGS.copyTo,
              cacheHeaders:
                  typeof defaultsRaw["cacheHeaders"] === "boolean"
                      ? defaultsRaw["cacheHeaders"]
                      : DEFAULT_ACCOUNT_SETTINGS.cacheHeaders,
              pgpKeyId:
                  defaultsRaw["pgpKeyId"] === null || typeof defaultsRaw["pgpKeyId"] === "string"
                      ? defaultsRaw["pgpKeyId"]
                      : DEFAULT_ACCOUNT_SETTINGS.pgpKeyId,
              pgpAutoSign:
                  typeof defaultsRaw["pgpAutoSign"] === "boolean"
                      ? defaultsRaw["pgpAutoSign"]
                      : DEFAULT_ACCOUNT_SETTINGS.pgpAutoSign,
              pgpAttachKey:
                  typeof defaultsRaw["pgpAttachKey"] === "boolean"
                      ? defaultsRaw["pgpAttachKey"]
                      : DEFAULT_ACCOUNT_SETTINGS.pgpAttachKey,
              pgpOpportunisticEncrypt:
                  typeof defaultsRaw["pgpOpportunisticEncrypt"] === "boolean"
                      ? defaultsRaw["pgpOpportunisticEncrypt"]
                      : DEFAULT_ACCOUNT_SETTINGS.pgpOpportunisticEncrypt,
          }
        : DEFAULT_ACCOUNT_SETTINGS;

    const mimeFilters: MimeFilters = isRecord(mimeRaw)
        ? {
              textPlain: isMimeFilterAction(mimeRaw["textPlain"])
                  ? mimeRaw["textPlain"]
                  : DEFAULT_MIME_FILTERS.textPlain,
              textCalendar: isMimeFilterAction(mimeRaw["textCalendar"])
                  ? mimeRaw["textCalendar"]
                  : DEFAULT_MIME_FILTERS.textCalendar,
              messageDeliveryStatus: isMimeFilterAction(mimeRaw["messageDeliveryStatus"])
                  ? mimeRaw["messageDeliveryStatus"]
                  : DEFAULT_MIME_FILTERS.messageDeliveryStatus,
              messageRfc822: isMimeFilterAction(mimeRaw["messageRfc822"])
                  ? mimeRaw["messageRfc822"]
                  : DEFAULT_MIME_FILTERS.messageRfc822,
          }
        : DEFAULT_MIME_FILTERS;

    const wkd: WkdSettings = isRecord(wkdRaw)
        ? {
              advancedEnabled:
                  typeof wkdRaw["advancedEnabled"] === "boolean"
                      ? wkdRaw["advancedEnabled"]
                      : DEFAULT_WKD_SETTINGS.advancedEnabled,
              directEnabled:
                  typeof wkdRaw["directEnabled"] === "boolean"
                      ? wkdRaw["directEnabled"]
                      : DEFAULT_WKD_SETTINGS.directEnabled,
              preferAdvanced:
                  typeof wkdRaw["preferAdvanced"] === "boolean"
                      ? wkdRaw["preferAdvanced"]
                      : DEFAULT_WKD_SETTINGS.preferAdvanced,
          }
        : DEFAULT_WKD_SETTINGS;

    return { defaults, mimeFilters, wkd };
}

export const MAIL_SETTINGS_STORAGE_KEY = "mail-settings";

const mailSettingsStorage: SQLiteSyncStorage<MailSettings> = {
    getItem(key: string, initialValue: MailSettings): MailSettings {
        const rawText = sqliteStorage.getItemSync(key);

        if (rawText === null) {
            return initialValue;
        }

        try {
            const parsed: unknown = JSON.parse(rawText);
            return parseMailSettings(parsed);
        } catch {
            return initialValue;
        }
    },
    setItem(key: string, newValue: MailSettings): void {
        sqliteStorage.setItemSync(key, JSON.stringify(newValue));
    },
    removeItem(key: string): void {
        sqliteStorage.removeItemSync(key);
    },
};

export function readStoredMailSettings(): MailSettings {
    return mailSettingsStorage.getItem(MAIL_SETTINGS_STORAGE_KEY, DEFAULT_MAIL_SETTINGS);
}

export const mailSettingsAtom = atomWithStorage<MailSettings>(
    MAIL_SETTINGS_STORAGE_KEY,
    DEFAULT_MAIL_SETTINGS,
    mailSettingsStorage,
    { getOnInit: true },
);
