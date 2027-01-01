/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { getRandomValues, randomUUID } from "expo-crypto";
import { deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";
import { atom } from "jotai";

import {
    decodeBase64ToUint8Array,
    encodeBytesToBase64,
    hasWebCryptoSubtle,
    inspectPgpKeyInput,
} from "@/src/mail";
import { getAppDatabase, logError, logInfo, logWarn } from "@/src/utils";

import {
    clearAccountPgpPassphrase,
    getAccountPgpPassphrase,
    getAccountPgpPrivateKey,
    legacyPgpPrivateKeyStorageKey,
    listAccounts,
    setAccountPgpKeyId,
} from "@/src/state/account";
import type { StoredAccount } from "@/src/state/account";

export type PgpKeyKind = "private" | "public";
export type PgpKeySource = "import" | "wkd";

export interface StoredPgpKey {
    id: string;
    label: string | null;
    fingerprint: string;
    keyId: string;
    userIds: Array<string>;
    algorithm: string | null;
    kind: PgpKeyKind;
    source: PgpKeySource;
    sourceUrl: string | null;
    publicKeyArmored: string;
    hasPrivateKey: boolean;
    isPassphraseProtected: boolean;
    expiresAt: number | null;
    keyCreatedAt: number | null;
    importedAt: number;
}

export interface ImportPgpKeyOptions {
    armored: string | null;
    binary: Uint8Array | null;
    label: string | null;
    source: PgpKeySource;
    sourceUrl: string | null;
}

interface RawPgpKeyRow {
    id: string;
    label: string | null;
    fingerprint: string;
    keyId: string;
    userIdsJson: string;
    algorithm: string | null;
    kind: string;
    source: string;
    sourceUrl: string | null;
    publicKeyArmored: string;
    privateKeyCiphertext: string | null;
    privateKeyIv: string | null;
    privateKeyAlgo: string | null;
    isPassphraseProtected: number;
    expiresAt: number | null;
    keyCreatedAt: number | null;
    importedAt: number;
}

interface SubtleCryptoLike {
    importKey: (
        format: "raw",
        keyData: BufferSource,
        algorithm: { name: string },
        extractable: boolean,
        keyUsages: ReadonlyArray<string>,
    ) => Promise<CryptoKey>;
    encrypt: (
        algorithm: { name: string; iv: BufferSource },
        key: CryptoKey,
        data: BufferSource,
    ) => Promise<ArrayBuffer>;
    decrypt: (
        algorithm: { name: string; iv: BufferSource },
        key: CryptoKey,
        data: BufferSource,
    ) => Promise<ArrayBuffer>;
}

const MASTER_KEY_STORAGE_KEY = "jmail.pgp.masterKey";
const AES_GCM_ALGO = "AES-GCM";
const PRIVATE_KEY_CIPHER_LABEL = "aes-256-gcm";
const MASTER_KEY_BYTE_LENGTH = 32;
const IV_BYTE_LENGTH = 12;

const SELECT_PGP_KEYS_SQL = `
SELECT
    id,
    label,
    fingerprint,
    key_id AS keyId,
    user_ids_json AS userIdsJson,
    algorithm,
    kind,
    source,
    source_url AS sourceUrl,
    public_key_armored AS publicKeyArmored,
    private_key_ciphertext AS privateKeyCiphertext,
    private_key_iv AS privateKeyIv,
    private_key_algo AS privateKeyAlgo,
    is_passphrase_protected AS isPassphraseProtected,
    expires_at AS expiresAt,
    key_created_at AS keyCreatedAt,
    imported_at AS importedAt
FROM pgp_keys
ORDER BY kind ASC, imported_at DESC;
`;

const SELECT_PGP_KEY_BY_ID_OR_KEY_ID_SQL = `
SELECT
    id,
    label,
    fingerprint,
    key_id AS keyId,
    user_ids_json AS userIdsJson,
    algorithm,
    kind,
    source,
    source_url AS sourceUrl,
    public_key_armored AS publicKeyArmored,
    private_key_ciphertext AS privateKeyCiphertext,
    private_key_iv AS privateKeyIv,
    private_key_algo AS privateKeyAlgo,
    is_passphrase_protected AS isPassphraseProtected,
    expires_at AS expiresAt,
    key_created_at AS keyCreatedAt,
    imported_at AS importedAt
FROM pgp_keys
WHERE id = ? OR key_id = ?
LIMIT 1;
`;

const SELECT_PGP_KEY_BY_FINGERPRINT_SQL = `
SELECT
    id,
    label,
    fingerprint,
    key_id AS keyId,
    user_ids_json AS userIdsJson,
    algorithm,
    kind,
    source,
    source_url AS sourceUrl,
    public_key_armored AS publicKeyArmored,
    private_key_ciphertext AS privateKeyCiphertext,
    private_key_iv AS privateKeyIv,
    private_key_algo AS privateKeyAlgo,
    is_passphrase_protected AS isPassphraseProtected,
    expires_at AS expiresAt,
    key_created_at AS keyCreatedAt,
    imported_at AS importedAt
FROM pgp_keys
WHERE fingerprint = ?
LIMIT 1;
`;

const INSERT_PGP_KEY_SQL = `
INSERT INTO pgp_keys (
    id,
    label,
    fingerprint,
    key_id,
    user_ids_json,
    algorithm,
    kind,
    source,
    source_url,
    public_key_armored,
    private_key_ciphertext,
    private_key_iv,
    private_key_algo,
    is_passphrase_protected,
    expires_at,
    key_created_at,
    imported_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
`;

const UPDATE_PGP_KEY_SQL = `
UPDATE pgp_keys
SET
    label = ?,
    key_id = ?,
    user_ids_json = ?,
    algorithm = ?,
    kind = ?,
    source = ?,
    source_url = ?,
    public_key_armored = ?,
    private_key_ciphertext = ?,
    private_key_iv = ?,
    private_key_algo = ?,
    is_passphrase_protected = ?,
    expires_at = ?,
    key_created_at = ?,
    imported_at = ?
WHERE id = ?;
`;

const DELETE_PGP_KEY_SQL = "DELETE FROM pgp_keys WHERE id = ?;";
const UNLINK_ACCOUNTS_FOR_KEY_SQL = "UPDATE accounts SET pgp_key_id = NULL WHERE pgp_key_id = ?;";

function keyPassphraseStorageKey(id: string): string {
    return `jmail.pgp.key.${id}.passphrase`;
}

function getSubtleCrypto(): SubtleCryptoLike {
    if (!hasWebCryptoSubtle()) {
        throw new Error(
            "WebCrypto (crypto.subtle) is unavailable; cannot encrypt or decrypt OpenPGP private keys.",
        );
    }

    const scope = globalThis as unknown as {
        crypto: { subtle: SubtleCryptoLike };
    };

    return scope.crypto.subtle;
}

function toArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return copy;
}

