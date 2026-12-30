/*
 * SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Card } from "heroui-native";
import { ScrollView } from "react-native";

import { ThemeSelector } from "@/src/views";

import type { RootStackParamList } from "./types";

type SettingsScreenProps = NativeStackScreenProps<
  RootStackParamList,
  "Settings"
>;

export function SettingsScreen(_props: SettingsScreenProps) {
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-4 p-4"
    >
      <ThemeSelector />

      <Card>
        <Card.Header>
          <Card.Title>Account &amp; OpenPGP</Card.Title>
          <Card.Description>
            SMTP/IMAP credentials, signing keys, and Web Key Directory lookups
            will be configured here.
          </Card.Description>
        </Card.Header>
      </Card>
    </ScrollView>
  );
}
