/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { getRandomValues } from "expo-crypto";
import { createMessage, readCleartextMessage, readKey, readSignature, verify } from "openpgp";

import type { ParsedPgpSignatureInfo } from "./mime-parser";
import type { WkdLookupMethod } from "./wkd";

export type PgpVerificationStatus = "unsigned" | "valid" | "invalid" | "no-key" | "error";

export interface ParsedPublicKeySummary {
    fingerprint: string;
    keyId: string;
    userIds: Array<string>;
}

export interface PgpVerificationResult {
    status: PgpVerificationStatus;
    kind: "inline" | "mime" | null;
    fingerprint: string | null;
    keyId: string | null;
    userIds: Array<string>;
    wkdMethod: WkdLookupMethod | null;
    wkdUrl: string | null;
    errorMessage: string | null;
}

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

let cryptoReady = false;

function ensureWebCryptoRandom(): void {
    if (cryptoReady) {
        return;
    }

    const scope = globalThis as unknown as {
        crypto: { getRandomValues: typeof getRandomValues } | undefined;
    };

    if (scope.crypto === undefined) {
        scope.crypto = { getRandomValues };
    } else if (typeof scope.crypto.getRandomValues !== "function") {
        scope.crypto.getRandomValues = getRandomValues;
    }

    cryptoReady = true;
}

export function encodeBytesToBase64(bytes: Uint8Array): string {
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

export function decodeBase64ToUint8Array(input: string): Uint8Array {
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

    return new Uint8Array(bytes);
}

export function formatFingerprint(rawHex: string): string {
    const upper = rawHex.replace(/\s+/g, "").toUpperCase();
    const groups: Array<string> = [];

    for (let i = 0; i < upper.length; i += 4) {
        groups.push(upper.slice(i, i + 4));
    }

    return groups.join(" ");
}

export async function inspectPublicKeyBytes(
    binaryKey: Uint8Array,
): Promise<ParsedPublicKeySummary> {
    ensureWebCryptoRandom();
    const key = await readKey({ binaryKey });
    const fingerprint = key.getFingerprint().toUpperCase();
    const keyId = fingerprint.slice(-16);
    const userIds = key.getUserIDs();

    return {
        fingerprint,
        keyId,
        userIds,
    };
}

function canonicalizeCrlf(text: string): string {
    return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n/g, "\r\n");
}

export async function verifyPgpSignedContent(
    signed: ParsedPgpSignatureInfo,
    publicKeyBytes: Uint8Array,
    wkdMethod: WkdLookupMethod | null,
    wkdUrl: string | null,
): Promise<PgpVerificationResult> {
    ensureWebCryptoRandom();

    try {
        const key = await readKey({ binaryKey: publicKeyBytes });
        const fingerprint = key.getFingerprint().toUpperCase();
        const keyId = fingerprint.slice(-16);
        const userIds = key.getUserIDs();

        if (signed.kind === "inline") {
            const message = await readCleartextMessage({ cleartextMessage: signed.signedText });
            const result = await verify({
                message,
                verificationKeys: key.toPublic(),
            });

            if (result.signatures.length === 0) {
                return {
                    status: "invalid",
                    kind: "inline",
                    fingerprint,
                    keyId,
                    userIds,
                    wkdMethod,
                    wkdUrl,
                    errorMessage: "Message contained no verifiable signatures.",
                };
            }

            const firstSig = result.signatures[0];
            let isValid = false;

            try {
                await firstSig.verified;
                isValid = true;
            } catch {
                isValid = false;
            }

            return {
                status: isValid ? "valid" : "invalid",
                kind: "inline",
                fingerprint,
                keyId,
                userIds,
                wkdMethod,
                wkdUrl,
                errorMessage: isValid ? null : "Signature verification failed.",
            };
        }

        if (signed.signatureArmored === null) {
            return {
                status: "error",
                kind: "mime",
                fingerprint,
                keyId,
                userIds,
                wkdMethod,
                wkdUrl,
                errorMessage: "Detached PGP/MIME signature block is missing.",
            };
        }

        const canonicalBody = canonicalizeCrlf(signed.signedText);
        const message = await createMessage({ text: canonicalBody });
        const signature = await readSignature({ armoredSignature: signed.signatureArmored });
        const result = await verify({
            message,
            signature,
            verificationKeys: key.toPublic(),
        });

        if (result.signatures.length === 0) {
            return {
                status: "invalid",
                kind: "mime",
                fingerprint,
                keyId,
                userIds,
                wkdMethod,
                wkdUrl,
                errorMessage: "Message contained no verifiable signatures.",
            };
        }

        const firstSig = result.signatures[0];
        let isValid = false;

        try {
            await firstSig.verified;
            isValid = true;
        } catch {
            isValid = false;
        }

        return {
            status: isValid ? "valid" : "invalid",
            kind: "mime",
            fingerprint,
            keyId,
            userIds,
            wkdMethod,
            wkdUrl,
            errorMessage: isValid ? null : "Signature verification failed.",
        };
    } catch (error: unknown) {
        return {
            status: "error",
            kind: signed.kind,
            fingerprint: null,
            keyId: null,
            userIds: [],
            wkdMethod,
            wkdUrl,
            errorMessage: error instanceof Error ? error.message : String(error),
        };
    }
}
