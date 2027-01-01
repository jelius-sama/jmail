/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import {
    addNotificationResponseListener,
    clearLastNotificationResponse,
    ensureChannel,
    getLastNotificationResponse,
    getPermissionsAsync,
    requestPermissionsAsync,
    showLocalNotificationAsync,
} from "@/modules/jmail-notifications";
import type { LocalNotificationResponse } from "@/modules/jmail-notifications";
import type { StoredMailMessage } from "@/src/state/mail-store";
import { sqliteStorage } from "@/src/state/storage";
import { logError, logInfo, logWarn } from "@/src/utils";

export const NEW_MAIL_CHANNEL_ID = "jmail-new-mail";
const NEW_MAIL_ACCENT_COLOR = "#cba6f7";
const NOTIFIED_IDS_STORAGE_KEY = "notified-message-ids";
const MAX_TRACKED_NOTIFIED_IDS = 500;
const MAX_INDIVIDUAL_NOTIFICATIONS = 3;

export interface NotificationMessageTarget {
    messageId: string;
    subject: string;
}

let channelConfigured = false;
let permissionsConfigured = false;

export function configureNotificationHandler(): void {
    if (channelConfigured) {
        return;
    }

    channelConfigured = true;

    try {
        ensureChannel({
            channelId: NEW_MAIL_CHANNEL_ID,
            name: "New mail",
            description: "Alerts when new messages arrive in your inbox",
            lightColorHex: NEW_MAIL_ACCENT_COLOR,
        });
    } catch (error: unknown) {
        channelConfigured = false;
        const details = error instanceof Error ? error.message : String(error);
        logWarn("notifications", "Failed configuring local notification channel", details);
    }
}

export async function configureNotificationsAsync(): Promise<void> {
    configureNotificationHandler();

    if (permissionsConfigured) {
        return;
    }

    permissionsConfigured = true;

    try {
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

            await showLocalNotificationAsync({
                id: msg.id,
                channelId: NEW_MAIL_CHANNEL_ID,
                title: sender,
                subtitle: accountLabel !== undefined ? accountLabel : null,
                body: bodyParts.join(" — "),
                messageId: msg.id,
                subject: msg.subject,
                accountId: msg.accountId,
            });
        }

        if (fresh.length > individualLimit) {
            const remaining = fresh.length - individualLimit;
            const latest = fresh[fresh.length - 1];
            await showLocalNotificationAsync({
                id: `summary:${latest.id}`,
                channelId: NEW_MAIL_CHANNEL_ID,
                title: `${String(remaining)} more new messages`,
                subtitle: null,
                body: latest.subject,
                messageId: latest.id,
                subject: latest.subject,
                accountId: latest.accountId,
            });
        }

        logInfo(
            "notifications",
            `Dispatched local notification(s) for ${String(fresh.length)} new message(s)`,
            null,
        );
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        logError("notifications", "Failed dispatching local notification", details);
    }
}

export function parseNotificationTarget(
    response: LocalNotificationResponse,
): NotificationMessageTarget | null {
    if (response.messageId.length === 0) {
        return null;
    }

    return {
        messageId: response.messageId,
        subject: response.subject,
    };
}

export function getInitialNotificationTarget(): NotificationMessageTarget | null {
    const response = getLastNotificationResponse();

    if (response === null) {
        return null;
    }

    return parseNotificationTarget(response);
}

export function subscribeNotificationTargets(
    listener: (target: NotificationMessageTarget) => void,
): { remove: () => void } {
    return addNotificationResponseListener(function onResponse(response): void {
        const target = parseNotificationTarget(response);

        if (target !== null) {
            listener(target);
        }
    });
}

export function clearHandledNotificationResponse(): void {
    try {
        clearLastNotificationResponse();
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        logWarn("notifications", "Failed clearing last notification response", details);
    }
}
