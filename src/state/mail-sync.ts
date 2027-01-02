/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { atom } from "jotai";

import {
    buildImapSearchCriteria,
    createTcpImapTransport,
    hasActiveSearchTerms,
    matchesMailSearch,
    parseMailSearchQuery,
} from "@/src/mail";
import { logError, logInfo } from "@/src/utils";

import { getAccountCredentials } from "@/src/state/account";
import type { StoredAccount } from "@/src/state/account";
import {
    applyAccountSyncResults,
    applyFolderSyncResult,
    applyOlderMessagesResult,
    getCachedUidsSet,
    getFolderCacheStats,
    getFolderSyncStates,
    listMailFolders,
    listMailMessages,
    makeMessageId,
    markFolderOldestReached,
    upsertFetchedMessages,
} from "@/src/state/mail-store";
import type { StoredMailFolder, StoredMailMessage } from "@/src/state/mail-store";
import {
    dismissNotificationsForMessageIds,
    notifyNewMessagesAsync,
} from "@/src/state/notifications";

export type FolderFilter =
    | {
          kind: "special";
          special: "inbox" | "starred" | "drafts" | "sent" | "archive" | "spam" | "trash";
      }
    | { kind: "mailbox"; accountId: string; path: string; label: string };

export type MailSyncSource = "idle" | "background" | "manual";

export interface MailSyncStatus {
    source: MailSyncSource;
    lastSyncedAt: number | null;
    errorMessage: string | null;
}

export const INBOX_FOLDER_FILTER: FolderFilter = { kind: "special", special: "inbox" };

// Distinct Catppuccin-harmonized indicator colors for account badges.
export const ACCOUNT_BADGE_COLORS: ReadonlyArray<string> = [
    "#89b4fa", // blue
    "#fab387", // peach
    "#a6e3a1", // green
    "#74c7ec", // sapphire
    "#f5c2e7", // pink
    "#94e2d5", // teal
];

export const MAIL_PAGE_SIZE = 50;
const SERVER_SEARCH_LIMIT = 100;
const AUTO_SYNC_MIN_INTERVAL_MS = 60 * 1000;

export const mailFoldersAtom = atom<Array<StoredMailFolder>>(listMailFolders());
export const mailMessagesAtom = atom<Array<StoredMailMessage>>(listMailMessages());
export const selectedAccountIdAtom = atom<string | null>(null);
export const mailSyncStatusAtom = atom<MailSyncStatus>({
    source: "idle",
    lastSyncedAt: null,
    errorMessage: null,
});

export function getAccountBadgeColor(index: number): string {
    return ACCOUNT_BADGE_COLORS[index % ACCOUNT_BADGE_COLORS.length];
}

export function getAccountDisplayColor(account: StoredAccount, index: number): string {
    if (account.badgeColor !== null && account.badgeColor.trim().length > 0) {
        return account.badgeColor;
    }

    return getAccountBadgeColor(index);
}

function compareByDateReceivedDesc(a: StoredMailMessage, b: StoredMailMessage): number {
    if (b.dateMs !== a.dateMs) {
        return b.dateMs - a.dateMs;
    }

    return b.uid - a.uid;
}

export function filterMessages(
    messages: ReadonlyArray<StoredMailMessage>,
    accountId: string | null,
    filter: FolderFilter,
    query: string,
    serverMatchedIds: ReadonlySet<string> | null,
): Array<StoredMailMessage> {
    const parsedQuery = parseMailSearchQuery(query);
    const hasQuery = hasActiveSearchTerms(parsedQuery);

    return messages
        .filter(function matchesFilter(msg): boolean {
            if (filter.kind === "mailbox") {
                if (msg.accountId !== filter.accountId || msg.folderPath !== filter.path) {
                    return false;
                }
            } else {
                if (accountId !== null && msg.accountId !== accountId) {
                    return false;
                }

                if (filter.special === "starred") {
                    if (!msg.isFlagged) {
                        return false;
                    }
                } else if (filter.special === "inbox") {
                    if (
                        msg.folderSpecialUse !== "inbox" &&
                        msg.folderPath.toUpperCase() !== "INBOX"
                    ) {
                        return false;
                    }
                } else if (msg.folderSpecialUse !== filter.special) {
                    return false;
                }
            }

            if (!hasQuery) {
                return true;
            }

            if (serverMatchedIds !== null && serverMatchedIds.has(msg.id)) {
                return true;
            }

            return matchesMailSearch(msg, parsedQuery);
        })
        .sort(compareByDateReceivedDesc);
}

