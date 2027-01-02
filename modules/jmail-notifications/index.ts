/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { requireNativeModule } from "expo-modules-core";
import type { EventSubscription, NativeModule } from "expo-modules-core";

export interface LocalNotificationPermission {
    granted: boolean;
    canAskAgain: boolean;
}

export interface LocalNotificationChannelOptions {
    channelId: string;
    name: string;
    description: string;
    lightColorHex: string | null;
}

export interface LocalNotificationPayload {
    id: string;
    channelId: string;
    title: string;
    subtitle: string | null;
    body: string;
    messageId: string;
    subject: string;
    accountId: string;
}

export interface LocalNotificationResponse {
    messageId: string;
    subject: string;
}

type JmailNotificationsEvents = {
    onNotificationResponse: (response: LocalNotificationResponse) => void;
};

declare class JmailNotificationsNativeModule extends NativeModule<JmailNotificationsEvents> {
    ensureChannel(options: LocalNotificationChannelOptions): void;
    getPermissionsAsync(): Promise<LocalNotificationPermission>;
    requestPermissionsAsync(): Promise<LocalNotificationPermission>;
    showLocalNotificationAsync(payload: LocalNotificationPayload): Promise<void>;
    getLastNotificationResponse(): LocalNotificationResponse | null;
    clearLastNotificationResponse(): void;
    dismissNotifications(ids: ReadonlyArray<string>): void;
}

const nativeModule = requireNativeModule<JmailNotificationsNativeModule>("JmailNotifications");

export function ensureChannel(options: LocalNotificationChannelOptions): void {
    nativeModule.ensureChannel(options);
}

export function getPermissionsAsync(): Promise<LocalNotificationPermission> {
    return nativeModule.getPermissionsAsync();
}

export function requestPermissionsAsync(): Promise<LocalNotificationPermission> {
    return nativeModule.requestPermissionsAsync();
}

export function showLocalNotificationAsync(payload: LocalNotificationPayload): Promise<void> {
    return nativeModule.showLocalNotificationAsync(payload);
}

export function getLastNotificationResponse(): LocalNotificationResponse | null {
    return nativeModule.getLastNotificationResponse();
}

export function clearLastNotificationResponse(): void {
    nativeModule.clearLastNotificationResponse();
}

export function dismissNotifications(ids: ReadonlyArray<string>): void {
    if (ids.length === 0) {
        return;
    }

    nativeModule.dismissNotifications(ids);
}

export function addNotificationResponseListener(
    listener: (response: LocalNotificationResponse) => void,
): EventSubscription {
    return nativeModule.addListener("onNotificationResponse", listener);
}
