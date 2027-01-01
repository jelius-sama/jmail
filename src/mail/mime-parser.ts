/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import PostalMime from "postal-mime";
import type { Address, Attachment } from "postal-mime";

import { parseCalendarEvent } from "@/src/mail/calendar";
import type { CalendarEvent } from "@/src/mail/calendar";
import { detectRemoteImagesInHtml, stripHtmlToPlainText } from "@/src/mail/html-email";
import { decodeMimeEncodedWords } from "@/src/mail/mime-headers";

export interface ParsedAttachment {
    id: string;
    filename: string;
    mimeType: string;
    sizeBytes: number;
    contentId: string | null;
    isInline: boolean;
    contentBase64: string;
}

export interface ParsedPgpSignatureInfo {
    kind: "inline" | "mime";
    signedText: string;
    signatureArmored: string | null;
}

export interface DetectedPgpEncryption {
    kind: "inline" | "mime";
    armoredMessage: string;
}

export interface ParsedEmailContent {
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
    messageIdHeader: string | null;
    subjectHeader: string;
}

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const MAX_SNIPPET_LENGTH = 140;

function bytesToBase64(bytes: Uint8Array): string {
    let result = "";
    let i = 0;

    while (i < bytes.length) {
        const b1 = bytes[i];
        const hasB2 = i + 1 < bytes.length;
        const hasB3 = i + 2 < bytes.length;
        const b2 = hasB2 ? bytes[i + 1] : 0;
        const b3 = hasB3 ? bytes[i + 2] : 0;

        const triplet = (b1 << 16) | (b2 << 8) | b3;
        result += BASE64_CHARS.charAt((triplet >> 18) & 0x3f);
        result += BASE64_CHARS.charAt((triplet >> 12) & 0x3f);
        result += hasB2 ? BASE64_CHARS.charAt((triplet >> 6) & 0x3f) : "=";
        result += hasB3 ? BASE64_CHARS.charAt(triplet & 0x3f) : "=";
        i += 3;
    }

    return result;
}

function attachmentToBytes(content: Attachment["content"]): Uint8Array {
    if (typeof content === "string") {
        const encoder = new TextEncoder();
        return encoder.encode(content);
    }

    if (content instanceof Uint8Array) {
        return content;
    }

    return new Uint8Array(content);
}

function bytesToUtf8(bytes: Uint8Array): string {
    if (typeof TextDecoder !== "undefined") {
        try {
            return new TextDecoder("utf-8").decode(bytes);
        } catch {
            // Fall through to simple ASCII/Latin-1 decoding.
        }
    }

    let out = "";

    for (let i = 0; i < bytes.length; i += 1) {
        out += String.fromCharCode(bytes[i]);
    }

    return out;
}

function formatAddressList(addresses: ReadonlyArray<Address> | undefined): string {
    if (addresses === undefined || addresses.length === 0) {
        return "";
    }

    const formatted: Array<string> = [];

    for (const entry of addresses) {
        if ("group" in entry) {
            const members = formatAddressList(entry.group);
            formatted.push(members.length > 0 ? `${entry.name}: ${members}` : entry.name);
        } else {
            const addr = entry.address;

            if (entry.name.trim().length > 0 && addr.length > 0) {
                formatted.push(`${entry.name} <${addr}>`);
            } else if (addr.length > 0) {
                formatted.push(addr);
            } else {
                formatted.push(entry.name);
            }
        }
    }

    return formatted.join(", ");
}

function buildSnippet(textBody: string | null, htmlBody: string | null): string {
    const source =
        textBody !== null && textBody.trim().length > 0
            ? textBody
            : htmlBody !== null
              ? stripHtmlToPlainText(htmlBody)
              : "";
    const collapsed = source.replace(/\s+/g, " ").trim();

    if (collapsed.length <= MAX_SNIPPET_LENGTH) {
        return collapsed;
    }

    return `${collapsed.slice(0, MAX_SNIPPET_LENGTH - 1)}…`;
}

