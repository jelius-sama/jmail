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
    legacyPgpPrivateKeyStorageKey,
    listAccounts,
    saveAccount,
    saveAccountPgpPassphrase,
    setAccountPgpKeyId,
    updateAccount,
    validateOnboardingForm,
} from "./account";
export type {
    AccountCredentials,
    AccountUpdateInput,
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
    deleteDraft,
    deleteDraftsForAccount,
    deleteRemoteDraftAsync,
    deleteRemoteDraftByUidAsync,
    draftsAtom,
    getDraftById,
    listDrafts,
    saveDraft,
    setDraftRemoteLocation,
    syncDraftToImapAsync,
} from "./drafts";
export type { DraftMode, DraftSigningOverride, SaveDraftInput, StoredDraft } from "./drafts";
export {
    PREFETCH_BACKGROUND_BATCH_LIMIT,
    PREFETCH_BATCH_LIMIT,
    PREFETCH_MAX_SIZE_BYTES,
    prefetchRecentMessageBodies,
} from "./mail-prefetch";
export type { PrefetchOptions } from "./mail-prefetch";
export {
    applyAccountSyncResults,
    applyFolderSyncResult,
    applyOlderMessagesResult,
    clearAllMailCache,
    deleteMailForAccount,
    getCachedMessageBody,
    getCachedUidsSet,
    getCachedWkdKey,
    getFolderCacheStats,
    getFolderSyncStates,
    getMailCacheStats,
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
    MailCacheStats,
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
    getAccountDisplayColor,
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
    syncFoldersForFilter,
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
    clearStoredKeyPassphrase,
    deletePgpKey,
    getDecryptedPrivateKeyArmored,
    getPgpKeyByIdOrKeyId,
    getStoredKeyPassphrase,
    importPgpKey,
    listPgpKeys,
    migrateLegacyPgpKeysAsync,
    pgpKeysAtom,
    saveStoredKeyPassphrase,
} from "./pgp-keys";
export type { ImportPgpKeyOptions, PgpKeyKind, PgpKeySource, StoredPgpKey } from "./pgp-keys";
export {
    DEFAULT_ACCOUNT_SETTINGS,
    DEFAULT_MAIL_SETTINGS,
    DEFAULT_MIME_FILTERS,
    DEFAULT_WKD_SETTINGS,
    MAIL_SETTINGS_STORAGE_KEY,
    mailSettingsAtom,
    readStoredMailSettings,
} from "./settings";
export type {
    AccountDefaults,
    MailSettings,
    MimeFilterAction,
    MimeFilters,
    WkdSettings,
} from "./settings";
export { createSQLiteJSONStorage, sqliteStorage } from "./storage";
export { THEME_OPTIONS, themePreferenceAtom } from "./theme";
export type { ThemeOption, ThemePreference } from "./theme";
