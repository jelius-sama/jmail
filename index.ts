/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

// Must run before any mail/MIME module evaluates (postal-mime needs TextEncoder/TextDecoder).
import "@/src/utils/web-globals";
// Define the OS background mail sync task at module scope for headless wakes.
import "@/src/state/background-sync";

import { registerRootComponent } from "expo";
import App from "@/src/main";

// registerRootComponent calls AppRegistry.registerComponent("main", () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
