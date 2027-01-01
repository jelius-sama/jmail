/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { SQLiteDatabase } from "expo-sqlite";

import type {
    CalendarEvent,
    ImapFlagPatch,
    ImapFolderSyncResult,
    ImapFolderSyncState,
    ImapMessageHeader,
    ImapSpecialUse,
    ParsedAttachment,
    ParsedEmailContent,
    ParsedPgpSignatureInfo,
    WkdLookupMethod,
} from "@/src/mail";
import { getAppDatabase } from "@/src/utils";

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
    referencesHeader: string | null;
}

export interface StoredMessageBody {
    messageId: string;
    textBody: string | null;
    htmlBody: string | null;
    snippet: string;
    hasRemoteImages: boolean;
    attachments: Array<ParsedAttachment>;
    inlineCidDataUrls: Record<string, string>;
    calendarEvent: CalendarEvent | null;
    deliveryStatus: string | null;
    rfc822Summary: string | null;
    pgpSigned: ParsedPgpSignatureInfo | null;
    fromHeader: string;
    toHeader: string;
    ccHeader: string | null;
    replyToHeader: string | null;
    dateHeader: string | null;
    fetchedAt: number;
}

export interface StoredWkdKey {
    email: string;
    method: WkdLookupMethod;
    url: string;
    keyBase64: string;
    fingerprint: string | null;
    userIds: Array<string>;
    fetchedAt: number;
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
    referencesHeader: string | null;
}

interface RawMessageBodyRow {
    messageId: string;
    textBody: string | null;
    htmlBody: string | null;
    snippet: string;
    hasRemoteImages: number;
    attachmentsJson: string;
    inlineCidsJson: string;
    calendarJson: string | null;
    deliveryStatus: string | null;
    rfc822Summary: string | null;
    pgpSignedJson: string | null;
    fromHeader: string;
    toHeader: string;
    ccHeader: string | null;
    replyToHeader: string | null;
    dateHeader: string | null;
    fetchedAt: number;
}

interface RawWkdKeyRow {
    email: string;
    method: string;
    url: string;
    keyBase64: string;
    fingerprint: string | null;
    userIdsJson: string | null;
    fetchedAt: number;
}

interface RawUidRangeRow {
    path: string;
    uidValidity: number | null;
    minCachedUid: number | null;
    maxCachedUid: number | null;
}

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
    m.in_reply_to AS inReplyTo,
    m.references_header AS referencesHeader
FROM mail_messages m
LEFT JOIN mail_folders f
    ON f.account_id = m.account_id AND f.path = m.folder_path
ORDER BY m.date_ms DESC, m.uid DESC;
`;

const SELECT_MESSAGES_NEEDING_PREFETCH_SQL = `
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
    m.in_reply_to AS inReplyTo,
    m.references_header AS referencesHeader
FROM mail_messages m
LEFT JOIN mail_folders f
    ON f.account_id = m.account_id AND f.path = m.folder_path
LEFT JOIN message_bodies b
    ON b.message_id = m.id
WHERE m.account_id = ?
    AND b.message_id IS NULL
    AND m.size_bytes <= ?
    AND (f.special_use = 'inbox' OR UPPER(m.folder_path) = 'INBOX' OR m.is_seen = 0)
ORDER BY m.is_seen ASC,
    CASE WHEN f.special_use = 'inbox' OR UPPER(m.folder_path) = 'INBOX' THEN 0 ELSE 1 END ASC,
    m.date_ms DESC,
    m.uid DESC
LIMIT ?;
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
    in_reply_to,
    references_header
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(account_id, folder_path, uid) DO UPDATE SET
    message_id = excluded.message_id,
    from_name = excluded.from_name,
    from_address = excluded.from_address,
    to_addresses = excluded.to_addresses,
    subject = excluded.subject,
    snippet = CASE WHEN mail_messages.snippet = '' THEN excluded.snippet ELSE mail_messages.snippet END,
    date_ms = excluded.date_ms,
    size_bytes = excluded.size_bytes,
    is_seen = excluded.is_seen,
    is_flagged = excluded.is_flagged,
    is_answered = excluded.is_answered,
    is_draft = excluded.is_draft,
    has_attachment_hint = excluded.has_attachment_hint,
    in_reply_to = excluded.in_reply_to,
    references_header = excluded.references_header;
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

