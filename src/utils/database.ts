/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { openDatabaseSync } from "expo-sqlite";
import type { SQLiteDatabase } from "expo-sqlite";

export const APP_DATABASE_NAME = "jmail.db";
export const SCHEMA_VERSION = 5;

interface Migration {
    version: number;
    up: (db: SQLiteDatabase) => void;
}

interface SchemaVersionRow {
    value: number;
}

interface TableInfoRow {
    name: string;
}

// Track app schema version in its own table rather than PRAGMA user_version
// because expo-sqlite's SQLiteStorage shares jmail.db and owns PRAGMA user_version.
const CREATE_SCHEMA_META_SQL = `
CREATE TABLE IF NOT EXISTS schema_meta (
    key TEXT PRIMARY KEY NOT NULL,
    value INTEGER NOT NULL
);
`;

const SELECT_SCHEMA_VERSION_SQL = "SELECT value FROM schema_meta WHERE key = 'version';";

const UPSERT_SCHEMA_VERSION_SQL = `
INSERT INTO schema_meta (key, value) VALUES ('version', ?)
ON CONFLICT(key) DO UPDATE SET value = excluded.value;
`;

const V1_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at INTEGER NOT NULL,
    level TEXT NOT NULL,
    scope TEXT NOT NULL,
    message TEXT NOT NULL,
    details TEXT
);
CREATE INDEX IF NOT EXISTS idx_logs_created_at ON logs (created_at);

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

CREATE TABLE IF NOT EXISTS mail_folders (
    account_id TEXT NOT NULL,
    path TEXT NOT NULL,
    display_name TEXT NOT NULL,
    special_use TEXT,
    delimiter TEXT,
    is_selectable INTEGER NOT NULL,
    uid_validity INTEGER,
    uid_next INTEGER,
    total_count INTEGER NOT NULL,
    unread_count INTEGER NOT NULL,
    oldest_reached INTEGER NOT NULL DEFAULT 0,
    last_synced_at INTEGER,
    PRIMARY KEY (account_id, path)
);

CREATE TABLE IF NOT EXISTS mail_messages (
    id TEXT PRIMARY KEY NOT NULL,
    account_id TEXT NOT NULL,
    folder_path TEXT NOT NULL,
    uid INTEGER NOT NULL,
    message_id TEXT,
    from_name TEXT,
    from_address TEXT NOT NULL,
    to_addresses TEXT NOT NULL,
    subject TEXT NOT NULL,
    snippet TEXT NOT NULL,
    date_ms INTEGER NOT NULL,
    size_bytes INTEGER NOT NULL,
    is_seen INTEGER NOT NULL,
    is_flagged INTEGER NOT NULL,
    is_answered INTEGER NOT NULL,
    is_draft INTEGER NOT NULL,
    has_attachment_hint INTEGER NOT NULL,
    in_reply_to TEXT,
    UNIQUE (account_id, folder_path, uid)
);

CREATE INDEX IF NOT EXISTS idx_mail_messages_folder_date
    ON mail_messages (account_id, folder_path, date_ms DESC);
CREATE INDEX IF NOT EXISTS idx_mail_messages_date
    ON mail_messages (date_ms DESC);
`;

const V2_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS message_bodies (
    message_id TEXT PRIMARY KEY NOT NULL,
    text_body TEXT,
    html_body TEXT,
    snippet TEXT NOT NULL,
    has_remote_images INTEGER NOT NULL,
    attachments_json TEXT NOT NULL,
    inline_cids_json TEXT NOT NULL,
    calendar_json TEXT,
    delivery_status TEXT,
    rfc822_summary TEXT,
    pgp_signed_json TEXT,
    from_header TEXT NOT NULL,
    to_header TEXT NOT NULL,
    cc_header TEXT,
    reply_to_header TEXT,
    date_header TEXT,
    fetched_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS wkd_keys (
    email TEXT PRIMARY KEY NOT NULL,
    method TEXT NOT NULL,
    url TEXT NOT NULL,
    key_base64 TEXT NOT NULL,
    fingerprint TEXT,
    user_ids_json TEXT,
    fetched_at INTEGER NOT NULL
);
`;

