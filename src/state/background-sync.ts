/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";

import { logError, logInfo, logWarn } from "@/src/utils";

import { listAccounts } from "@/src/state/account";
import {
    PREFETCH_BACKGROUND_BATCH_LIMIT,
    PREFETCH_MAX_SIZE_BYTES,
    prefetchRecentMessageBodies,
} from "@/src/state/mail-prefetch";
import { syncAllAccounts } from "@/src/state/mail-sync";

export const BACKGROUND_SYNC_TASK_NAME = "jmail-background-mail-sync";
const BACKGROUND_SYNC_MIN_INTERVAL_MINUTES = 15;

function noopStatus(): void {
    return;
}

function noopCache(): void {
    return;
}

// Background tasks must be registered at module scope so headless OS wakes can execute them.
TaskManager.defineTask(BACKGROUND_SYNC_TASK_NAME, async function runBackgroundSync() {
    const lifecycle = { expired: false };
    const expirationSub = BackgroundTask.addExpirationListener(() => {
        lifecycle.expired = true;
    });

    try {
        const accounts = listAccounts();

        if (accounts.length === 0) {
            return BackgroundTask.BackgroundTaskResult.Success;
        }

        await syncAllAccounts(accounts, "background", {
            onStatusChange: noopStatus,
            onCacheUpdated: noopCache,
        });

        if (!lifecycle.expired) {
            await prefetchRecentMessageBodies(accounts, noopCache, {
                limitPerAccount: PREFETCH_BACKGROUND_BATCH_LIMIT,
                maxSizeBytes: PREFETCH_MAX_SIZE_BYTES,
                isCancelled(): boolean {
                    return lifecycle.expired;
                },
            });
        }

        logInfo(
            "background-sync",
            `Completed background mail sync for ${String(accounts.length)} account(s)`,
            null,
        );
        return BackgroundTask.BackgroundTaskResult.Success;
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        logError("background-sync", "Background mail sync failed", details);
        return BackgroundTask.BackgroundTaskResult.Failed;
    } finally {
        expirationSub.remove();
    }
});

export async function registerBackgroundSyncAsync(): Promise<void> {
    try {
        const status = await BackgroundTask.getStatusAsync();

        if (status !== BackgroundTask.BackgroundTaskStatus.Available) {
            logWarn(
                "background-sync",
                "Background tasks are unavailable on this device/runtime",
                null,
            );
            return;
        }

        const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK_NAME);

        if (isRegistered) {
            return;
        }

        await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK_NAME, {
            minimumInterval: BACKGROUND_SYNC_MIN_INTERVAL_MINUTES,
        });
        logInfo("background-sync", "Registered background mail sync task", null);
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        logWarn("background-sync", "Could not register background mail sync task", details);
    }
}

export async function unregisterBackgroundSyncAsync(): Promise<void> {
    try {
        const isRegistered = await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK_NAME);

        if (!isRegistered) {
            return;
        }

        await BackgroundTask.unregisterTaskAsync(BACKGROUND_SYNC_TASK_NAME);
        logInfo("background-sync", "Unregistered background mail sync task", null);
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        logWarn("background-sync", "Could not unregister background mail sync task", details);
    }
}