const SELECT_MESSAGE_BODY_SQL = `
SELECT
    message_id AS messageId,
    text_body AS textBody,
    html_body AS htmlBody,
    snippet,
    has_remote_images AS hasRemoteImages,
    attachments_json AS attachmentsJson,
    inline_cids_json AS inlineCidsJson,
    calendar_json AS calendarJson,
    delivery_status AS deliveryStatus,
    rfc822_summary AS rfc822Summary,
    pgp_signed_json AS pgpSignedJson,
    from_header AS fromHeader,
    to_header AS toHeader,
    cc_header AS ccHeader,
    reply_to_header AS replyToHeader,
    date_header AS dateHeader,
    fetched_at AS fetchedAt
FROM message_bodies
WHERE message_id = ?;
`;

const UPSERT_MESSAGE_BODY_SQL = `
INSERT INTO message_bodies (
    message_id,
    text_body,
    html_body,
    snippet,
    has_remote_images,
    attachments_json,
    inline_cids_json,
    calendar_json,
    delivery_status,
    rfc822_summary,
    pgp_signed_json,
    from_header,
    to_header,
    cc_header,
    reply_to_header,
    date_header,
    fetched_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(message_id) DO UPDATE SET
    text_body = excluded.text_body,
    html_body = excluded.html_body,
    snippet = excluded.snippet,
    has_remote_images = excluded.has_remote_images,
    attachments_json = excluded.attachments_json,
    inline_cids_json = excluded.inline_cids_json,
    calendar_json = excluded.calendar_json,
    delivery_status = excluded.delivery_status,
    rfc822_summary = excluded.rfc822_summary,
    pgp_signed_json = excluded.pgp_signed_json,
    from_header = excluded.from_header,
    to_header = excluded.to_header,
    cc_header = excluded.cc_header,
    reply_to_header = excluded.reply_to_header,
    date_header = excluded.date_header,
    fetched_at = excluded.fetched_at;
`;

const SELECT_WKD_KEY_SQL = `
SELECT
    email,
    method,
    url,
    key_base64 AS keyBase64,
    fingerprint,
    user_ids_json AS userIdsJson,
    fetched_at AS fetchedAt
FROM wkd_keys
WHERE email = ?;
`;

const UPSERT_WKD_KEY_SQL = `
INSERT INTO wkd_keys (
    email,
    method,
    url,
    key_base64,
    fingerprint,
    user_ids_json,
    fetched_at
) VALUES (?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(email) DO UPDATE SET
    method = excluded.method,
    url = excluded.url,
    key_base64 = excluded.key_base64,
    fingerprint = excluded.fingerprint,
    user_ids_json = excluded.user_ids_json,
    fetched_at = excluded.fetched_at;
`;

