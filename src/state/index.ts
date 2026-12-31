/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export {
    accountsAtom,
    deleteAccount,
    getAccountCredentials,
    getAccountPgpPrivateKey,
    hasAccountAtom,
    hasValidationErrors,
    listAccounts,
    saveAccount,
    validateOnboardingForm,
} from "./account";
export type {
    AccountCredentials,
    OnboardingFormValues,
    OnboardingValidationErrors,
    ServerFieldErrors,
    StoredAccount,
} from "./account";
export {
    applyAccountSyncResults,
    deleteMailForAccount,
    getFolderSyncStates,
    listMailFolders,
    listMailMessages,
} from "./mail-store";
export type { StoredMailFolder, StoredMailMessage } from "./mail-store";
export {
    ACCOUNT_BADGE_COLORS,
    DEFAULT_FOLDER_FILTER,
    filterMessages,
    getAccountBadgeColor,
    getFolderFilterTitle,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSyncStatusAtom,
    selectedAccountIdAtom,
    selectedFolderFilterAtom,
    shouldRunAutoSync,
    syncAllAccounts,
} from "./mail-sync";
export type { FolderFilter, MailSyncStatus, SyncCallbacks } from "./mail-sync";
export {
    DEFAULT_ACCOUNT_SETTINGS,
    DEFAULT_MAIL_SETTINGS,
    DEFAULT_MIME_FILTERS,
    mailSettingsAtom,
} from "./settings";
export type { AccountDefaults, MailSettings, MimeFilterAction, MimeFilters } from "./settings";
export { createSQLiteJSONStorage, sqliteStorage } from "./storage";
export { THEME_OPTIONS, themePreferenceAtom } from "./theme";
export type { ThemeOption, ThemePreference } from "./theme";
