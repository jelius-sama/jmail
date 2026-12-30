/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { SQLiteStorage } from "expo-sqlite/kv-store";
import { createJSONStorage } from "jotai/utils";

import { APP_DATABASE_NAME } from "@/src/utils";

export const sqliteStorage = new SQLiteStorage(APP_DATABASE_NAME);

export interface SQLiteSyncStorage<Value> {
    getItem: (key: string, initialValue: Value) => Value;
    setItem: (key: string, newValue: Value) => void;
    removeItem: (key: string) => void;
}

interface SyncStringStorage {
    getItem: (key: string) => string | null;
    setItem: (key: string, newValue: string) => void;
    removeItem: (key: string) => void;
}

const sqliteStringStorage: SyncStringStorage = {
    getItem(key: string): string | null {
        return sqliteStorage.getItemSync(key);
    },
    setItem(key: string, newValue: string): void {
        sqliteStorage.setItemSync(key, newValue);
    },
    removeItem(key: string): void {
        sqliteStorage.removeItemSync(key);
    },
};

export function createSQLiteJSONStorage<Value>(
    isValid: ((value: unknown) => value is Value) | null,
): SQLiteSyncStorage<Value> {
    const baseStorage = createJSONStorage<Value>(() => sqliteStringStorage);

    if (isValid === null) {
        return baseStorage;
    }

    return {
        getItem(key: string, initialValue: Value): Value {
            const value: unknown = baseStorage.getItem(key, initialValue);
            return isValid(value) ? value : initialValue;
        },
        setItem(key: string, newValue: Value): void {
            baseStorage.setItem(key, newValue);
        },
        removeItem(key: string): void {
            baseStorage.removeItem(key);
        },
    };
}
