/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { NavigatorScreenParams } from "@react-navigation/native";

import type { FolderFilter } from "@/src/state";

export type MailStackParamList = {
    mailList: undefined;
    message: {
        messageId: string;
        subject: string;
    };
    settingsAccounts: undefined;
    settingsAccountDetail: {
        accountId: string;
        title: string;
    };
};

export type FoldersStackParamList = {
    foldersList: undefined;
    folderMessages: {
        filter: FolderFilter;
        accountId: string | null;
        title: string;
    };
    message: {
        messageId: string;
        subject: string;
    };
};

export type SettingsStackParamList = {
    settingsList: undefined;
    settingsOpenPgpKeys: undefined;
    settingsWkd: undefined;
    settingsAccounts: undefined;
    settingsAccountDetail: {
        accountId: string;
        title: string;
    };
    settingsSyncedMail: undefined;
    settingsDefaultsMime: undefined;
    settingsLogs: undefined;
    settingsTheme: undefined;
    message: {
        messageId: string;
        subject: string;
    };
};

export type MainTabParamList = {
    mail: NavigatorScreenParams<MailStackParamList>;
    folders: NavigatorScreenParams<FoldersStackParamList>;
    settings: NavigatorScreenParams<SettingsStackParamList>;
};

export type ComposeMode = "new" | "reply" | "forward";

export interface ComposeScreenParams {
    mode: ComposeMode;
    draftId: string | null;
    accountId: string | null;
    remoteFolderPath: string | null;
    remoteUid: number | null;
    to: string | null;
    cc: string | null;
    subject: string | null;
    body: string | null;
    inReplyTo: string | null;
}

export type RootStackParamList = {
    onboarding: undefined;
    main: NavigatorScreenParams<MainTabParamList> | undefined;
    settings: NavigatorScreenParams<SettingsStackParamList>;
    compose: ComposeScreenParams;
};
