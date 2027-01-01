/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

import { Ionicons } from "@expo/vector-icons";
import { Button, useThemeColor } from "heroui-native";
import { useMemo, useState } from "react";
import type { ReactElement } from "react";
import { Linking, Text, View } from "react-native";
import { WebView } from "react-native-webview";
import type { ShouldStartLoadRequest } from "react-native-webview/lib/WebViewTypes";

import { buildSandboxedEmailDocument } from "@/src/mail";

export interface HtmlEmailBodyProps {
    html: string;
    hasRemoteImages: boolean;
    inlineCidDataUrls: Readonly<Record<string, string>>;
}

const DEFAULT_WEBVIEW_HEIGHT = 240;
const MIN_WEBVIEW_HEIGHT = 120;
const MAX_WEBVIEW_HEIGHT = 6000;

export function HtmlEmailBody({
    html,
    hasRemoteImages,
    inlineCidDataUrls,
}: HtmlEmailBodyProps): ReactElement {
    const [allowRemoteImages, setAllowRemoteImages] = useState<boolean>(false);
    const [webViewHeight, setWebViewHeight] = useState<number>(DEFAULT_WEBVIEW_HEIGHT);

    const [background, foreground, accent, border, warning] = useThemeColor([
        "background",
        "foreground",
        "accent",
        "border",
        "warning",
    ]);

    const documentHtml = useMemo<string>(() => {
        return buildSandboxedEmailDocument({
            html,
            allowRemoteImages,
            backgroundColor: background,
            textColor: foreground,
            linkColor: accent,
            borderColor: border,
            inlineCidDataUrls,
        });
    }, [accent, allowRemoteImages, background, border, foreground, html, inlineCidDataUrls]);

    const injectedHeightScript = `
        (function() {
            function sendHeight() {
                var h = Math.max(
                    document.body ? document.body.scrollHeight : 0,
                    document.documentElement ? document.documentElement.scrollHeight : 0
                );
                if (window.ReactNativeWebView && h > 0) {
                    window.ReactNativeWebView.postMessage(String(h));
                }
            }
            sendHeight();
            setTimeout(sendHeight, 150);
            setTimeout(sendHeight, 500);
            window.addEventListener("load", sendHeight);
        })();
        true;
    `;

    function handleNavigationRequest(request: ShouldStartLoadRequest): boolean {
        const url = request.url;

        if (url === "about:blank" || url.startsWith("data:") || url.startsWith("cid:")) {
            return true;
        }

        if (url.startsWith("https://") || url.startsWith("http://") || url.startsWith("mailto:")) {
            void Linking.openURL(url);
            return false;
        }

        return false;
    }

    return (
        <View className="gap-2">
            {hasRemoteImages && !allowRemoteImages ? (
                <View className="mx-4 mt-2 flex-row items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2">
                    <View className="flex-1 flex-row items-center gap-2">
                        <Ionicons name="shield-outline" size={16} color={warning} />
                        <Text className="flex-1 text-xs text-muted">
                            Remote images are blocked for privacy.
                        </Text>
                    </View>
                    <Button
                        size="sm"
                        variant="secondary"
                        onPress={() => {
                            setAllowRemoteImages(true);
                        }}
                    >
                        <Button.Label>Load</Button.Label>
                    </Button>
                </View>
            ) : null}

            <View className="w-full" style={{ height: webViewHeight }}>
                <WebView
                    source={{ html: documentHtml }}
                    originWhitelist={["*"]}
                    javaScriptEnabled
                    domStorageEnabled={false}
                    thirdPartyCookiesEnabled={false}
                    sharedCookiesEnabled={false}
                    scrollEnabled={false}
                    showsVerticalScrollIndicator={false}
                    injectedJavaScript={injectedHeightScript}
                    onShouldStartLoadWithRequest={handleNavigationRequest}
                    onMessage={(event) => {
                        const parsed = Number.parseInt(event.nativeEvent.data, 10);

                        if (!Number.isNaN(parsed) && parsed > 0) {
                            const clamped = Math.max(
                                MIN_WEBVIEW_HEIGHT,
                                Math.min(MAX_WEBVIEW_HEIGHT, parsed + 12),
                            );
                            setWebViewHeight(clamped);
                        }
                    }}
                    style={{ backgroundColor: background, flex: 1 }}
                />
            </View>
        </View>
    );
}

export default HtmlEmailBody;
