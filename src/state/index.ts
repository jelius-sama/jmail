/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export {
    accountsAtom,
    clearAccountPgpPassphrase,
    deleteAccount,
    getAccountCredentials,
    getAccountPgpPassphrase,
    getAccountPgpPrivateKey,
    hasAccountAtom,
    hasValidationErrors,
    listAccounts,
    saveAccount,
    saveAccountPgpPassphrase,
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
    BACKGROUND_SYNC_TASK_NAME,
    registerBackgroundSyncAsync,
    unregisterBackgroundSyncAsync,
} from "./background-sync";
export {
    PREFETCH_BACKGROUND_BATCH_LIMIT,
    PREFETCH_BATCH_LIMIT,
    PREFETCH_MAX_SIZE_BYTES,
    prefetchRecentMessageBodies,
} from "./mail-prefetch";
export type { PrefetchOptions } from "./mail-prefetch";
export {
    applyAccountSyncResults,
    applyOlderMessagesResult,
    deleteMailForAccount,
    getCachedMessageBody,
    getCachedUidsSet,
    getCachedWkdKey,
    getFolderCacheStats,
    getFolderSyncStates,
    listMailFolders,
    listMailMessages,
    listMessagesNeedingBodyPrefetch,
    makeMessageId,
    markFolderOldestReached,
    removeLocalMessage,
    saveCachedMessageBody,
    saveCachedWkdKey,
    updateLocalMessageFlags,
    upsertFetchedMessages,
} from "./mail-store";
export type {
    StoredMailFolder,
    StoredMailMessage,
    StoredMessageBody,
    StoredWkdKey,
} from "./mail-store";
export {
    ACCOUNT_BADGE_COLORS,
    canLoadMoreForFilter,
    filterMessages,
    getAccountBadgeColor,
    INBOX_FOLDER_FILTER,
    loadMoreMessagesForFilter,
    MAIL_PAGE_SIZE,
    mailFoldersAtom,
    mailMessagesAtom,
    mailSyncStatusAtom,
    resolveTargetFolders,
    searchServerForFilter,
    selectedAccountIdAtom,
    shouldRunAutoSync,
    syncAllAccounts,
} from "./mail-sync";
export type { FolderFilter, MailSyncSource, MailSyncStatus, SyncCallbacks } from "./mail-sync";
export {
    archiveMessageAction,
    decryptMessageAction,
    deleteMessageAction,
    loadMessageBody,
    lookupSenderWkdKeyAction,
    moveMessageToInboxAction,
    setMessageFlagsAction,
    verifyMessagePgpAction,
} from "./message-actions";
export type { DecryptedMessageResult } from "./message-actions";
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
