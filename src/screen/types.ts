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

export type MainTabParamList = {
    mail: NavigatorScreenParams<MailStackParamList>;
    folders: NavigatorScreenParams<FoldersStackParamList>;
    settings: undefined;
};

export type RootStackParamList = {
    onboarding: undefined;
    main: undefined;
    settings: undefined;
};
