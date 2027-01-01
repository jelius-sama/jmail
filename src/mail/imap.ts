/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { logWarn } from "@/src/utils";

import { openLineSocket } from "@/src/mail/line-socket";
import type { LineSocket } from "@/src/mail/line-socket";
import {
    decodeMimeEncodedWords,
    hasAttachmentContentType,
    parseAddress,
    parseHeaderBlock,
    parseHeaderDate,
} from "@/src/mail/mime-headers";
import type {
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
    MailServerEndpoint,
} from "@/src/mail/transport";

const MAX_UNTAGGED_LINES = 8192;
const FETCH_HEADER_FIELDS = "FROM TO SUBJECT DATE MESSAGE-ID IN-REPLY-TO REFERENCES CONTENT-TYPE";
const HEADER_AND_SNIPPET_FETCH_ITEMS = `UID FLAGS INTERNALDATE RFC822.SIZE BODY.PEEK[HEADER.FIELDS (${FETCH_HEADER_FIELDS})] BODY.PEEK[TEXT]<0.640>`;

interface ImapResponseBlock {
    status: string;
    lines: Array<string>;
}

interface ParsedFetchItem {
    uid: number | null;
    flags: Array<string> | null;
    internalDate: string | null;
    sizeBytes: number | null;
    headersRaw: string | null;
    bodyPreviewRaw: string | null;
    rawMessage: string | null;
}

interface MailboxSelectInfo {
    exists: number;
    uidValidity: number | null;
    uidNext: number | null;
}

interface MailboxStatusCounts {
    messages: number;
    unseen: number;
}

export function quoteImapString(value: string): string {
    const escaped = value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
    return `"${escaped}"`;
}

export function parseAppendUidResponse(status: string): ImapAppendResult {
    // RFC 4315 (UIDPLUS): OK [APPENDUID <uidvalidity> <uid>] ...
    const match = /\[APPENDUID\s+(\d+)\s+(\d+)\]/i.exec(status);

    if (match === null) {
        return { uidValidity: null, uid: null };
    }

    const uidValidity = Number.parseInt(match[1], 10);
    const uid = Number.parseInt(match[2], 10);

    return {
        uidValidity: Number.isNaN(uidValidity) ? null : uidValidity,
        uid: Number.isNaN(uid) ? null : uid,
    };
}

export function assertImapOk(response: string, step: string): void {
    if (!response.startsWith("OK")) {
        throw new Error(`IMAP ${step} failed: ${response}`);
    }
}

function extractLiteralSize(line: string): number | null {
    const match = /\{(\d+)\}$/.exec(line);

    if (match === null) {
        return null;
    }

    const parsed = Number.parseInt(match[1], 10);
    return Number.isNaN(parsed) ? null : parsed;
}

export async function readTaggedResponse(
    socket: LineSocket,
    tag: string,
    step: string,
): Promise<ImapResponseBlock> {
    const prefix = `${tag} `;
    const lines: Array<string> = [];

    for (let i = 0; i < MAX_UNTAGGED_LINES; i += 1) {
        const line = await socket.readLine(step);

        if (line.startsWith(prefix)) {
            return { status: line.slice(prefix.length), lines };
        }

        const literalSize = extractLiteralSize(line);

        if (literalSize !== null) {
            // Consume any literal payload attached to untagged lines so tag framing stays aligned.
            await socket.readUtf8Bytes(literalSize, `${step} literal`);
            const trailer = await socket.readLine(`${step} trailer`);
            lines.push(`${line} ${trailer}`);
        } else {
            lines.push(line);
        }
    }

    throw new Error(`IMAP response for ${tag} exceeded ${String(MAX_UNTAGGED_LINES)} lines.`);
}

function classifyLiteralLabel(beforeLiteral: string): "headers" | "body" | "full" | "other" {
    const bodyMatch = /\bBODY(?:\.PEEK)?\[([^\]]*)\](?:<\d+>)?\s*\{\d+\}$/i.exec(beforeLiteral);

    if (bodyMatch !== null) {
        const section = bodyMatch[1].trim().toUpperCase();

        if (section === "") {
            return "full";
        }

        if (section === "HEADER" || section.startsWith("HEADER.FIELDS")) {
            return "headers";
        }

        if (section === "TEXT" || section === "1" || section.startsWith("1.")) {
            return "body";
        }

        return "other";
    }

    if (/\bRFC822\s*\{\d+\}$/i.test(beforeLiteral)) {
        return "full";
    }

    if (/\bRFC822\.HEADER\s*\{\d+\}$/i.test(beforeLiteral)) {
        return "headers";
    }

    if (/\bRFC822\.TEXT\s*\{\d+\}$/i.test(beforeLiteral)) {
        return "body";
    }

    return "other";
}

async function readFetchResponses(
    socket: LineSocket,
    tag: string,
    step: string,
): Promise<{ status: string; items: Array<ParsedFetchItem> }> {
    const prefix = `${tag} `;
    const items: Array<ParsedFetchItem> = [];

    for (let i = 0; i < MAX_UNTAGGED_LINES; i += 1) {
        const line = await socket.readLine(step);

        if (line.startsWith(prefix)) {
            return { status: line.slice(prefix.length), items };
        }

        if (!line.startsWith("* ") || !/\sFETCH\s*\(/i.test(line)) {
            continue;
        }

        let headersRaw: string | null = null;
        let bodyPreviewRaw: string | null = null;
        let rawMessage: string | null = null;
        let combined = line;
        let currentSegment = line;

        // Handle multiple literals inside a single FETCH response (e.g. headers + body snippet).
        for (let litIdx = 0; litIdx < 8; litIdx += 1) {
            const literalSize = extractLiteralSize(currentSegment);

            if (literalSize === null) {
                break;
            }

            const kind = classifyLiteralLabel(currentSegment);
            const payload = await socket.readUtf8Bytes(literalSize, `${step} literal`);

            if (kind === "headers") {
                headersRaw = payload;
            } else if (kind === "body") {
                bodyPreviewRaw = payload;
            } else if (kind === "full") {
                rawMessage = payload;
            }

            const trailer = await socket.readLine(`${step} trailer`);
            combined = `${combined} ${trailer}`;
            currentSegment = trailer;
        }

        items.push(parseFetchMetadata(combined, headersRaw, bodyPreviewRaw, rawMessage));
    }

    throw new Error(`IMAP FETCH response for ${tag} exceeded ${String(MAX_UNTAGGED_LINES)} lines.`);
}

function parseFetchMetadata(
    metaLine: string,
    headersRaw: string | null,
    bodyPreviewRaw: string | null,
    rawMessage: string | null,
): ParsedFetchItem {
    const uidMatch = /\bUID\s+(\d+)\b/i.exec(metaLine);
    const flagsMatch = /\bFLAGS\s*\(([^)]*)\)/i.exec(metaLine);
    const sizeMatch = /\bRFC822\.SIZE\s+(\d+)\b/i.exec(metaLine);
    const dateMatch = /\bINTERNALDATE\s+"([^"]*)"/i.exec(metaLine);

    const flags: Array<string> | null =
        flagsMatch !== null
            ? flagsMatch[1]
                  .trim()
                  .split(/\s+/)
                  .filter((flag) => flag.length > 0)
            : null;

    return {
        uid: uidMatch !== null ? Number.parseInt(uidMatch[1], 10) : null,
        flags,
        internalDate: dateMatch !== null ? dateMatch[1] : null,
        sizeBytes: sizeMatch !== null ? Number.parseInt(sizeMatch[1], 10) : null,
        headersRaw,
        bodyPreviewRaw,
        rawMessage,
    };
}