function extractInlinePgpSigned(textBody: string): ParsedPgpSignatureInfo | null {
    const marker = "-----BEGIN PGP SIGNED MESSAGE-----";
    const sigMarker = "-----BEGIN PGP SIGNATURE-----";
    const endMarker = "-----END PGP SIGNATURE-----";

    if (!textBody.includes(marker) || !textBody.includes(sigMarker)) {
        return null;
    }

    const startIndex = textBody.indexOf(marker);
    const endIndex = textBody.indexOf(endMarker, startIndex);

    if (endIndex === -1) {
        return null;
    }

    const signedBlock = textBody.slice(startIndex, endIndex + endMarker.length);
    return {
        kind: "inline",
        signedText: signedBlock,
        signatureArmored: null,
    };
}

function extractMultipartSignedInfo(rawMessage: string): ParsedPgpSignatureInfo | null {
    const headerEnd = rawMessage.search(/\r?\n\r?\n/);

    if (headerEnd === -1) {
        return null;
    }

    const headers = rawMessage.slice(0, headerEnd);

    if (!/content-type:\s*multipart\/signed/i.test(headers)) {
        return null;
    }

    if (!/protocol=["']?application\/pgp-signature["']?/i.test(headers)) {
        return null;
    }

    const quotedBoundary = /boundary="([^"]+)"/i.exec(headers);
    const bareBoundary = /boundary=([^\s;]+)/i.exec(headers);
    const boundary =
        quotedBoundary !== null
            ? quotedBoundary[1]
            : bareBoundary !== null
              ? bareBoundary[1]
              : null;

    if (boundary === null) {
        return null;
    }
    const body = rawMessage.slice(headerEnd).replace(/^\r?\n\r?\n/, "");
    const delimiter = `--${boundary}`;
    const rawParts = body.split(delimiter);

    // rawParts[0] is preamble, rawParts[1] is signed entity, rawParts[2] is signature part.
    if (rawParts.length < 3) {
        return null;
    }

    const firstPart = rawParts[1].replace(/^\r?\n/, "").replace(/\r?\n$/, "");
    const sigPart = rawParts[2];
    const sigStart = sigPart.indexOf("-----BEGIN PGP SIGNATURE-----");
    const sigEnd = sigPart.indexOf("-----END PGP SIGNATURE-----");

    if (sigStart === -1 || sigEnd === -1) {
        return null;
    }

    const signatureArmored = sigPart
        .slice(sigStart, sigEnd + "-----END PGP SIGNATURE-----".length)
        .trim();

    return {
        kind: "mime",
        signedText: firstPart,
        signatureArmored,
    };
}

function decodeBase64ToAsciiUtf8(input: string): string {
    const cleaned = input.replace(/[\r\n\s=]+/g, "");
    const bytes: Array<number> = [];
    let buffer = 0;
    let bits = 0;

    for (let i = 0; i < cleaned.length; i += 1) {
        const value = BASE64_CHARS.indexOf(cleaned.charAt(i));

        if (value === -1) {
            continue;
        }

        buffer = (buffer << 6) | value;
        bits += 6;

        if (bits >= 8) {
            bits -= 8;
            bytes.push((buffer >> bits) & 0xff);
        }
    }

    return bytesToUtf8(new Uint8Array(bytes));
}

function extractArmoredPgpBlock(text: string): string | null {
    const beginMarker = "-----BEGIN PGP MESSAGE-----";
    const endMarker = "-----END PGP MESSAGE-----";
    const startIndex = text.indexOf(beginMarker);

    if (startIndex === -1) {
        return null;
    }

    const endIndex = text.indexOf(endMarker, startIndex);

    if (endIndex === -1) {
        return null;
    }

    return text.slice(startIndex, endIndex + endMarker.length).trim();
}

export function detectPgpEncryptedInMessage(
    attachments: ReadonlyArray<ParsedAttachment>,
    textBody: string | null,
): DetectedPgpEncryption | null {
    const hasControlPart = attachments.some(
        (att) => att.mimeType.trim().toLowerCase() === "application/pgp-encrypted",
    );

    for (const att of attachments) {
        const mimeType = att.mimeType.trim().toLowerCase();

        if (mimeType === "application/pgp-encrypted") {
            continue;
        }

        if (hasControlPart || mimeType === "application/octet-stream" || mimeType.includes("pgp")) {
            const decoded = decodeBase64ToAsciiUtf8(att.contentBase64);
            const armored = extractArmoredPgpBlock(decoded);

            if (armored !== null) {
                return {
                    kind: hasControlPart ? "mime" : "inline",
                    armoredMessage: armored,
                };
            }
        }
    }

    if (textBody !== null) {
        const armored = extractArmoredPgpBlock(textBody);

        if (armored !== null) {
            return {
                kind: "inline",
                armoredMessage: armored,
            };
        }
    }

    return null;
}

