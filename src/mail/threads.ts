/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export interface ThreadableMessage {
    id: string;
    accountId: string;
    folderPath: string;
    messageId: string | null;
    inReplyTo: string | null;
    referencesHeader: string | null;
    subject: string;
    dateMs: number;
    uid: number;
    isSeen: boolean;
    isFlagged: boolean;
    hasAttachmentHint: boolean;
}

export interface MailThread<T extends ThreadableMessage> {
    threadId: string;
    latestMessage: T;
    messages: Array<T>;
    count: number;
    unreadCount: number;
    hasFlagged: boolean;
    hasAttachmentHint: boolean;
}

function normalizeMessageId(raw: string | null): string | null {
    if (raw === null) {
        return null;
    }

    const trimmed = raw.trim().toLowerCase();

    if (trimmed.length === 0) {
        return null;
    }

    const angleMatch = /<([^>]+)>/.exec(trimmed);
    return angleMatch !== null ? angleMatch[1].trim() : trimmed;
}

function extractMessageIds(raw: string | null): Array<string> {
    if (raw === null) {
        return [];
    }

    const ids: Array<string> = [];
    const pattern = /<([^>]+)>/g;
    let match = pattern.exec(raw);

    while (match !== null) {
        const cleaned = match[1].trim().toLowerCase();

        if (cleaned.length > 0) {
            ids.push(cleaned);
        }

        match = pattern.exec(raw);
    }

    if (ids.length === 0) {
        const single = normalizeMessageId(raw);

        if (single !== null) {
            ids.push(single);
        }
    }

    return ids;
}

const REPLY_FORWARD_PREFIX = /^(?:re|fwd|fw)\s*:\s*/i;

function isReplyOrForwardSubject(rawSubject: string): boolean {
    return REPLY_FORWARD_PREFIX.test(rawSubject.trim());
}

function normalizeSubjectForThreading(rawSubject: string): string {
    let subject = rawSubject.trim();

    while (REPLY_FORWARD_PREFIX.test(subject)) {
        subject = subject.replace(REPLY_FORWARD_PREFIX, "").trim();
    }

    return subject.toLowerCase();
}

function compareChronological(a: ThreadableMessage, b: ThreadableMessage): number {
    if (a.dateMs !== b.dateMs) {
        return a.dateMs - b.dateMs;
    }

    return a.uid - b.uid;
}

