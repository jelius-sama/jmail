/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import {
    createTcpImapTransport,
    decodeBase64ToUint8Array,
    decryptPgpEncryptedMessage,
    encodeBytesToBase64,
    hasWebCryptoSubtle,
    inspectPublicKeyBytes,
    lookupWkdKey,
    parseFullEmailMessage,
    verifyPgpSignedContent,
} from "@/src/mail";
import type {
    ImapFlagPatch,
    MailServerEndpoint,
    ParsedEmailContent,
    ParsedPgpSignatureInfo,
    PgpDecryptStatus,
    PgpVerificationResult,
} from "@/src/mail";
import { logError } from "@/src/utils";

import {
    clearAccountPgpPassphrase,
    getAccountCredentials,
    getAccountPgpPassphrase,
    getAccountPgpPrivateKey,
    saveAccountPgpPassphrase,
} from "@/src/state/account";
import {
    clearStoredKeyPassphrase,
    getDecryptedPrivateKeyArmored,
    getPgpKeyByIdOrKeyId,
    getStoredKeyPassphrase,
    saveStoredKeyPassphrase,
} from "@/src/state/pgp-keys";
import { readStoredMailSettings } from "@/src/state/settings";
import type { StoredAccount } from "@/src/state/account";
import {
    getCachedMessageBody,
    getCachedWkdKey,
    listMailFolders,
    listMailMessages,
    removeLocalMessage,
    saveCachedMessageBody,
    saveCachedWkdKey,
    updateLocalMessageFlags,
} from "@/src/state/mail-store";
import type {
    StoredMailFolder,
    StoredMailMessage,
    StoredMessageBody,
    StoredWkdKey,
} from "@/src/state/mail-store";
import { dismissNotificationsForMessageIds } from "@/src/state/notifications";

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

    if (patch.seen === true) {
        dismissNotificationsForMessageIds([message.id]);
    }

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

