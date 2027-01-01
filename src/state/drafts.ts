/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { randomUUID } from "expo-crypto";
import { atom } from "jotai";

import {
    assembleRfc5322Message,
    buildMimeContentEntity,
    createTcpImapTransport,
    parseRecipientAddresses,
} from "@/src/mail";
import type { OutgoingAttachment } from "@/src/mail";
import { getAppDatabase, logInfo, logWarn } from "@/src/utils";

import { getAccountCredentials } from "@/src/state/account";
import type { StoredAccount } from "@/src/state/account";
import { removeLocalMessage, upsertFetchedMessages } from "@/src/state/mail-store";
import type { StoredMailFolder } from "@/src/state/mail-store";

export type DraftMode = "new" | "reply" | "forward";
export type DraftSigningOverride = "default" | "sign" | "none";

export interface StoredDraft {
    id: string;
    accountId: string;
    mode: DraftMode;
    toText: string;
    ccText: string;
    bccText: string;
    subject: string;
    body: string;
    inReplyTo: string | null;
    signingOverride: DraftSigningOverride;
    attachments: Array<OutgoingAttachment>;
    remoteFolderPath: string | null;
    remoteUidValidity: number | null;
    remoteUid: number | null;
    updatedAt: number;
}

export interface SaveDraftInput {
    id: string | null;
    accountId: string;
    mode: DraftMode;
    toText: string;
    ccText: string;
    bccText: string;
    subject: string;
    body: string;
    inReplyTo: string | null;
    signingOverride: DraftSigningOverride;
    attachments: ReadonlyArray<OutgoingAttachment>;
}

interface RawDraftRow {
    id: string;
    accountId: string;
    mode: string;
    toText: string;
    ccText: string;
    bccText: string;
    subject: string;
    body: string;
    inReplyTo: string | null;
    signingOverride: string;
    attachmentsJson: string;
    remoteFolderPath: string | null;
    remoteUidValidity: number | null;
    remoteUid: number | null;
    updatedAt: number;
}

const SELECT_DRAFTS_SQL = `
SELECT
    id,
    account_id AS accountId,
    mode,
    to_text AS toText,
    cc_text AS ccText,
    bcc_text AS bccText,
    subject,
    body,
    in_reply_to AS inReplyTo,
    signing_override AS signingOverride,
    attachments_json AS attachmentsJson,
    remote_folder_path AS remoteFolderPath,
    remote_uid_validity AS remoteUidValidity,
    remote_uid AS remoteUid,
    updated_at AS updatedAt
FROM drafts
ORDER BY updated_at DESC;
`;

const SELECT_DRAFT_BY_ID_SQL = `
SELECT
    id,
    account_id AS accountId,
    mode,
    to_text AS toText,
    cc_text AS ccText,
    bcc_text AS bccText,
    subject,
    body,
    in_reply_to AS inReplyTo,
    signing_override AS signingOverride,
    attachments_json AS attachmentsJson,
    remote_folder_path AS remoteFolderPath,
    remote_uid_validity AS remoteUidValidity,
    remote_uid AS remoteUid,
    updated_at AS updatedAt
FROM drafts
WHERE id = ?
LIMIT 1;
`;

const UPSERT_DRAFT_SQL = `
INSERT INTO drafts (
    id,
    account_id,
    mode,
    to_text,
    cc_text,
    bcc_text,
    subject,
    body,
    in_reply_to,
    signing_override,
    attachments_json,
    remote_folder_path,
    remote_uid_validity,
    remote_uid,
    updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
    account_id = excluded.account_id,
    mode = excluded.mode,
    to_text = excluded.to_text,
    cc_text = excluded.cc_text,
    bcc_text = excluded.bcc_text,
    subject = excluded.subject,
    body = excluded.body,
    in_reply_to = excluded.in_reply_to,
    signing_override = excluded.signing_override,
    attachments_json = excluded.attachments_json,
    updated_at = excluded.updated_at;
`;

const UPDATE_DRAFT_REMOTE_SQL = `
UPDATE drafts
SET remote_folder_path = ?, remote_uid_validity = ?, remote_uid = ?
WHERE id = ?;
`;

const DELETE_DRAFT_SQL = "DELETE FROM drafts WHERE id = ?;";
const DELETE_DRAFTS_FOR_ACCOUNT_SQL = "DELETE FROM drafts WHERE account_id = ?;";

function isDraftMode(value: string): value is DraftMode {
    return value === "new" || value === "reply" || value === "forward";
}

function isSigningOverride(value: string): value is DraftSigningOverride {
    return value === "default" || value === "sign" || value === "none";
}

function isOutgoingAttachment(value: unknown): value is OutgoingAttachment {
    if (typeof value !== "object" || value === null) {
        return false;
    }

    const record = value as Record<string, unknown>;
    return (
        typeof record["id"] === "string" &&
        typeof record["filename"] === "string" &&
        typeof record["mimeType"] === "string" &&
        typeof record["contentBase64"] === "string" &&
        typeof record["sizeBytes"] === "number"
    );
}

