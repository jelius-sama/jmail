/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { useToast } from "heroui-native";

import {
    archiveMessageAction,
    deleteMessageAction,
    moveMessageToInboxAction,
    setMessageFlagsAction,
} from "@/src/state";
import type { StoredAccount, StoredMailFolder, StoredMailMessage } from "@/src/state";
import type { MessageQuickAction } from "@/src/views";

type ToastController = ReturnType<typeof useToast>["toast"];

export interface QuickActionContext {
    accounts: ReadonlyArray<StoredAccount>;
    folders: ReadonlyArray<StoredMailFolder>;
    toast: ToastController;
    onCacheUpdated: (folders: Array<StoredMailFolder>, messages: Array<StoredMailMessage>) => void;
}

function showSimpleToast(
    toast: ToastController,
    variant: "default" | "success" | "danger",
    label: string,
    description: string,
): void {
    toast.show({
        variant,
        label,
        description,
        actionLabel: "Close",
        onActionPress: ({ hide }) => {
            hide();
        },
    });
}

export async function runMessageQuickAction(
    action: MessageQuickAction,
    message: StoredMailMessage,
    context: QuickActionContext,
): Promise<void> {
    const account = context.accounts.find((entry) => entry.id === message.accountId);

    if (account === undefined) {
        showSimpleToast(
            context.toast,
            "danger",
            "Account not found",
            "Could not find the account for this message.",
        );
        return;
    }

    try {
        if (action === "toggle-read") {
            const nextSeen = !message.isSeen;
            await setMessageFlagsAction(
                account,
                message,
                { seen: nextSeen, flagged: null },
                context.onCacheUpdated,
            );
            showSimpleToast(
                context.toast,
                "default",
                nextSeen ? "Marked as read" : "Marked as unread",
                nextSeen ? "Read status updated." : "Highlighted as unread.",
            );
            return;
        }

        if (action === "toggle-star") {
            const nextFlagged = !message.isFlagged;
            await setMessageFlagsAction(
                account,
                message,
                { seen: null, flagged: nextFlagged },
                context.onCacheUpdated,
            );
            showSimpleToast(
                context.toast,
                "default",
                nextFlagged ? "Starred" : "Star removed",
                nextFlagged ? "Added to Starred." : "Removed from Starred.",
            );
            return;
        }

        if (action === "archive") {
            const targetName = await archiveMessageAction(
                account,
                context.folders,
                message,
                context.onCacheUpdated,
            );
            showSimpleToast(context.toast, "success", "Archived", `Moved to ${targetName}.`);
            return;
        }

        if (action === "unarchive" || action === "restore") {
            const targetName = await moveMessageToInboxAction(
                account,
                context.folders,
                message,
                context.onCacheUpdated,
            );
            showSimpleToast(
                context.toast,
                "success",
                action === "unarchive" ? "Unarchived" : "Restored",
                `Moved back to ${targetName}.`,
            );
            return;
        }

        const movedToTrash = await deleteMessageAction(
            account,
            context.folders,
            message,
            context.onCacheUpdated,
        );
        showSimpleToast(
            context.toast,
            "default",
            movedToTrash ? "Moved to Trash" : "Deleted forever",
            movedToTrash ? "Message moved to Trash." : "Message permanently removed.",
        );
    } catch (error: unknown) {
        const details = error instanceof Error ? error.message : String(error);
        showSimpleToast(context.toast, "danger", "Action failed", details);
    }
}
