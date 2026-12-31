/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export { colorizePlainTextEmail } from "./colorize";
export type { ColorizedLine, ColorizedLineKind } from "./colorize";
export { createTcpImapTransport } from "./imap";
export { openLineSocket } from "./line-socket";
export type { LineSocket } from "./line-socket";
export {
    decodeMimeEncodedWords,
    hasAttachmentContentType,
    parseAddress,
    parseHeaderBlock,
    parseHeaderDate,
} from "./mime-headers";
export type { ParsedAddress } from "./mime-headers";
export { createTcpSmtpTransport } from "./smtp";
export {
    createUnavailableImapTransport,
    createUnavailableSmtpTransport,
    formatMailSecurity,
    inferMailSecurity,
    TransportUnavailableError,
} from "./transport";
export type {
    ImapFolderSyncResult,
    ImapFolderSyncState,
    ImapMailbox,
    ImapMessageFlags,
    ImapMessageHeader,
    ImapSpecialUse,
    ImapSyncAccountResult,
    ImapSyncOptions,
    ImapTransport,
    MailSecurity,
    MailServerEndpoint,
    SmtpTransport,
} from "./transport";
export { buildWkdLookupUrls, encodeZBase32, lookupWkdKey } from "./wkd";
export type { WkdLookupMethod, WkdLookupResult, WkdLookupUrls } from "./wkd";
