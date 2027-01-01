/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { SQLiteDatabase } from "expo-sqlite";

import { getAppDatabase } from "@/src/utils/database";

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

const MAX_LOG_ROWS = 5000;
const MAX_LOG_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const DEFAULT_QUERY_LIMIT = 200;
const PRUNE_INTERVAL_WRITES = 50;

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
const SELECT_LOGS_BY_LEVEL_SQL =
    "SELECT id, created_at AS createdAt, level, scope, message, details FROM logs WHERE level = ? ORDER BY created_at DESC LIMIT ?;";
const COUNT_LOGS_SQL = "SELECT COUNT(*) AS count FROM logs;";
const CLEAR_LOGS_SQL = "DELETE FROM logs;";

let writesSincePrune = 0;
let didInitialPrune = false;

function isLogLevel(value: string): value is LogLevel {
    return value === "debug" || value === "info" || value === "warn" || value === "error";
}

function getLogDatabase(): SQLiteDatabase {
    const db = getAppDatabase();

    if (!didInitialPrune) {
        didInitialPrune = true;
        pruneLogs(db);
    }

    return db;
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

export function getLogsByLevel(level: LogLevel | null, limit: number | null): Array<LogEntry> {
    if (level === null) {
        return getLogs(limit);
    }

    const db = getLogDatabase();
    const resolvedLimit = limit !== null ? limit : DEFAULT_QUERY_LIMIT;
    const rows = db.getAllSync<RawLogRow>(SELECT_LOGS_BY_LEVEL_SQL, level, resolvedLimit);

    return rows.map(function mapRow(row): LogEntry {
        const resolvedLevel: LogLevel = isLogLevel(row.level) ? row.level : "info";
        return {
            id: row.id,
            createdAt: row.createdAt,
            level: resolvedLevel,
            scope: row.scope,
            message: row.message,
            details: row.details,
        };
    });
}

export function getLogCount(): number {
    const db = getLogDatabase();
    const row = db.getFirstSync<{ count: number }>(COUNT_LOGS_SQL);
    return row !== null ? row.count : 0;
}

export function formatLogsForExport(entries: ReadonlyArray<LogEntry>): string {
    return entries
        .map(function formatEntry(entry): string {
            const iso = new Date(entry.createdAt).toISOString();
            const level = entry.level.toUpperCase().padEnd(5, " ");
            const base = `${iso} [${level}] [${entry.scope}] ${entry.message}`;
            return entry.details !== null ? `${base}\n    ${entry.details}` : base;
        })
        .join("\n");
}

export function clearLogs(): void {
    const db = getLogDatabase();
    db.runSync(CLEAR_LOGS_SQL);
    writesSincePrune = 0;
}