function safeParseUserIds(json: string): Array<string> {
    try {
        const parsed: unknown = JSON.parse(json);

        if (!Array.isArray(parsed)) {
            return [];
        }

        const out: Array<string> = [];

        for (const item of parsed) {
            if (typeof item === "string") {
                out.push(item);
            }
        }

        return out;
    } catch {
        return [];
    }
}

function mapPgpKeyRow(row: RawPgpKeyRow): StoredPgpKey {
    const kind: PgpKeyKind = row.kind === "private" ? "private" : "public";
    const source: PgpKeySource = row.source === "wkd" ? "wkd" : "import";

    return {
        id: row.id,
        label: row.label,
        fingerprint: row.fingerprint,
        keyId: row.keyId,
        userIds: safeParseUserIds(row.userIdsJson),
        algorithm: row.algorithm,
        kind,
        source,
        sourceUrl: row.sourceUrl,
        publicKeyArmored: row.publicKeyArmored,
        hasPrivateKey: row.privateKeyCiphertext !== null && row.privateKeyIv !== null,
        isPassphraseProtected: row.isPassphraseProtected === 1,
        expiresAt: row.expiresAt,
        keyCreatedAt: row.keyCreatedAt,
        importedAt: row.importedAt,
    };
}

async function getOrCreateMasterKey(): Promise<CryptoKey> {
    const subtle = getSubtleCrypto();
    let stored = await getItemAsync(MASTER_KEY_STORAGE_KEY);
    let rawBytes: Uint8Array;

    if (stored === null) {
        rawBytes = new Uint8Array(MASTER_KEY_BYTE_LENGTH);
        getRandomValues(rawBytes);
        stored = encodeBytesToBase64(rawBytes);
        await setItemAsync(MASTER_KEY_STORAGE_KEY, stored);
    } else {
        rawBytes = decodeBase64ToUint8Array(stored);

        if (rawBytes.byteLength !== MASTER_KEY_BYTE_LENGTH) {
            throw new Error("Stored OpenPGP master key has an unexpected length.");
        }
    }

    return subtle.importKey("raw", toArrayBufferView(rawBytes), { name: AES_GCM_ALGO }, false, [
        "encrypt",
        "decrypt",
    ]);
}

