/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { openDatabaseSync } from "expo-sqlite";
import type { SQLiteDatabase } from "expo-sqlite";

import type {
    ImapFolderSyncResult,
    ImapFolderSyncState,
    ImapMessageHeader,
    ImapSpecialUse,
} from "@/src/mail";
import { APP_DATABASE_NAME } from "@/src/utils";

export interface StoredMailFolder {
    accountId: string;
    path: string;
    displayName: string;
    specialUse: ImapSpecialUse;
    delimiter: string | null;
    isSelectable: boolean;
    uidValidity: number | null;
    uidNext: number | null;
    totalCount: number;
    unreadCount: number;
    oldestReached: boolean;
    lastSyncedAt: number | null;
}

export interface StoredMailMessage {
    id: string;
    accountId: string;
    folderPath: string;
    folderSpecialUse: ImapSpecialUse;
    uid: number;
    messageId: string | null;
    fromName: string | null;
    fromAddress: string;
    toAddresses: string;
    subject: string;
    snippet: string;
    dateMs: number;
    sizeBytes: number;
    isSeen: boolean;
    isFlagged: boolean;
    isAnswered: boolean;
    isDraft: boolean;
    hasAttachmentHint: boolean;
    inReplyTo: string | null;
}

interface RawFolderRow {
    accountId: string;
    path: string;
    displayName: string;
    specialUse: string | null;
    delimiter: string | null;
    isSelectable: number;
    uidValidity: number | null;
    uidNext: number | null;
    totalCount: number;
    unreadCount: number;
    oldestReached: number;
    lastSyncedAt: number | null;
}

interface RawMessageRow {
    id: string;
    accountId: string;
    folderPath: string;
    folderSpecialUse: string | null;
    uid: number;
    messageId: string | null;
    fromName: string | null;
    fromAddress: string;
    toAddresses: string;
    subject: string;
    snippet: string;
    dateMs: number;
    sizeBytes: number;
    isSeen: number;
    isFlagged: number;
    isAnswered: number;
    isDraft: number;
    hasAttachmentHint: number;
    inReplyTo: string | null;
}

interface RawUidRangeRow {
    path: string;
    uidValidity: number | null;
    minCachedUid: number | null;
    maxCachedUid: number | null;
}

interface TableInfoRow {
    name: string;
}

const CREATE_MAIL_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS mail_folders (
    account_id TEXT NOT NULL,
    path TEXT NOT NULL,
    display_name TEXT NOT NULL,
    special_use TEXT,
    delimiter TEXT,
    is_selectable INTEGER NOT NULL,
    uid_validity INTEGER,
    uid_next INTEGER,
    total_count INTEGER NOT NULL,
    unread_count INTEGER NOT NULL,
    oldest_reached INTEGER NOT NULL DEFAULT 0,
    last_synced_at INTEGER,
    PRIMARY KEY (account_id, path)
);

CREATE TABLE IF NOT EXISTS mail_messages (
    id TEXT PRIMARY KEY NOT NULL,
    account_id TEXT NOT NULL,
    folder_path TEXT NOT NULL,
    uid INTEGER NOT NULL,
    message_id TEXT,
    from_name TEXT,
    from_address TEXT NOT NULL,
    to_addresses TEXT NOT NULL,
    subject TEXT NOT NULL,
    snippet TEXT NOT NULL,
    date_ms INTEGER NOT NULL,
    size_bytes INTEGER NOT NULL,
    is_seen INTEGER NOT NULL,
    is_flagged INTEGER NOT NULL,
    is_answered INTEGER NOT NULL,
    is_draft INTEGER NOT NULL,
    has_attachment_hint INTEGER NOT NULL,
    in_reply_to TEXT,
    UNIQUE (account_id, folder_path, uid)
);

CREATE INDEX IF NOT EXISTS idx_mail_messages_folder_date
    ON mail_messages (account_id, folder_path, date_ms DESC);
CREATE INDEX IF NOT EXISTS idx_mail_messages_date
    ON mail_messages (date_ms DESC);
`;

const SELECT_FOLDERS_SQL = `
SELECT
    account_id AS accountId,
    path,
    display_name AS displayName,
    special_use AS specialUse,
    delimiter,
    is_selectable AS isSelectable,
    uid_validity AS uidValidity,
    uid_next AS uidNext,
    total_count AS totalCount,
    unread_count AS unreadCount,
    oldest_reached AS oldestReached,
    last_synced_at AS lastSyncedAt
