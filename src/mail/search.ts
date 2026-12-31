/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export type MailSearchField = "all" | "from" | "to" | "subject" | "body" | "folder" | "is" | "has";

export interface MailSearchTerm {
    field: MailSearchField;
    value: string;
    negated: boolean;
}

export interface ParsedMailSearchQuery {
    terms: Array<MailSearchTerm>;
}

export interface SearchableMailMessage {
    fromName: string | null;
    fromAddress: string;
    toAddresses: string;
    subject: string;
    snippet: string;
    folderPath: string;
    folderSpecialUse: string | null;
    isSeen: boolean;
    isFlagged: boolean;
    isAnswered: boolean;
    isDraft: boolean;
    hasAttachmentHint: boolean;
}

const FIELD_ALIASES = new Map<string, MailSearchField>([
    ["from", "from"],
    ["sender", "from"],
    ["to", "to"],
    ["recipient", "to"],
    ["sub", "subject"],
    ["subject", "subject"],
    ["title", "subject"],
    ["body", "body"],
    ["content", "body"],
    ["in", "folder"],
    ["folder", "folder"],
    ["is", "is"],
    ["has", "has"],
]);

function readQuotedOrBareValue(
    input: string,
    startIndex: number,
): { value: string; nextIndex: number } {
    let index = startIndex;

    while (index < input.length && /\s/.test(input.charAt(index))) {
        index += 1;
    }

    if (index >= input.length) {
        return { value: "", nextIndex: index };
    }

    const firstChar = input.charAt(index);

    if (firstChar === '"' || firstChar === "'") {
        const quote = firstChar;
        index += 1;
        let value = "";

        while (index < input.length) {
            const ch = input.charAt(index);

            if (ch === "\\" && index + 1 < input.length) {
                value += input.charAt(index + 1);
                index += 2;
                continue;
            }

            if (ch === quote) {
                index += 1;
                break;
            }

            value += ch;
            index += 1;
        }

        return { value, nextIndex: index };
    }

    let value = "";

    while (index < input.length && !/\s/.test(input.charAt(index))) {
        value += input.charAt(index);
        index += 1;
    }

    return { value, nextIndex: index };
}

export function parseMailSearchQuery(rawQuery: string): ParsedMailSearchQuery {
    const terms: Array<MailSearchTerm> = [];
    let index = 0;

    while (index < rawQuery.length) {
        while (index < rawQuery.length && /\s/.test(rawQuery.charAt(index))) {
            index += 1;
        }

        if (index >= rawQuery.length) {
            break;
        }

        let negated = false;

        if (rawQuery.charAt(index) === "-" && index + 1 < rawQuery.length) {
            const next = rawQuery.charAt(index + 1);

            if (!/\s/.test(next)) {
                negated = true;
                index += 1;
            }
        }

        const currentChar = rawQuery.charAt(index);

        if (currentChar === '"' || currentChar === "'") {
            const parsed = readQuotedOrBareValue(rawQuery, index);
            const trimmed = parsed.value.trim().toLowerCase();

            if (trimmed.length > 0) {
                terms.push({ field: "all", value: trimmed, negated });
            }

            index = parsed.nextIndex;
            continue;
        }

        let tokenEnd = index;

        while (tokenEnd < rawQuery.length && !/\s/.test(rawQuery.charAt(tokenEnd))) {
            tokenEnd += 1;
        }

        const token = rawQuery.slice(index, tokenEnd);
        const colonIndex = token.indexOf(":");

        if (colonIndex > 0) {
            const candidateKey = token.slice(0, colonIndex).toLowerCase();
            const mappedField = FIELD_ALIASES.get(candidateKey);

            if (mappedField !== undefined) {
                const inlineValue = token.slice(colonIndex + 1);

                if (inlineValue.length > 0) {
                    const parsed = readQuotedOrBareValue(rawQuery, index + colonIndex + 1);
                    const trimmed = parsed.value.trim().toLowerCase();

                    if (trimmed.length > 0) {
                        terms.push({ field: mappedField, value: trimmed, negated });
                    }

                    index = parsed.nextIndex;
                    continue;
                }

                // Allow whitespace after the colon, e.g. `to: "alice@example.com"`.
                const parsed = readQuotedOrBareValue(rawQuery, tokenEnd);
                const trimmed = parsed.value.trim().toLowerCase();

                if (trimmed.length > 0) {
                    terms.push({ field: mappedField, value: trimmed, negated });
                }

                index = parsed.nextIndex;
                continue;
            }
        }

        const normalizedToken = token.trim().toLowerCase();

        if (normalizedToken.length > 0) {
            terms.push({ field: "all", value: normalizedToken, negated });
        }

        index = tokenEnd;
    }

    return { terms };
}