export function groupMessagesIntoThreads<T extends ThreadableMessage>(
    messages: ReadonlyArray<T>,
): Array<MailThread<T>> {
    if (messages.length === 0) {
        return [];
    }

    const parent = new Array<number>(messages.length);

    for (let i = 0; i < messages.length; i += 1) {
        parent[i] = i;
    }

    function find(index: number): number {
        let root = index;

        while (parent[root] !== root) {
            root = parent[root];
        }

        let current = index;

        while (parent[current] !== root) {
            const next = parent[current];
            parent[current] = root;
            current = next;
        }

        return root;
    }

    function union(a: number, b: number): void {
        const rootA = find(a);
        const rootB = find(b);

        if (rootA !== rootB) {
            parent[rootB] = rootA;
        }
    }

    const byMessageId = new Map<string, number>();
    const standaloneBySubject = new Map<string, Array<number>>();
    const replyBySubject = new Map<string, number>();

    for (let i = 0; i < messages.length; i += 1) {
        const msg = messages[i];
        const msgId = normalizeMessageId(msg.messageId);

        if (msgId !== null) {
            const key = `${msg.accountId}:${msgId}`;
            const existing = byMessageId.get(key);

            if (existing !== undefined) {
                union(existing, i);
            } else {
                byMessageId.set(key, i);
            }
        }
    }

    // Pass 1: link explicit Message-ID / In-Reply-To / References relationships.
    for (let i = 0; i < messages.length; i += 1) {
        const msg = messages[i];
        const linkedIds: Array<string> = [];
        const replyTo = normalizeMessageId(msg.inReplyTo);

        if (replyTo !== null) {
            linkedIds.push(replyTo);
        }

        for (const refId of extractMessageIds(msg.referencesHeader)) {
            linkedIds.push(refId);
        }

        for (const linkedId of linkedIds) {
            const key = `${msg.accountId}:${linkedId}`;
            const target = byMessageId.get(key);

            if (target !== undefined) {
                union(target, i);
            } else {
                byMessageId.set(key, i);
            }
        }

        const normalizedSubject = normalizeSubjectForThreading(msg.subject);

        if (normalizedSubject.length === 0 || normalizedSubject === "(no subject)") {
            continue;
        }

        const subjectKey = `${msg.accountId}:${normalizedSubject}`;

        if (!isReplyOrForwardSubject(msg.subject)) {
            const list = standaloneBySubject.get(subjectKey);

            if (list !== undefined) {
                list.push(i);
            } else {
                standaloneBySubject.set(subjectKey, [i]);
            }
        }
    }

    // Pass 2: only fall back to normalized subject for explicit Re:/Fwd:/Fw:
    // messages, never merging unrelated standalone emails that share a title.
    for (let i = 0; i < messages.length; i += 1) {
        const msg = messages[i];

        if (!isReplyOrForwardSubject(msg.subject)) {
            continue;
        }

        const normalizedSubject = normalizeSubjectForThreading(msg.subject);

        if (normalizedSubject.length === 0 || normalizedSubject === "(no subject)") {
            continue;
        }

        const subjectKey = `${msg.accountId}:${normalizedSubject}`;
        const existingReply = replyBySubject.get(subjectKey);

        if (existingReply !== undefined) {
            union(existingReply, i);
        } else {
            replyBySubject.set(subjectKey, i);
        }

        const standalones = standaloneBySubject.get(subjectKey);

        if (standalones !== undefined && standalones.length === 1) {
            union(standalones[0], i);
        }
    }

    const groups = new Map<number, Array<T>>();

    for (let i = 0; i < messages.length; i += 1) {
        const root = find(i);
        const existing = groups.get(root);

        if (existing !== undefined) {
            existing.push(messages[i]);
        } else {
            groups.set(root, [messages[i]]);
        }
    }

    const threads: Array<MailThread<T>> = [];

    for (const group of groups.values()) {
        group.sort(compareChronological);
        const latestMessage = group[group.length - 1];
        let unreadCount = 0;
        let hasFlagged = false;
        let hasAttachmentHint = false;

        for (const msg of group) {
            if (!msg.isSeen) {
                unreadCount += 1;
            }

            if (msg.isFlagged) {
                hasFlagged = true;
            }

            if (msg.hasAttachmentHint) {
                hasAttachmentHint = true;
            }
        }

        threads.push({
            threadId: latestMessage.id,
            latestMessage,
            messages: group,
            count: group.length,
            unreadCount,
            hasFlagged,
            hasAttachmentHint,
        });
    }

    threads.sort(function compareThreads(a, b): number {
        if (b.latestMessage.dateMs !== a.latestMessage.dateMs) {
            return b.latestMessage.dateMs - a.latestMessage.dateMs;
        }

        return b.latestMessage.uid - a.latestMessage.uid;
    });

    return threads;
}

export function findThreadMessagesForId<T extends ThreadableMessage>(
    allMessages: ReadonlyArray<T>,
    targetMessageId: string,
): Array<T> {
    const target = allMessages.find((msg) => msg.id === targetMessageId);

    if (target === undefined) {
        return [];
    }

    // Stay scoped to the message's own account and folder so messages in
    // Sent/Archive/Trash are never mixed into an Inbox conversation view.
    const sameFolder = allMessages.filter(
        (msg) => msg.accountId === target.accountId && msg.folderPath === target.folderPath,
    );
    const threads = groupMessagesIntoThreads(sameFolder);

    for (const thread of threads) {
        if (thread.messages.some((msg) => msg.id === targetMessageId)) {
            return thread.messages;
        }
    }

    return [target];
}
