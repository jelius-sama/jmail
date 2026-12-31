/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { logInfo } from "@/src/utils";

import { openLineSocket } from "./line-socket";
import type { LineSocket } from "./line-socket";
import type { MailServerEndpoint, SmtpTransport } from "./transport";

interface SmtpReply {
    code: number;
    lines: Array<string>;
}

const EHLO_DOMAIN = "jmail.local";
const MAX_REPLY_LINES = 512;

function encodeBase64Utf8(value: string): string {
    const bytes = new TextEncoder().encode(value);
    let binary = "";

    for (let i = 0; i < bytes.length; i += 1) {
        binary += String.fromCharCode(bytes[i]);
    }

    return btoa(binary);
}

async function readSmtpReply(socket: LineSocket, step: string): Promise<SmtpReply> {
    const lines: Array<string> = [];

    for (let i = 0; i < MAX_REPLY_LINES; i += 1) {
        const line = await socket.readLine(step);
        lines.push(line);

        if (line.length >= 3 && (line.length === 3 || line.charAt(3) === " ")) {
            const code = Number.parseInt(line.slice(0, 3), 10);

            if (Number.isNaN(code)) {
                throw new Error(`Invalid SMTP reply: ${line}`);
            }

            return { code, lines };
        }
    }

    throw new Error(`SMTP reply exceeded ${String(MAX_REPLY_LINES)} lines.`);
}

function assertSmtpCode(reply: SmtpReply, expectedCode: number, step: string): void {
    if (reply.code !== expectedCode) {
        const lastLine = reply.lines[reply.lines.length - 1];
        throw new Error(`SMTP ${step} failed: ${lastLine}`);
    }
}

function supportsAuthPlain(ehloReply: SmtpReply): boolean {
    return ehloReply.lines.some((line) => {
        const upper = line.toUpperCase();
        return upper.includes("AUTH") && upper.includes("PLAIN");
    });
}

export function createTcpSmtpTransport(): SmtpTransport {
    return {
        async verifyConnection(endpoint: MailServerEndpoint): Promise<void> {
            const socket = await openLineSocket(
                endpoint.host,
                endpoint.port,
                endpoint.security,
                null,
            );

            try {
                logInfo(
                    "smtp",
                    "Connected to SMTP server",
                    JSON.stringify({
                        host: endpoint.host,
                        port: endpoint.port,
                        security: endpoint.security,
                    }),
                );

                const greeting = await readSmtpReply(socket, "greeting");
                assertSmtpCode(greeting, 220, "greeting");

                socket.sendLine(`EHLO ${EHLO_DOMAIN}`);
                let ehloReply = await readSmtpReply(socket, "EHLO");
                assertSmtpCode(ehloReply, 250, "EHLO");

                if (endpoint.security === "starttls") {
                    logInfo("smtp", "Sending STARTTLS", null);
                    socket.prepareForStartTls();
                    socket.sendLine("STARTTLS");
                    const startTlsReply = await readSmtpReply(socket, "STARTTLS");
                    assertSmtpCode(startTlsReply, 220, "STARTTLS");
                    await socket.upgradeToTls(endpoint.host);

                    // RFC 3207 requires re-issuing EHLO after upgrading to TLS.
                    logInfo("smtp", "Sending post-STARTTLS EHLO", null);
                    socket.sendLine(`EHLO ${EHLO_DOMAIN}`);
                    ehloReply = await readSmtpReply(socket, "post-STARTTLS EHLO");
                    assertSmtpCode(ehloReply, 250, "post-STARTTLS EHLO");
                }

                if (supportsAuthPlain(ehloReply)) {
                    logInfo("smtp", "Authenticating with AUTH PLAIN", null);
                    const token = encodeBase64Utf8(`\0${endpoint.username}\0${endpoint.password}`);
                    socket.sendLine(`AUTH PLAIN ${token}`);
                    const authReply = await readSmtpReply(socket, "AUTH PLAIN");
                    assertSmtpCode(authReply, 235, "AUTH PLAIN");
                } else {
                    logInfo("smtp", "Authenticating with AUTH LOGIN", null);
                    socket.sendLine("AUTH LOGIN");
                    const challengeUser = await readSmtpReply(socket, "AUTH LOGIN");
                    assertSmtpCode(challengeUser, 334, "AUTH LOGIN");

                    socket.sendLine(encodeBase64Utf8(endpoint.username));
                    const challengePassword = await readSmtpReply(socket, "AUTH LOGIN username");
                    assertSmtpCode(challengePassword, 334, "AUTH LOGIN username");

                    socket.sendLine(encodeBase64Utf8(endpoint.password));
                    const authReply = await readSmtpReply(socket, "AUTH LOGIN password");
                    assertSmtpCode(authReply, 235, "AUTH LOGIN password");
                }

                socket.sendLine("QUIT");
            } finally {
                socket.close();
            }
        },
    };
}
