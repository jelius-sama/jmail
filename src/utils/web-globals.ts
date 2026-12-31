/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { getRandomValues } from "expo-crypto";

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

export function installWebGlobals(): void {
    const scope = globalThis as unknown as Record<string, unknown>;

    if (typeof scope["TextEncoder"] !== "function") {
        scope["TextEncoder"] = PolyfillTextEncoder;
    }

    if (!hasWorkingTextDecoder()) {
        scope["TextDecoder"] = PolyfillTextDecoder;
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
