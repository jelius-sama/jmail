/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { logInfo } from "@/src/utils";

import { openLineSocket } from "@/src/mail/line-socket";
import type { LineSocket } from "@/src/mail/line-socket";
import type { MailServerEndpoint, SmtpOutgoingMessage, SmtpTransport } from "@/src/mail/transport";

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

function normalizeAndDotStuff(rawMessage: string): string {
    const crlf = rawMessage.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n/g, "\r\n");
    const lines = crlf.split("\r\n");
    const stuffed = lines.map((line) => (line.startsWith(".") ? `.${line}` : line));
    return stuffed.join("\r\n");
}

function assertSmtpAnyCode(
    reply: SmtpReply,
    expectedCodes: ReadonlyArray<number>,
    step: string,
): void {
    if (!expectedCodes.includes(reply.code)) {
        const lastLine = reply.lines[reply.lines.length - 1];
        throw new Error(`SMTP ${step} failed: ${lastLine}`);
    }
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

async function openAuthenticatedSmtpSession(endpoint: MailServerEndpoint): Promise<LineSocket> {
    const socket = await openLineSocket(endpoint.host, endpoint.port, endpoint.security, null);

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

        return socket;
    } catch (error: unknown) {
        socket.close();
        throw error;
    }
}

export function createTcpSmtpTransport(): SmtpTransport {
    return {
        async verifyConnection(endpoint: MailServerEndpoint): Promise<void> {
            const socket = await openAuthenticatedSmtpSession(endpoint);

            try {
                socket.sendLine("QUIT");
            } finally {
                socket.close();
            }
        },

        async sendMessage(
            endpoint: MailServerEndpoint,
            message: SmtpOutgoingMessage,
        ): Promise<void> {
            if (message.recipients.length === 0) {
                throw new Error("At least one recipient is required to send mail.");
            }

            const socket = await openAuthenticatedSmtpSession(endpoint);

            try {
                socket.sendLine(`MAIL FROM:<${message.from}>`);
                const mailFromReply = await readSmtpReply(socket, "MAIL FROM");
                assertSmtpCode(mailFromReply, 250, "MAIL FROM");

                for (const recipient of message.recipients) {
                    socket.sendLine(`RCPT TO:<${recipient}>`);
                    const rcptReply = await readSmtpReply(socket, "RCPT TO");
                    assertSmtpAnyCode(rcptReply, [250, 251], "RCPT TO");
                }

                socket.sendLine("DATA");
                const dataReply = await readSmtpReply(socket, "DATA");
                assertSmtpCode(dataReply, 354, "DATA");

                const stuffed = normalizeAndDotStuff(message.rawMessage);
                const payload = stuffed.endsWith("\r\n")
                    ? `${stuffed}.\r\n`
                    : `${stuffed}\r\n.\r\n`;
                socket.sendRaw(payload);

                const finishReply = await readSmtpReply(socket, "DATA end");
                assertSmtpCode(finishReply, 250, "DATA end");

                logInfo(
                    "smtp",
                    "Sent outgoing message",
                    JSON.stringify({ recipientCount: message.recipients.length }),
                );
                socket.sendLine("QUIT");
            } finally {
                socket.close();
            }
        },
    };
}
