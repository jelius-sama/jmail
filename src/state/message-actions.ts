/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { createTcpImapTransport, parseFullEmailMessage } from "@/src/mail";
import type { ImapFlagPatch, MailServerEndpoint } from "@/src/mail";
import { logError } from "@/src/utils";

import { getAccountCredentials } from "./account";
import type { StoredAccount } from "./account";
import {
    getCachedMessageBody,
    listMailFolders,
    listMailMessages,
    removeLocalMessage,
    saveCachedMessageBody,
    updateLocalMessageFlags,
} from "./mail-store";
import type { StoredMailFolder, StoredMailMessage, StoredMessageBody } from "./mail-store";

async function buildEndpoint(account: StoredAccount): Promise<MailServerEndpoint> {
    const credentials = await getAccountCredentials(account);

    if (credentials === null) {
        throw new Error(`Missing stored credentials for ${account.email}.`);
    }

    return {
        host: account.imapHost,
        port: account.imapPort,
        security: account.imapSecurity,
        username: account.imapUsername,
        password: credentials.imapPassword,
    };
}

export async function loadMessageBody(
    account: StoredAccount,
    message: StoredMailMessage,
    forceRefresh: boolean,
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void,
): Promise<StoredMessageBody> {
    if (!forceRefresh) {
        const cached = getCachedMessageBody(message.id);

        if (cached !== null) {
            return cached;
        }
    }

    const endpoint = await buildEndpoint(account);
    const transport = createTcpImapTransport();
    const rawMessage = await transport.fetchMessageRaw(endpoint, message.folderPath, message.uid);
    const parsed = await parseFullEmailMessage(rawMessage);
    const stored = saveCachedMessageBody(message.id, parsed, Date.now());
    onCacheUpdated(listMailFolders(), listMailMessages());
    return stored;
}

export async function setMessageFlagsAction(
    account: StoredAccount,
    message: StoredMailMessage,
    patch: ImapFlagPatch,
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void,
): Promise<void> {
    const previous: ImapFlagPatch = {
        seen: patch.seen !== null ? message.isSeen : null,
        flagged: patch.flagged !== null ? message.isFlagged : null,
    };

    updateLocalMessageFlags(account.id, message.folderPath, message.uid, patch);
    onCacheUpdated(listMailFolders(), listMailMessages());

    try {
        const endpoint = await buildEndpoint(account);
        const transport = createTcpImapTransport();
        await transport.setMessageFlags(endpoint, message.folderPath, message.uid, patch);
    } catch (error: unknown) {
        updateLocalMessageFlags(account.id, message.folderPath, message.uid, previous);
        onCacheUpdated(listMailFolders(), listMailMessages());
        const details = error instanceof Error ? error.message : String(error);
        logError("mail", "Failed updating message flags on IMAP", details);
        throw error;
    }
}

export async function archiveMessageAction(
    account: StoredAccount,
    folders: ReadonlyArray<StoredMailFolder>,
    message: StoredMailMessage,
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void,
): Promise<string> {
    const archiveFolder = folders.find(
        (folder) => folder.accountId === account.id && folder.specialUse === "archive",
    );

    if (archiveFolder === undefined) {
        throw new Error("No Archive folder was found for this account.");
    }

    const endpoint = await buildEndpoint(account);
    const transport = createTcpImapTransport();
    await transport.moveMessage(endpoint, message.folderPath, message.uid, archiveFolder.path);
    removeLocalMessage(account.id, message.folderPath, message.uid);
    onCacheUpdated(listMailFolders(), listMailMessages());
    return archiveFolder.displayName;
}

export async function deleteMessageAction(
    account: StoredAccount,
    folders: ReadonlyArray<StoredMailFolder>,
    message: StoredMailMessage,
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void,
): Promise<boolean> {
    const trashFolder = folders.find(
        (folder) => folder.accountId === account.id && folder.specialUse === "trash",
    );
    const trashPath = trashFolder !== undefined ? trashFolder.path : null;
    const movedToTrash = trashPath !== null && trashPath !== message.folderPath;

    const endpoint = await buildEndpoint(account);
    const transport = createTcpImapTransport();
    await transport.deleteMessage(endpoint, message.folderPath, message.uid, trashPath);
    removeLocalMessage(account.id, message.folderPath, message.uid);
    onCacheUpdated(listMailFolders(), listMailMessages());
    return movedToTrash;
}
