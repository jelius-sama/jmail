/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { convert } from "encoding-japanese";
import type { Encoding } from "encoding-japanese";

export interface ParsedAddress {
    name: string | null;
    address: string;
}

const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

// Unicode mappings for Windows-1252 bytes 0x80..0x9F (all other bytes match Latin-1).
const WINDOWS_1252_EXTRA: ReadonlyArray<number> = [
    0x20ac, 0x0081, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039,
    0x0152, 0x008d, 0x017d, 0x008f, 0x0090, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
    0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x009d, 0x017e, 0x0178,
];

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

function decodeWindows1252Bytes(bytes: Array<number>): string {
    let result = "";

    for (const byte of bytes) {
        if (byte >= 0x80 && byte <= 0x9f) {
            result += String.fromCharCode(WINDOWS_1252_EXTRA[byte - 0x80]);
        } else {
            result += String.fromCharCode(byte);
        }
    }

    return result;
}

function resolveJapaneseEncoding(normalizedCharset: string): Encoding | null {
    if (
        normalizedCharset === "iso-2022-jp" ||
        normalizedCharset === "iso-2022-jp-2" ||
        normalizedCharset === "csiso2022jp" ||
        normalizedCharset === "jis"
    ) {
        return "JIS";
    }

    if (
        normalizedCharset === "shift_jis" ||
        normalizedCharset === "shift-jis" ||
        normalizedCharset === "sjis" ||
        normalizedCharset === "x-sjis" ||
        normalizedCharset === "csshiftjis" ||
        normalizedCharset === "windows-31j" ||
        normalizedCharset === "cp932" ||
        normalizedCharset === "ms_kanji"
    ) {
        return "SJIS";
    }

    if (
        normalizedCharset === "euc-jp" ||
        normalizedCharset === "eucjp" ||
        normalizedCharset === "x-euc-jp" ||
        normalizedCharset === "cseucpkdfmtjapanese"
    ) {
        return "EUCJP";
    }

    return null;
}

function tryTextDecoder(bytes: Array<number>, normalizedCharset: string): string | null {
    if (typeof TextDecoder === "undefined") {
        return null;
    }

    try {
        const decoder = new TextDecoder(normalizedCharset);
        return decoder.decode(new Uint8Array(bytes));
    } catch {
        return null;
    }
}

function decodeBytesWithCharset(bytes: Array<number>, charset: string): string {
    const normalized = charset.trim().toLowerCase();

    if (normalized === "utf-8" || normalized === "utf8") {
        return decodeUtf8Bytes(bytes);
    }

    if (normalized === "windows-1252" || normalized === "cp1252") {
        return decodeWindows1252Bytes(bytes);
    }

    if (
        normalized === "iso-8859-1" ||
        normalized === "latin1" ||
        normalized === "latin-1" ||
        normalized === "us-ascii" ||
        normalized === "ascii"
    ) {
        return decodeLatin1Bytes(bytes);
    }

    const japaneseEncoding = resolveJapaneseEncoding(normalized);

    if (japaneseEncoding !== null) {
        return convert(bytes, {
            to: "UNICODE",
            from: japaneseEncoding,
            type: "string",
        });
    }

    const runtimeDecoded = tryTextDecoder(bytes, normalized);

    if (runtimeDecoded !== null) {
        return runtimeDecoded;
    }

    return decodeUtf8Bytes(bytes);
}

function hasRawIso2022JpEscape(text: string): boolean {
    const esc = String.fromCharCode(0x1b);
    return text.includes(`${esc}$B`) || text.includes(`${esc}$@`) || text.includes(`${esc}(B`);
}

function decodeRawIso2022JpIfPresent(text: string): string {
    if (!hasRawIso2022JpEscape(text)) {
        return text;
    }

    const bytes: Array<number> = [];

    for (let i = 0; i < text.length; i += 1) {
        bytes.push(text.charCodeAt(i) & 0xff);
    }

    return convert(bytes, {
        to: "UNICODE",
        from: "JIS",
        type: "string",
    });
}

const ENCODED_WORD_PATTERN = /=\?([^?]+)\?([bBqQ])\?([^?]*)\?=/g;

export function decodeMimeEncodedWords(raw: string): string {
    if (!raw.includes("=?")) {
        return decodeRawIso2022JpIfPresent(raw);
    }

    let result = "";
    let lastIndex = 0;
    let pendingCharset: string | null = null;
    let pendingBytes: Array<number> = [];

    function flushPending(): void {
        if (pendingCharset !== null) {
            result += decodeBytesWithCharset(pendingBytes, pendingCharset);
            pendingCharset = null;
            pendingBytes = [];
        }
    }

    ENCODED_WORD_PATTERN.lastIndex = 0;
    let match = ENCODED_WORD_PATTERN.exec(raw);

    while (match !== null) {
        const gap = raw.slice(lastIndex, match.index);
        const charset = match[1].trim().toLowerCase();
        const encoding = match[2].toUpperCase();
        const payload = match[3];
        const wordBytes =
            encoding === "B"
                ? decodeBase64ToBytes(payload)
                : decodeQuotedPrintableWordToBytes(payload);

        const isWhitespaceOnlyGap = gap.trim().length === 0;

        if (pendingCharset !== null && isWhitespaceOnlyGap && pendingCharset === charset) {
            // Merge adjacent encoded words with the same charset so stateful encodings
            // (such as ISO-2022-JP) and split UTF-8 byte sequences decode intact.
            for (const byte of wordBytes) {
                pendingBytes.push(byte);
            }
        } else {
            flushPending();

            if (!isWhitespaceOnlyGap || result.length === 0) {
                result += decodeRawIso2022JpIfPresent(gap);
            }

            pendingCharset = charset;
            pendingBytes = wordBytes;
        }

        lastIndex = match.index + match[0].length;
        match = ENCODED_WORD_PATTERN.exec(raw);
    }

    flushPending();

    if (lastIndex < raw.length) {
        result += decodeRawIso2022JpIfPresent(raw.slice(lastIndex));
    }

    return result;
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
    // Prefer IMAP INTERNALDATE (date received by the server) so mail is always
    // ordered by arrival time; fall back to the sender's Date header if absent.
    if (internalDate !== null && internalDate.trim().length > 0) {
        // IMAP INTERNALDATE looks like "31-Dec-2026 10:15:00 +0000"
        const normalized = internalDate.trim().replace(/-/g, " ");
        const parsed = Date.parse(normalized);

        if (!Number.isNaN(parsed)) {
            return parsed;
        }
    }

    if (rawDate !== null && rawDate.trim().length > 0) {
        const parsed = Date.parse(rawDate.trim());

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
