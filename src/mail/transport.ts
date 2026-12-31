/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { MailSecurity } from "@/src/views";

export interface MailServerEndpoint {
    host: string;
    port: number;
    security: MailSecurity;
    username: string;
    password: string;
}

export interface ImapTransport {
    verifyConnection: (endpoint: MailServerEndpoint) => Promise<void>;
}

export interface SmtpTransport {
    verifyConnection: (endpoint: MailServerEndpoint) => Promise<void>;
}

export class TransportUnavailableError extends Error {
    public constructor(protocol: "IMAP" | "SMTP") {
        super(
            `Live ${protocol} connections require raw TCP/TLS sockets, which are not bundled in Expo Go. Switch to a development build or native CI build to enable direct ${protocol}.`,
        );
        this.name = "TransportUnavailableError";
    }
}

export function createUnavailableImapTransport(): ImapTransport {
    return {
        verifyConnection(): Promise<void> {
            return Promise.reject(new TransportUnavailableError("IMAP"));
        },
    };
}

export function createUnavailableSmtpTransport(): SmtpTransport {
    return {
        verifyConnection(): Promise<void> {
            return Promise.reject(new TransportUnavailableError("SMTP"));
        },
    };
}
