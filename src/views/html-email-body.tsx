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
const MAX_INLINE_WEBVIEW_HEIGHT = 10000;
const WEBVIEW_HEIGHT_BUFFER_PX = 24;

export default function HtmlEmailBody({
    html,
    hasRemoteImages,
    inlineCidDataUrls,
}: HtmlEmailBodyProps): ReactElement {
    const [allowRemoteImages, setAllowRemoteImages] = useState<boolean>(false);
    const [webViewHeight, setWebViewHeight] = useState<number>(DEFAULT_WEBVIEW_HEIGHT);
    const [needsInternalScroll, setNeedsInternalScroll] = useState<boolean>(false);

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
            var lastPosted = 0;
            var isFitting = false;
            function fitWidthToViewport() {
                var root = document.getElementById("jmail-email-root");
                var viewportWidth = document.documentElement ? document.documentElement.clientWidth : window.innerWidth;
                if (!root || !viewportWidth || viewportWidth <= 0) {
                    return;
                }
                root.style.zoom = "1";
                var contentWidth = root.scrollWidth;
                if (contentWidth > viewportWidth + 1) {
                    var scale = Math.max(0.3, viewportWidth / contentWidth);
                    root.style.zoom = String(scale);
                }
            }
            function measureHeight() {
                var body = document.body;
                var docEl = document.documentElement;
                var bodyRect = body ? body.getBoundingClientRect() : null;
                return Math.ceil(Math.max(
                    body ? body.scrollHeight : 0,
                    body ? body.offsetHeight : 0,
                    bodyRect ? bodyRect.height : 0,
                    docEl ? docEl.scrollHeight : 0,
                    docEl ? docEl.offsetHeight : 0
                ));
            }
            function sendHeight() {
                if (isFitting) {
                    return;
                }
                isFitting = true;
                try {
                    fitWidthToViewport();
                    var h = measureHeight();
                    if (window.ReactNativeWebView && h > 0 && Math.abs(h - lastPosted) > 1) {
                        lastPosted = h;
                        window.ReactNativeWebView.postMessage(String(h));
                    }
                } finally {
                    isFitting = false;
                }
            }
            sendHeight();
            setTimeout(sendHeight, 100);
            setTimeout(sendHeight, 300);
            setTimeout(sendHeight, 800);
            window.addEventListener("load", sendHeight);
            window.addEventListener("resize", sendHeight);
            if (typeof ResizeObserver !== "undefined") {
                var observer = new ResizeObserver(sendHeight);
                if (document.body) {
                    observer.observe(document.body);
                }
                if (document.documentElement) {
                    observer.observe(document.documentElement);
                }
            }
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
                        <Text className="font-normal flex-1 text-xs text-muted">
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
                    scrollEnabled={needsInternalScroll}
                    nestedScrollEnabled={needsInternalScroll}
                    showsVerticalScrollIndicator={needsInternalScroll}
                    showsHorizontalScrollIndicator={false}
                    overScrollMode="never"
                    scalesPageToFit={false}
                    setBuiltInZoomControls={false}
                    setDisplayZoomControls={false}
                    injectedJavaScript={injectedHeightScript}
                    onShouldStartLoadWithRequest={handleNavigationRequest}
                    onMessage={(event) => {
                        const parsed = Number.parseInt(event.nativeEvent.data, 10);

                        if (!Number.isNaN(parsed) && parsed > 0) {
                            const padded = parsed + WEBVIEW_HEIGHT_BUFFER_PX;
                            const exceedsInlineMax = padded > MAX_INLINE_WEBVIEW_HEIGHT;
                            const clamped = Math.max(
                                MIN_WEBVIEW_HEIGHT,
                                Math.min(MAX_INLINE_WEBVIEW_HEIGHT, padded),
                            );
                            setNeedsInternalScroll(exceedsInlineMax);
                            setWebViewHeight((prev) =>
                                Math.abs(clamped - prev) > 1 ? clamped : prev,
                            );
                        }
                    }}
                    style={{ backgroundColor: background, flex: 1 }}
                />
            </View>
        </View>
    );
}
