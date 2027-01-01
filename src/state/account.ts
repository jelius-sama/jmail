/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { randomUUID } from "expo-crypto";
import { deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";
import { atom } from "jotai";

import { inferMailSecurity } from "@/src/mail";
import type { MailSecurity } from "@/src/mail";
import { getAppDatabase, logInfo } from "@/src/utils";
import type { ServerFieldErrors, ServerFormState } from "@/src/views";

import { deleteMailForAccount } from "@/src/state/mail-store";
import { DEFAULT_ACCOUNT_SETTINGS } from "@/src/state/settings";

export interface StoredAccount {
    id: string;
    label: string;
    email: string;
    badgeColor: string | null;
    signature: string | null;
    imapHost: string;
    imapPort: number;
    imapSecurity: MailSecurity;
    imapUsername: string;
    smtpHost: string;
    smtpPort: number;
    smtpSecurity: MailSecurity;
    smtpUseSameCredentials: boolean;
    smtpUsername: string;
    copyTo: string;
    cacheHeaders: boolean;
    pgpKeyId: string | null;
    pgpAutoSign: boolean;
    pgpAttachKey: boolean;
    pgpOpportunisticEncrypt: boolean;
    createdAt: number;
}

export interface AccountUpdateInput {
    label: string;
    email: string;
    badgeColor: string | null;
    signature: string | null;
    imapHost: string;
    imapPort: number;
    imapSecurity: MailSecurity;
    imapUsername: string;
    imapPassword: string | null;
    smtpHost: string;
    smtpPort: number;
    smtpSecurity: MailSecurity;
    smtpUseSameCredentials: boolean;
    smtpUsername: string;
    smtpPassword: string | null;
    pgpKeyId: string | null;
}

export interface AccountCredentials {
    imapPassword: string;
    smtpPassword: string;
}

export interface OnboardingFormValues {
    email: string;
    label: string;
    imap: ServerFormState;
    smtp: ServerFormState;
    useSameCredentials: boolean;
    pgpPrivateKeyArmored: string | null;
}

export interface OnboardingValidationErrors {
    email: string | null;
    imap: ServerFieldErrors;
    smtp: ServerFieldErrors;
}

export type { ServerFieldErrors };

interface RawAccountRow {
    id: string;
    label: string;
    email: string;
    badgeColor: string | null;
    signature: string | null;
    imapHost: string;
    imapPort: number;
    imapSecurity: string;
    imapUsername: string;
    smtpHost: string;
    smtpPort: number;
    smtpSecurity: string;
    smtpUseSameCredentials: number;
    smtpUsername: string;
    copyTo: string;
    cacheHeaders: number;
    pgpKeyId: string | null;
    pgpAutoSign: number;
    pgpAttachKey: number;
    pgpOpportunisticEncrypt: number;
    createdAt: number;
}

const SELECT_ACCOUNTS_SQL = `
SELECT
    id,
    label,
    email,
    badge_color AS badgeColor,
    signature,
    imap_host AS imapHost,
    imap_port AS imapPort,
    imap_security AS imapSecurity,
    imap_username AS imapUsername,
    smtp_host AS smtpHost,
    smtp_port AS smtpPort,
    smtp_security AS smtpSecurity,
    smtp_use_same_credentials AS smtpUseSameCredentials,
    smtp_username AS smtpUsername,
    copy_to AS copyTo,
    cache_headers AS cacheHeaders,
    pgp_key_id AS pgpKeyId,
    pgp_auto_sign AS pgpAutoSign,
    pgp_attach_key AS pgpAttachKey,
    pgp_opportunistic_encrypt AS pgpOpportunisticEncrypt,
    created_at AS createdAt
FROM accounts
ORDER BY created_at ASC;
`;

const SELECT_ACCOUNT_BY_ID_SQL = `
SELECT
    id,
    label,
    email,
    badge_color AS badgeColor,
    signature,
    imap_host AS imapHost,
    imap_port AS imapPort,
    imap_security AS imapSecurity,
    imap_username AS imapUsername,
    smtp_host AS smtpHost,
    smtp_port AS smtpPort,
    smtp_security AS smtpSecurity,
    smtp_use_same_credentials AS smtpUseSameCredentials,
    smtp_username AS smtpUsername,
    copy_to AS copyTo,
    cache_headers AS cacheHeaders,
    pgp_key_id AS pgpKeyId,
    pgp_auto_sign AS pgpAutoSign,
    pgp_attach_key AS pgpAttachKey,
    pgp_opportunistic_encrypt AS pgpOpportunisticEncrypt,
    created_at AS createdAt
FROM accounts
WHERE id = ?
LIMIT 1;
`;

const UPDATE_ACCOUNT_SQL = `
UPDATE accounts
SET
    label = ?,
    email = ?,
    badge_color = ?,
    signature = ?,
    imap_host = ?,
    imap_port = ?,
    imap_security = ?,
    imap_username = ?,
    smtp_host = ?,
    smtp_port = ?,
    smtp_security = ?,
    smtp_use_same_credentials = ?,
    smtp_username = ?,
    pgp_key_id = ?
WHERE id = ?;
`;

const UPDATE_ACCOUNT_PGP_KEY_ID_SQL = "UPDATE accounts SET pgp_key_id = ? WHERE id = ?;";

const INSERT_ACCOUNT_SQL = `
INSERT INTO accounts (
    id,
    label,
    email,
    imap_host,
    imap_port,
    imap_security,
    imap_username,
    smtp_host,
    smtp_port,
    smtp_security,
    smtp_use_same_credentials,
    smtp_username,
    copy_to,
    cache_headers,
    pgp_key_id,
    pgp_auto_sign,
    pgp_attach_key,
    pgp_opportunistic_encrypt,
    created_at
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
`;

const DELETE_ACCOUNT_SQL = "DELETE FROM accounts WHERE id = ?;";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isMailSecurity(value: string): value is MailSecurity {
    return value === "ssl-tls" || value === "starttls" || value === "none";
}

function imapPasswordKey(accountId: string): string {
    return `jmail.account.${accountId}.imap.password`;
}

function smtpPasswordKey(accountId: string): string {
    return `jmail.account.${accountId}.smtp.password`;
}

export function legacyPgpPrivateKeyStorageKey(accountId: string): string {
    return `jmail.account.${accountId}.pgp.privateKey`;
}

function pgpPrivateKeyStorageKey(accountId: string): string {
    return legacyPgpPrivateKeyStorageKey(accountId);
}

function pgpPassphraseStorageKey(accountId: string): string {
    return `jmail.account.${accountId}.pgp.passphrase`;
}

function mapAccountRow(row: RawAccountRow): StoredAccount {
    return {
        id: row.id,
        label: row.label,
        email: row.email,
        badgeColor: row.badgeColor,
        signature: row.signature,
        imapHost: row.imapHost,
        imapPort: row.imapPort,
        imapSecurity: isMailSecurity(row.imapSecurity) ? row.imapSecurity : "ssl-tls",
        imapUsername: row.imapUsername,
        smtpHost: row.smtpHost,
        smtpPort: row.smtpPort,
        smtpSecurity: isMailSecurity(row.smtpSecurity) ? row.smtpSecurity : "ssl-tls",
        smtpUseSameCredentials: row.smtpUseSameCredentials === 1,
        smtpUsername: row.smtpUsername,
        copyTo: row.copyTo,
        cacheHeaders: row.cacheHeaders === 1,
        pgpKeyId: row.pgpKeyId,
        pgpAutoSign: row.pgpAutoSign === 1,
        pgpAttachKey: row.pgpAttachKey === 1,
        pgpOpportunisticEncrypt: row.pgpOpportunisticEncrypt === 1,
        createdAt: row.createdAt,
    };
}

function parsePort(portText: string): number | null {
    const trimmed = portText.trim();

    if (!/^\d+$/.test(trimmed)) {
        return null;
    }

    const parsed = Number.parseInt(trimmed, 10);

    if (parsed < 1 || parsed > 65535) {
        return null;
    }

    return parsed;
}

function validateServerFields(
    server: ServerFormState,
    requireCredentials: boolean,
): ServerFieldErrors {
    const host = server.host.trim();
    const username = server.username.trim();
    const port = parsePort(server.port);

    return {
        host: host.length === 0 ? "Server hostname is required." : null,
        port: port === null ? "Port must be between 1 and 65535." : null,
        username: requireCredentials && username.length === 0 ? "Username is required." : null,
        password:
            requireCredentials && server.password.length === 0 ? "Password is required." : null,
    };
}

export function validateOnboardingForm(values: OnboardingFormValues): OnboardingValidationErrors {
    const trimmedEmail = values.email.trim();
    let emailError: string | null = null;

    if (trimmedEmail.length === 0) {
        emailError = "Email address is required.";
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
        emailError = "Enter a valid email address.";
    }

    return {
        email: emailError,
        imap: validateServerFields(values.imap, true),
        smtp: validateServerFields(values.smtp, !values.useSameCredentials),
    };
}

function serverHasError(serverErrors: ServerFieldErrors): boolean {
    return (
        serverErrors.host !== null ||
        serverErrors.port !== null ||
        serverErrors.username !== null ||
        serverErrors.password !== null
    );
}

export function hasValidationErrors(errors: OnboardingValidationErrors): boolean {
    return errors.email !== null || serverHasError(errors.imap) || serverHasError(errors.smtp);
}

export function listAccounts(): Array<StoredAccount> {
    const db = getAppDatabase();
    const rows = db.getAllSync<RawAccountRow>(SELECT_ACCOUNTS_SQL);
    return rows.map(mapAccountRow);
}

export async function saveAccount(values: OnboardingFormValues): Promise<StoredAccount> {
    const id = randomUUID();
    const email = values.email.trim();
    const label = values.label.trim().length > 0 ? values.label.trim() : email;
    const imapPort = parsePort(values.imap.port);
    const smtpPort = parsePort(values.smtp.port);

    if (imapPort === null || smtpPort === null) {
        throw new Error("Invalid port number while saving account");
    }

    const imapUsername = values.imap.username.trim();
    const smtpUsername = values.useSameCredentials ? imapUsername : values.smtp.username.trim();
    const imapSecurity = inferMailSecurity("IMAP", imapPort);
    const smtpSecurity = inferMailSecurity("SMTP", smtpPort);
    const createdAt = Date.now();

    await setItemAsync(imapPasswordKey(id), values.imap.password);

    if (!values.useSameCredentials) {
        await setItemAsync(smtpPasswordKey(id), values.smtp.password);
    }

    if (values.pgpPrivateKeyArmored !== null) {
        await setItemAsync(pgpPrivateKeyStorageKey(id), values.pgpPrivateKeyArmored);
    }

    const db = getAppDatabase();
    db.runSync(
        INSERT_ACCOUNT_SQL,
        id,
        label,
        email,
        values.imap.host.trim(),
        imapPort,
        imapSecurity,
        imapUsername,
        values.smtp.host.trim(),
        smtpPort,
        smtpSecurity,
        values.useSameCredentials ? 1 : 0,
        smtpUsername,
        DEFAULT_ACCOUNT_SETTINGS.copyTo,
        DEFAULT_ACCOUNT_SETTINGS.cacheHeaders ? 1 : 0,
        DEFAULT_ACCOUNT_SETTINGS.pgpKeyId,
        DEFAULT_ACCOUNT_SETTINGS.pgpAutoSign ? 1 : 0,
        DEFAULT_ACCOUNT_SETTINGS.pgpAttachKey ? 1 : 0,
        DEFAULT_ACCOUNT_SETTINGS.pgpOpportunisticEncrypt ? 1 : 0,
        createdAt,
    );

    logInfo(
        "accounts",
        "Saved mail account locally",
        JSON.stringify({
            accountId: id,
            imapSecurity,
            smtpSecurity,
            separateSmtpCredentials: !values.useSameCredentials,
            hasPgpPrivateKey: values.pgpPrivateKeyArmored !== null,
        }),
    );

    return {
        id,
        label,
        email,
        badgeColor: null,
        signature: null,
        imapHost: values.imap.host.trim(),
        imapPort,
        imapSecurity,
        imapUsername,
        smtpHost: values.smtp.host.trim(),
        smtpPort,
        smtpSecurity,
        smtpUseSameCredentials: values.useSameCredentials,
        smtpUsername,
        copyTo: DEFAULT_ACCOUNT_SETTINGS.copyTo,
        cacheHeaders: DEFAULT_ACCOUNT_SETTINGS.cacheHeaders,
        pgpKeyId: DEFAULT_ACCOUNT_SETTINGS.pgpKeyId,
        pgpAutoSign: DEFAULT_ACCOUNT_SETTINGS.pgpAutoSign,
        pgpAttachKey: DEFAULT_ACCOUNT_SETTINGS.pgpAttachKey,
        pgpOpportunisticEncrypt: DEFAULT_ACCOUNT_SETTINGS.pgpOpportunisticEncrypt,
        createdAt,
    };
}

export function setAccountPgpKeyId(accountId: string, keyId: string | null): void {
    const db = getAppDatabase();
    db.runSync(UPDATE_ACCOUNT_PGP_KEY_ID_SQL, keyId, accountId);
}

export async function updateAccount(
    accountId: string,
    input: AccountUpdateInput,
): Promise<StoredAccount> {
    const email = input.email.trim();
    const label = input.label.trim().length > 0 ? input.label.trim() : email;
    const signature =
        input.signature !== null && input.signature.trim().length > 0 ? input.signature : null;
    const imapUsername = input.imapUsername.trim();
    const smtpUsername = input.smtpUseSameCredentials ? imapUsername : input.smtpUsername.trim();

    if (input.imapPassword !== null && input.imapPassword.length > 0) {
        await setItemAsync(imapPasswordKey(accountId), input.imapPassword);
    }

    if (input.smtpUseSameCredentials) {
        await deleteItemAsync(smtpPasswordKey(accountId));
    } else if (input.smtpPassword !== null && input.smtpPassword.length > 0) {
        await setItemAsync(smtpPasswordKey(accountId), input.smtpPassword);
    }

    const db = getAppDatabase();
    db.runSync(
        UPDATE_ACCOUNT_SQL,
        label,
        email,
        input.badgeColor,
        signature,
        input.imapHost.trim(),
        input.imapPort,
        input.imapSecurity,
        imapUsername,
        input.smtpHost.trim(),
        input.smtpPort,
        input.smtpSecurity,
        input.smtpUseSameCredentials ? 1 : 0,
        smtpUsername,
        input.pgpKeyId,
        accountId,
    );

    const row = db.getFirstSync<RawAccountRow>(SELECT_ACCOUNT_BY_ID_SQL, accountId);

    if (row === null) {
        throw new Error(`Account ${accountId} not found after update.`);
    }

    logInfo("accounts", "Updated mail account settings", JSON.stringify({ accountId }));
    return mapAccountRow(row);
}

export async function getAccountCredentials(
    account: StoredAccount,
): Promise<AccountCredentials | null> {
    const imapPassword = await getItemAsync(imapPasswordKey(account.id));

    if (imapPassword === null) {
        return null;
    }

    if (account.smtpUseSameCredentials) {
        return { imapPassword, smtpPassword: imapPassword };
    }

    const smtpPassword = await getItemAsync(smtpPasswordKey(account.id));

    if (smtpPassword === null) {
        return null;
    }

    return { imapPassword, smtpPassword };
}

export async function getAccountPgpPrivateKey(accountId: string): Promise<string | null> {
    return getItemAsync(pgpPrivateKeyStorageKey(accountId));
}

export async function getAccountPgpPassphrase(accountId: string): Promise<string | null> {
    return getItemAsync(pgpPassphraseStorageKey(accountId));
}

export async function saveAccountPgpPassphrase(
    accountId: string,
    passphrase: string,
): Promise<void> {
    await setItemAsync(pgpPassphraseStorageKey(accountId), passphrase);
}

export async function clearAccountPgpPassphrase(accountId: string): Promise<void> {
    await deleteItemAsync(pgpPassphraseStorageKey(accountId));
}

export async function deleteAccount(accountId: string): Promise<void> {
    const db = getAppDatabase();
    db.runSync(DELETE_ACCOUNT_SQL, accountId);
    deleteMailForAccount(accountId);
    await deleteItemAsync(imapPasswordKey(accountId));
    await deleteItemAsync(smtpPasswordKey(accountId));
    await deleteItemAsync(pgpPrivateKeyStorageKey(accountId));
    await deleteItemAsync(pgpPassphraseStorageKey(accountId));
    logInfo("accounts", "Deleted mail account", JSON.stringify({ accountId }));
}

export const accountsAtom = atom<Array<StoredAccount>>(listAccounts());

export const hasAccountAtom = atom<boolean>(function deriveHasAccount(get): boolean {
    return get(accountsAtom).length > 0;
});
