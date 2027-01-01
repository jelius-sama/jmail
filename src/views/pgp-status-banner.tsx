/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { Button, Spinner, useThemeColor } from "heroui-native";
import type { ReactElement } from "react";
import { Text, View } from "react-native";

import { formatFingerprint } from "@/src/mail";
import type { PgpVerificationResult } from "@/src/mail";
import type { StoredWkdKey } from "@/src/state";

export interface PgpStatusBannerProps {
    isSigned: boolean;
    isEncrypted: boolean;
    isDecrypted: boolean;
    isChecking: boolean;
    verification: PgpVerificationResult | null;
    discoveredWkdKey: StoredWkdKey | null;
    onCheckWkd: () => void;
}

export default function PgpStatusBanner({
    isSigned,
    isEncrypted,
    isDecrypted,
    isChecking,
    verification,
    discoveredWkdKey,
    onCheckWkd,
}: PgpStatusBannerProps): ReactElement {
    const [success, warning, danger, accent, muted] = useThemeColor([
        "success",
        "warning",
        "danger",
        "accent",
        "muted",
    ]);

    if (isChecking) {
        return (
            <View className="mx-4 mt-2 flex-row items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-2.5">
                <Spinner size="sm" color={accent} />
                <Text className="font-normal flex-1 text-xs text-muted">
                    {isEncrypted && !isDecrypted
                        ? "Decrypting OpenPGP message..."
                        : isSigned
                          ? "Verifying OpenPGP signature via WKD..."
                          : "Checking sender OpenPGP key via WKD..."}
                </Text>
            </View>
        );
    }

    if (isEncrypted && !isDecrypted) {
        return (
            <View className="mx-4 mt-2 gap-1 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5">
                <View className="flex-row items-center gap-2">
                    <Ionicons name="lock-closed" size={16} color={accent} />
                    <Text className="flex-1 text-xs font-semibold text-foreground">
                        OpenPGP encrypted message (PGP/MIME)
                    </Text>
                </View>
                <Text className="font-normal text-xs text-muted">
                    Unlock your account&apos;s OpenPGP private key below to read and verify this
                    message.
                </Text>
            </View>
        );
    }

    if (verification !== null && verification.status === "valid") {
        const keyLabel =
            verification.fingerprint !== null
                ? formatFingerprint(verification.fingerprint)
                : verification.keyId !== null
                  ? verification.keyId
                  : "";
        const methodLabel =
            verification.wkdMethod !== null ? `WKD (${verification.wkdMethod})` : "OpenPGP";
        const statusLabel = isDecrypted
            ? `Encrypted · Valid signature · ${methodLabel}`
            : `Valid signature · ${methodLabel}`;

        return (
            <View className="mx-4 mt-2 gap-1 rounded-xl border border-success/40 bg-success/10 px-3 py-2.5">
                <View className="flex-row items-center gap-2">
                    <Ionicons name="shield-checkmark" size={16} color={success} />
                    <Text className="flex-1 text-xs font-semibold text-success">{statusLabel}</Text>
                </View>
                {keyLabel.length > 0 ? (
                    <Text selectable className="font-mono text-xs text-muted">
                        {keyLabel}
                    </Text>
                ) : null}
            </View>
        );
    }

    if (verification !== null && verification.status === "invalid") {
        return (
            <View className="mx-4 mt-2 flex-row items-center gap-2.5 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5">
                <Ionicons name="alert-circle" size={16} color={danger} />
                <View className="flex-1 gap-0.5">
                    <Text className="text-xs font-semibold text-danger">
                        {isDecrypted
                            ? "Encrypted · Invalid OpenPGP signature"
                            : "Invalid OpenPGP signature"}
                    </Text>
                    {verification.errorMessage !== null ? (
                        <Text className="font-normal text-xs text-muted">
                            {verification.errorMessage}
                        </Text>
                    ) : null}
                </View>
                <Button size="sm" variant="secondary" onPress={onCheckWkd}>
                    <Button.Label>Retry</Button.Label>
                </Button>
            </View>
        );
    }

    if (verification !== null && verification.status === "error") {
        return (
            <View className="mx-4 mt-2 flex-row items-center gap-2.5 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5">
                <Ionicons name="warning" size={16} color={danger} />
                <View className="flex-1 gap-0.5">
                    <Text className="text-xs font-semibold text-danger">
                        {isDecrypted
                            ? "Encrypted · Signature check failed"
                            : "Signature check failed"}
                    </Text>
                    {verification.errorMessage !== null ? (
                        <Text className="font-normal text-xs text-muted">
                            {verification.errorMessage}
                        </Text>
                    ) : null}
                </View>
                <Button size="sm" variant="secondary" onPress={onCheckWkd}>
                    <Button.Label>Retry</Button.Label>
                </Button>
            </View>
        );
    }

    if (isDecrypted && verification !== null && verification.status === "no-key") {
        return (
            <View className="mx-4 mt-2 flex-row items-center gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5">
                <Ionicons name="lock-closed" size={16} color={warning} />
                <Text className="font-normal flex-1 text-xs text-foreground">
                    Encrypted · Signed (no public key found via WKD).
                </Text>
                <Button size="sm" variant="secondary" onPress={onCheckWkd}>
                    <Button.Label>Check WKD</Button.Label>
                </Button>
            </View>
        );
    }

    if (isDecrypted) {
        return (
            <View className="mx-4 mt-2 flex-row items-center gap-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2.5">
                <Ionicons name="lock-closed" size={16} color={success} />
                <Text className="flex-1 text-xs font-semibold text-success">
                    Encrypted message (decrypted)
                </Text>
            </View>
        );
    }

    if (isSigned) {
        return (
            <View className="mx-4 mt-2 flex-row items-center gap-2.5 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5">
                <Ionicons name="key-outline" size={16} color={warning} />
                <Text className="font-normal flex-1 text-xs text-foreground">
                    {verification !== null && verification.status === "no-key"
                        ? "Signed message — no public key found via WKD."
                        : "Message is OpenPGP signed."}
                </Text>
                <Button size="sm" variant="secondary" onPress={onCheckWkd}>
                    <Button.Label>Check WKD</Button.Label>
                </Button>
            </View>
        );
    }

    if (discoveredWkdKey !== null) {
        return (
            <View className="mx-4 mt-2 gap-1 rounded-xl border border-border bg-surface px-3 py-2.5">
                <View className="flex-row items-center gap-2">
                    <Ionicons name="key-outline" size={15} color={accent} />
                    <Text className="flex-1 text-xs font-semibold text-foreground">
                        WKD key found ({discoveredWkdKey.method})
                    </Text>
                </View>
                {discoveredWkdKey.fingerprint !== null ? (
                    <Text selectable className="font-mono text-xs text-muted">
                        {formatFingerprint(discoveredWkdKey.fingerprint)}
                    </Text>
                ) : null}
            </View>
        );
    }

    return (
        <View className="mx-4 mt-2 flex-row items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
            <View className="flex-1 flex-row items-center gap-2">
                <Ionicons name="lock-open-outline" size={15} color={muted} />
                <Text className="font-normal text-xs text-muted">Unsigned message</Text>
            </View>
            <Button size="sm" variant="ghost" onPress={onCheckWkd}>
                <Button.Label>Check WKD</Button.Label>
            </Button>
        </View>
    );
}
