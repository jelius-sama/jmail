/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export { parseCalendarEvent } from "@/src/mail/calendar";
export type { CalendarEvent } from "@/src/mail/calendar";
export { colorizePlainTextEmail } from "@/src/mail/colorize";
export type { ColorizedLine, ColorizedLineKind } from "@/src/mail/colorize";
export {
    buildSandboxedEmailDocument,
    detectRemoteImagesInHtml,
    sanitizeEmailHtml,
    stripHtmlToPlainText,
} from "@/src/mail/html-email";
export type { HtmlEmailRenderOptions } from "@/src/mail/html-email";
export { createTcpImapTransport } from "@/src/mail/imap";
export { startImapIdleWatcher } from "@/src/mail/imap-idle";
export type { ImapIdleCallbacks, ImapIdleHandle } from "@/src/mail/imap-idle";
export { openLineSocket } from "@/src/mail/line-socket";
export type { LineSocket } from "@/src/mail/line-socket";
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
} from "@/src/mail/mime-builder";
export type {
    BuiltMimeEntity,
    ComposeHeaderInput,
    OutgoingAttachment,
} from "@/src/mail/mime-builder";
export {
    decodeMimeEncodedWords,
    hasAttachmentContentType,
    parseAddress,
    parseHeaderBlock,
    parseHeaderDate,
} from "@/src/mail/mime-headers";
export type { ParsedAddress } from "@/src/mail/mime-headers";
export {
    detectPgpEncryptedInMessage,
    isPgpControlAttachment,
    parseFullEmailMessage,
} from "@/src/mail/mime-parser";
export type {
    DetectedPgpEncryption,
    ParsedAttachment,
    ParsedEmailContent,
    ParsedPgpSignatureInfo,
} from "@/src/mail/mime-parser";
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
} from "@/src/mail/pgp";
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
} from "@/src/mail/pgp";
export {
    buildImapSearchCriteria,
    hasActiveSearchTerms,
    matchesMailSearch,
    parseMailSearchQuery,
} from "@/src/mail/search";
export type {
    MailSearchField,
    MailSearchTerm,
    ParsedMailSearchQuery,
    SearchableMailMessage,
} from "@/src/mail/search";
export { createTcpSmtpTransport } from "@/src/mail/smtp";
export { findThreadMessagesForId, groupMessagesIntoThreads } from "@/src/mail/threads";
export type { MailThread, ThreadableMessage } from "@/src/mail/threads";
export {
    createUnavailableImapTransport,
    createUnavailableSmtpTransport,
    formatMailSecurity,
    inferMailSecurity,
    TransportUnavailableError,
} from "@/src/mail/transport";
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
} from "@/src/mail/transport";
export { buildWkdLookupUrls, encodeZBase32, lookupWkdKey } from "@/src/mail/wkd";
export type {
    WkdLookupMethod,
    WkdLookupOptions,
    WkdLookupResult,
    WkdLookupUrls,
} from "@/src/mail/wkd";