function parseAttachments(rawJson: string): Array<OutgoingAttachment> {
    try {
        const parsed: unknown = JSON.parse(rawJson);

        if (!Array.isArray(parsed)) {
            return [];
        }

        const out: Array<OutgoingAttachment> = [];

        for (const item of parsed) {
            if (isOutgoingAttachment(item)) {
                out.push(item);
            }
        }

        return out;
    } catch {
        return [];
    }
}

function mapDraftRow(row: RawDraftRow): StoredDraft {
    return {
        id: row.id,
        accountId: row.accountId,
        mode: isDraftMode(row.mode) ? row.mode : "new",
        toText: row.toText,
        ccText: row.ccText,
        bccText: row.bccText,
        subject: row.subject,
        body: row.body,
        inReplyTo: row.inReplyTo,
        signingOverride: isSigningOverride(row.signingOverride) ? row.signingOverride : "default",
        attachments: parseAttachments(row.attachmentsJson),
        remoteFolderPath: row.remoteFolderPath,
        remoteUidValidity: row.remoteUidValidity,
        remoteUid: row.remoteUid,
        updatedAt: row.updatedAt,
    };
}

function resolveDraftsFolderPath(
    accountId: string,
    folders: ReadonlyArray<StoredMailFolder>,
): string {
    const match = folders.find(
        (folder) => folder.accountId === accountId && folder.specialUse === "drafts",
    );
    return match !== undefined ? match.path : "Drafts";
}

function buildDraftRawMessage(account: StoredAccount, draft: StoredDraft): string {
    const parsedTo = parseRecipientAddresses(draft.toText);
    const parsedCc = parseRecipientAddresses(draft.ccText);
    const entity = buildMimeContentEntity(draft.body, draft.attachments);

    return assembleRfc5322Message(
        {
            fromName: account.label,
            fromAddress: account.email,
            to: parsedTo.addresses,
            cc: parsedCc.addresses,
            subject: draft.subject.trim(),
            inReplyTo: draft.inReplyTo,
            dateMs: draft.updatedAt,
        },
        entity,
    );
}

export function listDrafts(): Array<StoredDraft> {
    const db = getAppDatabase();
    const rows = db.getAllSync<RawDraftRow>(SELECT_DRAFTS_SQL);
    return rows.map(mapDraftRow);
}

export function getDraftById(draftId: string): StoredDraft | null {
    const db = getAppDatabase();
    const row = db.getFirstSync<RawDraftRow>(SELECT_DRAFT_BY_ID_SQL, draftId);

    if (row === null) {
        return null;
    }

    return mapDraftRow(row);
}

export function saveDraft(input: SaveDraftInput): StoredDraft {
    const id = input.id !== null ? input.id : randomUUID();
    const existing = input.id !== null ? getDraftById(input.id) : null;
    const updatedAt = Date.now();
    const db = getAppDatabase();

    const remoteFolderPath = existing !== null ? existing.remoteFolderPath : null;
    const remoteUidValidity = existing !== null ? existing.remoteUidValidity : null;
    const remoteUid = existing !== null ? existing.remoteUid : null;

    db.runSync(
        UPSERT_DRAFT_SQL,
        id,
        input.accountId,
        input.mode,
        input.toText,
        input.ccText,
        input.bccText,
        input.subject,
        input.body,
        input.inReplyTo,
        input.signingOverride,
        JSON.stringify(input.attachments),
        remoteFolderPath,
        remoteUidValidity,
        remoteUid,
        updatedAt,
    );

    logInfo("drafts", "Saved local draft", JSON.stringify({ draftId: id, mode: input.mode }));

    return {
        id,
        accountId: input.accountId,
        mode: input.mode,
        toText: input.toText,
        ccText: input.ccText,
        bccText: input.bccText,
        subject: input.subject,
        body: input.body,
        inReplyTo: input.inReplyTo,
        signingOverride: input.signingOverride,
        attachments: [...input.attachments],
        remoteFolderPath,
        remoteUidValidity,
        remoteUid,
        updatedAt,
    };
}

export function setDraftRemoteLocation(
    draftId: string,
    remoteFolderPath: string | null,
    remoteUidValidity: number | null,
    remoteUid: number | null,
): void {
    const db = getAppDatabase();
    db.runSync(UPDATE_DRAFT_REMOTE_SQL, remoteFolderPath, remoteUidValidity, remoteUid, draftId);
}

