/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import TcpSocket from "react-native-tcp-socket";

import type { MailSecurity } from "./transport";

type RawSocket = TcpSocket.Socket;

interface PendingLineReader {
    resolve: (line: string) => void;
    reject: (error: Error) => void;
    timerId: ReturnType<typeof setTimeout>;
}

export interface LineSocket {
    sendLine: (line: string) => void;
    readLine: (step: string) => Promise<string>;
    upgradeToTls: (host: string) => Promise<void>;
    close: () => void;
}

const DEFAULT_TIMEOUT_MS = 15000;

function toUtf8String(chunk: string | { toString: (encoding: string) => string }): string {
    if (typeof chunk === "string") {
        return chunk;
    }

    return chunk.toString("utf8");
}

function createLineSocketWrapper(initialSocket: RawSocket, timeoutMs: number): LineSocket {
    let activeSocket: RawSocket = initialSocket;
    let receiveBuffer = "";
    let closedError: Error | null = null;
    const queuedLines: Array<string> = [];
    const pendingReaders: Array<PendingLineReader> = [];

    function failAllReaders(error: Error): void {
        closedError = error;

        while (pendingReaders.length > 0) {
            const reader = pendingReaders.shift();

            if (reader !== undefined) {
                clearTimeout(reader.timerId);
                reader.reject(error);
            }
        }
    }

    function drainBuffer(): void {
        let newlineIndex = receiveBuffer.indexOf("\n");

        while (newlineIndex !== -1) {
            const rawLine = receiveBuffer.slice(0, newlineIndex);
            receiveBuffer = receiveBuffer.slice(newlineIndex + 1);
            const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;

            const reader = pendingReaders.shift();

            if (reader !== undefined) {
                clearTimeout(reader.timerId);
                reader.resolve(line);
            } else {
                queuedLines.push(line);
            }

            newlineIndex = receiveBuffer.indexOf("\n");
        }
    }

    function attachListeners(socket: RawSocket): void {
        socket.on("data", (chunk) => {
            receiveBuffer += toUtf8String(chunk);
            drainBuffer();
        });

        socket.on("error", (error) => {
            failAllReaders(error instanceof Error ? error : new Error(String(error)));
        });

        socket.on("close", () => {
            if (closedError === null) {
                failAllReaders(new Error("Connection closed by remote server."));
            }
        });
    }

    attachListeners(activeSocket);

    return {
        sendLine(line: string): void {
            if (closedError !== null) {
                throw closedError;
            }

            activeSocket.write(`${line}\r\n`, "utf8");
        },

        readLine(step: string): Promise<string> {
            const queued = queuedLines.shift();

            if (queued !== undefined) {
                return Promise.resolve(queued);
            }

            if (closedError !== null) {
                return Promise.reject(closedError);
            }

            return new Promise<string>((resolve, reject) => {
                const timerId = setTimeout(() => {
                    const index = pendingReaders.findIndex((entry) => entry.resolve === resolve);

                    if (index !== -1) {
                        pendingReaders.splice(index, 1);
                    }

                    reject(
                        new Error(
                            `Timed out waiting for server response during ${step} (${String(timeoutMs)}ms).`,
                        ),
                    );
                }, timeoutMs);

                pendingReaders.push({ resolve, reject, timerId });
            });
        },

        upgradeToTls(host: string): Promise<void> {
            if (closedError !== null) {
                return Promise.reject(closedError);
            }

            const previousSocket = activeSocket;
            previousSocket.removeAllListeners("data");
            previousSocket.removeAllListeners("error");
            previousSocket.removeAllListeners("close");
            previousSocket._unregisterEvents();
            receiveBuffer = "";
            queuedLines.length = 0;

            return new Promise<void>((resolve, reject) => {
                let settled = false;
                // TcpSocketClient.m defaults rejectUnauthorized to true on iOS/Android.
                const tlsSocket = new TcpSocket.TLSSocket(previousSocket, {});

                const timerId = setTimeout(() => {
                    if (!settled) {
                        settled = true;
                        reject(new Error(`TLS handshake with ${host} timed out.`));
                    }
                }, timeoutMs);

                tlsSocket.once("error", (error) => {
                    if (!settled) {
                        settled = true;
                        clearTimeout(timerId);
                        reject(error instanceof Error ? error : new Error(String(error)));
                    }
                });

                activeSocket = tlsSocket;
                attachListeners(tlsSocket);

                // react-native-tcp-socket upgrades synchronously on the native side
                // inside the TLSSocket constructor without emitting a second secureConnect.
                settled = true;
                clearTimeout(timerId);
                resolve();
            });
        },

        close(): void {
            if (closedError === null) {
                failAllReaders(new Error("Connection closed."));
            }

            activeSocket.destroy();
        },
    };
}

export function openLineSocket(
    host: string,
    port: number,
    security: MailSecurity,
    timeoutMs: number | null,
): Promise<LineSocket> {
    const resolvedTimeout = timeoutMs !== null ? timeoutMs : DEFAULT_TIMEOUT_MS;

    return new Promise<LineSocket>((resolve, reject) => {
        let settled = false;
        let rawSocket: RawSocket;

        const timerId = setTimeout(() => {
            if (!settled) {
                settled = true;
                rawSocket.destroy();
                reject(
                    new Error(
                        `Timed out connecting to ${host}:${String(port)} (${String(resolvedTimeout)}ms).`,
                    ),
                );
            }
        }, resolvedTimeout);

        function onConnected(): void {
            if (settled) {
                return;
            }

            settled = true;
            clearTimeout(timerId);
            rawSocket.removeListener("error", onConnectError);
            resolve(createLineSocketWrapper(rawSocket, resolvedTimeout));
        }

        function onConnectError(error: Error): void {
            if (settled) {
                return;
            }

            settled = true;
            clearTimeout(timerId);
            rawSocket.destroy();
            reject(error);
        }

        if (security === "ssl-tls") {
            rawSocket = TcpSocket.connectTLS(
                {
                    host,
                    port,
                    tlsCheckValidity: true,
                    connectTimeout: resolvedTimeout,
                },
                onConnected,
            );
        } else {
            rawSocket = TcpSocket.createConnection(
                {
                    host,
                    port,
                    connectTimeout: resolvedTimeout,
                },
                onConnected,
            );
        }

        rawSocket.once("error", onConnectError);
    });
}