FROM mail_folders
ORDER BY display_name ASC;
`;

const SELECT_MESSAGES_SQL = `
SELECT
    m.id,
    m.account_id AS accountId,
    m.folder_path AS folderPath,
    f.special_use AS folderSpecialUse,
    m.uid,
    m.message_id AS messageId,
    m.from_name AS fromName,
    m.from_address AS fromAddress,
    m.to_addresses AS toAddresses,
    m.subject,
    m.snippet,
    m.date_ms AS dateMs,
    m.size_bytes AS sizeBytes,
    m.is_seen AS isSeen,
    m.is_flagged AS isFlagged,
    m.is_answered AS isAnswered,
    m.is_draft AS isDraft,
    m.has_attachment_hint AS hasAttachmentHint,
    m.in_reply_to AS inReplyTo
FROM mail_messages m
LEFT JOIN mail_folders f
    ON f.account_id = m.account_id AND f.path = m.folder_path
ORDER BY m.date_ms DESC, m.uid DESC;
`;

const SELECT_FOLDER_SYNC_STATES_SQL = `
SELECT
    f.path,
    f.uid_validity AS uidValidity,
    MIN(m.uid) AS minCachedUid,
    MAX(m.uid) AS maxCachedUid
FROM mail_folders f
LEFT JOIN mail_messages m
    ON m.account_id = f.account_id AND m.folder_path = f.path
