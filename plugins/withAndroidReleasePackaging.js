/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

const { withAppBuildGradle } = require("expo/config-plugins");

const BEGIN_MARKER = "// @generated begin jmail-release-packaging";
const END_MARKER = "// @generated end jmail-release-packaging";

const GRADLE_RELEASE_BLOCK = `${BEGIN_MARKER}
android {
    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }

    def releaseStorePath = System.getenv("ANDROID_KEYSTORE_PATH")
    def releaseStorePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
    def releaseKeyAlias = System.getenv("ANDROID_KEY_ALIAS")
    def releaseKeyPassword = System.getenv("ANDROID_KEY_PASSWORD")
    def hasStorePath = releaseStorePath != null && !releaseStorePath.trim().isEmpty()
    def hasStorePassword = releaseStorePassword != null && !releaseStorePassword.isEmpty()
    def hasKeyAlias = releaseKeyAlias != null && !releaseKeyAlias.isEmpty()

    if (hasStorePath && hasStorePassword && hasKeyAlias) {
        def keystoreFile = file(releaseStorePath)

        if (!keystoreFile.exists()) {
            throw new GradleException("ANDROID_KEYSTORE_PATH does not exist: " + releaseStorePath)
        }

        def resolvedKeyPassword =
            (releaseKeyPassword != null && !releaseKeyPassword.isEmpty())
                ? releaseKeyPassword
                : releaseStorePassword

        signingConfigs {
            release {
                storeFile keystoreFile
                storePassword releaseStorePassword
                keyAlias releaseKeyAlias
                keyPassword resolvedKeyPassword
            }
        }
        buildTypes {
            release {
                signingConfig signingConfigs.release
            }
        }
    }
}
${END_MARKER}
`;

function applyReleasePackagingBlock(contents) {
    const startIdx = contents.indexOf(BEGIN_MARKER);
    const endIdx = contents.indexOf(END_MARKER);
    let cleaned = contents;

    if (startIdx !== -1 && endIdx !== -1 && endIdx >= startIdx) {
        const before = contents.slice(0, startIdx).trimEnd();
        const after = contents.slice(endIdx + END_MARKER.length).trimStart();
        cleaned = after.length > 0 ? `${before}\n\n${after}` : before;
    }

    return `${cleaned.trimEnd()}\n\n${GRADLE_RELEASE_BLOCK}`;
}

function withAndroidReleasePackaging(config) {
    return withAppBuildGradle(config, function modifyAppBuildGradle(modConfig) {
        if (modConfig.modResults.language !== "groovy") {
            throw new Error(
                `withAndroidReleasePackaging only supports Groovy build.gradle (got ${modConfig.modResults.language}).`,
            );
        }

        modConfig.modResults.contents = applyReleasePackagingBlock(modConfig.modResults.contents);
        return modConfig;
    });
}

module.exports = withAndroidReleasePackaging;