export async function moveMessageToInboxAction(
    account: StoredAccount,
    folders: ReadonlyArray<StoredMailFolder>,
    message: StoredMailMessage,
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void,
): Promise<string> {
    const inboxFolder = folders.find(
        (folder) =>
            folder.accountId === account.id &&
            (folder.specialUse === "inbox" || folder.path.toUpperCase() === "INBOX"),
    );
    const inboxPath = inboxFolder !== undefined ? inboxFolder.path : "INBOX";
    const inboxName = inboxFolder !== undefined ? inboxFolder.displayName : "Inbox";

    const endpoint = await buildEndpoint(account);
    const transport = createTcpImapTransport();
    await transport.moveMessage(endpoint, message.folderPath, message.uid, inboxPath);
    removeLocalMessage(account.id, message.folderPath, message.uid);
    onCacheUpdated(listMailFolders(), listMailMessages());
    return inboxName;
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

export async function lookupSenderWkdKeyAction(
    email: string,
    forceRefresh: boolean,
): Promise<StoredWkdKey | null> {
    const normalized = email.trim().toLowerCase();

    if (normalized.length === 0 || !normalized.includes("@")) {
        return null;
    }

    if (!forceRefresh) {
        const cached = getCachedWkdKey(normalized);

        if (cached !== null) {
            return cached;
        }
    }

    const result = await lookupWkdKey(normalized, readStoredMailSettings().wkd);

    if (result === null) {
        return null;
    }

    let fingerprint: string | null = null;
    let userIds: Array<string> = [];

    if (hasWebCryptoSubtle()) {
        try {
            const summary = await inspectPublicKeyBytes(result.keyBytes);
            fingerprint = summary.fingerprint;
            userIds = summary.userIds;
        } catch (error: unknown) {
            const details = error instanceof Error ? error.message : String(error);
            logError("wkd", `Failed inspecting WKD key for ${normalized}`, details);
        }
    }

    const stored: StoredWkdKey = {
        email: normalized,
        method: result.method,
        url: result.url,
        keyBase64: encodeBytesToBase64(result.keyBytes),
        fingerprint,
        userIds,
        fetchedAt: Date.now(),
    };
    saveCachedWkdKey(stored);
    return stored;
}

export async function verifyMessagePgpAction(
    senderEmail: string,
    pgpSigned: ParsedPgpSignatureInfo | null,
    forceRefreshWkd: boolean,
): Promise<PgpVerificationResult> {
    if (pgpSigned === null) {
        return {
            status: "unsigned",
            kind: null,
            fingerprint: null,
            keyId: null,
            userIds: [],
            wkdMethod: null,
            wkdUrl: null,
            errorMessage: null,
        };
    }

    const wkdKey = await lookupSenderWkdKeyAction(senderEmail, forceRefreshWkd);

    if (wkdKey === null) {
        return {
            status: "no-key",
            kind: pgpSigned.kind,
            fingerprint: null,
            keyId: null,
            userIds: [],
            wkdMethod: null,
            wkdUrl: null,
            errorMessage: null,
        };
    }

    const keyBytes = decodeBase64ToUint8Array(wkdKey.keyBase64);
    return verifyPgpSignedContent(pgpSigned, keyBytes, wkdKey.method, wkdKey.url);
}

export interface DecryptedMessageResult {
    status: PgpDecryptStatus;
    content: ParsedEmailContent | null;
    verification: PgpVerificationResult | null;
    errorMessage: string | null;
}

export async function decryptMessageAction(
    account: StoredAccount,
    message: StoredMailMessage,
    armoredMessage: string,
    passphrase: string | null,
    rememberPassphrase: boolean,
    forceRefreshWkd: boolean,
): Promise<DecryptedMessageResult> {
    const assignedKey = account.pgpKeyId !== null ? getPgpKeyByIdOrKeyId(account.pgpKeyId) : null;
    const encryptedPrivateKeyArmored =
        assignedKey !== null && assignedKey.hasPrivateKey
            ? await getDecryptedPrivateKeyArmored(assignedKey.id)
            : null;
    const privateKeyArmored =
        encryptedPrivateKeyArmored !== null
            ? encryptedPrivateKeyArmored
            : await getAccountPgpPrivateKey(account.id);

    if (privateKeyArmored === null || privateKeyArmored.trim().length === 0) {
        return {
            status: "missing-key",
            content: null,
            verification: null,
            errorMessage: "No OpenPGP private key is imported for this account.",
        };
    }

    const useNewKeyStore = assignedKey !== null && encryptedPrivateKeyArmored !== null;
    const storedPassphrase =
        passphrase === null
            ? useNewKeyStore
                ? await getStoredKeyPassphrase(assignedKey.id)
                : await getAccountPgpPassphrase(account.id)
            : null;
    const effectivePassphrase = passphrase !== null ? passphrase : storedPassphrase;
    const usedStoredPassphrase = passphrase === null && storedPassphrase !== null;

    const wkdKey = await lookupSenderWkdKeyAction(message.fromAddress, forceRefreshWkd).catch(
        function ignoreWkdError(): null {
            return null;
        },
    );
    const verificationKeyBytes =
        wkdKey !== null ? decodeBase64ToUint8Array(wkdKey.keyBase64) : null;
    const decrypted = await decryptPgpEncryptedMessage(
        armoredMessage,
        privateKeyArmored,
        effectivePassphrase,
        verificationKeyBytes,
        wkdKey !== null ? wkdKey.method : null,
        wkdKey !== null ? wkdKey.url : null,
    );

    if (decrypted.status !== "decrypted" || decrypted.plaintext === null) {
        if (usedStoredPassphrase && decrypted.status === "needs-passphrase") {
            if (useNewKeyStore) {
                await clearStoredKeyPassphrase(assignedKey.id);
            } else {
                await clearAccountPgpPassphrase(account.id);
            }
        }

        return {
            status: decrypted.status,
            content: null,
            verification: null,
            errorMessage: decrypted.errorMessage,
        };
    }

    if (rememberPassphrase && passphrase !== null && passphrase.length > 0) {
        if (useNewKeyStore) {
            await saveStoredKeyPassphrase(assignedKey.id, passphrase);
        } else {
            await saveAccountPgpPassphrase(account.id, passphrase);
        }
    }

    const content = await parseFullEmailMessage(decrypted.plaintext);
    let verification = decrypted.verification;

    if (content.pgpSigned !== null) {
        verification = await verifyMessagePgpAction(
            message.fromAddress,
            content.pgpSigned,
            forceRefreshWkd,
        );
    }

    return {
        status: "decrypted",
        content,
        verification,
        errorMessage: null,
    };
}