function extractSnippetFromBodyPreview(raw: string | null): string {
    if (raw === null || raw.trim().length === 0) {
        return "";
    }

    if (
        raw.includes("-----BEGIN PGP MESSAGE-----") ||
        raw.includes("-----BEGIN PGP SIGNATURE-----")
    ) {
        return "";
    }

    let text = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

    // If multipart preview starts with boundary + MIME headers, jump past the first blank line.
    if (/^\s*--/.test(text)) {
        const headerEnd = text.indexOf("\n\n");

        if (headerEnd === -1) {
            return "";
        }

        text = text.slice(headerEnd + 2);

        // Skip nested boundary headers (e.g. multipart/mixed -> multipart/alternative).
        if (/^\s*--/.test(text)) {
            const nestedEnd = text.indexOf("\n\n");

            if (nestedEnd !== -1) {
                text = text.slice(nestedEnd + 2);
            } else {
                return "";
            }
        }
    }

    // Undo quoted-printable soft line breaks and common encoded spaces/punctuation.
    text = text
        .replace(/=\n/g, "")
        .replace(/=20/g, " ")
        .replace(/=3D/gi, "=")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");

    // Ignore raw base64 blobs with no whitespace.
    const compact = text.replace(/\s+/g, " ").trim();

    if (compact.length >= 60 && /^[A-Za-z0-9+/=]+$/.test(compact.slice(0, 60))) {
        return "";
    }

    return compact.slice(0, 140);
}

function parseFlags(uid: number, flags: Array<string> | null): ImapMessageFlags {
    const lowerFlags = new Set<string>(flags !== null ? flags.map((f) => f.toLowerCase()) : []);

    return {
        uid,
        isSeen: lowerFlags.has("\\seen"),
        isFlagged: lowerFlags.has("\\flagged"),
        isAnswered: lowerFlags.has("\\answered"),
        isDraft: lowerFlags.has("\\draft"),
    };
}

function inferSpecialUse(path: string, displayName: string, flags: Array<string>): ImapSpecialUse {
    const lowerFlags = new Set<string>(flags.map((f) => f.toLowerCase()));

    if (path.toUpperCase() === "INBOX") {
        return "inbox";
    }

    if (lowerFlags.has("\\sent")) {
        return "sent";
    }

    if (lowerFlags.has("\\drafts")) {
        return "drafts";
    }

    if (lowerFlags.has("\\archive") || lowerFlags.has("\\all")) {
        return "archive";
    }

    if (lowerFlags.has("\\junk")) {
        return "spam";
    }

    if (lowerFlags.has("\\trash")) {
        return "trash";
    }

    const lowerName = displayName.trim().toLowerCase();

    if (lowerName === "sent" || lowerName === "sent mail" || lowerName === "sent messages") {
        return "sent";
    }

    if (lowerName === "drafts") {
        return "drafts";
    }

    if (lowerName === "archive" || lowerName === "all mail") {
        return "archive";
    }

    if (lowerName === "spam" || lowerName === "junk" || lowerName === "junk e-mail") {
        return "spam";
    }

    if (lowerName === "trash" || lowerName === "deleted messages" || lowerName === "bin") {
        return "trash";
    }

    return null;
}

function unquoteImapToken(raw: string): string {
    const trimmed = raw.trim();

    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
        return trimmed.slice(1, -1).replaceAll('\\"', '"').replaceAll("\\\\", "\\");
    }

    return trimmed;
}

function computeDisplayName(path: string, delimiter: string | null): string {
    if (path.toUpperCase() === "INBOX") {
        return "Inbox";
    }

    if (delimiter !== null && delimiter.length > 0 && path.includes(delimiter)) {
        const parts = path.split(delimiter);
        const last = parts[parts.length - 1];

        if (last.length > 0) {
            return last;
        }
    }

    return path;
}

function parseListLine(line: string): ImapMailbox | null {
    const match = /^\*\s+LIST\s+\(([^)]*)\)\s+(NIL|"(?:\\.|[^"\\])*")\s+(.+)$/i.exec(line);

    if (match === null) {
        return null;
    }

    const flags = match[1]
        .trim()
        .split(/\s+/)
        .filter((flag) => flag.length > 0);
    const lowerFlags = new Set<string>(flags.map((f) => f.toLowerCase()));
    const rawDelimiter = match[2];
    const delimiter = rawDelimiter.toUpperCase() === "NIL" ? null : unquoteImapToken(rawDelimiter);
    const path = unquoteImapToken(match[3]);

    if (path.length === 0) {
        return null;
    }

    const displayName = computeDisplayName(path, delimiter);
    const specialUse = inferSpecialUse(path, displayName, flags);
    const isSelectable = !lowerFlags.has("\\noselect");

    return {
        path,
        displayName,
        specialUse,
        delimiter,
        isSelectable,
    };
}

