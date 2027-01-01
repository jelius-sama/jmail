/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { randomUUID } from "expo-crypto";

import { encodeBytesToBase64 } from "@/src/mail/pgp";

export interface OutgoingAttachment {
    id: string;
    filename: string;
    mimeType: string;
    contentBase64: string;
    sizeBytes: number;
}

export interface ComposeHeaderInput {
    fromName: string | null;
    fromAddress: string;
    to: ReadonlyArray<string>;
    cc: ReadonlyArray<string>;
    subject: string;
    inReplyTo: string | null;
    dateMs: number;
}

export interface BuiltMimeEntity {
    contentTypeHeader: string;
    entity: string;
}

const EMAIL_SIMPLE_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const BASE64_WRAP_LENGTH = 76;

function stripHeaderControls(value: string): string {
    return value.replace(/[\r\n]+/g, " ").trim();
}

function isPureAsciiPrintable(value: string): boolean {
    for (let i = 0; i < value.length; i += 1) {
        const code = value.charCodeAt(i);

        if (code < 0x20 || code > 0x7e) {
            return false;
        }
    }

    return true;
}

export function encodeHeaderValue(value: string): string {
    const clean = stripHeaderControls(value);

    if (clean.length === 0 || isPureAsciiPrintable(clean)) {
        return clean;
    }

    const bytes = new TextEncoder().encode(clean);
    const encoded = encodeBytesToBase64(bytes);
    return `=?UTF-8?B?${encoded}?=`;
}

function formatMailbox(name: string | null, address: string): string {
    const cleanAddr = stripHeaderControls(address);

    if (name === null || stripHeaderControls(name).length === 0) {
        return cleanAddr;
    }

    const cleanName = stripHeaderControls(name);

    if (isPureAsciiPrintable(cleanName)) {
        const escaped = cleanName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
        return `"${escaped}" <${cleanAddr}>`;
    }

    return `${encodeHeaderValue(cleanName)} <${cleanAddr}>`;
}

export function formatRfc5322Date(dateMs: number): string {
    const date = new Date(dateMs);
    const days: ReadonlyArray<string> = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const months: ReadonlyArray<string> = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
    ];
    const dayName = days[date.getDay()];
    const monthName = months[date.getMonth()];
    const dayNum = String(date.getDate()).padStart(2, "0");
    const year = String(date.getFullYear());
    const hh = String(date.getHours()).padStart(2, "0");
    const mm = String(date.getMinutes()).padStart(2, "0");
    const ss = String(date.getSeconds()).padStart(2, "0");

    const offsetMin = -date.getTimezoneOffset();
    const sign = offsetMin >= 0 ? "+" : "-";
    const absOffset = Math.abs(offsetMin);
    const offH = String(Math.floor(absOffset / 60)).padStart(2, "0");
    const offM = String(absOffset % 60).padStart(2, "0");

    return `${dayName}, ${dayNum} ${monthName} ${year} ${hh}:${mm}:${ss} ${sign}${offH}${offM}`;
}

export function wrapBase64(base64: string): string {
    const compact = base64.replace(/[\r\n\s]+/g, "");
    const lines: Array<string> = [];

    for (let i = 0; i < compact.length; i += BASE64_WRAP_LENGTH) {
        lines.push(compact.slice(i, i + BASE64_WRAP_LENGTH));
    }

    return lines.join("\r\n");
}

function generateBoundary(prefix: string): string {
    const token = randomUUID().replace(/-/g, "");
    return `jmail_${prefix}_${token}`;
}

