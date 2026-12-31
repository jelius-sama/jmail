/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { atom } from "jotai";

import { createTcpImapTransport } from "@/src/mail";
import { logError, logInfo } from "@/src/utils";

import { getAccountCredentials } from "./account";
import type { StoredAccount } from "./account";
import {
    applyAccountSyncResults,
    getFolderSyncStates,
    listMailFolders,
    listMailMessages,
} from "./mail-store";
import type { StoredMailFolder, StoredMailMessage } from "./mail-store";

export type FolderFilter =
    | {
          kind: "special";
          special: "inbox" | "starred" | "drafts" | "sent" | "archive" | "spam" | "trash";
      }
    | { kind: "mailbox"; accountId: string; path: string; label: string };

export interface MailSyncStatus {
    isSyncing: boolean;
    lastSyncedAt: number | null;
    errorMessage: string | null;
}

export const DEFAULT_FOLDER_FILTER: FolderFilter = { kind: "special", special: "inbox" };

// Distinct Catppuccin-harmonized indicator colors for account badges.
export const ACCOUNT_BADGE_COLORS: ReadonlyArray<string> = [
    "#89b4fa", // blue
    "#fab387", // peach
    "#a6e3a1", // green
    "#74c7ec", // sapphire
    "#f5c2e7", // pink
    "#94e2d5", // teal
];

const INITIAL_SYNC_LIMIT = 50;
const AUTO_SYNC_MIN_INTERVAL_MS = 60 * 1000;

export const mailFoldersAtom = atom<Array<StoredMailFolder>>(listMailFolders());
export const mailMessagesAtom = atom<Array<StoredMailMessage>>(listMailMessages());
export const selectedAccountIdAtom = atom<string | null>(null);
export const selectedFolderFilterAtom = atom<FolderFilter>(DEFAULT_FOLDER_FILTER);
export const mailSyncStatusAtom = atom<MailSyncStatus>({
    isSyncing: false,
    lastSyncedAt: null,
    errorMessage: null,
});

export function getAccountBadgeColor(index: number): string {
    return ACCOUNT_BADGE_COLORS[index % ACCOUNT_BADGE_COLORS.length];
}

export function getFolderFilterTitle(filter: FolderFilter, accountLabel: string | null): string {
    if (filter.kind === "mailbox") {
        return filter.label;
    }

    if (filter.special === "inbox") {
        return accountLabel !== null ? accountLabel : "All inboxes";
    }

    if (filter.special === "starred") {
        return "Starred";
    }

    if (filter.special === "drafts") {
        return "Drafts";
    }

    if (filter.special === "sent") {
        return "Sent";
    }

    if (filter.special === "archive") {
        return "Archive";
    }

    if (filter.special === "spam") {
        return "Spam";
    }

    return "Trash";
}

export function filterMessages(
    messages: ReadonlyArray<StoredMailMessage>,
    accountId: string | null,
    filter: FolderFilter,
    query: string,
): Array<StoredMailMessage> {
    const trimmedQuery = query.trim().toLowerCase();

    return messages.filter(function matchesFilter(msg): boolean {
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
                if (msg.folderSpecialUse !== "inbox" && msg.folderPath.toUpperCase() !== "INBOX") {
                    return false;
                }
            } else if (msg.folderSpecialUse !== filter.special) {
                return false;
            }
        }

        if (trimmedQuery.length === 0) {
            return true;
        }

        const hayName = msg.fromName !== null ? msg.fromName.toLowerCase() : "";
        return (
            msg.subject.toLowerCase().includes(trimmedQuery) ||
            msg.fromAddress.toLowerCase().includes(trimmedQuery) ||
            hayName.includes(trimmedQuery)
        );
    });
}

let inFlightSync: Promise<void> | null = null;
let lastCompletedSyncAt: number | null = null;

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
    callbacks: SyncCallbacks,
): Promise<void> {
    if (accounts.length === 0) {
        callbacks.onCacheUpdated([], []);
        callbacks.onStatusChange({
            isSyncing: false,
            lastSyncedAt: null,
            errorMessage: null,
        });
        return Promise.resolve();
    }

    if (inFlightSync !== null) {
        return inFlightSync;
    }

    const transport = createTcpImapTransport();

    const runPromise = (async function runSync(): Promise<void> {
        callbacks.onStatusChange({
            isSyncing: true,
            lastSyncedAt: lastCompletedSyncAt,
            errorMessage: null,
        });

        const errors: Array<string> = [];

        for (const account of accounts) {
            try {
                const credentials = await getAccountCredentials(account);

                if (credentials === null) {
                    throw new Error(`Missing stored credentials for ${account.email}.`);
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
                        initialLimit: INITIAL_SYNC_LIMIT,
                        syncHeaders: account.cacheHeaders,
                    },
                );

                applyAccountSyncResults(account.id, result.folders, Date.now());
                callbacks.onCacheUpdated(listMailFolders(), listMailMessages());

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

        callbacks.onStatusChange({
            isSyncing: false,
            lastSyncedAt: finishedAt,
            errorMessage: errors.length > 0 ? errors[0] : null,
        });
    })();

    inFlightSync = runPromise.finally(function clearInFlight(): void {
        inFlightSync = null;
    });

    return inFlightSync;
}