function parseSelectInfo(lines: Array<string>): MailboxSelectInfo {
    let exists = 0;
    let uidValidity: number | null = null;
    let uidNext: number | null = null;

    for (const line of lines) {
        const existsMatch = /^\*\s+(\d+)\s+EXISTS\b/i.exec(line);

        if (existsMatch !== null) {
            exists = Number.parseInt(existsMatch[1], 10);
        }

        const uidValidityMatch = /\[UIDVALIDITY\s+(\d+)\]/i.exec(line);

        if (uidValidityMatch !== null) {
            uidValidity = Number.parseInt(uidValidityMatch[1], 10);
        }

        const uidNextMatch = /\[UIDNEXT\s+(\d+)\]/i.exec(line);

        if (uidNextMatch !== null) {
            uidNext = Number.parseInt(uidNextMatch[1], 10);
        }
    }

    return { exists, uidValidity, uidNext };
}

function parseStatusCounts(lines: Array<string>): MailboxStatusCounts | null {
    for (const line of lines) {
        if (!/^\*\s+STATUS\s+/i.test(line)) {
            continue;
        }

        const messagesMatch = /\bMESSAGES\s+(\d+)\b/i.exec(line);
        const unseenMatch = /\bUNSEEN\s+(\d+)\b/i.exec(line);

        if (messagesMatch !== null && unseenMatch !== null) {
            return {
                messages: Number.parseInt(messagesMatch[1], 10),
                unseen: Number.parseInt(unseenMatch[1], 10),
            };
        }
    }

    return null;
}

function toMessageHeader(item: ParsedFetchItem): ImapMessageHeader | null {
    if (item.uid === null) {
        return null;
    }

    const headers = parseHeaderBlock(item.headersRaw !== null ? item.headersRaw : "");
    const rawFrom = headers.get("from");
    const parsedFrom = parseAddress(rawFrom !== undefined ? rawFrom : null);
    const rawTo = headers.get("to");
    const toAddresses = rawTo !== undefined ? decodeMimeEncodedWords(rawTo) : "";
    const rawSubject = headers.get("subject");
    const subject =
        rawSubject !== undefined && rawSubject.trim().length > 0
            ? decodeMimeEncodedWords(rawSubject).trim()
            : "(No subject)";
    const rawDate = headers.get("date");
    const dateMs = parseHeaderDate(rawDate !== undefined ? rawDate : null, item.internalDate);
    const rawMessageId = headers.get("message-id");
    const rawInReplyTo = headers.get("in-reply-to");
    const rawReferences = headers.get("references");
    const rawContentType = headers.get("content-type");
    const flags = parseFlags(item.uid, item.flags);

    return {
        uid: item.uid,
        messageId: rawMessageId !== undefined ? rawMessageId : null,
        fromName: parsedFrom.name,
        fromAddress: parsedFrom.address,
        toAddresses,
        subject,
        snippet: extractSnippetFromBodyPreview(item.bodyPreviewRaw),
        dateMs,
        sizeBytes: item.sizeBytes !== null ? item.sizeBytes : 0,
        isSeen: flags.isSeen,
        isFlagged: flags.isFlagged,
        isAnswered: flags.isAnswered,
        isDraft: flags.isDraft,
        hasAttachmentHint: hasAttachmentContentType(
            rawContentType !== undefined ? rawContentType : null,
        ),
        inReplyTo: rawInReplyTo !== undefined ? rawInReplyTo : null,
        referencesHeader: rawReferences !== undefined ? rawReferences : null,
    };
}

function sortMailboxesForSync(mailboxes: Array<ImapMailbox>): Array<ImapMailbox> {
    const priority: Record<string, number> = {
        inbox: 0,
        sent: 1,
        drafts: 2,
        archive: 3,
        spam: 4,
        trash: 5,
    };

    return [...mailboxes].sort(function compareMailboxes(a, b): number {
        const pa = a.specialUse !== null ? priority[a.specialUse] : 10;
        const pb = b.specialUse !== null ? priority[b.specialUse] : 10;

        if (pa !== pb) {
            return pa - pb;
        }

        return a.displayName.localeCompare(b.displayName);
    });
}

function shouldSyncHeadersForMailbox(mailbox: ImapMailbox): boolean {
    return mailbox.isSelectable && mailbox.specialUse !== null;
}

export async function openAuthenticatedImapSocket(
    endpoint: MailServerEndpoint,
    timeoutMs: number | null,
): Promise<{ socket: LineSocket; nextTag: () => string }> {
    const socket = await openLineSocket(endpoint.host, endpoint.port, endpoint.security, timeoutMs);
    let tagCounter = 1;

    function nextTag(): string {
        const tag = `A${String(tagCounter).padStart(4, "0")}`;
        tagCounter += 1;
        return tag;
    }

    try {
        const greeting = await socket.readLine("greeting");

        if (!greeting.startsWith("* OK") && !greeting.startsWith("* PREAUTH")) {
            throw new Error(`Unexpected IMAP greeting: ${greeting}`);
        }

        if (endpoint.security === "starttls") {
            const startTlsTag = nextTag();
            socket.prepareForStartTls();
            socket.sendLine(`${startTlsTag} STARTTLS`);
            const startTlsResponse = await readTaggedResponse(socket, startTlsTag, "STARTTLS");
            assertImapOk(startTlsResponse.status, "STARTTLS");
            await socket.upgradeToTls(endpoint.host);
        }

        const loginTag = nextTag();
        socket.sendLine(
            `${loginTag} LOGIN ${quoteImapString(endpoint.username)} ${quoteImapString(endpoint.password)}`,
        );
        const loginResponse = await readTaggedResponse(socket, loginTag, "LOGIN");
        assertImapOk(loginResponse.status, "LOGIN");

        return { socket, nextTag };
    } catch (error: unknown) {
        socket.close();
        throw error;
    }
}

function parseSearchUids(lines: Array<string>): Array<number> {
    const uids: Array<number> = [];

    for (const line of lines) {
        const match = /^\*\s+SEARCH\s+(.+)$/i.exec(line);

        if (match === null) {
            continue;
        }

        const rest = match[1].trim();

        if (rest.length === 0) {
            continue;
        }

        for (const token of rest.trim().split(/\s+/)) {
            if (/^\d+$/.test(token)) {
                const parsed = Number.parseInt(token, 10);

                if (parsed > 0) {
                    uids.push(parsed);
                }
            }
        }
    }

    return uids;
}

