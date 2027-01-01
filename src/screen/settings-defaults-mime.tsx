/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import {
    Button,
    Dialog,
    Input,
    Label,
    ListGroup,
    Radio,
    RadioGroup,
    Separator,
    Switch,
    TextField,
    useThemeColor,
} from "heroui-native";
import { useAtom } from "jotai";
import { Fragment, useState } from "react";
import type { ReactElement } from "react";
import { KeyboardAvoidingView, ScrollView, Text, View } from "react-native";

import { mailSettingsAtom } from "@/src/state";
import type { MimeFilterAction, MimeFilters } from "@/src/state";
import { SettingsSection } from "@/src/views";

type MimeFilterKey = keyof MimeFilters;

interface MimeFilterRow {
    key: MimeFilterKey;
    mimeType: string;
    description: string;
    options: ReadonlyArray<MimeFilterAction>;
}

const MIME_FILTER_ROWS: ReadonlyArray<MimeFilterRow> = [
    {
        key: "textPlain",
        mimeType: "text/plain",
        description: "Colorize patches and quoted text",
        options: ["colorize", "plain"],
    },
    {
        key: "textCalendar",
        mimeType: "text/calendar",
        description: "Render calendar invite details",
        options: ["calendar", "plain"],
    },
    {
        key: "messageDeliveryStatus",
        mimeType: "message/delivery-status",
        description: "Highlight bounce and DSN fields",
        options: ["colorize", "plain"],
    },
    {
        key: "messageRfc822",
        mimeType: "message/rfc822",
        description: "Format attached mail messages",
        options: ["colorize", "plain"],
    },
];

function isMimeFilterAction(value: string): value is MimeFilterAction {
    return value === "colorize" || value === "calendar" || value === "plain";
}

