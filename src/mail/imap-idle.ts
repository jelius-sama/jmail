/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { logInfo, logWarn } from "@/src/utils";

import {
    assertImapOk,
    openAuthenticatedImapSocket,
    quoteImapString,
    readTaggedResponse,
} from "@/src/mail/imap";
import type { LineSocket } from "@/src/mail/line-socket";
import type { MailServerEndpoint } from "@/src/mail/transport";

// Renew IDLE well before the RFC 2177 29-minute server inactivity limit.
const IDLE_RENEW_MS = 14 * 60 * 1000;
const IDLE_READ_TIMEOUT_MS = IDLE_RENEW_MS + 60 * 1000;
const CHANGE_DEBOUNCE_MS = 500;
const HEALTHY_IDLE_RESET_MS = 30 * 1000;
const RECONNECT_BACKOFF_MS: ReadonlyArray<number> = [2000, 5000, 15000, 30000, 60000];

export interface ImapIdleCallbacks {
    onMailboxChanged: () => void;
    onUnsupported: () => void;
}

export interface ImapIdleHandle {
    stop: () => void;
}

function hasIdleCapability(capabilityLines: ReadonlyArray<string>, statusLine: string): boolean {
    const combined = `${capabilityLines.join(" ")} ${statusLine}`.toUpperCase();
    return /\bIDLE\b/.test(combined);
}

function isMailboxChangeUntagged(line: string): boolean {
    return /^\*\s+\d+\s+(?:EXISTS|EXPUNGE|RECENT|FETCH)\b/i.test(line);
}