export function isPgpControlAttachment(attachment: ParsedAttachment): boolean {
    return attachment.mimeType.trim().toLowerCase() === "application/pgp-encrypted";
}

function formatDeliveryStatus(rawText: string): string {
    return rawText.trim();
}

export async function parseFullEmailMessage(rawMessage: string): Promise<ParsedEmailContent> {
    const parser = new PostalMime();
    const parsed = await parser.parse(rawMessage);

    const textBody =
        parsed.text !== undefined && parsed.text.length > 0
            ? decodeMimeEncodedWords(parsed.text)
            : null;
    const htmlBody = parsed.html !== undefined && parsed.html.length > 0 ? parsed.html : null;

    const attachments: Array<ParsedAttachment> = [];
    const inlineCidDataUrls: Record<string, string> = {};
    let calendarEvent: CalendarEvent | null = null;
    let deliveryStatus: string | null = null;
    let rfc822Summary: string | null = null;

    parsed.attachments.forEach(function processAttachment(att, index): void {
        const bytes = attachmentToBytes(att.content);
        const mimeType = att.mimeType.trim().toLowerCase();
        const rawCid =
            att.contentId !== undefined ? att.contentId.trim().replace(/^<|>$/g, "") : null;
        const isInline = att.disposition === "inline" && rawCid !== null && rawCid.length > 0;
        const contentBase64 = bytesToBase64(bytes);

        if (mimeType === "text/calendar" && calendarEvent === null) {
            calendarEvent = parseCalendarEvent(bytesToUtf8(bytes));
        }

        if (mimeType === "message/delivery-status" && deliveryStatus === null) {
            deliveryStatus = formatDeliveryStatus(bytesToUtf8(bytes));
        }

        if (mimeType === "message/rfc822" && rfc822Summary === null) {
            const text = bytesToUtf8(bytes);
            rfc822Summary = text.slice(0, 4000);
        }

        if (
            att.disposition === "inline" &&
            rawCid !== null &&
            rawCid.length > 0 &&
            mimeType.startsWith("image/")
        ) {
            inlineCidDataUrls[rawCid] = `data:${mimeType};base64,${contentBase64}`;
        }

        // Skip detached PGP signature parts from the user-facing attachment list?
        // Keep them visible so users can also inspect or export signature.asc.
        const filename =
            att.filename !== null && att.filename.trim().length > 0
                ? decodeMimeEncodedWords(att.filename)
                : `attachment-${String(index + 1)}`;

        attachments.push({
            id: `${String(index)}:${filename}`,
            filename,
            mimeType: att.mimeType,
            sizeBytes: bytes.byteLength,
            contentId: rawCid,
            isInline,
            contentBase64,
        });
    });

    const pgpMime = extractMultipartSignedInfo(rawMessage);
    const pgpSigned =
        pgpMime !== null ? pgpMime : textBody !== null ? extractInlinePgpSigned(textBody) : null;

    const ccFormatted = formatAddressList(parsed.cc);
    const replyToFormatted = formatAddressList(parsed.replyTo);
    const fromFormatted = parsed.from !== undefined ? formatAddressList([parsed.from]) : "";

    return {
        textBody,
        htmlBody,
        snippet: buildSnippet(textBody, htmlBody),
        hasRemoteImages: htmlBody !== null ? detectRemoteImagesInHtml(htmlBody) : false,
        attachments,
        inlineCidDataUrls,
        calendarEvent,
        deliveryStatus,
        rfc822Summary,
        pgpSigned,
        fromHeader: fromFormatted,
        toHeader: formatAddressList(parsed.to),
        ccHeader: ccFormatted.length > 0 ? ccFormatted : null,
        replyToHeader: replyToFormatted.length > 0 ? replyToFormatted : null,
        dateHeader: parsed.date !== undefined ? parsed.date : null,
        messageIdHeader: parsed.messageId !== undefined ? parsed.messageId : null,
        subjectHeader:
            parsed.subject !== undefined && parsed.subject.trim().length > 0
                ? decodeMimeEncodedWords(parsed.subject)
                : "(No subject)",
    };
}