function getMailDatabase(): SQLiteDatabase {
    return getAppDatabase();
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
        referencesHeader: row.referencesHeader,
    };
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
    if (raw === null) {
        return fallback;
    }

    try {
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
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
            msg.referencesHeader,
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

export function listMessagesNeedingBodyPrefetch(
    accountId: string,
    limit: number,
    maxSizeBytes: number,
): Array<StoredMailMessage> {
    const db = getMailDatabase();
    const rows = db.getAllSync<RawMessageRow>(
        SELECT_MESSAGES_NEEDING_PREFETCH_SQL,
        accountId,
        maxSizeBytes,
        limit,
    );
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

export function getCachedMessageBody(messageId: string): StoredMessageBody | null {
    const db = getMailDatabase();
    const row = db.getFirstSync<RawMessageBodyRow>(SELECT_MESSAGE_BODY_SQL, messageId);

    if (row === null) {
        return null;
    }

    return {
        messageId: row.messageId,
        textBody: row.textBody,
        htmlBody: row.htmlBody,
        snippet: row.snippet,
        hasRemoteImages: row.hasRemoteImages === 1,
        attachments: safeJsonParse<Array<ParsedAttachment>>(row.attachmentsJson, []),
        inlineCidDataUrls: safeJsonParse<Record<string, string>>(row.inlineCidsJson, {}),
        calendarEvent: safeJsonParse<CalendarEvent | null>(row.calendarJson, null),
        deliveryStatus: row.deliveryStatus,
        rfc822Summary: row.rfc822Summary,
        pgpSigned: safeJsonParse<ParsedPgpSignatureInfo | null>(row.pgpSignedJson, null),
        fromHeader: row.fromHeader,
        toHeader: row.toHeader,
        ccHeader: row.ccHeader,
        replyToHeader: row.replyToHeader,
        dateHeader: row.dateHeader,
        fetchedAt: row.fetchedAt,
    };
}

export function saveCachedMessageBody(
    messageId: string,
    content: ParsedEmailContent,
    fetchedAtMs: number,
): StoredMessageBody {
    const db = getMailDatabase();

    db.withTransactionSync(function writeBodyTransaction(): void {
        db.runSync(
            UPSERT_MESSAGE_BODY_SQL,
            messageId,
            content.textBody,
            content.htmlBody,
            content.snippet,
            content.hasRemoteImages ? 1 : 0,
            JSON.stringify(content.attachments),
            JSON.stringify(content.inlineCidDataUrls),
            content.calendarEvent !== null ? JSON.stringify(content.calendarEvent) : null,
            content.deliveryStatus,
            content.rfc822Summary,
            content.pgpSigned !== null ? JSON.stringify(content.pgpSigned) : null,
            content.fromHeader,
            content.toHeader,
            content.ccHeader,
            content.replyToHeader,
            content.dateHeader,
            fetchedAtMs,
        );

        if (content.snippet.length > 0) {
            db.runSync(
                "UPDATE mail_messages SET snippet = ? WHERE id = ?;",
                content.snippet,
                messageId,
            );
        }
    });

    return {
        messageId,
        textBody: content.textBody,
        htmlBody: content.htmlBody,
        snippet: content.snippet,
        hasRemoteImages: content.hasRemoteImages,
        attachments: content.attachments,
        inlineCidDataUrls: content.inlineCidDataUrls,
        calendarEvent: content.calendarEvent,
        deliveryStatus: content.deliveryStatus,
        rfc822Summary: content.rfc822Summary,
        pgpSigned: content.pgpSigned,
        fromHeader: content.fromHeader,
        toHeader: content.toHeader,
        ccHeader: content.ccHeader,
        replyToHeader: content.replyToHeader,
        dateHeader: content.dateHeader,
        fetchedAt: fetchedAtMs,
    };
}

export function updateLocalMessageFlags(
    accountId: string,
    folderPath: string,
    uid: number,
    patch: ImapFlagPatch,
): void {
    const db = getMailDatabase();

    db.withTransactionSync(function patchFlags(): void {
        if (patch.seen !== null) {
            db.runSync(
                "UPDATE mail_messages SET is_seen = ? WHERE account_id = ? AND folder_path = ? AND uid = ?;",
                patch.seen ? 1 : 0,
                accountId,
                folderPath,
                uid,
            );
        }

        if (patch.flagged !== null) {
            db.runSync(
                "UPDATE mail_messages SET is_flagged = ? WHERE account_id = ? AND folder_path = ? AND uid = ?;",
                patch.flagged ? 1 : 0,
                accountId,
                folderPath,
                uid,
            );
        }
    });
}

export function removeLocalMessage(accountId: string, folderPath: string, uid: number): void {
    const db = getMailDatabase();
    const id = makeMessageId(accountId, folderPath, uid);

    db.withTransactionSync(function removeMessage(): void {
        db.runSync("DELETE FROM message_bodies WHERE message_id = ?;", id);
        db.runSync(
            "DELETE FROM mail_messages WHERE account_id = ? AND folder_path = ? AND uid = ?;",
            accountId,
            folderPath,
            uid,
        );
    });
}

export function getCachedWkdKey(email: string): StoredWkdKey | null {
    const db = getMailDatabase();
    const normalized = email.trim().toLowerCase();
    const row = db.getFirstSync<RawWkdKeyRow>(SELECT_WKD_KEY_SQL, normalized);

    if (row === null) {
        return null;
    }

    const method: WkdLookupMethod = row.method === "advanced" ? "advanced" : "direct";

    return {
        email: row.email,
        method,
        url: row.url,
        keyBase64: row.keyBase64,
        fingerprint: row.fingerprint,
        userIds: safeJsonParse<Array<string>>(row.userIdsJson, []),
        fetchedAt: row.fetchedAt,
    };
}

export function saveCachedWkdKey(entry: StoredWkdKey): void {
    const db = getMailDatabase();
    db.runSync(
        UPSERT_WKD_KEY_SQL,
        entry.email.trim().toLowerCase(),
        entry.method,
        entry.url,
        entry.keyBase64,
        entry.fingerprint,
        JSON.stringify(entry.userIds),
        entry.fetchedAt,
    );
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
                    "DELETE FROM message_bodies WHERE message_id IN (SELECT id FROM mail_messages WHERE account_id = ? AND folder_path = ?);",
                    accountId,
                    folderPath,
                );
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
                        const msgId = makeMessageId(accountId, folderPath, row.uid);
                        db.runSync("DELETE FROM message_bodies WHERE message_id = ?;", msgId);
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
                    "DELETE FROM message_bodies WHERE message_id IN (SELECT id FROM mail_messages WHERE account_id = ? AND folder_path = ?);",
                    accountId,
                    row.path,
                );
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

        // Remove any legacy/stale remote-backed drafts whose server UID no longer exists.
        db.runSync(
            `DELETE FROM drafts
             WHERE account_id = ?
               AND remote_uid IS NOT NULL
               AND remote_folder_path IS NOT NULL
               AND NOT EXISTS (
                   SELECT 1 FROM mail_messages m
                   WHERE m.account_id = drafts.account_id
                     AND m.folder_path = drafts.remote_folder_path
                     AND m.uid = drafts.remote_uid
               );`,
            accountId,
        );
    });
}

