/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import {
    Button,
    Card,
    ControlField,
    Description,
    FieldError,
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

export interface ServerFieldErrors {
    host: string | null;
    port: string | null;
    username: string | null;
    password: string | null;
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
    errors: ServerFieldErrors | null;
    onChange: (nextValue: ServerFormState) => void;
    credentialsToggle: ServerCredentialsToggle | null;
}

export function ServerCredentialsFields({
    title,
    hostPlaceholder,
    portPlaceholder,
    value,
    errors,
    onChange,
    credentialsToggle,
}: ServerCredentialsFieldsProps): ReactElement {
    const [isPasswordVisible, setIsPasswordVisible] = useState<boolean>(false);

    const shouldShowCredentials = credentialsToggle === null || !credentialsToggle.isSelected;
    const hostError = errors !== null ? errors.host : null;
    const portError = errors !== null ? errors.port : null;
    const usernameError = errors !== null ? errors.username : null;
    const passwordError = errors !== null ? errors.password : null;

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
                    <TextField className="flex-1" isInvalid={hostError !== null}>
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
                        {hostError !== null ? <FieldError>{hostError}</FieldError> : null}
                    </TextField>

                    <TextField className="w-24" isInvalid={portError !== null}>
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
                        {portError !== null ? <FieldError>{portError}</FieldError> : null}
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
                        <TextField isInvalid={usernameError !== null}>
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
                            {usernameError !== null ? (
                                <FieldError>{usernameError}</FieldError>
                            ) : null}
                        </TextField>

                        <TextField isInvalid={passwordError !== null}>
                            <Label>Password</Label>
                            <InputGroup>
                                <InputGroup.Input
                                    variant="secondary"
                                    placeholder="Password"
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
                            {passwordError !== null ? (
                                <FieldError>{passwordError}</FieldError>
                            ) : null}
                        </TextField>
                    </View>
                ) : null}
            </Card.Body>
        </Card>
    );
}