export function SettingsDefaultsMimeScreen(): ReactElement {
    const muted = useThemeColor("muted");
    const [mailSettings, setMailSettings] = useAtom(mailSettingsAtom);
    const [isCopyToOpen, setIsCopyToOpen] = useState<boolean>(false);
    const [copyToDraft, setCopyToDraft] = useState<string>(mailSettings.defaults.copyTo);
    const [activeMimeRow, setActiveMimeRow] = useState<MimeFilterRow | null>(null);

    function handleSaveCopyTo(): void {
        const trimmed = copyToDraft.trim();
        const resolved = trimmed.length > 0 ? trimmed : "Sent";
        setMailSettings({
            ...mailSettings,
            defaults: {
                ...mailSettings.defaults,
                copyTo: resolved,
            },
        });
        setIsCopyToOpen(false);
    }

    function handleMimeActionSelect(row: MimeFilterRow, nextAction: string): void {
        if (!isMimeFilterAction(nextAction)) {
            return;
        }

        setMailSettings({
            ...mailSettings,
            mimeFilters: {
                ...mailSettings.mimeFilters,
                [row.key]: nextAction,
            },
        });
        setActiveMimeRow(null);
    }

    return (
        <>
            <ScrollView
                className="flex-1 bg-background"
                contentContainerClassName="gap-5 px-4 pt-4 pb-8"
            >
                <SettingsSection
                    title="Outgoing defaults"
                    description="Applied across accounts unless overridden per message."
                >
                    <ListGroup variant="default">
                        <ListGroup.Item
                            onPress={() => {
                                setCopyToDraft(mailSettings.defaults.copyTo);
                                setIsCopyToOpen(true);
                            }}
                        >
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Sent folder (copyTo)</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    Save copies of outgoing messages via IMAP APPEND
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix className="flex-row items-center gap-2">
                                <Text className="text-sm font-semibold text-accent">
                                    {mailSettings.defaults.copyTo}
                                </Text>
                                <Ionicons name="chevron-forward" size={16} color={muted} />
                            </ListGroup.ItemSuffix>
                        </ListGroup.Item>
                        <Separator className="mx-4" />
                        <ListGroup.Item>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Attach public key</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    Include your OpenPGP public key on outgoing mail (pgpAttachKey)
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix>
                                <Switch
                                    isSelected={mailSettings.defaults.pgpAttachKey}
                                    onSelectedChange={(value) => {
                                        setMailSettings({
                                            ...mailSettings,
                                            defaults: {
                                                ...mailSettings.defaults,
                                                pgpAttachKey: value,
                                            },
                                        });
                                    }}
                                >
                                    <Switch.Thumb />
                                </Switch>
                            </ListGroup.ItemSuffix>
                        </ListGroup.Item>
                        <Separator className="mx-4" />
                        <ListGroup.Item>
                            <ListGroup.ItemContent>
                                <ListGroup.ItemTitle>Opportunistic encryption</ListGroup.ItemTitle>
                                <ListGroup.ItemDescription>
                                    Encrypt automatically when recipient keys are available
                                </ListGroup.ItemDescription>
                            </ListGroup.ItemContent>
                            <ListGroup.ItemSuffix>
                                <Switch
                                    isSelected={mailSettings.defaults.pgpOpportunisticEncrypt}
                                    onSelectedChange={(value) => {
                                        setMailSettings({
                                            ...mailSettings,
                                            defaults: {
                                                ...mailSettings.defaults,
                                                pgpOpportunisticEncrypt: value,
                                            },
                                        });
                                    }}
                                >
                                    <Switch.Thumb />
                                </Switch>
                            </ListGroup.ItemSuffix>
                        </ListGroup.Item>
                    </ListGroup>
                </SettingsSection>

                <SettingsSection
                    title="MIME filters"
                    description="Choose how specific message part types are displayed."
                >
                    <ListGroup variant="default">
                        {MIME_FILTER_ROWS.map((row, index) => {
                            const isLast = index === MIME_FILTER_ROWS.length - 1;
                            const currentAction = mailSettings.mimeFilters[row.key];
                            return (
                                <Fragment key={row.mimeType}>
                                    <ListGroup.Item
                                        onPress={() => {
                                            setActiveMimeRow(row);
                                        }}
                                    >
                                        <ListGroup.ItemContent>
                                            <ListGroup.ItemTitle>
                                                {row.mimeType}
                                            </ListGroup.ItemTitle>
                                            <ListGroup.ItemDescription>
                                                {row.description}
                                            </ListGroup.ItemDescription>
                                        </ListGroup.ItemContent>
                                        <ListGroup.ItemSuffix className="flex-row items-center gap-2">
                                            <Text className="text-sm font-semibold text-accent">
                                                {currentAction}
                                            </Text>
                                            <Ionicons
                                                name="chevron-forward"
                                                size={16}
                                                color={muted}
                                            />
                                        </ListGroup.ItemSuffix>
                                    </ListGroup.Item>
                                    {isLast ? null : <Separator className="mx-4" />}
                                </Fragment>
                            );
                        })}
                    </ListGroup>
                </SettingsSection>
            </ScrollView>

            <Dialog isOpen={isCopyToOpen} onOpenChange={setIsCopyToOpen}>
                <Dialog.Portal>
                    <Dialog.Overlay />
                    <KeyboardAvoidingView behavior="padding">
                        <Dialog.Content className="gap-4">
                            <Dialog.Close />
                            <Dialog.Title>Sent folder (copyTo)</Dialog.Title>
                            <Dialog.Description>
                                Mailbox name used when saving copies of sent messages.
                            </Dialog.Description>
                            <TextField>
                                <Label>Folder name</Label>
                                <Input
                                    variant="secondary"
                                    value={copyToDraft}
                                    placeholder="Sent"
                                    autoCorrect={false}
                                    onChangeText={setCopyToDraft}
                                />
                            </TextField>
                            <Button variant="primary" onPress={handleSaveCopyTo}>
                                Save
                            </Button>
                        </Dialog.Content>
                    </KeyboardAvoidingView>
                </Dialog.Portal>
            </Dialog>

            <Dialog
                isOpen={activeMimeRow !== null}
                onOpenChange={(isOpen) => {
                    if (!isOpen) {
                        setActiveMimeRow(null);
                    }
                }}
            >
                <Dialog.Portal>
                    <Dialog.Overlay />
                    <Dialog.Content className="gap-4">
                        <Dialog.Close />
                        <Dialog.Title>
                            {activeMimeRow !== null ? activeMimeRow.mimeType : "MIME filter"}
                        </Dialog.Title>
                        <Dialog.Description>
                            Select how this content type should be rendered.
                        </Dialog.Description>
                        {activeMimeRow !== null ? (
                            <RadioGroup
                                value={mailSettings.mimeFilters[activeMimeRow.key]}
                                onValueChange={(value) => {
                                    handleMimeActionSelect(activeMimeRow, value);
                                }}
                            >
                                {activeMimeRow.options.map((option, index) => (
                                    <Fragment key={option}>
                                        {index > 0 ? <Separator /> : null}
                                        <RadioGroup.Item
                                            value={option}
                                            className="flex-row items-center justify-between gap-3 py-2"
                                        >
                                            <View className="flex-1">
                                                <Label>{option}</Label>
                                            </View>
                                            <Radio />
                                        </RadioGroup.Item>
                                    </Fragment>
                                ))}
                            </RadioGroup>
                        ) : null}
                    </Dialog.Content>
                </Dialog.Portal>
            </Dialog>
        </>
    );
}

export default SettingsDefaultsMimeScreen;
