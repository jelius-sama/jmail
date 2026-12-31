/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export interface CalendarEvent {
    summary: string;
    description: string | null;
    location: string | null;
    organizer: string | null;
    startIso: string | null;
    endIso: string | null;
    isAllDay: boolean;
    status: string | null;
    attendeeCount: number;
}

function unfoldIcsLines(raw: string): Array<string> {
    const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const rawLines = normalized.split("\n");
    const unfolded: Array<string> = [];

    for (const line of rawLines) {
        if ((line.startsWith(" ") || line.startsWith("\t")) && unfolded.length > 0) {
            unfolded[unfolded.length - 1] += line.slice(1);
        } else {
            unfolded.push(line);
        }
    }

    return unfolded;
}

function unescapeIcsText(value: string): string {
    return value
        .replaceAll("\\n", "\n")
        .replaceAll("\\N", "\n")
        .replaceAll("\\,", ",")
        .replaceAll("\\;", ";")
        .replaceAll("\\\\", "\\")
        .trim();
}

function parseIcsDate(rawValue: string): { display: string; isAllDay: boolean } | null {
    const trimmed = rawValue.trim();
    const dateOnlyMatch = /^(\d{4})(\d{2})(\d{2})$/.exec(trimmed);

    if (dateOnlyMatch !== null) {
        const iso = `${dateOnlyMatch[1]}-${dateOnlyMatch[2]}-${dateOnlyMatch[3]}`;
        return { display: iso, isAllDay: true };
    }

    const dateTimeMatch = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/.exec(trimmed);

    if (dateTimeMatch !== null) {
        const suffix = trimmed.endsWith("Z") ? "Z" : "";
        const iso = `${dateTimeMatch[1]}-${dateTimeMatch[2]}-${dateTimeMatch[3]}T${dateTimeMatch[4]}:${dateTimeMatch[5]}:${dateTimeMatch[6]}${suffix}`;
        const parsed = Date.parse(iso);

        if (!Number.isNaN(parsed)) {
            return {
                display: new Date(parsed).toLocaleString([], {
                    dateStyle: "medium",
                    timeStyle: "short",
                }),
                isAllDay: false,
            };
        }

        return { display: iso, isAllDay: false };
    }

    return null;
}

function parseOrganizer(params: string, value: string): string | null {
    const quotedCnMatch = /CN="([^"]+)"/i.exec(params);
    const unquotedCnMatch = /CN=([^;:]+)/i.exec(params);
    const cleanedValue = value.trim().replace(/^mailto:/i, "");
    const cn =
        quotedCnMatch !== null
            ? quotedCnMatch[1]
            : unquotedCnMatch !== null
              ? unquotedCnMatch[1]
              : null;

    if (cn !== null && cn.trim().length > 0 && cleanedValue.length > 0) {
        return `${cn.trim()} <${cleanedValue}>`;
    }

    if (cn !== null && cn.trim().length > 0) {
        return cn.trim();
    }

    return cleanedValue.length > 0 ? cleanedValue : null;
}

export function parseCalendarEvent(rawIcs: string): CalendarEvent | null {
    const lines = unfoldIcsLines(rawIcs);
    let inEvent = false;
    let summary: string | null = null;
    let description: string | null = null;
    let location: string | null = null;
    let organizer: string | null = null;
    let startIso: string | null = null;
    let endIso: string | null = null;
    let isAllDay = false;
    let status: string | null = null;
    let attendeeCount = 0;

    for (const line of lines) {
        const upper = line.trim().toUpperCase();

        if (upper === "BEGIN:VEVENT") {
            inEvent = true;
            continue;
        }

        if (upper === "END:VEVENT") {
            break;
        }

        if (!inEvent) {
            continue;
        }

        const colonIndex = line.indexOf(":");

        if (colonIndex === -1) {
            continue;
        }

        const keyWithParams = line.slice(0, colonIndex);
        const value = line.slice(colonIndex + 1);
        const semicolonIndex = keyWithParams.indexOf(";");
        const key = (semicolonIndex === -1 ? keyWithParams : keyWithParams.slice(0, semicolonIndex))
            .trim()
            .toUpperCase();
        const params = semicolonIndex === -1 ? "" : keyWithParams.slice(semicolonIndex + 1);

        if (key === "SUMMARY") {
            summary = unescapeIcsText(value);
        } else if (key === "DESCRIPTION") {
            const text = unescapeIcsText(value);
            description = text.length > 0 ? text : null;
        } else if (key === "LOCATION") {
            const text = unescapeIcsText(value);
            location = text.length > 0 ? text : null;
        } else if (key === "ORGANIZER") {
            organizer = parseOrganizer(params, value);
        } else if (key === "STATUS") {
            const text = value.trim().toUpperCase();
            status = text.length > 0 ? text : null;
        } else if (key === "DTSTART") {
            const parsed = parseIcsDate(value);

            if (parsed !== null) {
                startIso = parsed.display;
                isAllDay = parsed.isAllDay;
            }
        } else if (key === "DTEND") {
            const parsed = parseIcsDate(value);

            if (parsed !== null) {
                endIso = parsed.display;
            }
        } else if (key === "ATTENDEE") {
            attendeeCount += 1;
        }
    }

    if (summary === null && startIso === null && description === null) {
        return null;
    }

    return {
        summary: summary !== null && summary.length > 0 ? summary : "Calendar invite",
        description,
        location,
        organizer,
        startIso,
        endIso,
        isAllDay,
        status,
        attendeeCount,
    };
}