export function applyFolderSyncResult(
    accountId: string,
    result: ImapFolderSyncResult,
    syncedAtMs: number,
): void {
    const db = getMailDatabase();

    db.withTransactionSync(function writeSingleFolder(): void {
        const folderPath = result.mailbox.path;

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
                "DELETE FROM message_bodies WHERE message_id IN (SELECT id FROM mail_messages WHERE account_id = ? AND folder_path = ?);",
                accountId,
                folderPath,
            );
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
                    const msgId = makeMessageId(accountId, folderPath, row.uid);
                    db.runSync("DELETE FROM message_bodies WHERE message_id = ?;", msgId);
                    db.runSync(
                        "DELETE FROM mail_messages WHERE account_id = ? AND folder_path = ? AND uid = ?;",
                        accountId,
                        folderPath,
                        row.uid,
                    );
                }
            }
        }

        db.runSync(
            `DELETE FROM drafts
             WHERE account_id = ?
               AND remote_folder_path = ?
               AND remote_uid IS NOT NULL
               AND NOT EXISTS (
                   SELECT 1 FROM mail_messages m
                   WHERE m.account_id = drafts.account_id
                     AND m.folder_path = drafts.remote_folder_path
                     AND m.uid = drafts.remote_uid
               );`,
            accountId,
            folderPath,
        );
    });
}

export interface MailCacheStats {
    folderCount: number;
    messageCount: number;
    bodyCount: number;
    estimatedBytes: number;
}

export function getMailCacheStats(): MailCacheStats {
    const db = getMailDatabase();
    const folderRow = db.getFirstSync<{ count: number }>(
        "SELECT COUNT(*) AS count FROM mail_folders;",
    );
    const messageRow = db.getFirstSync<{ count: number; bytes: number | null }>(
        "SELECT COUNT(*) AS count, SUM(LENGTH(CAST(subject AS BLOB)) + LENGTH(CAST(snippet AS BLOB)) + LENGTH(CAST(from_address AS BLOB)) + LENGTH(CAST(to_addresses AS BLOB))) AS bytes FROM mail_messages;",
    );
    const bodyRow = db.getFirstSync<{ count: number; bytes: number | null }>(
        "SELECT COUNT(*) AS count, SUM(COALESCE(LENGTH(CAST(text_body AS BLOB)), 0) + COALESCE(LENGTH(CAST(html_body AS BLOB)), 0) + LENGTH(CAST(attachments_json AS BLOB)) + LENGTH(CAST(inline_cids_json AS BLOB))) AS bytes FROM message_bodies;",
    );

    const messageBytes = messageRow !== null && messageRow.bytes !== null ? messageRow.bytes : 0;
    const bodyBytes = bodyRow !== null && bodyRow.bytes !== null ? bodyRow.bytes : 0;

    return {
        folderCount: folderRow !== null ? folderRow.count : 0,
        messageCount: messageRow !== null ? messageRow.count : 0,
        bodyCount: bodyRow !== null ? bodyRow.count : 0,
        estimatedBytes: messageBytes + bodyBytes,
    };
}

export function clearAllMailCache(): void {
    const db = getMailDatabase();

    db.withTransactionSync(function clearMailCache(): void {
        db.runSync("DELETE FROM message_bodies;");
        db.runSync("DELETE FROM mail_messages;");
        db.runSync("DELETE FROM mail_folders;");
    });
}

export function deleteMailForAccount(accountId: string): void {
    const db = getMailDatabase();

    db.withTransactionSync(function deleteAccountMail(): void {
        db.runSync(
            "DELETE FROM message_bodies WHERE message_id IN (SELECT id FROM mail_messages WHERE account_id = ?);",
            accountId,
        );
        db.runSync("DELETE FROM mail_messages WHERE account_id = ?;", accountId);
        db.runSync("DELETE FROM mail_folders WHERE account_id = ?;", accountId);
        db.runSync("DELETE FROM drafts WHERE account_id = ?;", accountId);
    });
}
