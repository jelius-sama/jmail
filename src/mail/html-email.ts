/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Copyright (C) 2026 Jelius Basumatary <personal@jelius.dev>
 */

export interface HtmlEmailRenderOptions {
    html: string;
    allowRemoteImages: boolean;
    backgroundColor: string;
    textColor: string;
    linkColor: string;
    borderColor: string;
    inlineCidDataUrls: Readonly<Record<string, string>>;
}

const REMOTE_IMG_SRC_PATTERN = /<img\b[^>]*\bsrc\s*=\s*["']?\s*https?:\/\//i;
const REMOTE_CSS_URL_PATTERN = /url\(\s*["']?\s*https?:\/\//i;
const SCRIPT_TAG_PATTERN = /<script\b[\s\S]*?<\/script>/gi;
const EVENT_HANDLER_ATTR_PATTERN = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;

export function detectRemoteImagesInHtml(html: string): boolean {
    return REMOTE_IMG_SRC_PATTERN.test(html) || REMOTE_CSS_URL_PATTERN.test(html);
}

export function sanitizeEmailHtml(html: string): string {
    return html.replace(SCRIPT_TAG_PATTERN, "").replace(EVENT_HANDLER_ATTR_PATTERN, "");
}

function replaceCidReferences(
    html: string,
    inlineCidDataUrls: Readonly<Record<string, string>>,
): string {
    return html.replace(/cid:([^"'\s>]+)/gi, function replaceCid(match, rawCid: string): string {
        const normalized = rawCid.trim().replace(/^<|>$/g, "");
        if (Object.prototype.hasOwnProperty.call(inlineCidDataUrls, normalized)) {
            return inlineCidDataUrls[normalized];
        }

        const lower = normalized.toLowerCase();
        const keys = Object.keys(inlineCidDataUrls);

        for (const key of keys) {
            if (key.toLowerCase() === lower) {
                return inlineCidDataUrls[key];
            }
        }

        return match;
    });
}

export function buildSandboxedEmailDocument(options: HtmlEmailRenderOptions): string {
    const imgSrcPolicy = options.allowRemoteImages ? "data: cid: https: http:" : "data: cid:";
    const fontSrcPolicy = options.allowRemoteImages ? "data: https:" : "data:";
    const csp = `default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src ${imgSrcPolicy}; font-src ${fontSrcPolicy}; base-uri 'none'; form-action 'none';`;
    const sanitized = replaceCidReferences(
        sanitizeEmailHtml(options.html),
        options.inlineCidDataUrls,
    );

    return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=3.0" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
<style>
    :root {
        color-scheme: light dark;
    }
    html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        overflow-x: hidden;
        background-color: ${options.backgroundColor};
        color: ${options.textColor};
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 15px;
        line-height: 1.5;
        overflow-wrap: break-word;
        word-break: break-word;
    }
    #jmail-email-root {
        padding: 12px 16px 20px 16px;
        box-sizing: border-box;
        width: 100%;
    }
    a {
        color: ${options.linkColor};
    }
    img {
        max-width: 100%;
        height: auto;
    }
    pre, code {
        white-space: pre-wrap;
        word-break: break-word;
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 13px;
    }
    blockquote {
        margin: 8px 0;
        padding: 0 0 0 12px;
        border-left: 3px solid ${options.borderColor};
        opacity: 0.85;
    }
</style>
</head>
<body><div id="jmail-email-root">${sanitized}</div></body>
</html>`;
}

export function stripHtmlToPlainText(html: string): string {
    return sanitizeEmailHtml(html)
        .replace(/<style\b[\s\S]*?<\/style>/gi, "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