const V3_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS pgp_keys (
    id TEXT PRIMARY KEY NOT NULL,
    label TEXT,
    fingerprint TEXT NOT NULL UNIQUE,
    key_id TEXT NOT NULL,
    user_ids_json TEXT NOT NULL,
    algorithm TEXT,
    kind TEXT NOT NULL CHECK (kind IN ('private', 'public')),
    source TEXT NOT NULL CHECK (source IN ('import', 'wkd')),
    source_url TEXT,
    public_key_armored TEXT NOT NULL,
    private_key_ciphertext TEXT,
    private_key_iv TEXT,
    private_key_algo TEXT,
    is_passphrase_protected INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER,
    key_created_at INTEGER,
    imported_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pgp_keys_key_id
    ON pgp_keys (key_id);
CREATE INDEX IF NOT EXISTS idx_pgp_keys_kind
    ON pgp_keys (kind);
CREATE INDEX IF NOT EXISTS idx_logs_level_created_at
    ON logs (level, created_at DESC);
`;

const V4_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS drafts (
    id TEXT PRIMARY KEY NOT NULL,
    account_id TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('new', 'reply', 'forward')),
    to_text TEXT NOT NULL,
    cc_text TEXT NOT NULL,
    bcc_text TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    in_reply_to TEXT,
    signing_override TEXT NOT NULL CHECK (signing_override IN ('default', 'sign', 'none')),
    attachments_json TEXT NOT NULL,
    remote_folder_path TEXT,
    remote_uid_validity INTEGER,
    remote_uid INTEGER,
    updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_drafts_account_updated
    ON drafts (account_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_drafts_updated
    ON drafts (updated_at DESC);
`;

// Add new schema changes by appending a migration with version = previous + 1
// and bumping SCHEMA_VERSION to match.
const MIGRATIONS: ReadonlyArray<Migration> = [
    {
        version: 1,
        up(db: SQLiteDatabase): void {
            db.execSync(V1_SCHEMA_SQL);

            // Upgrade pre-versioned databases created before oldest_reached existed.
            const columns = db.getAllSync<TableInfoRow>("PRAGMA table_info(mail_folders);");
            const hasOldestReached = columns.some((column) => column.name === "oldest_reached");

            if (!hasOldestReached) {
                db.execSync(
                    "ALTER TABLE mail_folders ADD COLUMN oldest_reached INTEGER NOT NULL DEFAULT 0;",
                );
            }
        },
    },
    {
        version: 2,
        up(db: SQLiteDatabase): void {
            db.execSync(V2_SCHEMA_SQL);
        },
    },
    {
        version: 3,
        up(db: SQLiteDatabase): void {
            db.execSync(V3_SCHEMA_SQL);

            const accountColumns = db.getAllSync<TableInfoRow>("PRAGMA table_info(accounts);");
            const hasBadgeColor = accountColumns.some((column) => column.name === "badge_color");
            const hasSignature = accountColumns.some((column) => column.name === "signature");

            if (!hasBadgeColor) {
                db.execSync("ALTER TABLE accounts ADD COLUMN badge_color TEXT;");
            }

            if (!hasSignature) {
                db.execSync("ALTER TABLE accounts ADD COLUMN signature TEXT;");
            }
        },
    },
    {
        version: 4,
        up(db: SQLiteDatabase): void {
            db.execSync(V4_SCHEMA_SQL);

            const draftColumns = db.getAllSync<TableInfoRow>("PRAGMA table_info(drafts);");
            const hasRemoteFolder = draftColumns.some(
                (column) => column.name === "remote_folder_path",
            );
            const hasRemoteUidValidity = draftColumns.some(
                (column) => column.name === "remote_uid_validity",
            );
            const hasRemoteUid = draftColumns.some((column) => column.name === "remote_uid");

            if (!hasRemoteFolder) {
                db.execSync("ALTER TABLE drafts ADD COLUMN remote_folder_path TEXT;");
            }

            if (!hasRemoteUidValidity) {
                db.execSync("ALTER TABLE drafts ADD COLUMN remote_uid_validity INTEGER;");
            }

            if (!hasRemoteUid) {
                db.execSync("ALTER TABLE drafts ADD COLUMN remote_uid INTEGER;");
            }
        },
    },
    {
        version: 5,
        up(db: SQLiteDatabase): void {
            const msgColumns = db.getAllSync<TableInfoRow>("PRAGMA table_info(mail_messages);");
            const hasReferences = msgColumns.some((column) => column.name === "references_header");

            if (!hasReferences) {
                db.execSync("ALTER TABLE mail_messages ADD COLUMN references_header TEXT;");
            }
        },
    },
];

let appDatabase: SQLiteDatabase | null = null;

function readSchemaVersion(db: SQLiteDatabase): number {
    db.execSync(CREATE_SCHEMA_META_SQL);
    const row = db.getFirstSync<SchemaVersionRow>(SELECT_SCHEMA_VERSION_SQL);

    if (row === null) {
        return 0;
    }

    return row.value;
}

function runMigrations(db: SQLiteDatabase): void {
    const currentVersion = readSchemaVersion(db);

    if (currentVersion > SCHEMA_VERSION) {
        throw new Error(
            `Database schema version ${String(currentVersion)} is newer than supported version ${String(SCHEMA_VERSION)}.`,
        );
    }

    for (const migration of MIGRATIONS) {
        if (migration.version <= currentVersion) {
            continue;
        }

        db.withTransactionSync(function applyMigration(): void {
            migration.up(db);
            db.runSync(UPSERT_SCHEMA_VERSION_SQL, migration.version);
        });
    }
}

export function getAppDatabase(): SQLiteDatabase {
    if (appDatabase === null) {
        const db = openDatabaseSync(APP_DATABASE_NAME);
        runMigrations(db);
        appDatabase = db;
    }

    return appDatabase;
}
