/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import {
    Button,
    Card,
    ControlField,
    Description,
    Input,
    InputGroup,
    Label,
    Separator,
    TextField,
} from "heroui-native";
import { useState } from "react";
import type { ReactElement } from "react";
import { View } from "react-native";

import { SecuritySelector } from "./security-selector";
import type { MailSecurity } from "./security-selector";

export interface ServerFormState {
    host: string;
    port: string;
    security: MailSecurity;
    username: string;
    password: string;
}

export interface ServerCredentialsToggle {
    label: string;
    description: string;
    isSelected: boolean;
    onSelectedChange: (isSelected: boolean) => void;
}

export interface ServerCredentialsFieldsProps {
    title: string;
    hostPlaceholder: string;
    portPlaceholder: string;
    value: ServerFormState;
    onChange: (nextValue: ServerFormState) => void;
    credentialsToggle: ServerCredentialsToggle | null;
}

export function ServerCredentialsFields({
    title,
    hostPlaceholder,
    portPlaceholder,
    value,
    onChange,
    credentialsToggle,
}: ServerCredentialsFieldsProps): ReactElement {
    const [isPasswordVisible, setIsPasswordVisible] = useState<boolean>(false);

    const shouldShowCredentials = credentialsToggle === null || !credentialsToggle.isSelected;

    function updateField<K extends keyof ServerFormState>(
        key: K,
        fieldValue: ServerFormState[K],
    ): void {
        onChange({
            ...value,
            [key]: fieldValue,
        });
    }

    return (
        <Card>
            <Card.Header>
                <Card.Title>{title}</Card.Title>
            </Card.Header>
            <Card.Body className="gap-4 pt-3">
                <View className="flex-row gap-3">
                    <TextField className="flex-1">
                        <Label>Server</Label>
                        <Input
                            variant="secondary"
                            placeholder={hostPlaceholder}
                            value={value.host}
                            autoCapitalize="none"
                            autoCorrect={false}
                            keyboardType="url"
                            textContentType="URL"
                            onChangeText={(text) => {
                                updateField("host", text);
                            }}
                        />
                    </TextField>

                    <TextField className="w-24">
                        <Label>Port</Label>
                        <Input
                            variant="secondary"
                            placeholder={portPlaceholder}
                            value={value.port}
                            keyboardType="number-pad"
                            maxLength={5}
                            onChangeText={(text) => {
                                updateField("port", text);
                            }}
                        />
                    </TextField>
                </View>

                <SecuritySelector
                    label="Security"
                    value={value.security}
                    onChange={(security) => {
                        updateField("security", security);
                    }}
                />

                {credentialsToggle !== null ? (
                    <>
                        <Separator />
                        <ControlField
                            isSelected={credentialsToggle.isSelected}
                            onSelectedChange={(isSelected) => {
                                credentialsToggle.onSelectedChange(isSelected);
                            }}
                            className="flex-row items-center justify-between gap-3"
                        >
                            <View className="flex-1 gap-0.5">
                                <Label>{credentialsToggle.label}</Label>
                                <Description>{credentialsToggle.description}</Description>
                            </View>
                            <ControlField.Indicator variant="switch" />
                        </ControlField>
                    </>
                ) : null}

                {shouldShowCredentials ? (
                    <View className="gap-4">
                        <TextField>
                            <Label>Username</Label>
                            <Input
                                variant="secondary"
                                placeholder="you@example.com"
                                value={value.username}
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="email-address"
                                textContentType="username"
                                onChangeText={(text) => {
                                    updateField("username", text);
                                }}
                            />
                        </TextField>

                        <TextField>
                            <Label>Password</Label>
                            <InputGroup>
                                <InputGroup.Input
                                    variant="secondary"
                                    placeholder="Password or app password"
                                    value={value.password}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    secureTextEntry={!isPasswordVisible}
                                    textContentType="password"
                                    onChangeText={(text) => {
                                        updateField("password", text);
                                    }}
                                />
                                <InputGroup.Suffix className="pr-1">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onPress={() => {
                                            setIsPasswordVisible(!isPasswordVisible);
                                        }}
                                    >
                                        {isPasswordVisible ? "Hide" : "Show"}
                                    </Button>
                                </InputGroup.Suffix>
                            </InputGroup>
                        </TextField>
                    </View>
                ) : null}
            </Card.Body>
        </Card>
    );
}
