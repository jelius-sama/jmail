/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { randomUUID } from "expo-crypto";
import { atom } from "jotai";

import type { OutgoingAttachment } from "@/src/mail";
import { getAppDatabase, logInfo } from "@/src/utils";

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
    updated_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        updatedAt: row.updatedAt,
    };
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
    const updatedAt = Date.now();
    const db = getAppDatabase();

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
        updatedAt,
    };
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
