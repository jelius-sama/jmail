/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { getRandomValues } from "expo-crypto";
import type * as OpenPgpModule from "openpgp";

import { logError } from "@/src/utils";

import type { ParsedPgpSignatureInfo } from "@/src/mail/mime-parser";
import type { WkdLookupMethod } from "@/src/mail/wkd";

export type PgpVerificationStatus = "unsigned" | "valid" | "invalid" | "no-key" | "error";
export type PgpDecryptStatus = "decrypted" | "needs-passphrase" | "missing-key" | "error";

export interface ParsedPublicKeySummary {
    fingerprint: string;
    keyId: string;
    userIds: Array<string>;
}

export interface ParsedKeyDetails extends ParsedPublicKeySummary {
    algorithm: string;
    createdAtMs: number | null;
    expiresAtMs: number | null;
    publicKeyArmored: string;
}

export interface InspectedPgpKey {
    kind: "private" | "public";
    details: ParsedKeyDetails;
    isPassphraseProtected: boolean;
    armoredPrivateKey: string | null;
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

export interface PgpOutgoingResult {
    status: "ok" | "needs-passphrase" | "error";
    armoredOutput: string | null;
    errorMessage: string | null;
}

export interface RecipientPublicKeyInput {
    armored: string | null;
    binary: Uint8Array | null;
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

const PGP_PRIVATE_KEY_HEADER = "-----BEGIN PGP PRIVATE KEY BLOCK-----";
const PGP_PUBLIC_KEY_HEADER = "-----BEGIN PGP PUBLIC KEY BLOCK-----";

function formatAlgorithmInfo(info: OpenPgpModule.AlgorithmInfo): string {
    const algo = info.algorithm;
    const upper = algo.toUpperCase();

    if (info.bits !== undefined) {
        return `${upper} ${String(info.bits)}`;
    }

    if (info.curve !== undefined) {
        return info.curve;
    }

    return upper;
}

async function extractKeyDetails(key: OpenPgpModule.Key): Promise<ParsedKeyDetails> {
    const fingerprint = key.getFingerprint().toUpperCase();
    const keyId = fingerprint.slice(-16);
    const userIds = key.getUserIDs();
    const algorithm = formatAlgorithmInfo(key.getAlgorithmInfo());
    const creationTime = key.getCreationTime();
    const createdAtMs = Number.isFinite(creationTime.getTime()) ? creationTime.getTime() : null;

    let expiresAtMs: number | null = null;

    try {
        const expiration = await key.getExpirationTime();

        if (expiration instanceof Date && Number.isFinite(expiration.getTime())) {
            expiresAtMs = expiration.getTime();
        }
    } catch {
        expiresAtMs = null;
    }

    const publicKeyArmored = key.toPublic().armor();

    return {
        fingerprint,
        keyId,
        userIds,
        algorithm,
        createdAtMs,
        expiresAtMs,
        publicKeyArmored,
    };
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

export async function inspectPgpKeyInput(
    armored: string | null,
    binary: Uint8Array | null,
): Promise<InspectedPgpKey> {
    ensureWebCryptoRandom();

    if (!hasWebCryptoSubtle()) {
        throw new Error(WEBCRYPTO_MISSING_MESSAGE);
    }

    const openpgp = await loadOpenPgp();

    if (armored !== null) {
        const trimmed = armored.trim();

        if (trimmed.includes(PGP_PRIVATE_KEY_HEADER)) {
            const privateKey = await openpgp.readPrivateKey({ armoredKey: trimmed });
            const details = await extractKeyDetails(privateKey);
            return {
                kind: "private",
                details,
                isPassphraseProtected: !privateKey.isDecrypted(),
                armoredPrivateKey: trimmed,
            };
        }

        if (trimmed.includes(PGP_PUBLIC_KEY_HEADER)) {
            const publicKey = await openpgp.readKey({ armoredKey: trimmed });
            const details = await extractKeyDetails(publicKey);
            return {
                kind: "public",
                details,
                isPassphraseProtected: false,
                armoredPrivateKey: null,
            };
        }

        throw new Error("Expected an ASCII-armored OpenPGP public or private key block.");
    }

    if (binary !== null) {
        try {
            const publicKey = await openpgp.readKey({ binaryKey: binary });
            const details = await extractKeyDetails(publicKey);
            return {
                kind: "public",
                details,
                isPassphraseProtected: false,
                armoredPrivateKey: null,
            };
        } catch {
            const privateKey = await openpgp.readPrivateKey({ binaryKey: binary });
            const details = await extractKeyDetails(privateKey);
            return {
                kind: "private",
                details,
                isPassphraseProtected: !privateKey.isDecrypted(),
                armoredPrivateKey: privateKey.armor(),
            };
        }
    }

    throw new Error("No OpenPGP key data provided.");
}

export async function verifyPrivateKeyPassphrase(
    armoredPrivateKey: string,
    passphrase: string,
): Promise<boolean> {
    ensureWebCryptoRandom();

    if (!hasWebCryptoSubtle()) {
        throw new Error(WEBCRYPTO_MISSING_MESSAGE);
    }

    const openpgp = await loadOpenPgp();
    const privateKey = await openpgp.readPrivateKey({ armoredKey: armoredPrivateKey });

    if (privateKey.isDecrypted()) {
        return true;
    }

    try {
        await openpgp.decryptKey({ privateKey, passphrase });
        return true;
    } catch {
        return false;
    }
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

    try {
        const openpgp = await loadOpenPgp();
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

        const verificationKey =
            verificationPublicKeyBytes !== null
                ? await openpgp.readKey({ binaryKey: verificationPublicKeyBytes })
                : null;
        const message = await openpgp.readMessage({ armoredMessage });
        const result = await openpgp.decrypt({
            message,
            decryptionKeys: privateKey,
            verificationKeys: verificationKey !== null ? verificationKey.toPublic() : undefined,
            format: "utf8",
        });

        let verification: PgpVerificationResult | null = null;

        if (result.signatures.length > 0) {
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
        const message = error instanceof Error ? error.message : String(error);
        const stack = error instanceof Error && error.stack !== undefined ? error.stack : null;
        logError("pgp", `OpenPGP decryption failed: ${message}`, stack);
        return {
            status: "error",
            plaintext: null,
            verification: null,
            errorMessage: message,
        };
    }
}

async function unlockPrivateKey(
    openpgp: OpenPgpApi,
    privateKeyArmored: string,
    passphrase: string | null,
): Promise<{
    key: OpenPgpModule.PrivateKey | null;
    status: "ok" | "needs-passphrase" | "error";
    errorMessage: string | null;
}> {
    let privateKey = await openpgp.readPrivateKey({ armoredKey: privateKeyArmored });

    if (!privateKey.isDecrypted()) {
        if (passphrase === null || passphrase.length === 0) {
            return { key: null, status: "needs-passphrase", errorMessage: null };
        }

        try {
            privateKey = await openpgp.decryptKey({ privateKey, passphrase });
        } catch {
            return {
                key: null,
                status: "needs-passphrase",
                errorMessage: "Incorrect OpenPGP key passphrase. Please try again.",
            };
        }
    }

    return { key: privateKey, status: "ok", errorMessage: null };
}

export async function signPgpMimeContent(
    canonicalMimeEntity: string,
    privateKeyArmored: string,
    passphrase: string | null,
): Promise<PgpOutgoingResult> {
    ensureWebCryptoRandom();

    if (!hasWebCryptoSubtle()) {
        return {
            status: "error",
            armoredOutput: null,
            errorMessage: WEBCRYPTO_MISSING_MESSAGE,
        };
    }

    try {
        const openpgp = await loadOpenPgp();
        const unlocked = await unlockPrivateKey(openpgp, privateKeyArmored, passphrase);

        if (unlocked.key === null) {
            return {
                status: unlocked.status,
                armoredOutput: null,
                errorMessage: unlocked.errorMessage,
            };
        }

        const canonical = canonicalizeCrlf(canonicalMimeEntity);
        const message = await openpgp.createMessage({ text: canonical });
        const signDetached = openpgp.sign as unknown as (options: {
            message: OpenPgpModule.Message<string>;
            signingKeys: OpenPgpModule.PrivateKey;
            detached: true;
            format: "armored";
        }) => Promise<string>;
        const signature = await signDetached({
            message,
            signingKeys: unlocked.key,
            detached: true,
            format: "armored",
        });

        return {
            status: "ok",
            armoredOutput: signature,
            errorMessage: null,
        };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logError("pgp", `OpenPGP signing failed: ${message}`, null);
        return { status: "error", armoredOutput: null, errorMessage: message };
    }
}

export async function encryptPgpMimeContent(
    canonicalMimeEntity: string,
    recipientKeys: ReadonlyArray<RecipientPublicKeyInput>,
    signingPrivateKeyArmored: string | null,
    signingPassphrase: string | null,
): Promise<PgpOutgoingResult> {
    ensureWebCryptoRandom();

    if (!hasWebCryptoSubtle()) {
        return {
            status: "error",
            armoredOutput: null,
            errorMessage: WEBCRYPTO_MISSING_MESSAGE,
        };
    }

    try {
        const openpgp = await loadOpenPgp();
        const encryptionKeys: Array<OpenPgpModule.PublicKey> = [];
        const seenFingerprints = new Set<string>();

        for (const entry of recipientKeys) {
            let publicKey: OpenPgpModule.PublicKey | null = null;

            if (entry.armored !== null) {
                const key = await openpgp.readKey({ armoredKey: entry.armored });
                publicKey = key.toPublic();
            } else if (entry.binary !== null) {
                const key = await openpgp.readKey({ binaryKey: entry.binary });
                publicKey = key.toPublic();
            }

            if (publicKey === null) {
                continue;
            }

            const fingerprint = publicKey.getFingerprint().toLowerCase();

            if (seenFingerprints.has(fingerprint)) {
                continue;
            }

            seenFingerprints.add(fingerprint);
            encryptionKeys.push(publicKey);
        }

        if (encryptionKeys.length === 0) {
            return {
                status: "error",
                armoredOutput: null,
                errorMessage: "No valid recipient public keys found for encryption.",
            };
        }

        let signingKey: OpenPgpModule.PrivateKey | null = null;

        if (signingPrivateKeyArmored !== null) {
            const unlocked = await unlockPrivateKey(
                openpgp,
                signingPrivateKeyArmored,
                signingPassphrase,
            );

            if (unlocked.key === null) {
                return {
                    status: unlocked.status,
                    armoredOutput: null,
                    errorMessage: unlocked.errorMessage,
                };
            }

            signingKey = unlocked.key;
        }

        const canonical = canonicalizeCrlf(canonicalMimeEntity);
        const message = await openpgp.createMessage({ text: canonical });
        const encryptMessage = openpgp.encrypt as unknown as (options: {
            message: OpenPgpModule.Message<string>;
            encryptionKeys: Array<OpenPgpModule.PublicKey>;
            signingKeys: OpenPgpModule.PrivateKey | undefined;
            format: "armored";
        }) => Promise<string>;
        const encrypted = await encryptMessage({
            message,
            encryptionKeys,
            signingKeys: signingKey !== null ? signingKey : undefined,
            format: "armored",
        });

        return {
            status: "ok",
            armoredOutput: encrypted,
            errorMessage: null,
        };
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        logError("pgp", `OpenPGP encryption failed: ${message}`, null);
        return { status: "error", armoredOutput: null, errorMessage: message };
    }
}