export function resolveTargetFolders(
    folders: ReadonlyArray<StoredMailFolder>,
    accountId: string | null,
    filter: FolderFilter,
): Array<StoredMailFolder> {
    if (filter.kind === "mailbox") {
        return folders.filter(
            (folder) => folder.accountId === filter.accountId && folder.path === filter.path,
        );
    }

    if (filter.special === "starred") {
        return [];
    }

    return folders.filter(function matchesTarget(folder): boolean {
        if (!folder.isSelectable) {
            return false;
        }

        if (accountId !== null && folder.accountId !== accountId) {
            return false;
        }

        if (filter.special === "inbox") {
            return folder.specialUse === "inbox" || folder.path.toUpperCase() === "INBOX";
        }

        return folder.specialUse === filter.special;
    });
}

export function canLoadMoreForFilter(
    folders: ReadonlyArray<StoredMailFolder>,
    accountId: string | null,
    filter: FolderFilter,
): boolean {
    const targets = resolveTargetFolders(folders, accountId, filter);

    for (const folder of targets) {
        if (folder.oldestReached) {
            continue;
        }

        const stats = getFolderCacheStats(folder.accountId, folder.path);

        if (stats.count < folder.totalCount) {
            return true;
        }
    }

    return false;
}

let inFlightSync: Promise<void> | null = null;
let activeSyncSource: MailSyncSource = "idle";
let lastCompletedSyncAt: number | null = null;
const inFlightLoadMoreKeys = new Set<string>();

export interface SyncCallbacks {
    onStatusChange: (status: MailSyncStatus) => void;
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void;
}

export function shouldRunAutoSync(nowMs: number): boolean {
    if (inFlightSync !== null) {
        return false;
    }

    if (lastCompletedSyncAt === null) {
        return true;
    }

    return nowMs - lastCompletedSyncAt >= AUTO_SYNC_MIN_INTERVAL_MS;
}

export function syncAllAccounts(
    accounts: ReadonlyArray<StoredAccount>,
    source: "background" | "manual",
    callbacks: SyncCallbacks,
): Promise<void> {
    if (accounts.length === 0) {
        callbacks.onCacheUpdated([], []);
        callbacks.onStatusChange({
            source: "idle",
            lastSyncedAt: null,
            errorMessage: null,
        });
        return Promise.resolve();
    }

    if (inFlightSync !== null) {
        // If a user pulls to refresh during a background sync, move the single
        // active indicator to the pull-to-refresh spinner instead of showing both.
        if (source === "manual" && activeSyncSource !== "manual") {
            activeSyncSource = "manual";
            callbacks.onStatusChange({
                source: "manual",
                lastSyncedAt: lastCompletedSyncAt,
                errorMessage: null,
            });
        }

        return inFlightSync;
    }

    const transport = createTcpImapTransport();
    activeSyncSource = source;

    const runPromise = (async function runSync(): Promise<void> {
        callbacks.onStatusChange({
            source: activeSyncSource,
            lastSyncedAt: lastCompletedSyncAt,
            errorMessage: null,
        });

        const errors: Array<string> = [];
        const accountLabels = new Map<string, string>();

        for (const account of accounts) {
            accountLabels.set(account.id, account.label);
        }

        for (const account of accounts) {
            try {
                const credentials = await getAccountCredentials(account);

                if (credentials === null) {
                    throw new Error(`Missing stored credentials for ${account.email}.`);
                }

                const existingMessages = listMailMessages();
                const existingAccountIds = new Set<string>();
                let hadExistingInboxCache = false;

                for (const msg of existingMessages) {
                    if (msg.accountId !== account.id) {
                        continue;
                    }

                    existingAccountIds.add(msg.id);

                    if (
                        msg.folderSpecialUse === "inbox" ||
                        msg.folderPath.toUpperCase() === "INBOX"
                    ) {
                        hadExistingInboxCache = true;
                    }
                }

                const folderStates = getFolderSyncStates(account.id);
                const result = await transport.syncAccount(
                    {
                        host: account.imapHost,
                        port: account.imapPort,
                        security: account.imapSecurity,
                        username: account.imapUsername,
                        password: credentials.imapPassword,
                    },
                    folderStates,
                    {
                        initialLimit: MAIL_PAGE_SIZE,
                        syncHeaders: account.cacheHeaders,
                    },
                );

                applyAccountSyncResults(account.id, result.folders, Date.now());
                const updatedMessages = listMailMessages();
                callbacks.onCacheUpdated(listMailFolders(), updatedMessages);

                const readIds: Array<string> = [];

                for (const msg of updatedMessages) {
                    if (msg.accountId === account.id && msg.isSeen) {
                        readIds.push(msg.id);
                    }
                }

                if (readIds.length > 0) {
                    dismissNotificationsForMessageIds(readIds);
                }

                if (hadExistingInboxCache) {
                    const newlyArrived = updatedMessages.filter(
                        (msg) => msg.accountId === account.id && !existingAccountIds.has(msg.id),
                    );

                    if (newlyArrived.length > 0) {
                        void notifyNewMessagesAsync(newlyArrived, accountLabels);
                    }
                }

                logInfo(
                    "sync",
                    `Synced account ${account.email}`,
                    JSON.stringify({
                        accountId: account.id,
                        folderCount: result.folders.length,
                    }),
                );
            } catch (error: unknown) {
                const message = error instanceof Error ? error.message : String(error);
                errors.push(`${account.label}: ${message}`);
                logError(
                    "sync",
                    `Failed syncing account ${account.email}`,
                    JSON.stringify({ accountId: account.id, error: message }),
                );
            }
        }

        const finishedAt = Date.now();
        lastCompletedSyncAt = finishedAt;
        activeSyncSource = "idle";

        callbacks.onStatusChange({
            source: "idle",
            lastSyncedAt: finishedAt,
            errorMessage: errors.length > 0 ? errors[0] : null,
        });
    })();

    inFlightSync = runPromise.finally(function clearInFlight(): void {
        inFlightSync = null;
        activeSyncSource = "idle";
    });

    return inFlightSync;
}

