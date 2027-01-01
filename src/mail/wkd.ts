/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync } from "expo-crypto";

import { assert } from "@/src/utils";

const Z_BASE_32_ALPHABET = "ybndrfg8ejkmcpqxot1uwisza345h769";

export type WkdLookupMethod = "advanced" | "direct";

export interface WkdLookupUrls {
    advanced: string;
    direct: string;
}

export interface WkdLookupResult {
    method: WkdLookupMethod;
    url: string;
    keyBytes: Uint8Array;
}

export interface WkdLookupOptions {
    advancedEnabled: boolean;
    directEnabled: boolean;
    preferAdvanced: boolean;
}

function hexToBytes(hex: string): Uint8Array {
    assert(hex.length % 2 === 0, "Hex digest must have an even length");
    const byteCount = hex.length / 2;
    const bytes = new Uint8Array(byteCount);

    for (let i = 0; i < byteCount; i += 1) {
        const pair = hex.slice(i * 2, i * 2 + 2);
        bytes[i] = Number.parseInt(pair, 16);
    }

    return bytes;
}

export function encodeZBase32(bytes: Uint8Array): string {
    let buffer = 0;
    let bitsInBuffer = 0;
    let output = "";

    for (let i = 0; i < bytes.length; i += 1) {
        buffer = (buffer << 8) | bytes[i];
        bitsInBuffer += 8;

        while (bitsInBuffer >= 5) {
            bitsInBuffer -= 5;
            const index = (buffer >> bitsInBuffer) & 0x1f;
            output += Z_BASE_32_ALPHABET.charAt(index);
        }
    }

    if (bitsInBuffer > 0) {
        const index = (buffer << (5 - bitsInBuffer)) & 0x1f;
        output += Z_BASE_32_ALPHABET.charAt(index);
    }

    return output;
}

function splitEmail(email: string): { localPart: string; domain: string } | null {
    const trimmed = email.trim();
    const atIndex = trimmed.lastIndexOf("@");

    if (atIndex <= 0 || atIndex === trimmed.length - 1) {
        return null;
    }

    const localPart = trimmed.slice(0, atIndex);
    const domain = trimmed.slice(atIndex + 1).toLowerCase();
    return { localPart, domain };
}

export async function buildWkdLookupUrls(email: string): Promise<WkdLookupUrls | null> {
    const parts = splitEmail(email);

    if (parts === null) {
        return null;
    }

    const normalizedLocalPart = parts.localPart.toLowerCase();
    const sha1Hex = await digestStringAsync(CryptoDigestAlgorithm.SHA1, normalizedLocalPart, {
        encoding: CryptoEncoding.HEX,
    });
    const hash = encodeZBase32(hexToBytes(sha1Hex));
    const encodedLocal = encodeURIComponent(normalizedLocalPart);

    return {
        advanced: `https://openpgpkey.${parts.domain}/.well-known/openpgpkey/${parts.domain}/hu/${hash}?l=${encodedLocal}`,
        direct: `https://${parts.domain}/.well-known/openpgpkey/hu/${hash}?l=${encodedLocal}`,
    };
}

async function fetchWkdKey(method: WkdLookupMethod, url: string): Promise<WkdLookupResult | null> {
    try {
        const response = await fetch(url, {
            method: "GET",
            headers: {
                Accept: "application/octet-stream",
            },
        });

        if (!response.ok) {
            return null;
        }

        const buffer = await response.arrayBuffer();

        if (buffer.byteLength === 0) {
            return null;
        }

        return {
            method,
            url,
            keyBytes: new Uint8Array(buffer),
        };
    } catch {
        return null;
    }
}

export async function lookupWkdKey(
    email: string,
    options: WkdLookupOptions | null,
): Promise<WkdLookupResult | null> {
    const urls = await buildWkdLookupUrls(email);

    if (urls === null) {
        return null;
    }

    const advancedEnabled = options !== null ? options.advancedEnabled : true;
    const directEnabled = options !== null ? options.directEnabled : true;
    const preferAdvanced = options !== null ? options.preferAdvanced : true;

    const order: Array<{ method: WkdLookupMethod; url: string }> = [];

    if (preferAdvanced) {
        if (advancedEnabled) {
            order.push({ method: "advanced", url: urls.advanced });
        }

        if (directEnabled) {
            order.push({ method: "direct", url: urls.direct });
        }
    } else {
        if (directEnabled) {
            order.push({ method: "direct", url: urls.direct });
        }

        if (advancedEnabled) {
            order.push({ method: "advanced", url: urls.advanced });
        }
    }

    for (const candidate of order) {
        const result = await fetchWkdKey(candidate.method, candidate.url);

        if (result !== null) {
            return result;
        }
    }

    return null;
}
