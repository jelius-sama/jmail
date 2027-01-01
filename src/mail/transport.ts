/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export type MailSecurity = "ssl-tls" | "starttls" | "none";

export type ImapSpecialUse = "inbox" | "sent" | "drafts" | "archive" | "spam" | "trash" | null;

export interface ImapMailbox {
    path: string;
    displayName: string;
    specialUse: ImapSpecialUse;
    delimiter: string | null;
    isSelectable: boolean;
}

export interface ImapFolderSyncState {
    path: string;
    uidValidity: number | null;
    minCachedUid: number | null;
    maxCachedUid: number | null;
}

export interface ImapMessageHeader {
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

export interface ImapMessageFlags {
    uid: number;
    isSeen: boolean;
    isFlagged: boolean;
    isAnswered: boolean;
    isDraft: boolean;
}

export interface ImapFolderSyncResult {
    mailbox: ImapMailbox;
    uidValidity: number | null;
    uidNext: number | null;
    totalCount: number;
    unreadCount: number;
    syncedHeaders: boolean;
    resetCache: boolean;
    fetchedMessages: Array<ImapMessageHeader>;
    flagUpdates: Array<ImapMessageFlags>;
    reconciledMinUid: number | null;
}

export interface ImapSyncOptions {
    initialLimit: number;
    syncHeaders: boolean;
}

export interface ImapSyncAccountResult {
    folders: Array<ImapFolderSyncResult>;
}

export interface ImapOlderMessagesResult {
    uidValidity: number | null;
    uidNext: number | null;
    totalCount: number;
    fetchedMessages: Array<ImapMessageHeader>;
    hasMore: boolean;
}

export interface ImapFolderSearchResult {
    matchingUids: Array<number>;
    fetchedMessages: Array<ImapMessageHeader>;
}

export interface ImapFlagPatch {
    seen: boolean | null;
    flagged: boolean | null;
}

export interface ImapAppendResult {
    uidValidity: number | null;
    uid: number | null;
}

export interface SmtpOutgoingMessage {
    from: string;
    recipients: ReadonlyArray<string>;
    rawMessage: string;
}

export function inferMailSecurity(protocol: "IMAP" | "SMTP", port: number): MailSecurity {
    if (protocol === "IMAP") {
        if (port === 143) {
            return "starttls";
        }

        return "ssl-tls";
    }

    if (port === 587 || port === 25) {
        return "starttls";
    }

    return "ssl-tls";
}

export function formatMailSecurity(security: MailSecurity): string {
    if (security === "ssl-tls") {
        return "SSL/TLS";
    }

    if (security === "starttls") {
        return "STARTTLS";
    }

    return "None";
}

export interface MailServerEndpoint {
    host: string;
    port: number;
    security: MailSecurity;
    username: string;
    password: string;
}

export interface ImapTransport {
    verifyConnection: (endpoint: MailServerEndpoint) => Promise<void>;
    syncAccount: (
        endpoint: MailServerEndpoint,
        folderStates: ReadonlyArray<ImapFolderSyncState>,
        options: ImapSyncOptions,
    ) => Promise<ImapSyncAccountResult>;
    syncFolder: (
        endpoint: MailServerEndpoint,
        mailbox: ImapMailbox,
        prevState: ImapFolderSyncState | null,
        initialLimit: number,
    ) => Promise<ImapFolderSyncResult>;
    fetchOlderMessages: (
        endpoint: MailServerEndpoint,
        folderPath: string,
        beforeUid: number | null,
        limit: number,
    ) => Promise<ImapOlderMessagesResult>;
    searchFolder: (
        endpoint: MailServerEndpoint,
        folderPath: string,
        criteria: string,
        cachedUids: ReadonlySet<number>,
        limit: number,
    ) => Promise<ImapFolderSearchResult>;
    fetchMessageRaw: (
        endpoint: MailServerEndpoint,
        folderPath: string,
        uid: number,
    ) => Promise<string>;
    setMessageFlags: (
        endpoint: MailServerEndpoint,
        folderPath: string,
        uid: number,
        patch: ImapFlagPatch,
    ) => Promise<void>;
    moveMessage: (
        endpoint: MailServerEndpoint,
        fromFolderPath: string,
        uid: number,
        targetFolderPath: string,
    ) => Promise<void>;
    deleteMessage: (
        endpoint: MailServerEndpoint,
        folderPath: string,
        uid: number,
        trashFolderPath: string | null,
    ) => Promise<void>;
    appendMessage: (
        endpoint: MailServerEndpoint,
        folderPath: string,
        flags: ReadonlyArray<string>,
        rawMessage: string,
    ) => Promise<ImapAppendResult>;
}

export interface SmtpTransport {
    verifyConnection: (endpoint: MailServerEndpoint) => Promise<void>;
    sendMessage: (endpoint: MailServerEndpoint, message: SmtpOutgoingMessage) => Promise<void>;
}

export class TransportUnavailableError extends Error {
    public constructor(protocol: "IMAP" | "SMTP") {
        super(
            `Live ${protocol} connections require raw TCP/TLS sockets, which are not bundled in Expo Go. Switch to a development build or native CI build to enable direct ${protocol}.`,
        );
        this.name = "TransportUnavailableError";
    }
}

export function createUnavailableImapTransport(): ImapTransport {
    return {
        verifyConnection(): Promise<void> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
        syncAccount(): Promise<ImapSyncAccountResult> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
        syncFolder(): Promise<ImapFolderSyncResult> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
        fetchOlderMessages(): Promise<ImapOlderMessagesResult> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
        searchFolder(): Promise<ImapFolderSearchResult> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
        fetchMessageRaw(): Promise<string> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
        setMessageFlags(): Promise<void> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
        moveMessage(): Promise<void> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
        deleteMessage(): Promise<void> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
        appendMessage(): Promise<ImapAppendResult> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
    };
}

export function createUnavailableSmtpTransport(): SmtpTransport {
    return {
        verifyConnection(): Promise<void> {
            return Promise.reject(new TransportUnavailableError("SMTP"));
        },
        sendMessage(): Promise<void> {
            return Promise.reject(new TransportUnavailableError("SMTP"));
        },
    };
}