async function encryptPrivateKeyAtRest(armoredPrivateKey: string): Promise<{
    ciphertext: string;
    iv: string;
    algo: string;
}> {
    const subtle = getSubtleCrypto();
    const key = await getOrCreateMasterKey();
    const ivBytes = new Uint8Array(IV_BYTE_LENGTH);
    getRandomValues(ivBytes);

    const plaintextBytes = new TextEncoder().encode(armoredPrivateKey);
    const encryptedBuffer = await subtle.encrypt(
        { name: AES_GCM_ALGO, iv: toArrayBufferView(ivBytes) },
        key,
        toArrayBufferView(plaintextBytes),
    );

    return {
        ciphertext: encodeBytesToBase64(new Uint8Array(encryptedBuffer)),
        iv: encodeBytesToBase64(ivBytes),
        algo: PRIVATE_KEY_CIPHER_LABEL,
    };
}

async function decryptPrivateKeyAtRest(
    ciphertextBase64: string,
    ivBase64: string,
): Promise<string> {
    const subtle = getSubtleCrypto();
    const key = await getOrCreateMasterKey();
    const ivBytes = decodeBase64ToUint8Array(ivBase64);
    const ciphertextBytes = decodeBase64ToUint8Array(ciphertextBase64);

    const decryptedBuffer = await subtle.decrypt(
        { name: AES_GCM_ALGO, iv: toArrayBufferView(ivBytes) },
        key,
        toArrayBufferView(ciphertextBytes),
    );

    return new TextDecoder().decode(new Uint8Array(decryptedBuffer));
}

export function listPgpKeys(): Array<StoredPgpKey> {
    const db = getAppDatabase();
    const rows = db.getAllSync<RawPgpKeyRow>(SELECT_PGP_KEYS_SQL);
    return rows.map(mapPgpKeyRow);
}

export function getPgpKeyByIdOrKeyId(idOrKeyId: string): StoredPgpKey | null {
    const db = getAppDatabase();
    const row = db.getFirstSync<RawPgpKeyRow>(
        SELECT_PGP_KEY_BY_ID_OR_KEY_ID_SQL,
        idOrKeyId,
        idOrKeyId,
    );

    if (row === null) {
        return null;
    }

    return mapPgpKeyRow(row);
}

