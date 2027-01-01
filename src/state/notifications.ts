/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import {
    AndroidImportance,
    clearLastNotificationResponse,
    getPermissionsAsync,
    requestPermissionsAsync,
    scheduleNotificationAsync,
    setNotificationChannelAsync,
    setNotificationHandler,
} from "expo-notifications";
import type { NotificationResponse } from "expo-notifications";
import { Platform } from "react-native";

import type { StoredMailMessage } from "@/src/state/mail-store";
import { sqliteStorage } from "@/src/state/storage";
import { logError, logInfo, logWarn } from "@/src/utils";

export const NEW_MAIL_CHANNEL_ID = "jmail-new-mail";
const NOTIFIED_IDS_STORAGE_KEY = "notified-message-ids";
const MAX_TRACKED_NOTIFIED_IDS = 500;
const MAX_INDIVIDUAL_NOTIFICATIONS = 3;

export interface NotificationMessageTarget {
    messageId: string;
    subject: string;
}

let handlerConfigured = false;
let permissionsConfigured = false;

export function configureNotificationHandler(): void {
    if (handlerConfigured) {
        return;
    }

    handlerConfigured = true;
    setNotificationHandler({
        handleNotification() {
            return Promise.resolve({
                shouldPlaySound: true,
                shouldSetBadge: true,
                shouldShowBanner: true,
                shouldShowList: true,
            });
        },
    });
}

export async function configureNotificationsAsync(): Promise<void> {
    configureNotificationHandler();

    if (permissionsConfigured) {
        return;
    }

    permissionsConfigured = true;

    try {
        if (Platform.OS === "android") {
            await setNotificationChannelAsync(NEW_MAIL_CHANNEL_ID, {
                name: "New mail",
                description: "Alerts when new messages arrive in your inbox",
                importance: AndroidImportance.HIGH,
                vibrationPattern: [0, 200, 100, 200],
                lightColor: "#cba6f7",
            });
        }

        const existing = await getPermissionsAsync();

        if (!existing.granted && existing.canAskAgain) {
            await requestPermissionsAsync();
        }
    } catch (error: unknown) {
        permissionsConfigured = false;
        const details = error instanceof Error ? error.message : String(error);
        logWarn("notifications", "Failed configuring local notifications", details);
    }
}

function loadNotifiedIds(): Array<string> {
    const raw = sqliteStorage.getItemSync(NOTIFIED_IDS_STORAGE_KEY);

    if (raw === null) {
        return [];
    }

    try {
        const parsed: unknown = JSON.parse(raw);

        if (!Array.isArray(parsed)) {
            return [];
        }

        const out: Array<string> = [];

        for (const item of parsed) {
            if (typeof item === "string") {
                out.push(item);
            }
        }

        return out;
    } catch {
        return [];
    }
}

function saveNotifiedIds(ids: ReadonlyArray<string>): void {
    const trimmed =
        ids.length > MAX_TRACKED_NOTIFIED_IDS
            ? ids.slice(ids.length - MAX_TRACKED_NOTIFIED_IDS)
            : ids;
    sqliteStorage.setItemSync(NOTIFIED_IDS_STORAGE_KEY, JSON.stringify(trimmed));
}

export function clearNotifiedMessageIds(): void {
    sqliteStorage.removeItemSync(NOTIFIED_IDS_STORAGE_KEY);
}

export async function notifyNewMessagesAsync(
    messages: ReadonlyArray<StoredMailMessage>,
    accountLabels: ReadonlyMap<string, string>,
): Promise<void> {
    if (messages.length === 0) {
        return;
    }

    configureNotificationHandler();

    try {
        const permissions = await getPermissionsAsync();

        if (!permissions.granted) {
            return;
        }

        const tracked = loadNotifiedIds();
        const trackedSet = new Set<string>(tracked);
        const fresh: Array<StoredMailMessage> = [];

        for (const msg of messages) {
            if (msg.isSeen) {
                continue;
            }

            const isInbox =
                msg.folderSpecialUse === "inbox" || msg.folderPath.toUpperCase() === "INBOX";

            if (!isInbox || trackedSet.has(msg.id)) {
                continue;
            }

            fresh.push(msg);
            trackedSet.add(msg.id);
            tracked.push(msg.id);
        }

        if (fresh.length === 0) {
            return;
        }

        saveNotifiedIds(tracked);

        const individualLimit =
            fresh.length > MAX_INDIVIDUAL_NOTIFICATIONS
                ? MAX_INDIVIDUAL_NOTIFICATIONS - 1
                : fresh.length;

        for (let i = 0; i < individualLimit; i += 1) {
            const msg = fresh[i];
            const sender =
                msg.fromName !== null && msg.fromName.trim().length > 0
                    ? msg.fromName.trim()
                    : msg.fromAddress;
            const accountLabel = accountLabels.get(msg.accountId);
            const bodyParts: Array<string> = [msg.subject];

            if (msg.snippet.trim().length > 0) {
                bodyParts.push(msg.snippet.trim());
            }

            await scheduleNotificationAsync({
                content: {
                    title: sender,
                    subtitle: accountLabel !== undefined ? accountLabel : undefined,
                    body: bodyParts.join(" — "),
                    sound: true,
                    data: {
                        messageId: msg.id,
                        subject: msg.subject,
                        accountId: msg.accountId,
                    },
                },
                trigger: Platform.OS === "android" ? { channelId: NEW_MAIL_CHANNEL_ID } : null,
            });
        }

        if (fresh.length > individualLimit) {
            const remaining = fresh.length - individualLimit;
            const latest = fresh[fresh.length - 1];
            await scheduleNotificationAsync({
                content: {
                    title: `${String(remaining)} more new messages`,
                    body: latest.subject,
                    sound: true,
                    data: {
                        messageId: latest.id,
                        subject: latest.subject,
                        accountId: latest.accountId,
                    },
                },
                trigger: Platform.OS === "android" ? { channelId: NEW_MAIL_CHANNEL_ID } : null,
            });
        }

        logInfo(
            "notifications",
            `Dispatched local notification(s) for ${String(fresh.length)} new message(s)`,
            null,
        );
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        logError("notifications", "Failed scheduling local notification", details);
    }
}

export function parseNotificationTarget(
    response: NotificationResponse,
): NotificationMessageTarget | null {
    const rawData: unknown = response.notification.request.content.data;

    if (typeof rawData !== "object" || rawData === null) {
        return null;
    }

    const record = rawData as Record<string, unknown>;
    const messageId = record["messageId"];
    const subject = record["subject"];

    if (typeof messageId !== "string" || messageId.length === 0) {
        return null;
    }

    return {
        messageId,
        subject: typeof subject === "string" ? subject : "",
    };
}

export function clearHandledNotificationResponse(): void {
    try {
        clearLastNotificationResponse();
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        logWarn("notifications", "Failed clearing last notification response", details);
    }
}