function sanitizeFilenameParam(filename: string): string {
    return stripHeaderControls(filename).replace(/"/g, "'");
}

export function parseRecipientAddresses(raw: string): {
    addresses: Array<string>;
    invalid: Array<string>;
} {
    const parts = raw
        .split(/[,;]+/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0);
    const addresses: Array<string> = [];
    const invalid: Array<string> = [];

    for (const part of parts) {
        const angleMatch = /<([^<>]+)>/.exec(part);
        const candidate = (angleMatch !== null ? angleMatch[1] : part).trim();

        if (EMAIL_SIMPLE_PATTERN.test(candidate)) {
            addresses.push(candidate);
        } else {
            invalid.push(part);
        }
    }

    return { addresses, invalid };
}

export function generateMessageId(fromAddress: string): string {
    const atIndex = fromAddress.lastIndexOf("@");
    const domain =
        atIndex >= 0 && atIndex < fromAddress.length - 1
            ? fromAddress.slice(atIndex + 1).trim()
            : "jmail.local";
    return `<${randomUUID()}@${domain}>`;
}

export function buildMimeContentEntity(
    bodyText: string,
    attachments: ReadonlyArray<OutgoingAttachment>,
): BuiltMimeEntity {
    const normalizedBody = bodyText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const bodyBytes = new TextEncoder().encode(normalizedBody);
    const bodyBase64 = wrapBase64(encodeBytesToBase64(bodyBytes));

    const textPart = [
        'Content-Type: text/plain; charset="utf-8"',
        "Content-Transfer-Encoding: base64",
        "",
        bodyBase64,
    ].join("\r\n");

    if (attachments.length === 0) {
        return {
            contentTypeHeader: 'text/plain; charset="utf-8"',
            entity: textPart,
        };
    }

    const boundary = generateBoundary("mix");
    const parts: Array<string> = [textPart];

    for (const attachment of attachments) {
        const safeName = sanitizeFilenameParam(attachment.filename);
        const mimeType =
            stripHeaderControls(attachment.mimeType).length > 0
                ? stripHeaderControls(attachment.mimeType)
                : "application/octet-stream";
        const wrappedData = wrapBase64(attachment.contentBase64);
        parts.push(
            [
                `Content-Type: ${mimeType}; name="${safeName}"`,
                "Content-Transfer-Encoding: base64",
                `Content-Disposition: attachment; filename="${safeName}"`,
                "",
                wrappedData,
            ].join("\r\n"),
        );
    }

    const contentTypeHeader = `multipart/mixed; boundary="${boundary}"`;
    const bodyLines: Array<string> = [];

    for (const part of parts) {
        bodyLines.push(`--${boundary}`);
        bodyLines.push(part);
    }

    bodyLines.push(`--${boundary}--`);

    return {
        contentTypeHeader,
        entity: [`Content-Type: ${contentTypeHeader}`, "", bodyLines.join("\r\n")].join("\r\n"),
    };
}

export function wrapPgpSignedEntity(
    innerEntity: string,
    detachedSignatureArmored: string,
): BuiltMimeEntity {
    const boundary = generateBoundary("sig");
    const canonicalInner = innerEntity
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n")
        .replace(/\n/g, "\r\n");
    const canonicalSig = detachedSignatureArmored
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n")
        .replace(/\n/g, "\r\n")
        .trim();
    const contentTypeHeader = `multipart/signed; micalg=pgp-sha256; protocol="application/pgp-signature"; boundary="${boundary}"`;

    const entity = [
        `Content-Type: ${contentTypeHeader}`,
        "",
        `--${boundary}`,
        canonicalInner,
        `--${boundary}`,
        'Content-Type: application/pgp-signature; name="signature.asc"',
        "Content-Description: OpenPGP digital signature",
        'Content-Disposition: attachment; filename="signature.asc"',
        "",
        canonicalSig,
        `--${boundary}--`,
    ].join("\r\n");

    return { contentTypeHeader, entity };
}

export function wrapPgpEncryptedEntity(armoredEncryptedMessage: string): BuiltMimeEntity {
    const boundary = generateBoundary("enc");
    const canonicalEncrypted = armoredEncryptedMessage
        .replace(/\r\n/g, "\n")
        .replace(/\r/g, "\n")
        .replace(/\n/g, "\r\n")
        .trim();
    const contentTypeHeader = `multipart/encrypted; protocol="application/pgp-encrypted"; boundary="${boundary}"`;

    const entity = [
        `Content-Type: ${contentTypeHeader}`,
        "",
        `--${boundary}`,
        "Content-Type: application/pgp-encrypted",
        "Content-Description: PGP/MIME version identification",
        "",
        "Version: 1",
        `--${boundary}`,
        'Content-Type: application/octet-stream; name="encrypted.asc"',
        "Content-Description: OpenPGP encrypted message",
        'Content-Disposition: inline; filename="encrypted.asc"',
        "",
        canonicalEncrypted,
        `--${boundary}--`,
    ].join("\r\n");

    return { contentTypeHeader, entity };
}

export function assembleRfc5322Message(
    headers: ComposeHeaderInput,
    bodyEntity: BuiltMimeEntity,
): string {
    const messageId = generateMessageId(headers.fromAddress);
    const headerLines: Array<string> = [
        `From: ${formatMailbox(headers.fromName, headers.fromAddress)}`,
        `To: ${headers.to.join(", ")}`,
    ];

    if (headers.cc.length > 0) {
        headerLines.push(`Cc: ${headers.cc.join(", ")}`);
    }

    headerLines.push(`Subject: ${encodeHeaderValue(headers.subject)}`);
    headerLines.push(`Date: ${formatRfc5322Date(headers.dateMs)}`);
    headerLines.push(`Message-ID: ${messageId}`);

    if (headers.inReplyTo !== null && stripHeaderControls(headers.inReplyTo).length > 0) {
        const cleanReply = stripHeaderControls(headers.inReplyTo);
        headerLines.push(`In-Reply-To: ${cleanReply}`);
        headerLines.push(`References: ${cleanReply}`);
    }

    headerLines.push("MIME-Version: 1.0");
    headerLines.push(bodyEntity.entity);

    return `${headerLines.join("\r\n")}\r\n`;
}

export function buildPublicKeyAttachment(
    publicKeyArmored: string,
    keyId: string,
): OutgoingAttachment {
    const bytes = new TextEncoder().encode(publicKeyArmored);
    return {
        id: `pubkey-${keyId}`,
        filename: `publickey-${keyId.slice(-8)}.asc`,
        mimeType: "application/pgp-keys",
        contentBase64: encodeBytesToBase64(bytes),
        sizeBytes: bytes.byteLength,
    };
}