export function hasActiveSearchTerms(parsed: ParsedMailSearchQuery): boolean {
    return parsed.terms.length > 0;
}

function matchesSingleTerm(msg: SearchableMailMessage, term: MailSearchTerm): boolean {
    const query = term.value;
    const fromName = msg.fromName !== null ? msg.fromName.toLowerCase() : "";
    const fromAddress = msg.fromAddress.toLowerCase();
    const toAddresses = msg.toAddresses.toLowerCase();
    const subject = msg.subject.toLowerCase();
    const snippet = msg.snippet.toLowerCase();
    const folderPath = msg.folderPath.toLowerCase();
    const folderSpecialUse = msg.folderSpecialUse !== null ? msg.folderSpecialUse : "";

    let matched = false;

    if (term.field === "from") {
        matched = fromName.includes(query) || fromAddress.includes(query);
    } else if (term.field === "to") {
        matched = toAddresses.includes(query);
    } else if (term.field === "subject") {
        matched = subject.includes(query);
    } else if (term.field === "body") {
        matched = snippet.includes(query);
    } else if (term.field === "folder") {
        matched = folderPath.includes(query) || folderSpecialUse.includes(query);
    } else if (term.field === "is") {
        if (query === "unread" || query === "unseen") {
            matched = !msg.isSeen;
        } else if (query === "read" || query === "seen") {
            matched = msg.isSeen;
        } else if (query === "starred" || query === "flagged") {
            matched = msg.isFlagged;
        } else if (query === "draft" || query === "drafts") {
            matched = msg.isDraft;
        } else if (query === "answered" || query === "replied") {
            matched = msg.isAnswered;
        } else {
            matched = false;
        }
    } else if (term.field === "has") {
        if (query === "attachment" || query === "attachments" || query === "file") {
            matched = msg.hasAttachmentHint;
        } else {
            matched = false;
        }
    } else {
        matched =
            fromName.includes(query) ||
            fromAddress.includes(query) ||
            toAddresses.includes(query) ||
            subject.includes(query) ||
            snippet.includes(query) ||
            folderPath.includes(query);
    }

    return term.negated ? !matched : matched;
}

export function matchesMailSearch(
    msg: SearchableMailMessage,
    parsed: ParsedMailSearchQuery,
): boolean {
    for (const term of parsed.terms) {
        if (!matchesSingleTerm(msg, term)) {
            return false;
        }
    }

    return true;
}

function quoteImapSearchValue(value: string): string {
    const escaped = value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
    return `"${escaped}"`;
}

export function buildImapSearchCriteria(parsed: ParsedMailSearchQuery): string | null {
    const parts: Array<string> = [];

    for (const term of parsed.terms) {
        const prefix = term.negated ? "NOT " : "";

        if (term.field === "from") {
            parts.push(`${prefix}FROM ${quoteImapSearchValue(term.value)}`);
        } else if (term.field === "to") {
            parts.push(`${prefix}TO ${quoteImapSearchValue(term.value)}`);
        } else if (term.field === "subject") {
            parts.push(`${prefix}SUBJECT ${quoteImapSearchValue(term.value)}`);
        } else if (term.field === "body") {
            parts.push(`${prefix}BODY ${quoteImapSearchValue(term.value)}`);
        } else if (term.field === "all") {
            parts.push(`${prefix}TEXT ${quoteImapSearchValue(term.value)}`);
        } else if (term.field === "is") {
            if (term.value === "unread" || term.value === "unseen") {
                parts.push(term.negated ? "SEEN" : "UNSEEN");
            } else if (term.value === "read" || term.value === "seen") {
                parts.push(term.negated ? "UNSEEN" : "SEEN");
            } else if (term.value === "starred" || term.value === "flagged") {
                parts.push(term.negated ? "UNFLAGGED" : "FLAGGED");
            } else if (term.value === "draft" || term.value === "drafts") {
                parts.push(term.negated ? "UNDRAFT" : "DRAFT");
            } else if (term.value === "answered" || term.value === "replied") {
                parts.push(term.negated ? "UNANSWERED" : "ANSWERED");
            }
        }
    }

    if (parts.length === 0) {
        return null;
    }

    return parts.join(" ");
}