WHERE f.account_id = ?
GROUP BY f.path, f.uid_validity;
`;

const UPSERT_FOLDER_SQL = `
INSERT INTO mail_folders (
    account_id,
    path,
    display_name,
    special_use,
    delimiter,
    is_selectable,
    uid_validity,
    uid_next,
    total_count,
    unread_count,
    oldest_reached,
    last_synced_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
ON CONFLICT(account_id, path) DO UPDATE SET
    display_name = excluded.display_name,
    special_use = excluded.special_use,
    delimiter = excluded.delimiter,
    is_selectable = excluded.is_selectable,
    uid_validity = COALESCE(excluded.uid_validity, mail_folders.uid_validity),
    uid_next = COALESCE(excluded.uid_next, mail_folders.uid_next),
    total_count = excluded.total_count,
    unread_count = excluded.unread_count,
    last_synced_at = COALESCE(excluded.last_synced_at, mail_folders.last_synced_at);
`;

const UPSERT_MESSAGE_SQL = `
INSERT INTO mail_messages (
    id,
    account_id,
    folder_path,
    uid,
    message_id,
    from_name,
    from_address,
    to_addresses,
    subject,
    snippet,
    date_ms,
    size_bytes,
    is_seen,
    is_flagged,
    is_answered,
    is_draft,
    has_attachment_hint,
    in_reply_to
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(account_id, folder_path, uid) DO UPDATE SET
    message_id = excluded.message_id,
    from_name = excluded.from_name,
    from_address = excluded.from_address,
    to_addresses = excluded.to_addresses,
    subject = excluded.subject,
    date_ms = excluded.date_ms,
    size_bytes = excluded.size_bytes,
    is_seen = excluded.is_seen,
    is_flagged = excluded.is_flagged,
    is_answered = excluded.is_answered,
    is_draft = excluded.is_draft,
    has_attachment_hint = excluded.has_attachment_hint,
    in_reply_to = excluded.in_reply_to;
`;

const UPDATE_MESSAGE_FLAGS_SQL = `
UPDATE mail_messages
SET is_seen = ?, is_flagged = ?, is_answered = ?, is_draft = ?
WHERE account_id = ? AND folder_path = ? AND uid = ?;
`;

const UPDATE_FOLDER_PAGINATION_SQL = `
UPDATE mail_folders
SET
    uid_validity = COALESCE(?, uid_validity),
    uid_next = COALESCE(?, uid_next),
    total_count = ?,
    oldest_reached = ?,
    last_synced_at = ?
WHERE account_id = ? AND path = ?;
`;

let mailDb: SQLiteDatabase | null = null;

function ensureFolderColumns(db: SQLiteDatabase): void {
    const columns = db.getAllSync<TableInfoRow>("PRAGMA table_info(mail_folders);");
    const hasOldestReached = columns.some((col) => col.name === "oldest_reached");

    if (!hasOldestReached) {
        db.execSync(
            "ALTER TABLE mail_folders ADD COLUMN oldest_reached INTEGER NOT NULL DEFAULT 0;",
        );
    }
}

function getMailDatabase(): SQLiteDatabase {
    if (mailDb === null) {
        const db = openDatabaseSync(APP_DATABASE_NAME);
        db.execSync(CREATE_MAIL_TABLES_SQL);
        ensureFolderColumns(db);
        mailDb = db;
    }

    return mailDb;
}

function isSpecialUse(value: string | null): value is ImapSpecialUse {
    return (
        value === null ||
        value === "inbox" ||
        value === "sent" ||
        value === "drafts" ||
        value === "archive" ||
        value === "spam" ||
        value === "trash"
    );
}

function mapFolderRow(row: RawFolderRow): StoredMailFolder {
    return {
        accountId: row.accountId,
        path: row.path,
        displayName: row.displayName,
        specialUse: isSpecialUse(row.specialUse) ? row.specialUse : null,
        delimiter: row.delimiter,
        isSelectable: row.isSelectable === 1,
        uidValidity: row.uidValidity,
        uidNext: row.uidNext,
        totalCount: row.totalCount,
        unreadCount: row.unreadCount,
        oldestReached: row.oldestReached === 1,
        lastSyncedAt: row.lastSyncedAt,
    };
}

function mapMessageRow(row: RawMessageRow): StoredMailMessage {
    return {
        id: row.id,
        accountId: row.accountId,
        folderPath: row.folderPath,
        folderSpecialUse: isSpecialUse(row.folderSpecialUse) ? row.folderSpecialUse : null,
        uid: row.uid,
        messageId: row.messageId,
        fromName: row.fromName,
        fromAddress: row.fromAddress,
        toAddresses: row.toAddresses,
        subject: row.subject,
        snippet: row.snippet,
        dateMs: row.dateMs,
        sizeBytes: row.sizeBytes,
        isSeen: row.isSeen === 1,
        isFlagged: row.isFlagged === 1,
        isAnswered: row.isAnswered === 1,
        isDraft: row.isDraft === 1,
        hasAttachmentHint: row.hasAttachmentHint === 1,
        inReplyTo: row.inReplyTo,
    };
}

export function makeMessageId(accountId: string, folderPath: string, uid: number): string {
    return `${accountId}:${folderPath}:${String(uid)}`;
}

function upsertMessageHeaders(
    db: SQLiteDatabase,
    accountId: string,
    folderPath: string,
    messages: ReadonlyArray<ImapMessageHeader>,
): void {
    for (const msg of messages) {
        db.runSync(
            UPSERT_MESSAGE_SQL,
            makeMessageId(accountId, folderPath, msg.uid),
            accountId,
            folderPath,
            msg.uid,
            msg.messageId,
            msg.fromName,
            msg.fromAddress,
            msg.toAddresses,
            msg.subject,
            msg.snippet,
            msg.dateMs,
            msg.sizeBytes,
            msg.isSeen ? 1 : 0,
            msg.isFlagged ? 1 : 0,
            msg.isAnswered ? 1 : 0,
            msg.isDraft ? 1 : 0,
            msg.hasAttachmentHint ? 1 : 0,
            msg.inReplyTo,
        );
    }
}

export function listMailFolders(): Array<StoredMailFolder> {
    const db = getMailDatabase();
    const rows = db.getAllSync<RawFolderRow>(SELECT_FOLDERS_SQL);
    return rows.map(mapFolderRow);
}

export function listMailMessages(): Array<StoredMailMessage> {
    const db = getMailDatabase();
    const rows = db.getAllSync<RawMessageRow>(SELECT_MESSAGES_SQL);
    return rows.map(mapMessageRow);
}

export function getFolderSyncStates(accountId: string): Array<ImapFolderSyncState> {
    const db = getMailDatabase();
    const rows = db.getAllSync<RawUidRangeRow>(SELECT_FOLDER_SYNC_STATES_SQL, accountId);

    return rows.map(function mapState(row): ImapFolderSyncState {
        return {
            path: row.path,
            uidValidity: row.uidValidity,
            minCachedUid: row.minCachedUid,
            maxCachedUid: row.maxCachedUid,
        };
    });
}

export function getFolderCacheStats(
    accountId: string,
    folderPath: string,
): { count: number; minUid: number | null } {
    const db = getMailDatabase();
    const row = db.getFirstSync<{ count: number; minUid: number | null }>(
        "SELECT COUNT(*) AS count, MIN(uid) AS minUid FROM mail_messages WHERE account_id = ? AND folder_path = ?;",
        accountId,
        folderPath,
    );

    if (row === null) {
        return { count: 0, minUid: null };
    }

    return { count: row.count, minUid: row.minUid };
}

export function getCachedUidsSet(accountId: string, folderPath: string): Set<number> {
    const db = getMailDatabase();
    const rows = db.getAllSync<{ uid: number }>(
        "SELECT uid FROM mail_messages WHERE account_id = ? AND folder_path = ?;",
        accountId,
        folderPath,
    );
    const set = new Set<number>();

    for (const row of rows) {
        set.add(row.uid);
    }

    return set;
}

export function markFolderOldestReached(
    accountId: string,
    folderPath: string,
    reached: boolean,
): void {
    const db = getMailDatabase();
    db.runSync(
        "UPDATE mail_folders SET oldest_reached = ? WHERE account_id = ? AND path = ?;",
        reached ? 1 : 0,
        accountId,
        folderPath,
    );
}

export function applyOlderMessagesResult(
    accountId: string,
    folderPath: string,
    uidValidity: number | null,
    uidNext: number | null,
    totalCount: number,
    messages: ReadonlyArray<ImapMessageHeader>,
    hasMore: boolean,
    syncedAtMs: number,
): void {
    const db = getMailDatabase();

    db.withTransactionSync(function writeOlderMessages(): void {
        upsertMessageHeaders(db, accountId, folderPath, messages);
        db.runSync(
            UPDATE_FOLDER_PAGINATION_SQL,
            uidValidity,
            uidNext,
            totalCount,
            hasMore ? 0 : 1,
            syncedAtMs,
            accountId,
            folderPath,
        );
    });
}

export function upsertFetchedMessages(
    accountId: string,
    folderPath: string,
    messages: ReadonlyArray<ImapMessageHeader>,
): void {
    if (messages.length === 0) {
        return;
    }

    const db = getMailDatabase();

    db.withTransactionSync(function writeFetchedMessages(): void {
        upsertMessageHeaders(db, accountId, folderPath, messages);
    });
}

export function applyAccountSyncResults(
    accountId: string,
    results: ReadonlyArray<ImapFolderSyncResult>,
    syncedAtMs: number,
): void {
    const db = getMailDatabase();

    db.withTransactionSync(function writeSyncTransaction(): void {
        const activePaths = new Set<string>();

        for (const result of results) {
            const folderPath = result.mailbox.path;
            activePaths.add(folderPath);

            db.runSync(
                UPSERT_FOLDER_SQL,
                accountId,
                folderPath,
                result.mailbox.displayName,
                result.mailbox.specialUse,
                result.mailbox.delimiter,
                result.mailbox.isSelectable ? 1 : 0,
                result.uidValidity,
                result.uidNext,
                result.totalCount,
                result.unreadCount,
                result.syncedHeaders ? syncedAtMs : null,
            );

            if (result.syncedHeaders && (result.resetCache || result.totalCount === 0)) {
                db.runSync(
                    "DELETE FROM mail_messages WHERE account_id = ? AND folder_path = ?;",
                    accountId,
                    folderPath,
                );
                db.runSync(
                    "UPDATE mail_folders SET oldest_reached = ? WHERE account_id = ? AND path = ?;",
                    result.totalCount === 0 ? 1 : 0,
                    accountId,
                    folderPath,
                );
            }

            upsertMessageHeaders(db, accountId, folderPath, result.fetchedMessages);

            for (const flagUpdate of result.flagUpdates) {
                db.runSync(
                    UPDATE_MESSAGE_FLAGS_SQL,
                    flagUpdate.isSeen ? 1 : 0,
                    flagUpdate.isFlagged ? 1 : 0,
                    flagUpdate.isAnswered ? 1 : 0,
                    flagUpdate.isDraft ? 1 : 0,
                    accountId,
                    folderPath,
                    flagUpdate.uid,
                );
            }

            if (result.reconciledMinUid !== null) {
                const liveUids = new Set<number>();

                for (const flagUpdate of result.flagUpdates) {
                    liveUids.add(flagUpdate.uid);
                }

                for (const msg of result.fetchedMessages) {
                    liveUids.add(msg.uid);
                }

                const cachedRows = db.getAllSync<{ uid: number }>(
                    "SELECT uid FROM mail_messages WHERE account_id = ? AND folder_path = ? AND uid >= ?;",
                    accountId,
                    folderPath,
                    result.reconciledMinUid,
                );

                for (const row of cachedRows) {
                    if (!liveUids.has(row.uid)) {
                        db.runSync(
                            "DELETE FROM mail_messages WHERE account_id = ? AND folder_path = ? AND uid = ?;",
                            accountId,
                            folderPath,
                            row.uid,
                        );
                    }
                }
            }
        }

        // Remove folders that no longer exist on the server.
        const existingFolders = db.getAllSync<{ path: string }>(
            "SELECT path FROM mail_folders WHERE account_id = ?;",
            accountId,
        );

        for (const row of existingFolders) {
            if (!activePaths.has(row.path)) {
                db.runSync(
                    "DELETE FROM mail_messages WHERE account_id = ? AND folder_path = ?;",
                    accountId,
                    row.path,
                );
                db.runSync(
                    "DELETE FROM mail_folders WHERE account_id = ? AND path = ?;",
                    accountId,
                    row.path,
                );
            }
        }
    });
}

export function deleteMailForAccount(accountId: string): void {
    const db = getMailDatabase();

    db.withTransactionSync(function deleteAccountMail(): void {
        db.runSync("DELETE FROM mail_messages WHERE account_id = ?;", accountId);
        db.runSync("DELETE FROM mail_folders WHERE account_id = ?;", accountId);
    });
}
