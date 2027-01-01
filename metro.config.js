/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { withUniwindConfig } = require("uniwind/metro");

const config = getDefaultConfig(__dirname);
// Use unminified browser bundle while debugging Hermes runtime errors so stack
// frames keep readable function names instead of single-letter minified symbols.
const openpgpBrowserEntry = path.resolve(__dirname, "node_modules/openpgp/dist/openpgp.mjs");

// openpgp's package.json exports "import" -> dist/node/openpgp.mjs (which imports
// Node's "module" and "node:crypto") instead of the pure-JS browser build. Metro's
// native exports resolution picks "import" over "browser", so pin "openpgp" to
// its browser bundle directly.
const defaultResolveRequest = config.resolver.resolveRequest;

function resolveRequest(context, moduleName, platform) {
    if (moduleName === "openpgp") {
        return {
            filePath: openpgpBrowserEntry,
            type: "sourceFile",
        };
    }

    if (moduleName === "crypto" || moduleName === "node:crypto") {
        return context.resolveRequest(context, "react-native-quick-crypto", platform);
    }

    if (typeof defaultResolveRequest === "function") {
        return defaultResolveRequest(context, moduleName, platform);
    }

    return context.resolveRequest(context, moduleName, platform);
}

config.resolver.resolveRequest = resolveRequest;

module.exports = withUniwindConfig(config, {
    cssEntryFile: "./app.css",
});
