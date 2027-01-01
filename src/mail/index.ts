/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export { parseCalendarEvent } from "./calendar";
export type { CalendarEvent } from "./calendar";
export { colorizePlainTextEmail } from "./colorize";
export type { ColorizedLine, ColorizedLineKind } from "./colorize";
export {
    buildSandboxedEmailDocument,
    detectRemoteImagesInHtml,
    sanitizeEmailHtml,
    stripHtmlToPlainText,
} from "./html-email";
export type { HtmlEmailRenderOptions } from "./html-email";
export { createTcpImapTransport } from "./imap";
export { startImapIdleWatcher } from "./imap-idle";
export type { ImapIdleCallbacks, ImapIdleHandle } from "./imap-idle";
export { openLineSocket } from "./line-socket";
export type { LineSocket } from "./line-socket";
export {
    assembleRfc5322Message,
    buildMimeContentEntity,
    buildPublicKeyAttachment,
    encodeHeaderValue,
    formatRfc5322Date,
    generateMessageId,
    parseRecipientAddresses,
    wrapBase64,
    wrapPgpEncryptedEntity,
    wrapPgpSignedEntity,
} from "./mime-builder";
export type { BuiltMimeEntity, ComposeHeaderInput, OutgoingAttachment } from "./mime-builder";
export {
    decodeMimeEncodedWords,
    hasAttachmentContentType,
    parseAddress,
    parseHeaderBlock,
    parseHeaderDate,
} from "./mime-headers";
export type { ParsedAddress } from "./mime-headers";
export {
    detectPgpEncryptedInMessage,
    isPgpControlAttachment,
    parseFullEmailMessage,
} from "./mime-parser";
export type {
    DetectedPgpEncryption,
    ParsedAttachment,
    ParsedEmailContent,
    ParsedPgpSignatureInfo,
} from "./mime-parser";
export {
    decodeBase64ToUint8Array,
    decryptPgpEncryptedMessage,
    encodeBytesToBase64,
    encryptPgpMimeContent,
    formatFingerprint,
    hasWebCryptoSubtle,
    inspectPgpKeyInput,
    inspectPublicKeyBytes,
    signPgpMimeContent,
    verifyPgpSignedContent,
    verifyPrivateKeyPassphrase,
} from "./pgp";
export type {
    InspectedPgpKey,
    ParsedKeyDetails,
    ParsedPublicKeySummary,
    PgpDecryptResult,
    PgpDecryptStatus,
    PgpOutgoingResult,
    PgpVerificationResult,
    PgpVerificationStatus,
    RecipientPublicKeyInput,
} from "./pgp";
export {
    buildImapSearchCriteria,
    hasActiveSearchTerms,
    matchesMailSearch,
    parseMailSearchQuery,
} from "./search";
export type {
    MailSearchField,
    MailSearchTerm,
    ParsedMailSearchQuery,
    SearchableMailMessage,
} from "./search";
export { createTcpSmtpTransport } from "./smtp";
export { findThreadMessagesForId, groupMessagesIntoThreads } from "./threads";
export type { MailThread, ThreadableMessage } from "./threads";
export {
    createUnavailableImapTransport,
    createUnavailableSmtpTransport,
    formatMailSecurity,
    inferMailSecurity,
    TransportUnavailableError,
} from "./transport";
export type {
    ImapAppendResult,
    ImapFlagPatch,
    ImapFolderSearchResult,
    ImapFolderSyncResult,
    ImapFolderSyncState,
    ImapMailbox,
    ImapMessageFlags,
    ImapMessageHeader,
    ImapOlderMessagesResult,
    ImapSpecialUse,
    ImapSyncAccountResult,
    ImapSyncOptions,
    ImapTransport,
    MailSecurity,
    MailServerEndpoint,
    SmtpOutgoingMessage,
    SmtpTransport,
} from "./transport";
export { buildWkdLookupUrls, encodeZBase32, lookupWkdKey } from "./wkd";
export type { WkdLookupMethod, WkdLookupOptions, WkdLookupResult, WkdLookupUrls } from "./wkd";
