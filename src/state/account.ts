/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { randomUUID } from "expo-crypto";
import { deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";
import { openDatabaseSync } from "expo-sqlite";
import type { SQLiteDatabase } from "expo-sqlite";
import { atom } from "jotai";

import { inferMailSecurity } from "@/src/mail";
import type { MailSecurity } from "@/src/mail";
import { APP_DATABASE_NAME, logInfo } from "@/src/utils";
import type { ServerFieldErrors, ServerFormState } from "@/src/views";

import { deleteMailForAccount } from "./mail-store";
import { DEFAULT_ACCOUNT_SETTINGS } from "./settings";

export interface StoredAccount {
    id: string;
    label: string;
    email: string;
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

const CREATE_ACCOUNTS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY NOT NULL,
    label TEXT NOT NULL,
    email TEXT NOT NULL,
    imap_host TEXT NOT NULL,
    imap_port INTEGER NOT NULL,
    imap_security TEXT NOT NULL,
    imap_username TEXT NOT NULL,
    smtp_host TEXT NOT NULL,
    smtp_port INTEGER NOT NULL,
    smtp_security TEXT NOT NULL,
    smtp_use_same_credentials INTEGER NOT NULL,
    smtp_username TEXT NOT NULL,
    copy_to TEXT NOT NULL,
    cache_headers INTEGER NOT NULL,
    pgp_key_id TEXT,
    pgp_auto_sign INTEGER NOT NULL,
    pgp_attach_key INTEGER NOT NULL,
    pgp_opportunistic_encrypt INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);
`;

const SELECT_ACCOUNTS_SQL = `
SELECT
    id,
    label,
    email,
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

let accountsDb: SQLiteDatabase | null = null;

function isMailSecurity(value: string): value is MailSecurity {
    return value === "ssl-tls" || value === "starttls" || value === "none";
}

function getAccountsDatabase(): SQLiteDatabase {
    if (accountsDb === null) {
        const db = openDatabaseSync(APP_DATABASE_NAME);
        db.execSync(CREATE_ACCOUNTS_TABLE_SQL);
        accountsDb = db;
    }

    return accountsDb;
}

function imapPasswordKey(accountId: string): string {
    return `jmail.account.${accountId}.imap.password`;
}

function smtpPasswordKey(accountId: string): string {
    return `jmail.account.${accountId}.smtp.password`;
}

function pgpPrivateKeyStorageKey(accountId: string): string {
    return `jmail.account.${accountId}.pgp.privateKey`;
}

function mapAccountRow(row: RawAccountRow): StoredAccount {
    return {
        id: row.id,
        label: row.label,
        email: row.email,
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
    const db = getAccountsDatabase();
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

    const db = getAccountsDatabase();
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

export async function deleteAccount(accountId: string): Promise<void> {
    const db = getAccountsDatabase();
    db.runSync(DELETE_ACCOUNT_SQL, accountId);
    deleteMailForAccount(accountId);
    await deleteItemAsync(imapPasswordKey(accountId));
    await deleteItemAsync(smtpPasswordKey(accountId));
    await deleteItemAsync(pgpPrivateKeyStorageKey(accountId));
    logInfo("accounts", "Deleted mail account", JSON.stringify({ accountId }));
}

export const accountsAtom = atom<Array<StoredAccount>>(listAccounts());

export const hasAccountAtom = atom<boolean>(function deriveHasAccount(get): boolean {
    return get(accountsAtom).length > 0;
});