function hasNonAscii(value: string): boolean {
    for (let i = 0; i < value.length; i += 1) {
        if (value.charCodeAt(i) > 0x7f) {
            return true;
        }
    }

    return false;
}

interface PooledImapSession {
    socket: LineSocket;
    nextTag: () => string;
    selectedMailbox: string | null;
    idleTimer: ReturnType<typeof setTimeout> | null;
    closed: boolean;
}

const SESSION_IDLE_MS = 45000;
const imapSessionPool = new Map<string, PooledImapSession>();
const imapPoolQueues = new Map<string, Promise<void>>();

function getEndpointPoolKey(endpoint: MailServerEndpoint): string {
    return `${endpoint.host}:${String(endpoint.port)}:${endpoint.security}:${endpoint.username}`;
}

function clearSessionTimer(session: PooledImapSession): void {
    if (session.idleTimer !== null) {
        clearTimeout(session.idleTimer);
        session.idleTimer = null;
    }
}

function closeSession(key: string, session: PooledImapSession): void {
    clearSessionTimer(session);

    if (session.closed) {
        return;
    }

    session.closed = true;

    if (imapSessionPool.get(key) === session) {
        imapSessionPool.delete(key);
    }

    try {
        const logoutTag = session.nextTag();
        session.socket.sendLine(`${logoutTag} LOGOUT`);
    } catch {
        // Ignore send errors on an already-closed socket.
    }

    session.socket.close();
}

function scheduleIdleClose(key: string, session: PooledImapSession): void {
    clearSessionTimer(session);
    session.idleTimer = setTimeout(() => {
        closeSession(key, session);
    }, SESSION_IDLE_MS);
}

async function getOrOpenSession(
    endpoint: MailServerEndpoint,
    timeoutMs: number | null,
): Promise<{ key: string; session: PooledImapSession }> {
    const key = getEndpointPoolKey(endpoint);
    const existing = imapSessionPool.get(key);

    if (existing !== undefined && !existing.closed) {
        clearSessionTimer(existing);
        return { key, session: existing };
    }

    const opened = await openAuthenticatedImapSocket(endpoint, timeoutMs);
    const session: PooledImapSession = {
        socket: opened.socket,
        nextTag: opened.nextTag,
        selectedMailbox: null,
        idleTimer: null,
        closed: false,
    };
    imapSessionPool.set(key, session);
    return { key, session };
}

function isPermanentImapError(error: unknown): boolean {
    if (!(error instanceof Error)) {
        return false;
    }

    return error.message.startsWith("IMAP ") && error.message.includes(" failed:");
}

function noopRelease(): void {
    return;
}

async function runPooled<T>(
    endpoint: MailServerEndpoint,
    timeoutMs: number | null,
    work: (session: PooledImapSession) => Promise<T>,
): Promise<T> {
    const key = getEndpointPoolKey(endpoint);
    const previousEntry = imapPoolQueues.get(key);
    const previousQueue = previousEntry !== undefined ? previousEntry : Promise.resolve();

    let releaseQueue: () => void = noopRelease;
    const nextQueue = new Promise<void>((resolve) => {
        releaseQueue = resolve;
    });
    const tail = previousQueue.then(() => nextQueue);
    imapPoolQueues.set(key, tail);

    await previousQueue;

    try {
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const { session } = await getOrOpenSession(endpoint, timeoutMs);

            try {
                const value = await work(session);
                scheduleIdleClose(key, session);
                return value;
            } catch (error: unknown) {
                if (isPermanentImapError(error)) {
                    scheduleIdleClose(key, session);
                    throw error;
                }

                // Stale or dropped socket: discard and reconnect once.
                closeSession(key, session);

                if (attempt === 1) {
                    throw error;
                }
            }
        }

        throw new Error("IMAP session retry exhausted.");
    } finally {
        releaseQueue();

        if (imapPoolQueues.get(key) === tail) {
            imapPoolQueues.delete(key);
        }
    }
}

async function ensureMailboxSelected(
    session: PooledImapSession,
    folderPath: string,
    forceReselect: boolean,
): Promise<MailboxSelectInfo | null> {
    if (!forceReselect && session.selectedMailbox === folderPath) {
        return null;
    }

    const selectTag = session.nextTag();
    session.socket.sendLine(`${selectTag} SELECT ${quoteImapString(folderPath)}`);
    const selectResponse = await readTaggedResponse(
        session.socket,
        selectTag,
        `SELECT ${folderPath}`,
    );
    assertImapOk(selectResponse.status, `SELECT ${folderPath}`);
    session.selectedMailbox = folderPath;
    return parseSelectInfo(selectResponse.lines);
}

async function moveOrCopyDelete(
    session: PooledImapSession,
    fromFolderPath: string,
    uid: number,
    targetFolderPath: string,
): Promise<void> {
    await ensureMailboxSelected(session, fromFolderPath, false);

    const moveTag = session.nextTag();
    session.socket.sendLine(
        `${moveTag} UID MOVE ${String(uid)} ${quoteImapString(targetFolderPath)}`,
    );
    const moveRes = await readTaggedResponse(session.socket, moveTag, "UID MOVE");

    if (moveRes.status.startsWith("OK")) {
        return;
    }

    // Fallback for servers without RFC 6851 MOVE support.
    const copyTag = session.nextTag();
    session.socket.sendLine(
        `${copyTag} UID COPY ${String(uid)} ${quoteImapString(targetFolderPath)}`,
    );
    const copyRes = await readTaggedResponse(session.socket, copyTag, "UID COPY");
    assertImapOk(copyRes.status, "UID COPY");

    const delTag = session.nextTag();
    session.socket.sendLine(`${delTag} UID STORE ${String(uid)} +FLAGS.SILENT (\\Deleted)`);
    const delRes = await readTaggedResponse(session.socket, delTag, "UID STORE +Deleted");
    assertImapOk(delRes.status, "UID STORE +Deleted");

    const expungeTag = session.nextTag();
    session.socket.sendLine(`${expungeTag} UID EXPUNGE ${String(uid)}`);
    const expungeRes = await readTaggedResponse(session.socket, expungeTag, "UID EXPUNGE");

    if (!expungeRes.status.startsWith("OK")) {
        const fallbackTag = session.nextTag();
        session.socket.sendLine(`${fallbackTag} EXPUNGE`);
        const fallbackRes = await readTaggedResponse(session.socket, fallbackTag, "EXPUNGE");
        assertImapOk(fallbackRes.status, "EXPUNGE");
    }
}

