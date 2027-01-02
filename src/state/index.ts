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
} from "@/src/state/account";
export type {
    AccountCredentials,
    AccountUpdateInput,
    OnboardingFormValues,
    OnboardingValidationErrors,
    ServerFieldErrors,
    StoredAccount,
} from "@/src/state/account";
export {
    BACKGROUND_SYNC_TASK_NAME,
    registerBackgroundSyncAsync,
    unregisterBackgroundSyncAsync,
} from "@/src/state/background-sync";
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
} from "@/src/state/drafts";
export type {
    DraftMode,
    DraftSigningOverride,
    SaveDraftInput,
    StoredDraft,
} from "@/src/state/drafts";
export {
    PREFETCH_BACKGROUND_BATCH_LIMIT,
    PREFETCH_BATCH_LIMIT,
    PREFETCH_MAX_SIZE_BYTES,
    prefetchRecentMessageBodies,
} from "@/src/state/mail-prefetch";
export type { PrefetchOptions } from "@/src/state/mail-prefetch";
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
} from "@/src/state/mail-store";
export type {
    MailCacheStats,
    StoredMailFolder,
    StoredMailMessage,
    StoredMessageBody,
    StoredWkdKey,
} from "@/src/state/mail-store";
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
} from "@/src/state/mail-sync";
export type {
    FolderFilter,
    MailSyncSource,
    MailSyncStatus,
    SyncCallbacks,
} from "@/src/state/mail-sync";
export {
    archiveMessageAction,
    decryptMessageAction,
    deleteMessageAction,
    loadMessageBody,
    lookupSenderWkdKeyAction,
    moveMessageToInboxAction,
    setMessageFlagsAction,
    verifyMessagePgpAction,
} from "@/src/state/message-actions";
export type { DecryptedMessageResult } from "@/src/state/message-actions";
export {
    clearHandledNotificationResponse,
    clearNotifiedMessageIds,
    configureNotificationHandler,
    configureNotificationsAsync,
    dismissNotificationsForMessageIds,
    getInitialNotificationTarget,
    NEW_MAIL_CHANNEL_ID,
    notifyNewMessagesAsync,
    parseNotificationTarget,
    subscribeNotificationTargets,
} from "@/src/state/notifications";
export type { NotificationMessageTarget } from "@/src/state/notifications";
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
} from "@/src/state/pgp-keys";
export type {
    ImportPgpKeyOptions,
    PgpKeyKind,
    PgpKeySource,
    StoredPgpKey,
} from "@/src/state/pgp-keys";
export {
    DEFAULT_ACCOUNT_SETTINGS,
    DEFAULT_MAIL_SETTINGS,
    DEFAULT_MIME_FILTERS,
    DEFAULT_WKD_SETTINGS,
    MAIL_SETTINGS_STORAGE_KEY,
    mailSettingsAtom,
    readStoredMailSettings,
} from "@/src/state/settings";
export type {
    AccountDefaults,
    MailSettings,
    MimeFilterAction,
    MimeFilters,
    WkdSettings,
} from "@/src/state/settings";
export { createSQLiteJSONStorage, sqliteStorage } from "@/src/state/storage";
export { THEME_OPTIONS, themePreferenceAtom } from "@/src/state/theme";
export type { ThemeOption, ThemePreference } from "@/src/state/theme";
