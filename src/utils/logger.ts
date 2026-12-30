/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { openDatabaseSync } from "expo-sqlite";
import type { SQLiteDatabase } from "expo-sqlite";

export type LogLevel = "debug" | "info" | "warn" | "error";

export interface LogEntry {
    id: number;
    createdAt: number;
    level: LogLevel;
    scope: string;
    message: string;
    details: string | null;
}

interface RawLogRow {
    id: number;
    createdAt: number;
    level: string;
    scope: string;
    message: string;
    details: string | null;
}

export const APP_DATABASE_NAME = "jmail.db";
const MAX_LOG_ROWS = 5000;
const MAX_LOG_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const DEFAULT_QUERY_LIMIT = 200;
const PRUNE_INTERVAL_WRITES = 50;

const CREATE_LOGS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at INTEGER NOT NULL,
    level TEXT NOT NULL,
    scope TEXT NOT NULL,
    message TEXT NOT NULL,
    details TEXT
);
CREATE INDEX IF NOT EXISTS idx_logs_created_at ON logs (created_at);
`;

const INSERT_LOG_SQL =
    "INSERT INTO logs (created_at, level, scope, message, details) VALUES (?, ?, ?, ?, ?);";
const PRUNE_BY_AGE_SQL = "DELETE FROM logs WHERE created_at < ?;";
const PRUNE_BY_COUNT_SQL = `
DELETE FROM logs
WHERE id NOT IN (
    SELECT id FROM logs ORDER BY id DESC LIMIT ?
);
`;
const SELECT_LOGS_SQL =
    "SELECT id, created_at AS createdAt, level, scope, message, details FROM logs ORDER BY id DESC LIMIT ?;";
const CLEAR_LOGS_SQL = "DELETE FROM logs;";

let logDatabase: SQLiteDatabase | null = null;
let writesSincePrune = 0;

function isLogLevel(value: string): value is LogLevel {
    return value === "debug" || value === "info" || value === "warn" || value === "error";
}

function getLogDatabase(): SQLiteDatabase {
    if (logDatabase === null) {
        const db = openDatabaseSync(APP_DATABASE_NAME);
        db.execSync(CREATE_LOGS_TABLE_SQL);
        logDatabase = db;
        pruneLogs(db);
    }

    return logDatabase;
}

function pruneLogs(db: SQLiteDatabase): void {
    const cutoff = Date.now() - MAX_LOG_AGE_MS;
    db.runSync(PRUNE_BY_AGE_SQL, cutoff);
    db.runSync(PRUNE_BY_COUNT_SQL, MAX_LOG_ROWS);
    writesSincePrune = 0;
}

function writeLog(level: LogLevel, scope: string, message: string, details: string | null): void {
    const db = getLogDatabase();
    db.runSync(INSERT_LOG_SQL, Date.now(), level, scope, message, details);
    writesSincePrune += 1;

    if (writesSincePrune >= PRUNE_INTERVAL_WRITES) {
        pruneLogs(db);
    }
}

export function logDebug(scope: string, message: string, details: string | null): void {
    writeLog("debug", scope, message, details);
}

export function logInfo(scope: string, message: string, details: string | null): void {
    writeLog("info", scope, message, details);
}

export function logWarn(scope: string, message: string, details: string | null): void {
    writeLog("warn", scope, message, details);
}

export function logError(scope: string, message: string, details: string | null): void {
    writeLog("error", scope, message, details);
}

export function getLogs(limit: number | null): Array<LogEntry> {
    const db = getLogDatabase();
    const resolvedLimit = limit !== null ? limit : DEFAULT_QUERY_LIMIT;
    const rows = db.getAllSync<RawLogRow>(SELECT_LOGS_SQL, resolvedLimit);

    return rows.map(function mapRow(row): LogEntry {
        const level: LogLevel = isLogLevel(row.level) ? row.level : "info";
        return {
            id: row.id,
            createdAt: row.createdAt,
            level,
            scope: row.scope,
            message: row.message,
            details: row.details,
        };
    });
}

export function clearLogs(): void {
    const db = getLogDatabase();
    db.runSync(CLEAR_LOGS_SQL);
    writesSincePrune = 0;
}