export async function syncFoldersForFilter(
    accounts: ReadonlyArray<StoredAccount>,
    folders: ReadonlyArray<StoredMailFolder>,
    accountId: string | null,
    filter: FolderFilter,
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void,
): Promise<string | null> {
    const targets = resolveTargetFolders(folders, accountId, filter);

    if (targets.length === 0) {
        return null;
    }

    const accountById = new Map<string, StoredAccount>();

    for (const account of accounts) {
        accountById.set(account.id, account);
    }

    const transport = createTcpImapTransport();
    let firstError: string | null = null;
    let updatedAny = false;

    for (const folder of targets) {
        const account = accountById.get(folder.accountId);

        if (account === undefined) {
            continue;
        }

        try {
            const credentials = await getAccountCredentials(account);

            if (credentials === null) {
                throw new Error(`Missing stored credentials for ${account.email}.`);
            }

            const folderStates = getFolderSyncStates(account.id);
            const prevState = folderStates.find((state) => state.path === folder.path);
            const result = await transport.syncFolder(
                {
                    host: account.imapHost,
                    port: account.imapPort,
                    security: account.imapSecurity,
                    username: account.imapUsername,
                    password: credentials.imapPassword,
                },
                {
                    path: folder.path,
                    displayName: folder.displayName,
                    specialUse: folder.specialUse,
                    delimiter: folder.delimiter,
                    isSelectable: folder.isSelectable,
                },
                prevState !== undefined ? prevState : null,
                MAIL_PAGE_SIZE,
            );

            applyFolderSyncResult(account.id, result, Date.now());
            updatedAny = true;

            logInfo(
                "sync",
                `Synced folder ${folder.path} for ${account.email}`,
                JSON.stringify({
                    accountId: account.id,
                    fetchedCount: result.fetchedMessages.length,
                }),
            );
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);

            if (firstError === null) {
                firstError = `${account.label}: ${message}`;
            }

            logError(
                "sync",
                `Failed syncing folder ${folder.path} for ${account.email}`,
                JSON.stringify({ accountId: account.id, error: message }),
            );
        }
    }

    if (updatedAny) {
        onCacheUpdated(listMailFolders(), listMailMessages());
    }

    return firstError;
}