export async function importPgpKey(options: ImportPgpKeyOptions): Promise<StoredPgpKey> {
    const inspected = await inspectPgpKeyInput(options.armored, options.binary);
    const db = getAppDatabase();
    const existing = db.getFirstSync<RawPgpKeyRow>(
        SELECT_PGP_KEY_BY_FINGERPRINT_SQL,
        inspected.details.fingerprint,
    );

    let privateCiphertext: string | null = existing !== null ? existing.privateKeyCiphertext : null;
    let privateIv: string | null = existing !== null ? existing.privateKeyIv : null;
    let privateAlgo = existing !== null ? existing.privateKeyAlgo : null;
    let kind: PgpKeyKind =
        existing !== null && existing.kind === "private" ? "private" : inspected.kind;
    let isPassphraseProtected =
        existing !== null && existing.kind === "private"
            ? existing.isPassphraseProtected === 1
            : inspected.isPassphraseProtected;

    if (inspected.kind === "private" && inspected.armoredPrivateKey !== null) {
        const encrypted = await encryptPrivateKeyAtRest(inspected.armoredPrivateKey);
        privateCiphertext = encrypted.ciphertext;
        privateIv = encrypted.iv;
        privateAlgo = encrypted.algo;
        kind = "private";
        isPassphraseProtected = inspected.isPassphraseProtected;
    }

    const nowMs = Date.now();
    const resolvedLabel =
        options.label !== null && options.label.trim().length > 0
            ? options.label.trim()
            : existing !== null
              ? existing.label
              : null;
    const resolvedSourceUrl =
        options.sourceUrl !== null
            ? options.sourceUrl
            : existing !== null
              ? existing.sourceUrl
              : null;

    if (existing !== null) {
        db.runSync(
            UPDATE_PGP_KEY_SQL,
            resolvedLabel,
            inspected.details.keyId,
            JSON.stringify(inspected.details.userIds),
            inspected.details.algorithm,
            kind,
            options.source,
            resolvedSourceUrl,
            inspected.details.publicKeyArmored,
            privateCiphertext,
            privateIv,
            privateAlgo,
            isPassphraseProtected ? 1 : 0,
            inspected.details.expiresAtMs,
            inspected.details.createdAtMs,
            nowMs,
            existing.id,
        );

        logInfo(
            "pgp-keys",
            "Updated stored OpenPGP key",
            JSON.stringify({
                id: existing.id,
                keyId: inspected.details.keyId,
                kind,
                source: options.source,
            }),
        );

        return {
            id: existing.id,
            label: resolvedLabel,
            fingerprint: inspected.details.fingerprint,
            keyId: inspected.details.keyId,
            userIds: inspected.details.userIds,
            algorithm: inspected.details.algorithm,
            kind,
            source: options.source,
            sourceUrl: resolvedSourceUrl,
            publicKeyArmored: inspected.details.publicKeyArmored,
            hasPrivateKey: privateCiphertext !== null && privateIv !== null,
            isPassphraseProtected,
            expiresAt: inspected.details.expiresAtMs,
            keyCreatedAt: inspected.details.createdAtMs,
            importedAt: nowMs,
        };
    }

    const id = randomUUID();
    db.runSync(
        INSERT_PGP_KEY_SQL,
        id,
        resolvedLabel,
        inspected.details.fingerprint,
        inspected.details.keyId,
        JSON.stringify(inspected.details.userIds),
        inspected.details.algorithm,
        kind,
        options.source,
        resolvedSourceUrl,
        inspected.details.publicKeyArmored,
        privateCiphertext,
        privateIv,
        privateAlgo,
        isPassphraseProtected ? 1 : 0,
        inspected.details.expiresAtMs,
        inspected.details.createdAtMs,
        nowMs,
    );

    logInfo(
        "pgp-keys",
        "Imported OpenPGP key",
        JSON.stringify({
            id,
            keyId: inspected.details.keyId,
            kind,
            source: options.source,
        }),
    );

    return {
        id,
        label: resolvedLabel,
        fingerprint: inspected.details.fingerprint,
        keyId: inspected.details.keyId,
        userIds: inspected.details.userIds,
        algorithm: inspected.details.algorithm,
        kind,
        source: options.source,
        sourceUrl: resolvedSourceUrl,
        publicKeyArmored: inspected.details.publicKeyArmored,
        hasPrivateKey: privateCiphertext !== null && privateIv !== null,
        isPassphraseProtected,
        expiresAt: inspected.details.expiresAtMs,
        keyCreatedAt: inspected.details.createdAtMs,
        importedAt: nowMs,
    };
}