export function startImapIdleWatcher(
    endpoint: MailServerEndpoint,
    mailbox: string,
    callbacks: ImapIdleCallbacks,
): ImapIdleHandle {
    const state: {
        stopped: boolean;
        activeSocket: LineSocket | null;
        activeTag: (() => string) | null;
        idleInFlight: boolean;
        renewTimer: ReturnType<typeof setTimeout> | null;
        reconnectTimer: ReturnType<typeof setTimeout> | null;
        debounceTimer: ReturnType<typeof setTimeout> | null;
        backoffIndex: number;
    } = {
        stopped: false,
        activeSocket: null,
        activeTag: null,
        idleInFlight: false,
        renewTimer: null,
        reconnectTimer: null,
        debounceTimer: null,
        backoffIndex: 0,
    };

    function isStopped(): boolean {
        return state.stopped;
    }

    function clearRenewTimer(): void {
        if (state.renewTimer !== null) {
            clearTimeout(state.renewTimer);
            state.renewTimer = null;
        }
    }

    function clearTimers(): void {
        clearRenewTimer();

        if (state.reconnectTimer !== null) {
            clearTimeout(state.reconnectTimer);
            state.reconnectTimer = null;
        }
    }

    function scheduleChangeNotification(): void {
        if (state.stopped || state.debounceTimer !== null) {
            return;
        }

        state.debounceTimer = setTimeout(() => {
            state.debounceTimer = null;

            if (!state.stopped) {
                callbacks.onMailboxChanged();
            }
        }, CHANGE_DEBOUNCE_MS);
    }

    function sendDoneSafely(): void {
        if (state.activeSocket === null || !state.idleInFlight) {
            return;
        }

        state.idleInFlight = false;

        try {
            state.activeSocket.sendLine("DONE");
        } catch {
            // Socket may already be closing.
        }
    }

    function closeActiveSocket(): void {
        const socket = state.activeSocket;
        const nextTag = state.activeTag;
        state.activeSocket = null;
        state.activeTag = null;

        if (socket === null) {
            return;
        }

        sendDoneSafely();

        if (nextTag !== null) {
            try {
                socket.sendLine(`${nextTag()} LOGOUT`);
            } catch {
                // Ignore send errors while tearing down.
            }
        }

        socket.close();
    }

    async function runIdleLoop(): Promise<boolean> {
        const opened = await openAuthenticatedImapSocket(endpoint, null);

        if (state.stopped) {
            opened.socket.close();
            return true;
        }

        state.activeSocket = opened.socket;
        state.activeTag = opened.nextTag;
        const { socket, nextTag } = opened;

        const capTag = nextTag();
        socket.sendLine(`${capTag} CAPABILITY`);
        const capRes = await readTaggedResponse(socket, capTag, "CAPABILITY");
        assertImapOk(capRes.status, "CAPABILITY");

        if (!hasIdleCapability(capRes.lines, capRes.status)) {
            logWarn(
                "idle",
                `IMAP server ${endpoint.host} does not advertise IDLE; falling back to polling`,
                null,
            );
            closeActiveSocket();
            callbacks.onUnsupported();
            return false;
        }

        const selectTag = nextTag();
        socket.sendLine(`${selectTag} SELECT ${quoteImapString(mailbox)}`);
        const selectRes = await readTaggedResponse(socket, selectTag, `SELECT ${mailbox}`);
        assertImapOk(selectRes.status, `SELECT ${mailbox}`);

        logInfo("idle", `Entered IMAP IDLE on ${endpoint.host}/${mailbox}`, null);

        while (!isStopped()) {
            const idleTag = nextTag();
            const prefix = `${idleTag} `;
            const startedAt = Date.now();
            socket.sendLine(`${idleTag} IDLE`);

            const continuation = await socket.readLine("IDLE continuation");

            if (!continuation.startsWith("+")) {
                if (continuation.startsWith(prefix)) {
                    throw new Error(`IMAP IDLE rejected: ${continuation}`);
                }

                // Unexpected untagged update right before continuation.
                if (isMailboxChangeUntagged(continuation)) {
                    scheduleChangeNotification();
                }

                const secondLine = await socket.readLine("IDLE continuation");

                if (!secondLine.startsWith("+")) {
                    throw new Error(`IMAP IDLE expected continuation, got: ${secondLine}`);
                }
            }

            state.idleInFlight = true;
            state.renewTimer = setTimeout(() => {
                state.renewTimer = null;
                sendDoneSafely();
            }, IDLE_RENEW_MS);

            try {
                while (!isStopped()) {
                    const line = await socket.readLineWithTimeout("IDLE", IDLE_READ_TIMEOUT_MS);

                    if (line.startsWith(prefix)) {
                        state.idleInFlight = false;
                        break;
                    }

                    if (isMailboxChangeUntagged(line)) {
                        scheduleChangeNotification();
                    }
                }
            } finally {
                clearRenewTimer();
                state.idleInFlight = false;
            }

            if (Date.now() - startedAt >= HEALTHY_IDLE_RESET_MS) {
                state.backoffIndex = 0;
            }
        }

        return true;
    }

    function scheduleConnect(delayMs: number): void {
        if (state.stopped) {
            return;
        }

        state.reconnectTimer = setTimeout(() => {
            state.reconnectTimer = null;

            if (state.stopped) {
                return;
            }

            void runIdleLoop()
                .then(function onDone(shouldContinue): void {
                    closeActiveSocket();

                    if (!state.stopped && shouldContinue) {
                        scheduleConnect(1000);
                    }
                })
                .catch(function onError(error: unknown): void {
                    closeActiveSocket();

                    if (state.stopped) {
                        return;
                    }

                    const details = error instanceof Error ? error.message : String(error);
                    const waitMs =
                        RECONNECT_BACKOFF_MS[
                            Math.min(state.backoffIndex, RECONNECT_BACKOFF_MS.length - 1)
                        ];
                    state.backoffIndex = Math.min(
                        state.backoffIndex + 1,
                        RECONNECT_BACKOFF_MS.length - 1,
                    );
                    logWarn(
                        "idle",
                        `IMAP IDLE disconnected on ${endpoint.host}; retrying in ${String(waitMs)}ms`,
                        details,
                    );
                    scheduleConnect(waitMs);
                });
        }, delayMs);
    }

    scheduleConnect(0);

    return {
        stop(): void {
            if (state.stopped) {
                return;
            }

            state.stopped = true;
            clearTimers();

            if (state.debounceTimer !== null) {
                clearTimeout(state.debounceTimer);
                state.debounceTimer = null;
            }

            closeActiveSocket();
        },
    };
}