export async function loadMoreMessagesForFilter(
    accounts: ReadonlyArray<StoredAccount>,
    folders: ReadonlyArray<StoredMailFolder>,
    accountId: string | null,
    filter: FolderFilter,
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void,
): Promise<boolean> {
    const targets = resolveTargetFolders(folders, accountId, filter);
    const accountById = new Map<string, StoredAccount>();

    for (const account of accounts) {
        accountById.set(account.id, account);
    }

    const transport = createTcpImapTransport();
    let loadedAny = false;

    for (const folder of targets) {
        if (folder.oldestReached) {
            continue;
        }

        const stats = getFolderCacheStats(folder.accountId, folder.path);

        if (stats.count >= folder.totalCount) {
            markFolderOldestReached(folder.accountId, folder.path, true);
            loadedAny = true;
            continue;
        }

        const key = `${folder.accountId}:${folder.path}`;

        if (inFlightLoadMoreKeys.has(key)) {
            continue;
        }

        const account = accountById.get(folder.accountId);

        if (account === undefined) {
            continue;
        }

        inFlightLoadMoreKeys.add(key);

        try {
            const credentials = await getAccountCredentials(account);

            if (credentials === null) {
                throw new Error(`Missing stored credentials for ${account.email}.`);
            }

            const result = await transport.fetchOlderMessages(
                {
                    host: account.imapHost,
                    port: account.imapPort,
                    security: account.imapSecurity,
                    username: account.imapUsername,
                    password: credentials.imapPassword,
                },
                folder.path,
                stats.minUid,
                MAIL_PAGE_SIZE,
            );

            applyOlderMessagesResult(
                account.id,
                folder.path,
                result.uidValidity,
                result.uidNext,
                result.totalCount,
                result.fetchedMessages,
                result.hasMore,
                Date.now(),
            );
            loadedAny = true;

            logInfo(
                "sync",
                `Loaded older messages for ${folder.path}`,
                JSON.stringify({
                    accountId: account.id,
                    fetchedCount: result.fetchedMessages.length,
                    hasMore: result.hasMore,
                }),
            );
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            logError(
                "sync",
                `Failed loading older messages for ${folder.path}`,
                JSON.stringify({ accountId: account.id, error: message }),
            );
        } finally {
            inFlightLoadMoreKeys.delete(key);
        }
    }

    if (loadedAny) {
        onCacheUpdated(listMailFolders(), listMailMessages());
    }

    return loadedAny;
}

export async function searchServerForFilter(
    accounts: ReadonlyArray<StoredAccount>,
    folders: ReadonlyArray<StoredMailFolder>,
    accountId: string | null,
    filter: FolderFilter,
    rawQuery: string,
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void,
): Promise<Set<string>> {
    const matchedIds = new Set<string>();
    const parsedQuery = parseMailSearchQuery(rawQuery);
    const criteria = buildImapSearchCriteria(parsedQuery);

    if (criteria === null) {
        return matchedIds;
    }

    const targets = resolveTargetFolders(folders, accountId, filter);
    const accountById = new Map<string, StoredAccount>();

    for (const account of accounts) {
        accountById.set(account.id, account);
    }

    const transport = createTcpImapTransport();
    let fetchedAny = false;

    for (const folder of targets) {
        const account = accountById.get(folder.accountId);

        if (account === undefined) {
            continue;
        }

        try {
            const credentials = await getAccountCredentials(account);

            if (credentials === null) {
                continue;
            }

            const cachedUids = getCachedUidsSet(account.id, folder.path);
            const result = await transport.searchFolder(
                {
                    host: account.imapHost,
                    port: account.imapPort,
                    security: account.imapSecurity,
                    username: account.imapUsername,
                    password: credentials.imapPassword,
                },
                folder.path,
                criteria,
                cachedUids,
                SERVER_SEARCH_LIMIT,
            );

            if (result.fetchedMessages.length > 0) {
                upsertFetchedMessages(account.id, folder.path, result.fetchedMessages);
                fetchedAny = true;
            }

            for (const uid of result.matchingUids) {
                matchedIds.add(makeMessageId(account.id, folder.path, uid));
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            logError(
                "search",
                `Server search failed for ${folder.path}`,
                JSON.stringify({ accountId: account.id, error: message }),
            );
        }
    }

    if (fetchedAny) {
        onCacheUpdated(listMailFolders(), listMailMessages());
    }

    return matchedIds;
}
