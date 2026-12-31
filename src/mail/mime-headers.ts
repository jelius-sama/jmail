/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export interface ParsedAddress {
    name: string | null;
    address: string;
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function decodeBase64ToBytes(input: string): Array<number> {
    const cleaned = input.replace(/[\r\n\s=]+/g, "");
    const bytes: Array<number> = [];
    let buffer = 0;
    let bits = 0;

    for (let i = 0; i < cleaned.length; i += 1) {
        const value = BASE64_ALPHABET.indexOf(cleaned.charAt(i));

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

    return bytes;
}

function decodeQuotedPrintableWordToBytes(input: string): Array<number> {
    const bytes: Array<number> = [];

    for (let i = 0; i < input.length; i += 1) {
        const ch = input.charAt(i);

        if (ch === "_") {
            bytes.push(0x20);
        } else if (ch === "=" && i + 2 < input.length) {
            const hex = input.slice(i + 1, i + 3);

            if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
                bytes.push(Number.parseInt(hex, 16));
                i += 2;
            } else {
                bytes.push(ch.charCodeAt(0));
            }
        } else {
            bytes.push(ch.charCodeAt(0));
        }
    }

    return bytes;
}

function decodeUtf8Bytes(bytes: Array<number>): string {
    let result = "";
    let i = 0;

    while (i < bytes.length) {
        const b1 = bytes[i];

        if (b1 < 0x80) {
            result += String.fromCharCode(b1);
            i += 1;
        } else if ((b1 & 0xe0) === 0xc0 && i + 1 < bytes.length) {
            const b2 = bytes[i + 1];
            const codePoint = ((b1 & 0x1f) << 6) | (b2 & 0x3f);
            result += String.fromCharCode(codePoint);
            i += 2;
        } else if ((b1 & 0xf0) === 0xe0 && i + 2 < bytes.length) {
            const b2 = bytes[i + 1];
            const b3 = bytes[i + 2];
            const codePoint = ((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f);
            result += String.fromCharCode(codePoint);
            i += 3;
        } else if ((b1 & 0xf8) === 0xf0 && i + 3 < bytes.length) {
            const b2 = bytes[i + 1];
            const b3 = bytes[i + 2];
            const b4 = bytes[i + 3];
            const codePoint =
                ((b1 & 0x07) << 18) | ((b2 & 0x3f) << 12) | ((b3 & 0x3f) << 6) | (b4 & 0x3f);
            const offset = codePoint - 0x10000;
            result += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
            i += 4;
        } else {
            result += "\uFFFD";
            i += 1;
        }
    }

    return result;
}

function decodeLatin1Bytes(bytes: Array<number>): string {
    let result = "";

    for (const byte of bytes) {
        result += String.fromCharCode(byte);
    }

    return result;
}

function decodeBytesWithCharset(bytes: Array<number>, charset: string): string {
    const normalized = charset.trim().toLowerCase();

    if (
        normalized === "iso-8859-1" ||
        normalized === "latin1" ||
        normalized === "latin-1" ||
        normalized === "windows-1252" ||
        normalized === "us-ascii" ||
        normalized === "ascii"
    ) {
        return decodeLatin1Bytes(bytes);
    }

    return decodeUtf8Bytes(bytes);
}

const ADJACENT_ENCODED_WORDS = /(\?=)\s+(=\?)/g;
const ENCODED_WORD_PATTERN = /=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g;

export function decodeMimeEncodedWords(raw: string): string {
    if (!raw.includes("=?")) {
        return raw;
    }

    const collapsed = raw.replace(ADJACENT_ENCODED_WORDS, "$1$2");

    return collapsed.replace(
        ENCODED_WORD_PATTERN,
        function replaceEncodedWord(
            _match: string,
            charset: string,
            encoding: string,
            payload: string,
        ): string {
            const bytes =
                encoding.toUpperCase() === "B"
                    ? decodeBase64ToBytes(payload)
                    : decodeQuotedPrintableWordToBytes(payload);
            return decodeBytesWithCharset(bytes, charset);
        },
    );
}

export function parseHeaderBlock(rawHeaders: string): Map<string, string> {
    const headers = new Map<string, string>();
    const normalized = rawHeaders.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lines = normalized.split("\n");
    let currentKey: string | null = null;
    let currentValue = "";

    function flush(): void {
        if (currentKey === null) {
            return;
        }

        if (!headers.has(currentKey)) {
            headers.set(currentKey, currentValue.trim());
        }

        currentKey = null;
        currentValue = "";
    }

    for (const line of lines) {
        if (line.length === 0) {
            break;
        }

        if ((line.startsWith(" ") || line.startsWith("\t")) && currentKey !== null) {
            currentValue += ` ${line.trim()}`;
            continue;
        }

        const colonIndex = line.indexOf(":");

        if (colonIndex === -1) {
            continue;
        }

        flush();
        currentKey = line.slice(0, colonIndex).trim().toLowerCase();
        currentValue = line.slice(colonIndex + 1).trim();
    }

    flush();
    return headers;
}

function unquoteDisplayName(value: string): string {
    const trimmed = value.trim();

    if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
        return trimmed.slice(1, -1).replaceAll('\\"', '"').replaceAll("\\\\", "\\").trim();
    }

    return trimmed;
}

export function parseAddress(rawValue: string | null): ParsedAddress {
    if (rawValue === null || rawValue.trim().length === 0) {
        return { name: null, address: "unknown" };
    }

    const decoded = decodeMimeEncodedWords(rawValue).trim();
    const angleStart = decoded.lastIndexOf("<");
    const angleEnd = decoded.lastIndexOf(">");

    if (angleStart !== -1 && angleEnd > angleStart) {
        const address = decoded.slice(angleStart + 1, angleEnd).trim();
        const rawName = unquoteDisplayName(decoded.slice(0, angleStart));
        return {
            name: rawName.length > 0 ? rawName : null,
            address: address.length > 0 ? address : "unknown",
        };
    }

    return { name: null, address: decoded };
}

export function parseHeaderDate(rawDate: string | null, internalDate: string | null): number {
    if (rawDate !== null && rawDate.trim().length > 0) {
        const parsed = Date.parse(rawDate.trim());

        if (!Number.isNaN(parsed)) {
            return parsed;
        }
    }

    if (internalDate !== null && internalDate.trim().length > 0) {
        // IMAP INTERNALDATE looks like "31-Dec-2026 10:15:00 +0000"
        const normalized = internalDate.trim().replace(/-/g, " ");
        const parsed = Date.parse(normalized);

        if (!Number.isNaN(parsed)) {
            return parsed;
        }
    }

    return Date.now();
}

export function hasAttachmentContentType(rawContentType: string | null): boolean {
    if (rawContentType === null) {
        return false;
    }

    const lower = rawContentType.toLowerCase();
    return lower.startsWith("multipart/mixed") || lower.startsWith("multipart/related");
}