export function createTcpImapTransport(): ImapTransport {
    return {
        async verifyConnection(endpoint: MailServerEndpoint): Promise<void> {
            const { socket, nextTag } = await openAuthenticatedImapSocket(endpoint, null);

            try {
                const logoutTag = nextTag();
                socket.sendLine(`${logoutTag} LOGOUT`);
            } finally {
                socket.close();
            }
        },

        syncAccount(
            endpoint: MailServerEndpoint,
            folderStates: ReadonlyArray<ImapFolderSyncState>,
            options: ImapSyncOptions,
        ): Promise<ImapSyncAccountResult> {
            const stateByPath = new Map<string, ImapFolderSyncState>();

            for (const state of folderStates) {
                stateByPath.set(state.path, state);
            }

            return runPooled(endpoint, null, async function runSync(session) {
                const { socket, nextTag } = session;
                const listTag = nextTag();
                socket.sendLine(`${listTag} LIST "" "*"`);
                const listResponse = await readTaggedResponse(socket, listTag, "LIST");
                assertImapOk(listResponse.status, "LIST");

                const mailboxes: Array<ImapMailbox> = [];
                let sawInbox = false;

                for (const line of listResponse.lines) {
                    const parsed = parseListLine(line);

                    if (parsed !== null) {
                        mailboxes.push(parsed);

                        if (parsed.path.toUpperCase() === "INBOX") {
                            sawInbox = true;
                        }
                    }
                }

                if (!sawInbox) {
                    mailboxes.unshift({
                        path: "INBOX",
                        displayName: "Inbox",
                        specialUse: "inbox",
                        delimiter: "/",
                        isSelectable: true,
                    });
                }

                const orderedMailboxes = sortMailboxesForSync(mailboxes);
                const folderResults: Array<ImapFolderSyncResult> = [];

                for (const mailbox of orderedMailboxes) {
                    if (!mailbox.isSelectable) {
                        folderResults.push({
                            mailbox,
                            uidValidity: null,
                            uidNext: null,
                            totalCount: 0,
                            unreadCount: 0,
                            syncedHeaders: false,
                            resetCache: false,
                            fetchedMessages: [],
                            flagUpdates: [],
                            reconciledMinUid: null,
                        });
                        continue;
                    }

                    if (!options.syncHeaders || !shouldSyncHeadersForMailbox(mailbox)) {
                        const statusTag = nextTag();
                        socket.sendLine(
                            `${statusTag} STATUS ${quoteImapString(mailbox.path)} (MESSAGES UNSEEN)`,
                        );
                        const statusResponse = await readTaggedResponse(
                            socket,
                            statusTag,
                            `STATUS ${mailbox.path}`,
                        );
                        const statusCounts = statusResponse.status.startsWith("OK")
                            ? parseStatusCounts(statusResponse.lines)
                            : null;
                        folderResults.push({
                            mailbox,
                            uidValidity: null,
                            uidNext: null,
                            totalCount: statusCounts !== null ? statusCounts.messages : 0,
                            unreadCount: statusCounts !== null ? statusCounts.unseen : 0,
                            syncedHeaders: false,
                            resetCache: false,
                            fetchedMessages: [],
                            flagUpdates: [],
                            reconciledMinUid: null,
                        });
                        continue;
                    }

                    // Select directly without a preceding STATUS call so servers do not
                    // open the mailbox index twice (RFC 3501 §6.3.10).
                    const selectTag = nextTag();
                    socket.sendLine(`${selectTag} SELECT ${quoteImapString(mailbox.path)}`);
                    const selectResponse = await readTaggedResponse(
                        socket,
                        selectTag,
                        `SELECT ${mailbox.path}`,
                    );

                    if (!selectResponse.status.startsWith("OK")) {
                        logWarn(
                            "imap",
                            `Skipping mailbox that failed SELECT: ${mailbox.path}`,
                            selectResponse.status,
                        );
                        folderResults.push({
                            mailbox,
                            uidValidity: null,
                            uidNext: null,
                            totalCount: 0,
                            unreadCount: 0,
                            syncedHeaders: false,
                            resetCache: false,
                            fetchedMessages: [],
                            flagUpdates: [],
                            reconciledMinUid: null,
                        });
                        continue;
                    }

                    session.selectedMailbox = mailbox.path;
                    const selectInfo = parseSelectInfo(selectResponse.lines);
                    const prevState = stateByPath.get(mailbox.path);
                    const hasPrevState = prevState !== undefined;
                    const uidValidityChanged =
                        hasPrevState &&
                        prevState.uidValidity !== null &&
                        selectInfo.uidValidity !== null &&
                        prevState.uidValidity !== selectInfo.uidValidity;
                    const isInitial =
                        !hasPrevState || uidValidityChanged || prevState.maxCachedUid === null;

                    const fetchedMessages: Array<ImapMessageHeader> = [];
                    const flagUpdates: Array<ImapMessageFlags> = [];
                    let reconciledMinUid: number | null = null;
                    let fetchedWholeMailbox = false;

                    if (selectInfo.exists > 0) {
                        if (isInitial) {
                            const startSeq = Math.max(
                                1,
                                selectInfo.exists - options.initialLimit + 1,
                            );
                            fetchedWholeMailbox = startSeq === 1;
                            const fetchTag = nextTag();
                            socket.sendLine(
                                `${fetchTag} FETCH ${String(startSeq)}:${String(selectInfo.exists)} (${HEADER_AND_SNIPPET_FETCH_ITEMS})`,
                            );
                            const fetchRes = await readFetchResponses(
                                socket,
                                fetchTag,
                                `FETCH ${mailbox.path}`,
                            );
                            assertImapOk(fetchRes.status, `FETCH ${mailbox.path}`);

                            for (const item of fetchRes.items) {
                                const header = toMessageHeader(item);

                                if (header !== null) {
                                    fetchedMessages.push(header);
                                }
                            }
                        } else if (prevState.maxCachedUid !== null) {
                            const lastUid = prevState.maxCachedUid;
                            const hasPotentiallyNew =
                                selectInfo.uidNext === null || selectInfo.uidNext > lastUid + 1;

                            if (hasPotentiallyNew) {
                                const newFetchTag = nextTag();
                                socket.sendLine(
                                    `${newFetchTag} UID FETCH ${String(lastUid + 1)}:* (${HEADER_AND_SNIPPET_FETCH_ITEMS})`,
                                );
                                const newFetchRes = await readFetchResponses(
                                    socket,
                                    newFetchTag,
                                    `UID FETCH new ${mailbox.path}`,
                                );

                                if (newFetchRes.status.startsWith("OK")) {
                                    for (const item of newFetchRes.items) {
                                        if (item.uid !== null && item.uid > lastUid) {
                                            const header = toMessageHeader(item);

                                            if (header !== null) {
                                                fetchedMessages.push(header);
                                            }
                                        }
                                    }
                                }
                            }

                            if (prevState.minCachedUid !== null) {
                                const minUid = prevState.minCachedUid;
                                const flagsTag = nextTag();
                                socket.sendLine(
                                    `${flagsTag} UID FETCH ${String(minUid)}:* (UID FLAGS)`,
                                );
                                const flagsRes = await readFetchResponses(
                                    socket,
                                    flagsTag,
                                    `UID FETCH flags ${mailbox.path}`,
                                );

                                if (flagsRes.status.startsWith("OK")) {
                                    reconciledMinUid = minUid;

                                    for (const item of flagsRes.items) {
                                        if (item.uid !== null) {
                                            flagUpdates.push(parseFlags(item.uid, item.flags));
                                        }
                                    }
                                }
                            }
                        }
                    }

                    let unreadCount = 0;

                    if (selectInfo.exists > 0) {
                        if (fetchedWholeMailbox) {
                            for (const msg of fetchedMessages) {
                                if (!msg.isSeen) {
                                    unreadCount += 1;
                                }
                            }
                        } else {
                            const unseenTag = nextTag();
                            socket.sendLine(`${unseenTag} SEARCH UNSEEN`);
                            const unseenRes = await readTaggedResponse(
                                socket,
                                unseenTag,
                                `SEARCH UNSEEN ${mailbox.path}`,
                            );

                            if (unseenRes.status.startsWith("OK")) {
                                unreadCount = parseSearchUids(unseenRes.lines).length;
                            }
                        }
                    }

                    folderResults.push({
                        mailbox,
                        uidValidity: selectInfo.uidValidity,
                        uidNext: selectInfo.uidNext,
                        totalCount: selectInfo.exists,
                        unreadCount,
                        syncedHeaders: true,
                        resetCache: uidValidityChanged,
                        fetchedMessages,
                        flagUpdates,
                        reconciledMinUid,
                    });
                }

                return { folders: folderResults };
            });
        },

        syncFolder(
            endpoint: MailServerEndpoint,
            mailbox: ImapMailbox,
            prevState: ImapFolderSyncState | null,
            initialLimit: number,
        ): Promise<ImapFolderSyncResult> {
            return runPooled(endpoint, null, async function runSyncFolder(session) {
                const { socket, nextTag } = session;
                const selectTag = nextTag();
                socket.sendLine(`${selectTag} SELECT ${quoteImapString(mailbox.path)}`);
                const selectResponse = await readTaggedResponse(
                    socket,
                    selectTag,
                    `SELECT ${mailbox.path}`,
                );
                assertImapOk(selectResponse.status, `SELECT ${mailbox.path}`);

                session.selectedMailbox = mailbox.path;
                const selectInfo = parseSelectInfo(selectResponse.lines);
                const hasPrevState = prevState !== null;
                const uidValidityChanged =
                    hasPrevState &&
                    prevState.uidValidity !== null &&
                    selectInfo.uidValidity !== null &&
                    prevState.uidValidity !== selectInfo.uidValidity;
                const isInitial =
                    !hasPrevState || uidValidityChanged || prevState.maxCachedUid === null;

                const fetchedMessages: Array<ImapMessageHeader> = [];
                const flagUpdates: Array<ImapMessageFlags> = [];
                let reconciledMinUid: number | null = null;
                let fetchedWholeMailbox = false;

                if (selectInfo.exists > 0) {
                    if (isInitial) {
                        const startSeq = Math.max(1, selectInfo.exists - initialLimit + 1);
                        fetchedWholeMailbox = startSeq === 1;
                        const fetchTag = nextTag();
                        socket.sendLine(
                            `${fetchTag} FETCH ${String(startSeq)}:${String(selectInfo.exists)} (${HEADER_AND_SNIPPET_FETCH_ITEMS})`,
                        );
                        const fetchRes = await readFetchResponses(
                            socket,
                            fetchTag,
                            `FETCH ${mailbox.path}`,
                        );
                        assertImapOk(fetchRes.status, `FETCH ${mailbox.path}`);

                        for (const item of fetchRes.items) {
                            const header = toMessageHeader(item);

                            if (header !== null) {
                                fetchedMessages.push(header);
                            }
                        }
                    } else if (prevState.maxCachedUid !== null) {
                        const lastUid = prevState.maxCachedUid;
                        const hasPotentiallyNew =
                            selectInfo.uidNext === null || selectInfo.uidNext > lastUid + 1;

                        if (hasPotentiallyNew) {
                            const newFetchTag = nextTag();
                            socket.sendLine(
                                `${newFetchTag} UID FETCH ${String(lastUid + 1)}:* (${HEADER_AND_SNIPPET_FETCH_ITEMS})`,
                            );
                            const newFetchRes = await readFetchResponses(
                                socket,
                                newFetchTag,
                                `UID FETCH new ${mailbox.path}`,
                            );

                            if (newFetchRes.status.startsWith("OK")) {
                                for (const item of newFetchRes.items) {
                                    if (item.uid !== null && item.uid > lastUid) {
                                        const header = toMessageHeader(item);

                                        if (header !== null) {
                                            fetchedMessages.push(header);
                                        }
                                    }
                                }
                            }
                        }

                        if (prevState.minCachedUid !== null) {
                            const minUid = prevState.minCachedUid;
                            const flagsTag = nextTag();
                            socket.sendLine(
                                `${flagsTag} UID FETCH ${String(minUid)}:* (UID FLAGS)`,
                            );
                            const flagsRes = await readFetchResponses(
                                socket,
                                flagsTag,
                                `UID FETCH flags ${mailbox.path}`,
                            );

                            if (flagsRes.status.startsWith("OK")) {
                                reconciledMinUid = minUid;

                                for (const item of flagsRes.items) {
                                    if (item.uid !== null) {
                                        flagUpdates.push(parseFlags(item.uid, item.flags));
                                    }
                                }
                            }
                        }
                    }
                }

                let unreadCount = 0;

                if (selectInfo.exists > 0) {
                    if (fetchedWholeMailbox) {
                        for (const msg of fetchedMessages) {
                            if (!msg.isSeen) {
                                unreadCount += 1;
                            }
                        }
                    } else {
                        const unseenTag = nextTag();
                        socket.sendLine(`${unseenTag} SEARCH UNSEEN`);
                        const unseenRes = await readTaggedResponse(
                            socket,
                            unseenTag,
                            `SEARCH UNSEEN ${mailbox.path}`,
                        );

                        if (unseenRes.status.startsWith("OK")) {
                            unreadCount = parseSearchUids(unseenRes.lines).length;
                        }
                    }
                }

                return {
                    mailbox,
                    uidValidity: selectInfo.uidValidity,
                    uidNext: selectInfo.uidNext,
                    totalCount: selectInfo.exists,
                    unreadCount,
                    syncedHeaders: true,
                    resetCache: uidValidityChanged,
                    fetchedMessages,
                    flagUpdates,
                    reconciledMinUid,
                };
            });
        },

        fetchOlderMessages(
            endpoint: MailServerEndpoint,
            folderPath: string,
            beforeUid: number | null,
            limit: number,
        ): Promise<ImapOlderMessagesResult> {
            return runPooled(endpoint, null, async function runFetchOlder(session) {
                const { socket, nextTag } = session;
                const selectInfo = await ensureMailboxSelected(session, folderPath, true);
                const exists = selectInfo !== null ? selectInfo.exists : 0;
                const fetchedMessages: Array<ImapMessageHeader> = [];
                let hasMore = false;

                if (exists > 0) {
                    if (beforeUid === null) {
                        const startSeq = Math.max(1, exists - limit + 1);
                        const fetchTag = nextTag();
                        socket.sendLine(
                            `${fetchTag} FETCH ${String(startSeq)}:${String(exists)} (${HEADER_AND_SNIPPET_FETCH_ITEMS})`,
                        );
                        const fetchRes = await readFetchResponses(
                            socket,
                            fetchTag,
                            `FETCH ${folderPath}`,
                        );
                        assertImapOk(fetchRes.status, `FETCH ${folderPath}`);
                        hasMore = startSeq > 1;

                        for (const item of fetchRes.items) {
                            const header = toMessageHeader(item);

                            if (header !== null) {
                                fetchedMessages.push(header);
                            }
                        }
                    } else if (beforeUid > 1) {
                        const searchTag = nextTag();
                        socket.sendLine(`${searchTag} UID SEARCH UID 1:${String(beforeUid - 1)}`);
                        const searchRes = await readTaggedResponse(
                            socket,
                            searchTag,
                            `UID SEARCH older ${folderPath}`,
                        );
                        assertImapOk(searchRes.status, `UID SEARCH older ${folderPath}`);

                        const olderUids = parseSearchUids(searchRes.lines)
                            .filter((uid) => uid < beforeUid)
                            .sort((a, b) => a - b);
                        hasMore = olderUids.length > limit;
                        const targetUids = hasMore
                            ? olderUids.slice(olderUids.length - limit)
                            : olderUids;

                        if (targetUids.length > 0) {
                            const fetchTag = nextTag();
                            socket.sendLine(
                                `${fetchTag} UID FETCH ${targetUids.join(",")} (${HEADER_AND_SNIPPET_FETCH_ITEMS})`,
                            );
                            const fetchRes = await readFetchResponses(
                                socket,
                                fetchTag,
                                `UID FETCH older ${folderPath}`,
                            );
                            assertImapOk(fetchRes.status, `UID FETCH older ${folderPath}`);

                            for (const item of fetchRes.items) {
                                const header = toMessageHeader(item);

                                if (header !== null) {
                                    fetchedMessages.push(header);
                                }
                            }
                        }
                    }
                }

                return {
                    uidValidity: selectInfo !== null ? selectInfo.uidValidity : null,
                    uidNext: selectInfo !== null ? selectInfo.uidNext : null,
                    totalCount: exists,
                    fetchedMessages,
                    hasMore,
                };
            });
        },

        searchFolder(
            endpoint: MailServerEndpoint,
            folderPath: string,
            criteria: string,
            cachedUids: ReadonlySet<number>,
            limit: number,
        ): Promise<ImapFolderSearchResult> {
            return runPooled(endpoint, null, async function runSearch(session) {
                const { socket, nextTag } = session;
                await ensureMailboxSelected(session, folderPath, false);

                let searchRes: ImapResponseBlock | null = null;

                if (hasNonAscii(criteria)) {
                    const utf8Tag = nextTag();
                    socket.sendLine(`${utf8Tag} UID SEARCH CHARSET UTF-8 ${criteria}`);
                    const attempt = await readTaggedResponse(
                        socket,
                        utf8Tag,
                        `UID SEARCH UTF-8 ${folderPath}`,
                    );

                    if (attempt.status.startsWith("OK")) {
                        searchRes = attempt;
                    }
                }

                if (searchRes === null) {
                    const plainTag = nextTag();
                    socket.sendLine(`${plainTag} UID SEARCH ${criteria}`);
                    searchRes = await readTaggedResponse(
                        socket,
                        plainTag,
                        `UID SEARCH ${folderPath}`,
                    );
                    assertImapOk(searchRes.status, `UID SEARCH ${folderPath}`);
                }

                const matchingUids = parseSearchUids(searchRes.lines)
                    .sort((a, b) => b - a)
                    .slice(0, limit);
                const missingUids = matchingUids.filter((uid) => !cachedUids.has(uid));
                const fetchedMessages: Array<ImapMessageHeader> = [];

                if (missingUids.length > 0) {
                    const fetchTag = nextTag();
                    socket.sendLine(
                        `${fetchTag} UID FETCH ${missingUids.join(",")} (${HEADER_AND_SNIPPET_FETCH_ITEMS})`,
                    );
                    const fetchRes = await readFetchResponses(
                        socket,
                        fetchTag,
                        `UID FETCH search ${folderPath}`,
                    );
                    assertImapOk(fetchRes.status, `UID FETCH search ${folderPath}`);

                    for (const item of fetchRes.items) {
                        const header = toMessageHeader(item);

                        if (header !== null) {
                            fetchedMessages.push(header);
                        }
                    }
                }

                return { matchingUids, fetchedMessages };
            });
        },

        fetchMessageRaw(
            endpoint: MailServerEndpoint,
            folderPath: string,
            uid: number,
        ): Promise<string> {
            return runPooled(endpoint, 30000, async function runFetchBody(session) {
                const { socket, nextTag } = session;
                await ensureMailboxSelected(session, folderPath, false);

                const fetchTag = nextTag();
                socket.sendLine(`${fetchTag} UID FETCH ${String(uid)} (BODY.PEEK[])`);
                const fetchRes = await readFetchResponses(
                    socket,
                    fetchTag,
                    `UID FETCH body ${folderPath}`,
                );
                assertImapOk(fetchRes.status, `UID FETCH body ${folderPath}`);

                const matching = fetchRes.items.find((item) => item.rawMessage !== null);

                if (matching === undefined || matching.rawMessage === null) {
                    throw new Error("Server returned an empty message body.");
                }

                return matching.rawMessage;
            });
        },

        setMessageFlags(
            endpoint: MailServerEndpoint,
            folderPath: string,
            uid: number,
            patch: ImapFlagPatch,
        ): Promise<void> {
            return runPooled(endpoint, null, async function runSetFlags(session) {
                const { socket, nextTag } = session;
                await ensureMailboxSelected(session, folderPath, false);

                const toAdd: Array<string> = [];
                const toRemove: Array<string> = [];

                if (patch.seen === true) {
                    toAdd.push("\\Seen");
                } else if (patch.seen === false) {
                    toRemove.push("\\Seen");
                }

                if (patch.flagged === true) {
                    toAdd.push("\\Flagged");
                } else if (patch.flagged === false) {
                    toRemove.push("\\Flagged");
                }

                if (toAdd.length > 0) {
                    const addTag = nextTag();
                    socket.sendLine(
                        `${addTag} UID STORE ${String(uid)} +FLAGS.SILENT (${toAdd.join(" ")})`,
                    );
                    const addRes = await readTaggedResponse(socket, addTag, "UID STORE +FLAGS");
                    assertImapOk(addRes.status, "UID STORE +FLAGS");
                }

                if (toRemove.length > 0) {
                    const removeTag = nextTag();
                    socket.sendLine(
                        `${removeTag} UID STORE ${String(uid)} -FLAGS.SILENT (${toRemove.join(" ")})`,
                    );
                    const removeRes = await readTaggedResponse(
                        socket,
                        removeTag,
                        "UID STORE -FLAGS",
                    );
                    assertImapOk(removeRes.status, "UID STORE -FLAGS");
                }
            });
        },

        moveMessage(
            endpoint: MailServerEndpoint,
            fromFolderPath: string,
            uid: number,
            targetFolderPath: string,
        ): Promise<void> {
            return runPooled(endpoint, null, function runMove(session) {
                return moveOrCopyDelete(session, fromFolderPath, uid, targetFolderPath);
            });
        },

        deleteMessage(
            endpoint: MailServerEndpoint,
            folderPath: string,
            uid: number,
            trashFolderPath: string | null,
        ): Promise<void> {
            return runPooled(endpoint, null, async function runDelete(session) {
                if (trashFolderPath !== null && trashFolderPath !== folderPath) {
                    await moveOrCopyDelete(session, folderPath, uid, trashFolderPath);
                    return;
                }

                await ensureMailboxSelected(session, folderPath, false);

                const delTag = session.nextTag();
                session.socket.sendLine(
                    `${delTag} UID STORE ${String(uid)} +FLAGS.SILENT (\\Deleted)`,
                );
                const delRes = await readTaggedResponse(
                    session.socket,
                    delTag,
                    "UID STORE +Deleted",
                );
                assertImapOk(delRes.status, "UID STORE +Deleted");

                const expungeTag = session.nextTag();
                session.socket.sendLine(`${expungeTag} UID EXPUNGE ${String(uid)}`);
                const expungeRes = await readTaggedResponse(
                    session.socket,
                    expungeTag,
                    "UID EXPUNGE",
                );

                if (!expungeRes.status.startsWith("OK")) {
                    const fallbackTag = session.nextTag();
                    session.socket.sendLine(`${fallbackTag} EXPUNGE`);
                    await readTaggedResponse(session.socket, fallbackTag, "EXPUNGE");
                }
            });
        },

        appendMessage(
            endpoint: MailServerEndpoint,
            folderPath: string,
            flags: ReadonlyArray<string>,
            rawMessage: string,
        ): Promise<ImapAppendResult> {
            return runPooled(endpoint, null, async function runAppend(session) {
                const crlf = rawMessage
                    .replace(/\r\n/g, "\n")
                    .replace(/\r/g, "\n")
                    .replace(/\n/g, "\r\n");
                const normalized = crlf.endsWith("\r\n") ? crlf : `${crlf}\r\n`;
                const byteLength = new TextEncoder().encode(normalized).byteLength;
                const flagClause = flags.length > 0 ? ` (${flags.join(" ")})` : "";
                const tag = session.nextTag();

                session.socket.sendLine(
                    `${tag} APPEND ${quoteImapString(folderPath)}${flagClause} {${String(byteLength)}}`,
                );

                const continuation = await session.socket.readLine("APPEND continuation");

                if (!continuation.startsWith("+")) {
                    throw new Error(`IMAP APPEND failed before literal: ${continuation}`);
                }

                session.socket.sendRaw(`${normalized}\r\n`);
                const response = await readTaggedResponse(session.socket, tag, "APPEND");
                assertImapOk(response.status, "APPEND");
                return parseAppendUidResponse(response.status);
            });
        },
    };
}
