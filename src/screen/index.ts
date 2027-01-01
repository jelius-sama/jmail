/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export { default as ComposeScreen } from "@/src/screen/compose";
export { default as FolderMessagesScreen } from "@/src/screen/folder-messages";
export { default as FoldersScreen } from "@/src/screen/folders";
export { default as HomeScreen } from "@/src/screen/home";
export { default as MessageScreen } from "@/src/screen/message";
export { OnboardingScreen } from "@/src/screen/onboarding";
export { default as SettingsScreen } from "@/src/screen/settings";
export { default as SettingsAccountDetailScreen } from "@/src/screen/settings-account-detail";
export { default as SettingsAccountsScreen } from "@/src/screen/settings-accounts";
export { default as SettingsDefaultsMimeScreen } from "@/src/screen/settings-defaults-mime";
export { default as SettingsLogsScreen } from "@/src/screen/settings-logs";
export { default as SettingsOpenPgpKeysScreen } from "@/src/screen/settings-openpgp-keys";
export { default as SettingsSyncedMailScreen } from "@/src/screen/settings-synced-mail";
export { default as SettingsThemeScreen } from "@/src/screen/settings-theme";
export { default as SettingsWkdScreen } from "@/src/screen/settings-wkd";
export type {
    ComposeMode,
    ComposeScreenParams,
    FoldersStackParamList,
    MailStackParamList,
    MainTabParamList,
    RootStackParamList,
    SettingsStackParamList,
} from "@/src/screen/types";
