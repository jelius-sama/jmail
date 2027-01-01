/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { getRandomValues } from "expo-crypto";
import type * as OpenPgpModule from "openpgp";

import { logError } from "@/src/utils";

import type { ParsedPgpSignatureInfo } from "./mime-parser";
import type { WkdLookupMethod } from "./wkd";

export type PgpVerificationStatus = "unsigned" | "valid" | "invalid" | "no-key" | "error";
export type PgpDecryptStatus = "decrypted" | "needs-passphrase" | "missing-key" | "error";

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

export interface PgpDecryptResult {
    status: PgpDecryptStatus;
    plaintext: string | null;
    verification: PgpVerificationResult | null;
    errorMessage: string | null;
}

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const WEBCRYPTO_MISSING_MESSAGE =
    "OpenPGP requires WebCrypto (crypto.subtle) via react-native-quick-crypto, which is not available in this runtime.";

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

export function hasWebCryptoSubtle(): boolean {
    const scope = globalThis as unknown as {
        crypto: { subtle: unknown } | undefined;
    };

    if (scope.crypto === undefined) {
        return false;
    }

    return typeof scope.crypto.subtle === "object" && scope.crypto.subtle !== null;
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

type OpenPgpApi = typeof OpenPgpModule;
type PacketListInstance = OpenPgpModule.PacketList<OpenPgpModule.AnyPacket>;

interface MutablePacketList {
    push: (item: unknown) => number;
}

let cachedOpenPgp: OpenPgpApi | null = null;

async function loadOpenPgp(): Promise<OpenPgpApi> {
    if (cachedOpenPgp !== null) {
        return cachedOpenPgp;
    }

    // Dynamic import prevents openpgp v6 from calling crypto.subtle at app startup.
    const openpgp = await import("openpgp");
    const proto = openpgp.PacketList.prototype as unknown as {
        concat: (...items: Array<unknown>) => PacketListInstance;
        slice: (start: number | undefined, end: number | undefined) => PacketListInstance;
        jmailPatchedArraySpecies: boolean | undefined;
    };

    // Hermes does not honor Symbol.species on Array.prototype.concat / slice for
    // Array subclasses, so `packets = packets.concat(...)` inside
    // Message.prototype.verify returns a plain Array missing `filterByTag`.
    if (proto.jmailPatchedArraySpecies !== true) {
        proto.concat = function concatPacketList(
            this: PacketListInstance,
            ...items: Array<unknown>
        ): PacketListInstance {
            const merged = new openpgp.PacketList();
            const target = merged as unknown as MutablePacketList;
            const selfItems = Array.prototype.slice.call(this) as Array<unknown>;

            for (let i = 0; i < selfItems.length; i += 1) {
                target.push(selfItems[i]);
            }

            for (const item of items) {
                if (Array.isArray(item)) {
                    const entryList = item as Array<unknown>;

                    for (let i = 0; i < entryList.length; i += 1) {
                        target.push(entryList[i]);
                    }
                } else {
                    target.push(item);
                }
            }

            return merged;
        };

        proto.slice = function slicePacketList(
            this: PacketListInstance,
            start: number | undefined,
            end: number | undefined,
        ): PacketListInstance {
            const raw = Array.prototype.slice.call(this, start, end) as Array<unknown>;
            const sliced = new openpgp.PacketList();
            const target = sliced as unknown as MutablePacketList;

            for (let i = 0; i < raw.length; i += 1) {
                target.push(raw[i]);
            }

            return sliced;
        };

        proto.jmailPatchedArraySpecies = true;
    }

    cachedOpenPgp = openpgp;
    return openpgp;
}

export async function inspectPublicKeyBytes(
    binaryKey: Uint8Array,
): Promise<ParsedPublicKeySummary> {
    ensureWebCryptoRandom();

    if (!hasWebCryptoSubtle()) {
        throw new Error(WEBCRYPTO_MISSING_MESSAGE);
    }

    const openpgp = await loadOpenPgp();
    const key = await openpgp.readKey({ binaryKey });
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

    if (!hasWebCryptoSubtle()) {
        const wkdNote =
            wkdMethod !== null
                ? ` WKD key was found (${wkdMethod}), but cannot be verified yet.`
                : "";
        return {
            status: "error",
            kind: signed.kind,
            fingerprint: null,
            keyId: null,
            userIds: [],
            wkdMethod,
            wkdUrl,
            errorMessage: `${WEBCRYPTO_MISSING_MESSAGE}${wkdNote}`,
        };
    }

    try {
        const openpgp = await loadOpenPgp();
        const key = await openpgp.readKey({ binaryKey: publicKeyBytes });
        const fingerprint = key.getFingerprint().toUpperCase();
        const keyId = fingerprint.slice(-16);
        const userIds = key.getUserIDs();

        if (signed.kind === "inline") {
            const message = await openpgp.readCleartextMessage({
                cleartextMessage: signed.signedText,
            });
            const result = await openpgp.verify({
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
        const message = await openpgp.createMessage({ text: canonicalBody });
        const signature = await openpgp.readSignature({
            armoredSignature: signed.signatureArmored,
        });
        const result = await openpgp.verify({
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

function collectMissingGlobals(): Array<string> {
    const missing: Array<string> = [];
    const scope = globalThis as unknown as Record<string, unknown>;

    for (const name of [
        "ReadableStream",
        "WritableStream",
        "TransformStream",
        "TextEncoder",
        "TextDecoder",
        "btoa",
        "atob",
        "Buffer",
    ]) {
        if (typeof scope[name] !== "function") {
            missing.push(name);
        }
    }

    const cryptoVal = scope["crypto"];

    if (typeof cryptoVal !== "object" || cryptoVal === null) {
        missing.push("crypto");
        return missing;
    }

    const cryptoRecord = cryptoVal as Record<string, unknown>;

    if (typeof cryptoRecord["getRandomValues"] !== "function") {
        missing.push("crypto.getRandomValues");
    }

    const subtleVal = cryptoRecord["subtle"];

    if (typeof subtleVal !== "object" || subtleVal === null) {
        missing.push("crypto.subtle");
        return missing;
    }

    const subtleRecord = subtleVal as Record<string, unknown>;

    for (const method of [
        "digest",
        "importKey",
        "exportKey",
        "encrypt",
        "decrypt",
        "sign",
        "verify",
        "deriveBits",
        "deriveKey",
        "wrapKey",
        "unwrapKey",
        "generateKey",
    ]) {
        if (typeof subtleRecord[method] !== "function") {
            missing.push(`crypto.subtle.${method}`);
        }
    }

    return missing;
}

function formatDecryptError(
    step: string,
    error: unknown,
): { message: string; stack: string | null } {
    const baseMessage = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error && error.stack !== undefined ? error.stack : null;
    const lines: Array<string> = [`${baseMessage} [step: ${step}]`];

    if (error instanceof Error) {
        const cause = (error as { cause: unknown }).cause;

        if (cause instanceof Error) {
            lines.push(`Cause: ${cause.name}: ${cause.message}`);

            if (cause.stack !== undefined) {
                lines.push(cause.stack.split("\n").slice(0, 5).join("\n"));
            }
        } else if (stack !== null) {
            lines.push(stack.split("\n").slice(0, 5).join("\n"));
        }
    }

    const missing = collectMissingGlobals();

    if (missing.length > 0) {
        lines.push(`Missing: ${missing.join(", ")}`);
    }

    return { message: lines.join("\n"), stack };
}

export async function decryptPgpEncryptedMessage(
    armoredMessage: string,
    privateKeyArmored: string,
    passphrase: string | null,
    verificationPublicKeyBytes: Uint8Array | null,
    wkdMethod: WkdLookupMethod | null,
    wkdUrl: string | null,
): Promise<PgpDecryptResult> {
    ensureWebCryptoRandom();

    if (!hasWebCryptoSubtle()) {
        return {
            status: "error",
            plaintext: null,
            verification: null,
            errorMessage: WEBCRYPTO_MISSING_MESSAGE,
        };
    }

    let step = "import-openpgp";

    try {
        const openpgp = await loadOpenPgp();
        step = "read-private-key";
        let privateKey = await openpgp.readPrivateKey({ armoredKey: privateKeyArmored });

        if (!privateKey.isDecrypted()) {
            if (passphrase === null || passphrase.length === 0) {
                return {
                    status: "needs-passphrase",
                    plaintext: null,
                    verification: null,
                    errorMessage: null,
                };
            }

            try {
                step = "decrypt-private-key";
                privateKey = await openpgp.decryptKey({ privateKey, passphrase });
            } catch {
                return {
                    status: "needs-passphrase",
                    plaintext: null,
                    verification: null,
                    errorMessage: "Incorrect OpenPGP key passphrase. Please try again.",
                };
            }
        }

        step = "read-verification-key";
        const verificationKey =
            verificationPublicKeyBytes !== null
                ? await openpgp.readKey({ binaryKey: verificationPublicKeyBytes })
                : null;
        step = "read-message";
        const message = await openpgp.readMessage({ armoredMessage });
        step = "decrypt-message";
        const result = await openpgp.decrypt({
            message,
            decryptionKeys: privateKey,
            verificationKeys: verificationKey !== null ? verificationKey.toPublic() : undefined,
            format: "utf8",
        });

        let verification: PgpVerificationResult | null = null;

        if (result.signatures.length > 0) {
            step = "inspect-signature";
            const firstSig = result.signatures[0];
            const sigKeyId = firstSig.keyID.toHex().toUpperCase();

            if (verificationKey === null) {
                verification = {
                    status: "no-key",
                    kind: "mime",
                    fingerprint: null,
                    keyId: sigKeyId,
                    userIds: [],
                    wkdMethod: null,
                    wkdUrl: null,
                    errorMessage: null,
                };
            } else {
                const fingerprint = verificationKey.getFingerprint().toUpperCase();
                const userIds = verificationKey.getUserIDs();
                let isValid = false;

                try {
                    await firstSig.verified;
                    isValid = true;
                } catch {
                    isValid = false;
                }

                verification = {
                    status: isValid ? "valid" : "invalid",
                    kind: "mime",
                    fingerprint,
                    keyId: fingerprint.slice(-16),
                    userIds,
                    wkdMethod,
                    wkdUrl,
                    errorMessage: isValid ? null : "Signature verification failed.",
                };
            }
        }

        return {
            status: "decrypted",
            plaintext: typeof result.data === "string" ? result.data : String(result.data),
            verification,
            errorMessage: null,
        };
    } catch (error: unknown) {
        const formatted = formatDecryptError(step, error);
        logError("pgp", `OpenPGP decryption failed: ${formatted.message}`, formatted.stack);
        return {
            status: "error",
            plaintext: null,
            verification: null,
            errorMessage: formatted.message,
        };
    }
}
