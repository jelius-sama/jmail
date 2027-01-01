/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { getRandomValues } from "expo-crypto";
import { install as installQuickCrypto } from "react-native-quick-crypto";
import {
    ReadableStream as PolyfillReadableStream,
    TransformStream as PolyfillTransformStream,
    WritableStream as PolyfillWritableStream,
} from "web-streams-polyfill";

interface MinimalTextDecoderOptions {
    ignoreBOM: boolean | undefined;
    fatal: boolean | undefined;
}

interface MinimalTextDecoder {
    encoding: string;
    ignoreBOM: boolean;
    fatal: boolean;
    decode: (input: ArrayBufferView | ArrayBuffer | undefined) => string;
}

interface MinimalTextEncoder {
    encoding: string;
    encode: (input: string | undefined) => Uint8Array;
}

const WINDOWS_1252_EXTRA: ReadonlyArray<number> = [
    0x20ac, 0x0081, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039,
    0x0152, 0x008d, 0x017d, 0x008f, 0x0090, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
    0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x009d, 0x017e, 0x0178,
];

function encodeUtf8(input: string): Uint8Array {
    const out: Array<number> = [];

    for (let i = 0; i < input.length; i += 1) {
        let codePoint = input.charCodeAt(i);

        if (codePoint >= 0xd800 && codePoint <= 0xdbff && i + 1 < input.length) {
            const next = input.charCodeAt(i + 1);

            if (next >= 0xdc00 && next <= 0xdfff) {
                codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (next - 0xdc00);
                i += 1;
            }
        }

        if (codePoint < 0x80) {
            out.push(codePoint);
        } else if (codePoint < 0x800) {
            out.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
        } else if (codePoint < 0x10000) {
            out.push(
                0xe0 | (codePoint >> 12),
                0x80 | ((codePoint >> 6) & 0x3f),
                0x80 | (codePoint & 0x3f),
            );
        } else {
            out.push(
                0xf0 | (codePoint >> 18),
                0x80 | ((codePoint >> 12) & 0x3f),
                0x80 | ((codePoint >> 6) & 0x3f),
                0x80 | (codePoint & 0x3f),
            );
        }
    }

    return new Uint8Array(out);
}

