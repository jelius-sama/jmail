/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { logInfo, logWarn } from "@/src/utils";

import type { StoredAccount } from "@/src/state/account";
import { listMessagesNeedingBodyPrefetch } from "@/src/state/mail-store";
import type { StoredMailFolder, StoredMailMessage } from "@/src/state/mail-store";
import { loadMessageBody } from "@/src/state/message-actions";

export const PREFETCH_BATCH_LIMIT = 15;
export const PREFETCH_BACKGROUND_BATCH_LIMIT = 8;
export const PREFETCH_MAX_SIZE_BYTES = 256 * 1024;

export interface PrefetchOptions {
    limitPerAccount: number;
    maxSizeBytes: number;
    isCancelled: () => boolean;
}

let inFlightPrefetch: Promise<void> | null = null;

export function prefetchRecentMessageBodies(
    accounts: ReadonlyArray<StoredAccount>,
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void,
    options: PrefetchOptions,
): Promise<void> {
    if (accounts.length === 0 || options.isCancelled()) {
        return Promise.resolve();
    }

    if (inFlightPrefetch !== null) {
        return inFlightPrefetch;
    }

    const runPromise = (async function runPrefetch(): Promise<void> {
        for (const account of accounts) {
            if (options.isCancelled()) {
                return;
            }

            const candidates = listMessagesNeedingBodyPrefetch(
                account.id,
                options.limitPerAccount,
                options.maxSizeBytes,
            );

            if (candidates.length === 0) {
                continue;
            }

            let prefetchedCount = 0;

            for (const message of candidates) {
                if (options.isCancelled()) {
                    return;
                }

                try {
                    await loadMessageBody(account, message, false, onCacheUpdated);
                    prefetchedCount += 1;
                } catch (error: unknown) {
                    const details = error instanceof Error ? error.message : String(error);
                    logWarn(
                        "prefetch",
                        `Stopped body prefetch for ${account.email} on UID ${String(message.uid)}`,
                        details,
                    );
                    break;
                }
            }

            if (prefetchedCount > 0) {
                logInfo(
                    "prefetch",
                    `Prefetched ${String(prefetchedCount)} message bodies for ${account.email}`,
                    null,
                );
            }
        }
    })();

    inFlightPrefetch = runPromise.finally(function clearPrefetch(): void {
        inFlightPrefetch = null;
    });

    return inFlightPrefetch;
}
