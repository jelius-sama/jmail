/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { Card, useThemeColor } from "heroui-native";
import type { ReactElement } from "react";
import { Text, View } from "react-native";

import type { CalendarEvent } from "@/src/mail";

export interface CalendarInviteCardProps {
    event: CalendarEvent;
}

export default function CalendarInviteCard({ event }: CalendarInviteCardProps): ReactElement {
    const [accent, muted] = useThemeColor(["accent", "muted"]);

    const timeRange =
        event.startIso !== null && event.endIso !== null
            ? `${event.startIso} – ${event.endIso}`
            : event.startIso !== null
              ? event.isAllDay
                  ? `${event.startIso} (all day)`
                  : event.startIso
              : null;

    return (
        <Card className="mx-4 my-2">
            <Card.Header className="flex-row items-center gap-2.5">
                <Ionicons name="calendar-outline" size={20} color={accent} />
                <View className="flex-1">
                    <Card.Title>{event.summary}</Card.Title>
                    {event.status !== null ? (
                        <Card.Description>{event.status}</Card.Description>
                    ) : null}
                </View>
            </Card.Header>
            <Card.Body className="gap-1.5 pt-2">
                {timeRange !== null ? (
                    <View className="flex-row items-center gap-2">
                        <Ionicons name="time-outline" size={15} color={muted} />
                        <Text className="font-normal flex-1 text-sm text-foreground">
                            {timeRange}
                        </Text>
                    </View>
                ) : null}
                {event.location !== null ? (
                    <View className="flex-row items-center gap-2">
                        <Ionicons name="location-outline" size={15} color={muted} />
                        <Text className="font-normal flex-1 text-sm text-foreground">
                            {event.location}
                        </Text>
                    </View>
                ) : null}
                {event.organizer !== null ? (
                    <View className="flex-row items-center gap-2">
                        <Ionicons name="person-outline" size={15} color={muted} />
                        <Text className="font-normal flex-1 text-sm text-muted">
                            {event.organizer}
                        </Text>
                    </View>
                ) : null}
                {event.attendeeCount > 0 ? (
                    <View className="flex-row items-center gap-2">
                        <Ionicons name="people-outline" size={15} color={muted} />
                        <Text className="font-normal text-sm text-muted">
                            {event.attendeeCount === 1
                                ? "1 attendee"
                                : `${String(event.attendeeCount)} attendees`}
                        </Text>
                    </View>
                ) : null}
                {event.description !== null ? (
                    <Text className="font-normal pt-1 text-sm text-muted">{event.description}</Text>
                ) : null}
            </Card.Body>
        </Card>
    );
}
