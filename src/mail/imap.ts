/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { openLineSocket } from "./line-socket";
import type { LineSocket } from "./line-socket";
import type { ImapTransport, MailServerEndpoint } from "./transport";

function quoteImapString(value: string): string {
    const escaped = value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
    return `"${escaped}"`;
}

const MAX_UNTAGGED_LINES = 512;

async function readTaggedResponse(socket: LineSocket, tag: string, step: string): Promise<string> {
    const prefix = `${tag} `;

    for (let i = 0; i < MAX_UNTAGGED_LINES; i += 1) {
        const line = await socket.readLine(step);

        if (line.startsWith(prefix)) {
            return line.slice(prefix.length);
        }
    }

    throw new Error(`IMAP response for ${tag} exceeded ${String(MAX_UNTAGGED_LINES)} lines.`);
}

function assertImapOk(response: string, step: string): void {
    if (!response.startsWith("OK")) {
        throw new Error(`IMAP ${step} failed: ${response}`);
    }
}

export function createTcpImapTransport(): ImapTransport {
    return {
        async verifyConnection(endpoint: MailServerEndpoint): Promise<void> {
            const socket = await openLineSocket(
                endpoint.host,
                endpoint.port,
                endpoint.security,
                null,
            );
            let tagCounter = 1;

            function nextTag(): string {
                const tag = `A${String(tagCounter).padStart(4, "0")}`;
                tagCounter += 1;
                return tag;
            }

            try {
                const greeting = await socket.readLine("greeting");

                if (!greeting.startsWith("* OK") && !greeting.startsWith("* PREAUTH")) {
                    throw new Error(`Unexpected IMAP greeting: ${greeting}`);
                }

                if (endpoint.security === "starttls") {
                    const startTlsTag = nextTag();
                    socket.prepareForStartTls();
                    socket.sendLine(`${startTlsTag} STARTTLS`);
                    const startTlsResponse = await readTaggedResponse(
                        socket,
                        startTlsTag,
                        "STARTTLS",
                    );
                    assertImapOk(startTlsResponse, "STARTTLS");
                    await socket.upgradeToTls(endpoint.host);
                }

                const loginTag = nextTag();
                socket.sendLine(
                    `${loginTag} LOGIN ${quoteImapString(endpoint.username)} ${quoteImapString(endpoint.password)}`,
                );
                const loginResponse = await readTaggedResponse(socket, loginTag, "LOGIN");
                assertImapOk(loginResponse, "LOGIN");

                const logoutTag = nextTag();
                socket.sendLine(`${logoutTag} LOGOUT`);
            } finally {
                socket.close();
            }
        },
    };
}
