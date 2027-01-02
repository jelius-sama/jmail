/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import {
    addNotificationResponseListener,
    clearLastNotificationResponse,
    dismissNotifications,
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
const DELIVERED_NOTIFICATIONS_STORAGE_KEY = "delivered-notification-state";
const MAX_TRACKED_NOTIFIED_IDS = 500;
const MAX_INDIVIDUAL_NOTIFICATIONS = 3;

interface SummaryNotificationEntry {
    id: string;
    memberIds: Array<string>;
}

interface DeliveredNotificationsState {
    individualIds: Array<string>;
    summaries: Array<SummaryNotificationEntry>;
}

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
    sqliteStorage.removeItemSync(DELIVERED_NOTIFICATIONS_STORAGE_KEY);
}

function loadDeliveredState(): DeliveredNotificationsState {
    const raw = sqliteStorage.getItemSync(DELIVERED_NOTIFICATIONS_STORAGE_KEY);

    if (raw === null) {
        return { individualIds: [], summaries: [] };
    }

    try {
        const parsed: unknown = JSON.parse(raw);

        if (typeof parsed !== "object" || parsed === null) {
            return { individualIds: [], summaries: [] };
        }

        const record = parsed as Record<string, unknown>;
        const individualIds: Array<string> = [];
        const summaries: Array<SummaryNotificationEntry> = [];

        if (Array.isArray(record["individualIds"])) {
            for (const entry of record["individualIds"]) {
                if (typeof entry === "string") {
                    individualIds.push(entry);
                }
            }
        }

        if (Array.isArray(record["summaries"])) {
            for (const entry of record["summaries"]) {
                if (typeof entry !== "object" || entry === null) {
                    continue;
                }

                const summaryRecord = entry as Record<string, unknown>;
                const id = summaryRecord["id"];
                const rawMembers = summaryRecord["memberIds"];

                if (typeof id !== "string" || !Array.isArray(rawMembers)) {
                    continue;
                }

                const memberIds: Array<string> = [];

                for (const member of rawMembers) {
                    if (typeof member === "string") {
                        memberIds.push(member);
                    }
                }

                if (memberIds.length > 0) {
                    summaries.push({ id, memberIds });
                }
            }
        }

        return { individualIds, summaries };
    } catch {
        return { individualIds: [], summaries: [] };
    }
}

function saveDeliveredState(state: DeliveredNotificationsState): void {
    sqliteStorage.setItemSync(DELIVERED_NOTIFICATIONS_STORAGE_KEY, JSON.stringify(state));
}

export function dismissNotificationsForMessageIds(messageIds: ReadonlyArray<string>): void {
    if (messageIds.length === 0) {
        return;
    }

    const targetSet = new Set<string>(messageIds);
    const state = loadDeliveredState();
    const toDismiss: Array<string> = [];
    const nextIndividualIds: Array<string> = [];
    const nextSummaries: Array<SummaryNotificationEntry> = [];
    let stateChanged = false;

    for (const id of state.individualIds) {
        if (targetSet.has(id)) {
            toDismiss.push(id);
            stateChanged = true;
        } else {
            nextIndividualIds.push(id);
        }
    }

    for (const summary of state.summaries) {
        const remaining = summary.memberIds.filter((memberId) => !targetSet.has(memberId));

        if (remaining.length !== summary.memberIds.length) {
            stateChanged = true;
        }

        if (remaining.length === 0) {
            toDismiss.push(summary.id);
        } else {
            nextSummaries.push({ id: summary.id, memberIds: remaining });
        }
    }

    if (!stateChanged) {
        return;
    }

    saveDeliveredState({
        individualIds: nextIndividualIds,
        summaries: nextSummaries,
    });

    if (toDismiss.length === 0) {
        return;
    }

    try {
        dismissNotifications(toDismiss);
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        logWarn("notifications", "Failed dismissing delivered notifications", details);
    }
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
        const deliveredState = loadDeliveredState();
        const deliveredIndividualSet = new Set<string>(deliveredState.individualIds);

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

            if (!deliveredIndividualSet.has(msg.id)) {
                deliveredIndividualSet.add(msg.id);
                deliveredState.individualIds.push(msg.id);
            }
        }

        if (fresh.length > individualLimit) {
            const remaining = fresh.length - individualLimit;
            const latest = fresh[fresh.length - 1];
            const summaryId = `summary:${latest.id}`;
            const memberIds = fresh.slice(individualLimit).map((entry) => entry.id);
            await showLocalNotificationAsync({
                id: summaryId,
                channelId: NEW_MAIL_CHANNEL_ID,
                title: `${String(remaining)} more new messages`,
                subtitle: null,
                body: latest.subject,
                messageId: latest.id,
                subject: latest.subject,
                accountId: latest.accountId,
            });

            deliveredState.summaries = deliveredState.summaries.filter(
                (entry) => entry.id !== summaryId,
            );
            deliveredState.summaries.push({ id: summaryId, memberIds });
        }

        saveDeliveredState(deliveredState);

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