export async function getDecryptedPrivateKeyArmored(idOrKeyId: string): Promise<string | null> {
    const db = getAppDatabase();
    const row = db.getFirstSync<RawPgpKeyRow>(
        SELECT_PGP_KEY_BY_ID_OR_KEY_ID_SQL,
        idOrKeyId,
        idOrKeyId,
    );

    if (row === null || row.privateKeyCiphertext === null || row.privateKeyIv === null) {
        return null;
    }

    return decryptPrivateKeyAtRest(row.privateKeyCiphertext, row.privateKeyIv);
}

export async function getStoredKeyPassphrase(keyRowId: string): Promise<string | null> {
    return getItemAsync(keyPassphraseStorageKey(keyRowId));
}

export async function saveStoredKeyPassphrase(keyRowId: string, passphrase: string): Promise<void> {
    await setItemAsync(keyPassphraseStorageKey(keyRowId), passphrase);
}

export async function clearStoredKeyPassphrase(keyRowId: string): Promise<void> {
    await deleteItemAsync(keyPassphraseStorageKey(keyRowId));
}

export async function deletePgpKey(id: string): Promise<void> {
    const db = getAppDatabase();
    const existing = db.getFirstSync<RawPgpKeyRow>(SELECT_PGP_KEY_BY_ID_OR_KEY_ID_SQL, id, id);

    if (existing === null) {
        return;
    }

    db.withTransactionSync(function removeKey(): void {
        db.runSync(UNLINK_ACCOUNTS_FOR_KEY_SQL, existing.keyId);
        db.runSync(DELETE_PGP_KEY_SQL, existing.id);
    });
    await deleteItemAsync(keyPassphraseStorageKey(existing.id));
    logInfo(
        "pgp-keys",
        "Deleted OpenPGP key",
        JSON.stringify({ id: existing.id, keyId: existing.keyId }),
    );
}

let migrationPromise: Promise<{
    migratedCount: number;
    updatedAccounts: Array<StoredAccount>;
}> | null = null;

export function migrateLegacyPgpKeysAsync(): Promise<{
    migratedCount: number;
    updatedAccounts: Array<StoredAccount>;
}> {
    if (migrationPromise !== null) {
        return migrationPromise;
    }

    migrationPromise = (async function runMigration(): Promise<{
        migratedCount: number;
        updatedAccounts: Array<StoredAccount>;
    }> {
        if (!hasWebCryptoSubtle()) {
            logWarn(
                "pgp-keys",
                "Skipped legacy OpenPGP key migration because WebCrypto is unavailable",
                null,
            );
            return { migratedCount: 0, updatedAccounts: listAccounts() };
        }

        const accounts = listAccounts();
        let migratedCount = 0;

        for (const account of accounts) {
            try {
                const legacyArmored = await getAccountPgpPrivateKey(account.id);

                if (legacyArmored === null || legacyArmored.trim().length === 0) {
                    continue;
                }

                const imported = await importPgpKey({
                    armored: legacyArmored,
                    binary: null,
                    label: `${account.label} signing key`,
                    source: "import",
                    sourceUrl: null,
                });

                if (account.pgpKeyId === null) {
                    setAccountPgpKeyId(account.id, imported.keyId);
                }

                const legacyPassphrase = await getAccountPgpPassphrase(account.id);

                if (legacyPassphrase !== null && legacyPassphrase.length > 0) {
                    await saveStoredKeyPassphrase(imported.id, legacyPassphrase);
                    await clearAccountPgpPassphrase(account.id);
                }

                await deleteItemAsync(legacyPgpPrivateKeyStorageKey(account.id));
                migratedCount += 1;

                logInfo(
                    "pgp-keys",
                    "Migrated legacy OpenPGP private key to encrypted pgp_keys storage",
                    JSON.stringify({ accountId: account.id, keyId: imported.keyId }),
                );
            } catch (error: unknown) {
                const details = error instanceof Error ? error.message : String(error);
                logError(
                    "pgp-keys",
                    `Failed migrating legacy OpenPGP key for account ${account.id}`,
                    details,
                );
            }
        }

        return { migratedCount, updatedAccounts: listAccounts() };
    })();

    return migrationPromise;
}

export const pgpKeysAtom = atom<Array<StoredPgpKey>>(listPgpKeys());