function decodeUtf8(bytes: Uint8Array, ignoreBom: boolean): string {
    let i = 0;

    if (
        !ignoreBom &&
        bytes.length >= 3 &&
        bytes[0] === 0xef &&
        bytes[1] === 0xbb &&
        bytes[2] === 0xbf
    ) {
        i = 3;
    }

    let result = "";

    while (i < bytes.length) {
        const b1 = bytes[i];

        if (b1 < 0x80) {
            result += String.fromCharCode(b1);
            i += 1;
        } else if ((b1 & 0xe0) === 0xc0 && i + 1 < bytes.length) {
            const b2 = bytes[i + 1];
            result += String.fromCharCode(((b1 & 0x1f) << 6) | (b2 & 0x3f));
            i += 2;
        } else if ((b1 & 0xf0) === 0xe0 && i + 2 < bytes.length) {
            const b2 = bytes[i + 1];
            const b3 = bytes[i + 2];
            result += String.fromCharCode(((b1 & 0x0f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f));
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

function decodeWindows1252(bytes: Uint8Array): string {
    let result = "";

    for (let i = 0; i < bytes.length; i += 1) {
        const byte = bytes[i];

        if (byte >= 0x80 && byte <= 0x9f) {
            result += String.fromCharCode(WINDOWS_1252_EXTRA[byte - 0x80]);
        } else {
            result += String.fromCharCode(byte);
        }
    }

    return result;
}

function toUint8Array(input: ArrayBufferView | ArrayBuffer | undefined): Uint8Array {
    if (input === undefined) {
        return new Uint8Array(0);
    }

    if (input instanceof Uint8Array) {
        return input;
    }

    if (ArrayBuffer.isView(input)) {
        return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }

    return new Uint8Array(input);
}

class PolyfillTextEncoder implements MinimalTextEncoder {
    public readonly encoding = "utf-8";

    public encode(input: string | undefined): Uint8Array {
        return encodeUtf8(input !== undefined ? input : "");
    }
}

class PolyfillTextDecoder implements MinimalTextDecoder {
    public readonly encoding: string;
    public readonly ignoreBOM: boolean;
    public readonly fatal: boolean;

    public constructor(label: string | undefined, options: MinimalTextDecoderOptions | undefined) {
        const normalized = (label !== undefined ? label : "utf-8").trim().toLowerCase();

        if (
            normalized === "utf-8" ||
            normalized === "utf8" ||
            normalized === "us-ascii" ||
            normalized === "ascii"
        ) {
            this.encoding = "utf-8";
        } else if (
            normalized === "windows-1252" ||
            normalized === "cp1252" ||
            normalized === "iso-8859-1" ||
            normalized === "latin1" ||
            normalized === "latin-1"
        ) {
            this.encoding = "windows-1252";
        } else {
            throw new RangeError(`The encoding label provided ('${normalized}') is invalid.`);
        }

        this.ignoreBOM = options !== undefined && options.ignoreBOM === true;
        this.fatal = options !== undefined && options.fatal === true;
    }

    public decode(input: ArrayBufferView | ArrayBuffer | undefined): string {
        const bytes = toUint8Array(input);

        if (this.encoding === "windows-1252") {
            return decodeWindows1252(bytes);
        }

        return decodeUtf8(bytes, this.ignoreBOM);
    }
}

function hasWorkingTextDecoder(): boolean {
    if (typeof globalThis.TextDecoder !== "function") {
        return false;
    }

    try {
        // postal-mime constructs TextDecoder("utf-8", { ignoreBOM: true }) at module load.
        new globalThis.TextDecoder("utf-8", { ignoreBOM: true });
        return true;
    } catch {
        return false;
    }
}

function isPolyfillBlobPart(value: unknown): boolean {
    return (
        value instanceof ArrayBuffer ||
        ArrayBuffer.isView(value) ||
        value instanceof InMemoryArrayBufferBlob
    );
}

function concatBlobParts(parts: ReadonlyArray<unknown>): Uint8Array {
    const byteChunks: Array<Uint8Array> = [];
    let totalLength = 0;

    for (const part of parts) {
        let chunk: Uint8Array;

        if (typeof part === "string") {
            chunk = encodeUtf8(part);
        } else if (part instanceof InMemoryArrayBufferBlob) {
            chunk = part.getBytes();
        } else if (part instanceof Uint8Array) {
            chunk = part;
        } else if (ArrayBuffer.isView(part)) {
            chunk = new Uint8Array(part.buffer, part.byteOffset, part.byteLength);
        } else if (part instanceof ArrayBuffer) {
            chunk = new Uint8Array(part);
        } else {
            chunk = encodeUtf8(String(part));
        }

        byteChunks.push(chunk);
        totalLength += chunk.byteLength;
    }

    const merged = new Uint8Array(totalLength);
    let offset = 0;

    for (const chunk of byteChunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }

    return merged;
}

interface MinimalBlobOptions {
    type: string | undefined;
}

class InMemoryArrayBufferBlob {
    public readonly size: number;
    public readonly type: string;
    private readonly data: Uint8Array;

    public constructor(parts: ReadonlyArray<unknown>, options: MinimalBlobOptions | undefined) {
        this.data = concatBlobParts(parts);
        this.size = this.data.byteLength;
        this.type = options !== undefined && options.type !== undefined ? options.type : "";
    }

    public getBytes(): Uint8Array {
        return this.data;
    }

    public arrayBuffer(): Promise<ArrayBuffer> {
        const copy = new Uint8Array(this.data.byteLength);
        copy.set(this.data);
        return Promise.resolve(copy.buffer);
    }

    public bytes(): Promise<Uint8Array> {
        return Promise.resolve(new Uint8Array(this.data));
    }

    public text(): Promise<string> {
        return Promise.resolve(decodeUtf8(this.data, false));
    }

    public slice(
        start: number | undefined,
        end: number | undefined,
        contentType: string | undefined,
    ): InMemoryArrayBufferBlob {
        const s = start !== undefined ? start : 0;
        const e = end !== undefined ? end : this.data.byteLength;
        const sliced = this.data.slice(s, e);
        return new InMemoryArrayBufferBlob([sliced], { type: contentType });
    }
}

function installArrayBufferBlobPatch(scope: Record<string, unknown>): void {
    const originalBlob = scope["Blob"];

    if (typeof originalBlob !== "function") {
        scope["Blob"] = InMemoryArrayBufferBlob;
        return;
    }

    const marker = "__jmailPatchedBlob";

    if ((originalBlob as unknown as Record<string, unknown>)[marker] === true) {
        return;
    }

    const NativeBlob = originalBlob as {
        new (
            parts: ReadonlyArray<unknown> | undefined,
            options: MinimalBlobOptions | undefined,
        ): unknown;
        prototype: object;
    };

    // React Native's built-in Blob throws when given ArrayBuffer or ArrayBufferView
    // parts (used internally by postal-mime's ChunkWriter and PassThroughDecoder),
    // and lacks Blob.prototype.arrayBuffer(). Route empty or binary/in-memory Blobs
    // through an in-memory Blob while leaving other Blobs (FormData/fetch) on native.
    function PatchedBlob(
        parts: ReadonlyArray<unknown> | undefined,
        options: MinimalBlobOptions | undefined,
    ): unknown {
        if (Array.isArray(parts) && (parts.length === 0 || parts.some(isPolyfillBlobPart))) {
            return new InMemoryArrayBufferBlob(parts, options);
        }

        return new NativeBlob(parts, options);
    }

    (PatchedBlob as unknown as { prototype: object }).prototype = NativeBlob.prototype;
    (PatchedBlob as unknown as Record<string, unknown>)[marker] = true;
    scope["Blob"] = PatchedBlob;
}

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function encodeBase64BinaryString(input: string): string {
    let result = "";
    let i = 0;

    while (i < input.length) {
        const b1 = input.charCodeAt(i) & 0xff;
        const hasB2 = i + 1 < input.length;
        const hasB3 = i + 2 < input.length;
        const b2 = hasB2 ? input.charCodeAt(i + 1) & 0xff : 0;
        const b3 = hasB3 ? input.charCodeAt(i + 2) & 0xff : 0;
        const triplet = (b1 << 16) | (b2 << 8) | b3;

        result += BASE64_CHARS.charAt((triplet >> 18) & 0x3f);
        result += BASE64_CHARS.charAt((triplet >> 12) & 0x3f);
        result += hasB2 ? BASE64_CHARS.charAt((triplet >> 6) & 0x3f) : "=";
        result += hasB3 ? BASE64_CHARS.charAt(triplet & 0x3f) : "=";
        i += 3;
    }

    return result;
}

function decodeBase64BinaryString(input: string): string {
    const cleaned = input.replace(/[\r\n\s=]+/g, "");
    let result = "";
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
            result += String.fromCharCode((buffer >> bits) & 0xff);
        }
    }

    return result;
}

export function installWebGlobals(): void {
    const scope = globalThis as unknown as Record<string, unknown>;

    if (typeof scope["TextEncoder"] !== "function") {
        scope["TextEncoder"] = PolyfillTextEncoder;
    }

    if (!hasWorkingTextDecoder()) {
        scope["TextDecoder"] = PolyfillTextDecoder;
    }

    if (typeof scope["btoa"] !== "function") {
        scope["btoa"] = encodeBase64BinaryString;
    }

    if (typeof scope["atob"] !== "function") {
        scope["atob"] = decodeBase64BinaryString;
    }

    installArrayBufferBlobPatch(scope);

    // Hermes lacks WHATWG Web Streams; openpgp v6 requires ReadableStream /
    // WritableStream / TransformStream to decompress ZIP/ZLIB-compressed GPG
    // messages (which GnuPG and aerc emit by default).
    if (typeof scope["ReadableStream"] !== "function") {
        scope["ReadableStream"] = PolyfillReadableStream;
    }

    if (typeof scope["WritableStream"] !== "function") {
        scope["WritableStream"] = PolyfillWritableStream;
    }

    if (typeof scope["TransformStream"] !== "function") {
        scope["TransformStream"] = PolyfillTransformStream;
    }

    // Install react-native-quick-crypto (Nitro/OpenSSL JSI) so openpgp v6 has
    // native WebCrypto (crypto.subtle) and CSPRNG support on Hermes.
    try {
        installQuickCrypto();
    } catch {
        // Fallback for non-native tooling/Node tests where Nitro is not linked.
    }

    const existingCrypto = scope["crypto"];

    if (typeof existingCrypto !== "object" || existingCrypto === null) {
        scope["crypto"] = { getRandomValues };
    } else {
        const cryptoRecord = existingCrypto as Record<string, unknown>;

        if (typeof cryptoRecord["getRandomValues"] !== "function") {
            cryptoRecord["getRandomValues"] = getRandomValues;
        }
    }
}

installWebGlobals();