export async function syncDraftToImapAsync(
    account: StoredAccount,
    draft: StoredDraft,
    folders: ReadonlyArray<StoredMailFolder>,
): Promise<StoredDraft> {
    const credentials = await getAccountCredentials(account);

    if (credentials === null) {
        throw new Error(`Missing stored credentials for ${account.email}.`);
    }

    const endpoint = {
        host: account.imapHost,
        port: account.imapPort,
        security: account.imapSecurity,
        username: account.imapUsername,
        password: credentials.imapPassword,
    };
    const targetFolder = resolveDraftsFolderPath(account.id, folders);
    const rawMessage = buildDraftRawMessage(account, draft);
    const imap = createTcpImapTransport();

    const previousFolder = draft.remoteFolderPath;
    const previousUid = draft.remoteUid;

    const appendResult = await imap.appendMessage(
        endpoint,
        targetFolder,
        ["\\Draft", "\\Seen"],
        rawMessage,
    );

    // Delete the superseded server draft only after the new APPEND succeeds.
    if (previousFolder !== null && previousUid !== null) {
        try {
            await imap.deleteMessage(endpoint, previousFolder, previousUid, null);
            removeLocalMessage(account.id, previousFolder, previousUid);
        } catch (deleteError: unknown) {
            const details =
                deleteError instanceof Error ? deleteError.message : String(deleteError);
            logWarn(
                "drafts",
                `Failed removing previous remote draft UID ${String(previousUid)}`,
                details,
            );
        }
    }

    if (appendResult.uid !== null) {
        // Server Drafts (mail_messages) is the single source of truth for synced drafts.
        // Insert the header locally so the Drafts list shows it immediately with zero duplicates,
        // and remove any local-only unsynced draft row.
        const parsedTo = parseRecipientAddresses(draft.toText);
        const snippet = draft.body.replace(/\s+/g, " ").trim().slice(0, 140);
        const sizeBytes = new TextEncoder().encode(rawMessage).byteLength;

        upsertFetchedMessages(account.id, targetFolder, [
            {
                uid: appendResult.uid,
                messageId: null,
                fromName: account.label,
                fromAddress: account.email,
                toAddresses: parsedTo.addresses.join(", "),
                subject: draft.subject.trim(),
                snippet,
                dateMs: draft.updatedAt,
                sizeBytes,
                isSeen: true,
                isFlagged: false,
                isAnswered: false,
                isDraft: true,
                hasAttachmentHint: draft.attachments.length > 0,
                inReplyTo: draft.inReplyTo,
                referencesHeader: draft.inReplyTo,
            },
        ]);

        deleteDraft(draft.id);

        logInfo(
            "drafts",
            "Synced draft to IMAP and cleared local duplicate",
            JSON.stringify({
                draftId: draft.id,
                folder: targetFolder,
                uidValidity: appendResult.uidValidity,
                uid: appendResult.uid,
            }),
        );

        return {
            ...draft,
            remoteFolderPath: targetFolder,
            remoteUidValidity: appendResult.uidValidity,
            remoteUid: appendResult.uid,
        };
    }

    // Server did not return APPENDUID; keep local record marked unsynced so user doesn't lose data.
    setDraftRemoteLocation(draft.id, null, null, null);
    logInfo(
        "drafts",
        "Appended draft without APPENDUID response",
        JSON.stringify({
            draftId: draft.id,
            folder: targetFolder,
        }),
    );

    return {
        ...draft,
        remoteFolderPath: null,
        remoteUidValidity: null,
        remoteUid: null,
    };
}

export async function deleteRemoteDraftByUidAsync(
    account: StoredAccount,
    folderPath: string,
    uid: number,
): Promise<void> {
    try {
        const credentials = await getAccountCredentials(account);

        if (credentials === null) {
            return;
        }

        const imap = createTcpImapTransport();
        await imap.deleteMessage(
            {
                host: account.imapHost,
                port: account.imapPort,
                security: account.imapSecurity,
                username: account.imapUsername,
                password: credentials.imapPassword,
            },
            folderPath,
            uid,
            null,
        );
        removeLocalMessage(account.id, folderPath, uid);
        logInfo("drafts", "Deleted remote IMAP draft", JSON.stringify({ folder: folderPath, uid }));
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        logWarn("drafts", `Failed deleting remote draft UID ${String(uid)}`, details);
    }
}

export async function deleteRemoteDraftAsync(
    account: StoredAccount,
    draft: StoredDraft,
): Promise<void> {
    if (draft.remoteFolderPath === null || draft.remoteUid === null) {
        return;
    }

    await deleteRemoteDraftByUidAsync(account, draft.remoteFolderPath, draft.remoteUid);
}

export function deleteDraft(draftId: string): void {
    const db = getAppDatabase();
    db.runSync(DELETE_DRAFT_SQL, draftId);
    logInfo("drafts", "Deleted local draft", JSON.stringify({ draftId }));
}

export function deleteDraftsForAccount(accountId: string): void {
    const db = getAppDatabase();
    db.runSync(DELETE_DRAFTS_FOR_ACCOUNT_SQL, accountId);
}

export const draftsAtom = atom<Array<StoredDraft>>(listDrafts());
